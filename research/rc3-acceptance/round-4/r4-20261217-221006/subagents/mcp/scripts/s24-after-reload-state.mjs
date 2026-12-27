import fs from 'node:fs';
import { attach, api, snap, sleep, saveJson } from './mcp-lib.mjs';
const page=await attach(); page.takeEvents(); await sleep(2500);
const sn=await snap(page); console.log('dialogs', JSON.stringify(sn.texts).slice(0,1500));
console.log('body', sn.body.slice(0,300).replace(/\n/g,' | '));
const r=await api(page,'/api/dsh-mcp/servers'); console.log('summary', r.status, JSON.stringify(r.json?.summary??r.json).slice(0,500));
await page.screenshot('24-after-reload-recovered');
console.log('events', JSON.stringify(page.takeEvents()).slice(0,800));
await page.close();