'use strict';
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const req = createRequire("WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh/package.json");
const entry = req.resolve('@deepseek-ai/dsh/lib/bin.js');
(async () => {
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [process.execPath, entry, ...process.argv.slice(2)];
  await runCli();
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
