import fs from 'node:fs'; import path from 'node:path';
import { R4, delay, slot } from './env.mjs';
import { readState, writeState, stopHost, startHost, alive, ensureBrowser, attachFirstPage, hostUrl } from './lib/ui.mjs';
import { dismissOnboarding } from './lib/flows.mjs';
const x = slot('a');
const before = readState('host-a'); console.log('before pid', before?.pid);
console.log(stopHost('a', { graceful: true }));
for (let i=0;i<40 && before && alive(before.pid); i++) await delay(250);
if (before && alive(before.pid)) { console.log('force stop', stopHost('a', {})); await delay(1000); }
if (before && alive(before.pid)) throw new Error('host a still alive');
const wf = path.join(x.home, 'storages', 'workspace.json');
const doc = JSON.parse(fs.readFileSync(wf, 'utf8'));
const ids = doc.global.workspaceIds; if (ids.length !== 1) throw new Error('expected one workspace, got '+ids.length);
const ws = doc.tables.workspaces[ids[0]];
if (!ws.path.toLowerCase().includes('local-user')) throw new Error('unexpected default path '+ws.path);
console.log('old path', ws.path);
ws.path = x.cwd; ws.title = 'R4 A isolated workspace'; ws.sessionIds = [];
fs.writeFileSync(wf, JSON.stringify(doc, null, 2));
console.log('new path', ws.path);
for (const d of [path.join(x.home,'sessions'), path.join(x.home,'storages','session_projcache')]) { fs.rmSync(d, { recursive: true, force: true }); console.log('cleared', d); }
const st = await startHost('a'); console.log('restarted', st.pid, st.origin, 'cwd', x.cwd);
const b = await ensureBrowser(); const page = await attachFirstPage(b.port); await page.setViewport(1280,900);
await page.goto(hostUrl('a'), 2500); await delay(1500); await dismissOnboarding(page); await delay(400);
const out = await page.eval(() => ({ text: document.body.innerText.slice(0,600), ws: document.querySelector('button[aria-label="Choose workspace"]')?.innerText ?? null }));
console.log(JSON.stringify(out).slice(0,1500));
await page.screenshot('r4-07-isolated-workspace');
const g = await page.eval(async () => { const r = await fetch('/api/dsh-mcp/servers'); return await r.text(); }); console.log('mcp servers:', g.slice(0,800));
await page.close();
