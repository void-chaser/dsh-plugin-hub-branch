'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const RUN = path.resolve(__dirname, '..');
const node = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe';
const electron = 'D:\\Apps\\Deepseek Harness\\DeepSeek Harness.exe';
const installDir = {
  rc3: 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh',
  rc4: 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh',
};
const summaries = [];
for (const kind of ['rc3', 'rc4']) {
  const slot = `${kind}-B-w2d-all`;
  const s = path.join(RUN, 'hosts', slot);
  const env = {
    ...process.env, ELECTRON_RUN_AS_NODE: '1',
    W2A_DSH_INSTALL: installDir[kind],
    W2A_EXPECTED_VERSION: kind === 'rc3' ? '0.3.0-rc.3' : '0.3.0-rc.4',
    W2A_MODE: 'dump',
    DSH_HOME: path.join(s, 'home'), DSH_AGENTS_HOME: path.join(s, 'agents'), DSH_PROFILE_DIR: path.join(s, 'profile'),
    DSH_TELEMETRY_DISABLED: '1', TEMP: path.join(s, 'temp'), TMP: path.join(s, 'temp'), TMPDIR: path.join(s, 'temp'),
  };
  const started = Date.now();
  const result = spawnSync(kind === 'rc3' ? node : electron, [path.join(__dirname, 'rc4-official.cjs')], {
    cwd: RUN, env, encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  fs.writeFileSync(path.join(RUN, 'logs', `d3-${kind}-dump-config.stdout.log`), stdout);
  fs.writeFileSync(path.join(RUN, 'logs', `d3-${kind}-dump-config.stderr.log`), stderr);
  const summary = { kind, slot, exitCode: result.status, signal: result.signal, error: result.error ? String(result.error) : null, elapsedMs: Date.now() - started, stdoutBytes: Buffer.byteLength(stdout), stderrBytes: Buffer.byteLength(stderr) };
  summaries.push(summary);
  console.log(JSON.stringify(summary));
  if (result.status !== 0) process.exitCode = 1;
}
fs.writeFileSync(path.join(RUN, 'logs', 'd3-dump-runner.json'), JSON.stringify(summaries, null, 2) + '\n');
