import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process';
import { HP, NODE, NPM_CLI, DSH_BIN, slot, cleanText } from './env.mjs';
const x = slot('mcp');
const CAND = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-5/r5-20261218-003247/temp/cand-wt';
const PKGS = ['dsh-mcp-manager','dsh-notifier','dsh-provider-usage','dsh-verify-isolated','dsh-plugins-all'];
const logLines = []; const result = { at: new Date().toISOString(), cand: CAND, packages: {}, steps: [] };
for (const d of [x.home, x.agents, x.cwd, x.tmp]) fs.mkdirSync(d, { recursive: true });
fs.mkdirSync(path.join(HP, 'artifacts'), { recursive: true }); fs.mkdirSync(path.join(HP, 'temp', 'pack-staging'), { recursive: true });
function copyTree(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const e of fs.readdirSync(src, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name === 'test' || e.name === 'tsconfig.tsbuildinfo') continue; const s = path.join(src, e.name), d = path.join(dst, e.name); if (e.isDirectory()) copyTree(s, d); else fs.copyFileSync(s, d); } }
const tgzs = [];
for (const p of PKGS) {
  const src = path.join(CAND, 'packages', p); const stage = path.join(HP, 'temp', 'pack-staging', p);
  fs.rmSync(stage, { recursive: true, force: true }); copyTree(src, stage);
  const r = spawnSync(NODE, [NPM_CLI, 'pack', '--pack-destination', path.join(HP, 'artifacts')], { cwd: stage, encoding: 'utf8', timeout: 120000 });
  logLines.push('pack ' + p + ' exit=' + r.status + '\n' + (r.stdout || '') + (r.stderr || ''));
  if (r.status !== 0) throw new Error('pack failed ' + p + ' exit ' + r.status + ' ' + (r.stderr || '').slice(0, 1000));
  const name = fs.readdirSync(path.join(HP, 'artifacts')).filter(f => f.endsWith('.tgz')).sort().pop();
  const file = path.join(HP, 'artifacts', name); const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const sp = path.join(src, 'lib', 'index.js'); const ssha = fs.existsSync(sp) ? crypto.createHash('sha256').update(fs.readFileSync(sp)).digest('hex') : null;
  result.packages[p] = { version: JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version, tgz: file, tgzSha256: sha, candLibIndexSha256: ssha }; tgzs.push(file);
}
fs.writeFileSync(path.join(HP, 'logs', 'pack-local.log'), cleanText(logLines.join('\n')) + '\n');
// init profile from default web profile
if (!fs.existsSync(path.join(x.profileDir, 'package.json'))) {
  const r = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--from-default-profile', 'web', '--dump-config'], { env: { ...process.env, ...x.env }, cwd: x.cwd, encoding: 'utf8', timeout: 180000 });
  fs.writeFileSync(path.join(HP, 'logs', 'init-profile.txt'), cleanText('EXIT ' + r.status + '\n' + (r.stdout || '') + '\n' + (r.stderr || '')) + '\n');
  result.steps.push({ initProfile: r.status });
  if (r.status !== 0) throw new Error('init profile exit ' + r.status + ' ' + (r.stderr || '').slice(0, 1000));
}
const cache = path.join(HP, 'temp', 'npm-cache');
const inst = spawnSync(NODE, [NPM_CLI, 'install', ...tgzs, '--prefix', x.profileDir, '--ignore-scripts', '--no-audit', '--no-fund', '--offline', '--cache', cache], { cwd: x.profileDir, env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 300000 });
fs.writeFileSync(path.join(HP, 'logs', 'install-plugins.log'), cleanText('EXIT ' + inst.status + '\n' + (inst.stdout || '') + '\n' + (inst.stderr || '')) + '\n');
result.steps.push({ install: inst.status });
if (inst.status !== 0) throw new Error('npm install failed ' + inst.status + ' ' + (inst.stderr || '').slice(0, 2000));
const mf = path.join(x.profileDir, 'package.json'); const m = JSON.parse(fs.readFileSync(mf, 'utf8')); const deps = Object.keys(m.dependencies ?? {}); const bundles = [...(m.dsh?.profile?.bundles ?? [])]; const added = [];
for (const n of deps) { const pj = path.join(x.profileDir, 'node_modules', ...n.split('/'), 'package.json'); if (!fs.existsSync(pj)) continue; const pm = JSON.parse(fs.readFileSync(pj, 'utf8')); if (pm.dsh?.bundle?.patch && !bundles.includes(n)) { bundles.push(n); added.push(n); } }
m.dsh = { ...(m.dsh ?? {}), profile: { ...(m.dsh?.profile ?? {}), bundles } }; fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
result.deps = deps; result.addedBundles = added; result.bundles = bundles; result.profileDir = x.profileDir; result.profile = x.profile; result.env = x.env; result.cwd = x.cwd; result.pid = process.pid;
fs.writeFileSync(path.join(HP, 'state', 'init-env.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ packages: Object.fromEntries(Object.entries(result.packages).map(([k, v]) => [k, v.tgzSha256])), added, depCount: deps.length }, null, 2));
