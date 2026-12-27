'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const RUN = path.resolve(__dirname, '..');
const OLD = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2d-20261220-151500';
const W2BC = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2bc-20261220-134000';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const assert = (c, m) => { if (!c) throw new Error(`Input verification failed: ${m}`); };
const runGit = (args) => {
  const r = spawnSync('git', args, { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return { exitCode: r.status, stdout: r.stdout.replace(/\r?\n$/, ''), trimmed: r.stdout.trim(), stderr: r.stderr.trim() };
};
const patch = path.join(OLD, 'artifacts', 'patches', 'w2d-aggregate-config-increment.patch');
const patchHash = sha(fs.readFileSync(patch));
const expectedPatch = '8cb6c3460e55894a6aac75d3409f0e4c3cd91a94e35f387a73734488679b3766';
assert(patchHash === expectedPatch, 'W2-D patch SHA-256');
const manifestLines = fs.readFileSync(path.join(OLD, 'artifacts', 'group-B-w2d.sha256.txt'), 'utf8').trim().split(/\r?\n/);
assert(manifestLines.length === 5, 'five manifest entries');
const candidates = fs.readFileSync(path.join(W2BC, 'candidate-list.tsv'), 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
  const [group, artifact, bytes, sha256, role] = line.split('\t');
  return { group, artifact, bytes: Number(bytes), sha256, role };
});
const map = new Map(manifestLines.map((line) => {
  const [artifact, bytes, sha256] = line.split(/\s+/);
  return [artifact, { bytes: Number(bytes), sha256 }];
}));
const packages = [];
for (const [artifact, expected] of map) {
  const file = path.join(OLD, 'artifacts', 'group-B-w2d', artifact);
  const bytes = fs.readFileSync(file);
  const actual = { artifact, path: file, bytes: bytes.length, sha256: sha(bytes) };
  assert(actual.bytes === expected.bytes, `${artifact} manifest byte size`);
  assert(actual.sha256.toUpperCase() === expected.sha256.toUpperCase(), `${artifact} manifest SHA-256`);
  const stem = artifact.replace(/^wingsky-1-/, '').replace(/-0\.2\.13\.tgz$/, '');
  if (stem !== 'dsh-plugins-all') {
    const rows = candidates.filter((c) => c.group === 'B' && c.artifact === artifact);
    assert(rows.length === 1, `${artifact} exactly one W2-B/C B row`);
    assert(rows[0].bytes === actual.bytes && rows[0].sha256 === actual.sha256.toUpperCase(), `${artifact} matches W2-B/C B row`);
    actual.w2bcBRole = rows[0].role;
    actual.w2bcBMatch = true;
  } else {
    assert(actual.bytes === 7007, 'All size is 7007');
    assert(actual.sha256 === 'af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d', 'All fixed candidate SHA-256');
    const oldAll = candidates.find((c) => c.artifact === artifact && c.group === 'B');
    assert(oldAll && oldAll.sha256 !== actual.sha256.toUpperCase(), 'All is not old B aggregate');
    actual.oldAggregateSha256 = oldAll.sha256;
    actual.repackControl = '46aa1908b5093fe96049e6d96483b7692cef69391521ba8e35979ab1ae58df9f';
    assert(actual.sha256 !== actual.repackControl, 'All is not repack control');
  }
  packages.push(actual);
}
const repos = {
  main: { path: 'WORKSPACE/dsh-plugin-hub\\main', status: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\main', 'status', '--porcelain=v1']), head: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\main', 'rev-parse', 'HEAD']), branch: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\main', 'branch', '--show-current']) },
  w2dWorktree: { path: 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w2d-20261220-150951', head: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w2d-20261220-150951', 'rev-parse', 'HEAD']), branch: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w2d-20261220-150951', 'branch', '--show-current']) },
};
const status = runGit(['-C', repos.w2dWorktree.path, 'status', '--porcelain=v1']).stdout.split(/\r?\n/).filter(Boolean);
repos.w2dWorktree.statusEntries = status.length;
repos.w2dWorktree.modifiedEntries = status.filter((x) => x.startsWith(' M')).length;
repos.w2dWorktree.untrackedEntries = status.filter((x) => x.startsWith('??')).length;
assert(repos.main.status.stdout === '', 'main clean');
assert(repos.main.head.stdout === '952447f9eda5ad6f388d12484fc1238dfe413d06', 'main HEAD');
assert(repos.w2dWorktree.head.stdout === repos.main.head.stdout, 'W2-D and main same HEAD');
assert(repos.w2dWorktree.statusEntries === 67 && repos.w2dWorktree.modifiedEntries === 56 && repos.w2dWorktree.untrackedEntries === 11, 'W2-D worktree preserved counts');
const out = { run: path.basename(RUN), generatedAt: new Date().toISOString(), readOnly: true, patch: { path: patch, bytes: fs.statSync(patch).size, sha256: patchHash, expectedSha256: expectedPatch }, packages, repos, repackControlUsed: false, assertions: 'passed' };
fs.writeFileSync(path.join(RUN, 'audit', 'inputs.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ assertions: out.assertions, patch: out.patch, allCandidateUsed: packages.find((p) => p.artifact.includes('plugins-all')).sha256, packages: packages.map((p) => ({ artifact: p.artifact, bytes: p.bytes, sha256: p.sha256, w2bcBMatch: p.w2bcBMatch ?? null })), repo: { mainStatus: 'clean', mainHead: repos.main.head.stdout, w2dHead: repos.w2dWorktree.head.stdout, w2dEntries: repos.w2dWorktree.statusEntries } }, null, 2));
