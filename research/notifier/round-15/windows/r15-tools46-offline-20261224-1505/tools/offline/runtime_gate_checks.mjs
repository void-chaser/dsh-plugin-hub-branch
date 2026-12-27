// Pure policy checks for the guest second-launch gate. Imports only the side-effect-free
// policy module and reads the driver as text; it never executes the guest driver.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STOP_RECEIPT_SCHEMA, RELEASE_EVIDENCE_SCHEMA, RUNPROFILE_RELEASE_SCHEMA, evaluateSecondLaunchGate, validateRunprofileCompletionReceipt } from '../guest/runtime-safety.mjs';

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

const auxNonce = 'a'.repeat(32);
const auxContext = { nonce: auxNonce, pid: 4242, requestedAtMs: 100, exitObservedAtMs: 150 };
const auxRaw = (overrides = {}) => ({
  schema: RUNPROFILE_RELEASE_SCHEMA, nonce: auxNonce, pid: 4242, desktopVersion: '0.3.0-rc.5',
  startedAtMs: 80, requestSeenAtMs: 110, observedAtMs: 130, receiptWrittenAtMs: 131,
  outcome: 'resolved', shutdownCode: 0, disposeRejected: false, forcedExit: false, ...overrides,
});
const auxAttempt = { kind: 'official-runprofile-shutdown-request', requestWritten: true, exited: true };
const checkedAux = validateRunprofileCompletionReceipt(auxRaw(), auxContext);
t('valid_auxiliary_runprofile_receipt_is_normalized_without_claiming_official_callback', checkedAux.valid === true && checkedAux.evidence.kind === 'official-runprofile-shutdown-await-resolved' && checkedAux.evidence.source === 'official-runprofile-returned-shutdown-handle', checkedAux);
const auxStop = checkedAux.valid ? { ...stop(), expectedNonce: auxNonce, attempts: [auxAttempt], completionEvidence: checkedAux.evidence } : stop();
const auxGate = evaluateSecondLaunchGate(firstLaunch({ stopInfo: auxStop }), { ok: true }, ['first']);
t('auxiliary_runprofile_completion_with_one_first_invocation_allows_second_only_after_policy', auxGate.allowed === true && auxGate.reason === 'first-release-proven-and-isolation-ok' && auxGate.actualInvocations === 1, auxGate);
t('auxiliary_gate_rejects_different_valid_nonce', evaluateSecondLaunchGate(firstLaunch({ stopInfo: { ...auxStop, expectedNonce: 'c'.repeat(32) } }), { ok: true }, ['first']).allowed === false);
t('auxiliary_gate_rejects_empty_attempts', evaluateSecondLaunchGate(firstLaunch({ stopInfo: { ...auxStop, attempts: [] } }), { ok: true }, ['first']).allowed === false);
t('auxiliary_receipt_bool_false_shutdown_code_rejected', validateRunprofileCompletionReceipt(auxRaw({ shutdownCode: false }), auxContext).valid === false);
t('auxiliary_receipt_rc4_version_rejected_on_rc5_batch', validateRunprofileCompletionReceipt(auxRaw({ desktopVersion: '0.3.0-rc.4' }), auxContext).reason === 'runprofile-receipt-version-mismatch');
t('auxiliary_receipt_wrong_nonce_is_rejected', validateRunprofileCompletionReceipt(auxRaw({ nonce: 'b'.repeat(32) }), auxContext).reason === 'runprofile-receipt-nonce-mismatch');
t('auxiliary_receipt_wrong_pid_is_rejected', validateRunprofileCompletionReceipt(auxRaw({ pid: 4243 }), auxContext).reason === 'runprofile-receipt-pid-mismatch');
t('auxiliary_receipt_wrong_version_is_rejected', validateRunprofileCompletionReceipt(auxRaw({ desktopVersion: '0.3.0' }), auxContext).reason === 'runprofile-receipt-version-mismatch');
for (const [label, overrides] of [['unresolved', { outcome: 'observer-failed' }], ['rejected', { disposeRejected: true }], ['forced', { forcedExit: true }], ['nonzero', { shutdownCode: 1 }]]) {
  t(`auxiliary_receipt_${label}_is_rejected`, validateRunprofileCompletionReceipt(auxRaw(overrides), auxContext).valid === false);
}
for (const [label, overrides] of [['started_after_request', { startedAtMs: 101 }], ['seen_before_request', { requestSeenAtMs: 99 }], ['seen_after_resolve', { requestSeenAtMs: 131 }], ['resolved_after_exit', { observedAtMs: 151, receiptWrittenAtMs: 152 }], ['written_after_exit', { receiptWrittenAtMs: 151 }], ['written_before_resolve', { receiptWrittenAtMs: 129 }]]) {
  const invalid = validateRunprofileCompletionReceipt(auxRaw(overrides), auxContext);
  t(`auxiliary_receipt_${label}_is_rejected`, invalid.valid === false && typeof invalid.reason === 'string', invalid);
}
t('generated_observer_declares_official_exports_and_never_calls_process_exit', driverText.includes('profileModule.runProfile') && driverText.includes('await handle.shutdown.shutdown(0)') && !/process\.exit\s*\(/.test(driverText.slice(driverText.indexOf('const OFFICIAL_OBSERVER_SOURCE'), driverText.indexOf('async function stopWithOfficialObserver'))));
t('driver_stop_path_uses_observer_instead_of_external_taskkill', driverText.includes('stopWithOfficialObserver(proc, `dsh-${launchLabel}-launch`, controlDir, nonce)') && !driverText.includes('stopProcessGracefully(proc, `dsh-${launchLabel}-launch`'));

const failed = results.filter((x) => !x.pass).length;
process.stdout.write(JSON.stringify({ schema: 'r15tools41-runtime-gate/1', node: process.version, permissionRestricted: Boolean(process.permission) && ['fs.write', 'child', 'worker', 'addons', 'net'].every((f) => process.permission.has(f) === false), total: results.length, failed, results }, null, 2) + '\n');
process.exitCode = failed === 0 ? 0 : 1;
