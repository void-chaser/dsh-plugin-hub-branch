const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.DSH_INSTALL_DIR;
const profile = process.env.R8_PROFILE;
const hostVersion = process.env.R8_HOST_VERSION || '0.3.0-rc.4';
const slot = process.env.R8_SLOT;
const pluginArgs = JSON.parse(process.env.R8_PLUGIN_ARGS);
const pnpm = process.env.R8_PNPM;
const node = process.env.R8_NODE;
const mode = process.env.R8_MODE || 'single';
const requireFromDsh = createRequire(installDir + '/package.json');
const entry = requireFromDsh.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const { runCli } = await import(pathToFileURL(entry).href);
  const { version } = requireFromDsh('@deepseek-ai/dsh/package.json');
  if (version !== hostVersion) throw new Error(`Host package ${version} does not match expected ${hostVersion}`);
  process.argv = [node, entry, 'plugin', '--profile', profile, ...pluginArgs];
  await runCli({
    packageManager: {
      command: node,
      args: [pnpm],
      env: { ...process.env, PATH: process.env.R8_PATH },
    },
  });
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
