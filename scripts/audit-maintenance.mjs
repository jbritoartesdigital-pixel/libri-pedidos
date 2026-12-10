import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';

// Conservative inventory only: dynamic URLs, external embeds and persisted URLs
// cannot be proved unused by a textual scan. This script never deletes files.
const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const textFiles=tracked.filter(p=>/^(public|src|scripts|tests|docs|migrations|\.github)\//.test(p)&&/\.(m?js|cjs|ts|html|css|jsonc?|ya?ml|py|sql|md|txt)$/.test(p));
const sources=textFiles.map(path=>({path,text:readFileSync(path,'utf8')}));
const assets=tracked.filter(p=>/^public\/(?:js|css|images|fonts)\//.test(p));
const candidates=[];
for(const path of assets){
  const relative=path.slice('public/'.length),name=basename(path);
  const refs=sources.filter(x=>x.path!==path&&(x.text.includes(relative)||x.text.includes(name))).map(x=>x.path);
  if(!refs.length)candidates.push(path);
}
const refsByModule=new Map();
for(const {path,text} of sources.filter(x=>x.path.startsWith('public/'))){
  for(const m of text.matchAll(/(?:\/(?:js|css)\/|\.\/)([a-zA-Z0-9._-]+\.(?:m?js|css))\?v=([a-zA-Z0-9._-]+)/g)){
    if(!refsByModule.has(m[1]))refsByModule.set(m[1],new Map());
    const versions=refsByModule.get(m[1]);
    if(!versions.has(m[2]))versions.set(m[2],new Set());
    versions.get(m[2]).add(path);
  }
}
const mixedVersions=[...refsByModule].filter(([,v])=>v.size>1).map(([name,versions])=>({name,versions:[...versions].map(([version,paths])=>({version,paths:[...paths]}))}));
const largest=sources.map(x=>({path:x.path,bytes:Buffer.byteLength(x.text)})).sort((a,b)=>b.bytes-a.bytes).slice(0,20);
const report={tracked:tracked.length,staticAssets:assets.length,scannedTextFiles:textFiles.length,largest,mixedVersions,candidatesWithoutLiteralReferences:candidates,warning:'Candidates are not proof of dead code; check routes, dynamic references, old orders and external published links before removing anything.'};
mkdirSync('.artifacts/maintenance',{recursive:true});
writeFileSync('.artifacts/maintenance/static-audit.json',JSON.stringify(report,null,2)+'\n');
console.log('Manutenção: '+tracked.length+' arquivos rastreados, '+candidates.length+' candidatos sem referência literal, '+mixedVersions.length+' módulos com versões múltiplas. Nenhum arquivo removido.');
