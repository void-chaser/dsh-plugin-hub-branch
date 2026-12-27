import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import {spawnSync} from 'node:child_process';
import {R4, NODE, NPM_CLI, DSH_BIN, slot, cleanText} from './env.mjs';
const pack=JSON.parse(fs.readFileSync(path.join(R4,'logs','pack-local.json'),'utf8'));
const files=pack.artifacts.filter(a=>!a.name.includes('dsh-plugins-all'));
const out={}; fs.mkdirSync(path.join(R4,'logs','subagents'),{recursive:true});
for(const s of ['mcp','usage','verify','notifier']){
  const x=slot(s); for(const d of [x.home,x.agents,x.cwd,x.tmp]) fs.mkdirSync(d,{recursive:true});
  if(!fs.existsSync(path.join(x.profileDir,'package.json'))) {
    const r=spawnSync(NODE,[DSH_BIN,'--profile',x.profile,'--from-default-profile','web','--dump-config'],{env:{...process.env,...x.env},cwd:x.cwd,encoding:'utf8',timeout:120000});
    fs.writeFileSync(path.join(R4,'logs','subagents',s+'-init.log'),cleanText('EXIT '+r.status+'\n'+(r.stdout||'')+'\n'+(r.stderr||'')));
    if(r.status!==0 || !fs.existsSync(path.join(x.profileDir,'package.json'))) throw new Error('init failed '+s+' '+r.status+' '+(r.stderr||'').slice(0,1000));
  }
  const list=files.map(a=>path.join(R4,'artifacts',a.name).replaceAll('\\','/'));
  const r=spawnSync(NODE,[NPM_CLI,'install',...list,'--prefix',x.profileDir,'--ignore-scripts','--no-audit','--no-fund','--offline','--cache',path.join(R4,'temp','npm-cache-'+s)],{encoding:'utf8',cwd:x.profileDir,timeout:240000,env:{...process.env,...x.env}});
  fs.writeFileSync(path.join(R4,'logs','subagents',s+'-install.log'),cleanText('EXIT '+r.status+'\n'+(r.stdout||'')+'\n'+(r.stderr||'')));
  if(r.status!==0) throw new Error('npm install failed '+s+' '+r.status+' '+(r.stderr||'').slice(0,1000));
  const mf=path.join(x.profileDir,'package.json'); const m=JSON.parse(fs.readFileSync(mf,'utf8')); const deps=Object.keys(m.dependencies??{}); const bundles=[...(m.dsh?.profile?.bundles??[])]; const added=[];
  for(const n of deps){ const pj=path.join(x.profileDir,'node_modules',...n.split('/'),'package.json'); if(!fs.existsSync(pj)) continue; const pm=JSON.parse(fs.readFileSync(pj,'utf8')); if(pm.dsh?.bundle?.patch&&!bundles.includes(n)){bundles.push(n); added.push(n);} }
  m.dsh={...(m.dsh??{}),profile:{...(m.dsh?.profile??{}),bundles}}; fs.writeFileSync(mf,JSON.stringify(m,null,2)+'\n');
  const hashes={}; for(const n of deps){ const dir=path.join(x.profileDir,'node_modules',...n.split('/')); const pm=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8')); const idx=path.join(dir,'lib','index.js'); const sha=fs.existsSync(idx)?crypto.createHash('sha256').update(fs.readFileSync(idx)).digest('hex'):null; const tgz=files.find(a=>a.name.includes(n.replace('@wingsky-1/','').replace('dsh-','dsh-'))); hashes[n]={version:pm.version,sha}; }
  out[s]={profile:x.profile,profileDir:x.profileDir,home:x.home,cwd:x.cwd,tmp:x.tmp,bundles,added,hashes}; console.log(s,'bundles',JSON.stringify(bundles),'added',added.join(','));
}
fs.writeFileSync(path.join(R4,'logs','subagents','slot-environments.json'),JSON.stringify(out,null,2));
for(const s of Object.keys(out)) console.log(s,out[s].profileDir);
