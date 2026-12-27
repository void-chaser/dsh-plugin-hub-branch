// PID-scoped cleanup for the notifier slot (host 9331, Edge 9332, local webhook 9333).
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { NLOGS, delay } from './env.mjs';
import { readState, stopHost, stopBrowser, portOpen } from './lib/ui.mjs';
const out = { startedAt: new Date().toISOString() };
const host = readState('host-notifier'); const browser = readState('browser'); const wh = readState('webhook');
out.pidsBefore = { host: host && host.pid, browser: browser && browser.pid, webhook: wh && wh.pid };
out.portsBefore = {}; for (const p of [9331, 9332, 9333]) out.portsBefore[p] = await portOpen(p);
out.stopHostReturn = stopHost('notifier');
try { stopBrowser(); out.stopBrowserCalled = true; } catch (e) { out.stopBrowserError = String(e); }
if (wh && wh.pid) { const r = spawnSync('taskkill', ['/PID', String(wh.pid), '/T', '/F'], { encoding: 'utf8' }); out.webhookKill = { exit: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; }
let portsFree = false;
for (let i = 0; i < 60; i++) { let any = false; for (const p of [9331, 9332, 9333]) if (await portOpen(p)) any = true; if (!any) { portsFree = true; break; } await delay(300); }
out.portsAfter = {}; for (const p of [9331, 9332, 9333]) out.portsAfter[p] = await portOpen(p);
out.aliveAfter = {};
for (const pid of [host && host.pid, browser && browser.pid, wh && wh.pid]) { if (!pid) continue; const r = spawnSync('tasklist', ['/FI', 'PID eq ' + pid, '/NH'], { encoding: 'utf8' }); const text = (r.stdout || '').trim(); out.aliveAfter[pid] = text.includes(String(pid)); }
out.portsFree = portsFree; out.ok = portsFree && Object.values(out.portsAfter).every((v) => v === false) && Object.values(out.aliveAfter).every((v) => v === false);
out.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(NLOGS, 'cleanup.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
process.exitCode = out.ok ? 0 : 1;