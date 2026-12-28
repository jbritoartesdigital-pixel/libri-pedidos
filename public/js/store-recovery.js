import {recoveryContactAllowed} from './store-privacy.js?v=2';
const KEY='libriRecoveryContactIdV1',REMOVE='libriRecoveryContactRemovalV1';
const valid=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k)||'null')??fallback;}catch{return fallback;}};
let pending=read(REMOVE,[]);if(!Array.isArray(pending))pending=[];pending=pending.filter(valid);
let busy=false;
async function flush(){
 if(busy)return;busy=true;
 try{for(const id of [...pending]){try{
  const r=await fetch('/api/v3/store/stage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,action:'forget_recovery'}),keepalive:true});
  if(r.ok){pending=pending.filter(x=>x!==id);if(pending.length)localStorage.setItem(REMOVE,JSON.stringify(pending));else localStorage.removeItem(REMOVE);}
 }catch{}}}finally{busy=false;}
}
function idForContact(){
 if(!recoveryContactAllowed()||new URLSearchParams(location.search).get('simular')==='1')return null;
 const saved=read(KEY,null);
 if(valid(saved?.id)&&Date.now()-saved.at<90*86400000&&!pending.includes(saved.id))return saved.id;
 const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 try{localStorage.setItem(KEY,JSON.stringify({id,at:Date.now()}));}catch{}
 return id;
}
export function recordRecoveryContact(name,whatsapp){
 const id=idForContact(),raw=String(whatsapp||''),digits=raw.replace(/\D/g,''),phone=(digits.length===10||digits.length===11)&&!raw.trim().startsWith('+')&&!digits.startsWith('55')?'55'+digits:digits,person=String(name||'').trim();
 if(!id||person.length<2||person.length>160||!(/^(?:[1-9]\d{9,10}|55[1-9]\d{9,10})$/.test(phone)))return;
 void fetch('/api/v3/store/stage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,action:'recovery_contact',name:person,whatsapp:phone,consent:'whatsapp-recovery-v1'}),keepalive:true}).catch(()=>{});
}
function revoke(){
 const saved=read(KEY,null);if(valid(saved?.id)&&!pending.includes(saved.id)){pending.push(saved.id);try{localStorage.setItem(REMOVE,JSON.stringify(pending));}catch{}}
 try{localStorage.removeItem(KEY);}catch{}void flush();
}
if(typeof window!=='undefined'){
 window.addEventListener('libri-contact-privacy-change',e=>{if(e.detail?.allowed===false)revoke();});
 window.addEventListener('online',flush);void flush();
}
