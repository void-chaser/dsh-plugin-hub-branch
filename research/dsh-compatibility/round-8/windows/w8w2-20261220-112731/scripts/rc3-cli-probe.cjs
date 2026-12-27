const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.DSH_INSTALL_DIR;
const profile = process.env.R8_PROFILE;
const version = process.env.R8_HOST_VERSION || '0.3.0-rc.3';
const slot = process.env.R8_SLOT;
const args = JSON.parse(process.env.R8_PLUGIN_ARGS);
const node = process.env.R8_NODE || process.execPath;
const pnpm = process.env.R8_PNPM;
const requireFromDsh = createRequire(installDir + '/package.json');
const entry = requireFromDsh.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const { runCli } = await import(pathToFileURL(entry).href);
  const hostVersion = JSON.parse(requireFromDsh('fs').readFileSync(installDir + '/package.json', 'utf8')).version;
  if (hostVersion !== version) throw new Error(`DSH package ${hostVersion} != ${version}`);
  process.argv = [node, entry, 'plugin', '--profile', profile, ...args];
  await runCli({ packageManager: { command: node, args: [pnpm], env: { ...process.env, PATH: process.env.R8_PATH } } });
})().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
