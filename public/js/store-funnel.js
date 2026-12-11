import {analyticsAllowed,namedAnalyticsAllowed,extendedAnalyticsAllowed} from './store-privacy.js';
const KEY='libriStoreJourneyV1',FORGET_KEY='libriStoreNameRemovalV1',ATTR_FORGET_KEY='libriStoreAttributionRemovalV2';
// Keep only fixed source categories in memory before consent. Never transmit raw UTMs or referrer URLs.
export function classifyLanding(search='',referrer=''){
 const params=new URLSearchParams(search);
 const sourceValue=String(params.get('utm_source')||'').trim().toLowerCase();
 const known={ig:'instagram',instagram:'instagram',fb:'facebook',facebook:'facebook',meta:'meta',
  whatsapp:'whatsapp',wa:'whatsapp',google:'google',tiktok:'tiktok',pinterest:'pinterest',email:'email',newsletter:'email',libri:'libri'};
 let host='';try{host=new URL(referrer).hostname.toLowerCase().replace(/\.$/,'');}catch{}
 const within=x=>host===x||host.endsWith('.'+x);
 const refSource=within('instagram.com')?'instagram':within('facebook.com')||within('fb.com')?'facebook':within('whatsapp.com')||within('wa.me')?'whatsapp':
  /^([a-z0-9-]+\.)*google\.(com(\.[a-z]{2})?|[a-z]{2})$/.test(host)?'google':within('tiktok.com')?'tiktok':within('pinterest.com')||within('pin.it')?'pinterest':within('libriconvites.com.br')?'libri':host?'other':'unknown';
 const source=Object.hasOwn(known,sourceValue)?known[sourceValue]:sourceValue?'other':params.has('gclid')?'google':refSource;
 const m=String(params.get('utm_medium')||'').trim().toLowerCase();
 // fbclid can be organic or paid; it is not a paid-media signal.
 const medium=['cpc','ppc','cpm','paid','paid_social','paid-social','paid_search','paid-search','ads','sponsored','anuncio'].includes(m)||params.has('gclid')?'paid':
  ['organic','organico','organic_social','organic-social'].includes(m)?'organic':m==='email'||source==='email'?'email':m==='referral'||(!m&&host&&source!=='libri')?'referral':'unknown';
 return {source,medium};
}
const landing=typeof location!=='undefined'?classifyLanding(location.search,typeof document==='undefined'?'':document.referrer):{source:'unknown',medium:'unknown'};
let attrQueue=[];try{const saved=JSON.parse(localStorage.getItem(ATTR_FORGET_KEY)||'[]');if(Array.isArray(saved))attrQueue=saved.filter(x=>/^[a-f0-9]{32}$/.test(x));}catch{}
let attrBusy=false;
function saveAttrQueue(){try{if(attrQueue.length)localStorage.setItem(ATTR_FORGET_KEY,JSON.stringify(attrQueue));else localStorage.removeItem(ATTR_FORGET_KEY);}catch{}}
function forgetAttribution(id){if(!/^[a-f0-9]{32}$/.test(id||''))return;if(!attrQueue.includes(id))attrQueue.push(id);saveAttrQueue();void flushAttrQueue();}
async function flushAttrQueue(){if(attrBusy)return;attrBusy=true;try{for(const id of [...attrQueue]){try{const r=await enqueue({id,action:'forget_attribution'});if(r?.ok){attrQueue=attrQueue.filter(x=>x!==id);saveAttrQueue();}}catch{}}}finally{attrBusy=false;}}
let sentAttribution='',modelEvents=new Set();
function recordAttribution(id){
 if(!extendedAnalyticsAllowed()||attrQueue.includes(id)||sentAttribution===id)return;
 sentAttribution=id;
 enqueue({id,action:'attribution',...landing,consent:'analytics-v2'},()=>extendedAnalyticsAllowed()).then(r=>{if(!r?.ok&&sentAttribution===id)sentAttribution='';}).catch(()=>{if(sentAttribution===id)sentAttribution='';});
}
export function trackStoreModel(product,kind){
 if(!extendedAnalyticsAllowed()||!['view','select'].includes(kind)||!/^[a-z0-9_]{1,64}$/.test(product||''))return;
 const id=storeJourneyId();if(!id||attrQueue.includes(id))return;
 recordAttribution(id);const key=id+':'+product+':'+kind;if(modelEvents.has(key))return;modelEvents.add(key);
 enqueue({id,action:'product',product,kind,consent:'analytics-v2'},()=>extendedAnalyticsAllowed()).then(r=>{if(!r?.ok)modelEvents.delete(key);}).catch(()=>modelEvents.delete(key));
}
let forgetQueue=[];try{const saved=JSON.parse(localStorage.getItem(FORGET_KEY)||'[]');if(Array.isArray(saved))forgetQueue=saved.filter(x=>/^[a-f0-9]{32}$/.test(x));}catch{}
let forgetBusy=false;function saveForget(){try{if(forgetQueue.length)localStorage.setItem(FORGET_KEY,JSON.stringify(forgetQueue));else localStorage.removeItem(FORGET_KEY);}catch{}}
function queueForget(id){if(!/^[a-f0-9]{32}$/.test(id||''))return;if(!forgetQueue.includes(id))forgetQueue.push(id);saveForget();flushForget();}
async function flushForget(){if(forgetBusy)return;forgetBusy=true;try{for(const id of [...forgetQueue]){try{const response=await enqueue({id,action:'forget_name'});if(response?.ok){forgetQueue=forgetQueue.filter(x=>x!==id);saveForget();}}catch{}}}finally{forgetBusy=false;}}
let current=null,last='',chain=Promise.resolve(),preferred='',observedStage='',sentIdentity='';
function enqueue(payload,guard=()=>true){chain=chain.catch(()=>{}).then(()=>guard()?fetch('/api/v3/store/stage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),keepalive:true}):undefined);return chain;}
export function setJourneyName(name){preferred=String(name||'').trim().slice(0,60);if(observedStage)trackStoreStage(observedStage);}
function recordIdentity(id){if(!namedAnalyticsAllowed()||!preferred||forgetQueue.includes(id)||sentIdentity===id+':'+preferred)return;const key=id+':'+preferred;sentIdentity=key;enqueue({id,action:'identify',name:preferred,consent:'named-v1'},()=>namedAnalyticsAllowed()).then(r=>{if(!r?.ok&&sentIdentity===key)sentIdentity='';}).catch(()=>{if(sentIdentity===key)sentIdentity='';});}
export function storeJourneyId(){
 try{
  if(!analyticsAllowed()||new URLSearchParams(location.search).get('simular')==='1')return null;
  const now=Date.now();if(!current){try{current=JSON.parse(sessionStorage.getItem(KEY)||'null');}catch{}}
  if(!current||!(/^[a-f0-9]{32}$/.test(current.id||''))||now-current.at>86400000){current={id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),at:now};last='';}
  current.at=now;try{sessionStorage.setItem(KEY,JSON.stringify(current));}catch{}return current.id;
 }catch{return null;}
}
export function trackStoreStage(stage){
 observedStage=stage;const id=storeJourneyId();if(!id)return;
 if(last!==id+':'+stage){last=id+':'+stage;enqueue({id,stage},()=>analyticsAllowed()).catch(()=>{});}
 recordIdentity(id);recordAttribution(id);
}
export function finishStoreJourney(){current=null;last='';sentIdentity='';sentAttribution='';modelEvents.clear();preferred='';observedStage='';try{sessionStorage.removeItem(KEY);}catch{}}

if(typeof window!=='undefined'){window.addEventListener('online',flushForget);window.addEventListener('online',flushAttrQueue);flushForget();flushAttrQueue();window.addEventListener('libri-privacy-change',e=>{if(e.detail?.previous==='allow_named'&&!namedAnalyticsAllowed()){let id=current?.id;try{id=id||JSON.parse(sessionStorage.getItem(KEY)||'null')?.id;}catch{}if(/^[a-f0-9]{32}$/.test(id||''))queueForget(id);sentIdentity='';}if(!extendedAnalyticsAllowed()&&sentAttribution){forgetAttribution(sentAttribution);sentAttribution='';modelEvents.clear();}if(!analyticsAllowed()){let id=current?.id;try{id=id||JSON.parse(sessionStorage.getItem(KEY)||'null')?.id;}catch{}if(id)forgetAttribution(id);current=null;last='';sentIdentity='';sentAttribution='';modelEvents.clear();try{sessionStorage.removeItem(KEY);}catch{}}else if(observedStage)trackStoreStage(observedStage);});
}
