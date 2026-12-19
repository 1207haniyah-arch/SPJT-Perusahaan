/* ============ SETTINGS ============ */
const DEF_SET = {
  kota:'Samarinda',
  pejabat:'____________________',
  jabatan:'Plt. Kepala',
  pangkat:'Penata (III/c)',
  nip:'____________________',
  sifat:'Segera',
  hal:'Peringatan Jatuh Tempo Pajak Kendaraan Bermotor',
  nomor:'973/{n}/SPJT/{romawi}/{tahun}',
  isi1:'Berdasarkan basis data kendaraan bermotor yang telah kami inventarisasi, terdapat kendaraan bermotor atas nama perusahaan Saudara sebagaimana tercantum dalam lampiran surat ini yang akan segera memasuki masa jatuh tempo pembayaran Pajak Kendaraan Bermotor (PKB). Sehubungan dengan hal tersebut, kami mengimbau agar pembayaran PKB dapat dilakukan tepat waktu guna menghindari sanksi administratif sesuai ketentuan yang berlaku. Pembayaran PKB dapat dilakukan melalui Kantor Samsat Induk Samarinda sesuai dengan jadwal pelayanan yang berlaku.',
  isi2:'Adapun informasi mengenai besaran pajak yang harus dibayarkan dapat diakses melalui laman http://simpator.kaltimprov.go.id atau melakukan konfirmasi kepada Bagian Penetapan pada Kantor Samsat terdekat.',
  isi3:'Apabila terdapat kendaraan sebagaimana tercantum dalam lampiran yang telah dialihkan kepemilikannya, kami mohon kesediaan Saudara untuk menyampaikan tanggapan melalui surat balasan disertai informasi pendukung yang diperlukan. Konfirmasi dapat disampaikan kepada Bagian Penetapan UPTD PPRD Wilayah Samarinda melalui nomor whatsapp: 0812-0000-0000 (petugas), sehingga data kendaraan dapat dilakukan verifikasi dan pemutakhiran.',
  penutup:'Demikian surat ini kami sampaikan, atas perhatian dan kerjasamanya diucapkan terima kasih.',
  /* --- STPD (Surat Tagihan Pajak Daerah): dipakai untuk kendaraan yang SUDAH lewat jatuh tempo --- */
  stpdSifat:'Segera',
  stpdHal:'Tagihan Pajak Kendaraan Bermotor yang Telah Jatuh Tempo',
  stpdNomor:'973/{n}/STPD/{romawi}/{tahun}',
  stpdIsi1:'Berdasarkan basis data kendaraan bermotor yang telah kami inventarisasi, terdapat kendaraan bermotor atas nama perusahaan Saudara sebagaimana tercantum dalam lampiran surat ini yang telah melewati masa jatuh tempo pembayaran Pajak Kendaraan Bermotor (PKB). Sehubungan dengan hal tersebut, kami menagih agar pembayaran PKB beserta sanksi administratif yang timbul segera dilunasi sesuai ketentuan yang berlaku. Pembayaran PKB dapat dilakukan melalui Kantor Samsat Induk Samarinda sesuai dengan jadwal pelayanan yang berlaku.',
  stpdIsi2:'Adapun informasi mengenai besaran pajak dan sanksi administratif yang harus dibayarkan dapat diakses melalui laman http://simpator.kaltimprov.go.id atau melakukan konfirmasi kepada Bagian Penetapan pada Kantor Samsat terdekat.',
  stpdIsi3:'Apabila terdapat kendaraan sebagaimana tercantum dalam lampiran yang telah dialihkan kepemilikannya, kami mohon kesediaan Saudara untuk menyampaikan tanggapan melalui surat balasan disertai informasi pendukung yang diperlukan. Konfirmasi dapat disampaikan kepada Bagian Penetapan UPTD PPRD Wilayah Samarinda melalui nomor whatsapp: 0812-0000-0000 (petugas), sehingga data kendaraan dapat dilakukan verifikasi dan pemutakhiran.',
  stpdPenutup:'Demikian surat tagihan ini kami sampaikan, atas perhatian dan kerjasamanya diucapkan terima kasih.',
  tarif:2000000,
  tarifBaru:0.008,
  tarifLama:0.0175,
  tarifCutoff:'2025-01-05'
};
function loadSet(){ try{return Object.assign({},DEF_SET,JSON.parse(localStorage.getItem('spjt_set')||'{}'));}catch(e){return {...DEF_SET};} }
let SET = loadSet();

