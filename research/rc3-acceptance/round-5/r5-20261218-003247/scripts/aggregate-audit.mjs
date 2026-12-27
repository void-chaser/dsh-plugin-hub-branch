import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const RUN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WT = join(RUN, 'temp', 'cand-wt');
const R4 = resolve(RUN, '..', '..', 'round-4', 'r4-20261217-221006');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const names = ['dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage', 'dsh-verify-isolated', 'dsh-plugins-all'];
const sumText = readFileSync(join(R4, 'artifacts', 'SHA256SUMS.txt'), 'utf8');
const sums = new Map(sumText.trim().split(/\r?\n/).map((l) => { const [h, ...n] = l.trim().split(/\s+/); return [n.join(' '), h]; }));
const pack = JSON.parse(readFileSync(join(R4, 'logs', 'pack-local.json'), 'utf8'));
const packByName = new Map(pack.artifacts.map((a) => [a.name, a]));
const out = { generatedAt: new Date().toISOString(), candidateWorktree: WT, historicalArtifacts: join(R4, 'artifacts'), evidenceKind: 'historical tarballs plus current candidate build comparison', packages: {} };
for (const dir of names) {
  const file = `wingsky-1-${dir}-0.2.13.tgz`;
  const tgz = join(R4, 'artifacts', file);
  const buf = readFileSync(tgz);
  const sha = sha256(buf);
  const raw = execFileSync('tar', ['-xOzf', tgz, 'package/package.json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const tm = JSON.parse(raw);
  const sm = JSON.parse(readFileSync(join(WT, 'packages', dir, 'package.json'), 'utf8'));
  const localLib = join(WT, 'packages', dir, 'lib', 'index.js');
  let tarLibSha = null; let localLibSha = null; let libMatches = null;
  try { tarLibSha = sha256(execFileSync('tar', ['-xOzf', tgz, 'package/lib/index.js'], { maxBuffer: 256 * 1024 * 1024 })); } catch { /* tarball may not include this file */ }
  if (existsSync(localLib)) localLibSha = sha256(readFileSync(localLib));
  if (tarLibSha !== null && localLibSha !== null) libMatches = tarLibSha === localLibSha;
  const peer = tm.peerDependencies ?? {};
  const peerVersions = {}; for (const v of Object.values(peer)) peerVersions[v] = (peerVersions[v] ?? 0) + 1;
  out.packages[dir] = {
    tarball: file, bytes: statSync(tgz).size, sha256: sha,
    shaMatchesRound4Sums: sums.get(file) === sha,
    shaMatchesPackLocal: packByName.get(file)?.sha256 === sha && packByName.get(file)?.bytes === statSync(tgz).size,
    tarballName: tm.name, tarballVersion: tm.version, sourceName: sm.name, sourceVersion: sm.version,
    dependencies: tm.dependencies ?? {}, sourceDependencies: sm.dependencies ?? {},
    peerDependencies: peer, peerDependencyRanges: peerVersions,
    peerDependenciesMetaCount: Object.keys(tm.peerDependenciesMeta ?? {}).length,
    manifestNameVersionEqual: tm.name === sm.name && tm.version === sm.version,
    tarballLibIndexSha256: tarLibSha, candidateBuiltLibIndexSha256: localLibSha, libMatchesCurrentCandidateBuild: libMatches,
    dshBundlePatch: tm.dsh?.bundle?.patch ?? null,
    scripts: tm.scripts ?? null,
  };
}
const agg = out.packages['dsh-plugins-all'];
out.transitiveDependencies = Object.entries(agg.dependencies).map(([name, version]) => ({ name, version, versionIsWorkspaceProtocol: String(version).startsWith('workspace:') }));
out.summary = { tarballs: names.length, allHashesMatchRound4: Object.values(out.packages).every((p) => p.shaMatchesRound4Sums && p.shaMatchesPackLocal), allTarballLibsMatchCurrentCandidateBuild: Object.values(out.packages).every((p) => p.libMatchesCurrentCandidateBuild), allNamesVersionsMatchSource: Object.values(out.packages).every((p) => p.manifestNameVersionEqual), aggregateDependencyNames: Object.keys(agg.dependencies) };
mkdirSync(join(RUN, 'artifacts'), { recursive: true });
writeFileSync(join(RUN, 'artifacts', 'aggregate-audit.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out.summary, null, 2));
for (const [dir, p] of Object.entries(out.packages)) console.log(dir, p.sha256, 'deps=' + JSON.stringify(p.dependencies), 'peerVersions=' + JSON.stringify(p.peerDependencyRanges), 'libMatches=' + p.libMatchesCurrentCandidateBuild);
