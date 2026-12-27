const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.W2_DSH_INSTALL_DIR || process.env.R8_DSH_INSTALL_DIR || 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh';
const expectedVersion = process.env.W2_HOST_VERSION;
const profile = process.env.W2_PROFILE;
const args = JSON.parse(process.env.W2_PLUGIN_ARGS);
const managerNode = process.env.W2_NODE;
const managerPnpm = process.env.W2_PNPM;
const hostRequire = createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const manifest = JSON.parse(require('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (manifest.version !== expectedVersion) throw new Error(`DSH package ${manifest.version} != ${expectedVersion}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [managerNode, entry, 'plugin', '--profile', profile, ...args];
  await runCli({ packageManager: { command: managerNode, args: [managerPnpm], env: { ...process.env, PATH: process.env.W2_PACKAGE_PATH } } });
})().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
