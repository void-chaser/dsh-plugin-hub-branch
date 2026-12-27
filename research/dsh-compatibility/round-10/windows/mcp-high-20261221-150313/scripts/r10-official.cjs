'use strict';
// Official DSH CLI launcher for Round 10 MCP HIGH verification.
// Logs every server-id allocation from defaultServerIdFactory without modifying product or installed code.
const crypto = require('node:crypto');
const fs = require('node:fs');
const moduleApi = require('node:module');
const { pathToFileURL } = require('node:url');

const forcedId = process.env.R10_FORCED_ID || '';
const forcedIndexRaw = process.env.R10_FORCED_INDEX;
const forcedIndex = forcedIndexRaw !== undefined && forcedIndexRaw !== '' ? Number(forcedIndexRaw) : -1;
const forcedLog = process.env.R10_FORCED_LOG || '';
const hostTag = process.env.R10_HOST_TAG || '';

if (forcedLog) {
  let allocIndex = 0;
  const orig = crypto.randomBytes;
  crypto.randomBytes = function randomBytesObserved(size, cb) {
    if (size === 9 && typeof cb !== 'function') {
      const stack = new Error().stack || '';
      const fromServerId = stack.includes('defaultServerIdFactory');
      if (fromServerId) {
        const idx = allocIndex++;
        let buf;
        let forced = false;
        let matched = null;
        if (forcedId && idx === forcedIndex) {
          buf = Buffer.from(forcedId, 'base64url');
          const roundTrip = buf.toString('base64url');
          matched = roundTrip === forcedId && buf.length === 9;
          if (!matched) {
            throw new Error(`Invalid base64url forced ID: ${forcedId} -> ${roundTrip} (bytes=${buf.length})`);
          }
          forced = true;
        } else {
          buf = orig.apply(this, arguments);
        }
        const generatedId = buf.toString('base64url');
        fs.appendFileSync(
          forcedLog,
          JSON.stringify({
            at: new Date().toISOString(),
            hostTag,
            allocIndex: idx,
            fromServerId: true,
            forced,
            generatedId,
            forcedId: forced ? forcedId : null,
            matched,
            bytes: buf.length,
          }) + '\n',
        );
        return buf;
      }
    }
    return orig.apply(this, arguments);
  };
  moduleApi.syncBuiltinESMExports();
}

const installDir = process.env.R10_DSH_INSTALL;
const expected = process.env.R10_EXPECTED_VERSION;
if (!installDir || !expected) {
  throw new Error('R10_DSH_INSTALL and R10_EXPECTED_VERSION required');
}
const hostRequire = moduleApi.createRequire(installDir + '/package.json');
const entry = hostRequire.resolve('@deepseek-ai/dsh/lib/bin.js');

(async () => {
  const manifest = JSON.parse(
    hostRequire('node:fs').readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'),
  );
  if (manifest.version !== expected) {
    throw new Error(`Expected official DSH ${expected}; got ${manifest.version}`);
  }
  const { runCli } = await import(pathToFileURL(entry).href);
  const mode = process.env.R10_MODE || 'host';
  const node = process.env.R10_PACKAGE_NODE;
  const pnpm = process.env.R10_PACKAGE_PNPM;
  const packageManager =
    node && pnpm ? { command: node, args: [pnpm], env: { ...process.env } } : undefined;
  if (mode === 'init') {
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'config', 'get', 'registry'];
    await runCli({ packageManager });
  } else if (mode === 'install') {
    const tgz = process.env.R10_TARGET_TGZ;
    process.argv = [node, entry, 'plugin', '--profile', 'compat', 'add', tgz];
    await runCli({ packageManager });
  } else if (mode === 'host') {
    process.argv = [
      process.execPath,
      entry,
      '--profile',
      'compat',
      ...JSON.parse(process.env.R10_APP_ARGS || '[]'),
    ];
    await runCli();
  } else {
    throw new Error(`Unknown R10_MODE ${mode}`);
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
