export const STOP_RECEIPT_SCHEMA = 'r15wsb2-stop/2';

export function makeStopReceipt(input) {
  const exitCode = input.exitCode ?? null;
  const signalCode = input.signalCode ?? null;
  const exitObserved = input.exited === true && (exitCode !== null || signalCode !== null);
  return {
    schema: STOP_RECEIPT_SCHEMA,
    label: input.label,
    pid: input.pid ?? null,
    requestedAtMs: input.requestedAtMs,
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
  if (receipt.exitObserved !== true) return { proven: false, reason: 'exit-not-observed' };
  if (receipt.aliveAfter !== false) return { proven: false, reason: 'process-still-alive' };
  if (receipt.forceKilled !== false) return { proven: false, reason: 'force-kill-used-for-cleanup' };
  if (receipt.signalCode !== null) return { proven: false, reason: 'terminated-by-signal' };
  if (receipt.exitCode !== 0 && receipt.exitCode !== 130) {
    return { proven: false, reason: 'nonzero-exit' };
  }
  const evidence = receipt.completionEvidence;
  if (!evidence || evidence.kind !== 'official-dispose-resolved' ||
      evidence.pid !== receipt.pid || !Number.isFinite(evidence.observedAtMs) ||
      evidence.observedAtMs < receipt.requestedAtMs || evidence.observedAtMs > receipt.finishedAtMs) {
    return { proven: false, reason: 'official-dispose-completion-unobserved' };
  }
  return { proven: true, reason: 'official-dispose-resolved-before-exit' };
}

export function evaluateSecondLaunchGate(firstLaunch, isolationRecheck) {
  const release = inspectNormalRelease(firstLaunch && firstLaunch.stopInfo);
  if (!firstLaunch || firstLaunch.ok !== true) {
    return { allowed: false, actualInvocations: 0, reason: 'first-launch-not-ok' };
  }
  if (!isolationRecheck || isolationRecheck.ok !== true) {
    return { allowed: false, actualInvocations: 0, reason: 'isolation-recheck-not-ok' };
  }
  if (firstLaunch.portFreed !== true) {
    return { allowed: false, actualInvocations: 0, reason: 'first-port-not-freed' };
  }
  if (!release.proven) {
    return { allowed: false, actualInvocations: 0, reason: release.reason };
  }
  return { allowed: true, actualInvocations: 0, reason: 'first-release-proven-and-isolation-ok' };
}
