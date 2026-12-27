import fs from 'node:fs'; import path from 'node:path';
import { R4, delay, NODE } from '../../../scripts/env.mjs';
import { attach, api, saveJson, OUT, CWD, HOME, sleep } from './mcp-lib.mjs';
const page = await attach();
const echoScript = path.join(R4, 'subagents', 'mcp', 'scripts', 'echo-mcp.mjs');
const logFile = path.join(OUT, 'echo-api-matrix.jsonl');
fs.writeFileSync(logFile, '');
const P = path.join(CWD, 'proj-p'), W = path.join(CWD, 'proj-w');
const legacyDir = path.join(CWD, 'proj-legacy'); fs.mkdirSync(legacyDir, { recursive: true }); fs.writeFileSync(path.join(legacyDir, 'marker.txt'), 'R4 legacy fixture');
const results = [];
const serversOf = async (cwd) => (await api(page, '/api/dsh-mcp/servers' + (cwd ? '?cwd=' + encodeURIComponent(cwd) : ''))).json;
const waitConnected = async (cwd, name, want = 'connected', ms = 15000) => { const end = Date.now()+ms; let srv=null; while (Date.now()<end) { const j = await serversOf(cwd); srv = (j?.servers||[]).find(s=>s.name===name) || null; if (srv && srv.status===want) break; await sleep(300); } return srv; };
const bodyBase = { transport:'stdio', enabled:true, command:NODE, args:[echoScript] };
async function create(tag, scope, sessionCwd, serverCwd, marker, extra = {}) {
  const name = 'api-' + tag;
  const body = { ...bodyBase, name, scope, env:{ R4_ECHO_LOG: logFile, R4_ECHO_MARKER: marker, R4_ECHO_LABEL: name }, ...extra };
  if (sessionCwd !== undefined) body.cwd = sessionCwd;
  if (serverCwd !== undefined) body.serverCwd = serverCwd;
  const r = await api(page, '/api/dsh-mcp/servers', 'POST', body);
  const rec = { tag, name, scope, sessionCwd, serverCwd, status: r.status, response: r.json, text: r.status>=400 ? r.text.slice(0,1000) : undefined };
  if (r.status === 201) { rec.connected = await waitConnected(sessionCwd, name); rec.echo = fs.existsSync(logFile) ? fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(JSON.parse).filter(x=>x.marker===marker && x.kind==='startup') : []; }
  results.push(rec); saveJson('s08-api-matrix-results.json', results);
  console.log('CREATE', tag, r.status, rec.connected ? (rec.connected.status + ' | cwd=' + rec.connected.cwd + ' | tools=' + (rec.connected.tools||[]).length) : r.text?.slice(0,300));
  return rec;
}
// 0. ensure session is P
console.log('set P', (await api(page, '/api/dsh-mcp/session', 'POST', { cwd: P })).status);
// 1. explicit split
await create('explicit-2', 'project', P, path.join(CWD,'svc-plain'), 'marker-explicit-2-P');
// 2. Chinese + space
await create('cnspace', 'project', P, path.join(CWD,'svc 中文 空格'), 'marker-cnspace-P');
// 3. empty string serverCwd
await create('emptycwd', 'project', P, '', 'marker-emptycwd-P');
// 4. null serverCwd
await create('nullcwd', 'project', P, null, 'marker-nullcwd-P');
// 5. relative serverCwd
await create('relative', 'project', P, 'svc-relative', 'marker-relative-P');
// 6. legacy: only cwd = both session and server cwd; use fresh proj-legacy
await create('legacy', 'project', legacyDir, undefined, 'marker-legacy');
console.log('after legacy session summary', (await serversOf(undefined)).cwd, (await serversOf(undefined)).projectRoot);
// legacy project store should be under legacyDir/.dsh
const legacyCfg = path.join(legacyDir, '.dsh', '@wingsky-1', 'dsh-mcp-manager', 'mcp.json'); console.log('legacy cfg exists', fs.existsSync(legacyCfg), fs.existsSync(legacyCfg) ? fs.readFileSync(legacyCfg,'utf8').slice(0,500):'');
// 7. global scope with session cwd
await create('global', 'global', P, path.join(CWD,'svc-alt'), 'marker-global');
// dump persisted stores
const f = (p) => fs.existsSync(p) ? JSON.parse(fs.readFileSync(p,'utf8')) : null;
const pcfg = f(path.join(P, '.dsh', '@wingsky-1', 'dsh-mcp-manager', 'mcp.json'));
const gcfg = f(path.join(HOME, '@wingsky-1', 'dsh-mcp-manager', 'mcp.json'));
saveJson('s08-project-store.json', pcfg); saveJson('s08-global-store.json', gcfg);
console.log('project store cwds', JSON.stringify((pcfg?.servers||[]).map(x=>[x.name,x.cwd])));
console.log('global store cwds', JSON.stringify((gcfg?.servers||[]).map(x=>[x.name,x.cwd])));
const all = await api(page, '/api/dsh-mcp/servers?cwd=' + encodeURIComponent(P)); saveJson('s08-servers-P-after-matrix.json', all.json);
console.log('P summary', JSON.stringify(all.json?.counts), 'names', JSON.stringify((all.json?.servers||[]).map(x=>[x.name,x.scope,x.status,x.cwd ? path.basename(x.cwd): null])));
const allG = await api(page, '/api/dsh-mcp/servers?cwd=' + encodeURIComponent(P));
await page.close();