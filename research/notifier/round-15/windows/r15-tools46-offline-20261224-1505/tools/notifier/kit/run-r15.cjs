'use strict';
// Thin CLI entry point for R15A.3 / future R15B Windows Notifier offline QA kit.
// - ZERO top-level side effects when required by tests (executes main() ONLY under require.main === module).
// - Default mode is READ-ONLY, ZERO-SUBPROCESS "check".
// - NO flags to skip isolation or promote synthetic results to real acceptance.
// Explicit modes:
//   node kit/run-r15.cjs [check] [--config <json>] [--isolation-evidence <json>]
//   node kit/run-r15.cjs verify-results --dir <dir>
//   node kit/run-r15.cjs run --config <json> --isolation-evidence <json> --out <newDir>
const fs = require('node:fs');
const path = require('node:path');

const C = require('./lib/constants.cjs');
const {
  assertOutsideKitDir,
  evaluateIsolationGate,
  validateConfigPaths,
  verifyKitIntegrity,
  verifyTgzOnDisk,
} = require('./lib/env-and-gate.cjs');
const { verifyResultDirectory } = require('./lib/evaluator.cjs');
const { executeRunCommand } = require('./lib/orchestrator.cjs');

const KIT_DIR = __dirname;

function parseArgs(argv) {
  const args = argv.slice(2);
  let mode = 'check';
  let idx = 0;
  if (args[0] && !args[0].startsWith('--')) {
    mode = args[0];
    idx = 1;
  }
  const opts = {};
  for (let i = idx; i < args.length; i++) {
    const k = args[i];
    if (k.startsWith('--')) {
      const name = k.slice(2);
      const val = args[i + 1];
      if (!val || val.startsWith('--')) opts[name] = true;
      else { opts[name] = val; i++; }
    }
  }
  return { mode, opts };
}

function modeCheck(opts, deps = {}) {
  const kitDir = deps.kitDir || KIT_DIR;
  const fsOps = deps.fsOps || fs;
  const stdoutWrite = deps.stdoutWrite || ((s) => process.stdout.write(s));
  const report = {
    mode: 'check',
    scope: 'static-readonly-zero-subprocess',
    suiteId: C.SUITE_ID,
    suiteVersion: C.SUITE_VERSION,
    processesSpawned: 0,
    liveInsideStateChecked: false,
    kitManifest: null,
    tgz: null,
    layoutErrors: [],
    configCheck: null,
    isolationEvidence: null,
  };

  const kitCheck = verifyKitIntegrity(kitDir);
  report.kitManifest = {
    ok: kitCheck.ok,
    total: kitCheck.total,
    okCount: kitCheck.okCount,
    bad: kitCheck.bad,
    oob: kitCheck.oob,
    dup: kitCheck.dup,
    link: kitCheck.link,
    extraCount: kitCheck.extra?.length ?? 0,
    issues: kitCheck.issues,
  };
  if (!kitCheck.ok) {
    stdoutWrite(JSON.stringify(report, null, 2) + '\n');
    return C.EXIT.PRECONDITION_FAIL;
  }

  const verifyInner = !opts['outer-only'];
  const tgzCheck = verifyTgzOnDisk(kitDir, { verifyInner, fsOps });
  report.tgz = {
    ok: tgzCheck.ok,
    outerVerified: tgzCheck.outerVerified,
    innerVerified: tgzCheck.innerVerified,
    method: tgzCheck.method,
    facts: tgzCheck.facts,
    errors: tgzCheck.errors,
  };
  if (!tgzCheck.ok) {
    stdoutWrite(JSON.stringify(report, null, 2) + '\n');
    return C.EXIT.PRECONDITION_FAIL;
  }

  const layoutErrs = [
    assertOutsideKitDir(kitDir, opts.config, 'config'),
    assertOutsideKitDir(kitDir, opts['isolation-evidence'], 'isolation-evidence'),
    assertOutsideKitDir(kitDir, opts.out, 'out'),
  ].filter(Boolean);
  report.layoutErrors = layoutErrs;
  let code = layoutErrs.length > 0 ? C.EXIT.PRECONDITION_FAIL : C.EXIT.OK;

  if (typeof opts.config === 'string') {
    if (!fsOps.existsSync(opts.config)) {
      report.configCheck = { ok: false, errors: ['config-file-not-found'], details: {} };
      code = C.EXIT.PRECONDITION_FAIL;
    } else {
      try {
        report.configCheck = validateConfigPaths(JSON.parse(fsOps.readFileSync(opts.config, 'utf8')), fsOps);
        if (!report.configCheck.ok) code = C.EXIT.PRECONDITION_FAIL;
      } catch (err) {
        report.configCheck = { ok: false, errors: [`config-parse-error:${err.message}`], details: {} };
        code = C.EXIT.PRECONDITION_FAIL;
      }
    }
  }

  if (typeof opts['isolation-evidence'] === 'string') {
    if (!fsOps.existsSync(opts['isolation-evidence'])) {
      report.isolationEvidence = { ok: false, errors: ['isolation-evidence-file-not-found'] };
      if (code === C.EXIT.OK) code = C.EXIT.ISOLATION_BLOCKED;
    } else {
      try {
        const isoPath = path.resolve(opts['isolation-evidence']);
        const isoEv = JSON.parse(fsOps.readFileSync(isoPath, 'utf8'));
        report.isolationEvidence = evaluateIsolationGate(isoEv, {
          baseDir: path.dirname(isoPath),
          requireLiveState: false,
          fsOps,
        });
        if (!report.isolationEvidence.ok && code === C.EXIT.OK) code = C.EXIT.ISOLATION_BLOCKED;
      } catch (err) {
        report.isolationEvidence = { ok: false, errors: [`isolation-evidence-parse-error:${err.message}`] };
        if (code === C.EXIT.OK) code = C.EXIT.ISOLATION_BLOCKED;
      }
    }
  }

  stdoutWrite(JSON.stringify(report, null, 2) + '\n');
  return code;
}

