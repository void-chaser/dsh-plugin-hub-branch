
import fs from 'node:fs'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ensureBrowser, attachByUrl, hostUrl } from './lib/ui.mjs';
import { delay, R3 } from './env.mjs';

function echoPids() { try { const out = execFileSync('powershell.exe', ['-NoProfile','-Command', "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*mock-mcp-echo*' } | ForEach-Object { $_.ProcessId }"], { encoding: 'utf8' }); return out.split(/\s+/).filter(Boolean).map(Number); } catch (e) { return ['ERR ' + e.message]; } }

const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin;
const page = await attachByUrl(b.port, origin); await page.setViewport(1280, 900); await delay(300);
const api = async (p, m = 'GET', body = null) => await page.eval(async (p, m, body) => { const r = await fetch(p, { method: m, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j }; }, p, m, body);
const log = {};
let g = await api('/api/dsh-mcp/servers');
log.initial = { status: g.status, servers: g.body.servers.map(s => ({ name: s.name, scope: s.scope, status: s.status, tools: s.tools, toolCallTimeoutMs: s.toolCallTimeoutMs })) };
log.pidsInitial = echoPids();
console.log('initial', JSON.stringify(log.initial), 'pids', log.pidsInitial);

let r = await api('/api/dsh-mcp/servers?name=r3-echo&scope=global', 'PATCH', { enabled: false });
log.disableResponse = { status: r.status, body: r.body.title ?? r.body.error ?? r.body.ok ?? null };
await delay(700);
g = await api('/api/dsh-mcp/servers'); log.afterDisable = { status: g.body.servers[0]?.status, counts: g.body.counts }; log.pidsAfterDisable = echoPids();
console.log('afterDisable', JSON.stringify(log.afterDisable), log.pidsAfterDisable);

r = await api('/api/dsh-mcp/servers?name=r3-echo&scope=global', 'PATCH', { enabled: true });
console.log('reenable patch', r.status);
let st = null; for (let i = 0; i < 20; i++) { await delay(500); g = await api('/api/dsh-mcp/servers'); st = g.body.servers[0]?.status; if (st === 'connected') break; }
log.afterReenable = { status: st, pids: echoPids() };
console.log('afterReenable', JSON.stringify(log.afterReenable));

// crash the stdio MCP child and watch for auto-reconnect
const pids = echoPids().filter(x => typeof x === 'number');
for (const pid of pids) { try { process.kill(pid); } catch {} }
let seen = []; for (let i = 0; i < 30; i++) { await delay(500); g = await api('/api/dsh-mcp/servers'); const s = g.body.servers[0]; seen.push(s?.status); if (i > 2 && s?.status === 'connected' && seen.includes('reconnecting')) break; }
log.afterKill = { statuses: [...new Set(seen)], final: seen[seen.length-1], pids: echoPids(), counts: g.body.counts };
console.log('afterKill', JSON.stringify(log.afterKill));

r = await api('/api/dsh-mcp/tool-disable', 'PATCH', { server: '@global/r3-echo', tool: 'echo', disabled: true });
log.toolDisable = { status: r.status, ok: r.body?.ok, error: r.body?.error ?? null };
try { const us = JSON.parse(fs.readFileSync(path.join(R3, 'temp/home-a/@wingsky-1/dsh-mcp-manager/user-state.json'), 'utf8')); log.userStateDisable = JSON.stringify(us).slice(0, 500); } catch (e) { log.userStateDisable = 'ERR ' + e.message; }
console.log('toolDisable', JSON.stringify(log.toolDisable), log.userStateDisable);
r = await api('/api/dsh-mcp/tool-disable', 'PATCH', { server: '@global/r3-echo', tool: 'echo', disabled: false });
log.toolEnable = { status: r.status, ok: r.body?.ok };
console.log('toolEnable', r.status);
fs.writeFileSync(path.join(R3, 'logs', 'mcp-02-controls.json'), JSON.stringify(log, null, 1));
await page.close(); process.exit(0);
