'use strict';
const crypto = require('node:crypto');
const moduleApi = require('node:module');
const { pathToFileURL } = require('node:url');

const forcedId = process.env.W3B_FORCED_ID || '';
if (forcedId) {
  let used = false;
  const orig = crypto.randomBytes;
  crypto.randomBytes = function randomBytesPatched(size, cb) {
    if (size === 9 && typeof cb !== 'function' && !used) {
      used = true;
      return Buffer.from(forcedId, 'base64url');
    }
    return orig.apply(this, arguments);
  };
  moduleApi.syncBuiltinESMExports();
}

const installDir = process.env.W3B_DSH_INSTALL;
const expected = process.env.W3B_EXPECTED_VERSION;
const hostRequire = moduleApi.createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');

(async () => {
  const manifest = JSON.parse(hostRequire('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (manifest.version !== expected) throw new Error(`Expected ${expected}; got ${manifest.version}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  process.argv = [process.execPath, entry, '--profile', 'compat', ...JSON.parse(process.env.W3B_APP_ARGS || '[]')];
  await runCli();
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
