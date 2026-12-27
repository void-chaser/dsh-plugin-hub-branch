// Round-6 Windows A.1 isolation probe: fail-closed guard for any gh spawn.
// Preloaded via NODE_OPTIONS=--require so test files and their child node scripts inherit it.
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { syncBuiltinESMExports } = require('node:module');
const LOG = process.env.R6_GH_GUARD_LOG;
const MARKER = process.env.R6_GH_GUARD_MARKER || '';
const pathLib = path.win32;
function record(api, command, args) {
  let argv = [];
  if (Array.isArray(command)) { argv = command; command = command[0]; }
  else if (Array.isArray(args)) argv = args;
  const text = String(command);
  const base = pathLib.basename(text.trim().replace(/^"|"$/g, '')).toLowerCase();
  const exe = base.endsWith('.exe') || base.endsWith('.cmd') || base.endsWith('.bat') || base.endsWith('.com') || base.endsWith('.ps1');
  let isGh = (base === 'gh' || /^gh\.(exe|cmd|bat|com|ps1)$/.test(base));
  if (!isGh && !exe) isGh = /(^|[\\/"\s])gh(\.exe|\.cmd)?("|\s|$)/i.test(text);
  if (!isGh) return false;
  const envPath = (process.env.PATH || process.env.Path || '');
  const entries = envPath.split(';').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
  const candidates = [];
  for (const dir of entries) {
    if (!dir) continue;
    for (const n of ['gh', 'gh.exe', 'gh.com', 'gh.cmd', 'gh.bat', 'gh.ps1']) {
      const p = pathLib.join(dir, n);
      try { if (fs.statSync(p).isFile()) { candidates.push(p); break; } } catch {}
    }
    if (candidates.length) break;
  }
  const rec = { marker: MARKER, time: new Date().toISOString(), api, command: String(command), args: argv, cwd: process.cwd(), childPid: process.pid, envPath, windowsPathEntries: entries.length, firstResolvedCandidate: candidates[0] || null, nodeOptions: process.env.NODE_OPTIONS || '' };
  try { fs.appendFileSync(LOG, JSON.stringify(rec) + '\n'); } catch (e) { /* best-effort evidence log */ }
  return true;
}
function deny(api, command, args) {
  const msg = 'R6-GH-GUARD[' + MARKER + ']: blocked gh spawn via ' + api + ': ' + String(command) + ' ' + JSON.stringify(Array.isArray(args) ? args : []);
  const err = new Error(msg); err.code = 'R6_GH_GUARD';
  return err;
}
for (const name of ['spawnSync', 'spawn', 'execFileSync', 'execFile']) {
  const orig = cp[name];
  cp[name] = function (command, args, options) {
    let a = args, o = options;
    if (args && !Array.isArray(args) && typeof args === 'object') { o = args; a = undefined; }
    if (record(name, command, a)) throw deny(name, command, a);
    return orig.apply(this, arguments);
  };
}
for (const name of ['execSync', 'exec']) {
  const orig = cp[name];
  cp[name] = function (command, options) {
    if (record(name, command, [])) throw deny(name, command, []);
    return orig.apply(this, arguments);
  };
}
try { syncBuiltinESMExports(); } catch (e) { /* older node */ }
