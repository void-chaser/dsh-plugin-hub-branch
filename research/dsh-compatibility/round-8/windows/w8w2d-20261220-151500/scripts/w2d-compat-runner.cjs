'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const RUN = path.resolve(__dirname, '..');
const node = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe';
const electron = 'D:\\Apps\\Deepseek Harness\\DeepSeek Harness.exe';
const summaries = [];
for (const kind of ['rc3', 'rc4']) {
  const env = { ...process.env, W2D_HOST_KIND: kind };
  if (kind === 'rc4') env.ELECTRON_RUN_AS_NODE = '1';
  else delete env.ELECTRON_RUN_AS_NODE;
  const started = Date.now();
  const result = spawnSync(kind === 'rc3' ? node : electron, [path.join(__dirname, 'w2d-official-compat-audit.cjs')], {
    cwd: RUN, env, encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  fs.writeFileSync(path.join(RUN, 'logs', `d4-compat-${kind}.stdout.log`), stdout);
  fs.writeFileSync(path.join(RUN, 'logs', `d4-compat-${kind}.stderr.log`), stderr);
  const summary = {
    kind, launcher: kind === 'rc3' ? 'node.exe (bundled Node 24)' : 'DeepSeek Harness.exe with ELECTRON_RUN_AS_NODE=1',
    exitCode: result.status, signal: result.signal, error: result.error ? String(result.error) : null,
    elapsedMs: Date.now() - started, stdoutBytes: Buffer.byteLength(stdout), stderrBytes: Buffer.byteLength(stderr),
  };
  summaries.push(summary);
  console.log(JSON.stringify(summary));
  if (result.status !== 0) process.exitCode = 1;
}
fs.writeFileSync(path.join(RUN, 'logs', 'd4-compat-runner.json'), JSON.stringify(summaries, null, 2) + '\n');
