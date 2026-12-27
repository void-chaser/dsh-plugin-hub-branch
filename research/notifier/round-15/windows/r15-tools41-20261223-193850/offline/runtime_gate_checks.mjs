// Pure policy checks for the guest second-launch gate. Imports only the side-effect-free
// policy module and reads the driver as text; it never executes the guest driver.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STOP_RECEIPT_SCHEMA, RELEASE_EVIDENCE_SCHEMA, evaluateSecondLaunchGate } from '../guest/runtime-safety.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const driverText = fs.readFileSync(path.join(here, '..', 'guest', 'runtime-driver.mjs'), 'utf8');
const results = [];
const t = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail });
const stop = () => ({
  schema: STOP_RECEIPT_SCHEMA, label: 'dsh-first-launch', pid: 4242, requestedAtMs: 100, finishedAtMs: 200,
  attempts: [], exitObserved: true, exitCode: 0, signalCode: null, forceKilled: false, aliveAfter: false,
  exitObservedAtMs: 150,
  completionEvidence: {
    schema: RELEASE_EVIDENCE_SCHEMA, kind: 'official-dispose-resolved', source: 'official-runtime-dispose-callback',
    pid: 4242, callbackSequence: 1, subscribedAtMs: 90, observedAtMs: 120, outcome: 'resolved',
    disposeRejected: false, forcedExit: false,
  },
});
const firstLaunch = (overrides = {}) => ({ ok: true, portFreed: true, stopInfo: stop(), ...overrides });

const good = evaluateSecondLaunchGate(firstLaunch(), { ok: true }, ['first']);
t('valid_release_with_one_observed_first_invocation_allows_second_launch', good.allowed === true && good.actualInvocations === 1 && good.reason === 'first-release-proven-and-isolation-ok', good);

for (const [label, log] of [['missing_log', undefined], ['empty_log', []], ['two_launches', ['first', 'second']], ['only_second', ['second']], ['reversed_labels', ['second', 'first']], ['extra_label', ['first', 'extra']]]) {
  const out = evaluateSecondLaunchGate(firstLaunch(), { ok: true }, log);
  t(`reject_${label}`, out.allowed === false && typeof out.actualInvocations === 'number', out);
}
const denied = evaluateSecondLaunchGate(null, { ok: true }, ['first']);
t('deny_reports_the_actual_observed_count', denied.allowed === false && denied.actualInvocations === 1 && denied.reason === 'first-launch-stop-receipt-missing-or-mislabeled', denied);
const unresolved = evaluateSecondLaunchGate(firstLaunch({ stopInfo: { ...stop(), completionEvidence: null } }), { ok: true }, ['first']);
t('release_without_official_dispose_evidence_stays_blocked', unresolved.allowed === false && unresolved.reason === 'official-dispose-completion-unobserved', unresolved);
const killed = evaluateSecondLaunchGate(firstLaunch({ stopInfo: { ...stop(), forceKilled: true } }), { ok: true }, ['first']);
t('force_killed_release_is_not_a_normal_release', killed.allowed === false && killed.reason === 'force-kill-used-for-cleanup', killed);
const badIso = evaluateSecondLaunchGate(firstLaunch(), { ok: false }, ['first']);
t('failed_isolation_recheck_blocks_even_with_valid_log', badIso.allowed === false && badIso.reason === 'isolation-recheck-not-ok', badIso);

t('driver_instruments_runDshWebLaunch_with_observed_label', /const launchInvocations = \[\];/.test(driverText) && /async function runDshWebLaunch\([^)]*\) \{\s*launchInvocations\.push\(launchLabel\);/.test(driverText));
t('driver_passes_observed_log_to_gate_and_reports_it', driverText.includes('evaluateSecondLaunchGate(report.dshFirstLaunch, report.isolationBeforeSecondLaunch, launchInvocations)') && driverText.includes('launchInvocations,'));
t('driver_no_longer_assigns_actualInvocations_literal', !/actualInvocations\s*=\s*1\b/.test(driverText));

const failed = results.filter((x) => !x.pass).length;
process.stdout.write(JSON.stringify({ schema: 'r15tools41-runtime-gate/1', node: process.version, permissionRestricted: Boolean(process.permission) && ['fs.write', 'child', 'worker', 'addons', 'net'].every((f) => process.permission.has(f) === false), total: results.length, failed, results }, null, 2) + '\n');
process.exitCode = failed === 0 ? 0 : 1;
