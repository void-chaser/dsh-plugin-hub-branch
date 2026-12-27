const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.DSH_INSTALL_DIR;
const hostVersion = process.env.R8_EXPECTED_HOST_VERSION;
const profile = process.env.R8_PROFILE;
const args = JSON.parse(process.env.R8_PLUGIN_ARGS);
const node = process.env.R8_PACKAGE_NODE;
const pnpm = process.env.R8_PACKAGE_PNPM;
const requireFromDsh = createRequire(installDir + '/package.json');
const entry = requireFromDsh.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const { runCli } = await import(pathToFileURL(entry).href);
  const { version } = await import('node:fs/promises').then(({ readFile }) => readFile(requireFromDsh.resolve('@deepseek-ai/dsh/package.json'), 'utf8')).then(JSON.parse);
  if (version !== hostVersion) throw new Error(`Expected DSH ${hostVersion}; resolved ${version}`);
  process.argv = [node, entry, 'plugin', '--profile', profile, ...args];
  await runCli({
    packageManager: {
      command: node,
      args: [pnpm],
      env: { ...process.env, PATH: process.env.R8_PACKAGE_PATH },
    },
  });
})().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
