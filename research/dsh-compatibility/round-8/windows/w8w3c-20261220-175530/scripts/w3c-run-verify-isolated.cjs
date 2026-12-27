'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const RUN = path.resolve(__dirname, '..');
const outDir = path.join(RUN, 'verify');
fs.mkdirSync(outDir, { recursive: true });

const node = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe';
const electron = 'D:\\Apps\\Deepseek Harness\\DeepSeek Harness.exe';
const verifyScript = path.join(RUN, 'hosts', 'rc3-all-w3c-02', 'home', 'dsh', 'profiles', 'compat', 'node_modules', '@wingsky-1', 'dsh-verify-isolated', 'skills', 'dsh-verify-isolated', 'scripts', 'verify-isolated.mjs');
const installedUsagePkg = path.join(RUN, 'hosts', 'rc3-all-w3c-02', 'home', 'dsh', 'profiles', 'compat', 'node_modules', '@wingsky-1', 'dsh-provider-usage');

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// Outside sentinel file (must remain 100% untouched across all verify-isolated runs).
const sentinelPath = path.join(outDir, 'sentinel-outside.txt');
const sentinelContent = 'W3C_VERIFY_OUTSIDE_SENTINEL_DO_NOT_TOUCH\n';
fs.writeFileSync(sentinelPath, sentinelContent);
const sentinelShaBefore = sha(sentinelPath);

// Build two isolated temp PATH shim directories (never touching system PATH).
function makeShimDir(name, launcher, installDir, expectedVer) {
  const dir = path.join(outDir, `shim-${name}`);
  fs.mkdirSync(dir, { recursive: true });
  const jsShim = path.join(dir, 'dsh-entry.cjs');
  fs.writeFileSync(jsShim, `'use strict';
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const req = createRequire(${JSON.stringify(installDir + '/package.json')});
const entry = req.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [process.execPath, entry, ...process.argv.slice(2)];
  await runCli();
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
`);
  const cmdShim = path.join(dir, 'dsh.cmd');
  fs.writeFileSync(cmdShim, `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${launcher}" "${jsShim}" %*\r\n`);
  const pnpmMjs = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\pnpm\\bin\\pnpm.mjs';
  fs.writeFileSync(path.join(dir, 'pnpm.cmd'), `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${node}" "${pnpmMjs}" %*\r\n`);
  return dir;
}

const shimRc3 = makeShimDir('rc3', node, 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh', '0.3.0-rc.3');
const shimRc4 = makeShimDir('rc4', electron, 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh', '0.3.0-rc.4');

function runCase(label, args, shimDir, tempRoot) {
  fs.mkdirSync(tempRoot, { recursive: true });
  const beforeEntries = fs.readdirSync(tempRoot).sort();
  const env = { ...process.env };
  env.PATH = `${shimDir};${env.PATH || env.Path || ''}`;
  env.Path = env.PATH;
  env.TEMP = tempRoot;
  env.TMP = tempRoot;
  env.TMPDIR = tempRoot;
  env.DSH_TELEMETRY_DISABLED = '1';
  delete env.DSH_HOME;
  delete env.DSH_PROFILE_DIR;

  const t0 = Date.now();
  const r = spawnSync(node, [verifyScript, ...args], {
    cwd: outDir, env, encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024,
  });
  const afterEntries = fs.readdirSync(tempRoot).sort();
  const leftovers = afterEntries.filter((x) => !beforeEntries.includes(x));
  const stdoutSan = String(r.stdout || '').replace(/token=([A-Za-z0-9_~.-]{8,})/g, 'token=[REDACTED]');
  const stderrSan = String(r.stderr || '').replace(/token=([A-Za-z0-9_~.-]{8,})/g, 'token=[REDACTED]');
  fs.writeFileSync(path.join(outDir, `${label}.stdout.log`), stdoutSan);
  fs.writeFileSync(path.join(outDir, `${label}.stderr.log`), stderrSan);
  fs.writeFileSync(path.join(outDir, `${label}.exit`), String(r.status ?? 1));
  return {
    label,
    exitCode: r.status,
    elapsedMs: Date.now() - t0,
    leftoverTempEntries: leftovers,
    stdoutTail: stdoutSan.slice(-600),
    stderrTail: stderrSan.slice(-600),
  };
}

const results = [];
// 1. --help (contract check)
results.push(runCase('01-help', ['--help'], shimRc3, path.join(outDir, 'tmp-01')));

// 2. rc.3 real isolated execution + probe-provider-usage (no credentials -> redacted skip, exit 0, auto cleanup)
results.push(runCase('02-rc3-probe-clean', ['--port', '0', '--no-build', '--probe-provider-usage', installedUsagePkg], shimRc3, path.join(outDir, 'tmp-02')));

// 3. rc.3 controlled failure (nonexistent plugin path -> non-zero exit, cleanup)
results.push(runCase('03-rc3-controlled-fail', ['--port', '0', '--no-build', path.join(outDir, 'does-not-exist-plugin')], shimRc3, path.join(outDir, 'tmp-03')));

// 4. rc.4 version gate check (hardcoded TARGET_DSH_VERSION = 0.3.0-rc.3 -> honest non-zero refusal + zero leftovers)
results.push(runCase('04-rc4-version-check', ['--port', '0', '--no-build', '--probe-provider-usage', installedUsagePkg], shimRc4, path.join(outDir, 'tmp-04')));

const sentinelShaAfter = sha(sentinelPath);
const summary = {
  verifyScriptExists: fs.existsSync(verifyScript),
  verifyScriptSha256: fs.existsSync(verifyScript) ? sha(verifyScript) : null,
  sentinelUnchanged: sentinelShaBefore === sentinelShaAfter,
  sentinelShaBefore,
  sentinelShaAfter,
  results,
};
fs.writeFileSync(path.join(outDir, 'verify-exec-summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
