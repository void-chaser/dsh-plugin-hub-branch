// Pure release-evidence policy. A receipt cannot manufacture completion proof.
export const STOP_RECEIPT_SCHEMA = 'r15wsb2-stop/3';
export const RELEASE_EVIDENCE_SCHEMA = 'r15-official-dispose/2';
export const RUNPROFILE_RELEASE_SCHEMA = 'r15-official-runprofile-dispose/1';
export const RUNPROFILE_OBSERVER_VERSION = '0.3.0-rc.5';

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const integer = (value) => Number.isSafeInteger(value);

export function makeStopReceipt(input) {
  const exitCode = input.exitCode ?? null;
  const signalCode = input.signalCode ?? null;
  const exitObserved = input.exited === true && (exitCode !== null || signalCode !== null);
  return {
    schema: STOP_RECEIPT_SCHEMA,
    label: input.label,
    pid: input.pid ?? null,
    requestedAtMs: input.requestedAtMs,
    exitObservedAtMs: exitObserved ? (input.exitObservedAtMs ?? null) : null,
    finishedAtMs: input.finishedAtMs,
    attempts: input.attempts || [],
    exitObserved,
    exitCode: exitObserved ? exitCode : null,
    signalCode: exitObserved ? signalCode : null,
    forceKilled: input.forceKilled === true,
    aliveAfter: input.aliveAfter !== false,
    ...(typeof input.expectedNonce === 'string' ? { expectedNonce: input.expectedNonce } : {}),
    completionEvidence: input.completionEvidence ?? null,
  };
}

export function validateRunprofileCompletionReceipt(receipt, context) {
  const invalid = (reason) => ({ valid: false, reason, evidence: null });
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt) ||
      receipt.schema !== RUNPROFILE_RELEASE_SCHEMA) return invalid('runprofile-receipt-missing-or-unknown');
  if (typeof context?.nonce !== 'string' || !/^[0-9a-f]{32}$/u.test(context.nonce) || receipt.nonce !== context.nonce) {
    return invalid('runprofile-receipt-nonce-mismatch');
  }
  if (!integer(context.pid) || context.pid <= 0 || receipt.pid !== context.pid) return invalid('runprofile-receipt-pid-mismatch');
  if (receipt.desktopVersion !== RUNPROFILE_OBSERVER_VERSION) return invalid('runprofile-receipt-version-mismatch');
  if (receipt.outcome !== 'resolved' || receipt.shutdownCode !== 0 || receipt.disposeRejected !== false || receipt.forcedExit !== false) {
    return invalid('runprofile-shutdown-not-resolved-normally');
  }
  const { startedAtMs, requestSeenAtMs, observedAtMs, receiptWrittenAtMs } = receipt;
  if (![startedAtMs, requestSeenAtMs, observedAtMs, receiptWrittenAtMs].every(finite) ||
      !finite(context.requestedAtMs) || !finite(context.exitObservedAtMs)) return invalid('runprofile-receipt-timing-invalid');
  if (startedAtMs > context.requestedAtMs || requestSeenAtMs < context.requestedAtMs || requestSeenAtMs > observedAtMs ||
      receiptWrittenAtMs < observedAtMs) return invalid('runprofile-receipt-causal-order-invalid');
  if (receiptWrittenAtMs > context.exitObservedAtMs || observedAtMs > context.exitObservedAtMs) {
    return invalid('runprofile-receipt-after-exit-observation');
  }
  return {
    valid: true,
    reason: 'official-runprofile-shutdown-resolved-before-exit',
    evidence: {
      schema: RUNPROFILE_RELEASE_SCHEMA,
      kind: 'official-runprofile-shutdown-await-resolved',
      source: 'official-runprofile-returned-shutdown-handle',
      desktopVersion: receipt.desktopVersion,
      pid: receipt.pid,
      nonce: receipt.nonce,
      startedAtMs,
      requestSeenAtMs,
      observedAtMs,
      receiptWrittenAtMs,
      outcome: 'resolved',
      shutdownCode: 0,
      disposeRejected: false,
      forcedExit: false,
    },
  };
}

