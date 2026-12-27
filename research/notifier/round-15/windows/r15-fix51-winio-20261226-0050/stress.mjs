import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
const load = p=>import(pathToFileURL(join(process.cwd(),'src/server',p)));
const { writeTextAtomic,notifierFile,HISTORY_FILE_NAME }=await load('shared/interface.ts');
const { historyStore:store }=await load('stores/impl/history/index.ts');
const f=notifierFile(HISTORY_FILE_NAME), a=join(dirname(f),'atomic.txt');
if(!f.startsWith(process.env.DSH_HOME+'\\')||process.platform!=='win32')throw Error('isolation');
await mkdir(dirname(f),{recursive:true});
const result={platform:process.platform,node:process.version,started:new Date(),atomic:{writes:500,reads:0,badReads:0,errors:{}},history:{appends:50,reads:0,empty:0,badPrefix:0,errors:{}}};
const {atomic,history}=result;
function fault(obj,msg){const key=msg.match(/(EPERM|EACCES|EBUSY|ENOENT):.*?, (rename|open|read|write)/)?.slice(1).join(':')??'other';obj.errors[key]=(obj.errors[key]??0)+1;obj.sample??=msg;}
const payloads=Array.from({length:501},(_,i)=>`${i}::value`);
await writeFile(a,payloads[0]);
for(const s of payloads.slice(1)){
  const [r] = await Promise.all([writeTextAtomic(a,s),(async()=>{for(let i=0;i<5;i++){
    atomic.reads++;try{if(!payloads.includes(await readFile(a,'utf8')))atomic.badReads++}catch(e){fault(atomic,e.message)}
  }})()]);
  if(!r.ok)fault(atomic,r.reason);
}
atomic.final=await readFile(a,'utf8');
const rows=Array.from({length:51},(_,i)=>({ts:Date.now(),kind:'done',title:`row-${i}`,message:'disk'}));
await writeFile(f,JSON.stringify(rows[0])+'\n');
store.install({logger:{warn:m=>fault(history,m)},config:{readConfig:()=>({historyMaxAgeDays:0})}});
for(const row of rows.slice(1))store.append(row);
let active=true;
const reader=(async()=>{while(active){for(let i=0;i<12;i++){
  history.reads++;try{const r=await store.read();if(!r.length)history.empty++;if(!isDeepStrictEqual(r,rows.slice(0,r.length)))history.badPrefix++}catch(e){fault(history,e.message)}
}await new Promise(r=>setTimeout(r,1))}})();
await store.queue; active=false;await reader;
const records=await store.read();store.release();
history.count=records.length;history.missing=rows.filter(e=>!records.some(x=>x.title===e.title)).map(e=>e.title);
history.exact=isDeepStrictEqual(records,rows)&&await readFile(f,'utf8')===rows.map(r=>JSON.stringify(r)+'\n').join('');
result.leftovers=(await readdir(dirname(f))).filter(x=>x.includes('.tmp-'));
result.ok=atomic.final===payloads.at(-1)&&!atomic.badReads&&!Object.keys(atomic.errors).length&&!Object.keys(history.errors).length&&history.exact&&!history.empty&&!history.badPrefix&&history.reads>0&&!result.leftovers.length;
result.finished=new Date();console.log(JSON.stringify(result,null,2));process.exitCode=result.ok?0:1;
