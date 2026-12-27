import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
const load = name => import(pathToFileURL(join(process.cwd(), 'packages/dsh-notifier/src/server', name)));
const {historyStore: store} = await load('stores/impl/history/index.ts');
const {notifierFile, HISTORY_FILE_NAME} = await load('shared/interface.ts');
const file = notifierFile(HISTORY_FILE_NAME);
assert.equal(process.platform,'win32');
assert.ok(file.startsWith(process.env.DSH_HOME + sep));
mkdirSync(dirname(file),{recursive:true});
for (let round = 1; round <= 10; round++) {
  const start = performance.now(), warns = [];
  const rows = Array.from({length:51},(_,i)=>({ts:Date.now(),kind:'done',title:`行${i}`,message:'正文'}));
  store.install({logger:{warn: message => warns.push({ms:Math.round(performance.now()-start),message:message.replaceAll(process.env.DSH_HOME,'<isolated>')})},config:{readConfig:()=>({historyMaxAgeDays:0})}});
  writeFileSync(file, JSON.stringify(rows[0])+'\n');
  for(const row of rows.slice(1))store.append(row);
  let size=0,reads=0,firstMismatch=null;
  do {
    for(let i=0;i<12;i++) {
      const snapshot=await store.read();reads++;
      if(snapshot.length < Math.max(1,size) || !isDeepStrictEqual(snapshot,rows.slice(0,snapshot.length)))firstMismatch??=snapshot.map(v=>v.title);
      size=snapshot.length;
    }
    await new Promise(r=>setTimeout(r,1));
  }while(size<rows.length && performance.now()-start<15000 && !warns.length);
  await store.queue;
  const final=await store.read(),disk=readFileSync(file,'utf8'),missing=rows.filter(r=>!final.some(v=>v.title===r.title)).map(r=>r.title);
  store.release();
  const exact=isDeepStrictEqual(final,rows) && disk===rows.map(r=>JSON.stringify(r)+'\n').join('');
  console.log(JSON.stringify({round,platform:process.platform,node:process.version,ms:Math.round(performance.now()-start),reads,warns,firstMismatch,count:final.length,missing,exact}));
  if(!exact || firstMismatch || warns.length || size!==51){process.exitCode=1;break;}
}
