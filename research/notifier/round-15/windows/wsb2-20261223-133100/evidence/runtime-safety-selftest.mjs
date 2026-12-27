import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.argv[2];
if (!root) throw new Error('usage: runtime-safety-selftest.mjs <guest-dir>');
const mod = await import(pathToFileURL(path.join(root, 'runtime-safety.mjs')).href);

const requestedAtMs = 1000;
const pid = 4242;
function receipt(overrides = {}) {
  return mod.makeStopReceipt({
    label: 'first', pid, requestedAtMs, finishedAtMs: 1100, attempts: [],
    exited: true, exitCode: 0, signalCode: null, forceKilled: false, aliveAfter: false,
    completionEvidence: { kind: 'official-dispose-resolved', pid, observedAtMs: 1050 },
    ...overrides,
  });
}
function first(stopInfo, overrides = {}) {
  return { ok: true, portFreed: true, stopInfo, ...overrides };
}
const cases = [
  { name: 'official-dispose-resolution-and-clean-first', input: [first(receipt()), { ok: true }], allowed: true, reason: 'first-release-proven-and-isolation-ok' },
  { name: 'same-130-code-with-dispose-evidence', input: [first(receipt({ exitCode: 130 })), { ok: true }], allowed: true, reason: 'first-release-proven-and-isolation-ok' },
  { name: 'same-130-code-without-dispose-evidence', input: [first(receipt({ exitCode: 130, completionEvidence: null })), { ok: true }], allowed: false, reason: 'official-dispose-completion-unobserved' },
  { name: 'legacy-self-reported-graceful', input: [{ ok: true, portFreed: true, stopInfo: { exitedGracefully: true, forceKilled: false, aliveAfter: false, exitCode: 0 } }, { ok: true }], allowed: false, reason: 'missing-or-unknown-stop-receipt' },
  { name: 'exit-code-null', input: [first(receipt({ exitCode: null })), { ok: true }], allowed: false, reason: 'exit-not-observed' },
  { name: 'forced-cleanup', input: [first(receipt({ forceKilled: true })), { ok: true }], allowed: false, reason: 'force-kill-used-for-cleanup' },
  { name: 'signal-termination', input: [first(receipt({ signalCode: 'SIGTERM' })), { ok: true }], allowed: false, reason: 'terminated-by-signal' },
  { name: 'first-page-failed', input: [first(receipt(), { ok: false }), { ok: true }], allowed: false, reason: 'first-launch-not-ok' },
  { name: 'isolation-drift', input: [first(receipt()), { ok: false }], allowed: false, reason: 'isolation-recheck-not-ok' },
  { name: 'port-not-freed', input: [first(receipt(), { portFreed: false }), { ok: true }], allowed: false, reason: 'first-port-not-freed' },
];
const results = cases.map((c) => {
  const actual = mod.evaluateSecondLaunchGate(...c.input);
  return { name: c.name, pass: actual.allowed === c.allowed && actual.actualInvocations === 0 && (c.allowed || actual.reason === c.reason), actual };
});
const direct = {
  unproven: mod.inspectNormalRelease(receipt({ completionEvidence: null })),
  mismatchPid: mod.inspectNormalRelease(receipt({ completionEvidence: { kind: 'official-dispose-resolved', pid: pid + 1, observedAtMs: 1050 } })),
  evidenceAfterExit: mod.inspectNormalRelease(receipt({ completionEvidence: { kind: 'official-dispose-resolved', pid, observedAtMs: 1101 } })),
};
const ok = results.every((r) => r.pass) && direct.unproven.reason === 'official-dispose-completion-unobserved' &&
  direct.mismatchPid.reason === 'official-dispose-completion-unobserved' && direct.evidenceAfterExit.reason === 'official-dispose-completion-unobserved';
console.log(JSON.stringify({ schema: 'r15wsb2-runtime-safety-selftest/1', offlineOnly: true, realDshLaunched: false, module: 'guest/runtime-safety.mjs', checked: results.length, passed: results.filter((r) => r.pass).length, ok, results, direct }, null, 2));
process.exitCode = ok ? 0 : 1;