export function inspectNormalRelease(receipt) {
  if (!receipt || receipt.schema !== STOP_RECEIPT_SCHEMA) {
    return { proven: false, reason: 'missing-or-unknown-stop-receipt' };
  }
  if (!integer(receipt.pid) || receipt.pid <= 0) return { proven: false, reason: 'release-pid-unobserved' };
  if (!finite(receipt.requestedAtMs) || !finite(receipt.finishedAtMs) ||
      receipt.requestedAtMs < 0 || receipt.finishedAtMs < receipt.requestedAtMs) {
    return { proven: false, reason: 'release-request-window-invalid' };
  }
  if (!Array.isArray(receipt.attempts)) return { proven: false, reason: 'release-attempt-log-invalid' };
  if (receipt.exitObserved !== true) return { proven: false, reason: 'exit-not-observed' };
  if (receipt.aliveAfter !== false) return { proven: false, reason: 'process-still-alive' };
  if (receipt.forceKilled !== false) return { proven: false, reason: 'force-kill-used-for-cleanup' };
  if (receipt.signalCode !== null) return { proven: false, reason: 'terminated-by-signal' };
  if (receipt.exitCode === 130) return { proven: false, reason: 'interrupt-forced-exit-not-normal-release' };
  if (receipt.exitCode !== 0) return { proven: false, reason: 'nonzero-exit' };
  if (!finite(receipt.exitObservedAtMs) || receipt.exitObservedAtMs < receipt.requestedAtMs ||
      receipt.exitObservedAtMs > receipt.finishedAtMs) {
    return { proven: false, reason: 'exit-timing-unobserved' };
  }
  const expectedNonce = receipt.expectedNonce;
  const attempts = receipt.attempts;
  const evidence = receipt.completionEvidence;
  if (evidence && evidence.schema === RUNPROFILE_RELEASE_SCHEMA) {
    if (typeof expectedNonce !== 'string' || !/^[0-9a-f]{32}$/u.test(expectedNonce)) {
      return { proven: false, reason: 'runprofile-expected-nonce-missing' };
    }
    if (attempts.length === 0) {
      return { proven: false, reason: 'release-attempt-log-empty' };
    }
    const hasRequestAttempt = attempts.some((a) => a && typeof a === 'object' && a.kind === 'official-runprofile-shutdown-request' && a.requestWritten === true && a.exited === true);
    if (!hasRequestAttempt) {
      return { proven: false, reason: 'release-shutdown-request-attempt-missing' };
    }
    const checked = validateRunprofileCompletionReceipt(evidence, {
      nonce: expectedNonce,
      pid: receipt.pid,
      requestedAtMs: receipt.requestedAtMs,
      exitObservedAtMs: receipt.exitObservedAtMs,
    });
    if (!checked.valid) return { proven: false, reason: checked.reason };
    return { proven: true, reason: checked.reason };
  }
  if (!evidence || evidence.schema !== RELEASE_EVIDENCE_SCHEMA ||
      evidence.kind !== 'official-dispose-resolved' ||
      evidence.source !== 'official-runtime-dispose-callback' ||
      !integer(evidence.pid) || evidence.pid !== receipt.pid ||
      !integer(evidence.callbackSequence) || evidence.callbackSequence <= 0 ||
      !finite(evidence.subscribedAtMs) || evidence.subscribedAtMs > receipt.requestedAtMs ||
      !finite(evidence.observedAtMs) || evidence.observedAtMs < receipt.requestedAtMs ||
      evidence.observedAtMs > receipt.exitObservedAtMs ||
      evidence.outcome !== 'resolved' || evidence.disposeRejected !== false ||
      evidence.forcedExit !== false) {
    return { proven: false, reason: 'official-dispose-completion-unobserved' };
  }
  return { proven: true, reason: 'official-dispose-resolved-before-exit' };
}

export function evaluateSecondLaunchGate(firstLaunch, isolationRecheck, launchInvocations) {
  const observed = Array.isArray(launchInvocations) ? launchInvocations.length : 0;
  const deny = (reason) => ({ allowed: false, actualInvocations: observed, reason });
  if (!Array.isArray(launchInvocations)) return deny('launch-invocation-log-missing');
  const stop = firstLaunch && firstLaunch.stopInfo;
  if (!stop || stop.label !== 'dsh-first-launch') return deny('first-launch-stop-receipt-missing-or-mislabeled');
  const release = inspectNormalRelease(stop);
  if (!firstLaunch || firstLaunch.ok !== true) return deny('first-launch-not-ok');
  if (!isolationRecheck || isolationRecheck.ok !== true) return deny('isolation-recheck-not-ok');
  if (firstLaunch.portFreed !== true) return deny('first-port-not-freed');
  if (!release.proven) return deny(release.reason);
  if (observed !== 1 || launchInvocations[0] !== 'first') return deny('second-launch-requires-exactly-one-observed-first-launch');
  return { allowed: true, actualInvocations: observed, reason: 'first-release-proven-and-isolation-ok' };
}
