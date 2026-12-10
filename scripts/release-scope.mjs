// Fail closed: only proven, unchanged PR trees can bypass duplicate browser tests.
// The last deployment is identified by its actual Worker step, not by a commit name.
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function classify(paths){
 const relevant=paths.filter(p=>!/^docs\/|^README(?:\.|$)/.test(p));
 const visual=p=>/^public\/(?:css\/|images\/|fonts\/)|^assets\/store-(?:covers|gallery)\//.test(p);
 const functional=p=>/^public\/|^assets\/store-(?:covers|gallery)\/|^scripts\/prepare-store-(?:covers|gallery)\.py$|^tests\//.test(p);
 return !relevant.length||relevant.every(visual)?'visual':relevant.every(functional)?'functional':'structural';
}
export function databasePlan({baseline,paths,explicitMigrations=false,explicitCatalog=false,firstActivation=false}){
 return {migrations:explicitMigrations||Boolean(baseline&&paths.some(p=>p.startsWith('migrations/'))),catalog:explicitCatalog||Boolean(baseline&&(firstActivation||paths.some(p=>['src/lib/v3-release-catalog.js','scripts/v3-release-catalog.mjs'].includes(p))))};
}
export function passedSteps(jobs,names){return jobs.some(j=>j.conclusion==='success'&&names.every(n=>j.steps?.some(s=>s.name===n&&s.conclusion==='success')));}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
function diff(a,b){return git('diff','--name-only','-z',a,b).split('\0').filter(Boolean);}
function ensureCommit(sha){
 if(!/^[a-f0-9]{40}$/.test(sha||''))return false;
 try{git('cat-file','-e',sha+'^{commit}');return true;}catch{}
 try{git('fetch','--no-tags','origin',sha);git('cat-file','-e',sha+'^{commit}');return true;}catch{return false;}
}
function sameReleaseWorkflow(a,b){
 const workflow=s=>git('show',s+':.github/workflows/publicar.yml').split('\n').filter(l=>!l.startsWith('# Release')).join('\n');
 return workflow(a)===workflow(b);
}
function sameTestTree(a,b){
 try{
  const changed=diff(a,b);
  // A release marker comment does not change the tested application. No other
  // path, or substantive publication-workflow edit, can be ignored.
  if(changed.some(p=>p!=='.github/workflows/publicar.yml'))return false;
  return !changed.length||sameReleaseWorkflow(a,b);
 }catch{return false;}
}
async function main(){
 const e=process.env,repo=e.GITHUB_REPOSITORY,head=git('rev-parse','HEAD');
 const api=async path=>{
  const r=await fetch('https://api.github.com/repos/'+repo+'/'+path,{headers:{Authorization:'Bearer '+e.GH_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('GitHub API '+r.status);
  return r.json();
 };
 const jobs=async id=>(await api('actions/runs/'+id+'/jobs?per_page=100')).jobs||[];
 let baseline='',verified='',paths=[];
 try{
  const recent=(await api('actions/workflows/publicar.yml/runs?branch=main&status=completed&per_page=20')).workflow_runs||[];
  for(const r of recent){
   if(String(r.id)===e.GITHUB_RUN_ID)continue;
   const js=await jobs(r.id);
   if(!js.some(j=>j.steps?.some(s=>s.name==='Publicar Worker'&&s.conclusion==='success')))continue;
   if(!ensureCommit(r.head_sha))break;
   // Never use an older ancestor when the latest actual deployment diverges.
   try{git('merge-base','--is-ancestor',r.head_sha,head);baseline=r.head_sha;}catch{}
   break;
  }
  if(baseline){paths=diff(baseline,head);if(paths.includes('.github/workflows/publicar.yml')&&sameReleaseWorkflow(baseline,head))paths=paths.filter(p=>p!=='.github/workflows/publicar.yml');}
 }catch(err){console.log('Histórico de publicação indisponível; modo conservador.');baseline='';paths=[];}
 let kind=baseline?classify(paths):'structural';
 if(e.FULL_AUDIT!=='true'&&e.PREFLIGHT!=='true'){
  try{
   const runs=(await api('actions/workflows/v3-verify.yml/runs?event=pull_request&status=success&per_page=30')).workflow_runs||[];
   for(const r of runs){
    if(r.head_repository?.full_name!==repo||!ensureCommit(r.head_sha)||!sameTestTree(r.head_sha,head))continue;
    if(passedSteps(await jobs(r.id),['Conferir sintaxe e imports','Testes automatizados','Validar migrations em SQLite (sem produção)','Navegação Chromium (essencial ou auditoria manual)','Atestar árvore idêntica ao HEAD do PR'])){verified=String(r.id);break;}
   }
  }catch{console.log('Validação anterior não comprovada; testes locais obrigatórios.');}
 }
 let firstActivation=false;
 if(baseline)try{
  const enabled=s=>JSON.parse(git('show',s+':wrangler.jsonc')).vars.LIBRI_V3_CHECKOUT_ENABLED==='true';
  firstActivation=!enabled(baseline)&&enabled(head);
 }catch{}
 const manual=e.GITHUB_EVENT_NAME==='workflow_dispatch';
 const plan=databasePlan({baseline,paths,firstActivation,explicitMigrations:manual&&e.APPLY_MIGRATIONS==='true',explicitCatalog:manual&&e.APPLY_CATALOG==='true'});
 if(manual&&e.APPLY_MIGRATIONS==='false')plan.migrations=false;
 if(e.PREFLIGHT==='true'){plan.migrations=false;plan.catalog=false;}
 const cleanup=e.GITHUB_EVENT_NAME==='push'&&e.COMMIT_MESSAGE?.includes('[limpeza-d1-flow-drive]');
 if(cleanup&&e.PREFLIGHT!=='true')plan.migrations=true;
 const out={kind,baseline,verified,tests:!verified,migrations:plan.migrations,catalog:plan.catalog,cleanup:!!cleanup};
 for(const [k,v] of Object.entries(out))appendFileSync(e.GITHUB_OUTPUT,k+'='+v+'\n');
 appendFileSync(e.GITHUB_STEP_SUMMARY,'## Publicação inteligente\n\nEscopo: '+kind+'\n\nBase publicada: '+(baseline||'não comprovada')+'\n\nValidação reutilizada: '+(verified||'nenhuma; executar gates')+'\n\nMigrations autorizadas: '+plan.migrations+' · Sincronização de catálogo: '+plan.catalog+'\n');
 console.log(JSON.stringify(out));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
