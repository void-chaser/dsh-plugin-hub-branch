'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const moduleApi = require('node:module');
const { pathToFileURL } = require('node:url');

const forcedId = process.env.W3BFIX_FORCED_ID || '';
const forcedLog = process.env.W3BFIX_FORCED_LOG || '';
if (forcedId) {
  let used = false;
  const orig = crypto.randomBytes;
  crypto.randomBytes = function randomBytesPatched(size, cb) {
    if (size === 9 && typeof cb !== 'function' && !used) {
      used = true;
      const buf = Buffer.from(forcedId, 'base64url');
      const roundTrip = buf.toString('base64url');
      if (forcedLog) {
        fs.appendFileSync(forcedLog, JSON.stringify({ at: new Date().toISOString(), forcedId, roundTrip, matched: roundTrip === forcedId, bytes: buf.length }) + '\n');
      }
      if (roundTrip !== forcedId || buf.length !== 9) {
        throw new Error(`Invalid base64url forced ID: ${forcedId} -> ${roundTrip} (bytes=${buf.length})`);
      }
      return buf;
    }
    return orig.apply(this, arguments);
  };
  moduleApi.syncBuiltinESMExports();
}

const installDir = process.env.W3BFIX_DSH_INSTALL;
const expected = process.env.W3BFIX_EXPECTED_VERSION;
const hostRequire = moduleApi.createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');

(async () => {
  const manifest = JSON.parse(hostRequire('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
  if (manifest.version !== expected) throw new Error(`Expected ${expected}; got ${manifest.version}`);
  const { runCli } = await import(pathToFileURL(entry).href);
  const mode = process.env.W3BFIX_MODE || 'host';
  const node = process.env.W3BFIX_PACKAGE_NODE;
  const pnpm = process.env.W3BFIX_PACKAGE_PNPM;
  const packageManager = node && pnpm ? { command: node, args: [pnpm], env: { ...process.env } } : undefined;
  if (mode === 'init') {
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'config', 'get', 'registry'];
    await runCli({ packageManager });
  } else if (mode === 'install') {
    const tgz = process.env.W3BFIX_TARGET_TGZ;
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'add', tgz];
    await runCli({ packageManager });
  } else if (mode === 'host') {
    process.argv = [process.execPath, entry, '--profile', 'compat', ...JSON.parse(process.env.W3BFIX_APP_ARGS || '[]')];
    await runCli();
  } else {
    throw new Error(`Unknown W3BFIX_MODE ${mode}`);
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
