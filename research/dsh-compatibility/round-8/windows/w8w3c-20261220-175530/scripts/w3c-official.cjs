'use strict';
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.W3C_DSH_INSTALL;
const expected = process.env.W3C_EXPECTED_VERSION;
if (!installDir || !expected) throw new Error('W3C_DSH_INSTALL and W3C_EXPECTED_VERSION required');
const hostRequire = createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');

(async () => {
  const manifest = JSON.parse(hostRequire('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (manifest.version !== expected) throw new Error(`Expected official DSH ${expected}; got ${manifest.version}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  const mode = process.env.W3C_MODE || 'host';
  const node = process.env.W3C_PACKAGE_NODE;
  const pnpm = process.env.W3C_PACKAGE_PNPM;
  const packageManager = node && pnpm ? { command: node, args: [pnpm], env: { ...process.env } } : undefined;
  if (mode === 'init') {
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'config', 'get', 'registry'];
    await runCli({ packageManager });
  } else if (mode === 'install') {
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'add', process.env.W3C_TARGET_TGZ];
    await runCli({ packageManager });
  } else if (mode === 'host') {
    process.argv = [process.execPath, entry, '--profile', 'compat', ...JSON.parse(process.env.W3C_APP_ARGS || '[]')];
    await runCli();
  } else {
    throw new Error(`Unknown W3C_MODE ${mode}`);
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
