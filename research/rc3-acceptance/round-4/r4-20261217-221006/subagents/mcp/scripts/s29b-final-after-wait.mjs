import { attach, api, snap, sleep } from './mcp-lib.mjs';
const page=await attach(); await sleep(2500);
const r=await api(page,'/api/dsh-mcp/servers'); const s=r.json?.summary||r.json; console.log('after wait', r.status, JSON.stringify({n:s.servers?.length, cwd:s.cwd, counts:s.counts}));
const sn=await snap(page); console.log('dialogs', sn.texts.length, 'bodyhead', sn.body.slice(0,180).replace(/\n/g,' | '));
await page.screenshot('29b-final-after-wait'); await page.close();