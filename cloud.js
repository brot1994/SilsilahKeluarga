// Penyimpanan bersama di Firebase (Firestore + Authentication).
const V='https://www.gstatic.com/firebasejs/10.14.1/';
const AKUN={b:'baiti@example.com',s:'sakimin@example.com',bs:'admin@example.com'};
const tanda=m=>Object.keys(AKUN).find(k=>AKUN[k]===m)||'';
// Cache foto di perangkat, supaya kunjungan berikutnya tidak mengunduh ulang.
const buka=new Promise(r=>{try{const q=indexedDB.open('silsilah-foto',1);q.onupgradeneeded=()=>q.result.createObjectStore('f');q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)}catch{r(null)}});
const ambil=async k=>{const d=await buka;return d?new Promise(r=>{const q=d.transaction('f').objectStore('f').get(k);q.onsuccess=()=>r(q.result);q.onerror=()=>r()}):undefined};
const simpan=async(k,u)=>{const d=await buka;try{d?.transaction('f','readwrite').objectStore('f').put(u,k)}catch{}};

export async function connect(config,on){
  const[{initializeApp},F,A]=await Promise.all([import(V+'firebase-app.js'),import(V+'firebase-firestore.js'),import(V+'firebase-auth.js')]);
  const app=initializeApp(config),db=F.getFirestore(app),au=A.getAuth(app);
  if(config.emulator){F.connectFirestoreEmulator(db,'127.0.0.1',8080);A.connectAuthEmulator(au,'http://127.0.0.1:9099',{disableWarnings:true})}
  await A.setPersistence(au,A.browserSessionPersistence);
  const isi={};
  const kirim=()=>{if(!['b','s','bs'].every(f=>f in isi))return;
    const penuh=['b','s','bs'].filter(f=>Object.keys(isi[f]).length).length;if(penuh&&penuh<3)return; // menunggu bagian lain
    const l=['b','s','bs'].flatMap(f=>Object.values(isi[f]).map(p=>({...structuredClone(p),fam:f}))),ada=new Set(l.map(p=>p.id));
    l.forEach(p=>{p.pa=p.pa.filter(i=>ada.has(i));p.sp=p.sp.filter(i=>ada.has(i))});on.data(l)};
  for(const f of['b','s','bs'])F.onSnapshot(F.doc(db,'silsilah',f),s=>{if(s.metadata.hasPendingWrites)return;if(!s.exists()&&s.metadata.fromCache)return;isi[f]=s.data()||{};kirim()},e=>console.error(e));
  A.onAuthStateChanged(au,u=>{on.auth(u?tanda(u.email):'')});
  const batas=(p,ms=15000)=>Promise.race([p,new Promise((_,x)=>setTimeout(()=>x(new Error('waktu habis')),ms))]);
  const tulis=async(c,msg,photo)=>{
    if(!navigator.onLine)throw new Error('offline');
    const b=F.writeBatch(db),per={};
    if(photo){b.set(F.doc(db,'foto',photo.k),{d:photo.u});simpan(photo.k,photo.u)}
    for(const x of c){const v=x.b?JSON.parse(x.b):null;if(v)delete v.fam;(per[x.fam]??=[]).push(new F.FieldPath(x.id),v||F.deleteField())}
    for(const f in per)b.update(F.doc(db,'silsilah',f),...per[f]);
    b.set(F.doc(F.collection(db,'riwayat')),{t:F.serverTimestamp(),by:tanda(au.currentUser?.email),msg:String(msg).slice(0,200),ch:JSON.stringify(c)});
    await batas(b.commit());
    for(const x of c){if(x.b){const v=JSON.parse(x.b);delete v.fam;isi[x.fam][x.id]=v}else delete isi[x.fam][x.id]}kirim()};
  return{
    commit:tulis,
    async photo(k){const c=await ambil(k);if(c)return c;const u=(await F.getDoc(F.doc(db,'foto',k))).data()?.d;if(u){simpan(k,u);return u}
      // Foto baru belum terkirim: tampilkan dulu foto lama orang itu kalau ada.
      const l=k.replace(/_[^_]+$/,'_0');return l===k?undefined:(await F.getDoc(F.doc(db,'foto',l))).data()?.d},
    async login(t,me){for(const k of me==='bs'?['bs']:[me,me==='b'?'s':'b','bs']){try{await A.signInWithEmailAndPassword(au,AKUN[k],k==='bs'?t:t.toLowerCase()+'-silsilah');return k}catch(e){if(/network|too-many/.test(e.code))return'net'}}return''},
    logout:()=>A.signOut(au),
    async logs(){const q=await F.getDocs(F.query(F.collection(db,'riwayat'),F.orderBy('t','desc'),F.limit(50)));
      return q.docs.map(d=>{const x=d.data();return{msg:x.msg,by:{b:'Sandi Baiti',s:'Sandi Sakimin',bs:'Admin'}[x.by]||'?',t:x.t?.toDate().toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'})||'',ch:JSON.parse(x.ch)}})},
    // ---------- media ----------
    async media(){const q=await F.getDocs(F.collection(db,'media'));return q.docs.map(d=>({id:d.id,...d.data()}))},
    async mediaIsi(id){const c=await ambil('m_'+id);if(c)return c;const u=(await F.getDoc(F.doc(db,'media_isi',id))).data()?.d;if(u)simpan('m_'+id,u);return u},
    async mediaAsli(m){const b=[];for(let i=0;i<m.k;i++){const s=await F.getDoc(F.doc(db,'media_asli',m.id+'_'+i));if(!s.exists())throw new Error('Bagian foto tidak lengkap');b.push(s.data().b.toUint8Array())}return new Blob(b,{type:m.tp||'image/jpeg'})},
    tandai:(id,v)=>batas(F.updateDoc(F.doc(db,'media',id),v)),
    async bukaUmum(){const s=await F.getDoc(F.doc(db,'pengaturan','media'));return!!s.data()?.terbuka},
    aturUmum:v=>batas(F.setDoc(F.doc(db,'pengaturan','media'),{terbuka:v})),
    // Simpan satu foto: file asli utuh (dipecah), versi tampil, lalu kartu dengan gambar kecil.
    async unggahMedia(file,sha,ada,info){const id=sha;if(ada.has(id))return null;
      const buf=new Uint8Array(await file.arrayBuffer()),im=await createImageBitmap(new Blob([buf],{type:file.type||'image/jpeg'}));
      const kecil=(mx,q)=>{const z=Math.min(1,mx/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*z));c.height=Math.max(1,Math.round(im.height*z));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q)};
      let d=kecil(1400,.82);if(d.length>700000)d=kecil(1200,.7);if(d.length>700000)d=kecil(900,.6);
      const U=900000,k=Math.ceil(buf.length/U);
      for(let i=0;i<k;i++)await batas(F.setDoc(F.doc(db,'media_asli',id+'_'+i),{b:F.Bytes.fromUint8Array(buf.slice(i*U,(i+1)*U))}),120000);
      await batas(F.setDoc(F.doc(db,'media_isi',id),{d}),120000);
      const m={n:info.n||'',org:info.org||[],t:info.t||'',file:info.file||[file.name],w:im.width,h:im.height,sz:buf.length,tp:file.type||'image/jpeg',k,th:kecil(260,.72)};
      await batas(F.setDoc(F.doc(db,'media',id),m),60000);return{id,...m}},
    semua:()=>({tanggal:new Date().toISOString(),orang:structuredClone(isi)}),
    // Gabung tiga arah: isi sekarang, data dasar waktu pengisian awal, dan data baru.
    async perbarui(j,lapor=()=>{}){const e=Object.entries(j.foto||{});let n=0;
      for(let i=0;i<e.length;i+=40){const q=e.slice(i,i+40),ada=await Promise.all(q.map(([k])=>F.getDoc(F.doc(db,'foto',k)))),w=F.writeBatch(db);q.forEach(([k,d],x)=>{if(!ada[x].exists())w.set(F.doc(db,'foto',k),{d})});await w.commit();lapor(n=Math.min(i+40,e.length),e.length)}
      const J=x=>JSON.stringify(x??null),h={baru:0,ubah:0,tetap:0,foto:e.length},b=F.writeBatch(db);
      for(const f of['b','s','bs']){const s=await F.getDocFromServer(F.doc(db,'silsilah',f)),kini=s.data()||{},dasar=j.dasar[f]||{},dasar2=j.dasar2?.[f]||{},n=j.orang[f]||{},hasil={...kini};
        for(const i in n){if(!kini[i]){if(!dasar[i]){hasil[i]=n[i];h.baru++}continue}
          const p={...kini[i]};let u=0,t=0;for(const k in n[i]){if(J(n[i][k])===J(p[k]))continue;if([dasar,dasar2].some(D=>D[i]&&J(p[k])===J(D[i][k]))){p[k]=n[i][k];u=1}else t=1}
          hasil[i]=p;h.ubah+=u;h.tetap+=t}
        b.set(F.doc(db,'silsilah',f),hasil)}
      b.set(F.doc(F.collection(db,'riwayat')),{t:F.serverTimestamp(),by:'bs',msg:'Data baru dipasang',ch:'[]'});
      await b.commit();return h},
    async importData(j,lapor=()=>{}){for(const f of['b','s','bs'])if((await F.getDoc(F.doc(db,'silsilah',f))).exists())throw new Error('Data sudah pernah diisi.');
      const e=Object.entries(j.foto);for(let i=0;i<e.length;i+=50){const b=F.writeBatch(db);e.slice(i,i+50).forEach(([k,d])=>b.set(F.doc(db,'foto',k),{d}));await b.commit();lapor(Math.min(i+50,e.length),e.length)}
      const b=F.writeBatch(db);for(const f of['b','s','bs'])b.set(F.doc(db,'silsilah',f),j.orang[f]);await b.commit()}
  }}
