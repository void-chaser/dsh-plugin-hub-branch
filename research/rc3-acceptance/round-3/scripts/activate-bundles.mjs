import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { R3, slot } from './env.mjs';
const out = {};
for (const s of ['a','b','c']) {
  const x = slot(s);
  const manifestPath = path.join(x.profileDir, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const deps = Object.keys(manifest.dependencies ?? {});
  const bundles = manifest.dsh?.profile?.bundles ?? [];
  const added = [];
  for (const name of deps) {
    const pj = path.join(x.profileDir, 'node_modules', ...name.split('/'), 'package.json');
    if (!fs.existsSync(pj)) continue;
    const pm = JSON.parse(fs.readFileSync(pj, 'utf8'));
    if (pm.dsh?.bundle?.patch && !bundles.includes(name)) { bundles.push(name); added.push(name); }
  }
  manifest.dsh = { ...(manifest.dsh ?? {}), profile: { ...(manifest.dsh?.profile ?? {}), bundles } };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  // Fingerprint installed lib bytes against the packed tarball.
  const installed = Object.keys(manifest.dependencies ?? {});
  const all = [...installed];
  if (s === 'b') { for (const n of ['@wingsky-1/dsh-notifier','@wingsky-1/dsh-mcp-manager','@wingsky-1/dsh-provider-usage','@wingsky-1/dsh-verify-isolated']) if (!all.includes(n)) all.push(n); }
  const hashes = {};
  for (const name of all) {
    const dir = path.join(x.profileDir, 'node_modules', ...name.split('/'));
    const real = fs.realpathSync(dir);
    const pm = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const idx = path.join(dir, 'lib', 'index.js');
    const sha = fs.existsSync(idx) ? createHash('sha256').update(fs.readFileSync(idx)).digest('hex') : null;
    const tgz = path.join(R3, 'artifacts', name.replace('@','').replace('/','-') + '-' + pm.version + '.tgz');
    let tarSha = null;
    if (fs.existsSync(tgz)) { const t = spawnSync('tar', ['-xOf', tgz, 'package/lib/index.js'], { maxBuffer: 64*1024*1024 }); if (t.status === 0) tarSha = createHash('sha256').update(t.stdout).digest('hex'); }
    hashes[name] = { version: pm.version, realDir: real, hasIndex: !!sha, libIndexSha256: sha, matchesTarballLibIndex: sha === tarSha };
  }
  out[s] = { profileDir: x.profileDir, bundles, added, hashes };
}
fs.writeFileSync(path.join(R3, 'logs', 'installed-packages-fingerprint.json'), JSON.stringify(out, null, 2));
for (const s of ['a','b','c']) console.log(s, JSON.stringify(out[s].bundles), 'added:', out[s].added.join(','), JSON.stringify(Object.fromEntries(Object.entries(out[s].hashes).map(([k,v]) => [k, v.version + ' hashMatch=' + v.matchesTarballLibIndex]))));
