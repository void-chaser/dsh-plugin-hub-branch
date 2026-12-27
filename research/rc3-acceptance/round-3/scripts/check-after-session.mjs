
import fs from 'node:fs';
await new Promise(r=>setTimeout(r,3000));
const f='WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-3/temp/home-a/@wingsky-1/dsh-notifier/history.jsonl';
const lines=fs.existsSync(f)?fs.readFileSync(f,'utf8').trim().split('\n').filter(Boolean):[];
console.log('history lines', lines.length);
for (const l of lines.slice(-5)) { try { const j=JSON.parse(l); console.log(JSON.stringify({ts:j.ts,kind:j.kind,title:j.title,message:(j.message||'').slice(0,120),channels:(j.channels||[]).map(c=>({id:c.channelId,status:c.status,error:c.error?.slice?.(0,80)})), sessionId:j.sessionId, keys:Object.keys(j)})); } catch(e){ console.log('bad', l.slice(0,100)); } }
const dir='WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-3/temp/home-a/@wingsky-1/dsh-notifier/';
console.log('files', fs.readdirSync(dir));
const st=JSON.parse(fs.readFileSync(dir+'status.json','utf8')); console.log('status', JSON.stringify(st).slice(0,500));
