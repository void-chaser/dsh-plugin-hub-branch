#!/usr/bin/env node
'use strict';
// R16 notifier evidence verifier. This entry point never launches a host, browser, network service, or product code.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./lib/constants.cjs');
const M = require('./lib/manifest.cjs');
const O = require('./lib/r16/outcome.cjs');
const { verifyBundle, VERIFIER_VERSION } = require('./lib/r16/verify.cjs');

function parse(argv) {
  if (!argv.length || argv.includes('--help') || argv.includes('-h')) return { mode: 'help' };
  const [mode, ...rest] = argv;
  if (mode === 'run') return { mode, options: { positional: [] } };
  const options = { positional: [] };
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) { options.positional.push(rest[i]); continue; }
    const key = rest[i].slice(2);
    if (!['trust'].includes(key) || i + 1 >= rest.length || Object.hasOwn(options, key)) return { mode: 'invalid' };
    options[key] = rest[++i];
  }
  return { mode, options };
}

function readRegularJson(filePath, maxBytes) {
  const abs = path.resolve(filePath);
  let cur = abs;
  // Refuse symlinks on the path itself and its last existing parent component.
  while (true) {
    try {
      if (fs.lstatSync(cur).isSymbolicLink()) throw new Error('symlink not allowed: ' + cur);
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(cur);
      if (parent === cur) throw error;
      cur = parent;
    }
  }
  const st = fs.lstatSync(abs);
  if (!st.isFile() || st.size > maxBytes) throw new Error('file must be a regular file within size limit');
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

function cmdCheck() {
  const root = __dirname;
  const mf = M.verifyManifest(root, 'MANIFEST.sha256');
  const tgz = path.join(root, C.TGZ_REL_PATH);
  const problems = [];
  if (!mf.ok) problems.push(...mf.issues.slice(0, 20));
  if (!fs.existsSync(tgz) || M.sha256File(tgz) !== C.EXPECTED_TGZ_SHA256 || fs.statSync(tgz).size !== C.EXPECTED_TGZ_BYTES) problems.push('pinned-artifact-digest-or-size-mismatch');
  const verdict = problems.length ? O.blocked('STATIC_CHECK_FAILED', { problems }) : O.pass('STATIC_CHECK_OK', { manifestFiles: mf.okCount, artifactSha256: C.EXPECTED_TGZ_SHA256, actualBusinessExecution: false });
  return { schema: 'r16q1-command-result/v2', command: 'check', verifierVersion: VERIFIER_VERSION, isolation: 'pure-filesystem-read', ...verdict };
}

function cmdVerify(options) {
  if (options.positional.length !== 1 || Object.keys(options).sort().join(',') !== 'positional,trust') return { schema: 'r16q1-command-result/v2', command: 'verify-results', ...O.blocked('USAGE', { usage: 'run-r16.cjs verify-results <evidence-dir> --trust <pinned-public-keys.json>' }) };
  let trust, resolved;
  try {
    resolved = path.resolve(options.trust);
    trust = readRegularJson(resolved, 1024 * 1024);
    if (!trust || trust.schema !== 'r16q1-trust/v2' || Object.keys(trust.trustedKeys || {}).sort().join(',') !== 'isolation,observer') throw new Error('trust root must be r16q1-trust/v2 with observer and isolation pins');
    if (JSON.stringify(trust).includes('PRIVATE KEY')) throw new Error('trust root must not contain private keys');
    const dir = path.resolve(options.positional[0]);
    const verdict = verifyBundle(dir, { trust });
    return { schema: 'r16q1-command-result/v2', command: 'verify-results', verifierVersion: VERIFIER_VERSION, ...verdict, ...O.result(verdict.overall.status, verdict.overall.code, { reason: verdict.overall.reason || null }) };
  } catch (error) {
    return { schema: 'r16q1-command-result/v2', command: 'verify-results', ...O.blocked('BUNDLE_OR_TRUST_UNREADABLE', { reason: error.message }) };
  }
}

function usage() {
  return [
    'run-r16.cjs check',
    'run-r16.cjs verify-results <evidence-dir> --trust <pinned-public-keys.json>',
    'run-r16.cjs run ...    (always refuses: no pinned execution broker is installed in this revision)',
    '',
    'Exit: PASS=0; product assertion FAIL=1; BLOCKED=2; isolation not admitted=3; usage=4.',
    'verify-results is offline, read-only, and never treats its own success as product acceptance.',
  ].join('\n');
}

function main(argv) {
  const parsed = parse(argv);
  if (parsed.mode === 'help') return { code: O.EXIT.PASS, body: usage() };
  if (parsed.mode === 'invalid') return { code: O.EXIT.USAGE, body: JSON.stringify({ schema: 'r16q1-command-result/v2', command: 'invalid', ...O.blocked('USAGE', { usage: usage() }) }, null, 2) };
  if (parsed.mode === 'check') {
    if (parsed.options.positional.length || Object.keys(parsed.options).length !== 1) return { code: O.EXIT.USAGE, body: JSON.stringify(O.blocked('USAGE', { detail: 'check takes no options' }), null, 2) };
    const r = cmdCheck();
    return { code: O.exitFor(r), body: JSON.stringify(r, null, 2) };
  }
  if (parsed.mode === 'verify-results') {
    const r = cmdVerify(parsed.options);
    return { code: O.exitFor(r), body: JSON.stringify({ ...r, exitCode: O.exitFor(r) }, null, 2) };
  }
  if (parsed.mode === 'run') {
    const r = { schema: 'r16q1-command-result/v2', command: 'run', verifierVersion: VERIFIER_VERSION, ...O.blocked('ISOLATION_NOT_ADMITTED', { reason: 'No independently pinned isolation attestor, observer signer, or one-time action-grant broker is installed. The v1 live orchestrator is quarantined. No process, file under config, network operation, or product entry was invoked.' }) };
    return { code: O.exitFor(r), body: JSON.stringify({ ...r, exitCode: O.exitFor(r) }, null, 2) };
  }
  return { code: O.EXIT.USAGE, body: JSON.stringify({ schema: 'r16q1-command-result/v2', command: parsed.mode, ...O.blocked('USAGE', { usage: usage() }) }, null, 2) };
}

if (require.main === module) {
  try {
    const out = main(process.argv.slice(2));
    process.stdout.write(out.body + '\n');
    process.exitCode = out.code;
  } catch (error) {
    // A tool failure must never masquerade as a product assertion failure.
    process.stdout.write(JSON.stringify({ schema: 'r16q1-command-result/v2', ...O.blocked('INTERNAL_TOOL_ERROR', { reason: error.message }) }, null, 2) + '\n');
    process.exitCode = O.EXIT.BLOCKED;
  }
}

module.exports = { parse, cmdCheck, cmdVerify, main, usage };
