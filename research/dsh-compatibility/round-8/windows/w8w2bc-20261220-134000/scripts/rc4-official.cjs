const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.W2A_DSH_INSTALL;
const expected = process.env.W2A_EXPECTED_VERSION || '0.3.0-rc.4';
const hostRequire = createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const manifest = JSON.parse(hostRequire('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (manifest.version !== expected) throw new Error(`Expected official DSH ${expected}; resolved ${manifest.version}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  const mode = process.env.W2A_MODE;
  if (mode === 'install') {
    const node = process.env.W2A_PACKAGE_NODE;
    const pnpm = process.env.W2A_PACKAGE_PNPM;
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'add', process.env.W2A_TARGET_TGZ];
    await runCli({ packageManager: { command: node, args: [pnpm], env: { ...process.env } } });
  } else if (mode === 'dump') {
    process.argv = [process.execPath, entry, '--profile', 'compat', '--dump-config'];
    await runCli();
  } else if (mode === 'host') {
    process.argv = [process.execPath, entry, '--profile', 'compat', ...JSON.parse(process.env.W2A_APP_ARGS || '[]')];
    await runCli();
  } else if (mode === 'plugin') {
    process.argv = [process.execPath, entry, 'plugin', ...JSON.parse(process.env.W2A_PLUGIN_ARGS || '[]')];
    await runCli();
  } else {
    throw new Error(`Unknown W2A_MODE ${mode}`);
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
