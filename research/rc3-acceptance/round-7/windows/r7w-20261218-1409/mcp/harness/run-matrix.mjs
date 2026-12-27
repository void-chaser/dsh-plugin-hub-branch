// R7 MCP 2x2 orchestrator (harness-only; no product/test source changed).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.resolve(HERE, "..", "..");
const WORKTREE = "WORKSPACE/dsh-plugin-hub\\worktrees\\r7-windows-mcp";
const MCP = path.join(RUN, "mcp");
const TAG = process.env.MCP_HARNESS_TAG || "";
const DATA = path.join(MCP, "data" + TAG);
const LOGS = path.join(MCP, "logs" + TAG);
const CONFIG = path.join(HERE, "vitest.harness.config.mjs");
const TEMPBASE = process.env.MCP_HARNESS_BASE || path.join(RUN, "temp", "mcp-2x2");

if (fs.existsSync(TEMPBASE)) {
  console.error("REFUSE: temp base already exists (need fresh root per run): " + TEMPBASE);
  process.exit(2);
}

const FILES = [
  { id: "smoke-apply-shape", rel: "packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts", layer: "e2e" },
  { id: "smoke-config-post-shape", rel: "packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts", layer: "e2e" },
  { id: "apply-listeners-shape", rel: "packages/dsh-mcp-manager/test/integration/apply-listeners-shape.test.ts", layer: "integration" },
];
const GROUPS = {
  A: { label: "shared + parallel", shared: true, schedule: "parallel" },
  B: { label: "shared + serial", shared: true, schedule: "serial" },
  C: { label: "per-file + parallel", shared: false, schedule: "parallel" },
  D: { label: "per-file + serial", shared: false, schedule: "serial" },
};
// Balanced order across replicates: rep1 A B C D; rep2 B C D A; rep3 C D A B.
const DEFAULT_ORDER = ["A-1", "B-1", "C-1", "D-1", "B-2", "C-2", "D-2", "A-2", "C-3", "D-3", "A-3", "B-3"];
const ORDER = process.env.MCP_HARNESS_ORDER ? process.env.MCP_HARNESS_ORDER.split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_ORDER;
const POLL_ENABLED = process.env.MCP_HARNESS_POLL !== "0";

const ISO = (t) => new Date(t).toISOString();
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

