'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const RUN = path.resolve(__dirname, '..');
const W2D = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2d-20261220-151500';
const W2BC = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2bc-20261220-134000';
const W3A = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w3a-20261220-154949';
const R4 = 'WORKSPACE/dsh-plugin-hub\\research\\rc3-acceptance\\round-4\\r4-20261217-221006';
const R5 = 'WORKSPACE/dsh-plugin-hub\\research\\rc3-acceptance\\round-5\\r5-20261218-003247';

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const assert = (c, m) => { if (!c) throw new Error(`Input verification failed: ${m}`); };
const runGit = (args) => {
  const r = spawnSync('git', args, { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return { exitCode: r.status, stdout: r.stdout.replace(/\r?\n$/, ''), trimmed: r.stdout.trim(), stderr: r.stderr.trim() };
};

const manifestLines = fs.readFileSync(path.join(W2D, 'artifacts', 'group-B-w2d.sha256.txt'), 'utf8').trim().split(/\r?\n/);
assert(manifestLines.length === 5, 'five manifest entries');
const candidates = fs.readFileSync(path.join(W2BC, 'candidate-list.tsv'), 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
  const [group, artifact, bytes, sha, role] = line.split('\t');
  return { group, artifact, bytes: Number(bytes), sha256: sha, role };
});

const packages = [];
for (const line of manifestLines) {
  const [artifact, bytesStr, expectedSha] = line.split(/\s+/);
  const expectedBytes = Number(bytesStr);
  const file = path.join(W2D, 'artifacts', 'group-B-w2d', artifact);
  assert(fs.existsSync(file), `missing ${artifact}`);
  const bytes = fs.readFileSync(file);
  const actualSha = sha256(bytes);
  assert(bytes.length === expectedBytes, `${artifact} byte size`);
  assert(actualSha.toUpperCase() === expectedSha.toUpperCase(), `${artifact} SHA-256`);
  const stem = artifact.replace(/^wingsky-1-/, '').replace(/-0\.2\.13\.tgz$/, '');
  if (stem !== 'dsh-plugins-all') {
    const row = candidates.find((c) => c.group === 'B' && c.artifact === artifact);
    assert(row && row.bytes === bytes.length && row.sha256 === actualSha.toUpperCase(), `${artifact} matches W2-B/C B row`);
  } else {
    assert(bytes.length === 7007 && actualSha === 'af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d', 'All SHA-256');
  }
  packages.push({ stem, artifact, path: file, bytes: bytes.length, sha256: actualSha });
}

const repos = {
  main: {
    path: 'WORKSPACE/dsh-plugin-hub\\main',
    status: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\main', 'status', '--porcelain=v1']),
    head: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\main', 'rev-parse', 'HEAD']),
    branch: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\main', 'branch', '--show-current']),
  },
  w2dWorktree: {
    path: 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w2d-20261220-150951',
    head: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w2d-20261220-150951', 'rev-parse', 'HEAD']),
    status: runGit(['-C', 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w2d-20261220-150951', 'status', '--porcelain=v1']),
  },
};
const w2dStatusLines = repos.w2dWorktree.status.stdout.split(/\r?\n/).filter(Boolean);
repos.w2dWorktree.statusEntries = w2dStatusLines.length;
assert(repos.main.status.stdout === '', 'main clean');
assert(repos.main.head.stdout === '952447f9eda5ad6f388d12484fc1238dfe413d06', 'main HEAD');
assert(repos.w2dWorktree.head.stdout === repos.main.head.stdout, 'W2-D HEAD');
assert(repos.w2dWorktree.statusEntries === 67, 'W2-D worktree preserved 67 entries');

const hosts = {
  rc3: {
    installDir: 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh',
    pkgPath: 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh\\package.json',
    node: 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe',
    pnpm: 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\pnpm\\bin\\pnpm.mjs',
  },
  rc4: {
    installDir: 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh',
    pkgPath: 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh\\package.json',
    electron: 'D:\\Apps\\Deepseek Harness\\DeepSeek Harness.exe',
    node: 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe',
    pnpm: 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\pnpm\\bin\\pnpm.mjs',
  },
};
hosts.rc3.version = JSON.parse(fs.readFileSync(hosts.rc3.pkgPath, 'utf8')).version;
const rc4Probe = spawnSync(hosts.rc4.electron, ['-e', "const fs=require('node:fs'); console.log(JSON.parse(fs.readFileSync('D:/Apps/Deepseek Harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/package.json','utf8')).version);"], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  encoding: 'utf8',
  windowsHide: true,
});
assert(rc4Probe.status === 0, `rc4 version probe failed: ${rc4Probe.stderr}`);
hosts.rc4.version = rc4Probe.stdout.trim();
assert(hosts.rc3.version === '0.3.0-rc.3', 'rc3 version');
assert(hosts.rc4.version === '0.3.0-rc.4', 'rc4 version');

assert(fs.existsSync(path.join(R4, 'logs', 'subagents', 'mcp', 's10-mock-requests.json')), 'R4 s10');
assert(fs.existsSync(path.join(R5, 'decisions.md')), 'R5 decisions');
assert(fs.existsSync(path.join(W3A, 'README.md')), 'W3-A README');

const out = {
  run: path.basename(RUN),
  generatedAt: new Date().toISOString(),
  readOnlySources: { W2D, W2BC, W3A, R4, R5 },
  packages,
  repos: {
    mainHead: repos.main.head.stdout,
    mainClean: true,
    w2dHead: repos.w2dWorktree.head.stdout,
    w2dStatusEntries: repos.w2dWorktree.statusEntries,
  },
  hosts,
  assertions: 'passed',
};
fs.writeFileSync(path.join(RUN, 'audit', 'inputs.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
