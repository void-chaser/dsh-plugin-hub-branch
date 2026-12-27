const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const installDir = process.env.DSH_INSTALL_DIR;
const profile = process.env.R8_PROFILE;
const appArgs = JSON.parse(process.env.R8_APP_ARGS || '[]');
const node = process.env.R8_NODE;
const pnpm = process.env.R8_PNPM;
const requireFromDsh = createRequire(installDir + '/package.json');
const entry = requireFromDsh.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [node, entry, '--profile', profile, ...appArgs];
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
