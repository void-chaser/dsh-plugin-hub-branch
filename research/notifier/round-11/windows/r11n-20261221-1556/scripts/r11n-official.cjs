'use strict';
// Official DSH CLI launcher for Round 11 Windows Notifier Business Acceptance.
// Does NOT modify DSH host code or Notifier package code.
const moduleApi = require('node:module');
const { pathToFileURL } = require('node:url');

const installDir = process.env.R11N_DSH_INSTALL;
const expected = process.env.R11N_EXPECTED_VERSION;
if (!installDir || !expected) {
  throw new Error('R11N_DSH_INSTALL and R11N_EXPECTED_VERSION required');
}
const hostRequire = moduleApi.createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');

(async () => {
  const manifest = JSON.parse(
    hostRequire('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'),
  );
  if (manifest.version !== expected) {
    throw new Error(`Expected official DSH ${expected}; got ${manifest.version}`);
  }
  const { runCli } = await import(pathToFileURL(entry).href);
  const mode = process.env.R11N_MODE || 'host';
  const node = process.env.R11N_PACKAGE_NODE;
  const pnpm = process.env.R11N_PACKAGE_PNPM;
  const packageManager =
    node && pnpm ? { command: node, args: [pnpm], env: { ...process.env } } : undefined;
  if (mode === 'init') {
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'config', 'get', 'registry'];
    await runCli({ packageManager });
  } else if (mode === 'install') {
    const tgz = process.env.R11N_TARGET_TGZ;
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'add', tgz];
    await runCli({ packageManager });
  } else if (mode === 'host') {
    process.argv = [
      process.execPath,
      entry,
      '--profile',
      'compat',
      ...JSON.parse(process.env.R11N_APP_ARGS || '[]'),
    ];
    await runCli();
  } else {
    throw new Error(`Unknown R11N_MODE ${mode}`);
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