function markerHits(p) {
  const hits = [];
  let cur = path.resolve(p);
  while (true) {
    for (const marker of [".git", ".dsh", ".mcp.json"]) {
      const candidate = path.join(cur, marker);
      if (fs.existsSync(candidate)) hits.push(candidate);
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return hits;
}

function gitSnapshot() {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: WORKTREE, encoding: "utf8" });
  const status = spawnSync("git", ["status", "--porcelain"], { cwd: WORKTREE, encoding: "utf8" });
  const diff = spawnSync("git", ["diff", "--binary"], { cwd: WORKTREE, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const statusText = String(status.stdout ?? "");
  return {
    head: String(head.stdout ?? "").trim(),
    statusEntryCount: statusText.split(/\r?\n/).filter((l) => l.length > 0).length,
    statusSha256: sha256(statusText),
    diffSha256: sha256(String(diff.stdout ?? "")),
    gitErrors: [head, status, diff].map((r) => r.status).filter((s) => s !== 0),
  };
}

const realVersionPath = path.join(os.homedir(), ".dsh", "@wingsky-1", "dsh-mcp-manager", "version");
function realProfileProbe() {
  try {
    const s = fs.statSync(realVersionPath);
    return { exists: true, size: s.size, mtimeMs: s.mtimeMs };
  } catch {
    return { exists: false };
  }
}

function readJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}

function stripAnsi(s) {
  return String(s).replace(/\u001b\[[0-9;]*m/g, "");
}

function readReportSummary(report) {
  const tests = [];
  const failedTests = [];
  let passed = 0, failed = 0, other = 0;
  const fileSummaries = [];
  for (const tr of report.testResults || []) {
    const name = String(tr.name ?? "");
    const fileId = path.basename(name).replace(/\.test\.ts$/, "");
    let fp = 0, ff = 0;
    for (const a of tr.assertionResults || []) {
      const status = String(a.status ?? "");
      const fullName = String(a.fullName ?? [...(a.ancestorTitles || []), a.title].join(" "));
      const base = { fileId, layer: (FILES.find((f) => f.id === fileId) || {}).layer ?? null, fullName, title: a.title ?? null, status, durationMs: a.duration ?? null };
      if (status === "passed") { passed++; fp++; }
      else if (status === "failed") { failed++; ff++; } else other++;
      if (status === "failed") {
        const rawMsg = stripAnsi((a.failureMessages || []).join("\n"));
        const msg = rawMsg;
        const codeMatch = msg.match(/\b(EPERM|EACCES|EBUSY|ENOENT|EINVAL|EEXIST|ETIMEDOUT)\b/);
        const renameMatch = msg.match(/rename '([^']+)' -> '([^']+)'/);
        const tmp = renameMatch ? renameMatch[1] : null;
        const tmpPid = tmp ? (path.basename(tmp).match(/^version\.(\d+)\./) || [])[1] ?? null : null;
        const versionMatch = msg.match(/存储版本号回写失败（([^）]+)）/);
        const errnoMatch = msg.match(/errno:\s*(-?\d+)/);
        const lines = msg.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const errLine = lines.find((l) => /Error:|AssertionError/.test(l)) || lines[0] || "";
        const rec = {
          ...base,
          errorCode: codeMatch ? codeMatch[1] : null,
          errno: errnoMatch ? Number(errnoMatch[1]) : null,
          tempPath: tmp,
          targetPath: renameMatch ? renameMatch[2] : null,
          tmpPid: tmpPid ? Number(tmpPid) : null,
          attemptedVersion: versionMatch ? versionMatch[1] : null,
          firstErrorLine: errLine.slice(0, 1600),
        };
        failedTests.push(rec);
        tests.push({ ...base, errorCode: rec.errorCode, firstErrorLine: rec.firstErrorLine, failureMessages: (a.failureMessages || []).map(stripAnsi) });
      } else {
        tests.push(base);
      }
    }
    fileSummaries.push({ fileId, status: tr.status ?? null, startTime: tr.startTime ?? null, endTime: tr.endTime ?? null, passed: fp, failed: ff, message: tr.message ? stripAnsi(tr.message).slice(0, 2000) : "" });
  }
  return {
    counts: {
      total: report.numTotalTests ?? (passed + failed + other),
      passed: report.numPassedTests ?? passed,
      failed: report.numFailedTests ?? failed,
      other: report.numPendingTests ?? other,
      filesTotal: (report.testResults || []).length,
      filesFailed: (report.testResults || []).filter((t) => t.status === "failed").length,
      computed: { passed, failed, other },
      success: report.success ?? null,
    },
    tests, failedTests, fileSummaries,
  };
}

function sweepPeak(intervals) {
  const points = [];
  for (const iv of intervals) { points.push([iv.startTs, 1]); points.push([iv.endTs, -1]); }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0, peak = 0;
  for (const [, d] of points) { cur += d; if (cur > peak) peak = cur; }
  return peak;
}

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(LOGS, { recursive: true });
fs.mkdirSync(path.join(DATA, "reports"), { recursive: true });
fs.mkdirSync(path.join(DATA, "runs"), { recursive: true });
fs.mkdirSync(path.join(DATA, "evidence"), { recursive: true });

const gitBefore = gitSnapshot();
const realBefore = realProfileProbe();
const startedAt = Date.now();
fs.mkdirSync(TEMPBASE, { recursive: true });

const results = {
  meta: {
    task: "R7 Windows MCP EPERM 2x2 causal experiment (read-only product/test source)",
    status: "in_progress",
    startedAtIso: ISO(startedAt),
    tempBase: TEMPBASE,
    worktree: WORKTREE,
    host: { platform: process.platform, release: os.release(), node: process.version, arch: process.arch },
    harness: { config: CONFIG, setup: path.join(HERE, "vitest-setup.mjs"), orchestrator: path.join(HERE, "run-matrix.mjs") },
    files: FILES,
    groups: GROUPS,
    order: ORDER,
    pollEnabled: POLL_ENABLED,
    tag: TAG,
    markerHitsTempBaseAncestors: markerHits(TEMPBASE),
    gitBefore,
    realProfileProbeBefore: realBefore,
    notes: [
      "Formal runs use one vitest invocation per replicate with the three test files; pools default forks, isolate true from repo config.",
      "Parallel groups pass --maxWorkers=3; serial groups pass --maxWorkers=1 --no-file-parallelism.",
      "Harness vitest config = worktree vitest.config.ts verbatim + harness setupFiles only.",
      "Shared groups: DSH_HOME=<runRoot>\\home for all test files. Per-file groups: setupFiles assigns DSH_HOME=<runRoot>\\homes\\<fileId> before test module import; initial DSH_HOME for non-test processes is <runRoot>\\unassigned sentinel.",
      "Every replicate gets its own fresh run root with its own DSH_HOME/homes, DSH_AGENTS_HOME, TEMP, TMP, TMPDIR. GH_TOKEN and GITHUB_TOKEN are empty strings.",
      "No NODE_OPTIONS preload in formal runs; tracing lives in auxiliary harness runs only.",
    ],
  },
  runs: [],
  groups: {},
};

const RUNS_DIR = path.join(DATA, "runs");
const EVIDENCE_OUT = path.join(DATA, "evidence");

async function runOne(runId) {
  const groupKey = runId[0];
  const rep = Number(runId.split("-")[1]);
  const g = GROUPS[groupKey];
  const perFile = !g.shared;
  const root = path.join(TEMPBASE, runId);
  fs.mkdirSync(root);
  const home = path.join(root, "home");
  const homesBase = path.join(root, "homes");
  const unassigned = path.join(root, "unassigned");
  const agents = path.join(root, "agents");
  const tmp = path.join(root, "tmp");
  const ev = path.join(root, "evidence");
  for (const d of [home, homesBase, unassigned, agents, tmp, ev, path.join(ev, "files")]) fs.mkdirSync(d, { recursive: true });

  const reportPath = path.join(DATA, "reports", runId + ".json");
  const logPath = path.join(LOGS, runId + ".log");

  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  Object.assign(env, {
    DSH_HOME: perFile ? unassigned : home,
    DSH_AGENTS_HOME: agents,
    TEMP: tmp, TMP: tmp, TMPDIR: tmp,
    GH_TOKEN: "", GITHUB_TOKEN: "",
    MCP_HARNESS_EVIDENCE_DIR: ev,
    MCP_HARNESS_HOME_MODE: perFile ? "per-file" : "shared",
    MCP_HARNESS_HOMES_BASE: homesBase,
    NO_COLOR: "1", FORCE_COLOR: "0",
  });

  const args = ["--filter", "@wingsky-1/dsh-mcp-manager", "exec", "vitest", "run", "--root", "../..", "--config", CONFIG, ...FILES.map((f) => f.rel)];
  if (g.schedule === "parallel") {
    args.push("--maxWorkers=3");
  } else {
    args.push("--maxWorkers=1", "--no-file-parallelism");
  }
  args.push("--reporter=verbose", "--reporter=json", "--outputFile.json=" + reportPath);
  const cmdText = ["pnpm", ...args].join(" ");

  const gateRel = path.join("@wingsky-1", "dsh-mcp-manager");
  const targets = perFile
    ? FILES.map((f) => ({ label: f.id, dir: path.join(homesBase, f.id, gateRel) }))
    : [{ label: "shared-home", dir: path.join(home, gateRel) }];

  const pollEvents = [];
  const lastSig = new Map();
  let pollTicks = 0;
  function snap(dir) {
    try {
      const entries = fs.readdirSync(dir);
      const tmpFiles = entries.filter((n) => n.endsWith(".tmp")).sort();
      let version = null;
      try { version = fs.readFileSync(path.join(dir, "version"), "utf8"); } catch {}
      return { tmp: tmpFiles, version };
    } catch { return { tmp: [], version: null }; }
  }
  function pollOnce() {
    pollTicks++;
    const t = Date.now();
    for (const target of targets) {
      const s = snap(target.dir);
      const sig = JSON.stringify(s);
      if (!lastSig.has(target.label) || lastSig.get(target.label) !== sig) {
        lastSig.set(target.label, sig);
        pollEvents.push({ ts: t, iso: ISO(t), target: target.label, tmp: s.tmp, version: s.version });
      }
    }
  }
  let timer = null;
  if (POLL_ENABLED) { pollOnce(); timer = setInterval(pollOnce, 8); }

  const header = [
    "[R7-MCP-HARNESS] run=" + runId + " group=" + groupKey + " label=" + g.label,
    "[R7-MCP-HARNESS] command=" + cmdText,
    "[R7-MCP-HARNESS] cwd=" + WORKTREE,
    "[R7-MCP-HARNESS] DSH_HOME(child initial)=" + env.DSH_HOME,
    "[R7-MCP-HARNESS] DSH_AGENTS_HOME=" + env.DSH_AGENTS_HOME,
    "[R7-MCP-HARNESS] TEMP=" + env.TEMP,
    "[R7-MCP-HARNESS] TMP=" + env.TMP,
    "[R7-MCP-HARNESS] TMPDIR=" + env.TMPDIR,
    "[R7-MCP-HARNESS] GH_TOKEN length=" + env.GH_TOKEN.length + " GITHUB_TOKEN length=" + env.GITHUB_TOKEN.length,
    "[R7-MCP-HARNESS] MCP_HARNESS_HOME_MODE=" + env.MCP_HARNESS_HOME_MODE,
    "",
  ].join("\n");
  fs.writeFileSync(logPath, header);

  const runStartTs = Date.now();
  const child = spawn(cmdText, { cwd: WORKTREE, env, shell: true, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let spawnError = null;
  child.on("error", (e) => { spawnError = String(e && e.stack || e); });
  child.stdout.on("data", (d) => fs.appendFileSync(logPath, d));
  child.stderr.on("data", (d) => fs.appendFileSync(logPath, d));
  let timedOut = false;
  const killer = setTimeout(() => {
    timedOut = true;
    try { spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]); } catch {}
  }, 150000);
  const completion = await new Promise((resolve) => {
    child.on("close", (code, signal) => resolve({ code, signal }));
  });
  clearTimeout(killer);
  if (timer) clearInterval(timer);
  if (POLL_ENABLED) pollOnce();
  const runEndTs = Date.now();
  fs.appendFileSync(logPath, "\n[R7-MCP-HARNESS] exitCode=" + String(completion.code) + " signal=" + String(completion.signal) + " timedOut=" + timedOut + " wallStartTs=" + runStartTs + " wallEndTs=" + runEndTs + " durationMs=" + (runEndTs - runStartTs) + "\n");

  let report = null;
  let reportError = null;
  try { report = JSON.parse(fs.readFileSync(reportPath, "utf8")); } catch (e) { reportError = String(e); }
  const summary = report ? readReportSummary(report) : null;

  const fileIntervals = [];
  for (const f of FILES) {
    const s = readJsonSafe(path.join(ev, "files", f.id + ".start.json"));
    const e = readJsonSafe(path.join(ev, "files", f.id + ".end.json"));
    const rec = e || s;
    if (!rec) { fileIntervals.push({ fileId: f.id, layer: f.layer, missing: true }); continue; }
    fileIntervals.push({
      fileId: f.id, layer: f.layer,
      pid: rec.pid, ppid: rec.ppid, workerId: rec.workerId, poolId: rec.poolId, mode: rec.mode,
      testPath: rec.testPath,
      startTs: s ? s.startTs : null, startIso: s ? s.startIso : null,
      endTs: e ? e.endTs : null, endIso: e ? e.endIso : null, durationMs: e ? e.durationMs : null,
      dshHome: rec.dshHome, dshAgentsHome: rec.dshAgentsHome, temp: rec.temp, tmp: rec.tmp, tmpDir: rec.tmpDir,
      homeAssigned: rec.homeAssigned,
      ghTokenLen: rec.ghTokenLen, githubTokenLen: rec.githubTokenLen,
      hasEnd: !!e,
    });
  }
  const complete = fileIntervals.filter((f) => f.startTs != null && f.endTs != null);
  const pairs = [];
  for (let i = 0; i < complete.length; i++) for (let j = i + 1; j < complete.length; j++) {
    const a = complete[i], b = complete[j];
    const ov = Math.max(0, Math.min(a.endTs, b.endTs) - Math.max(a.startTs, b.startTs));
    pairs.push({ a: a.fileId, b: b.fileId, overlapMs: ov, overlap: ov > 0 });
  }
  const peakConcurrentFiles = complete.length ? sweepPeak(complete) : 0;

  const distinctWorkerPids = [...new Set(complete.map((f) => f.pid))];
  const distinctDshHomes = [...new Set(complete.map((f) => f.dshHome).filter(Boolean))];
  const expectedHomeFor = (id) => perFile ? path.join(homesBase, id) : home;
  const homeMatchesExpected = complete.length === FILES.length && complete.every((f) => f.dshHome === expectedHomeFor(f.fileId));

  const gateFiles = distinctDshHomes.map((h) => {
    const versionPath = path.join(h, "@wingsky-1", "dsh-mcp-manager", "version");
    try {
      const st = fs.statSync(versionPath);
      return { dshHome: h, versionPath, exists: true, content: fs.readFileSync(versionPath, "utf8"), size: st.size, mtimeMs: st.mtimeMs };
    } catch { return { dshHome: h, versionPath, exists: false }; }
  });
  let unassignedEntries = 0;
  try { unassignedEntries = fs.readdirSync(unassigned, { recursive: true }).length; } catch {}
  const pathContainmentOk = complete.every((f) => [f.dshHome, f.dshAgentsHome, f.temp, f.tmp, f.tmpDir].filter(Boolean).every((p) => path.resolve(p).startsWith(root + path.sep)));

  const pollTmpSnapshots = pollEvents.filter((e) => e.tmp && e.tmp.length > 0);
  const maxTmpInSingleSnapshot = pollEvents.reduce((m, e) => Math.max(m, e.tmp ? e.tmp.length : 0), 0);
  const pollSummary = {
    enabled: POLL_ENABLED,
    intervalMs: 8,
    ticks: pollTicks,
    events: pollEvents.length,
    snapshotsWithTmp: pollTmpSnapshots.length,
    maxTmpInSingleSnapshot,
    tmpSnapshots: pollTmpSnapshots.slice(0, 50),
    limitation: "8ms polling may miss very short-lived .tmp files (<8ms); absence of tmp observations is not evidence of absence.",
  };

  fs.cpSync(ev, path.join(EVIDENCE_OUT, runId), { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE_OUT, runId, "poll.jsonl"), pollEvents.map((e) => JSON.stringify(e)).join("\n") + "\n");

  const realAfter = realProfileProbe();
  const realChanged = JSON.stringify(realBefore) !== JSON.stringify(realAfter);

  const record = {
    id: runId, group: groupKey, groupLabel: g.label, replicate: rep,
    expected: { shared: g.shared, dshHomeMode: perFile ? "per-file" : "shared", schedule: g.schedule },
    startedAtIso: ISO(runStartTs), endedAtIso: ISO(runEndTs), wallStartTs: runStartTs, wallEndTs: runEndTs, durationMs: runEndTs - runStartTs,
    command: cmdText,
    exitCode: completion.code, signal: completion.signal, timedOut, spawnError, reportError,
    counts: summary ? summary.counts : null,
    failedTests: summary ? summary.failedTests : [],
    fileIntervals, overlap: { pairs, peakConcurrentFiles, distinctWorkerPids, distinctWorkerPidCount: distinctWorkerPids.length },
    environment: {
      shared: g.shared, perFile,
      runRoot: root,
      childInitialDshHome: env.DSH_HOME,
      dshAgentsHome: agents,
      temp: tmp, tmp: tmp, tmpdir: tmp,
      homesBase,
      expectedDshHomes: FILES.map((f) => expectedHomeFor(f.id)),
      actualDistinctDshHomes: distinctDshHomes,
      homeMatchesExpected,
      gateFiles,
      unassignedEntries,
      pathContainmentOk,
      ghTokenLen: 0, githubTokenLen: 0,
      runRootAncestorMarkerHits: markerHits(root),
    },
    poll: pollSummary,
    realProfileChangedDuringRun: realChanged,
    artifacts: { logPath, reportPath, evidenceDir: path.join(EVIDENCE_OUT, runId) },
  };

  fs.writeFileSync(path.join(RUNS_DIR, runId + ".json"), JSON.stringify({ record, tests: summary ? summary.tests : [], fileSummaries: summary ? summary.fileSummaries : [] }, null, 2));

  return {
    summaryRecord: {
      id: runId, group: groupKey, groupLabel: g.label, replicate: rep, expected: record.expected,
      startedAtIso: record.startedAtIso, endedAtIso: record.endedAtIso, durationMs: record.durationMs,
      command: cmdText, exitCode: record.exitCode, signal: record.signal, timedOut, spawnError, reportError,
      counts: record.counts, failedTests: record.failedTests,
      overlap: record.overlap,
      environment: {
        runRoot: root, childInitialDshHome: env.DSH_HOME, dshAgentsHome: agents, temp: tmp,
        actualDistinctDshHomes: distinctDshHomes, expectedDshHomes: record.environment.expectedDshHomes,
        homeMatchesExpected, gateFiles, unassignedEntries, pathContainmentOk,
        ancestorMarkerHits: record.environment.runRootAncestorMarkerHits,
        fileEnvs: complete.map((f) => ({ fileId: f.fileId, pid: f.pid, workerId: f.workerId, poolId: f.poolId, dshHome: f.dshHome, dshAgentsHome: f.dshAgentsHome, temp: f.temp, tmp: f.tmp, tmpDir: f.tmpDir, startTs: f.startTs, startIso: f.startIso, endTs: f.endTs, endIso: f.endIso, ghTokenLen: f.ghTokenLen, githubTokenLen: f.githubTokenLen })),
      },
      poll: pollSummary, realProfileChangedDuringRun: realChanged, artifacts: record.artifacts,
    },
    detailRecord: record,
  };
}

function summarizeGroups() {
  const groups = {};
  for (const key of Object.keys(GROUPS)) {
    const rs = results.runs.filter((r) => r.group === key);
    const failedCounts = rs.map((r) => (r.counts ? r.counts.failed : null));
    const exitCodes = rs.map((r) => r.exitCode);
    const errorCodes = {};
    const failedNames = {};
    for (const r of rs) for (const ft of r.failedTests || []) {
      const ec = ft.errorCode || "unknown";
      errorCodes[ec] = (errorCodes[ec] || 0) + 1;
      failedNames[ft.fullName] = (failedNames[ft.fullName] || 0) + 1;
    }
    groups[key] = {
      label: GROUPS[key].label, expected: GROUPS[key], runIds: rs.map((r) => r.id),
      exitCodes, failedCounts,
      runsWithExitZero: exitCodes.filter((c) => c === 0).length,
      runsWithFailures: rs.filter((r) => r.counts && r.counts.failed > 0).length,
      failedOccurrences: rs.reduce((n, r) => n + ((r.counts && r.counts.failed) || 0), 0),
      errorCodes, failedNames,
      peakConcurrencyPerRun: rs.map((r) => r.overlap ? r.overlap.peakConcurrentFiles : null),
      distinctWorkerPidsPerRun: rs.map((r) => r.overlap ? r.overlap.distinctWorkerPidCount : null),
      distinctDshHomesPerRun: rs.map((r) => (r.environment.actualDistinctDshHomes || []).length),
    };
  }
  return groups;
}

try {
  for (const runId of ORDER) {
    const t0 = Date.now();
    const out = await runOne(runId);
    results.runs.push(out.summaryRecord);
    fs.writeFileSync(path.join(DATA, "run-" + runId + "-record.json"), JSON.stringify(out.detailRecord, null, 2));
    results.meta.status = "in_progress";
    fs.writeFileSync(path.join(DATA, "results.json"), JSON.stringify(results, null, 2));
    console.log("[run] " + runId + " exit=" + out.summaryRecord.exitCode + " failed=" + (out.summaryRecord.counts ? out.summaryRecord.counts.failed : "n/a") + " passed=" + (out.summaryRecord.counts ? out.summaryRecord.counts.passed : "n/a") + " duration=" + (Date.now() - t0) + "ms");
  }
  const gitAfter = gitSnapshot();
  results.meta.gitAfter = gitAfter;
  results.meta.gitUnchanged = JSON.stringify({ ...gitBefore }) === JSON.stringify({ ...gitAfter });
  results.meta.realProfileProbeAfter = realProfileProbe();
  results.meta.realProfileChangedAcrossAllRuns = JSON.stringify(realBefore) !== JSON.stringify(results.meta.realProfileProbeAfter);
  results.meta.endedAtIso = ISO(Date.now());
  results.groups = summarizeGroups();
  results.meta.status = "complete";
  fs.writeFileSync(path.join(DATA, "results.json"), JSON.stringify(results, null, 2));
  console.log("[done] " + results.meta.status + " runs=" + results.runs.length + " gitUnchanged=" + results.meta.gitUnchanged + " realProfileChanged=" + results.meta.realProfileChangedAcrossAllRuns);
} catch (e) {
  results.meta.status = "failed";
  results.meta.error = String(e && e.stack || e);
  try { fs.writeFileSync(path.join(DATA, "results.json"), JSON.stringify(results, null, 2)); } catch {}
  console.error(e);
  process.exitCode = 1;
}
