import fs from 'node:fs';
import { ensureBrowser, listPages, Page, hostUrl, stopBrowser } from '../../../scripts/lib/ui.mjs';
import { delay } from '../../../scripts/env.mjs';

try { process.kill(37936, 'SIGKILL'); } catch {}
const old=JSON.parse(fs.readFileSync('WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/state-mcp/browser.json','utf8')); console.log('old browser', old.pid, old.port);
stopBrowser(); await delay(1500);
const b=await ensureBrowser(); console.log('new browser', JSON.stringify({pid:b.pid,port:b.port}));
await delay(500); let pages=await listPages(b.port); console.log('pages', pages.length);
const page=await Page.attach(pages[0]); await page.setViewport(1440,1000); await page.goto(hostUrl('mcp'), 2500);
let s=await page.eval(()=>({t:document.title, body:document.body.innerText.slice(0,400), dialogs:document.querySelectorAll('[role=dialog]').length})); console.log(JSON.stringify(s));
await page.screenshot('23b-after-browser-restart');
let r=await page.eval(async()=>{ const x=await fetch('/api/dsh-mcp/servers'); const j=await x.json(); return {status:x.status, names:(j.summary?.servers||[]).map(s=>s.name+':'+s.scope+':'+s.status), cwd:j.summary?.cwd, projectRoot:j.summary?.projectRoot}; });
console.log(JSON.stringify(r).slice(0,1000));
await page.close();