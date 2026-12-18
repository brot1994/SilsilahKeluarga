// Ekspor GEDCOM 5.5.1 dan arsip ZIP, dibuat seluruhnya di browser.
const BLN='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '),BI=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const tgl=s=>!s||s==='Y'?'':s.length===4?s:`${+s.slice(8)} ${BLN[s.slice(5,7)-1]} ${s.slice(0,4)}`;
const bersih=s=>String(s??'').replace(/[\r\n]+/g,' ').replace(/@/g,'@@').trim();
const isian=(p,k)=>(p.note||'').split('\n').filter(l=>l.startsWith(k+': ')).map(l=>l.slice(k.length+2).trim());
export const namaFile=s=>s.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g,'').replace(/\s+/g,' ').trim().replace(/\.+$/,'').slice(0,90)||'foto';

// orang: daftar orang; media: {idOrang:[{path,judul,utama}]}
export function buatGed(orang,media={},judul='Silsilah Keluarga'){
  const P=Object.fromEntries(orang.map(p=>[p.id,p])),no=Object.fromEntries(orang.map((p,i)=>[p.id,'@I'+(i+1)+'@'])),L=[];
  // satu FAM untuk tiap pasangan, atau satu orang tua bersama anaknya
  const F=new Map(),kunci=l=>[...l].sort().join('|'),fam=l=>{const k=kunci(l);if(!F.has(k))F.set(k,{o:l,a:[]});return F.get(k)};
  for(const p of orang)for(const s of p.sp)if(P[s])fam([p.id,s]);
  for(const p of orang){const l=p.pa.filter(i=>P[i]);if(l.length)fam(l.slice(0,2)).a.push(p.id)}
  const D=new Date(),now=`${D.getDate()} ${BLN[D.getMonth()]} ${D.getFullYear()}`;
  L.push('0 HEAD','1 SOUR SILSILAH','2 NAME Silsilah Keluarga','1 DATE '+now,'1 SUBM @U1@','1 FILE '+bersih(judul)+'.ged','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8','0 @U1@ SUBM','1 NAME Silsilah Keluarga');
  const nf=new Map([...F.values()].map((f,i)=>[f,'@F'+(i+1)+'@'])),S={},C={};
  for(const[f,n]of nf){f.o.forEach(i=>(S[i]??=[]).push(n));f.a.forEach(i=>(C[i]??=[]).push(n))}
  const teks=(lv,t)=>{const b=String(t).replace(/@/g,'@@').split(/\r?\n/),o=[];b.forEach((r,i)=>{const c=Array.from(r);let x=0;do{o.push((i===0&&x===0?`${lv} NOTE `:`${lv+1} ${x?'CONC':'CONT'} `)+c.slice(x,x+180).join(''));x+=180}while(x<c.length)});return o};
  for(const p of orang){
    L.push(`0 ${no[p.id]} INDI`,`1 NAME ${p.n[0]==='('?'':bersih(p.n)} //`);const nick=isian(p,'Panggilan');if(nick.length)L.push('2 NICK '+bersih(nick.join(', ')));
    L.push('1 SEX '+({L:'M',P:'F'}[p.g]||'U'));
    const tl=isian(p,'Tempat lahir')[0];if(p.b||tl){L.push('1 BIRT');if(p.b)L.push('2 DATE '+tgl(p.b));if(tl)L.push('2 PLAC '+bersih(tl))}
    if(p.d)L.push(...(p.d==='Y'?['1 DEAT Y']:['1 DEAT','2 DATE '+tgl(p.d)]));
    for(const k of isian(p,'Kota'))L.push('1 RESI','2 PLAC '+bersih(k));
    const sisa=(p.note||'').split('\n').filter(l=>l.trim()&&!/^(Panggilan|Tempat lahir|Kota|Menikah): /.test(l)).join('\n');if(sisa)L.push(...teks(1,sisa));
    for(const m of media[p.id]||[])L.push('1 OBJE','2 FILE '+m.path,'3 FORM jpg','2 TITL '+bersih(m.judul),'2 _PRIM '+(m.utama?'Y':'N'));
    for(const n of S[p.id]||[])L.push('1 FAMS '+n);for(const n of C[p.id]||[])L.push('1 FAMC '+n)}
  for(const[f,n]of nf){
    let[a,b]=f.o;if(P[a].g==='P'||(b&&P[b].g==='L'&&P[a].g!=='L'))[a,b]=[b,a];
    L.push(`0 ${n} FAM`);if(a)L.push('1 HUSB '+no[a]);if(b)L.push('1 WIFE '+no[b]);
    const x=f.o.length===2&&P[f.o[0]].sp.length===1?isian(P[f.o[0]],'Menikah')[0]:f.o.length===2?isian(P[f.o[1]],'Menikah')[0]:'';
    if(x){const m=x.match(/^(\d+) (\w{3}) (\d{4})$/);L.push('1 MARR','2 DATE '+(m&&BI.includes(m[2])?`${m[1]} ${BLN[BI.indexOf(m[2])]} ${m[3]}`:bersih(x)))}
    if(f.o.length===2&&P[f.o[0]].ex?.includes(f.o[1]))L.push('1 DIV Y');
    for(const c of f.a)L.push('1 CHIL '+no[c])}
  L.push('0 TRLR');return'\ufeff'+L.join('\r\n')+'\r\n'}

const T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=u=>{let c=~0;for(let i=0;i<u.length;i++)c=T[(c^u[i])&255]^(c>>>8);return~c>>>0};
// ZIP tanpa kompresi: JPEG memang sudah terkompresi.
export class Zip{
  constructor(){this.b=[];this.c=[];this.o=0;this.n=0}
  tambah(nama,u){const N=new TextEncoder().encode(nama),D=new Date(),t=D.getHours()<<11|D.getMinutes()<<5|D.getSeconds()>>1,d=D.getFullYear()-1980<<9|D.getMonth()+1<<5|D.getDate(),k=crc(u);
    const h=new DataView(new ArrayBuffer(30));[[0,0x04034b50,4],[4,20,2],[6,0x800,2],[8,0,2],[10,t,2],[12,d,2],[14,k,4],[18,u.length,4],[22,u.length,4],[26,N.length,2],[28,0,2]].forEach(([p,v,s])=>s===4?h.setUint32(p,v,true):h.setUint16(p,v,true));
    const e=new DataView(new ArrayBuffer(46));[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x800,2],[10,0,2],[12,t,2],[14,d,2],[16,k,4],[20,u.length,4],[24,u.length,4],[28,N.length,2],[42,this.o,4]].forEach(([p,v,s])=>s===4?e.setUint32(p,v,true):e.setUint16(p,v,true));
    this.b.push(h.buffer,N,new Blob([u]));this.c.push(e.buffer,N);this.o+=30+N.length+u.length;this.n++}
  selesai(){const s=this.c.reduce((a,x)=>a+x.byteLength,0),z=new DataView(new ArrayBuffer(22));z.setUint32(0,0x06054b50,true);z.setUint16(8,this.n,true);z.setUint16(10,this.n,true);z.setUint32(12,s,true);z.setUint32(16,this.o,true);return new Blob([...this.b,...this.c,z.buffer],{type:'application/zip'})}}
