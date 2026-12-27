// Synthetic fixture for the observer's own protocol. It runs the generated helper against
// fake official packages; passing here does not prove a real DSH release.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeStopReceipt, inspectNormalRelease, validateRunprofileCompletionReceipt } from '../guest/runtime-safety.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const driverText = fs.readFileSync(path.join(here, '..', 'guest', 'runtime-driver.mjs'), 'utf8');
const match = driverText.match(/const OFFICIAL_OBSERVER_SOURCE = (`[\s\S]*?`);\r?\n\r?\nasync function stopWithOfficialObserver/);
if (!match) throw new Error('generated observer source not found');
const observerSource = Function('return ' + match[1])();
const scratch = fs.mkdtempSync(path.join(process.argv[2] ? path.resolve(process.argv[2]) : os.tmpdir(), 'r15-observer-fixture-'));
const results = [];
const check = (name, pass, detail = null) => results.push({ name, pass: Boolean(pass), detail });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

function makeFakeDesktop(root) {
  const modules = path.join(root, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai');
  write(path.join(modules, 'dsh', 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.3.0-rc.5', type: 'module', exports: { './profile-boot': { default: './lib/profile-boot.js' } } }));
  write(path.join(modules, 'dsh', 'lib', 'profile-boot.js'), [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    'export async function runProfile(options) {',
    "  fs.writeFileSync(path.join(process.env.R15_OBSERVER_CONTROL_DIR, 'ready.json'), JSON.stringify({ pid: process.pid, options }));",
    '  return { ctx: {}, shutdown: { shutdown(code) {',
    '    return new Promise((resolve, reject) => setTimeout(() => {',
    "      if (process.env.R15_FAKE_MODE === 'reject') { const error = new Error('synthetic-observer-reject'); error.code = 'SYNTHETIC_REJECT'; reject(error); }",
    '      else if (code === 0) resolve(); else reject(new Error(\'unexpected synthetic code\'));',
    '    }, 40));',
    '  } } };',
    '}',
    '',
  ].join('\n'));
  write(path.join(modules, 'dsh-app-boot', 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-app-boot', version: '0.3.0-rc.5', type: 'module', exports: { '.': { default: './lib/index.js' } } }));
  write(path.join(modules, 'dsh-app-boot', 'lib', 'index.js'), "export function loadLayeredEnv(name) { return { syntheticFixture: true, requestedName: name }; }\n");
}

async function runMode(mode) {
  const modeRoot = path.join(scratch, mode);
  makeFakeDesktop(modeRoot);
  const controlDir = path.join(modeRoot, 'control');
  fs.mkdirSync(controlDir, { recursive: true });
  const observerScript = path.join(controlDir, 'generated-observer.mjs');
  write(observerScript, observerSource);
  const nonce = mode === 'positive' ? 'a'.repeat(32) : 'b'.repeat(32);
  const child = spawn(process.execPath, [observerScript, '--profile', 'synthetic-profile', '--host', '127.0.0.1', '--port', '12345', '--no-open'], {
    env: { ...process.env, R15_OBSERVER_CONTROL_DIR: controlDir, R15_OBSERVER_NONCE: nonce, R15_DSH_DESKTOP_ROOT: modeRoot, R15_FAKE_MODE: mode },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exit = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal, observedAtMs: Date.now() })));
  const deadline = Date.now() + 8000;
  while (!fs.existsSync(path.join(controlDir, 'ready.json')) && Date.now() < deadline && child.exitCode === null) await sleep(25);
  const readyPath = path.join(controlDir, 'ready.json');
  const ready = fs.existsSync(readyPath) ? JSON.parse(fs.readFileSync(readyPath, 'utf8')) : null;
  const requestedAtMs = Date.now();
  if (ready) fs.writeFileSync(path.join(controlDir, 'request.json'), JSON.stringify({ schema: 'r15-official-runprofile-shutdown-request/1', nonce, code: 0, requestedAtMs }), 'utf8');
  let timedOut = false;
  let exited = await Promise.race([exit, sleep(10000).then(() => null)]);
  if (!exited) {
    timedOut = true;
    child.kill();
    exited = await exit;
  }
  const rawPath = path.join(controlDir, 'completion.json');
  const raw = fs.existsSync(rawPath) ? JSON.parse(fs.readFileSync(rawPath, 'utf8')) : null;
  const checked = validateRunprofileCompletionReceipt(raw, { nonce, pid: ready && ready.pid, requestedAtMs, exitObservedAtMs: exited.observedAtMs });
  const stop = makeStopReceipt({
    label: 'dsh-first-launch', pid: ready && ready.pid, requestedAtMs, exitObservedAtMs: exited.observedAtMs, finishedAtMs: Date.now(),
    attempts: [{ kind: 'official-runprofile-shutdown-request', requestWritten: Boolean(ready), exited: !timedOut }],
    exited: true, exitCode: exited.code, signalCode: exited.signal, forceKilled: false, aliveAfter: false,
    expectedNonce: nonce,
    completionEvidence: checked.valid ? checked.evidence : null,
  });
  return { mode, ready, exited, timedOut, raw, checked, proof: inspectNormalRelease(stop), stop, stdout: stdout.slice(0, 500), stderr: stderr.slice(0, 500) };
}

try {
  const positive = await runMode('positive');
  check('generated_helper_accepts_official_export_shapes_in_fake_packages', positive.ready && positive.ready.options.profile === 'synthetic-profile' && positive.ready.options.args.join(' ') === '--host 127.0.0.1 --port 12345 --no-open' && positive.ready.options.environment.syntheticFixture === true && positive.ready.options.environment.requestedName === 'dsh');
  check('resolved_shutdown_writes_matching_receipt_before_natural_exit_zero', positive.ready && positive.exited.code === 0 && positive.exited.signal === null && positive.timedOut === false && positive.raw && positive.raw.pid === positive.ready.pid && positive.raw.outcome === 'resolved' && positive.raw.receiptWrittenAtMs <= positive.exited.observedAtMs && positive.checked.valid === true, { exited: positive.exited, raw: positive.raw, checked: positive.checked });
  check('policy_accepts_only_honest_auxiliary_kind_after_process_exit', positive.proof.proven === true && positive.proof.reason === 'official-runprofile-shutdown-resolved-before-exit' && positive.stop.completionEvidence && positive.stop.completionEvidence.source === 'official-runprofile-returned-shutdown-handle', positive.proof);
  const rejected = await runMode('reject');
  check('rejected_shutdown_is_not_manufactured_as_completion_proof', rejected.ready && rejected.exited.code === 1 && rejected.exited.signal === null && rejected.timedOut === false && rejected.raw && rejected.raw.outcome === 'rejected' && rejected.raw.disposeRejected === true && rejected.checked.valid === false && rejected.proof.proven === false, { exited: rejected.exited, raw: rejected.raw, checked: rejected.checked, proof: rejected.proof });
  const failed = results.filter((item) => !item.pass).length;
  process.stdout.write(JSON.stringify({ schema: 'r15tools42b-runprofile-observer-fixture/1', syntheticOnly: true, actualDshUsed: false, scratchRemoved: failed === 0, total: results.length, failed, results }, null, 2) + '\n');
  if (failed === 0) fs.rmSync(scratch, { recursive: true, force: true });
  process.exitCode = failed === 0 ? 0 : 1;
} catch (error) {
  process.stdout.write(JSON.stringify({ schema: 'r15tools42b-runprofile-observer-fixture/1', syntheticOnly: true, actualDshUsed: false, scratchRemoved: false, error: String(error && error.stack || error), scratch }, null, 2) + '\n');
  process.exitCode = 1;
}
