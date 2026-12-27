// Isolated no-side-effect approval tool fixture for Round 11 Notifier acceptance.
// Loaded ONLY inside the disposable test profile via cordis.patch.yml.
// Does NOT modify DSH host code, sandbox policies, or Notifier code.
import fs from 'node:fs';
import path from 'node:path';

export const name = 'r11n-approval-fixture';
export const inject = ['tools'];

function logEvent(obj) {
  const file = process.env.R11N_FIXTURE_LOG;
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...obj }) + '\n');
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'r11n_noop_guarded',
    host: 'independent',
    description: 'No-side-effect synthetic fixture tool that always requests user approval before running.',
    parameters: {
      label: { type: 'string', required: true, description: 'Synthetic label identifying this call.' },
      reason: { type: 'string', required: true, description: 'Approval reason shown to the user.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'label', 'executedAt'],
        properties: {
          ok: { type: 'boolean' },
          label: { type: 'string' },
          executedAt: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const entry = {
        kind: 'exec',
        label: args.label,
        callId: exec.callId,
        sessionId: exec.agent?.session?.id ?? null,
        executedAt: new Date().toISOString(),
      };
      logEvent(entry);
      return { ok: true, label: args.label, executedAt: entry.executedAt };
    },
  });

  ctx.on(
    'tools/pre-execute',
    (exec, next) => {
      if (exec.name === 'r11n_noop_guarded') {
        const a = exec.args ?? exec.arguments ?? exec.input ?? {};
        const reason = typeof a?.reason === 'string' && a.reason ? a.reason : `R11N synthetic approval (${Object.keys(exec).join(',')})`;
        logEvent({
          kind: 'pre-execute-ask',
          label: a?.label ?? null,
          reason,
          execKeys: Object.keys(exec),
          callId: exec.callId,
          sessionId: exec.agent?.session?.id ?? null,
        });
        return Promise.resolve({
          kind: 'ask',
          reason,
          displayReason: reason,
        });
      }
      return next();
    },
    { global: true },
  );

  // Also observe approval/request & user-questions/request outcomes for independent timeline correlation
  ctx.on(
    'approval/request',
    (req, next) => {
      const t0 = Date.now();
      logEvent({
        kind: 'approval-request',
        toolName: req.toolName,
        reason: req.reason ?? null,
        callId: req.callId ?? null,
        sessionId: req.agent?.session?.id ?? null,
      });
      return next().then((outcome) => {
        logEvent({
          kind: 'approval-outcome',
          toolName: req.toolName,
          callId: req.callId ?? null,
          sessionId: req.agent?.session?.id ?? null,
          outcome,
          elapsedMs: Date.now() - t0,
        });
        return outcome;
      });
    },
    { global: true, prepend: true },
  );

  ctx.on(
    'user-questions/request',
    (req, next) => {
      const t0 = Date.now();
      logEvent({
        kind: 'question-request',
        questionCount: req.questions?.length ?? 0,
        firstQuestion: req.questions?.[0]?.question ?? null,
        sessionId: req.agent?.session?.id ?? null,
      });
      return next().then((outcome) => {
        logEvent({
          kind: 'question-outcome',
          sessionId: req.agent?.session?.id ?? null,
          answers: outcome?.answers ?? null,
          elapsedMs: Date.now() - t0,
        });
        return outcome;
      });
    },
    { global: true, prepend: true },
  );
}
