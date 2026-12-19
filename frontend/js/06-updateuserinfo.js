(function(){
  var URL = window.SPJT_SUPABASE_URL, KEY = window.SPJT_SUPABASE_ANON, SID = window.SPJT_STATE_ID || 'main';
  var CLOUD = window.__spjtCloud, isSynced = window.__spjtIsSynced, nativeLS = window.__spjtNativeLS;
  var configured = URL && KEY && String(URL).indexOf('GANTI')<0 && String(KEY).indexOf('GANTI')<0 && !!(window.supabase);
  var clientId = Math.random().toString(36).slice(2) + Date.now();
  var sb=null, isAdmin=false, booted=false, saving=false, pending=false, timer=null, suppressReload=false;
  var userRole=null, userEmail='';
  function updateUserInfo(session){
    if(session && session.user){
      userEmail = session.user.email || '';
      /* role diambil dari User Metadata di Supabase Auth: {"role":"penagihan"}.
         Kalau tidak diisi (mis. akun admin lama), dianggap 'pendataan' (akses penuh) supaya tetap kompatibel. */
      userRole = (session.user.user_metadata && session.user.user_metadata.role) || 'pendataan';
    } else if(!configured){
      userEmail = 'Mode Lokal'; userRole='pendataan';
    } else {
      userEmail=''; userRole=null;
    }
    window.__spjtUserEmail = userEmail;
    window.__spjtUserRole = userRole;
    document.body.classList.toggle('role-penagihan', isAdmin && userRole==='penagihan');
  }

  var ov = document.getElementById('spjtOverlay'), ovMsg = document.getElementById('spjtOverlayMsg');
  function setOverlay(m){ if(ovMsg) ovMsg.textContent = m; if(ov) ov.style.display='flex'; }
  function hideOverlay(){ if(ov) ov.style.display='none'; }
  function syncBlink(){ var d=document.getElementById('spjtSyncDot'); if(!d)return; d.classList.add('active'); setTimeout(function(){d.classList.remove('active');},600); }

  function clearCloud(){ Object.keys(CLOUD).forEach(function(k){ delete CLOUD[k]; }); }
  /* window.__spjtBaseline menyimpan salinan data yang TERAKHIR diketahui sudah tersimpan
     di server (dipakai sebagai titik banding untuk mendeteksi apa yang berubah di
     perangkat ini sejak saat itu, tanpa perlu menandai manual tiap tombol edit). */
  function loadCloudInto(obj){ clearCloud(); if(obj){ Object.keys(obj).forEach(function(k){ if(isSynced(k)) CLOUD[k]=String(obj[k]); }); } window.__spjtBaseline = Object.assign({}, obj||{}); }
  function bundle(){ var o={}; Object.keys(CLOUD).forEach(function(k){ o[k]=CLOUD[k]; }); return o; }

  function updateAdminBtn(){
    var b=document.getElementById('spjtAdminBtn'); if(!b)return;
    var span=b.querySelector('span'), ic=b.querySelector('i');
    if(isAdmin){
      var roleLbl = userRole==='penagihan' ? 'Penagihan' : (configured?'Pendataan':'Admin');
      b.classList.add('on'); span.textContent=roleLbl+' • Keluar'; ic.className='bi bi-unlock-fill';
    }
    else{ b.classList.remove('on'); span.textContent = configured ? 'Login Admin' : 'Mode Lokal'; ic.className='bi bi-lock-fill'; }
  }
  function applyMode(){
    document.body.classList.toggle('readonly', !isAdmin);
    document.body.classList.toggle('role-penagihan', isAdmin && userRole==='penagihan');
    window.__spjtIsAdmin = isAdmin;
    updateAdminBtn();
    if(typeof window.__spjtAuthChanged==='function') window.__spjtAuthChanged();
  }

  /* ---------- MODE LOKAL (Supabase belum dikonfigurasi) ---------- */
  function localLoad(){ clearCloud(); for(var i=0;i<nativeLS.length;i++){ var k=nativeLS.key(i); if(k && isSynced(k)){ CLOUD[k]=nativeLS.getItem(k); } } }
  function localPersist(){
    var del=[]; for(var i=0;i<nativeLS.length;i++){ var k=nativeLS.key(i); if(k && isSynced(k)) del.push(k); }
    del.forEach(function(k){ if(!(k in CLOUD)){ try{ nativeLS.removeItem(k); }catch(e){} } });
    Object.keys(CLOUD).forEach(function(k){ try{ nativeLS.setItem(k, CLOUD[k]); }catch(e){} });
  }

  /* ---------- PUSH KE AWAN (hanya admin) ----------
     Dulu: setiap perubahan menimpa SELURUH baris data di server (1 blob), jadi kalau
     perangkat lain baru saja menyimpan sesuatu yang belum sempat ditarik ke sini, perubahan
     itu ikut tertimpa/ hilang walau tidak disentuh sama sekali. Sekarang: sebelum menulis,
     ambil dulu data TERBARU dari server, lalu gabungkan hanya kunci ("key" localStorage)
     yang benar-benar baru diubah secara lokal — kunci lain diambil apa adanya dari server,
     tidak ikut ditimpa. Khusus "spjt_riwayat" (daftar riwayat semua perusahaan dalam 1
     kunci) digabung lebih halus lagi per BARIS (per perusahaan+periode) lewat mergeRiwayatArr,
     memakai penanda window.__spjtRiwayatDirty yang diisi oleh recordRiwayat/importRiwayat/
     clearRiwayat — jadi baris yang tidak diedit di perangkat ini tidak ikut tertimpa. */
  var dirtyKeys = new Set();
  function safeParseJSON(s, d){ try{ return s?JSON.parse(s):d; }catch(e){ return d; } }
  function mergeRiwayatArr(serverJSON, localJSON, dirtySet){
    let serverArr=[], localArr=[];
    try{ serverArr=JSON.parse(serverJSON||'[]'); }catch(e){}
    try{ localArr=JSON.parse(localJSON||'[]'); }catch(e){}
    const keyOf=r=>r.nama+'|'+r.periode;
    const result=new Map(); serverArr.forEach(function(r){ result.set(keyOf(r), r); });
    const localMap=new Map(); localArr.forEach(function(r){ localMap.set(keyOf(r), r); });
    dirtySet.forEach(function(k){
      if(localMap.has(k)) result.set(k, localMap.get(k));   // baris ini baru diedit di sini -> menang
      else result.delete(k);                                 // baris ini baru dihapus di sini (mis. Bersihkan Riwayat)
    });
    return JSON.stringify(Array.from(result.values()));
  }
  /* Gabung data master kendaraan/perusahaan (spjt_v11) per ENTITAS (per kendaraan lewat "o"/"n",
     per perusahaan lewat "c"/"a"), bukan menimpa seluruh blob. Yang "berubah sejak baseline" di
     perangkat ini dideteksi otomatis (tanpa perlu menandai manual tiap tombol edit) dengan
     membandingkan data lokal saat ini terhadap window.__spjtBaseline (salinan server terakhir
     yang diketahui). Log histori & transaksi (h/t) sifatnya tambah-saja -> digabung union. */
  function mergePackedDB(serverJSON, localJSON, baselineJSON){
    const empty={fmt:2,o:{},n:[],c:[],h:[],t:[],a:{},seq:0};
    const server=safeParseJSON(serverJSON, empty);
    const local=safeParseJSON(localJSON, empty);
    const base=safeParseJSON(baselineJSON, null);
    const baseO=(base&&base.o)||{}, baseA=(base&&base.a)||{};
    const baseN=(base&&base.n)||[], baseC=(base&&base.c)||[];
    const baseH=(base&&base.h)||[], baseT=(base&&base.t)||[];

    // ---- o: override per kendaraan (object map, key = id/nopol) ----
    const mergedO=Object.assign({}, server.o||{});
    const baseOMap=baseO;
    new Set([...Object.keys(local.o||{}), ...Object.keys(baseOMap)]).forEach(function(id){
      const lv=JSON.stringify((local.o||{})[id]||null), bv=JSON.stringify(baseOMap[id]||null);
      if(lv!==bv){ if((local.o||{})[id]) mergedO[id]=local.o[id]; else delete mergedO[id]; }
    });

    // ---- n: kendaraan baru (array, elemen[0] = id) ----
    const localNById=new Map((local.n||[]).map(function(r){return [r[0],r];}));
    const baseNById=new Map(baseN.map(function(r){return [r[0],r];}));
    const mergedNById=new Map((server.n||[]).map(function(r){return [r[0],r];}));
    new Set([...localNById.keys(), ...baseNById.keys()]).forEach(function(id){
      const lr=localNById.get(id), br=baseNById.get(id);
      if(JSON.stringify(lr||null)!==JSON.stringify(br||null)){
        if(lr) mergedNById.set(id, lr); else mergedNById.delete(id);
      }
    });

    // ---- c: perusahaan (array, key = nama) ----
    const localCByName=new Map((local.c||[]).map(function(c){return [c.nama,c];}));
    const baseCByName=new Map(baseC.map(function(c){return [c.nama,c];}));
    const mergedCByName=new Map((server.c||[]).map(function(c){return [c.nama,c];}));
    new Set([...localCByName.keys(), ...baseCByName.keys()]).forEach(function(nama){
      const lc=localCByName.get(nama), bc=baseCByName.get(nama);
      if(JSON.stringify(lc||null)!==JSON.stringify(bc||null)){
        if(lc) mergedCByName.set(nama, lc); else mergedCByName.delete(nama);
      }
    });

    // ---- a: alamat perusahaan (object map, key = nama) ----
    const mergedA=Object.assign({}, server.a||{});
    new Set([...Object.keys(local.a||{}), ...Object.keys(baseA)]).forEach(function(nama){
      const lv=JSON.stringify((local.a||{})[nama]||null), bv=JSON.stringify(baseA[nama]||null);
      if(lv!==bv){ if((local.a||{})[nama]!==undefined) mergedA[nama]=local.a[nama]; else delete mergedA[nama]; }
    });

    // ---- h/t: log histori & transaksi (tambah-saja) -> union entri baru lokal + punya server ----
    function hashH(x){ return (x.ts||'')+'|'+(x.aksi||'')+'|'+(x.ket||'')+'|'+(x.oleh||''); }
    function hashT(x){ return (x.nopol||'')+'|'+(x.tgBayar||'')+'|'+(x.sumber||'')+'|'+(x.ts||'')+'|'+(x.nominal||''); }
    const baseHSet=new Set(baseH.map(hashH)), serverHSet=new Set((server.h||[]).map(hashH));
    const newLocalH=(local.h||[]).filter(function(x){ return !baseHSet.has(hashH(x)) && !serverHSet.has(hashH(x)); });
    const mergedH=newLocalH.concat(server.h||[]).slice(0,1000);
    const baseTSet=new Set(baseT.map(hashT)), serverTSet=new Set((server.t||[]).map(hashT));
    const newLocalT=(local.t||[]).filter(function(x){ return !baseTSet.has(hashT(x)) && !serverTSet.has(hashT(x)); });
    const mergedT=(server.t||[]).concat(newLocalT);

    return JSON.stringify({fmt:2, o:mergedO, n:Array.from(mergedNById.values()),
      c:Array.from(mergedCByName.values()), h:mergedH, t:mergedT, a:mergedA,
      seq:Math.max(server.seq||0, local.seq||0)});
  }
  function pushNow(){
    if(!sb || !isAdmin || !dirtyKeys.size) return;
    var keysNow = Array.from(dirtyKeys); dirtyKeys.clear();
    var riwayatDirty = new Set(window.__spjtRiwayatDirty || []);
    if(window.__spjtRiwayatDirty) window.__spjtRiwayatDirty.clear();
    saving=true; suppressReload=true; syncBlink();
    sb.from('spjt_state').select('data').eq('id', SID).maybeSingle()
      .then(function(res){
        if(res && res.error) throw res.error;
        var serverData = (res && res.data && res.data.data) || {};
        var merged = Object.assign({}, serverData);
        keysNow.forEach(function(k){
          if(k==='spjt_riwayat'){
            merged[k] = mergeRiwayatArr(serverData[k], CLOUD[k], riwayatDirty);
          } else if(k==='spjt_v11'){
            merged[k] = mergePackedDB(serverData[k], CLOUD[k], (window.__spjtBaseline||{})[k]);
          } else if(k in CLOUD){ merged[k] = CLOUD[k]; }
          else { delete merged[k]; }
        });
        return sb.from('spjt_state').upsert({ id:SID, data:merged, updated_at:new Date().toISOString(), updated_by:clientId })
          .then(function(r){ if(r && r.error) throw r.error; return merged; });
      })
      .then(function(merged){
        // serap perubahan milik perangkat lain pada kunci yang TIDAK sedang diubah di sini
        loadCloudInto(merged);
        if(typeof window.__spjtReload==='function') window.__spjtReload();
      })
      .catch(function(e){
        console.error('Gagal simpan ke server:', e);
        keysNow.forEach(function(k){ dirtyKeys.add(k); });
        riwayatDirty.forEach(function(k){ (window.__spjtRiwayatDirty||(window.__spjtRiwayatDirty=new Set())).add(k); });
      })
      .then(function(){
        saving=false; setTimeout(function(){ suppressReload=false; }, 500);
        if(dirtyKeys.size){ pending=false; schedulePush(); } else { pending=false; }
      });
  }
  function schedulePush(){ if(!isAdmin) return; if(saving){ pending=true; return; } clearTimeout(timer); timer=setTimeout(pushNow, 700); }

  function onLocalWrite(key){ if(!configured){ localPersist(); return; } if(key) dirtyKeys.add(key); schedulePush(); }
  window.__spjtOnLocalWrite = onLocalWrite;

  /* ---------- LOGIN / LOGOUT ---------- */
  function wireAdminButton(){
    var b=document.getElementById('spjtAdminBtn');
    b.addEventListener('click', function(){
      if(!configured){ alert('Aplikasi berjalan dalam MODE LOKAL.\nIsi SPJT_SUPABASE_URL dan SPJT_SUPABASE_ANON di bagian atas file untuk mengaktifkan sinkronisasi online & login admin.'); return; }
      if(isAdmin){ if(confirm('Keluar dari mode admin?')) sb.auth.signOut(); return; }
      var msg=document.getElementById('spjtLoginMsg'); if(msg) msg.textContent='';
      new bootstrap.Modal(document.getElementById('spjtLoginModal')).show();
    });
    var lb=document.getElementById('spjtLoginBtn');
    if(lb) lb.addEventListener('click', function(){
      var email=document.getElementById('spjtEmail').value.trim(), pass=document.getElementById('spjtPass').value;
      var msg=document.getElementById('spjtLoginMsg');
      if(!email||!pass){ msg.innerHTML='<span class="text-danger">Email dan kata sandi wajib diisi.</span>'; return; }
      msg.innerHTML='<span class="text-muted">Memproses…</span>';
      sb.auth.signInWithPassword({ email:email, password:pass }).then(function(res){
        if(res.error){ msg.innerHTML='<span class="text-danger">Gagal masuk: '+res.error.message+'</span>'; return; }
        msg.innerHTML='<span class="text-success">Berhasil masuk.</span>';
        try{ bootstrap.Modal.getInstance(document.getElementById('spjtLoginModal')).hide(); }catch(e){}
        document.getElementById('spjtPass').value='';
      });
    });
  }

  /* ---------- BOOT ---------- */
  function boot(){
    updateAdminBtn(); wireAdminButton();

    if(!configured){
      setOverlay('Menyiapkan (mode lokal)…');
      localLoad(); isAdmin=true; updateUserInfo(null); applyMode();
      window.__spjtBoot(); booted=true; hideOverlay();
      return;
    }

    setOverlay('Menyambungkan ke server…');
    sb = window.supabase.createClient(URL, KEY);

    sb.auth.getSession().then(function(s){
      isAdmin = !!(s && s.data && s.data.session);
      updateUserInfo(s && s.data && s.data.session);
      sb.auth.onAuthStateChange(function(_e, session){
        isAdmin = !!session; updateUserInfo(session); applyMode();
        if(booted && isAdmin) schedulePush(); // pastikan baris awan ada / tersimpan
      });
      return sb.from('spjt_state').select('data').eq('id', SID).maybeSingle();
    }).then(function(res){
      if(res && res.error){ throw res.error; }
      if(res && res.data && res.data.data){ loadCloudInto(res.data.data); }
      else { loadCloudInto(null); } // kosong → aplikasi akan menaruh data bawaan (master) sendiri
      applyMode();
      window.__spjtBoot(); booted=true; hideOverlay();
      subscribeRealtime();
    }).catch(function(e){
      console.error('Gagal memuat data awan:', e);
      setOverlay('Tidak dapat memuat data dari server. Menampilkan data bawaan…');
      loadCloudInto(null); applyMode();
      window.__spjtBoot(); booted=true; setTimeout(hideOverlay, 1200);
      try{ subscribeRealtime(); }catch(_e){}
    });
  }

  function subscribeRealtime(){
    try{
      sb.channel('spjt_state_'+SID)
        .on('postgres_changes', { event:'*', schema:'public', table:'spjt_state', filter:'id=eq.'+SID },
          function(payload){
            var nw = payload && payload.new;
            if(nw && nw.updated_by === clientId) return; // abaikan gema sendiri
            if(suppressReload) return;
            syncBlink();
            if(nw && nw.data){ loadCloudInto(nw.data); window.__spjtReload(); }
            else {
              sb.from('spjt_state').select('data').eq('id',SID).maybeSingle().then(function(r){
                if(r && r.data && r.data.data){ loadCloudInto(r.data.data); window.__spjtReload(); }
              });
            }
          })
        .subscribe();
    }catch(e){ console.error('Realtime gagal:', e); }
  }

  if(document.readyState==='loading') window.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
