// Run on the owner's computer, never in CI or a chat sandbox.
// Requires Node 24+, GitHub CLI authenticated to the repository, and
// a Google Desktop OAuth client JSON downloaded by the owner.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const REPO='jbritoartesdigital-pixel/libri-pedidos';
const ENV='libri-intelligence';
const SCOPE='https://www.googleapis.com/auth/drive.file';
const BASE='repos/'+REPO+'/environments/'+ENV;
function gh(args,{input,interactive=false}={}){
 const res=spawnSync('gh',args,interactive?{stdio:'inherit'}:{input,encoding:'utf8',stdio:['pipe','pipe','pipe']});
 if(res.error||res.status!==0)throw Error('Comando GitHub CLI falhou: '+args.slice(0,2).join(' '));
 return res.stdout||'';
}
function secret(name,value){
 gh(['secret','set',name,'--repo',REPO,'--env',ENV],{input:value});
}
function safeEnvironment(){
 // Do not change an existing environment's rules. Fail if it is not restricted.
 const env=JSON.parse(gh(['api',BASE]));
 if(env.deployment_branch_policy?.custom_branch_policies!==true||env.deployment_branch_policy?.protected_branches!==false)throw Error('O environment deve permitir exclusivamente a branch main.');
 const policies=JSON.parse(gh(['api',BASE+'/deployment-branch-policies','--paginate','--slurp']));
 const rows=policies.flatMap(page=>page.branch_policies||[]);
 if(rows.length!==1||rows[0].name!=='main'||rows[0].type!=='branch')throw Error('Políticas do environment não conferidas; mantenha somente main.');
}
async function googleAuth(client){
 const state=randomBytes(32).toString('base64url');
 const verifier=randomBytes(64).toString('base64url');
 const challenge=createHash('sha256').update(verifier).digest('base64url');
 const server=createServer();
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const redirect='http://127.0.0.1:'+server.address().port+'/';
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:client.client_id,redirect_uri:redirect,response_type:'code',scope:SCOPE,access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
  const code=await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Autorização expirada')),300000);
   server.on('request',(req,res)=>{
    const u=new URL(req.url,redirect);
    if(u.pathname!=='/'||u.searchParams.get('state')!==state){res.writeHead(400);res.end('Pedido inválido.');return;}
    clearTimeout(timeout);
    const c=u.searchParams.get('code');
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    res.end(c?'Autorização recebida. Volte ao terminal.':'Autorização não concedida.');
    c?resolve(c):reject(Error('Google não autorizou'));
   });
   console.log('Abra no navegador e autorize apenas os arquivos da integração:\n'+url.href);
  });
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:client.client_id,client_secret:client.client_secret,code,code_verifier:verifier,redirect_uri:redirect,grant_type:'authorization_code'}),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Google não emitiu credencial');
  const token=await response.json();
  if(typeof token.refresh_token!=='string'||token.scope?.trim()!==SCOPE)throw Error('Credencial offline ou escopo exclusivo não confirmado.');
  return token.refresh_token;
 }finally{server.close();}
}
async function main(){
 if(process.argv.length!==3||!process.stdin.isTTY)throw Error('Execute em terminal interativo: node scripts/libri-intelligence-setup.mjs CAMINHO_DO_JSON_OAUTH');
 const client=JSON.parse(readFileSync(process.argv[2],'utf8')).installed;
 if(!client?.client_id?.endsWith('.apps.googleusercontent.com')||typeof client.client_secret!=='string')throw Error('Use o JSON de cliente OAuth do tipo aplicativo para computador.');
 gh(['auth','status']);
 safeEnvironment();
 const flags=JSON.parse(gh(['variable','list','--repo',REPO,'--json','name,value']));
 if(flags.some(x=>['LIBRI_INTELLIGENCE_ENABLED','LIBRI_INTELLIGENCE_SCHEDULED'].includes(x.name)&&x.value==='true'))throw Error('Desative a produção e o agendamento antes de configurar.');
 const rl=createInterface({input:process.stdin,output:process.stdout});
 let account,database,confirm;
 try{
  account=(await rl.question('Cloudflare Account ID: ')).trim();
  database=(await rl.question('D1 Database ID: ')).trim();
  confirm=(await rl.question('Confirma que o novo token foi criado exclusivamente com D1 Read, sem outras permissões? (sim/não): ')).trim().toLowerCase();
 }finally{rl.close();}
 if(!/^[a-f0-9]{32}$/i.test(account)||!/^[a-f0-9-]{36}$/i.test(database)||confirm!=='sim')throw Error('Configuração D1 não confirmada.');
 console.log('Autorize o Google antes de cadastrar os segredos. Nenhum token será exibido.');
 const refresh=await googleAuth(client);
 console.log('Cole o token exclusivo D1 Read quando o GitHub CLI solicitar. Não use o token de deploy.');
 gh(['secret','set','LIBRI_CF_D1_READ_TOKEN','--repo',REPO,'--env',ENV],{interactive:true});
 secret('LIBRI_CF_ACCOUNT_ID',account);
 secret('LIBRI_CF_DATABASE_ID',database);
 secret('LIBRI_GOOGLE_CLIENT_ID',client.client_id);
 secret('LIBRI_GOOGLE_CLIENT_SECRET',client.client_secret);
 secret('LIBRI_GOOGLE_REFRESH_TOKEN',refresh);
 // Preserve a previously provisioned pseudonymization key across reconfiguration.
 const existing=JSON.parse(gh(['secret','list','--repo',REPO,'--env',ENV,'--json','name']));
 if(!existing.some(x=>x.name==='LIBRI_CUSTOMER_PSEUDONYM_KEY'))secret('LIBRI_CUSTOMER_PSEUDONYM_KEY',randomBytes(32).toString('hex'));
 console.log('Credenciais cadastradas. Produção e agendamento continuam desativados. Não execute live antes da homologação.');
}
main().catch(e=>{console.error(e instanceof SyntaxError?'JSON de configuração inválido.':e.message);process.exitCode=1;});
