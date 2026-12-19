/* ============ MESIN TARIF, BOBOT & POTENSI PKB (Cara B) ============ */
const BOBOT_MAP={R:1,A:1.025,B:1.05,C:1.05,F:1.085};
const RE_MICRO=/HIACE|HI ACE|COMMUTER|SPRINTER|TRAVELLO|URVAN|MICROBUS/;
const RE_BUS=/\bBUS\b|TRAVEGO|JETBUS|LEGACY SR|\bOH\s?\d|\bOF\s?\d|O500|EVOBUS/;
const RE_BLINDVAN=/BLIND\s*VAN|\bBLIND\b/;
function bobotOf(v){
  const j=String(v.jenis||'').trim().toUpperCase();
  const cc=+v.cc||0;
  const t=((v.model||'')+' '+(v.merk||'')).toUpperCase();
  if(j==='D'){                          /* label Microbus/Bus, isi nyata banyak light truck */
    if(RE_BUS.test(t)) return 1.1;                  /* bus */
    if(RE_MICRO.test(t)) return 1.085;              /* microbus (Hiace/Sprinter) */
    return cc>=4000?1.4:1.3;                          /* selebihnya light truck */
  }
  if(j==='E') return cc>=4000?1.4:1.3;              /* Truck / Light Truck */
  if(j==='G'){                          /* Truck Besar / Blind Van */
    if(RE_BLINDVAN.test(t)) return 1.085;           /* blind van */
    return cc>=4000?1.4:1.3;                          /* truck besar */
  }
  return BOBOT_MAP[j]||1;
}
function tarifCutoffDate(){ const d=parseJT(SET.tarifCutoff||'2025-01-05'); return d||new Date(2025,0,5); }
function tarifBaru(){ return +SET.tarifBaru||0.008; }
function tarifLama(){ return +SET.tarifLama||0.0175; }
function tarifFor(mpStart){ return (mpStart && mpStart>=tarifCutoffDate()) ? tarifBaru() : tarifLama(); }
/* Turunkan basis pajak (NJKB x bobot) dari nominal transaksi yang pernah dibayar */
function njkbFromV(v){
  const nom=+v.nominal; if(!(nom>0)) return null;
  const mp = parseJT(v.masaAwal) || parseJT(v.masaAkhir) || v.jt || null;
  const tUsed = tarifFor(mp);          /* tarif yang berlaku saat masa pajak transaksi itu */
  const base = nom / tUsed;            /* = NJKB x bobot */
  return {base, njkb: base/(bobotOf(v)||1), tUsed, mp};
}
/* Hitung basis & potensi tunggakan per kendaraan aktif; hasil disimpan di v._base & v._pot */
function applyPotensi(){
  const njByJenis={}, njAll=[];
  (V||[]).forEach(v=>{ v._own=null; if(v.vstatus!=='aktif') return;
    const r=njkbFromV(v);
    if(r){ v._own=r; const j=String(v.jenis||'').toUpperCase();
      (njByJenis[j]=njByJenis[j]||[]).push(r.njkb); njAll.push(r.njkb); }
  });
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
  const njGlobal=avg(njAll), njJ={}; Object.keys(njByJenis).forEach(j=>njJ[j]=avg(njByJenis[j]));
  const cut=tarifCutoffDate(), tB=tarifBaru(), tL=tarifLama();
  let withOwn=0, est=0;
  (V||[]).forEach(v=>{
    if(v.vstatus!=='aktif'){ v._base=0; v._pot=null; return; }
    const b = v._own ? v._own.base : (njJ[String(v.jenis||'').toUpperCase()]||njGlobal||0)*(bobotOf(v)||1);
    v._base=b; if(v._own) withOwn++; else est++;
    let lama=0,baru=0,yr=0;
    if(v.jt){ let d=new Date(v.jt),g=0;
      while(d<=TODAY && g<25){ const isBaru=addMonths(d,-12)>=cut; const val=b*(isBaru?tB:tL);
        if(isBaru) baru+=val; else lama+=val; yr++; d=addMonths(d,12); g++; } }
    v._pot={total:lama+baru, lama, baru, years:yr, annual:b*tB};
  });
  _potMeta={njGlobal, njJ, withOwn, est};
  return _potMeta;
}
let _potMeta={njGlobal:0,njJ:{},withOwn:0,est:0};
/* Ringkasan potensi tunggakan atas sekumpulan kendaraan */
function potSummary(list){
  let total=0,lama=0,baru=0,annual=0,n=0,arr=0;
  (list||[]).forEach(v=>{ if(v.vstatus!=='aktif'||!v._pot) return; n++;
    total+=v._pot.total; lama+=v._pot.lama; baru+=v._pot.baru; annual+=v._pot.annual;
    if(v._pot.years>0) arr++;
  });
  return {total,lama,baru,annual,n,arrears:arr};
}
/* rekap nilai PKB per jenis kendaraan untuk satu kumpulan kendaraan */
function pkbPerJenis(vs){
  const m={};
  vs.forEach(v=>{
    const k=String(v.jenis||'').trim().toUpperCase()||'-';
    const o=m[k]||(m[k]={jenis:k,total:0,bayar:0,nomCnt:0,sum:0});
    o.total++;
    if(v.paid) o.bayar++;
    if(v.nominal!==''&&v.nominal!=null&&+v.nominal>0){ o.nomCnt++; o.sum+=+v.nominal; }
  });
  return Object.values(m).sort((a,b)=>b.sum-a.sum||b.total-a.total);
}
function canonName(s){
  s=String(s||'').trim().toUpperCase();
  s=s.replace(/[,\.]/g,' ').replace(/`/g,"'");
  s=s.replace(/\bP\s*T\b/g,'PT').replace(/\bC\s*V\b/g,'CV');
  s=s.replace(/^(PT|CV)(?=[A-Z])/,'$1 ');
  s=s.replace(/\s+/g,' ').trim();
  const m=s.match(/^(.*?)\s+(PT|CV|TBK|PERSERO)$/);
  if(m&&m[1]) s=m[2]+' '+m[1];
  return s.replace(/\s+/g,' ').trim();
}
/* satukan nama perusahaan baru ke nama yang sudah ada di database bila kanoniknya sama */
function unifyCompanyName(name){
  if(!name) return name;
  if(!window._canonIdx){
    window._canonIdx={};
    DB.vehicles.forEach(v=>{ if(v.pemilik){ const c=canonName(v.pemilik); if(!(c in window._canonIdx)) window._canonIdx[c]=v.pemilik; } });
  }
  const c=canonName(name);
  if(c in window._canonIdx) return window._canonIdx[c];
  window._canonIdx[c]=name; return name;
}
function compAddr(nama){ const a=(DB.caddr||{})[nama]; return a?a[0]:''; }
function compHp(nama){ const a=(DB.caddr||{})[nama]; return a&&a[2]?a[2]:''; }
function setCompAddr(nama,alamat,tgl){
  if(!alamat) return false;
  const cur=(DB.caddr||{})[nama];
  if(!cur || (tgl||'')>=(cur[1]||'')){ DB.caddr[nama]=[alamat,tgl||'',cur?cur[2]:'']; return true; }
  return false;
}
/* Normalisasi & simpan nomor HP perusahaan (disimpan di elemen ke-3 caddr agar ikut sinkron) */
function normHp(raw){
  let s=String(raw||'').replace(/[^\d+]/g,'');
  if(!s) return '';
  if(s.charAt(0)==='+') s='+'+s.slice(1).replace(/\+/g,''); else s=s.replace(/\+/g,'');
  return s;
}
function setCompHp(nama,hp){
  const cur=(DB.caddr||{})[nama];
  const val=normHp(hp);
  if(cur){ cur[2]=val; } else { DB.caddr[nama]=['','',val]; }
  return true;
}
function isPaidCurrent(v){
  if(v.masaAkhir){ const m=parseJT(v.masaAkhir); if(m && m>=TODAY) return true; }
  if(v.bayar){ const b=parseJT(v.bayar); if(b && addMonths(b,12)>=TODAY) return true; }
  return false;
}

function buildData(){
  /* batas potensial: akhir masa PKB lebih dari 5 tahun yang lalu = "mati >5 tahun" */
  const CUT5=addMonths(TODAY,-60);
  V = DB.vehicles.filter(v=>v.present && v.vstatus!=='dihapus').map(v=>{
    const jt=parseJT(v.jt);
    const paid=isPaidCurrent(v);
    let st='belum';
    if(jt){ if(jt<TODAY)st='lewat'; else if(jt<=WHI)st='periode'; }
    if(paid) st='bayar';
    const eligible=v.vstatus==='aktif';
    const spjt=eligible && !paid && jt && jt>=WLO && jt<=WHI;
    const _ma=parseJT(v.masaAkhir);
    const _akhir=(_ma&&(!jt||_ma>jt))?_ma:jt;   // akhir PKB efektif (terbaru dari jt / masa akhir bayar)
    return {ref:v,id:v.id,nopol:v.nopol,pemilik:v.pemilik,kec:v.kec||'-',jenis:v.jenis||'-',
      merk:v.merk||'-',model:v.model||'-',tahun:v.tahun||'-',jtRaw:v.jt,jt:jt,cc:v.cc||'',
      bayar:v.bayar||'',masaAwal:v.masaAwal||'',masaAkhir:v.masaAkhir||'',nominal:v.nominal||'',paid:paid,
      vstatus:v.vstatus,note:v.note||'',st:st,spjt:spjt,eligible:eligible,
      mati5:!!(_akhir && _akhir<CUT5)};
  });
  const SPJTIDX=spjtIndex();
  V.forEach(v=>{
    v.issuedAt=SPJTIDX.get(normNopol(v.nopol))||'';
    v.paidAfter=!!(v.issuedAt && v.bayar && v.bayar>v.issuedAt);
  });
  COMP={};
  V.forEach(v=>{
    if(!COMP[v.pemilik]) COMP[v.pemilik]={nama:v.pemilik,total:0,spjt:0,lewat:0,bayar:0,belum:0,aktifBlmJT:0,issued:0,paidAfter:0,unpaidAfter:0,kec:{},vs:[],exVs:[]};
    const c=COMP[v.pemilik];
    if(v.kec && v.kec!=='-') c.kec[v.kec]=(c.kec[v.kec]||0)+1;
    /* Kendaraan berstatus non-aktif (dijual/mutasi/ganti nopol/non-aktif):
       dikeluarkan dari jumlah & statistik perusahaan, tetap tersimpan sebagai riwayat */
    if(v.vstatus!=='aktif'){ c.exVs.push(v); return; }
    c.total++; c.vs.push(v);
    if(v.spjt) c.spjt++;
    if(v.paid) c.bayar++;
    /* Belum Bayar (beneran nunggak) = sudah masuk periode SPJT / lewat JT tapi belum bayar.
       Masih Aktif = belum bayar tapi jatuh tempo masih jauh -> bukan tunggakan, dipisah ke aktifBlmJT */
    if(v.eligible && !v.paid){ if(v.st==='lewat'||v.st==='periode') c.belum++; else c.aktifBlmJT++; }
    if(v.issuedAt){ c.issued++; if(v.paidAfter) c.paidAfter++; if(!v.paid) c.unpaidAfter++; }
    if(v.st==='lewat'&&v.eligible) c.lewat++;
  });
  (DB.companies||[]).forEach(rc=>{ if(!COMP[rc.nama]) COMP[rc.nama]={nama:rc.nama,total:0,spjt:0,lewat:0,bayar:0,belum:0,aktifBlmJT:0,issued:0,paidAfter:0,unpaidAfter:0,kec:rc.kec?{[rc.kec]:1}:{},vs:[],exVs:[]}; });
  Object.values(COMP).forEach(c=>{ let best='-',n=-1; for(const k in c.kec){ if(c.kec[k]>n){n=c.kec[k];best=k;} } c.kecName=best; });
  applyPotensi();
}

/* ============ KPI + PERIOD ============ */
function periodeText(){ return 'Periode: '+fmtID(WLO)+' s/d '+fmtID(WHI); }
function computeStats(list){
  const spjtV=list.filter(v=>v.spjt);
  const comps=new Set(spjtV.map(v=>v.pemilik));
  const aktifV=list.filter(v=>v.vstatus==='aktif');
  const eligTot=list.filter(v=>v.eligible).length;
  const sudahE=list.filter(v=>v.eligible&&v.paid).length;
  /* Masih Aktif = eligible, belum bayar, TAPI belum masuk periode/lewat JT (jatuh tempo masih jauh) -> bukan tunggakan */
  const belumJT=list.filter(v=>v.eligible&&!v.paid&&v.st==='belum').length;
  /* Belum Bayar (beneran nunggak) = eligible, belum bayar, DAN sudah masuk periode SPJT atau lewat JT */
  const belumE=list.filter(v=>v.eligible&&!v.paid&&(v.st==='lewat'||v.st==='periode')).length;
  return {
    spjtComp:comps.size, spjtVeh:spjtV.length,
    lewat:list.filter(v=>v.st==='lewat'&&v.eligible).length,
    total:aktifV.length,
    paid:aktifV.filter(v=>v.paid).length,
    eligTot, sudahE, belumJT, belumE,
    /* Kepatuhan = (sudah bayar + masih aktif/belum JT) : kendaraan terdata (eligible) */
    rate:eligTot?Math.round((sudahE+belumJT)/eligTot*1000)/10:0,
    issued:list.filter(v=>v.issuedAt).length,
    paidAfter:list.filter(v=>v.paidAfter).length,
    unpaidAfter:list.filter(v=>v.issuedAt&&!v.paid).length,
    nomSum:list.filter(v=>v.eligible&&v.paid&&v.nominal!==''&&v.nominal!=null&&+v.nominal>0).reduce((a,v)=>a+ +v.nominal,0)
  };
}
function renderKPI(){
  const setTxt=(id,val)=>{const el=document.getElementById(id); if(el) el.textContent=(typeof val==='number')?val.toLocaleString('id-ID'):val;};
  const potMode=!!(document.getElementById('togPot')||{}).checked;
  const potList=V.filter(v=>!v.mati5);          // kendaraan potensial (mati <=5 th / masih hidup)
  const full=computeStats(V), pot=computeStats(potList);
  const S=potMode?pot:full;                       // sumber angka untuk kartu utama & 2 panel statistik

  /* --- KPI utama (ikut toggle) --- */
  setTxt('kpiPerusahaan',S.spjtComp);
  setTxt('kpiKendaraan',S.spjtVeh);
  setTxt('kpiLewat',S.lewat);
  setTxt('kpiTotal',S.total);
  setTxt('kpiBayar',S.paid);

  /* --- Statistik Pembayaran PKB (ikut toggle) --- */
  setTxt('psPerus',potMode?new Set(potList.map(v=>v.pemilik)).size:Object.keys(COMP).length);
  setTxt('psTotal',S.total);
  setTxt('psSudah',S.sudahE);
  setTxt('psAktif',S.belumJT);
  setTxt('psBelum',S.belumE);
  setTxt('psRateLbl',S.rate+'%');
  const rb=document.getElementById('psRateBar'); if(rb) rb.style.width=Math.min(100,S.rate)+'%';
  const psRateLabel=document.querySelector('#page-dashboard .panel-body .d-flex span');

  /* --- Efektivitas SPJT (ikut toggle) --- */
  setTxt('efIssued',S.issued);
  setTxt('efPaid',S.paidAfter);
  setTxt('efUnpaid',S.unpaidAfter);
  const er=S.issued?Math.round(S.paidAfter/S.issued*1000)/10:0;
  setTxt('efRateLbl',er+'%');
  const eb=document.getElementById('efRateBar'); if(eb) eb.style.width=Math.min(100,er)+'%';

  /* --- Aging: lama belum bayar sejak SPJT diterbitkan (untuk yang issuedAt ada & belum bayar) --- */
  const unpaidList=(potMode?potList:V).filter(v=>v.issuedAt && !v.paid);
  let agB=0,agS=0,agL=0;
  unpaidList.forEach(v=>{
    const days=Math.floor((TODAY-parseJT(v.issuedAt))/86400000);
    if(days<30) agB++; else if(days<=90) agS++; else agL++;
  });
  setTxt('agingBaru',agB); setTxt('agingSedang',agS); setTxt('agingLama',agL);

  const pn=document.getElementById('psNilai');
  if(pn){ const st=pkbStats(potMode?potList:null);
    pn.innerHTML=st.n?('<i class="bi bi-coin"></i> Total nilai PKB dibayar: <b>'+rupiah(st.total)+'</b> &nbsp;\u2022&nbsp; Rata-rata/kendaraan: <b>'+rupiah(st.avgV)+'</b> <span class="text-muted">('+st.n.toLocaleString('id-ID')+' kendaraan bernominal'+(potMode?', potensial':'')+')</span>')
      :'<span class="text-muted"><i class="bi bi-coin"></i> Nilai transaksi PKB belum tersedia \u2014 akan terisi saat impor transaksi memuat kolom nominal.</span>'; }

  renderRealisasiSpjt();

  /* --- Panel Potensi Riil (SELALU tampil, tidak ikut toggle) --- */
  const matiCnt=V.filter(v=>v.mati5).length, aktifFull=full.total;
  setTxt('potTotal',pot.total);
  setTxt('potTotalSub',aktifFull?('dari '+aktifFull.toLocaleString('id-ID')+' aktif'):'');
  setTxt('potMati',matiCnt);
  setTxt('potMatiSub',aktifFull?('\u2248 '+Math.round(matiCnt/(aktifFull+matiCnt)*100)+'% dari total'):'');
  setTxt('potSudah',pot.sudahE);
  setTxt('potAktif',pot.belumJT);
  setTxt('potBelum',pot.belumE);
  setTxt('potLewat',pot.lewat);
  setTxt('potLewatSub',full.lewat?('dari '+full.lewat.toLocaleString('id-ID')+' total lewat JT'):'');
  setTxt('potPerusSpjt',pot.spjtComp);
  setTxt('potKendSpjt',pot.spjtVeh);
  const psPot=potSummary(potList);
  setTxt('potNilai',psPot.annual?rupiah(Math.round(psPot.annual)):'-');
  setTxt('potRateLbl',pot.rate+'%');
  const prb=document.getElementById('potRateBar'); if(prb) prb.style.width=Math.min(100,pot.rate)+'%';
  const prc=document.getElementById('potRateCompare');
  if(prc) prc.innerHTML='Bandingkan: kepatuhan seluruh kendaraan aktif <b>'+full.rate+'%</b> ('+full.sudahE.toLocaleString('id-ID')+'/'+full.eligTot.toLocaleString('id-ID')+') \u2192 tanpa kendaraan mati &gt;5 th naik menjadi <b style="color:#0d6efd">'+pot.rate+'%</b> ('+pot.sudahE.toLocaleString('id-ID')+'/'+pot.eligTot.toLocaleString('id-ID')+').';
  const cutChip=document.getElementById('potCutChip'); if(cutChip) cutChip.textContent='batas: '+fmtID(addMonths(TODAY,-60))+' (5 tahun lalu)';

  /* indikator mode */
  const modeChip=document.getElementById('potModeChip'); if(modeChip) modeChip.style.display=potMode?'':'none';
  if(psRateLabel) psRateLabel.innerHTML=potMode?'Persentase kepatuhan (Sudah Bayar + Belum JT) : Kendaraan Terdata &mdash; potensial, tanpa mati &gt;5 th':'Persentase kepatuhan (Sudah Bayar + Belum Jatuh Tempo) : Kendaraan Terdata';

  document.getElementById('notifBar').innerHTML=
    '<i class="bi bi-megaphone-fill"></i><div>Hari ini ada <b>'+full.spjtComp+' perusahaan</b> dengan <b>'+full.spjtVeh+' kendaraan</b> yang sudah memasuki periode SPJT ('+fmtID(WLO)+' – '+fmtID(WHI)+'). Sebanyak <b>'+full.paid+' kendaraan</b> berstatus <b>Sudah Bayar</b> untuk periode pajak berjalan dan otomatis dikecualikan dari SPJT.</div>';
  document.getElementById('periodePill').textContent=periodeText();
  document.getElementById('periodePill2').textContent=periodeText();
  document.getElementById('todayStr').textContent=fmtID(TODAY);
}

function stBadge(st){
  if(st==='bayar') return '<span class="badge-st st-bayar"><i class="bi bi-check-circle-fill"></i> Sudah Bayar</span>';
  if(st==='lewat') return '<span class="badge-st st-lewat"><span class="dot lewat"></span>Lewat JT</span>';
  if(st==='periode') return '<span class="badge-st st-periode"><span class="dot periode"></span>Periode SPJT</span>';
  return '<span class="badge-st st-belum"><span class="dot belum"></span>Belum</span>';
}
function fmtBayar(v){
  if(v.paid) return '<span class="badge-st st-bayar" title="'+(v.masaAkhir?('Masa pajak s/d '+fmtID(parseJT(v.masaAkhir))):'Tanggal pembayaran PKB')+'"><i class="bi bi-check-circle-fill"></i> '+fmtID(parseJT(v.bayar))+'</span>';
  if(v.bayar) return '<span class="text-muted" title="Pembayaran terakhir; periode berjalan belum dibayar">'+fmtID(parseJT(v.bayar))+' <i class="bi bi-exclamation-circle"></i></span>';
  return '<span class="badge-st" style="background:#f1f4fa;color:#6b7794">Belum Bayar</span>';
}
function vstBadge(v){
  if(v.vstatus && v.vstatus!=='aktif')
    return '<span class="badge-st" style="background:#eceff4;color:#5b6472"><i class="bi bi-slash-circle"></i> '+(VSTAT_LABEL[v.vstatus]||v.vstatus)+'</span>';
  return stBadge(v.st);
}

/* ============ FILTER SETUP ============ */
function fillFilters(){
  const kecs=new Set(), bln=new Set();
  V.forEach(v=>{ if(v.kec && v.kec!=='-') kecs.add(v.kec); if(v.spjt&&v.jt) bln.add(v.jt.getFullYear()+'-'+String(v.jt.getMonth()).padStart(2,'0')); });
  const fk=document.getElementById('filterKec');
  [...kecs].sort().forEach(k=>fk.insertAdjacentHTML('beforeend','<option>'+k+'</option>'));
  const fb=document.getElementById('filterBulan');
  [...bln].sort().forEach(b=>{const[y,m]=b.split('-');fb.insertAdjacentHTML('beforeend','<option value="'+b+'">'+BULAN[+m]+' '+y+'</option>');});
}

/* ============ GERBANG LOGIN (privasi) ============
   Selain Dashboard, semua halaman berisi data perusahaan/kendaraan/tunggakan.
   isLoggedIn() dipakai untuk mengunci render & navigasi halaman² tsb sampai user login. */
function isLoggedIn(){ return !!window.__spjtIsAdmin; }
const LOCKED_PAGES=['perusahaan','kendaraan','spjt','statistik','profiling','peta','riwayat','histori','impor','ekspor','pengaturan'];

/* ============ TABLES ============ */
let dtDash,dtPerusahaan,dtKendaraan,dtSpjt,dtRiwayat,dtDetail;

function renderDash(){
  const rows=Object.values(COMP).filter(c=>c.spjt>0).sort((a,b)=>b.spjt-a.spjt);
  const data=rows.map((c,i)=>{
    const st = c.lewat>0?'lewat':(c.spjt>0?'periode':'belum');
    return [i+1,c.nama,c.kecName,c.total,c.spjt,stBadge(st),
      '<button class="btn btn-sm btn-biru" onclick="openDetail(\''+esc(c.nama)+'\')"><i class="bi bi-eye"></i> Detail</button>'];
  });
  if(dtDash) dtDash.destroy();
  dtDash=$('#tblDash').DataTable({data,dom:'lrtip',pageLength:10,
    columnDefs:[{targets:[3,4,5,6],className:'text-center'}],
    language:dtLang});
}

function renderPerusahaan(){
  if(!isLoggedIn()){ if(dtPerusahaan){ dtPerusahaan.clear().draw(); } return; }
  const rows=Object.values(COMP).sort((a,b)=>a.nama.localeCompare(b.nama));
  const data=rows.map((c,i)=>[i+1,c.nama,
    compAddr(c.nama)?'<span class="small">'+compAddr(c.nama)+' <a href="'+gmapsLink(compAddr(c.nama))+'" target="_blank" rel="noopener" title="Buka di Google Maps" onclick="event.stopPropagation()"><i class="bi bi-geo-alt-fill text-primary"></i></a></span>':'<span class="text-muted small">-</span>',
    compHp(c.nama)?'<span class="small">'+compHp(c.nama)+'</span>':'<span class="text-muted small">-</span>',
    c.kecName,c.total,c.spjt,
    '<button class="btn btn-sm btn-outline-primary" title="Detail" onclick="openDetail(\''+esc(c.nama)+'\')"><i class="bi bi-eye"></i></button> '+
    '<button class="btn btn-sm btn-outline-secondary" title="Edit" onclick="openEditCompany(\''+esc(c.nama)+'\')"><i class="bi bi-pencil"></i></button> '+
    '<button class="btn btn-sm btn-outline-danger" title="Hapus" onclick="delCompany(\''+esc(c.nama)+'\')"><i class="bi bi-trash"></i></button>']);
  if(dtPerusahaan) dtPerusahaan.destroy();
  dtPerusahaan=$('#tblPerusahaan').DataTable({data,pageLength:15,
    columnDefs:[{targets:[5,6,7],className:'text-center'}],language:dtLang});
}

const MATI5_TAG=' <span class="badge-st" style="background:#fdecec;color:#c0392b" title="Akhir masa PKB sudah lewat lebih dari 5 tahun">mati &gt;5 th</span>';
function potFilter(list,f){ return f==='p'?list.filter(v=>!v.mati5):(f==='n'?list.filter(v=>v.mati5):list); }
function renderKendaraan(){
  if(!isLoggedIn()){ if(dtKendaraan){ dtKendaraan.clear().draw(); } return; }
  const f=(document.getElementById('fltPotensi')||{value:''}).value||'';
  const list=potFilter(V,f);
  const data=list.map(v=>[v.nopol,v.pemilik,v.jenis,v.merk,v.model,v.tahun,fmtID(v.jt)+(v.mati5?MATI5_TAG:''),fmtBayar(v),vstBadge(v),
    '<button class="btn btn-sm btn-outline-secondary" title="Ubah status" onclick="openStatus(\''+esc(v.id)+'\')"><i class="bi bi-toggles"></i></button> '+
    '<button class="btn btn-sm btn-outline-primary" title="Edit data" onclick="openEditV(\''+esc(v.id)+'\')"><i class="bi bi-pencil"></i></button> '+
    '<button class="btn btn-sm btn-outline-danger" title="Hapus" onclick="delV(\''+esc(v.id)+'\')"><i class="bi bi-trash"></i></button>']);
  if(dtKendaraan) dtKendaraan.destroy();
  dtKendaraan=$('#tblKendaraan').DataTable({data,pageLength:15,deferRender:true,
    columnDefs:[{targets:[5,7,8,9],className:'text-center'}],language:dtLang,
    createdRow:(row,d,i)=>{const v=list[i]; if(v.vstatus==='aktif'){ if(v.st==='periode')row.classList.add('row-periode'); if(v.st==='lewat')row.classList.add('row-lewat'); }}});
}

function renderSpjt(){
  if(!isLoggedIn()){ if(dtSpjt){ dtSpjt.clear().draw(); } return; }
  const spjtV=V.filter(v=>v.spjt).sort((a,b)=>a.jt-b.jt);
  const data=spjtV.map(v=>{
    const sisa=Math.round((v.jt-TODAY)/86400000);
    const c=COMP[v.pemilik];
    const kendPerus=c?c.total:1;
    const punyaTunggakan=c && c.lewat>0;
    const perusLink='<a href="javascript:void(0)" class="fw-semibold" onclick="openDetail(\''+esc(v.pemilik)+'\')">'+(v.pemilik||'-')+'</a>';
    const tunggakanBadge=punyaTunggakan
      ? '<span class="badge-st" style="background:#fdecec;color:#c0392b"><i class="bi bi-exclamation-triangle"></i> Ada ('+c.lewat+')</span>'
      : '<span class="text-muted">-</span>';
    return [v.nopol,perusLink,v.kec,v.merk,v.model,v.tahun,fmtID(v.jt),'<b>'+sisa+'</b> hari',kendPerus,tunggakanBadge];
  });
  if(dtSpjt) dtSpjt.destroy();
  dtSpjt=$('#tblSpjt').DataTable({data,pageLength:15,deferRender:true,
    columnDefs:[{targets:[5,7,8,9],className:'text-center'}],language:dtLang});
}

const dtLang={search:"Cari:",lengthMenu:"Tampil _MENU_",info:"_START_–_END_ dari _TOTAL_",
  paginate:{next:"›",previous:"‹"},zeroRecords:"Tidak ada data",infoEmpty:"Tidak ada data",
  infoFiltered:"(disaring dari _MAX_)"};

/* Dashboard search & filter wiring */
function wireDashControls(){
  $('#searchDash').on('keyup',function(){ dtDash.search(this.value).draw(); });
  $('#filterKec').on('change',applyDashFilter);
  $('#filterBulan').on('change',applyDashFilter);
}
function applyDashFilter(){
  const kec=$('#filterKec').val(), bln=$('#filterBulan').val();
  const rows=Object.values(COMP).filter(c=>{
    if(c.spjt<=0) return false;
    if(kec && c.kecName!==kec) return false;
    if(bln){ const[y,m]=bln.split('-'); return c.vs.some(v=>v.spjt&&v.jt&&v.jt.getFullYear()==y&&v.jt.getMonth()==m); }
    return true;
  }).sort((a,b)=>b.spjt-a.spjt);
  const data=rows.map((c,i)=>{
    let cnt=c.spjt;
    if(bln){const[y,m]=bln.split('-');cnt=c.vs.filter(v=>v.spjt&&v.jt&&v.jt.getFullYear()==y&&v.jt.getMonth()==m).length;}
    const st=c.lewat>0?'lewat':'periode';
    return [i+1,c.nama,c.kecName,c.total,cnt,stBadge(st),
      '<button class="btn btn-sm btn-biru" onclick="openDetail(\''+esc(c.nama)+'\')"><i class="bi bi-eye"></i> Detail</button>'];
  });
  dtDash.clear().rows.add(data).draw();
}

/* ============ DETAIL MODAL ============ */
let curComp=null;
function esc(s){ return (s||'').replace(/'/g,"\\'").replace(/"/g,'&quot;'); }
function periodKey(){ return WLO.getFullYear()+String(WLO.getMonth()+1).padStart(2,'0'); }
function progKey(name){ return 'spjt_prog_'+periodKey()+'_'+name; }
function buktiKey(name){ return 'spjt_bukti_'+periodKey()+'_'+name; }

function renderDetailVehicles(){
  if(!curComp) return;
  const f=(document.getElementById('dmFltPotensi')||{value:''}).value||'';
  // urutan: SPJT dulu, lalu lewat JT, lalu tanggal jatuh tempo
  const vs=potFilter(curComp.vs,f).slice().sort((a,b)=>{
    if(a.spjt!==b.spjt) return a.spjt?-1:1;
    if(a.st==='lewat'&&b.st!=='lewat')return -1; if(b.st==='lewat'&&a.st!=='lewat')return 1;
    return (a.jt||0)-(b.jt||0);
  });
  const data=vs.map(v=>[v.nopol,v.jenis,v.merk,v.model,v.tahun,fmtID(v.jt)+(v.mati5?MATI5_TAG:''),fmtBayar(v),
    v.issuedAt?(fmtID(parseJT(v.issuedAt))+(v.paidAfter?' <i class="bi bi-check-circle-fill" style="color:#0d8a5f" title="Bayar setelah SPJT"></i>':(!v.paid?' <i class="bi bi-exclamation-circle-fill text-danger" title="Belum bayar setelah SPJT"></i>':''))):'<span class="text-muted">-</span>',
    stBadge(v.st),
    '<button class="btn btn-sm btn-outline-secondary" title="Ubah status kendaraan" onclick="openStatus(\''+esc(v.id)+'\')"><i class="bi bi-toggles"></i></button>']);
  if(dtDetail) dtDetail.destroy();
  dtDetail=$('#tblDetail').DataTable({data,pageLength:10,order:[],
    columnDefs:[{targets:[4,6,7,8,9],className:'text-center'}],language:dtLang,
    createdRow:(row,d,i)=>{if(vs[i].st==='periode')row.classList.add('row-periode');if(vs[i].st==='lewat')row.classList.add('row-lewat');}});
}
function openDetail(name){
  if(!isLoggedIn()){
    toast('Silakan login untuk melihat detail perusahaan.');
    try{ document.getElementById('spjtAdminBtn').click(); }catch(e){}
    return;
  }
  curComp=COMP[name]; if(!curComp) return;
  document.getElementById('dmName').textContent=name;
  const spjtN=curComp.spjt;
  const _al=compAddr(name); const _hp=compHp(name);
  document.getElementById('dmMeta').innerHTML=(_al?'<i class="bi bi-house"></i> '+_al+' <a href="'+gmapsLink(_al)+'" target="_blank" rel="noopener" title="Buka di Google Maps"><i class="bi bi-geo-alt-fill text-primary"></i> Buka di Maps</a><br>':'')+(_hp?'<i class="bi bi-telephone"></i> '+_hp+'<br>':'')+'<i class="bi bi-geo-alt"></i> '+curComp.kecName+
    ' &nbsp;•&nbsp; Total kendaraan: <b>'+curComp.total+'</b>'+
    ' &nbsp;•&nbsp; Potensial: <b style="color:#0d6efd">'+curComp.vs.filter(v=>!v.mati5).length+'</b>'+
    ' &nbsp;•&nbsp; Tidak potensial (mati &gt;5 th): <b style="color:#c0392b">'+curComp.vs.filter(v=>v.mati5).length+'</b>'+
    ' &nbsp;•&nbsp; Sudah Bayar: <b style="color:#0d8a5f">'+(curComp.bayar||0)+'</b>'+
    ' &nbsp;•&nbsp; Masih Aktif (Belum JT): <b style="color:#0d6efd">'+(curComp.aktifBlmJT||0)+'</b>'+
    ' &nbsp;•&nbsp; Belum Bayar: <b class="text-danger">'+(curComp.belum||0)+'</b>'+
    ' &nbsp;•&nbsp; Masuk SPJT periode ini: <b class="text-warning">'+spjtN+'</b>'+
    ' &nbsp;•&nbsp; Kendaraan keluar (histori): <b style="color:#5b6472">'+((curComp.exVs||[]).length)+'</b>'+
    '<br><i class="bi bi-envelope-check"></i> Pernah diberi SPJT: <b>'+(curComp.issued||0)+'</b>'+
    ' &nbsp;•&nbsp; Sudah bayar setelah SPJT: <b style="color:#0d8a5f">'+(curComp.paidAfter||0)+'</b>'+
    ' &nbsp;•&nbsp; Masih belum bayar setelah SPJT: <b class="text-danger">'+(curComp.unpaidAfter||0)+'</b>';
  // rekap per jenis kendaraan
  const pj=pkbPerJenis(curComp.vs);
  let tT=0,tB=0,tN=0,tS=0;
  document.getElementById('tbJenisBody').innerHTML=pj.map(o=>{
    tT+=o.total;tB+=o.bayar;tN+=o.nomCnt;tS+=o.sum;
    return '<tr><td>'+jenisLabel(o.jenis)+'</td><td class="text-center">'+o.total+'</td>'+
      '<td class="text-center" style="color:#0d8a5f">'+o.bayar+'</td>'+
      '<td class="text-center">'+o.nomCnt+'</td>'+
      '<td class="text-end">'+(o.sum?rupiah(o.sum):'<span class="text-muted">-</span>')+'</td>'+
      '<td class="text-end">'+(o.nomCnt?rupiah(Math.round(o.sum/o.nomCnt)):'<span class="text-muted">-</span>')+'</td></tr>';
  }).join('');
  document.getElementById('tbJenisFoot').innerHTML='<td>Total</td><td class="text-center">'+tT+'</td>'+
    '<td class="text-center" style="color:#0d8a5f">'+tB+'</td><td class="text-center">'+tN+'</td>'+
    '<td class="text-end">'+(tS?rupiah(tS):'-')+'</td>'+
    '<td class="text-end">'+(tN?rupiah(Math.round(tS/tN)):'-')+'</td>';
  // daftar kendaraan aktif (dengan filter potensial)
  document.getElementById('dmFltPotensi').value='';
  renderDetailVehicles();
  // Riwayat kendaraan keluar (dijual/mutasi/dll) — tetap tercatat di profil perusahaan
  const ex=curComp.exVs||[];
  const exWrap=document.getElementById('dmExWrap');
  if(ex.length){
    exWrap.classList.remove('d-none');
    document.getElementById('tbExBody').innerHTML=ex.map(v=>
      '<tr><td>'+v.nopol+'</td><td>'+((v.merk||'')+' '+(v.model||'')).trim()+'</td>'+
      '<td class="text-center">'+(v.tahun||'-')+'</td>'+
      '<td class="text-center"><span class="badge-st" style="background:#eceff4;color:#5b6472"><i class="bi bi-slash-circle"></i> '+(VSTAT_LABEL[v.vstatus]||v.vstatus)+'</span></td>'+
      '<td>'+(v.note?'<span class="small">'+v.note+'</span>':'<span class="text-muted small">-</span>')+'</td>'+
      '<td class="small">'+(v.ref&&v.ref.upd?v.ref.upd:'-')+'</td>'+
      '<td class="text-center"><button class="btn btn-sm btn-outline-secondary" title="Ubah status (mis. aktifkan kembali)" onclick="openStatus(\''+esc(v.id)+'\')"><i class="bi bi-toggles"></i></button></td></tr>').join('');
  }else{
    exWrap.classList.add('d-none');
    document.getElementById('tbExBody').innerHTML='';
  }
  // progress
  const p=+(localStorage.getItem(progKey(name))||0);
  document.getElementById('dmProgSel').value=p; renderSteps(p);
  const b=localStorage.getItem(buktiKey(name));
  const th=document.getElementById('dmBuktiThumb');
  if(b){th.src=b;th.classList.remove('d-none');} else th.classList.add('d-none');
  document.getElementById('btnGenerate').onclick=()=>generateDOCX(curComp);
  const togS=document.getElementById('togSTPD'); if(togS) togS.checked=false;
  const djab=document.getElementById('dmJabatan'), dpej=document.getElementById('dmPejabat'), dnip=document.getElementById('dmNip');
  if(djab) djab.value=SET.jabatan||DEF_SET.jabatan;
  if(dpej) dpej.value=SET.pejabat||DEF_SET.pejabat;
  if(dnip) dnip.value=SET.nip||DEF_SET.nip;
  const togTtd=document.getElementById('togSimpanTTD'); if(togTtd) togTtd.checked=false;
  updateGenerateLabel();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('detailModal')).show();
}
function updateGenerateLabel(){
  const stpd=!!(document.getElementById('togSTPD')||{}).checked;
  const btn=document.getElementById('btnGenerate');
  if(btn) btn.innerHTML='<i class="bi bi-file-earmark-word"></i> Generate '+(stpd?'STPD':'SPJT')+' (Word)';
}
function renderSteps(p){
  const labels=['Belum dibuat','Sudah dibuat','Sudah dikirim','Diterima'];
  document.getElementById('dmSteps').innerHTML=labels.map((l,i)=>
    '<div class="step'+(i<=p?' done':'')+'">'+l+'</div>').join('');
}
function saveProgress(){
  if(!curComp) return;
  const p=+document.getElementById('dmProgSel').value;
  localStorage.setItem(progKey(curComp.nama),p); renderSteps(p);
  // Pastikan ada baris Riwayat SPJT untuk perusahaan + periode ini meski surat belum di-Generate,
  // sehingga perubahan progres (mis. "Diterima") langsung tampil di Riwayat SPJT.
  if(p>=1){
    const a=getRiwayat(), pk=periodKey();
    const ex=a.find(r=>r.nama===curComp.nama && r.periode===pk);
    if(!ex){
      let vs=curComp.vs.filter(v=>v.spjt);
      if(!vs.length) vs=curComp.vs.filter(v=>v.st==='lewat' && v.eligible);
      if(!vs.length) vs=curComp.vs.filter(v=>v.eligible);
      toast('Progres disimpan');
      recordRiwayat('(blm digenerate)', curComp.nama, vs.length, vs.map(v=>v.nopol)); // memanggil rebuildAll → refreshRiwayat
      return;
    }
  }
  toast('Progres disimpan');
  refreshRiwayat();
}
function uploadBukti(e){
  const f=e.target.files[0]; if(!f||!curComp) return;
  const r=new FileReader();
  r.onload=()=>{ try{ localStorage.setItem(buktiKey(curComp.nama),r.result);
    const th=document.getElementById('dmBuktiThumb'); th.src=r.result; th.classList.remove('d-none'); toast('Bukti tersimpan');
    }catch(err){ alert('Gambar terlalu besar untuk disimpan. Gunakan foto beresolusi lebih kecil.'); } };
  r.readAsDataURL(f);
}

/* ============ SURAT (WORD via template SRIKANDI) ============ */
function b64ToUint8(b64){ const bin=atob(b64); const a=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i); return a; }
function xmlEsc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function lampiranTableXML(vs){
  const W=[560,1700,3760,900,2110];
  const cell=(t,w,bold,center)=>{
    const jc=center?'<w:jc w:val="center"/>':''; const b=bold?'<w:b/>':''; const shd=bold?'<w:shd w:val="clear" w:fill="D9E2F3"/>':'';
    return '<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/>'+shd+'<w:vAlign w:val="center"/></w:tcPr>'+
      '<w:p><w:pPr>'+jc+'<w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'+b+'<w:sz w:val="20"/></w:rPr>'+
      '<w:t xml:space="preserve">'+xmlEsc(t)+'</w:t></w:r></w:p></w:tc>';
  };
  const tr=cs=>'<w:tr>'+cs.join('')+'</w:tr>';
  const border='<w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(s=>'<w:'+s+' w:val="single" w:sz="4" w:space="0" w:color="000000"/>').join('')+'</w:tblBorders>';
  const grid=W.map(w=>'<w:gridCol w:w="'+w+'"/>').join('');
  const hdr=['No','No. Polisi','Merk / Model','Tahun','Jatuh Tempo'];
  let rows='<w:tr><w:trPr><w:tblHeader/></w:trPr>'+hdr.map((h,i)=>cell(h,W[i],true,true)).join('')+'</w:tr>';
  vs.forEach((v,i)=>{ rows+=tr([cell(i+1,W[0],false,true),cell(v.nopol,W[1]),cell((v.merk+' '+v.model).trim(),W[2]),cell(v.tahun,W[3],false,true),cell(fmtID(v.jt),W[4],false,true)]); });
  return '<w:tbl><w:tblPr><w:tblW w:w="9030" w:type="dxa"/>'+border+'<w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid>'+grid+'</w:tblGrid>'+rows+'</w:tbl>';
}

/* --- Jumlah lembar lampiran daftar kendaraan (bisa diubah di ROWS_PER_LEMBAR) --- */
const ROWS_PER_LEMBAR = 30; // perkiraan jumlah baris kendaraan per lembar
function terbilang(n){
  const s=['nol','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan','sepuluh','sebelas'];
  n=Math.floor(n);
  if(n<12) return s[n];
  if(n<20) return terbilang(n-10)+' belas';
  if(n<100){ const p=Math.floor(n/10), r=n%10; return s[p]+' puluh'+(r? ' '+s[r]:''); }
  if(n<200) return 'seratus'+(n-100? ' '+terbilang(n-100):'');
  if(n<1000){ const p=Math.floor(n/100), r=n%100; return s[p]+' ratus'+(r? ' '+terbilang(r):''); }
  return String(n);
}
function lampiranLembar(count){
  const lembar=Math.max(1, Math.ceil(count/ROWS_PER_LEMBAR));
  return lembar+' ('+terbilang(lembar)+') lembar';
}

/* ============ ROLE AKUN (Pendataan vs Penagihan) ============
   Diisi dari User Metadata Supabase Auth ({"role":"penagihan"}), diekspos lewat window.__spjtUserRole
   oleh skrip login di bagian bawah file. Default 'pendataan' (akses penuh) bila tidak diketahui. */
function currentUserRole(){ return window.__spjtUserRole || 'pendataan'; }
function currentUserLabel(){ return window.__spjtUserEmail || (currentUserRole()==='penagihan'?'Penagihan':'Pendataan'); }
function generateDOCX(c){
  if(currentUserRole()==='penagihan'){ alert('Generate SPJT hanya bisa dilakukan oleh akun Pendataan.'); return; }
  if(typeof JSZip==='undefined'){ alert('Pustaka pembuat Word (JSZip) belum termuat. Pastikan komputer terhubung internet, lalu muat ulang halaman.'); return; }
  const isSTPD=!!(document.getElementById('togSTPD')||{}).checked;
  let vs;
  if(isSTPD){
    /* STPD: HANYA kendaraan yang sudah lewat jatuh tempo */
    vs=c.vs.filter(v=>v.st==='lewat' && v.eligible).sort((a,b)=>a.jt-b.jt);
    if(vs.length===0){ alert('Perusahaan ini tidak punya kendaraan yang lewat jatuh tempo. STPD tidak dibuat.'); return; }
  }else{
    const spjtVs=c.vs.filter(v=>v.spjt).sort((a,b)=>a.jt-b.jt);
    vs = spjtVs.length? spjtVs : c.vs.filter(v=>v.st==='lewat' && v.eligible);
    if(vs.length===0){ if(!confirm('Perusahaan ini tidak punya kendaraan pada periode SPJT. Tetap buat surat untuk semua kendaraan aktif?')) return; vs=c.vs.filter(v=>v.eligible); }
    if(vs.length===0){ alert('Tidak ada kendaraan aktif untuk dibuatkan surat.'); return; }
  }
  const seq=nextSeq();
  /* Nomor Surat & Hal SENGAJA tidak diisi otomatis — nomor surat resmi & perihal diisi manual
     oleh petugas agendaris sebelum surat dikirim, sesuai alur kerja instansi. */
  const djab=document.getElementById('dmJabatan'), dpej=document.getElementById('dmPejabat'), dnip=document.getElementById('dmNip');
  const jabatanVal=(djab&&djab.value.trim())||SET.jabatan||DEF_SET.jabatan;
  const pejabatVal=(dpej&&dpej.value.trim())||SET.pejabat||DEF_SET.pejabat;
  const nipVal=(dnip&&dnip.value.trim())||SET.nip||DEF_SET.nip;
  if((document.getElementById('togSimpanTTD')||{}).checked){
    SET={...SET, jabatan:jabatanVal, pejabat:pejabatVal, nip:nipVal};
    localStorage.setItem('spjt_set', JSON.stringify(SET));
    try{ fillSettingsForm(); }catch(e){}
  }
  const tokens={
    KOTA: SET.kota||DEF_SET.kota,
    TANGGAL: fmtID(TODAY),
    NOMOR: '${nomor_naskah}',
    SIFAT: isSTPD?(SET.stpdSifat||DEF_SET.stpdSifat):(SET.sifat||DEF_SET.sifat),
    HAL: '${hal}',
    ISI1: isSTPD?(SET.stpdIsi1||DEF_SET.stpdIsi1):(SET.isi1||DEF_SET.isi1),
    ISI2: isSTPD?(SET.stpdIsi2||DEF_SET.stpdIsi2):(SET.isi2||DEF_SET.isi2),
    ISI3: isSTPD?(SET.stpdIsi3||DEF_SET.stpdIsi3):(SET.isi3||DEF_SET.isi3),
    PENUTUP: isSTPD?(SET.stpdPenutup||DEF_SET.stpdPenutup):(SET.penutup||DEF_SET.penutup),
    JABATAN: jabatanVal,
    PEJABAT: pejabatVal,
    NIP: nipVal
  };
  JSZip.loadAsync(b64ToUint8(TPL_B64)).then(zip=>
    zip.file('word/document.xml').async('string').then(xml=>{
      xml=xml.split('{{PERUSAHAAN}}').join(xmlEsc(c.nama));
      xml=xml.split('{{LAMPIRAN}}').join(xmlEsc(lampiranLembar(vs.length)));
      Object.keys(tokens).forEach(k=>{ xml=xml.split('{{'+k+'}}').join(xmlEsc(String(tokens[k]))); });
      xml=xml.replace(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?\{\{LAMPIRAN_TABLE\}\}[\s\S]*?<\/w:p>/, lampiranTableXML(vs));
      zip.file('word/document.xml', xml);
      return zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
    })
  ).then(blob=>{
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url;
    a.download=(isSTPD?'STPD_':'SPJT_')+c.nama.replace(/[^a-z0-9]/gi,'_').slice(0,40)+'.docx';
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    if(isSTPD){
      /* STPD tidak dicatat ke riwayat penerbitan SPJT (spjt_riwayat) supaya tidak mengganggu
         statistik Efektivitas SPJT, yang secara khusus mengukur pembayaran SETELAH peringatan SPJT.
         Tetap dicatat di Log Perubahan Data untuk audit. */
      logHist('Generate STPD', c.nama+' — '+vs.length+' kendaraan lewat jatuh tempo (Draft-'+String(seq).padStart(3,'0')+')');
      toast('Surat STPD (Word) dibuat untuk '+c.nama);
    }else{
      recordRiwayat('Draft-'+String(seq).padStart(3,'0'), c.nama, vs.length, vs.map(v=>v.nopol));
      logHist('Generate Surat', c.nama+' — '+vs.length+' kendaraan — Nomor Draft-'+String(seq).padStart(3,'0'));
      toast('Surat SPJT (Word) dibuat untuk '+c.nama);
    }
  }).catch(e=>{ alert('Gagal membuat Word: '+e.message); });
}

/* ============ RIWAYAT ============ */
/* Set berisi "nama|periode" entri yang baru DIUBAH secara lokal sejak push terakhir ke awan.
   Dipakai bootstrap Supabase untuk menggabungkan (merge) perubahan per-baris, bukan menimpa
   seluruh riwayat, supaya dua perangkat yang mengedit perusahaan berbeda tidak saling menimpa. */
window.__spjtRiwayatDirty = window.__spjtRiwayatDirty || new Set();
function markRiwayatDirty(nama,periode){ window.__spjtRiwayatDirty.add(nama+'|'+periode); }
function getRiwayat(){ try{return JSON.parse(localStorage.getItem('spjt_riwayat')||'[]');}catch(e){return[];} }
function setRiwayat(a){ localStorage.setItem('spjt_riwayat',JSON.stringify(a)); }
function nextSeq(){ let s=+(localStorage.getItem('spjt_seq')||0)+1; localStorage.setItem('spjt_seq',s); return s; }
function recordRiwayat(nomor,nama,jml,nopols){
  const a=getRiwayat(); const pk=periodKey();
  const iso=toISO(TODAY);
  const ex=a.find(r=>r.nama===nama && r.periode===pk);
  if(ex){
    ex.nomor=nomor; ex.jml=jml; ex.tgl=fmtID(TODAY);
    if(!ex.tglISO) ex.tglISO=iso;
    ex.nopols=[...new Set([...(ex.nopols||[]),...(nopols||[])])];
    ex.oleh=currentUserLabel();
  }
  else a.unshift({nomor,nama,periode:pk,jml,tgl:fmtID(TODAY),tglISO:iso,nopols:nopols||[],oleh:currentUserLabel()});
  markRiwayatDirty(nama,pk);
  setRiwayat(a);
  rebuildAll(); /* statistik efektivitas ikut ter-update otomatis */
}
const PROG_LABELS=['Belum dibuat','Sudah dibuat','Sudah dikirim','Diterima'];
/* Ubah status pengiriman SPJT langsung dari tabel Riwayat.
   Menulis ke key yang PERSIS sama dengan yang dibaca baris tsb (spjt_prog_<periode>_<nama>),
   sehingga status yang ditampilkan selalu konsisten walau beda bulan/periode. */
function setRiwayatProg(periode,nama,val){
  localStorage.setItem('spjt_prog_'+periode+'_'+nama, +val);
  toast('Status SPJT: '+PROG_LABELS[+val]);
  rebuildAll(); /* segarkan tabel + statistik efektivitas */
}
function refreshRiwayat(){
  if(!isLoggedIn()){ if(dtRiwayat){ dtRiwayat.clear().draw(); } return; }
  const a=getRiwayat();
  const ro=document.body.classList.contains('readonly');
  const data=a.map(r=>{
    const p=+(localStorage.getItem('spjt_prog_'+r.periode+'_'+r.nama)||0);
    let statusCell;
    if(ro){
      statusCell='<span class="pill">'+PROG_LABELS[p]+'</span>';
    }else{
      statusCell='<select class="form-select form-select-sm" style="min-width:170px" '+
        'onchange="setRiwayatProg(\''+r.periode+'\',\''+esc(r.nama)+'\',this.value)">'+
        PROG_LABELS.map((l,i)=>'<option value="'+i+'"'+(i===p?' selected':'')+'>'+l+'</option>').join('')+
        '</select>';
    }
    return [r.nomor,r.nama,BULAN[+r.periode.slice(4)-1]+' '+r.periode.slice(0,4),r.jml,r.tgl,
      r.oleh?('<span class="small">'+r.oleh+'</span>'):'<span class="text-muted small">-</span>',statusCell];
  });
  if(dtRiwayat) dtRiwayat.destroy();
  dtRiwayat=$('#tblRiwayat').DataTable({data,pageLength:10,columnDefs:[{targets:[3,6],className:'text-center'}],language:dtLang});
}
function clearRiwayat(){ if(confirm('Hapus seluruh riwayat SPJT? Statistik efektivitas SPJT juga akan direset.')){ getRiwayat().forEach(x=>markRiwayatDirty(x.nama,x.periode)); setRiwayat([]); rebuildAll(); } }

/* ============ IMPORT / EXPORT RIWAYAT PENERBITAN SPJT (pemulihan data) ============ */
const PROG_IN={}; PROG_LABELS.forEach((l,i)=>{ PROG_IN[l.toUpperCase()]=i; });
/* Baca sheet Excel apa adanya lalu cari baris header secara otomatis (beberapa file
   punya judul/baris kosong sebelum header, mis. hasil ekspor daftar kendaraan per surat).
   Mengembalikan array of object seperti sheet_to_json normal, hanya lebih toleran. */
function sheetToRowsSmart(ws){
  const aoa=XLSX.utils.sheet_to_json(ws,{header:1,defval:''});
  let hi=aoa.findIndex(row=>row.some(c=>/no\.?\s*polisi|nopol|perusahaan|kode periode/i.test(String(c))));
  if(hi<0) hi=0;
  const headers=aoa[hi].map(h=>String(h||'').trim());
  return aoa.slice(hi+1).filter(row=>row.some(c=>String(c).trim()!=='')).map(row=>{
    const o={}; headers.forEach((h,i)=>{ if(h) o[h]=row[i]!==undefined?row[i]:''; }); return o;
  });
}
/* Parse tanggal format Indonesia ("20 Juli 2026") atau objek Date (dari cellDates) atau ISO. */
function parseTglID(v){
  if(v instanceof Date && !isNaN(v)) return v;
  const s=String(v||'').trim();
  if(!s) return null;
  let m=s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if(m){ const bi=BULAN.findIndex(b=>b.toLowerCase()===m[2].toLowerCase()); if(bi>=0) return new Date(+m[3],bi,+m[1]); }
  m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(m) return new Date(+m[1],+m[2]-1,+m[3]);
  const d=new Date(s);
  return isNaN(d)?null:d;
}
function riwayatRow(r){
  const p=+(localStorage.getItem('spjt_prog_'+r.periode+'_'+r.nama)||0);
  return {'Nomor Surat':r.nomor||'','Perusahaan':r.nama,'Kode Periode':r.periode,
    'Bulan/Tahun':(BULAN[+r.periode.slice(4)-1]||'')+' '+r.periode.slice(0,4),
    'Jumlah Kendaraan':r.jml||0,'Tanggal Terbit':r.tgl||'','Tanggal Terbit (ISO)':r.tglISO||'',
    'Diinput Oleh':r.oleh||'','Status Progres':PROG_LABELS[p]||'Belum dibuat',
    'Daftar Nopol':(r.nopols||[]).join('; ')};
}
function exportRiwayat(){
  const a=getRiwayat();
  if(!a.length){ alert('Belum ada riwayat penerbitan SPJT untuk diekspor.'); return; }
  const rows=a.map(riwayatRow);
  const panduan=[
    {'Kolom':'Perusahaan','Keterangan':'WAJIB. Nama perusahaan persis seperti di database master. Dipakai untuk pencocokan bersama Kode Periode.'},
    {'Kolom':'Kode Periode','Keterangan':'WAJIB. Format YYYYMM (mis. 202609). Jika kosong, sistem coba baca dari kolom Bulan/Tahun saat impor.'},
    {'Kolom':'Nomor Surat / Jumlah Kendaraan / Tanggal Terbit / Diinput Oleh','Keterangan':'Opsional saat impor. Kosongkan agar nilai lama (jika entri sudah ada) tidak berubah.'},
    {'Kolom':'Status Progres','Keterangan':'Opsional. Salah satu dari: Belum dibuat, Sudah dibuat, Sudah dikirim, Diterima.'},
    {'Kolom':'Daftar Nopol','Keterangan':'Opsional. Dipisah tanda titik-koma ( ; ). Saat impor, nopol digabung dengan yang sudah tersimpan (tidak menghapus).'}];
  xlsxSave([{name:'Riwayat Penerbitan SPJT',rows},{name:'Panduan',rows:panduan}],'SPJT_Riwayat_Penerbitan');
}
/* Menerima DUA bentuk file:
   (1) Format lengkap hasil Export Riwayat Penerbitan SPJT (kolom Perusahaan, Kode Periode, dst)
       -> 1 baris = 1 entri riwayat.
   (2) Format daftar kendaraan per baris (No Polisi, Merk/Model, Tahun, Jatuh Tempo, Tanggal Terbit),
       tanpa kolom Perusahaan -> perusahaan dideteksi otomatis dari database master lewat Nomor Polisi,
       lalu baris-barisnya dikelompokkan per Perusahaan + bulan Tanggal Terbit menjadi 1 entri riwayat. */
function importRiwayat(){
  const f=document.getElementById('importRiwayatFile').files[0];
  const msg=document.getElementById('importRiwayatMsg');
  if(!f){ msg.innerHTML='<span class="text-danger">Pilih file dulu.</span>'; return; }
  const r=new FileReader();
  r.onload=(e)=>{
    try{
      const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array',cellDates:true});
      const sn=wb.SheetNames.find(n=>/riwayat|penerbitan/i.test(n))||wb.SheetNames[0];
      const rows=sheetToRowsSmart(wb.Sheets[sn]);
      const pick=(o,keys)=>{ for(const k of Object.keys(o)){ const kk=k.replace(/\./g,'').replace(/\s+/g,' ').trim().toLowerCase(); if(keys.includes(kk)) return o[k]; } return ''; };
      const byNopol=new Map(); DB.vehicles.forEach(v=>byNopol.set(normNopol(v.nopol),v));

      /* ---- tahap 1: kelompokkan tiap baris file jadi grup per (Perusahaan + Periode) ---- */
      const groups=new Map();
      let invalid=0, notfound=0;
      rows.forEach(o=>{
        let nama=String(pick(o,['perusahaan','nama','nama perusahaan'])).trim();
        const nopolTunggal=String(pick(o,['no polisi','nopol','nomor polisi'])).trim();
        const nopolsRaw=String(pick(o,['daftar nopol'])).trim();
        const rowNopols=nopolsRaw?nopolsRaw.split(/[;,]/).map(s=>s.trim()).filter(Boolean):(nopolTunggal?[nopolTunggal]:[]);

        if(!nama && rowNopols.length){
          for(const np of rowNopols){ const v=byNopol.get(normNopol(np)); if(v){ nama=v.pemilik; break; } }
          if(!nama){ notfound++; return; }
        }
        if(!nama){ invalid++; return; }

        const tglDate=parseTglID(pick(o,['tanggal terbit','tanggal']));
        let periode=String(pick(o,['kode periode','periode'])).trim();
        if(!/^\d{6}$/.test(periode)){
          const bt=String(pick(o,['bulan/tahun','bulan tahun'])).trim();
          const m=bt.match(/([A-Za-z]+)\s+(\d{4})/);
          if(m){ const bi=BULAN.findIndex(b=>b.toLowerCase()===m[1].toLowerCase()); if(bi>=0) periode=m[2]+String(bi+1).padStart(2,'0'); }
        }
        if(!/^\d{6}$/.test(periode) && tglDate) periode=tglDate.getFullYear()+String(tglDate.getMonth()+1).padStart(2,'0');
        if(!/^\d{6}$/.test(periode)){ invalid++; return; }

        const key=nama+'|'+periode;
        let g=groups.get(key);
        if(!g){ g={nama,periode,nomor:'',jml:0,tglDate:null,oleh:'',nopols:new Set(),prog:null}; groups.set(key,g); }
        const nomor=String(pick(o,['nomor surat','nomor'])).trim();
        if(nomor && !g.nomor) g.nomor=nomor;
        const jml=+pick(o,['jumlah kendaraan','jumlah'])||0;
        if(jml>g.jml) g.jml=jml;
        if(tglDate && (!g.tglDate || tglDate>g.tglDate)) g.tglDate=tglDate;
        const oleh=String(pick(o,['diinput oleh','oleh'])).trim();
        if(oleh && !g.oleh) g.oleh=oleh;
        rowNopols.forEach(np=>g.nopols.add(np));
        const statusRaw=String(pick(o,['status progres','status'])).trim().toUpperCase();
        if(PROG_IN[statusRaw]!==undefined) g.prog=PROG_IN[statusRaw];
      });

      /* ---- tahap 2: gabungkan tiap grup ke riwayat tersimpan (sama seperti sebelumnya) ---- */
      const a=getRiwayat();
      let added=0,updated=0,maxSeq=+(localStorage.getItem('spjt_seq')||0);
      groups.forEach(g=>{
        const nopols=[...g.nopols];
        const jml=g.jml||nopols.length;
        const tgl=g.tglDate?fmtID(g.tglDate):'';
        const tglISO=g.tglDate?toISO(g.tglDate):'';
        const ex=a.find(x=>x.nama===g.nama && x.periode===g.periode);
        if(ex){
          if(g.nomor) ex.nomor=g.nomor;
          if(jml) ex.jml=jml;
          if(tgl) ex.tgl=tgl;
          if(tglISO) ex.tglISO=tglISO;
          if(g.oleh) ex.oleh=g.oleh;
          if(nopols.length) ex.nopols=[...new Set([...(ex.nopols||[]),...nopols])];
          updated++;
        }else{
          maxSeq++;
          a.unshift({nomor:g.nomor||('Draft-'+String(maxSeq).padStart(3,'0')),nama:g.nama,periode:g.periode,jml,
            tgl:tgl||fmtID(TODAY),tglISO:tglISO||toISO(TODAY),nopols,oleh:g.oleh||currentUserLabel()});
          added++;
        }
        markRiwayatDirty(g.nama,g.periode);
        if(g.prog!==null) localStorage.setItem('spjt_prog_'+g.periode+'_'+g.nama,g.prog);
      });

      if(added||updated){
        setRiwayat(a);
        if(maxSeq>+(localStorage.getItem('spjt_seq')||0)) localStorage.setItem('spjt_seq',maxSeq);
        logHist('Impor Riwayat Penerbitan SPJT',added+' entri baru ditambahkan, '+updated+' entri diperbarui'
          +(notfound?', '+notfound+' baris nopol tidak dikenali':'')+(invalid?', '+invalid+' baris dilewati':''));
        rebuildAll();
      }
      msg.innerHTML='<span class="'+(added||updated?'text-success':'text-muted')+'">Impor selesai: <b>'+added+'</b> entri baru, <b>'+updated+'</b> entri diperbarui'
        +(notfound?', <span class="text-danger">'+notfound+' baris nomor polisinya tidak ditemukan di database master (perusahaan tidak terdeteksi)</span>':'')
        +(invalid?', <span class="text-danger">'+invalid+' baris dilewati (data tidak lengkap)</span>':'')+'.</span>';
      if(added||updated) toast('Riwayat penerbitan SPJT berhasil diimpor');
    }catch(err){ msg.innerHTML='<span class="text-danger">Gagal: '+err.message+'</span>'; }
  };
  r.readAsArrayBuffer(f);
}

/* ============ STATISTIK ============ */
let ch1,ch2,ch3,chJT,chJTV,chDist;
function renderStats(){
  if(!isLoggedIn()){ return; }
  const SV = V.filter(v=>v.vstatus==='aktif' && !v.mati5);   /* Statistik: hanya kendaraan potensial (<5 tahun) */
  const months=[]; for(let i=0;i<12;i++){const d=addMonths(TODAY,i);months.push({y:d.getFullYear(),m:d.getMonth(),label:BULAN[d.getMonth()].slice(0,3)+' '+String(d.getFullYear()).slice(2)});}
  const perus=[],kend=[],pkb=[];
  months.forEach(mo=>{
    const vs=SV.filter(v=> v.jt && v.jt>=TODAY && v.jt.getFullYear()==mo.y && v.jt.getMonth()==mo.m);
    kend.push(vs.length);
    perus.push(new Set(vs.map(v=>v.pemilik)).size);
    pkb.push(Math.round(vs.reduce((a,v)=>a+(v._pot?v._pot.annual:0),0)));
  });
  const labels=months.map(m=>m.label);
  const mk=(id,ex,cfg)=>{ if(ex)ex.destroy(); return new Chart(document.getElementById(id),cfg); };
  ch1=mk('chartPerusahaan',ch1,{type:'bar',data:{labels,datasets:[{label:'Perusahaan',data:perus,backgroundColor:'#1554c0',borderRadius:5}]},options:optBar()});
  ch2=mk('chartKendaraan',ch2,{type:'bar',data:{labels,datasets:[{label:'Kendaraan',data:kend,backgroundColor:'#e0a800',borderRadius:5}]},options:optBar()});
  ch3=mk('chartPKB',ch3,{type:'line',data:{labels,datasets:[{label:'Estimasi PKB',data:pkb,borderColor:'#1a9e5c',backgroundColor:'rgba(26,158,92,.12)',fill:true,tension:.3}]},
    options:{plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>rupiah(c.raw)}}},scales:{y:{ticks:{callback:v=>'Rp '+(v/1e6)+'jt'}}}}});
  /* --- Kendaraan Jatuh Tempo per Bulan (kendaraan potensial) --- */
  const jtCount=new Array(12).fill(0);
  SV.forEach(v=>{ if(v.jt) jtCount[v.jt.getMonth()]++; });
  if(chJT) chJT.destroy();
  chJT=new Chart(document.getElementById('chartJT'),{type:'bar',
    data:{labels:BULAN,datasets:[{label:'Kendaraan jatuh tempo',data:jtCount,backgroundColor:'#2f6fed'}]},
    options:{plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});
  /* --- Nilai PKB Jatuh Tempo per Bulan (nilai riil tercatat + estimasi berbasis tarif) --- */
  const jtvReal=new Array(12).fill(0), jtvEst=new Array(12).fill(0);
  SV.forEach(v=>{
    if(!v.jt) return;
    const m=v.jt.getMonth();
    if(v.nominal!==''&&v.nominal!=null&&+v.nominal>0) jtvReal[m]+= +v.nominal;
    else jtvEst[m]+= (v._base||0)*tarifFor(addMonths(v.jt,-12));
  });
  const jtvRealR=jtvReal.map(Math.round), jtvEstR=jtvEst.map(Math.round);
  const totReal=jtvRealR.reduce((a,b)=>a+b,0), totAll=totReal+jtvEstR.reduce((a,b)=>a+b,0);
  const monthTot=jtvRealR.map((r,i)=>r+jtvEstR[i]);
  const peak=monthTot.indexOf(Math.max(...monthTot));
  const putV=(id,val)=>{const el=document.getElementById(id); if(el) el.textContent=val;};
  putV('jtvTotal',totAll?rupiah(totAll):'-');
  putV('jtvPeak',totAll?(BULAN[peak]+' ('+rupiah(monthTot[peak])+')'):'-');
  putV('jtvReal',totAll?(Math.round(totReal/totAll*100)+'%'):'-');
  if(chJTV) chJTV.destroy();
  chJTV=new Chart(document.getElementById('chartJTV'),{type:'bar',
    data:{labels:BULAN,datasets:[
      {label:'Nilai PKB riil',data:jtvRealR,backgroundColor:'#1e50b3',stack:'s'},
      {label:'Estimasi (kendaraan tanpa nilai)',data:jtvEstR,backgroundColor:'#9db9f2',stack:'s'}]},
    options:{plugins:{tooltip:{callbacks:{label:c=>c.dataset.label+': '+rupiah(c.raw)}}},
      scales:{x:{stacked:true},y:{stacked:true,beginAtZero:true,ticks:{callback:v=>'Rp '+(v/1e6)+'jt'}}}}});
  /* --- Statistik nilai transaksi PKB (kendaraan potensial) --- */
  const st=pkbStats(SV);
  const put=(id,val)=>{document.getElementById(id).textContent=val;};
  if(!st.n){
    ['pkTotal','pkAvgV','pkAvgC','pkMax','pkMin'].forEach(id=>put(id,'-'));
    document.getElementById('pkEmpty').classList.remove('d-none');
    document.getElementById('chartDistPKB').style.display='none';
    if(chDist){chDist.destroy();chDist=null;}
  }else{
    document.getElementById('pkEmpty').classList.add('d-none');
    document.getElementById('chartDistPKB').style.display='';
    put('pkTotal',rupiah(st.total)); put('pkAvgV',rupiah(st.avgV)); put('pkAvgC',rupiah(st.avgC));
    put('pkMax',rupiah(st.max)); put('pkMin',rupiah(st.min));
    if(chDist) chDist.destroy();
    chDist=new Chart(document.getElementById('chartDistPKB'),{type:'bar',
      data:{labels:st.dist.labels,datasets:[{label:'Jumlah kendaraan',data:st.dist.counts,
        backgroundColor:['#9db9f2','#6f97ee','#2f6fed','#1e50b3','#12336f']}]},
      options:{plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});
  }

  /* --- Ringkasan Potensi PKB Tertagih (Tunggakan) --- */
  const ps=potSummary(SV);
  const putP=(id,val)=>{const el=document.getElementById(id); if(el) el.textContent=val;};
  putP('potTungTotal',ps.total?rupiah(Math.round(ps.total)):'-');
  putP('potTungLama',ps.lama?rupiah(Math.round(ps.lama)):'-');
  putP('potTungBaru',ps.baru?rupiah(Math.round(ps.baru)):'-');
  putP('potTungAnnual',ps.annual?rupiah(Math.round(ps.annual)):'-');
  const noteEl=document.getElementById('potTungNote');
  if(noteEl){
    const pct=x=>(Math.round(x*10000)/100);
    noteEl.innerHTML='<b>Cara B</b>: basis pajak (NJKB × bobot) diturunkan dari nominal PKB yang pernah dibayar &mdash; '
      +'nominal <b>diasumsikan PKB pokok</b> (di luar denda/SWDKLLJ/progresif). '
      +'<b>'+_potMeta.withOwn.toLocaleString('id-ID')+'</b> kendaraan memakai nominalnya sendiri; '
      +'<b>'+_potMeta.est.toLocaleString('id-ID')+'</b> diestimasi dari rata-rata NJKB per jenis kendaraan. '
      +'Tarif <b>'+pct(tarifBaru())+'%</b> untuk masa pajak sejak '+fmtID(tarifCutoffDate())+', <b>'+pct(tarifLama())+'%</b> untuk sebelumnya. '
      +'Tahun menunggak dihitung dari jatuh tempo tiap kendaraan; <b>'+ps.arrears.toLocaleString('id-ID')+'</b> dari '+ps.n.toLocaleString('id-ID')+' kendaraan aktif punya tunggakan. '
      +'<span class="text-muted">Tarif &amp; tanggal batas dapat diubah di Pengaturan.</span>';
  }

  renderRealisasi();
}
function optBar(){ return {plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}; }

/* ============ BADGE PERBANDINGAN BULAN INI VS BULAN LALU ============ */
function growthBadgeHTML(curUang,prevUang){
  if(!prevUang && !curUang) return '';
  if(!prevUang && curUang>0) return '<span style="color:#0d8a5f"><i class="bi bi-arrow-up-short"></i> Baru (bulan lalu: Rp 0)</span>';
  const pct=Math.round((curUang-prevUang)/prevUang*1000)/10;
  if(pct>0) return '<span style="color:#0d8a5f"><i class="bi bi-arrow-up-short"></i> '+pct+'% dari bulan lalu</span>';
  if(pct<0) return '<span style="color:var(--merah)"><i class="bi bi-arrow-down-short"></i> '+Math.abs(pct)+'% dari bulan lalu</span>';
  return '<span class="text-muted">Sama dengan bulan lalu</span>';
}

/* ============ REALISASI PKB PER BULAN (AKTUAL, dari transaksi yang diimpor) ============ */
let chRealisasi;
function buildRealisasi(){
  /* Kelompokkan DB.trans berdasarkan bulan tgBayar (YYYY-MM). 1 baris trans = 1 unit terbayar
     (sudah dideduplikasi per nopol+tgBayar saat impor). Nominal kosong dihitung sebagai 0 untuk total uang,
     tapi tetap dihitung sebagai 1 unit karena kendaraan tetap tercatat bayar pada bulan tsb. */
  const byMonth={};
  DB.trans.forEach(t=>{
    if(!t.tgBayar) return;
    const ym=t.tgBayar.slice(0,7); /* 'YYYY-MM' */
    if(!byMonth[ym]) byMonth[ym]={ym,unit:0,uang:0};
    byMonth[ym].unit++;
    if(t.nominal!==''&&t.nominal!=null&&+t.nominal>0) byMonth[ym].uang+=+t.nominal;
  });
  const rows=Object.values(byMonth).sort((a,b)=>b.ym.localeCompare(a.ym)); /* terbaru dulu */
  return rows;
}
function renderRealisasi(){
  const rows=buildRealisasi();
  const put=(id,v)=>{const el=document.getElementById(id); if(el) el.textContent=v;};
  const tbody=document.querySelector('#tblRealisasi tbody');
  const emptyEl=document.getElementById('realEmpty');
  if(!rows.length){
    put('realTotalUang','-'); put('realTotalUnit','-'); put('realBulanIni','-');
    const growElEmpty=document.getElementById('realGrowth'); if(growElEmpty) growElEmpty.innerHTML='';
    if(tbody) tbody.innerHTML='';
    if(emptyEl) emptyEl.classList.remove('d-none');
    document.getElementById('chartRealisasi').style.display='none';
    if(chRealisasi){ chRealisasi.destroy(); chRealisasi=null; }
    return;
  }
  if(emptyEl) emptyEl.classList.add('d-none');
  document.getElementById('chartRealisasi').style.display='';
  const totUang=rows.reduce((a,r)=>a+r.uang,0);
  const totUnit=rows.reduce((a,r)=>a+r.unit,0);
  put('realTotalUang',rupiah(totUang));
  put('realTotalUnit',totUnit.toLocaleString('id-ID')+' unit');
  const ymNow=TODAY.getFullYear()+'-'+String(TODAY.getMonth()+1).padStart(2,'0');
  const rowNow=rows.find(r=>r.ym===ymNow);
  const biEl=document.getElementById('realBulanIni');
  if(biEl) biEl.innerHTML=rowNow?(rowNow.unit.toLocaleString('id-ID')+' unit &middot; '+rupiah(rowNow.uang)):'0 unit &middot; Rp 0';
  const prevYm=(function(){const d=addMonths(TODAY,-1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');})();
  const rowPrev=rows.find(r=>r.ym===prevYm);
  const growEl=document.getElementById('realGrowth');
  if(growEl) growEl.innerHTML=growthBadgeHTML(rowNow?rowNow.uang:0, rowPrev?rowPrev.uang:0);
  /* Tabel: tampilkan sampai 24 bulan terakhir yang ada datanya */
  if(tbody){
    tbody.innerHTML=rows.slice(0,24).map(r=>{
      const [y,m]=r.ym.split('-');
      const label=BULAN[+m-1]+' '+y;
      const avg=r.unit?Math.round(r.uang/r.unit):0;
      return '<tr><td>'+label+'</td><td class="text-center">'+r.unit.toLocaleString('id-ID')+'</td>'
        +'<td class="text-end">'+(r.uang?rupiah(r.uang):'-')+'</td><td class="text-end">'+(avg?rupiah(avg):'-')+'</td></tr>';
    }).join('');
  }
  /* Chart: urutkan kronologis (lama->baru), maksimal 12 bulan terakhir yang ada data */
  const chronRows=[...rows].sort((a,b)=>a.ym.localeCompare(b.ym)).slice(-12);
  const labels=chronRows.map(r=>{const [y,m]=r.ym.split('-'); return BULAN[+m-1].slice(0,3)+' '+y.slice(2);});
  const dataUang=chronRows.map(r=>Math.round(r.uang));
  const dataUnit=chronRows.map(r=>r.unit);
  if(chRealisasi) chRealisasi.destroy();
  chRealisasi=new Chart(document.getElementById('chartRealisasi'),{
    data:{labels,datasets:[
      {type:'bar',label:'Total Nominal (Rp)',data:dataUang,backgroundColor:'#1a9e5c',yAxisID:'y',order:2},
      {type:'line',label:'Jumlah Unit',data:dataUnit,borderColor:'#e0a800',backgroundColor:'#e0a800',yAxisID:'y1',tension:.3,order:1}
    ]},
    options:{
      interaction:{mode:'index',intersect:false},
      plugins:{tooltip:{callbacks:{label:c=>c.dataset.label+': '+(c.dataset.yAxisID==='y'?rupiah(c.raw):c.raw.toLocaleString('id-ID')+' unit')}}},
      scales:{
        y:{position:'left',beginAtZero:true,ticks:{callback:v=>'Rp '+(v/1e6)+'jt'}},
        y1:{position:'right',beginAtZero:true,ticks:{precision:0},grid:{drawOnChartArea:false}}
      }
    }});
}
function exportRealisasi(){
  const rows=buildRealisasi();
  if(!rows.length){ alert('Belum ada data realisasi untuk diekspor.'); return; }
  const bulanRows=rows.map(r=>{
    const [y,m]=r.ym.split('-');
    return {'Bulan':BULAN[+m-1]+' '+y,'Jumlah Unit':r.unit,'Total Nominal':r.uang||'',
      'Rata-rata per Unit':r.unit?Math.round(r.uang/r.unit):''};
  });
  const detailRows=[...DB.trans].filter(t=>t.tgBayar).sort((a,b)=>String(b.tgBayar).localeCompare(String(a.tgBayar)))
    .map(t=>({'No Polisi':t.nopol,'Pemilik / Perusahaan':t.pemilik||'','Tanggal Bayar':t.tgBayar||'',
      'Masa Awal':t.masaAwal||'','Masa Akhir':t.masaAkhir||'','Nominal':t.nominal!==''&&t.nominal!=null?t.nominal:'',
      'Sumber File':t.sumber||''}));
  const totUang=rows.reduce((a,r)=>a+r.uang,0), totUnit=rows.reduce((a,r)=>a+r.unit,0);
  const ring=[{'Keterangan':'Total Unit Terbayar','Nilai':totUnit},
    {'Keterangan':'Total Nominal Realisasi','Nilai':totUang},
    {'Keterangan':'Jumlah Bulan Tercatat','Nilai':rows.length}];
  xlsxSave([{name:'Realisasi per Bulan',rows:bulanRows},{name:'Detail Transaksi',rows:detailRows},{name:'Ringkasan',rows:ring}],'SPJT_Realisasi_PKB_per_Bulan');
}
/* ============ REALISASI PKB DARI KENDARAAN YANG SUDAH DIBERI SPJT (per Bulan, dashboard) ============ */
let chRealisasiSpjt;
function buildRealisasiSpjt(){
  /* Hanya transaksi bayar yang terjadi SETELAH SPJT diterbitkan untuk nopol tsb.
     issuedAt per nopol diambil dari SPJTIDX (tanggal penerbitan SPJT paling awal). */
  const SPJTIDX=spjtIndex();
  const byMonth={};
  DB.trans.forEach(t=>{
    if(!t.tgBayar) return;
    const k=normNopol(t.nopol);
    const issuedAt=SPJTIDX.get(k);
    if(!issuedAt || t.tgBayar<=issuedAt) return; /* belum pernah diberi SPJT, atau bayar sebelum/sama SPJT diterbitkan */
    const ym=t.tgBayar.slice(0,7);
    if(!byMonth[ym]) byMonth[ym]={ym,unit:0,uang:0};
    byMonth[ym].unit++;
    if(t.nominal!==''&&t.nominal!=null&&+t.nominal>0) byMonth[ym].uang+=+t.nominal;
  });
  return Object.values(byMonth).sort((a,b)=>b.ym.localeCompare(a.ym));
}
function renderRealisasiSpjt(){
  const elChart=document.getElementById('chartRealisasiSpjt');
  if(!elChart) return; /* panel belum ada di DOM (mis. halaman lain) */
  const rows=buildRealisasiSpjt();
  const put=(id,v)=>{const el=document.getElementById(id); if(el) el.textContent=v;};
  const tbody=document.querySelector('#tblRealisasiSpjt tbody');
  const emptyEl=document.getElementById('rsEmpty');
  if(!rows.length){
    put('rsTotalUang','-'); put('rsTotalUnit','-'); put('rsBulanIni','-');
    const growElEmptyR=document.getElementById('rsGrowth'); if(growElEmptyR) growElEmptyR.innerHTML='';
    if(tbody) tbody.innerHTML='';
    if(emptyEl) emptyEl.classList.remove('d-none');
    elChart.style.display='none';
    if(chRealisasiSpjt){ chRealisasiSpjt.destroy(); chRealisasiSpjt=null; }
    const sel=document.getElementById('rsRankMonth');
    if(sel) sel.innerHTML='';
    const rtbody=document.querySelector('#tblRankingSpjt tbody');
    if(rtbody) rtbody.innerHTML='';
    const remptyEl=document.getElementById('rsRankEmpty');
    if(remptyEl) remptyEl.classList.remove('d-none');
    return;
  }
  if(emptyEl) emptyEl.classList.add('d-none');
  elChart.style.display='';
  const totUang=rows.reduce((a,r)=>a+r.uang,0);
  const totUnit=rows.reduce((a,r)=>a+r.unit,0);
  put('rsTotalUang',rupiah(totUang));
  put('rsTotalUnit',totUnit.toLocaleString('id-ID')+' unit');
  const ymNow=TODAY.getFullYear()+'-'+String(TODAY.getMonth()+1).padStart(2,'0');
  const rowNow=rows.find(r=>r.ym===ymNow);
  const biEl=document.getElementById('rsBulanIni');
  if(biEl) biEl.innerHTML=rowNow?(rowNow.unit.toLocaleString('id-ID')+' unit &middot; '+rupiah(rowNow.uang)):'0 unit &middot; Rp 0';
  const prevYmR=(function(){const d=addMonths(TODAY,-1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');})();
  const rowPrevR=rows.find(r=>r.ym===prevYmR);
  const growElR=document.getElementById('rsGrowth');
  if(growElR) growElR.innerHTML=growthBadgeHTML(rowNow?rowNow.uang:0, rowPrevR?rowPrevR.uang:0);
  if(tbody){
    tbody.innerHTML=rows.slice(0,24).map(r=>{
      const [y,m]=r.ym.split('-');
      const label=BULAN[+m-1]+' '+y;
      const avg=r.unit?Math.round(r.uang/r.unit):0;
      return '<tr><td>'+label+'</td><td class="text-center">'+r.unit.toLocaleString('id-ID')+'</td>'
        +'<td class="text-end">'+(r.uang?rupiah(r.uang):'-')+'</td><td class="text-end">'+(avg?rupiah(avg):'-')+'</td></tr>';
    }).join('');
  }
  const chronRows=[...rows].sort((a,b)=>a.ym.localeCompare(b.ym)).slice(-12);
  const labels=chronRows.map(r=>{const [y,m]=r.ym.split('-'); return BULAN[+m-1].slice(0,3)+' '+y.slice(2);});
  const dataUang=chronRows.map(r=>Math.round(r.uang));
  const dataUnit=chronRows.map(r=>r.unit);
  if(chRealisasiSpjt) chRealisasiSpjt.destroy();
  chRealisasiSpjt=new Chart(elChart,{
    data:{labels,datasets:[
      {type:'bar',label:'Total Nominal (Rp)',data:dataUang,backgroundColor:'#0d6efd',yAxisID:'y',order:2},
      {type:'line',label:'Jumlah Unit',data:dataUnit,borderColor:'#0d8a5f',backgroundColor:'#0d8a5f',yAxisID:'y1',tension:.3,order:1}
    ]},
    options:{
      interaction:{mode:'index',intersect:false},
      plugins:{tooltip:{callbacks:{label:c=>c.dataset.label+': '+(c.dataset.yAxisID==='y'?rupiah(c.raw):c.raw.toLocaleString('id-ID')+' unit')}}},
      scales:{
        y:{position:'left',beginAtZero:true,ticks:{callback:v=>'Rp '+(v/1e6)+'jt'}},
        y1:{position:'right',beginAtZero:true,ticks:{precision:0},grid:{drawOnChartArea:false}}
      }
    }});

  /* --- Dropdown bulan untuk ranking perusahaan --- */
  const sel=document.getElementById('rsRankMonth');
  if(sel){
    const prevVal=sel.value;
    sel.innerHTML=rows.map(r=>{
      const [y,m]=r.ym.split('-');
      return '<option value="'+r.ym+'">'+BULAN[+m-1]+' '+y+'</option>';
    }).join('');
    /* pertahankan pilihan sebelumnya bila masih ada di daftar; kalau tidak, pakai bulan berjalan bila ada, atau bulan terbaru */
    if(prevVal && rows.some(r=>r.ym===prevVal)) sel.value=prevVal;
    else if(rows.some(r=>r.ym===ymNow)) sel.value=ymNow;
    else sel.value=rows[0].ym;
    sel.onchange=renderRankingSpjt;
  }
  renderRankingSpjt();
}
function buildRealisasiSpjtByCompany(ym){
  /* Sama seperti buildRealisasiSpjt(), tapi dikelompokkan per perusahaan untuk satu bulan tertentu */
  const SPJTIDX=spjtIndex();
  const byComp={};
  DB.trans.forEach(t=>{
    if(!t.tgBayar || t.tgBayar.slice(0,7)!==ym) return;
    const issuedAt=SPJTIDX.get(normNopol(t.nopol));
    if(!issuedAt || t.tgBayar<=issuedAt) return;
    const key=t.pemilik||'(Tanpa Nama)';
    if(!byComp[key]) byComp[key]={pemilik:key,unit:0,uang:0};
    byComp[key].unit++;
    if(t.nominal!==''&&t.nominal!=null&&+t.nominal>0) byComp[key].uang+=+t.nominal;
  });
  return Object.values(byComp).sort((a,b)=>b.uang-a.uang || b.unit-a.unit);
}
function renderRankingSpjt(){
  const sel=document.getElementById('rsRankMonth');
  const tbody=document.querySelector('#tblRankingSpjt tbody');
  const emptyEl=document.getElementById('rsRankEmpty');
  if(!sel || !sel.value){
    if(tbody) tbody.innerHTML='';
    if(emptyEl) emptyEl.classList.remove('d-none');
    return;
  }
  const rows=buildRealisasiSpjtByCompany(sel.value);
  if(!rows.length){
    if(tbody) tbody.innerHTML='';
    if(emptyEl) emptyEl.classList.remove('d-none');
    return;
  }
  if(emptyEl) emptyEl.classList.add('d-none');
  if(tbody){
    tbody.innerHTML=rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+r.pemilik+'</td>'
      +'<td class="text-center">'+r.unit.toLocaleString('id-ID')+'</td>'
      +'<td class="text-end">'+(r.uang?rupiah(r.uang):'-')+'</td></tr>').join('');
  }
}
function exportRealisasiSpjt(){
  const rows=buildRealisasiSpjt();
  if(!rows.length){ alert('Belum ada data realisasi dari SPJT untuk diekspor.'); return; }
  const bulanRows=rows.map(r=>{
    const [y,m]=r.ym.split('-');
    return {'Bulan':BULAN[+m-1]+' '+y,'Jumlah Unit':r.unit,'Total Nominal':r.uang||'',
      'Rata-rata per Unit':r.unit?Math.round(r.uang/r.unit):''};
  });
  const SPJTIDX=spjtIndex();
  const detailRows=DB.trans.filter(t=>{
    if(!t.tgBayar) return false;
    const issuedAt=SPJTIDX.get(normNopol(t.nopol));
    return issuedAt && t.tgBayar>issuedAt;
  }).sort((a,b)=>String(b.tgBayar).localeCompare(String(a.tgBayar)))
    .map(t=>({'No Polisi':t.nopol,'Pemilik / Perusahaan':t.pemilik||'',
      'Tanggal SPJT Diterbitkan':SPJTIDX.get(normNopol(t.nopol))||'','Tanggal Bayar':t.tgBayar||'',
      'Nominal':t.nominal!==''&&t.nominal!=null?t.nominal:'','Sumber File':t.sumber||''}));
  const totUang=rows.reduce((a,r)=>a+r.uang,0), totUnit=rows.reduce((a,r)=>a+r.unit,0);
  const ring=[{'Keterangan':'Total Unit (Bayar setelah SPJT)','Nilai':totUnit},
    {'Keterangan':'Total Nominal Realisasi dari SPJT','Nilai':totUang},
    {'Keterangan':'Jumlah Bulan Tercatat','Nilai':rows.length}];
  xlsxSave([{name:'Realisasi SPJT per Bulan',rows:bulanRows},{name:'Detail Transaksi',rows:detailRows},{name:'Ringkasan',rows:ring}],'SPJT_Realisasi_dari_SPJT_per_Bulan');
}

/* ============ PETA ============ */
const KEC_COORD={
 'Samarinda Ulu':[-0.4869,117.1300],'Samarinda Ilir':[-0.5000,117.1600],
 'Samarinda Utara':[-0.4300,117.1500],'Samarinda Kota':[-0.4980,117.1450],
 'Samarinda Seberang':[-0.5250,117.1350],'Sungai Kunjang':[-0.4950,117.1050],
 'Sungai Pinang':[-0.4700,117.1700],'Sambutan':[-0.5100,117.1900],
 'Palaran':[-0.5700,117.1550],'Loa Janan Ilir':[-0.5450,117.1150],
 'Sungai Ilir':[-0.4600,117.1550]
};
let map,mapDone=false;
/* Coba tentukan kecamatan sebuah perusahaan dari teks alamatnya, dengan mencocokkan
   nama-nama kecamatan yang dikenal (KEC_COORD) sebagai potongan kata di alamat.
   Dipakai sebagai fallback ketika field kecamatan pada data kendaraan kosong,
   supaya perusahaan tetap otomatis muncul di peta selama alamatnya terbaca. */
function kecFromAddr(nama){
  const al=(compAddr(nama)||'').toUpperCase();
  if(!al) return null;
  let best=null;
  Object.keys(KEC_COORD).forEach(k=>{
    if(al.indexOf(k.toUpperCase())!==-1){ if(!best||k.length>best.length) best=k; }
  });
  return best;
}
function gmapsLink(addr){ return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(addr); }
function renderPeta(){
  if(!isLoggedIn()){
    if(window._petaMarkers && map){ window._petaMarkers.forEach(m=>map.removeLayer(m)); window._petaMarkers=[]; }
    return;
  }
  if(!mapDone){ map=L.map('map').setView([-0.4980,117.145],12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'© OpenStreetMap'}).addTo(map);
    mapDone=true;
  }
  if(window._petaMarkers) window._petaMarkers.forEach(m=>map.removeLayer(m));
  window._petaMarkers=[];
  const agg={};
  V.forEach(v=>{
    let kec=(v.kec&&v.kec!=='-'&&KEC_COORD[v.kec])?v.kec:kecFromAddr(v.pemilik);
    if(!kec||!KEC_COORD[kec])return;
    if(!agg[kec])agg[kec]={total:0,spjt:0,lewat:0,comp:new Map()};
    const a=agg[kec]; a.total++; if(v.spjt)a.spjt++; if(v.st==='lewat'&&v.eligible)a.lewat++;
    if(!a.comp.has(v.pemilik)) a.comp.set(v.pemilik,{total:0,spjt:0,lewat:0});
    const cc=a.comp.get(v.pemilik); cc.total++; if(v.spjt)cc.spjt++; if(v.st==='lewat'&&v.eligible)cc.lewat++;
  });
  Object.entries(agg).forEach(([k,a])=>{
    const col=a.lewat>0?'#d63b3b':(a.spjt>0?'#e0a800':'#1a9e5c');
    const comps=[...a.comp.entries()].sort((x,y)=>(y[1].lewat-x[1].lewat)||(y[1].total-x[1].total));
    const listHtml=comps.map(([nama,cc])=>{
      const addr=compAddr(nama);
      const warn=cc.lewat>0
        ? ' <span style="color:#c0392b;font-weight:600"><i class="bi bi-exclamation-triangle-fill"></i> '+cc.lewat+' nunggak</span>'
        : (cc.spjt>0?' <span style="color:#8a6400;font-weight:600">• '+cc.spjt+' SPJT</span>':'');
      const mapIco=addr?' <a href="'+gmapsLink(addr)+'" target="_blank" rel="noopener" title="Buka di Google Maps" onclick="event.stopPropagation()"><i class="bi bi-geo-alt"></i></a>':'';
      return '<div class="py-1 border-bottom"><a href="javascript:void(0)" onclick="map.closePopup();openDetail(\''+esc(nama)+'\')">'+nama+'</a>'+mapIco+
        ' <span class="text-muted">('+cc.total+' kend.)</span>'+warn+'</div>';
    }).join('');
    const marker=L.circleMarker(KEC_COORD[k],{radius:10+Math.min(a.total,25)/2,color:col,fillColor:col,fillOpacity:.6,weight:2})
     .addTo(map).bindPopup('<div style="max-width:340px;max-height:320px;overflow-y:auto"><b>'+k+'</b><br>Perusahaan: '+a.comp.size+' · Kendaraan: '+a.total+' · Masuk SPJT: '+a.spjt+' · Lewat JT: '+a.lewat+'<hr class="my-1">'+listHtml+'</div>');
    window._petaMarkers.push(marker);
  });
  setTimeout(()=>map.invalidateSize(),200);
}

/* ============ SETTINGS UI ============ */
function fillSettingsForm(){
  setKota.value=SET.kota; setJabatan.value=SET.jabatan; setPejabat.value=SET.pejabat;
  setPangkat.value=SET.pangkat; setNip.value=SET.nip; setNomor.value=SET.nomor;
  setSifat.value=SET.sifat; setHal.value=SET.hal; setTarif.value=SET.tarif;
  document.getElementById('setTarifBaru').value=((+SET.tarifBaru||0.008)*100);
  document.getElementById('setTarifLama').value=((+SET.tarifLama||0.0175)*100);
  document.getElementById('setTarifCutoff').value=SET.tarifCutoff||'2025-01-05';
  document.getElementById('setIsi1').value=SET.isi1||DEF_SET.isi1;
  document.getElementById('setIsi2').value=SET.isi2||DEF_SET.isi2;
  document.getElementById('setIsi3').value=SET.isi3||DEF_SET.isi3;
  document.getElementById('setPenutup').value=SET.penutup||DEF_SET.penutup;
  document.getElementById('setStpdNomor').value=SET.stpdNomor||DEF_SET.stpdNomor;
  document.getElementById('setStpdSifat').value=SET.stpdSifat||DEF_SET.stpdSifat;
  document.getElementById('setStpdHal').value=SET.stpdHal||DEF_SET.stpdHal;
  document.getElementById('setStpdIsi1').value=SET.stpdIsi1||DEF_SET.stpdIsi1;
  document.getElementById('setStpdIsi2').value=SET.stpdIsi2||DEF_SET.stpdIsi2;
  document.getElementById('setStpdIsi3').value=SET.stpdIsi3||DEF_SET.stpdIsi3;
  document.getElementById('setStpdPenutup').value=SET.stpdPenutup||DEF_SET.stpdPenutup;
}
function saveSettings(){
  const tb=parseFloat(document.getElementById('setTarifBaru').value);
  const tl=parseFloat(document.getElementById('setTarifLama').value);
  const tc=document.getElementById('setTarifCutoff').value||'2025-01-05';
  SET={kota:setKota.value,jabatan:setJabatan.value,pejabat:setPejabat.value,pangkat:setPangkat.value,
    nip:setNip.value,nomor:setNomor.value,sifat:setSifat.value,hal:setHal.value,tarif:+setTarif.value||0,
    tarifBaru:isFinite(tb)?tb/100:0.008, tarifLama:isFinite(tl)?tl/100:0.0175, tarifCutoff:tc,
    isi1:document.getElementById('setIsi1').value||DEF_SET.isi1,
    isi2:document.getElementById('setIsi2').value||DEF_SET.isi2,
    isi3:document.getElementById('setIsi3').value||DEF_SET.isi3,
    penutup:document.getElementById('setPenutup').value||DEF_SET.penutup,
    stpdNomor:document.getElementById('setStpdNomor').value||DEF_SET.stpdNomor,
    stpdSifat:document.getElementById('setStpdSifat').value||DEF_SET.stpdSifat,
    stpdHal:document.getElementById('setStpdHal').value||DEF_SET.stpdHal,
    stpdIsi1:document.getElementById('setStpdIsi1').value||DEF_SET.stpdIsi1,
    stpdIsi2:document.getElementById('setStpdIsi2').value||DEF_SET.stpdIsi2,
    stpdIsi3:document.getElementById('setStpdIsi3').value||DEF_SET.stpdIsi3,
    stpdPenutup:document.getElementById('setStpdPenutup').value||DEF_SET.stpdPenutup};
  localStorage.setItem('spjt_set',JSON.stringify(SET));
  applyPotensi(); renderStats(); renderKPI(); renderProfiling(); toast('Pengaturan disimpan');
}

/* ============ IMPORT (rewrite + histori) ============ */
function importExcel(){
  const f=document.getElementById('importFile').files[0];
  if(!f){ document.getElementById('importMsg').innerHTML='<span class="text-danger">Pilih file dulu.</span>'; return; }
  const r=new FileReader();
  r.onload=(e)=>{
    try{
      const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array',cellDates:true});
      const sn=wb.SheetNames.includes('db')?'db':wb.SheetNames[0];
      const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{defval:''});
      const nr=rows.map(o=>{
        const jt=o['tgl akhir fix']||o['tg_akhir_pkb']||o['tanggal_jatuh_tempo']||'';
        const jstr=jt instanceof Date?jt.toISOString().slice(0,10):String(jt).slice(0,10);
        return {nopol:String(o.no_polisi||o.nomor_polisi||'').trim(),pemilik:String(o.nm_pemilik||o.nama_perusahaan||'').trim(),
          jenis:String(o.kd_jenis_kb||o.jenis||'').trim(),merk:String(o.nm_merek_kb||o.merk||'').trim(),
          model:String(o.nm_model_kb||o.model||'').trim(),tahun:o.th_rakitan||o.tahun||'',jt:jstr,
          cc:o.jumlah_cc||'',notice:String(o.no_notice||'').trim(),
          hp:String(o.no_hp||o.nomor_hp||o.hp||o.whatsapp||o.wa||'').trim()};
      }).filter(x=>x.nopol&&x.pemilik);
      const today=fmtID(TODAY);
      window._canonIdx=null; nr.forEach(x=>{ x.pemilik=unifyCompanyName(x.pemilik); if(x.hp && x.pemilik) setCompHp(x.pemilik,x.hp); });
      const newSet=new Map(); nr.forEach(x=>newSet.set(x.nopol,x));
      const byNopol=new Map(); DB.vehicles.forEach(v=>byNopol.set(v.nopol,v));
      let updated=0,added=0,removed=0;
      newSet.forEach((x,nopol)=>{
        let v=byNopol.get(nopol);
        if(v && v.vstatus!=='dihapus'){
          v.jt=x.jt||v.jt; v.merk=x.merk||v.merk; v.model=x.model||v.model; v.tahun=x.tahun||v.tahun;
          v.cc=x.cc||v.cc; v.pemilik=x.pemilik||v.pemilik; if(x.jenis)v.jenis=x.jenis; if(x.notice)v.notice=x.notice;
          v.present=true; v.upd=today; updated++;
        }else if(!v){
          DB.vehicles.push({id:nopol,nopol:nopol,pemilik:x.pemilik,kec:'',jenis:x.jenis,merk:x.merk,model:x.model,
            tahun:x.tahun,jt:x.jt,cc:x.cc,notice:x.notice,vstatus:'aktif',present:true,source:'impor',note:'',upd:today});
          byNopol.set(nopol,DB.vehicles[DB.vehicles.length-1]); added++;
        }
      });
      DB.vehicles.forEach(v=>{
        if(v.present && v.vstatus!=='dihapus' && v.source!=='manual' && !newSet.has(v.nopol)){
          v.present=false; v.vstatus='nonaktif'; v.note=(v.note?v.note+'; ':'')+'Nopol hilang dari data terbaru → dicatat non-aktif (impor '+today+')'; v.upd=today; removed++;
        }
      });
      DB.history.unshift({ts:nowStr(),aksi:'Impor Excel',ket:updated+' diperbarui, '+added+' ditambah, '+removed+' dicatat non-aktif — nama perusahaan dibakukan; histori tetap tersimpan',oleh:currentUserLabel()});
      window._canonIdx=null; saveDB(); rebuildAll();
      document.getElementById('importMsg').innerHTML='<span class="text-success">Impor selesai: '+updated+' diperbarui, '+added+' ditambah, '+removed+' dicatat non-aktif.</span>';
      toast('Data berhasil diperbarui dari Excel');
    }catch(err){ document.getElementById('importMsg').innerHTML='<span class="text-danger">Gagal: '+err.message+'</span>'; }
  };
  r.readAsArrayBuffer(f);
}
function resetData(){
  if(!confirm('Kembalikan ke data asli bawaan (2026)? Semua perubahan & histori akan dihapus.')) return;
  localStorage.removeItem(DB_KEY); localStorage.removeItem(DB_KEY_LEGACY); initDB(); rebuildAll(); renderTransLog();
  document.getElementById('importMsg').innerHTML='<span class="text-success">Data asli dipulihkan.</span>';
}

/* ============ IMPOR TRANSAKSI BULANAN ============ */
function importTrans(){
  const inp=document.getElementById('importTransFile');
  const files=[...(inp.files||[])];
  const msg=document.getElementById('importTransMsg');
  if(!files.length){ msg.innerHTML='<span class="text-danger">Pilih file transaksi (.xlsx) dulu.</span>'; return; }
  msg.innerHTML='<span class="text-muted"><i class="bi bi-hourglass-split"></i> Memproses '+files.length+' file…</span>';
  const byNopol=new Map(); DB.vehicles.forEach(v=>byNopol.set(normNopol(v.nopol),v));
  const byName=new Map(); DB.vehicles.forEach(v=>{const k=String(v.pemilik||'').replace(/\s+/g,' ').trim().toUpperCase(); if(k&&!byName.has(k)) byName.set(k,v.pemilik);});
  const seen=new Set(DB.trans.map(t=>normNopol(t.nopol)+'|'+(t.tgBayar||'')));
  let matched=0,unmatched=0,dups=0,total=0,done=0,addrUpd=0,addedV=0;
  const errs=[];
  const pick=(o,keys)=>{ for(const k of keys){ if(o[k]!==undefined && o[k]!=='') return o[k]; } return ''; };
  files.forEach(f=>{
    const r=new FileReader();
    r.onload=(e)=>{
      try{
        const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array',cellDates:true});
        const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''});
        rows.forEach(o=>{
          total++;
          const np=String(pick(o,['no_polisi','nopol','nomor_polisi','no polisi','NO_POLISI'])).trim();
          if(!np) return;
          const tb=toISO(pick(o,['tg_bayar','tanggal_bayar','tgl_bayar','TG_BAYAR']));
          const ma=toISO(pick(o,['tg_awal_pkb','masa_awal','tg_awal_stnk']));
          const mk=toISO(pick(o,['tg_akhir_pkb','masa_akhir','masa_pajak','tg_akhir_stnk']));
          let v=byNopol.get(normNopol(np));
          if(!v){
            /* nopol di luar master: sinkronkan alamat via nama; bila pemiliknya
               perusahaan terdaftar, kendaraan otomatis DITAMBAHKAN ke master */
            const nmF=String(pick(o,['nm_pemilik','pemilik','nama_pemilik'])).replace(/\s+/g,' ').trim().toUpperCase();
            let compN=byName.get(nmF);
            if(!compN){ unmatched++; return; }
            compN=unifyCompanyName(compN);
            v={id:String(np).trim(),nopol:String(np).trim(),pemilik:compN,kec:'',
              jenis:String(pick(o,['kd_jenis_kb','jenis'])).trim(),
              merk:String(pick(o,['nm_merek_kb','merk','merek'])).trim(),
              model:String(pick(o,['nm_model_kb','model'])).trim(),
              tahun:pick(o,['th_rakitan','tahun'])||'',jt:mk||'',cc:pick(o,['jumlah_cc','cc'])||'',notice:'',
              bayar:'',masaAwal:'',masaAkhir:'',nominal:'',
              vstatus:'aktif',present:true,source:'transaksi',
              note:'Ditambahkan otomatis dari impor transaksi ('+f.name+')',upd:fmtID(TODAY)};
            DB.vehicles.push(v); byNopol.set(normNopol(np),v); addedV++;
          }
          const nom=parseNom(pick(o,['bea_pkb_pok','bea_pkb_pokok','pokok_pkb','nominal_pkb','jumlah_pkb','nominal','pkb','pkb_pokok','jumlah_bayar','total_pkb','beban_pkb','nilai_pkb','jml_pkb']));
          /* sinkronisasi alamat perusahaan (pakai transaksi terbaru) */
          const alRaw=String(pick(o,['al_pemilik','alamat','alamat_pemilik','al pemilik'])).trim();
          const ktRaw=String(pick(o,['kota','kabupaten','kab_kota'])).trim();
          const alFull=alRaw?(alRaw+(ktRaw && alRaw.toUpperCase().indexOf(ktRaw.toUpperCase())<0?', '+ktRaw:'')):'';
          if(alFull && setCompAddr(v.pemilik,alFull,tb)) addrUpd++;
          const sig=normNopol(v.nopol)+'|'+(tb||'');
          if(seen.has(sig)){ dups++; return; }
          seen.add(sig);
          DB.trans.push({nopol:v.nopol,pemilik:v.pemilik,tgBayar:tb,masaAwal:ma,masaAkhir:mk,nominal:nom,sumber:f.name,ts:nowStr()});
          if(!v.bayar || (tb && tb>v.bayar)){
            if(tb) v.bayar=tb;
            if(ma) v.masaAwal=ma;
            if(mk) v.masaAkhir=mk;
            if(nom!=='') v.nominal=nom;
            v.upd=fmtID(TODAY);
          }
          matched++;
        });
      }catch(err){ errs.push(f.name+': '+err.message); }
      done++;
      if(done===files.length){
        DB.history.unshift({ts:nowStr(),aksi:'Impor Transaksi',ket:matched+' transaksi dicocokkan, '+addedV+' kendaraan perusahaan baru ditambahkan ke master, '+dups+' duplikat dilewati, '+unmatched+' nopol di luar database ('+files.map(x=>x.name).join(', ')+')',oleh:currentUserLabel()});
        saveDB(); rebuildAll(); renderTransLog();
        msg.innerHTML='<span class="text-success">Selesai: <b>'+matched+'</b> transaksi dicocokkan & status kendaraan diperbarui; <b>'+addedV+'</b> kendaraan perusahaan baru ditambahkan ke master; <b>'+addrUpd+'</b> alamat perusahaan disinkronkan; <b>'+dups+'</b> duplikat dilewati; <b>'+unmatched+'</b> nopol milik pihak di luar database (diabaikan) dari total '+total+' baris.</span>'+(errs.length?'<br><span class="text-danger">'+errs.join('<br>')+'</span>':'');
        toast('Transaksi bulanan berhasil diimpor');
        inp.value='';
      }
    };
    r.readAsArrayBuffer(f);
  });
}

let dtTrans;
function renderTransLog(){
  if(!isLoggedIn()){ if(dtTrans){ dtTrans.clear().draw(); } return; }
  const list=[...DB.trans].reverse();
  document.getElementById('transCountPill').textContent=DB.trans.length.toLocaleString('id-ID')+' transaksi';
  const data=list.map(t=>[t.nopol,t.pemilik||'-',
    t.tgBayar?fmtID(parseJT(t.tgBayar)):'-',
    (t.masaAwal||t.masaAkhir)?((t.masaAwal?fmtID(parseJT(t.masaAwal)):'?')+' s/d '+(t.masaAkhir?fmtID(parseJT(t.masaAkhir)):'?')):'-',
    t.nominal!==''&&t.nominal!=null?rupiah(t.nominal):'-',
    t.sumber||'-',t.ts||'-']);
  if(dtTrans) dtTrans.destroy();
  dtTrans=$('#tblTrans').DataTable({data,pageLength:10,deferRender:true,order:[],
    columnDefs:[{targets:[4],className:'text-center'}],language:dtLang});
}

/* ============ PROFILING PERUSAHAAN ============ */
let dtProfil,PROFIL=[];
/* ============ SKALA KEPATUHAN WP (per perusahaan) ============ */
function kepatuhanTier(skor){
  if(skor==null) return {label:'Belum Ada Data',color:'#8a94a3'};
  if(skor>=90) return {label:'Sangat Patuh',color:'#0d8a5f'};
  if(skor>=75) return {label:'Patuh',color:'#1554c0'};
  if(skor>=50) return {label:'Cukup Patuh',color:'#e0a800'};
  if(skor>=25) return {label:'Kurang Patuh',color:'#e07800'};
  return {label:'Tidak Patuh',color:'var(--merah)'};
}
function buildProfiling(){
  const withNom=V.filter(v=>v.vstatus==='aktif'&&v.nominal!==''&&v.nominal!=null&&+v.nominal>0);
  PROFIL=Object.values(COMP).filter(c=>c.total>0).map(c=>{
    const noms=c.vs.filter(v=>v.nominal!==''&&v.nominal!=null&&+v.nominal>0).map(v=>+v.nominal);
    const sum=noms.reduce((a,b)=>a+b,0);
    let est=0,tung=0;
    c.vs.forEach(v=>{ if(v._pot){ est+=v._pot.annual; tung+=v._pot.total; } });
    /* Skor kepatuhan = persentase kendaraan aktif yang sudah bayar ATAU belum jatuh tempo (sama seperti metrik Kepatuhan global) */
    const skor=c.total?Math.round((c.bayar+c.aktifBlmJT)/c.total*1000)/10:null;
    const tier=kepatuhanTier(skor);
    return {nama:c.nama,alamat:compAddr(c.nama),total:c.total,nomCnt:noms.length,
      sum:Math.round(sum),avg:noms.length?Math.round(sum/noms.length):0,
      est:Math.round(est),tung:Math.round(tung),skor:skor,tierLabel:tier.label,tierColor:tier.color};
  }).sort((a,b)=>{
    const sa=a.skor==null?-1:a.skor, sb=b.skor==null?-1:b.skor;
    if(sb!==sa) return sb-sa;   /* skala: paling patuh (selalu tepat waktu) di atas, paling tidak patuh di bawah */
    return b.est-a.est;
  });
  return {withNomLen:withNom.length};
}
function renderProfiling(){
  if(!isLoggedIn()){ if(dtProfil){ dtProfil.clear().draw(); } return; }
  const g=buildProfiling();
  const put=(id,v)=>{document.getElementById(id).textContent=v;};
  put('prComp',PROFIL.length.toLocaleString('id-ID'));
  put('prVeh',V.filter(v=>v.vstatus==='aktif').length.toLocaleString('id-ID'));
  put('prVehNom',g.withNomLen.toLocaleString('id-ID'));
  const totNilai=PROFIL.reduce((a,p)=>a+p.sum,0);
  const totEst=PROFIL.reduce((a,p)=>a+p.est,0);
  put('prNilai',totNilai?rupiah(totNilai):'-');
  put('prEst',totEst?rupiah(totEst):'-');
  /* --- Ringkasan skala kepatuhan (dihitung dari SELURUH perusahaan, tidak ikut filter) --- */
  const cnt={'Sangat Patuh':0,'Patuh':0,'Cukup Patuh':0,'Kurang Patuh':0,'Tidak Patuh':0};
  PROFIL.forEach(p=>{ if(cnt[p.tierLabel]!==undefined) cnt[p.tierLabel]++; });
  put('krSangat',cnt['Sangat Patuh']); put('krPatuh',cnt['Patuh']); put('krCukup',cnt['Cukup Patuh']);
  put('krKurang',cnt['Kurang Patuh']); put('krTidak',cnt['Tidak Patuh']);
  /* --- Terapkan filter kategori kepatuhan (bila dipilih) --- */
  const filterSel=document.getElementById('filterPatuh');
  const filterVal=filterSel?filterSel.value:'';
  const listShown=filterVal?PROFIL.filter(p=>p.tierLabel===filterVal):PROFIL;
  const rp=(n)=>n?rupiah(n):'';
  const data=listShown.map((p,i)=>[i+1,
    '<a href="#" class="prof-link" data-comp="'+esc(p.nama)+'">'+p.nama+'</a>',
    p.alamat?'<span class="small">'+p.alamat+'</span>':'<span class="text-muted small">-</span>',
    p.total,p.nomCnt,p.sum||'',p.avg||'',p.est||'',
    {skor:p.skor,label:p.tierLabel,color:p.tierColor}]);
  if(dtProfil) dtProfil.destroy();
  dtProfil=$('#tblProfil').DataTable({data,pageLength:15,deferRender:true,order:[],
    columnDefs:[
      {targets:[3,4],className:'text-center'},
      {targets:[5,6,7],className:'text-end',
       render:(d,t)=>t==='display'?(d===''?'<span class="text-muted">-</span>':rupiah(d)):(d===''?0:d)},
      {targets:[8],className:'text-center',
       render:(d,t)=>{
         if(t==='display') return '<span class="badge" style="background:'+d.color+'">'+d.label+(d.skor!=null?' ('+d.skor+'%)':'')+'</span>';
         if(t==='sort'||t==='type') return d.skor==null?-1:d.skor;
         return d.label+(d.skor!=null?' '+d.skor+'%':''); /* dipakai untuk kotak pencarian */
       }}
    ],language:dtLang});
  $('#tblProfil').off('click','.prof-link').on('click','.prof-link',function(e){
    e.preventDefault(); openDetail($(this).data('comp'));
  });
}
function exportProfiling(){
  buildProfiling();
  if(!PROFIL.length){ alert('Belum ada data perusahaan.'); return; }
  const filterSel=document.getElementById('filterPatuh');
  const filterVal=filterSel?filterSel.value:'';
  const listExp=filterVal?PROFIL.filter(p=>p.tierLabel===filterVal):PROFIL;
  const rows=listExp.map((p,i)=>({'No':i+1,'Perusahaan':p.nama,'Alamat Perusahaan':p.alamat||'','No. HP Perusahaan':compHp(p.nama),
    'Jumlah Kendaraan':p.total,'Kendaraan Bernilai PKB':p.nomCnt,
    'Total Nilai PKB (riil)':p.sum||'','Rata-rata per Kendaraan':p.avg||'',
    'Estimasi PKB per Tahun':p.est||'','Estimasi Potensi Tunggakan':p.tung||'',
    'Skor Kepatuhan (%)':p.skor!=null?p.skor:'','Kategori Kepatuhan':p.tierLabel}));
  const totNilai=PROFIL.reduce((a,p)=>a+p.sum,0), totEst=PROFIL.reduce((a,p)=>a+p.est,0), totTung=PROFIL.reduce((a,p)=>a+p.tung,0);
  const ring=[{'Keterangan':'Total Perusahaan','Nilai':PROFIL.length},
    {'Keterangan':'Total Kendaraan','Nilai':V.length},
    {'Keterangan':'Kendaraan Bernilai PKB','Nilai':V.filter(v=>v.nominal!==''&&v.nominal!=null&&+v.nominal>0).length},
    {'Keterangan':'Total Nilai PKB (riil)','Nilai':totNilai},
    {'Keterangan':'Estimasi Total PKB per Tahun','Nilai':totEst},
    {'Keterangan':'Estimasi Potensi Tunggakan','Nilai':totTung}];
  const cnt={'Sangat Patuh':0,'Patuh':0,'Cukup Patuh':0,'Kurang Patuh':0,'Tidak Patuh':0,'Belum Ada Data':0};
  PROFIL.forEach(p=>{ if(cnt[p.tierLabel]!==undefined) cnt[p.tierLabel]++; });
  const skala=Object.keys(cnt).map(k=>({'Kategori Kepatuhan':k,'Jumlah Perusahaan':cnt[k]}));
  const perJenis=[];
  Object.values(COMP).filter(c=>c.total>0).forEach(c=>{
    pkbPerJenis(c.vs).forEach(o=>perJenis.push({'Perusahaan':c.nama,'Jenis Kendaraan':jenisLabel(o.jenis),
      'Jml Kendaraan':o.total,'Sudah Bayar':o.bayar,'Bernilai PKB':o.nomCnt,
      'Total PKB Dibayar':o.sum||'','Rata-rata per Kendaraan':o.nomCnt?Math.round(o.sum/o.nomCnt):''}));
  });
  xlsxSave([{name:'Profiling Perusahaan',rows},{name:'Skala Kepatuhan',rows:skala},{name:'Rekap per Jenis',rows:perJenis},{name:'Ringkasan',rows:ring}],'SPJT_Profiling_Perusahaan');
}

/* ============ EXPORT EXCEL ============ */
function xlsxSave(sheets,fname){
  if(typeof XLSX==='undefined'||!XLSX.writeFile){ alert('Pustaka Excel (SheetJS) belum termuat. Pastikan koneksi internet aktif lalu muat ulang halaman.'); return; }
  const wb=XLSX.utils.book_new();
  sheets.forEach(s=>XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(s.rows),s.name.slice(0,31)));
  const d=new Date(), stamp=d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
  XLSX.writeFile(wb,fname+'_'+stamp+'.xlsx');
  toast('File Excel diunduh');
}
function vRow(v,extra){
  const base={'No Polisi':v.nopol,'Pemilik / Perusahaan':v.pemilik,'Alamat Perusahaan':compAddr(v.pemilik),'No. HP Perusahaan':compHp(v.pemilik),'Kecamatan':v.kec||'','Jenis':v.jenis||'',
    'Merk':v.merk||'','Model':v.model||'','Tahun':v.tahun||'','Jatuh Tempo PKB':v.jt&&v.jt.toISOString?v.jt.toISOString().slice(0,10):(v.jtRaw||v.jt||''),
    'CC':v.cc||'','No Notice':(v.ref?v.ref.notice:v.notice)||''};
  return Object.assign(base,extra||{});
}
function payCols(v){
  return {'Status Bayar':(v.paid!==undefined?v.paid:isPaidCurrent(v))?'Sudah Bayar':'Belum Bayar',
    'Tanggal Bayar':v.bayar||'','Masa Pajak Awal':v.masaAwal||'','Masa Pajak Akhir':v.masaAkhir||'',
    'Nominal PKB':v.nominal!==''&&v.nominal!=null?v.nominal:''};
}
function exportMaster(){
  const rows=DB.vehicles.map(v=>Object.assign(
    {'No Polisi':v.nopol,'Pemilik / Perusahaan':v.pemilik,'Alamat Perusahaan':compAddr(v.pemilik),'No. HP Perusahaan':compHp(v.pemilik),'Kecamatan':v.kec||'','Jenis':v.jenis||'','Merk':v.merk||'',
     'Model':v.model||'','Tahun':v.tahun||'','Jatuh Tempo PKB':v.jt||'','CC':v.cc||'','No Notice':v.notice||'',
     'Status Kendaraan':VSTAT_LABEL[v.vstatus]||v.vstatus,'Masih Terdata':v.present?'Ya':'Tidak'},
    payCols(v),{'Keterangan':v.note||'','Terakhir Diubah':v.upd||''}));
  xlsxSave([{name:'Database Master',rows}],'SPJT_Database_Master');
}
function exportTrans(){
  if(!DB.trans.length){ alert('Belum ada data transaksi tersimpan.'); return; }
  const rows=DB.trans.map(t=>({'No Polisi':t.nopol,'Pemilik / Perusahaan':t.pemilik||'','Tanggal Bayar':t.tgBayar||'',
    'Masa Pajak Awal':t.masaAwal||'','Masa Pajak Akhir':t.masaAkhir||'','Nominal PKB':t.nominal!==''&&t.nominal!=null?t.nominal:'',
    'Sumber File':t.sumber||'','Waktu Impor':t.ts||''}));
  xlsxSave([{name:'Transaksi PKB',rows}],'SPJT_Data_Transaksi');
}
function exportSPJT(){
  const spjtV=V.filter(v=>v.spjt).sort((a,b)=>a.pemilik.localeCompare(b.pemilik)||(a.jt-b.jt));
  if(!spjtV.length){ alert('Tidak ada kendaraan pada periode SPJT saat ini.'); return; }
  const rows=spjtV.map(v=>vRow(v,{'Status':'Wajib SPJT (Belum Bayar)','Sisa Hari':Math.round((v.jt-TODAY)/86400000)}));
  const rekap=Object.values(COMP).filter(c=>c.spjt>0).sort((a,b)=>b.spjt-a.spjt)
    .map(c=>({'Perusahaan':c.nama,'Alamat Perusahaan':compAddr(c.nama),'No. HP Perusahaan':compHp(c.nama),'Kecamatan':c.kecName,'Total Kendaraan':c.total,'Masuk SPJT (Belum Bayar)':c.spjt,'Sudah Bayar':c.bayar||0,'Lewat JT':c.lewat}));
  xlsxSave([{name:'Kendaraan SPJT',rows},{name:'Rekap Perusahaan',rows:rekap}],'SPJT_Hasil');
}
function exportBelum(){
  /* Belum Bayar beneran = sudah masuk periode SPJT atau lewat JT, tapi belum bayar (bukan yang jatuh temponya masih jauh) */
  const list=V.filter(v=>v.eligible && !v.paid && (v.st==='lewat'||v.st==='periode'));
  if(!list.length){ alert('Tidak ada kendaraan belum bayar.'); return; }
  const rows=list.map(v=>vRow(v,Object.assign(payCols(v),{'Status JT':v.st==='lewat'?'Lewat Jatuh Tempo':'Periode SPJT'})));
  xlsxSave([{name:'Belum Bayar',rows}],'SPJT_Kendaraan_Belum_Bayar');
}
function exportAktif(){
  /* Masih Aktif = belum bayar, tapi jatuh tempo masih jauh (belum masuk periode SPJT) -> bukan tunggakan */
  const list=V.filter(v=>v.eligible && !v.paid && v.st==='belum');
  if(!list.length){ alert('Tidak ada kendaraan berstatus Masih Aktif (Belum Jatuh Tempo).'); return; }
  const rows=list.map(v=>vRow(v,Object.assign(payCols(v),{'Status JT':'Belum Jatuh Tempo'})));
  xlsxSave([{name:'Masih Aktif',rows}],'SPJT_Kendaraan_Masih_Aktif');
}
function exportSudah(){
  const list=V.filter(v=>v.paid);
  if(!list.length){ alert('Tidak ada kendaraan berstatus Sudah Bayar.'); return; }
  const rows=list.map(v=>vRow(v,payCols(v)));
  xlsxSave([{name:'Sudah Bayar',rows}],'SPJT_Kendaraan_Sudah_Bayar');
}
function exportLewat(){
  const list=V.filter(v=>v.st==='lewat' && v.eligible)
    .sort((a,b)=>String(a.pemilik).localeCompare(String(b.pemilik))||(a.jt-b.jt));
  if(!list.length){ alert('Tidak ada kendaraan yang lewat jatuh tempo.'); return; }
  const rows=list.map(v=>vRow(v,Object.assign(payCols(v),
    {'Status JT':'Lewat Jatuh Tempo','Hari Terlambat':v.jt?Math.round((TODAY-v.jt)/86400000):''})));
  const rekap={};
  list.forEach(v=>{ rekap[v.pemilik]=(rekap[v.pemilik]||0)+1; });
  const rekapRows=Object.keys(rekap).sort((a,b)=>rekap[b]-rekap[a])
    .map(nama=>({'Perusahaan':nama,'Alamat Perusahaan':compAddr(nama),'No. HP Perusahaan':compHp(nama),'Jumlah Kendaraan Lewat JT':rekap[nama]}));
  xlsxSave([{name:'Lewat Jatuh Tempo',rows},{name:'Rekap Perusahaan',rows:rekapRows}],'SPJT_Kendaraan_Lewat_Jatuh_Tempo');
}
/* ============ IMPORT / EXPORT PERUBAHAN STATUS ============ */
const STATUS_IN={AKTIF:'aktif',DIJUAL:'dijual',MUTASI:'mutasi','GANTI NOPOL':'ganti_nopol','GANTINOPOL':'ganti_nopol',NONAKTIF:'nonaktif','NON-AKTIF':'nonaktif','NON AKTIF':'nonaktif','TIDAK AKTIF':'nonaktif'};
function statusRow(v){
  return {'No Polisi':v.nopol,'Perusahaan':v.pemilik,'Merk':v.merk||'',
    'Model':v.model||'','Tahun':v.tahun||'','Status':VSTAT_LABEL[v.vstatus]||v.vstatus,'Keterangan':v.note||''};
}
function exportStatus(){
  const scope=(document.getElementById('expStatusScope')||{value:'changed'}).value;
  let list=DB.vehicles.filter(v=>v.vstatus!=='dihapus');
  if(scope==='changed') list=list.filter(v=>v.vstatus!=='aktif');
  else if(scope==='all') list=list.filter(v=>v.present);
  list=list.slice().sort((a,b)=>String(a.pemilik).localeCompare(String(b.pemilik))||String(a.nopol).localeCompare(String(b.nopol)));
  if(scope!=='template' && !list.length){ alert(scope==='changed'?'Belum ada kendaraan yang statusnya diubah menjadi non-aktif.':'Tidak ada kendaraan untuk diekspor.'); return; }
  let rows=list.map(statusRow);
  if(scope==='template' || !rows.length){
    rows=[{'No Polisi':'KT 1234 AB','Perusahaan':'(contoh — hapus baris ini)','Merk':'','Model':'','Tahun':'','Status':'Dijual','Keterangan':'contoh keterangan'}];
  }
  const panduan=[
    {'Kolom':'No Polisi','Keterangan':'WAJIB. Nomor polisi kendaraan, harus sudah ada di database master. Digunakan untuk pencocokan.'},
    {'Kolom':'Status','Keterangan':'WAJIB. Salah satu dari: Aktif, Dijual, Mutasi, Ganti Nopol, Non-aktif. Selain Aktif akan dikeluarkan dari jumlah kendaraan perusahaan (tetap tersimpan sebagai riwayat).'},
    {'Kolom':'Keterangan','Keterangan':'Opsional. Catatan bebas, mis. tanggal/keterangan hasil pendataan lapangan.'},
    {'Kolom':'Perusahaan / Merk / Model / Tahun','Keterangan':'Hanya sebagai acuan pembaca, diabaikan saat impor. Boleh dikosongkan.'}];
  xlsxSave([{name:'Perubahan Status',rows},{name:'Panduan',rows:panduan}],
    scope==='template'?'SPJT_Template_Perubahan_Status':'SPJT_Perubahan_Status');
}
function importStatus(){
  const f=document.getElementById('importStatusFile').files[0];
  const msg=document.getElementById('importStatusMsg');
  if(!f){ msg.innerHTML='<span class="text-danger">Pilih file dulu.</span>'; return; }
  const r=new FileReader();
  r.onload=(e)=>{
    try{
      const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array'});
      const sn=wb.SheetNames.find(n=>/status|perubahan/i.test(n))||wb.SheetNames[0];
      const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{defval:''});
      const pick=(o,keys)=>{ for(const k of Object.keys(o)){ const kk=k.replace(/\s+/g,' ').trim().toLowerCase(); if(keys.includes(kk)) return o[k]; } return ''; };
      const byNopol=new Map(); DB.vehicles.forEach(v=>byNopol.set(normNopol(v.nopol),v));
      let changed=0,same=0,notfound=0,invalid=0;
      const today=fmtID(TODAY); const details=[];
      rows.forEach(o=>{
        const np=String(pick(o,['no polisi','nopol','nomor polisi','no_polisi','plat','no plat'])).trim();
        if(!np) return;
        const sRaw=String(pick(o,['status','status kendaraan'])).replace(/\s+/g,' ').trim();
        if(!sRaw){ invalid++; return; }
        const ns=STATUS_IN[sRaw.toUpperCase()];
        if(!ns){ invalid++; return; }
        const v=byNopol.get(normNopol(np));
        if(!v || v.vstatus==='dihapus'){ notfound++; return; }
        const note=String(pick(o,['keterangan','catatan','note','ket'])).trim();
        if(v.vstatus===ns && (!note || note===v.note)){ same++; return; }
        const old=v.vstatus;
        v.vstatus=ns; if(note) v.note=note; v.upd=today; if(ns!=='aktif') v.present=true;
        changed++;
        details.push(v.nopol+': '+(VSTAT_LABEL[old]||old)+' → '+(VSTAT_LABEL[ns]||ns));
      });
      if(changed){
        DB.history.unshift({ts:nowStr(),aksi:'Impor Perubahan Status',ket:changed+' kendaraan diperbarui'+(notfound?', '+notfound+' nopol tak ditemukan':'')+(invalid?', '+invalid+' baris status tidak valid':'')+' — '+details.slice(0,20).join('; ')+(details.length>20?'; …':''),oleh:currentUserLabel()});
        saveDB(); rebuildAll();
      }
      msg.innerHTML='<span class="'+(changed?'text-success':'text-muted')+'">Impor selesai: <b>'+changed+'</b> status diperbarui'
        +(same?', '+same+' tidak berubah':'')
        +(notfound?', <span class="text-danger">'+notfound+' nopol tidak ditemukan</span>':'')
        +(invalid?', <span class="text-danger">'+invalid+' baris status kosong/tidak valid</span>':'')+'.</span>';
      if(changed) toast(changed+' status kendaraan diperbarui dari Excel');
    }catch(err){ msg.innerHTML='<span class="text-danger">Gagal: '+err.message+'</span>'; }
  };
  r.readAsArrayBuffer(f);
}

/* ============ IMPOR LAPOR JUAL (status kepemilikan) ============
   Membaca file lapor jual (format lama & bulanan). Kolom NOPOL + KETERANGAN.
   DIJUAL -> kendaraan dikeluarkan dari daftar aktif pemilik (vstatus 'dijual',
   present tetap true agar tampil sebagai riwayat di profil perusahaan).
   DIMILIKI -> kendaraan dipastikan/diaktifkan kembali (vstatus 'aktif').
   Pencocokan via canonNopol agar "KT 8154 NJ" = master "KTNJ 8154". Aman diulang. */
function _ljStatus(kraw){
  var k=String(kraw==null?'':kraw).toUpperCase().replace(/[^A-Z]/g,'');
  if(!k) return null;
  if(k.indexOf('MILIK')>=0) return 'dimiliki';               // DIMILIKI, DIMILIK, MILIK
  if(k.indexOf('JUAL')>=0 || k.indexOf('UAL')>=0) return 'dijual'; // DIJUAL, DIUAL, DJUAL, dst
  return null;                                                // PROG KE-x, tanggal, dll -> diabaikan
}
function importLaporJual(){
  const inp=document.getElementById('importLaporJualFile');
  const files=[...(inp.files||[])];
  const msg=document.getElementById('importLaporJualMsg');
  if(!files.length){ msg.innerHTML='<span class="text-danger">Pilih file lapor jual (.xlsx) dulu.</span>'; return; }
  msg.innerHTML='<span class="text-muted"><i class="bi bi-hourglass-split"></i> Memproses '+files.length+' file\u2026</span>';
  const byCanon=new Map(); DB.vehicles.forEach(v=>{ if(v.vstatus!=='dihapus') byCanon.set(canonNopol(v.nopol),v); });
  const today=fmtID(TODAY);
  const decided=new Map();                 // canon -> {status,nopol,file}
  let done=0, totalRows=0;
  const finalize=()=>{
    let sold=0, owned=0, unchanged=0, unmatched=0; const details=[];
    decided.forEach((d,canon)=>{
      const v=byCanon.get(canon);
      if(!v){ unmatched++; return; }
      if(d.status==='dijual'){
        if(v.vstatus==='dijual'){ unchanged++; return; }
        const old=v.vstatus; v.vstatus='dijual'; v.present=true;
        v.note='Dilaporkan DIJUAL (lapor jual '+d.file+')'; v.upd=today;
        sold++; details.push(v.nopol+': '+(VSTAT_LABEL[old]||old)+' \u2192 Dijual');
      }else{
        if(v.vstatus==='aktif'){ unchanged++; return; }
        const old=v.vstatus; v.vstatus='aktif'; v.present=true;
        v.note='Dikonfirmasi DIMILIKI (lapor jual '+d.file+')'; v.upd=today;
        owned++; details.push(v.nopol+': '+(VSTAT_LABEL[old]||old)+' \u2192 Aktif');
      }
    });
    if(sold||owned){
      DB.history.unshift({ts:nowStr(),aksi:'Impor Lapor Jual',ket:sold+' kendaraan dikeluarkan (dijual), '+owned+' dikonfirmasi dimiliki'+(unmatched?', '+unmatched+' nopol di luar master':'')+' \u2014 '+details.slice(0,20).join('; ')+(details.length>20?'; \u2026':''),oleh:currentUserLabel()});
      saveDB(); rebuildAll();
    }
    msg.innerHTML='<span class="'+((sold||owned)?'text-success':'text-muted')+'">Impor lapor jual selesai: <b>'+sold+'</b> dikeluarkan (dijual), <b>'+owned+'</b> dikonfirmasi dimiliki'
      +(unchanged?', '+unchanged+' tidak berubah':'')
      +(unmatched?', <span class="text-danger">'+unmatched+' nopol di luar master (diabaikan)</span>':'')
      +' \u2014 dari '+totalRows.toLocaleString('id-ID')+' baris lapor jual.</span>';
    if(sold||owned) toast((sold+owned)+' status kepemilikan diperbarui dari lapor jual');
  };
  files.forEach(f=>{
    const r=new FileReader();
    r.onload=(e)=>{
      try{
        const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array'});
        wb.SheetNames.forEach(sn=>{
          const aoa=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''});
          let hi=-1, header=null;
          for(let i=0;i<Math.min(aoa.length,15);i++){
            const row=(aoa[i]||[]).map(c=>String(c==null?'':c).trim().toUpperCase());
            if(row.indexOf('NOPOL')>=0 && row.indexOf('KETERANGAN')>=0){ hi=i; header=row; break; }
          }
          if(hi<0) return;
          const iNopol=header.indexOf('NOPOL');   // kolom NOPOL pertama = nopol berlaku (bukan NOPOL LAMA)
          const iKet=header.indexOf('KETERANGAN');
          for(let i=hi+1;i<aoa.length;i++){
            const row=aoa[i]||[];
            const np=String(row[iNopol]==null?'':row[iNopol]).trim();
            const U=np.toUpperCase();
            if(!np || U==='LAMA' || U==='NOPOL') continue;
            const st=_ljStatus(row[iKet]);
            if(!st) continue;
            totalRows++;
            decided.set(canonNopol(np),{status:st,nopol:np,file:f.name}); // baris terbaru menang
          }
        });
      }catch(err){ console.error('Lapor jual file gagal:',f.name,err); }
      done++;
      if(done===files.length) finalize();
    };
    r.readAsArrayBuffer(f);
  });
}

/* ============ STATUS / EDIT / TAMBAH / HAPUS ============ */
let curVehId=null;
function openStatus(id){
  const v=findV(id); if(!v)return; curVehId=id;
  document.getElementById('stVeh').textContent=v.nopol+' — '+v.pemilik;
  document.getElementById('stSel').value=(v.vstatus==='dihapus'?'nonaktif':v.vstatus);
  document.getElementById('stNote').value=v.note||'';
  new bootstrap.Modal('#statusModal').show();
}
function saveStatus(){
  const v=findV(curVehId); if(!v)return;
  const ns=document.getElementById('stSel').value, note=document.getElementById('stNote').value.trim();
  const old=v.vstatus; v.vstatus=ns; v.note=note; v.upd=fmtID(TODAY);
  const compName=v.pemilik;
  logHist('Ubah Status',v.nopol+' ('+v.pemilik+'): '+(VSTAT_LABEL[old]||old)+' → '+(VSTAT_LABEL[ns]||ns)+(note?' — '+note:''));
  saveDB(); rebuildAll(); bootstrap.Modal.getInstance(document.getElementById('statusModal')).hide();
  /* Jika profil perusahaan sedang terbuka, muat ulang isinya agar jumlah & riwayat langsung terintegrasi */
  const dm=document.getElementById('detailModal');
  if(dm.classList.contains('show') && COMP[compName]) openDetail(compName);
  toast('Status kendaraan diperbarui'+(ns!=='aktif'?' — dikeluarkan dari jumlah kendaraan perusahaan, riwayat tetap tersimpan':''));
}
function fillVehForm(v){
  const g=id=>document.getElementById(id);
  g('vNopol').value=v?v.nopol:''; g('vPemilik').value=v?v.pemilik:''; g('vKec').value=v?v.kec:'';
  g('vJenis').value=v?v.jenis:''; g('vTahun').value=v?v.tahun:''; g('vMerk').value=v?v.merk:'';
  g('vModel').value=v?v.model:''; g('vJt').value=v?(v.jt||''):''; g('vCc').value=v?v.cc:''; g('vNotice').value=v?(v.notice||''):'';
}
function openEditV(id){
  const v=findV(id); if(!v)return; curVehId=id;
  document.getElementById('vehTitle').textContent='Edit Kendaraan';
  fillVehForm(v); fillCompDatalist();
  document.getElementById('vSave').onclick=()=>saveVeh(id);
  new bootstrap.Modal('#vehModal').show();
}
function openAddV(){
  curVehId=null; document.getElementById('vehTitle').textContent='Tambah Kendaraan';
  fillVehForm(null); fillCompDatalist();
  document.getElementById('vSave').onclick=()=>saveVeh(null);
  new bootstrap.Modal('#vehModal').show();
}
function saveVeh(id){
  const g=id=>document.getElementById(id).value.trim();
  const nopol=g('vNopol'), pemilik=g('vPemilik');
  if(!nopol||!pemilik){ alert('No. Polisi dan Perusahaan wajib diisi.'); return; }
  const data={nopol,pemilik,kec:g('vKec'),jenis:g('vJenis'),tahun:g('vTahun'),merk:g('vMerk'),
    model:g('vModel'),jt:g('vJt'),cc:g('vCc'),notice:g('vNotice')};
  if(id){
    const v=findV(id); if(!v)return;
    Object.assign(v,data); v.upd=fmtID(TODAY);
    logHist('Edit Kendaraan',nopol+' ('+pemilik+') diperbarui');
  }else{
    if(DB.vehicles.some(x=>x.nopol===nopol && x.vstatus!=='dihapus')){ alert('No. Polisi '+nopol+' sudah ada.'); return; }
    DB.vehicles.push(Object.assign({id:nopol,vstatus:'aktif',present:true,source:'manual',note:'',upd:fmtID(TODAY)},data));
    logHist('Tambah Kendaraan',nopol+' ('+pemilik+') ditambahkan');
  }
  saveDB(); rebuildAll(); bootstrap.Modal.getInstance(document.getElementById('vehModal')).hide();
  toast('Data kendaraan disimpan');
}
function delV(id){
  const v=findV(id); if(!v)return;
  if(!confirm('Hapus kendaraan '+v.nopol+'? Data akan dikeluarkan dari olahan, namun tetap tersimpan sebagai histori.')) return;
  v.vstatus='dihapus'; v.upd=fmtID(TODAY);
  logHist('Hapus Kendaraan',v.nopol+' ('+v.pemilik+') dihapus');
  saveDB(); rebuildAll(); toast('Kendaraan dihapus (histori tersimpan)');
}
function openAddCompany(){
  document.getElementById('compModalTitle').textContent='Tambah Perusahaan';
  document.getElementById('cOrig').value='';
  document.getElementById('cNama').value=''; document.getElementById('cKec').value=''; document.getElementById('cHp').value='';
  new bootstrap.Modal('#compModal').show();
}
function openEditCompany(nama){
  const c=COMP[nama]; if(!c){ alert('Perusahaan tidak ditemukan.'); return; }
  document.getElementById('compModalTitle').textContent='Edit Perusahaan';
  document.getElementById('cOrig').value=nama;
  document.getElementById('cNama').value=nama;
  document.getElementById('cKec').value=(c.kecName&&c.kecName!=='-')?c.kecName:'';
  document.getElementById('cHp').value=compHp(nama);
  new bootstrap.Modal('#compModal').show();
}
function saveAddCompany(){
  const orig=document.getElementById('cOrig').value;
  const nama=document.getElementById('cNama').value.trim(), kec=document.getElementById('cKec').value.trim();
  const hp=document.getElementById('cHp').value.trim();
  if(!nama){ alert('Nama perusahaan wajib diisi.'); return; }

  if(orig){
    /* MODE EDIT */
    if(nama!==orig){
      /* rename: pindahkan kendaraan, data company, dan alamat/HP ke nama baru */
      DB.vehicles.forEach(v=>{ if(v.pemilik===orig) v.pemilik=nama; });
      const rc=DB.companies.find(c=>c.nama===orig); if(rc) rc.nama=nama;
      if(DB.caddr && DB.caddr[orig]){ DB.caddr[nama]=DB.caddr[orig]; delete DB.caddr[orig]; }
    }
    const rc2=DB.companies.find(c=>c.nama===nama);
    if(rc2){ rc2.kec=kec; } else if(!COMP[nama]){ DB.companies.push({nama,kec,source:'manual'}); }
    setCompHp(nama,hp);
    logHist('Edit Perusahaan',nama+(kec?' ('+kec+')':'')+(hp?' • HP: '+normHp(hp):''));
    saveDB(); rebuildAll(); bootstrap.Modal.getInstance(document.getElementById('compModal')).hide();
    toast('Data perusahaan diperbarui');
    return;
  }

  /* MODE TAMBAH */
  if(!DB.companies.some(c=>c.nama===nama) && !COMP[nama]) DB.companies.push({nama,kec,source:'manual'});
  if(hp) setCompHp(nama,hp);
  logHist('Tambah Perusahaan',nama+(kec?' ('+kec+')':'')+(hp?' • HP: '+normHp(hp):''));
  saveDB(); rebuildAll(); bootstrap.Modal.getInstance(document.getElementById('compModal')).hide();
  toast('Perusahaan ditambahkan');
}
function delCompany(nama){
  if(!confirm('Hapus perusahaan "'+nama+'" beserta seluruh kendaraannya dari data olahan? Histori tetap tersimpan.')) return;
  let n=0; DB.vehicles.forEach(v=>{ if(v.pemilik===nama && v.vstatus!=='dihapus'){ v.vstatus='dihapus'; v.upd=fmtID(TODAY); n++; } });
  DB.companies=DB.companies.filter(c=>c.nama!==nama);
  logHist('Hapus Perusahaan',nama+' — '+n+' kendaraan dikeluarkan');
  saveDB(); rebuildAll(); toast('Perusahaan dihapus (histori tersimpan)');
}
function fillCompDatalist(){
  const dl=document.getElementById('compList'); if(!dl)return;
  if(!isLoggedIn()){ dl.innerHTML=''; return; }
  const names=[...new Set(DB.vehicles.map(v=>v.pemilik))].sort();
  dl.innerHTML=names.map(n=>'<option value="'+n.replace(/"/g,'&quot;')+'">').join('');
}

/* ============ HISTORI DATA ============ */
let dtHist,dtKeluar;
function renderHistori(){
  if(!isLoggedIn()){ if(dtHist){ dtHist.clear().draw(); } if(dtKeluar){ dtKeluar.clear().draw(); } return; }
  const aktif=DB.vehicles.filter(v=>v.present&&v.vstatus==='aktif').length;
  const keluar=DB.vehicles.filter(v=>!(v.present&&v.vstatus==='aktif'));
  document.getElementById('hKendaraanAktif').textContent=aktif;
  document.getElementById('hKendaraanKeluar').textContent=keluar.length;
  document.getElementById('hPerusahaan').textContent=new Set(DB.vehicles.map(v=>v.pemilik)).size;
  const hd=DB.history.map(h=>[h.ts,'<span class="pill">'+h.aksi+'</span>',h.ket,h.oleh?('<span class="small">'+h.oleh+'</span>'):'<span class="text-muted small">-</span>']);
  if(dtHist) dtHist.destroy();
  dtHist=$('#tblHist').DataTable({data:hd,pageLength:15,order:[],language:dtLang});
  const kd=keluar.map(v=>{
    let ket=v.note||''; if(!v.present && !ket) ket='Tidak ada di data terbaru';
    const aksi=(v.present&&v.vstatus!=='dihapus')?'<button class="btn btn-sm btn-outline-secondary" title="Ubah status (mis. aktifkan kembali)" onclick="openStatus(\''+esc(v.id)+'\')"><i class="bi bi-toggles"></i></button>':'<span class="text-muted small">-</span>';
    return [v.nopol,v.pemilik,(v.merk+' '+v.model).trim(),(VSTAT_LABEL[v.vstatus]||v.vstatus)+(v.present?'':' / keluar'),ket,v.upd||'-',aksi];
  });
  if(dtKeluar) dtKeluar.destroy();
  dtKeluar=$('#tblKeluar').DataTable({data:kd,pageLength:10,deferRender:true,language:dtLang,
    columnDefs:[{targets:[6],className:'text-center',orderable:false}]});
}
function clearHist(){ if(confirm('Bersihkan log perubahan data? (Data kendaraan tidak terpengaruh)')){ DB.history=[]; saveDB(); renderHistori(); } }

/* ============ NAV ============ */
const TITLES={dashboard:'Dashboard',perusahaan:'Data Perusahaan',kendaraan:'Data Kendaraan',
  spjt:'SPJT Hari Ini',statistik:'Statistik',peta:'Peta Perusahaan',riwayat:'Riwayat SPJT',histori:'Histori Data',
  profiling:'Profiling Perusahaan',impor:'Import Data',ekspor:'Export Data',pengaturan:'Pengaturan'};
const rendered={};
function go(page){
  if(page!=='dashboard' && LOCKED_PAGES.includes(page) && !isLoggedIn()){
    toast('Silakan login untuk mengakses halaman ini.');
    try{ document.getElementById('spjtAdminBtn').click(); }catch(e){}
    return;
  }
  document.querySelectorAll('#sidebar .nav-link').forEach(a=>a.classList.toggle('active',a.dataset.page===page));
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('page-'+page).classList.add('active');
  document.getElementById('pageTitle').textContent=TITLES[page];
  document.getElementById('sidebar').classList.remove('show');
  if(page==='statistik'&&!rendered.statistik){renderStats();rendered.statistik=1;}
  if(page==='peta'){renderPeta();}
  if(page==='riwayat'&&!rendered.riwayat){refreshRiwayat();rendered.riwayat=1;}
  if(page==='histori'){renderHistori();rendered.histori=1;}
  if(page==='impor'){renderTransLog();}
  if(page==='profiling'){renderProfiling();}
}

/* ============ TOAST ============ */
function toast(msg){
  const t=document.createElement('div');
  t.style.cssText='position:fixed;bottom:20px;right:20px;background:#1f2a44;color:#fff;padding:12px 18px;border-radius:10px;z-index:2000;box-shadow:0 6px 20px rgba(0,0,0,.25);font-size:.9rem';
  t.innerHTML='<i class="bi bi-check-circle-fill text-success"></i> '+msg;
  document.body.appendChild(t); setTimeout(()=>t.remove(),2200);
}

/* ============ BOOT ============ */
function rebuildAll(){
  buildData(); renderKPI();
  renderDash(); renderPerusahaan(); renderKendaraan(); renderSpjt();
  fillCompDatalist();
  rendered.statistik=0; rendered.riwayat=0; rendered.histori=0;
  refreshRiwayat();
  try{ if(document.getElementById('page-histori').classList.contains('active')) renderHistori(); }catch(e){}
}
function showFatal(msg){
  const b=document.createElement('div');
  b.style.cssText='position:fixed;top:0;left:0;right:0;background:#d63b3b;color:#fff;padding:12px 18px;z-index:3000;font-size:.9rem';
  b.innerHTML='<b>Terjadi kendala:</b> '+msg+' — coba muat ulang halaman dengan koneksi internet aktif.';
  document.body.appendChild(b);
}
function init(){
  try{
    if(typeof window.jQuery==='undefined'){ showFatal('Pustaka utama (jQuery/DataTables) gagal dimuat dari internet.'); return; }
    initDB();
    { const cy=document.getElementById('copyYear'); if(cy) cy.textContent=new Date().getFullYear(); }
    buildData(); fillFilters(); renderKPI();
    renderDash(); renderPerusahaan(); renderKendaraan(); renderSpjt();
    wireDashControls(); fillSettingsForm(); refreshRiwayat(); fillCompDatalist();
    document.querySelectorAll('#sidebar .nav-link').forEach(a=>a.addEventListener('click',()=>go(a.dataset.page)));
    document.getElementById('topToggle').onclick=()=>document.getElementById('sidebar').classList.toggle('show');
    /* Modal status dapat dibuka di atas modal profil perusahaan (stacked modal):
       saat modal status ditutup, pastikan modal profil tetap bisa discroll */
    document.getElementById('statusModal').addEventListener('hidden.bs.modal',()=>{
      if(document.querySelector('.modal.show')) document.body.classList.add('modal-open');
    });
  }catch(e){ showFatal(e.message); console.error(e); }
}
/* ====== Hook untuk sinkronisasi awan (dipanggil dari bootstrap Supabase) ======
   Didefinisikan di dalam skrip aplikasi agar dapat mengakses SET, DB, init, dll. */
window.__spjtBoot = function(){
  try{ SET = loadSet(); }catch(e){}
  init();
};
/* Dipanggil dari bootstrap Supabase setiap kali status login berubah (login/logout),
   supaya halaman selain Dashboard otomatis terisi setelah login, dan otomatis
   dikosongkan lagi setelah logout — tanpa perlu reload manual. */
window.__spjtAuthChanged = function(){
  try{
    renderPerusahaan(); renderKendaraan(); renderSpjt(); fillCompDatalist();
    rendered.statistik=0; rendered.riwayat=0; rendered.histori=0;
    const active=document.querySelector('#sidebar .nav-link.active');
    const cur=active?active.dataset.page:'dashboard';
    if(!isLoggedIn() && LOCKED_PAGES.includes(cur)){ go('dashboard'); return; }
    if(cur==='statistik'){ renderStats(); rendered.statistik=1; }
    if(cur==='peta'){ renderPeta(); }
    if(cur==='riwayat'){ refreshRiwayat(); rendered.riwayat=1; }
    if(cur==='histori'){ renderHistori(); rendered.histori=1; }
    if(cur==='profiling'){ renderProfiling(); }
    if(cur==='impor'){ renderTransLog(); }
  }catch(e){ console.error(e); }
};
window.__spjtReload = function(){
  try{
    SET = loadSet();
    initDB();                 // memuat ulang DB dari data awan terbaru
    window._rawBase = null;
    window._canonIdx = null;
    rebuildAll();
    try{ fillSettingsForm(); }catch(e){}
    try{ if(document.getElementById('page-statistik').classList.contains('active')){ rendered.statistik=0; renderStats(); rendered.statistik=1; } }catch(e){}
    try{ if(document.getElementById('page-peta').classList.contains('active')) renderPeta(); }catch(e){}
    try{ if(document.getElementById('page-histori').classList.contains('active')) renderHistori(); }catch(e){}
    try{ toast('Data diperbarui dari server'); }catch(e){}
  }catch(e){ console.error('Gagal memuat ulang data awan:', e); }
};
/* Aplikasi TIDAK auto-init di sini; bootstrap Supabase yang memanggil __spjtBoot()
   setelah data awan berhasil dimuat. */
