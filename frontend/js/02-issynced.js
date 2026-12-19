(function(){
  // Kunci milik aplikasi yang perlu disinkronkan lintas perangkat.
  var EXACT = {'spjt_v11':1,'spjt_set':1,'spjt_riwayat':1,'spjt_seq':1};
  var PREFIX = ['spjt_prog_','spjt_bukti_'];
  function isSynced(k){
    if(EXACT[k]) return true;
    for(var i=0;i<PREFIX.length;i++){ if(k.indexOf(PREFIX[i])===0) return true; }
    return false;
  }
  // Kunci format lama diabaikan (awan yang berkuasa).
  function isLegacy(k){ return k==='spjt_v10'; }

  // Penyimpanan dalam-memori yang mencerminkan data awan.
  var CLOUD = Object.create(null);
  window.__spjtCloud = CLOUD;             // dipakai bootstrap untuk memuat data awan
  window.__spjtIsSynced = isSynced;

  var LS = window.localStorage;
  var orig = {
    getItem:    LS.getItem.bind(LS),
    setItem:    LS.setItem.bind(LS),
    removeItem: LS.removeItem.bind(LS)
  };
  window.__spjtOrigLS = orig;
  window.__spjtNativeLS = LS;

  // dipanggil shim setiap ada perubahan pada kunci tersinkron (di-set oleh bootstrap)
  window.__spjtOnLocalWrite = null;

  function notify(key){
    if(typeof window.__spjtOnLocalWrite==='function'){
      try{ window.__spjtOnLocalWrite(key); }catch(e){}
    }
  }

  try{
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: function(k){
          if(isLegacy(k)) return null;
          if(isSynced(k)) return (k in CLOUD) ? CLOUD[k] : null;
          return orig.getItem(k);
        },
        setItem: function(k, v){
          if(isLegacy(k)) return;
          if(isSynced(k)){ CLOUD[k] = String(v); notify(k); return; }
          return orig.setItem(k, v);
        },
        removeItem: function(k){
          if(isLegacy(k)) return;
          if(isSynced(k)){ if(k in CLOUD){ delete CLOUD[k]; notify(k); } return; }
          return orig.removeItem(k);
        },
        clear: function(){ /* dinonaktifkan agar tidak menghapus data awan/sesi */ },
        key: function(i){ return orig.key ? LS.key(i) : null; },
        get length(){ return LS.length; }
      }
    });
  }catch(e){ console.error('Gagal memasang shim penyimpanan awan:', e); }
})();
