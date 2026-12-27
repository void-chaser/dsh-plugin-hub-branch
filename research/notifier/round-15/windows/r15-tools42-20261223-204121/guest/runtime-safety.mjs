// Pure release-evidence policy. A receipt cannot manufacture completion proof.
export const STOP_RECEIPT_SCHEMA = 'r15wsb2-stop/3';
export const RELEASE_EVIDENCE_SCHEMA = 'r15-official-dispose/2';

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
    completionEvidence: input.completionEvidence ?? null,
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
  const evidence = receipt.completionEvidence;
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