/* ============ DATE HELPERS ============ */
function today0(){ const d=new Date(); d.setHours(0,0,0,0); return d; }
function addDays(d,n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
function addMonths(d,n){ const x=new Date(d); const day=x.getDate(); x.setMonth(x.getMonth()+n); if(x.getDate()<day) x.setDate(0); return x; }
function parseJT(s){ if(!s) return null; const p=s.split('-'); if(p.length<3) return null; const d=new Date(+p[0],+p[1]-1,+p[2]); d.setHours(0,0,0,0); return d; }
const BULAN=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const ROMAWI=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
function fmtID(d){ return d? d.getDate()+' '+BULAN[d.getMonth()]+' '+d.getFullYear() : '-'; }
function rupiah(n){ return 'Rp '+Math.round(n).toLocaleString('id-ID'); }

const TODAY = today0();
const WLO = addDays(TODAY,1);          // besok
const WHI = addMonths(TODAY,2);        // 2 bulan ke depan

/* ============ PERSISTENT DB + HISTORI ============ */
let V=[];               // active working vehicles (view)
let COMP={};            // company -> aggregate
let DB={vehicles:[],companies:[],history:[],trans:[],caddr:{},seq:0};
const VCOLS=['id','nopol','pemilik','kec','jenis','merk','model','tahun','jt','cc','notice','bayar','vstatus','present','source','note','upd','masaAwal','masaAkhir','nominal'];
const VSTAT_LABEL={aktif:'Aktif',dijual:'Dijual',mutasi:'Mutasi',ganti_nopol:'Ganti Nopol',nonaktif:'Non-aktif',dihapus:'Dihapus'};
function nowStr(){ const d=new Date(); return d.getDate()+' '+BULAN[d.getMonth()]+' '+d.getFullYear()+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
/* ============ PENYIMPANAN HEMAT (DELTA) ============
   Master 35 ribu kendaraan sudah tertanam di file ini (RAW), jadi yang disimpan
   ke localStorage HANYA perubahannya (override status/edit, kendaraan tambahan,
   transaksi impor, log, alamat). Menyimpan seluruh master (cara versi lama)
   melebihi kuota localStorage +-5 MB dan memunculkan error QuotaExceeded. */
const DB_KEY='spjt_v11', DB_KEY_LEGACY='spjt_v10';
const SAMSAT_SRC='Realisasi Samsat Jan\u2013Jun 2026';
let _rawBase=null;
/* ============ DATA LAPOR JUAL (status kepemilikan) ============
   Hasil konfirmasi ulang ke wajib pajak (lapor jual 2020-2026). Nopol berstatus
   "dijual" dikeluarkan dari daftar kendaraan aktif pemilik namun tetap tersimpan
   sebagai riwayat. Data baru dapat ditambahkan lewat menu Import Data -> Import Lapor Jual. */
const LAPOR_JUAL = {"KTJG 2163":"dijual","KTEIA 8407":"dijual","KTPM 5157":"dijual","KTN 1201":"dijual","KTWN 7890":"dijual","KTBF 1284":"dijual","KTNKR 4459":"dijual","KTKU 8321":"dijual","KTGW 4560":"dijual","KTH 4801":"dijual","KTYZ 7553":"dijual","KTJLB 8514":"dijual","KTKD 8557":"dijual","KTBR 4816":"dijual","KTMD 8136":"dijual","KTEH 6912":"dijual","KTWBG 3339":"dijual","KTL 1422":"dijual","KTJT 6383":"dijual","KTJA 5187":"dijual","KTYWM 1767":"dijual","KTSG 6914":"dijual","KTFE 7191":"dijual","KTIJ 8079":"dijual","KTPRD 9635":"dijual"};
/* nopol Indonesia disimpan master sbg AREA+SERI lalu NOMOR (mis. "KTNJ 8154"),
   sedangkan lapor jual terbaru memakai AREA NOMOR SERI (mis. "KT 8154 NJ").
   canonNopol menyamakan keduanya: huruf-depan + huruf-belakang + angka. */
function canonNopol(s){
  s=String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const m=s.match(/^([A-Z]*)(\d+)([A-Z]*)$/);
  return m ? (m[1]+m[3]+m[2]) : s;
}
/* peta canon-nopol -> status jual untuk data bawaan */
const LJ_CANON=(function(){ const o={}; for(const k in LAPOR_JUAL){ o[canonNopol(k)]=LAPOR_JUAL[k]; } return o; })();
const LJ_BASE_NOTE='Dilaporkan DIJUAL (lapor jual 2020\u20132026) \u2014 dikeluarkan dari daftar kendaraan aktif, riwayat tetap tersimpan';
function rawVehicles(){
  const C=RAW.cols, idx={}; C.forEach((c,i)=>idx[c]=i);
  return RAW.rows.map(r=>{
    const lj=LJ_CANON[canonNopol(r[idx.nopol])];
    const dijual=(lj==='dijual');
    return {id:r[idx.nopol],nopol:r[idx.nopol],pemilik:r[idx.pemilik],kec:r[idx.kec]||'',
    jenis:r[idx.jenis]||'',merk:r[idx.merk]||'',model:r[idx.model]||'',tahun:r[idx.tahun]||'',jt:r[idx.jt]||'',
    cc:r[idx.cc]||'',notice:r[idx.notice]||'',bayar:r[idx.bayar]||'',masaAwal:r[idx.masaAwal]||'',masaAkhir:r[idx.masaAkhir]||'',nominal:r[idx.nominal]||'',
    vstatus:dijual?'dijual':'aktif',present:true,source:dijual?'lapor_jual':'awal',note:dijual?LJ_BASE_NOTE:'',upd:''};
  });
}
function rawTrans(){
  return RAW.rows.filter(r=>r[11]).map(r=>({nopol:r[0],pemilik:r[1],tgBayar:r[11],masaAwal:r[12]||'',masaAkhir:r[13]||'',nominal:r[14]||'',sumber:SAMSAT_SRC,ts:''}));
}
function baseMap(){ if(!_rawBase){ _rawBase=new Map(); rawVehicles().forEach(v=>_rawBase.set(v.id,v)); } return _rawBase; }
function packDB(histCap){
  const base=baseMap(); const o={}, n=[];
  DB.vehicles.forEach(v=>{
    const b=base.get(v.id);
    if(!b){ n.push(VCOLS.map(k=>v[k])); return; }
    const d={}; VCOLS.forEach(k=>{ const a=v[k]==null?'':v[k], c=b[k]==null?'':b[k]; if(String(a)!==String(c)) d[k]=v[k]; });
    if(Object.keys(d).length) o[v.id]=d;
  });
  return {fmt:2,o,n,c:DB.companies,h:DB.history.slice(0,histCap),
    t:DB.trans.filter(t=>t.sumber!==SAMSAT_SRC),a:DB.caddr,seq:DB.seq};
}
function unpackDB(p){
  const vehicles=rawVehicles();
  const byId=new Map(); vehicles.forEach(v=>byId.set(v.id,v));
  Object.entries(p.o||{}).forEach(([id,d])=>{ const v=byId.get(id); if(v) Object.assign(v,d); });
  (p.n||[]).forEach(a=>{ const x={}; VCOLS.forEach((k,i)=>x[k]=a[i]); vehicles.push(x); });
  return {vehicles,companies:p.c||[],history:p.h||[],trans:rawTrans().concat(p.t||[]),caddr:p.a||{},seq:p.seq||0};
}
function saveDB(){
  /* data format lama yang besar dibuang lebih dulu agar kuota lega
     (isinya sudah dimuat ke memori oleh loadDB) */
  try{ localStorage.removeItem(DB_KEY_LEGACY); }catch(_){}
  try{
    localStorage.setItem(DB_KEY,JSON.stringify(packDB(1000)));
  }catch(e){
    /* masih penuh (mis. banyak foto bukti tersimpan) -> coba dengan log dipangkas */
    try{ localStorage.setItem(DB_KEY,JSON.stringify(packDB(150))); DB.history=DB.history.slice(0,150); }
    catch(e2){
      if(!window._quotaWarned){ window._quotaWarned=true;
        alert('Penyimpanan browser penuh \u2014 perubahan mungkin tidak tersimpan permanen.\nCoba hapus foto bukti lama atau bersihkan log di menu Histori Data.\n('+e2.message+')'); }
    }
  }
}
function loadDB(){
  const raw2=localStorage.getItem(DB_KEY);
  if(raw2){ try{ return unpackDB(JSON.parse(raw2)); }catch(e){} }
  /* migrasi dari format lama (salinan penuh) bila ada */
  const raw=localStorage.getItem(DB_KEY_LEGACY); if(!raw)return null;
  try{ const o=JSON.parse(raw); return {vehicles:(o.v||[]).map(a=>{const x={};VCOLS.forEach((k,i)=>x[k]=a[i]);return x;}),companies:o.c||[],history:o.h||[],trans:o.t||[],caddr:o.a||{},seq:o.seq||0}; }catch(e){ return null; }
}
function initDB(){
  const saved=loadDB();
  if(saved){ DB=saved;
    /* bila datang dari format lama, langsung konversi ke format hemat & bebaskan kuota */
    if(!localStorage.getItem(DB_KEY)) saveDB();
    return; }
  DB={ vehicles:rawVehicles(),
    companies:[], history:[{ts:nowStr(),aksi:'Inisialisasi',ket:'Master gabungan dimuat: '+RAW.rows.length+' kendaraan / '+(new Set(RAW.rows.map(r=>r[1])).size)+' perusahaan (master lama + master baku baru); '+RAW.rows.filter(r=>r[11]).length+' sudah bayar (realisasi Samsat Jan\u2013Jun 2026); '+Object.keys(LAPOR_JUAL).length+' kendaraan dikeluarkan berdasarkan lapor jual 2020\u20132026 (riwayat tetap tersimpan)'}],
    trans:rawTrans(),
    caddr:JSON.parse(JSON.stringify(ADDR0)), seq:0 };
  saveDB();
}
function logHist(aksi,ket){ DB.history.unshift({ts:nowStr(),aksi,ket,oleh:currentUserLabel()}); saveDB(); if(window.rendered&&rendered.histori) renderHistori(); }
function findV(id){ return DB.vehicles.find(v=>v.id===id); }
function normNopol(s){ return String(s||'').replace(/\s+/g,'').toUpperCase(); }
function toISO(x){
  if(x instanceof Date && !isNaN(x)) return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
  const s=String(x==null?'':x).trim(); if(!s) return '';
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(m) return m[1]+'-'+String(m[2]).padStart(2,'0')+'-'+String(m[3]).padStart(2,'0');
  m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/); if(m) return m[3]+'-'+String(m[2]).padStart(2,'0')+'-'+String(m[1]).padStart(2,'0');
  return '';
}
function parseNom(x){ if(x===''||x==null) return ''; if(typeof x==='number') return Math.round(x); const s=String(x).replace(/,\d{1,2}$/,'').replace(/[^\d]/g,''); const n=+s; return isNaN(n)||n===0?'':n; }
/* Sudah Bayar untuk periode pajak berjalan:
   masa pajak hasil pembayaran masih berlaku, atau (bila masa tidak tersedia)
   pembayaran terakhir belum lewat 12 bulan. */
/* Indeks penerbitan SPJT: nopol -> tanggal penerbitan paling awal (ISO) */
function spjtIndex(){
  const m=new Map();
  getRiwayat().forEach(r=>{
    if(!r.nopols || !r.tglISO) return;
    r.nopols.forEach(np=>{
      const k=normNopol(np);
      if(!m.has(k) || r.tglISO<m.get(k)) m.set(k,r.tglISO);
    });
  });
  return m;
}
/* Statistik nilai transaksi PKB dari data transaksi yang memuat nominal */
function pkbStats(potList){
  /* bila potList diberikan, hitung hanya untuk nopol kendaraan potensial tsb */
  const allow=potList?new Set(potList.map(v=>normNopol(v.nopol))):null;
  const perV=new Map(); /* nopol -> {nom, pemilik} : nominal transaksi terbaru per kendaraan */
  [...DB.trans].sort((a,b)=>String(a.tgBayar||'').localeCompare(String(b.tgBayar||''))).forEach(t=>{
    const key=normNopol(t.nopol);
    if(allow && !allow.has(key)) return;
    if(t.nominal!==''&&t.nominal!=null&&+t.nominal>0) perV.set(key,{nom:+t.nominal,pemilik:t.pemilik||''});
  });
  const noms=[...perV.values()].map(x=>x.nom);
  if(!noms.length) return {n:0};
  const total=noms.reduce((a,b)=>a+b,0);
  const comps=new Set([...perV.values()].map(x=>x.pemilik).filter(Boolean));
  const edges=[500000,1000000,2500000,5000000];
  const labels=['< 500 rb','500 rb \u2013 1 jt','1 \u2013 2,5 jt','2,5 \u2013 5 jt','> 5 jt'];
  const counts=[0,0,0,0,0];
  noms.forEach(n=>{ let k=edges.findIndex(e=>n<e); if(k<0)k=4; counts[k]++; });
  return {n:noms.length,total,avgV:Math.round(total/noms.length),
    avgC:comps.size?Math.round(total/comps.size):0,
    max:Math.max(...noms),min:Math.min(...noms),dist:{labels,counts}};
}
const JENIS_LABEL={A:'Sedan',B:'Jeep',C:'Minibus / Station Wagon',D:'Microbus / Bus',
  E:'Truck / Light Truck',F:'Pick Up / Double Cabin',G:'Truck Besar / Blind Van',R:'Sepeda Motor'};
function jenisLabel(k){ k=String(k||'').trim().toUpperCase(); return JENIS_LABEL[k]?(JENIS_LABEL[k]+' ('+k+')'):(k||'Lainnya'); }