function modeAuditResultDirectory(opts, deps = {}) {
  const fsOps = deps.fsOps || fs;
  const stdoutWrite = deps.stdoutWrite || ((s) => process.stdout.write(s));
  const stderrWrite = deps.stderrWrite || ((s) => process.stderr.write(s));
  if (typeof opts.dir !== 'string' || !fsOps.existsSync(opts.dir)) {
    stderrWrite('Usage: node kit/run-r15.cjs audit-results --dir <dir>\n');
    return C.EXIT.USAGE;
  }
  const result = verifyResultDirectory(path.resolve(opts.dir), { fsOps });
  stdoutWrite(JSON.stringify(result, null, 2) + '\n');
  return result.exitCode;
}

function modeVerifyResults(opts, deps = {}) {
  const fsOps = deps.fsOps || fs;
  const stdoutWrite = deps.stdoutWrite || ((s) => process.stdout.write(s));
  const stderrWrite = deps.stderrWrite || ((s) => process.stderr.write(s));
  const dir = opts.dir;
  if (typeof dir !== 'string' || !fsOps.existsSync(dir)) {
    stderrWrite('Usage: node kit/run-r15.cjs verify-results --dir <resultDir>\n');
    return C.EXIT.USAGE;
  }
  const res = verifyResultDirectory(path.resolve(dir), { fsOps });
  stdoutWrite(JSON.stringify(res, null, 2) + '\n');
  return res.exitCode;
}

async function main(argv = process.argv, deps = {}) {
  const { mode, opts } = parseArgs(argv);
  const stderrWrite = deps.stderrWrite || ((s) => process.stderr.write(s));
  // Explicitly reject any unknown bypass flags
  for (const forbiddenFlag of ['skip-isolation', 'allow-synthetic', 'force-pass', 'no-gate']) {
    if (Object.prototype.hasOwnProperty.call(opts, forbiddenFlag)) {
      stderrWrite(`USAGE ERROR: forbidden flag --${forbiddenFlag}\n`);
      return C.EXIT.USAGE;
    }
  }
  if (mode === 'check') {
    return modeCheck(opts, deps);
  }
  if (mode === 'verify-results') {
    return modeVerifyResults(opts, deps);
  }
  if (mode === 'audit-results') {
    return modeAuditResultDirectory(opts, deps);
  }
  if (mode === 'run') {
    return executeRunCommand(opts, { kitDir: KIT_DIR, ...deps });
  }
  stderrWrite(`Unknown mode: ${mode}. Use check | verify-results | run\n`);
  return C.EXIT.USAGE;
}

if (require.main === module) {
  main().then(
    (code) => { process.exitCode = code; },
    (err) => {
      console.error(err.stack || err);
      process.exitCode = C.EXIT.PRECONDITION_FAIL;
    },
  );
}

module.exports = {
  parseArgs,
  modeCheck,
  modeVerifyResults,
  main,
};
