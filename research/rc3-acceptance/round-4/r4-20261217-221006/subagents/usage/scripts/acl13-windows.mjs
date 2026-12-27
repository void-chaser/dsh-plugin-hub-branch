import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { pathToFileURL, fileURLToPath } from 'node:url';
const RUN = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006';
const WT = 'WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4';
const SRC = WT + '/packages/dsh-provider-usage/src/shared/ui-config.ts';
const UI_HREF = pathToFileURL(SRC).href;
const SELF = fileURLToPath(import.meta.url);
const OUT = RUN + '/logs/subagents/usage/acl13-windows.json';
const IAC = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'icacls.exe');
const WHO = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'whoami.exe');
const round = (n) => Math.round(n * 10) / 10;
const slim = (e) => e ? { name: e.name, message: e.message, code: e.code ?? null, errno: e.errno ?? null, syscall: e.syscall ?? null, path: e.path ?? null } : null;
function run(exe, args, opts = {}) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = execFile(exe, args, { windowsHide: true, timeout: opts.timeout ?? 30000, maxBuffer: 4 * 1024 * 1024, env: opts.env ?? process.env }, (err, stdout, stderr) => {
      resolve({ exe, args: args.map(a => a.includes('S-1-5-') || a.includes('*S-') ? a : a), code: err ? (err.code ?? 'ERR') : 0, error: err ? err.message : null, stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), ms: round(performance.now() - t0) });
    });
    if (opts.input !== undefined) { child.stdin.end(opts.input); }
  });
}
const snapScript = [
  "$ErrorActionPreference='Stop'",
  '$t=$env:ACL_TARGET',
  "if ($env:ACL_KIND -eq 'dir') { $acl=[IO.Directory]::GetAccessControl($t) } else { $acl=[IO.File]::GetAccessControl($t) }",
  '$rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]) | ForEach-Object { [pscustomobject]@{ sid=$_.IdentityReference.Value; type=$_.AccessControlType.ToString(); typeNum=[int]$_.AccessControlType; rights=$_.FileSystemRights.ToString(); rightsNum=[int]$_.FileSystemRights; inherited=$_.IsInherited } })',
  '$owner=$acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value',
  '[pscustomobject]@{ protected=$acl.AreAccessRulesProtected; owner=$owner; rules=$rules } | ConvertTo-Json -Depth 6 -Compress'
].join('; ');
async function snapshot(target, kind = 'file') {
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', snapScript], { env: { ...process.env, ACL_TARGET: target, ACL_KIND: kind } });
  if (r.code !== 0) throw new Error('PowerShell ACL snapshot failed: ' + r.stderr + ' ' + r.error);
  const j = JSON.parse(r.stdout.trim());
  j.rules = Array.isArray(j.rules) ? j.rules : j.rules ? [j.rules] : [];
  return j;
}
async function acl(target, kind = 'file') {
  const parsed = await snapshot(target, kind);
  const raw = await run(IAC, [target]);
  return { parsed, rawIcacls: raw.stdout.trim(), rawExit: raw.code };
}
function restricted(a, sid) {
  return !!(a && a.protected === true && a.rules.length === 1 && a.rules[0].sid === sid && (a.rules[0].type === 'Allow' || a.rules[0].typeNum === 0) && (String(a.rules[0].rights).includes('FullControl') || a.rules[0].rightsNum === 2032127) && a.rules[0].inherited === false);
}
function listing(dir) { return fs.readdirSync(dir).sort(); }
const mode = process.argv[2];
if (mode === '--child-missing' || mode === '--child-nonzero') {
  // Node 26 itself may need the real SystemRoot at startup, so override only after boot.
  const fakeRoot = process.argv[4]; process.env.SystemRoot = fakeRoot;
  const ui = await import(UI_HREF);
  const file = process.argv[3]; const t0 = performance.now();
  let out = { mode, file, ok: false, error: null, ms: 0, SystemRoot: process.env.SystemRoot };
  try { await ui.atomicWrite(file, 'new-after-write\n'); out.ok = true; } catch (e) { out.error = slim(e); }
  out.ms = round(performance.now() - t0);
  console.log('ACL13_RESULT ' + JSON.stringify(out));
  process.exit(0);
}
const ui = await import(UI_HREF);
const out = { slot: 'usage', issue: '#13', startedAt: new Date().toISOString(), node: process.version, platform: process.platform, systemRoot: process.env.SystemRoot, source: SRC, sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(SRC)).digest('hex'), checks: {}, hostFiles: [], limitations: [] };
let fixtureRoot = null;
try {
  const who = await run(WHO, ['/user', '/fo', 'csv', '/nh']);
  const m = who.stdout.match(/"(S-1-(?:\d+-)+\d+)"\s*$/);
  if (!m) throw new Error('SID parse failed: ' + who.stdout + who.stderr);
  const SID = m[1]; out.sid = SID; out.whoami = { code: who.code, stdout: who.stdout.trim(), ms: who.ms };
  fixtureRoot = path.join(RUN, 'temp', 'usage-tmp', 'acl13', 'run-' + Date.now());
  fs.mkdirSync(fixtureRoot, { recursive: true }); out.fixtureRoot = fixtureRoot;
  const priv = path.join(fixtureRoot, 'private-parent'); const loose = path.join(fixtureRoot, 'loose-parent');
  fs.mkdirSync(priv); fs.mkdirSync(loose);
  out.checks.privateParentSetup = await run(IAC, [priv, '/inheritance:r', '/grant:r', '*'+SID+':(OI)(CI)F']);
  out.checks.looseParentSetup = await run(IAC, [loose, '/grant', '*S-1-1-0:(OI)(CI)F']);
  const privParent = await acl(priv, 'dir'); const looseParent = await acl(loose, 'dir'); out.checks.parents = { private: privParent, loose: looseParent };
  // private parent: first create, overwrite, failure cleanup
  const pf = path.join(priv, 'day.jsonl'); let t0 = performance.now(); await ui.atomicWrite(pf, 'private-first\n'); let ms1 = round(performance.now() - t0);
  const privAfterFirst = await acl(pf); out.checks.privateFirst = { path: pf, durationMs: ms1, listing: listing(priv), content: fs.readFileSync(pf, 'utf8'), acl: privAfterFirst, restricted: restricted(privAfterFirst.parsed, SID) };
  t0 = performance.now(); await ui.atomicWrite(pf, 'private-second\n'); const ms2 = round(performance.now() - t0);
  const privAfterSecond = await acl(pf); out.checks.privateOverwrite = { durationMs: ms2, listing: listing(priv), content: fs.readFileSync(pf, 'utf8'), acl: privAfterSecond, restricted: restricted(privAfterSecond.parsed, SID) };
  const pfail = path.join(priv, 'fail-target'); fs.mkdirSync(pfail);
  let perr = null; t0 = performance.now(); try { await ui.atomicWrite(pfail, 'must-fail\n'); } catch (e) { perr = slim(e); } const pms = round(performance.now() - t0);
  const privAfterFail = await acl(pfail, 'dir'); out.checks.privateFailure = { durationMs: pms, error: perr, listingAfter: listing(priv), tempResidues: listing(priv).filter(n => n.endsWith('.tmp')), targetStillDirectory: fs.statSync(pfail).isDirectory(), acl: privAfterFail };
  // loose parent: first create, overwrite inherited-broad preexisting file, failure cleanup
  const lf = path.join(loose, 'loose-new.jsonl'); t0 = performance.now(); await ui.atomicWrite(lf, 'loose-first\n'); const lms1 = round(performance.now() - t0);
  const looseAfterFirst = await acl(lf); out.checks.looseFirst = { path: lf, durationMs: lms1, listing: listing(loose), content: fs.readFileSync(lf, 'utf8'), acl: looseAfterFirst, restricted: restricted(looseAfterFirst.parsed, SID) };
  const le = path.join(loose, 'preexisting.jsonl'); fs.writeFileSync(le, 'old-loose-acl\n');
  const loosePreexist = await acl(le); const beforeRules = loosePreexist.parsed.rules.map(r => r.sid);
  t0 = performance.now(); await ui.atomicWrite(le, 'replaced-by-atomic\n'); const lms2 = round(performance.now() - t0);
  const looseAfterSecond = await acl(le); out.checks.looseOverwrite = { durationMs: lms2, listing: listing(loose), content: fs.readFileSync(le, 'utf8'), preexistingHadEveryone: beforeRules.includes('S-1-1-0'), preexistingAcl: loosePreexist, acl: looseAfterSecond, restricted: restricted(looseAfterSecond.parsed, SID) };
  const lfail = path.join(loose, 'fail-target'); fs.mkdirSync(lfail);
  let lerr = null; try { await ui.atomicWrite(lfail, 'must-fail\n'); } catch (e) { lerr = slim(e); }
  const looseAfterFail = await acl(lfail, 'dir'); out.checks.looseFailure = { error: lerr, listingAfter: listing(loose), tempResidues: listing(loose).filter(n => n.endsWith('.tmp')), targetStillDirectory: fs.statSync(lfail).isDirectory(), acl: looseAfterFail };
  // permission tool unavailable: child process, fresh module, SystemRoot with no System32/whoami.exe
  const missDir = path.join(fixtureRoot, 'tool-missing'); fs.mkdirSync(missDir); const missingFake = path.join(fixtureRoot, 'fake-root-empty'); fs.mkdirSync(missingFake);
  const missTarget = path.join(missDir, 'target.json');
  const miss = spawnSync(process.execPath, [SELF, '--child-missing', missTarget, missingFake], { env: process.env, encoding: 'utf8', timeout: 60000 });
  const missLine = (miss.stdout || '').split(/\r?\n/).find(s => s.startsWith('ACL13_RESULT '));
  out.checks.toolMissing = { childExit: miss.status, signal: miss.signal, stderrTail: (miss.stderr || '').slice(-800), result: missLine ? JSON.parse(missLine.slice(13)) : null, listingAfter: listing(missDir), targetExists: fs.existsSync(missTarget), tempResidues: listing(missDir).filter(n => n.endsWith('.tmp')) };
  // permission tool present but fails: real whoami plus icacls.exe replaced by whoami.exe (invalid args -> nonzero)
  const nzFake = path.join(fixtureRoot, 'fake-root-nonzero'); fs.mkdirSync(path.join(nzFake, 'System32'), { recursive: true });
  fs.copyFileSync(WHO, path.join(nzFake, 'System32', 'whoami.exe')); fs.copyFileSync(WHO, path.join(nzFake, 'System32', 'icacls.exe'));
  const nzDir = path.join(fixtureRoot, 'tool-nonzero'); fs.mkdirSync(nzDir); const nzTarget = path.join(nzDir, 'keep-me.json'); fs.writeFileSync(nzTarget, 'old-before-tool-failure\n');
  const nz = spawnSync(process.execPath, [SELF, '--child-nonzero', nzTarget, nzFake], { env: process.env, encoding: 'utf8', timeout: 60000 });
  const nzLine = (nz.stdout || '').split(/\r?\n/).find(s => s.startsWith('ACL13_RESULT '));
  out.checks.toolNonzero = { childExit: nz.status, signal: nz.signal, stderrTail: (nz.stderr || '').slice(-800), result: nzLine ? JSON.parse(nzLine.slice(13)) : null, listingAfter: listing(nzDir), targetContentAfter: fs.readFileSync(nzTarget, 'utf8'), tempResidues: listing(nzDir).filter(n => n.endsWith('.tmp')) };
  // Timing: warm candidate, then N tiny atomic writes vs baseline writeFile(tmp)+rename
  const timingDir = path.join(fixtureRoot, 'timing'); fs.mkdirSync(timingDir);
  const tF = path.join(timingDir, 'candidate.txt'); await ui.atomicWrite(tF, 'warmup');
  const N = 12; const cand = []; const base = [];
  for (let i = 0; i < N; i++) { const f = path.join(timingDir, 'candidate-' + i + '.txt'); const a = performance.now(); await ui.atomicWrite(f, 'x'.repeat(512) + i); cand.push(round(performance.now() - a)); }
  for (let i = 0; i < N; i++) { const f = path.join(timingDir, 'baseline-' + i + '.txt'); const tmp = f + '.tmp'; const a = performance.now(); await fsp.writeFile(tmp, 'x'.repeat(512) + i, { encoding: 'utf8', mode: 0o600 }); await fsp.rename(tmp, f); base.push(round(performance.now() - a)); }
  const stat = (arr) => ({ n: arr.length, meanMs: round(arr.reduce((s,x)=>s+x,0)/arr.length), minMs: Math.min(...arr), maxMs: Math.max(...arr), medianMs: [...arr].sort((a,b)=>a-b)[Math.floor(arr.length/2)] });
  const toolTimes = { whoamiOne: who.ms, icaclsListOne: (await run(IAC, [priv])).ms };
  out.timing = { perWriteMs: cand, baselineMs: base, candidate: stat(cand), baseline: stat(base), firstPrivateCreateMs: ms1, secondPrivateCreateMs: ms2, toolTimes, note: 'Same fixture filesystem; baseline is direct fs.writeFile(tmp)+fs.rename, no DACL work. Candidate module caches SID after first call; each atomicWrite still invokes icacls.exe.' };
  // Actual files emitted by the running candidate host during this slot's real UI/API tests
  const home = path.join(RUN, 'temp', 'home-usage');
  const samples = [
    'dsh-provider-usage/trend/agg/2026-12-17.jsonl',
    'dsh-provider-usage/trend/details/2026-12-17.jsonl',
    'dsh-provider-usage/reports/daily-2026-12-16.html',
    'dsh-provider-usage/reports/daily-2026-12-16.meta.json',
    'dsh-provider-usage/reports/config.json',
    'dsh-provider-usage/user-adapters.json',
    'dsh-provider-usage/adapter-state.json',
    '@wingsky-1/dsh-notifier/config.json',
    '@wingsky-1/dsh-notifier/status.json',
    '@wingsky-1/dsh-notifier/history.jsonl',
    '@wingsky-1/dsh-mcp-manager/mcp.json',
    '@wingsky-1/dsh-mcp-manager/user-state.json'
  ];
  for (const rel of samples) { const abs = path.join(home, rel); if (!fs.existsSync(abs)) { out.hostFiles.push({ rel, exists: false }); continue; } const a = await acl(abs); out.hostFiles.push({ rel, abs, exists: true, bytes: fs.statSync(abs).size, restrictedToCurrentUser: restricted(a.parsed, SID), acl: a }); }
  out.limitations = ['Direct atomicWrite(source import) covers private/loose parents and real child-process tool failures; it is not a full-app UI retest of every write site.', 'Host-file ACL samples are actual files left by this usage host after UI/API activity; MCP/Notifier/Migration paths were not separately exercised under a newly configured permissive parent.', 'The fake failing icacls.exe is a copy of whoami.exe returning nonzero; behavior after a successful-but-wrong icacls result was not tested.', 'Windows extra process latency measured on this host; child-process count inferred from source, not traced with Process Monitor.'];
  out.ok = true;
} catch (e) { out.ok = false; out.error = { message: e.message, stack: e.stack }; }
out.finishedAt = new Date().toISOString();
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ok: out.ok, fixtureRoot: out.fixtureRoot, privateFirst: out.checks.privateFirst?.restricted, privateOverwrite: out.checks.privateOverwrite?.restricted, looseFirst: out.checks.looseFirst?.restricted, looseOverwrite: out.checks.looseOverwrite?.restricted, privateTemp: out.checks.privateFailure?.tempResidues, looseTemp: out.checks.looseFailure?.tempResidues, toolMissing: out.checks.toolMissing?.result, toolNonzero: out.checks.toolNonzero?.result, timing: out.timing && {candidate: out.timing.candidate, baseline: out.timing.baseline}, hostFiles: out.hostFiles.map(f=>({rel:f.rel, exists:f.exists, restricted:f.restrictedToCurrentUser}))}, null, 2));
if (!out.ok) process.exitCode = 1;