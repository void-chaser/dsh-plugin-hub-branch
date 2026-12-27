// Round-4 Verify Isolated preflight: artifact/installed hashes + environment baseline.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { R4, WT, NODE, DSH_BIN, PNPM_MJS } from '../../../scripts/env.mjs';

const outDir = path.join(R4, 'logs', 'subagents', 'verify');
fs.mkdirSync(outDir, { recursive: true });
const sortKeys = (o) => (Array.isArray(o) ? o.map(sortKeys) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])) : o);
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const canonTree = (dir) => {
  if (!fs.existsSync(dir)) return { count: 0, digest: null };
  const entries = fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile());
  const rows = entries.map((e) => {
    const p = path.join(e.parentPath || e.path, e.name);
    const rel = path.relative(dir, p).replace(/\\/g, '/');
    const st = fs.statSync(p);
    return rel + '|' + st.size + '|' + Math.round(st.mtimeMs);
  }).sort();
  return { count: rows.length, digest: crypto.createHash('sha256').update(rows.join('\n')).digest('hex'), rows };
};
const artifacts = fs.readdirSync(path.join(R4, 'artifacts')).filter((n) => n.endsWith('.tgz')).map((n) => {
  const p = path.join(R4, 'artifacts', n);
  return { name: n, bytes: fs.statSync(p).size, sha256: sha256(p) };
});
const sums = fs.readFileSync(path.join(R4, 'artifacts', 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/).map((l) => { const m = l.match(/^([0-9a-f]{64})\s+\*?(.+)$/); return m ? { hash: m[1], file: m[2] } : { raw: l }; });
const art = path.join(R4, 'artifacts', 'wingsky-1-dsh-verify-isolated-0.2.13.tgz');
const extracted = path.join(R4, 'temp', 'verify-install-fixtures');
if (!fs.existsSync(extracted)) fs.mkdirSync(extracted, { recursive: true });
const exDir = path.join(extracted, 'dsh-verify-isolated');
if (!fs.existsSync(exDir)) {
  const r = spawnSync('tar', ['-xzf', art, '-C', extracted], { encoding: 'utf8' });
  if (r.status !== 0) console.error('tar extract failed', r.stderr);
}
// tar extracts package/ by default -> rename to dsh-verify-isolated if package dir created
const exPkg = path.join(extracted, 'package');
if (fs.existsSync(exPkg) && !fs.existsSync(exDir)) fs.renameSync(exPkg, exDir);

const installed = path.join(R4, 'temp', 'home-verify', 'profiles', 'verify_rc4_verify', 'node_modules', '@wingsky-1', 'dsh-verify-isolated');
const wtPkg = path.join(WT, 'packages', 'dsh-verify-isolated');
const compare = [
  ['lib/index.js', 'lib/index.js'],
  ['skills/dsh-verify-isolated/scripts/verify-isolated.mjs', 'skills/dsh-verify-isolated/scripts/verify-isolated.mjs'],
  ['skills/dsh-verify-isolated/scripts/lib/audit.mjs', 'skills/dsh-verify-isolated/scripts/lib/audit.mjs'],
  ['skills/dsh-verify-isolated/scripts/browser-driver.mjs', 'skills/dsh-verify-isolated/scripts/browser-driver.mjs'],
  ['package.json', 'package.json'],
].map(([relI, relW]) => ({
  rel: relI,
  installedSha: fs.existsSync(path.join(installed, relI)) ? sha256(path.join(installed, relI)) : null,
  wtSha: fs.existsSync(path.join(wtPkg, relW)) ? sha256(path.join(wtPkg, relW)) : null,
  extractedSha: fs.existsSync(path.join(exDir, relI)) ? sha256(path.join(exDir, relI)) : null,
}));
const exFiles = fs.existsSync(exDir) ? fs.readdirSync(exDir) : [];
const ver = spawnSync(NODE, [DSH_BIN, '--version'], { encoding: 'utf8' });
const pn = spawnSync(NODE, [PNPM_MJS, '--version'], { encoding: 'utf8' });
const ps = spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-Process node,msedge -ErrorAction SilentlyContinue | Select-Object Id,ProcessName | ConvertTo-Json -Compress"], { encoding: 'utf8' });
let procs = []; try { procs = ps.stdout ? JSON.parse(ps.stdout) : []; } catch {}
if (!Array.isArray(procs)) procs = procs ? [procs] : [];
const ns = spawnSync('netstat.exe', ['-ano'], { encoding: 'utf8' });
const listeners = ns.stdout.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((c) => /^TCP/.test(c[0] || '') && /LISTENING/i.test(c[3] || '')).map((c) => ({ local: c[1], pid: c[4] })).filter((x) => { const p = Number(String(x.local).split(':').pop()); return p >= 9290 && p <= 9330; });

const tmpDir = path.join(R4, 'temp', 'verify-tmp');
const tree = canonTree(tmpDir);
fs.writeFileSync(path.join(outDir, 'baseline-verify-tmp.txt'), (tree.rows || []).join('\n'));
const report = {
  when: new Date().toISOString(),
  cwd: process.cwd(),
  node: process.version,
  platform: process.platform,
  dshVersionOut: (ver.stdout || '').trim(), dshVersionExit: ver.status,
  pnpmVersion: (pn.stdout || '').trim(), pnpmExit: pn.status,
  artifacts, sums,
  artifactHashesMatch: artifacts.every((a) => sums.some((s) => s.file === a.name && s.hash === a.sha256)),
  verifyIsolatedExtractedDir: exDir, extractedTop: exFiles,
  compare,
  compareAllEqual: compare.every((c) => c.installedSha && c.installedSha === c.wtSha && c.installedSha === c.extractedSha),
  packageJsonSemanticallyEqual: JSON.stringify(sortKeys(JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8')))) === JSON.stringify(sortKeys(JSON.parse(fs.readFileSync(path.join(wtPkg, 'package.json'), 'utf8')))),
  scriptsTreeCompare: (() => {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath || e.path, e.name)).replace(/\\/g, '/')).sort();
    const rels = walk(path.join(exDir, 'skills', 'dsh-verify-isolated', 'scripts'));
    const mism = rels.filter((r) => [installed, wtPkg].some((root) => sha256(path.join(root, 'skills', 'dsh-verify-isolated', 'scripts', r)) !== sha256(path.join(exDir, 'skills', 'dsh-verify-isolated', 'scripts', r))));
    return { count: rels.length, mismatch: mism };
  })(),
  baselineVerifyTmp: { count: tree.count, digest: tree.digest, top: fs.existsSync(tmpDir) ? fs.readdirSync(tmpDir) : [] },
  baselineProcsNodeEdge: procs.map((p) => ({ id: p.Id, n: p.ProcessName })),
  baselineListeners9290_9330: listeners,
};
fs.writeFileSync(path.join(outDir, 'preflight.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, baselineProcsNodeEdge: report.baselineProcsNodeEdge.length + ' entries', artifacts, compare }, null, 2));
