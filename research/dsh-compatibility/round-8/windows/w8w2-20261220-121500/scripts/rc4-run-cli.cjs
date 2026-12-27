const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.W2_DSH_INSTALL_DIR;
const expectedVersion = process.env.W2_HOST_VERSION;
const profile = process.env.W2_PROFILE;
const args = JSON.parse(process.env.W2_ARGS || '[]');
const node = process.env.W2_PACKAGE_NODE;
const pnpm = process.env.W2_PACKAGE_PNPM;
const requireFromDsh = createRequire(installDir + '/package.json');
const entry = requireFromDsh.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const manifest = JSON.parse(require('node:fs').readFileSync(requireFromDsh.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (manifest.version !== expectedVersion) throw new Error(`Expected DSH ${expectedVersion}; found ${manifest.version}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [node, entry, ...args];
  await runCli({ packageManager: { command: node, args: [pnpm], env: { ...process.env, PATH: process.env.W2_PACKAGE_PATH } } });
})().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
