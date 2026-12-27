const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.W2_DSH_INSTALL_DIR;
const expectedVersion = process.env.W2_HOST_VERSION;
const profile = process.env.W2_PROFILE || 'compat';
const args = JSON.parse(process.env.W2_APP_ARGS || '[]');
const node = process.env.W2_PACKAGE_NODE;
const pnpm = process.env.W2_PACKAGE_PNPM;
const dshRequire = createRequire(installDir + '/package.json');
const entry = dshRequire.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const pkg = JSON.parse(require('node:fs').readFileSync(dshRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (pkg.version !== expectedVersion) throw new Error(`Expected ${expectedVersion}, resolved ${pkg.version}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [node, entry, '--profile', profile, ...args];
  await runCli({ packageManager: { command: node, args: [pnpm], env: { ...process.env, PATH: process.env.W2_PACKAGE_PATH } } });
})().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
