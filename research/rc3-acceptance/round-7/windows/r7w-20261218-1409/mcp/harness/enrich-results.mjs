// Post-process R7 MCP matrix evidence (inside RUN\mcp only):
// 1) recover errno/syscall and originating log line from verbose Vitest 'Serialized Error' lines;
// 2) copy replication logs and auxiliary probe evidence for a single discoverable location;
// 3) write combined-summary.json for the two clean polling-off blocks (n=6 per cell).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MCP = path.resolve(HERE, '..');
const now = () => new Date().toISOString();
const sweep = (spans) => { const pts=[]; for (const x of spans) { pts.push([x.startTs,1]); pts.push([x.endTs,-1]); } pts.sort((u,v)=>u[0]-v[0]||u[1]-v[1]); let c=0,m=0; for (const q of pts) { c+=q[1]; if(c>m)m=c; } return m; };
const datasets = ['data', 'data-rep2', 'data-attempt1-polled'];
const enriched = [];
for (const ds of datasets) {
  const p = path.join(MCP, ds, 'results.json');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (ds === 'data-attempt1-polled') {
    const remap = (q) => { if (!q) return q; if (q.includes(path.join(MCP, 'logs', 'attempt1-polled') + path.sep) || q.includes(path.join(MCP, 'data-attempt1-polled') + path.sep)) return q; return q.replace(path.join(MCP, 'logs') + path.sep, path.join(MCP, 'logs', 'attempt1-polled') + path.sep).replace(path.join(MCP, 'data') + path.sep, path.join(MCP, 'data-attempt1-polled') + path.sep); };
    for (const r of j.runs) { r.artifacts.logPath = remap(r.artifacts.logPath); r.artifacts.reportPath = remap(r.artifacts.reportPath); r.artifacts.evidenceDir = remap(r.artifacts.evidenceDir); }
    j.meta.artifactPathRemapNote = 'After archiving the polling-on attempt to data-attempt1-polled and logs/attempt1-polled, artifact paths were remapped to actual archive locations; measurements untouched.';
    const rd = path.join(MCP, 'data-attempt1-polled');
    for (const f of fs.readdirSync(rd)) if (/^run-.*-record\.json$/.test(f)) { const rp = path.join(rd, f); const rec = JSON.parse(fs.readFileSync(rp, 'utf8')); if (rec.artifacts) { rec.artifacts.logPath = remap(rec.artifacts.logPath); rec.artifacts.reportPath = remap(rec.artifacts.reportPath); rec.artifacts.evidenceDir = remap(rec.artifacts.evidenceDir); fs.writeFileSync(rp, JSON.stringify(rec, null, 2)); } }
  }
  let n = 0;
  for (const r of j.runs) {
    for (const ft of r.failedTests || []) {
      const lines = fs.readFileSync(r.artifacts.logPath, 'utf8').split(/\r?\n/);
      const i = lines.findIndex((l) => l.startsWith('Serialized Error: {') && ft.tempPath && l.includes("path: '" + ft.tempPath + "'") && l.includes("dest: '" + ft.targetPath + "'"));
      if (i < 0) throw new Error('No Serialized Error line for ' + r.id + ' ' + ft.fullName);
      const m = lines[i].match(/errno: (-?\d+), code: '([^']+)', syscall: '([^']+)'/);
      if (!m) throw new Error('Cannot parse Serialized Error line for ' + r.id + ': ' + lines[i]);
      ft.errno = Number(m[1]); ft.syscall = m[3]; ft.codeFromSerializedLog = m[2];
      ft.serializedErrorLogLine = i + 1; n++;
    }
    {
      const rep = JSON.parse(fs.readFileSync(r.artifacts.reportPath, 'utf8'));
      const spans = (rep.testResults || []).map((tr) => ({ fileId: path.basename(String(tr.name)).replace(/\.test\.ts$/, ''), startTs: tr.startTime, endTs: tr.endTime, durationMs: tr.endTime - tr.startTime })).sort((u,v)=>u.fileId.localeCompare(v.fileId));
      const pairs = [];
      for (let i=0; i<spans.length; i++) for (let k=i+1; k<spans.length; k++) pairs.push({ a: spans[i].fileId, b: spans[k].fileId, overlapMs: Math.round((Math.min(spans[i].endTs, spans[k].endTs) - Math.max(spans[i].startTs, spans[k].startTs))*1000)/1000 });
      r.reportSuiteSpans = spans; r.reportSuiteSpanPeak = sweep(spans); r.reportSuiteSpanPairs = pairs;
    }
    r.poll.enrichmentNote = 'errno/syscall added by harness/enrich-results.mjs from artifacts.logPath; original fields retained.';
  }
  j.meta.postprocessedIso = now();
  j.meta.postprocessing = { script: path.join(HERE, 'enrich-results.mjs'), enrichedFailedTestRecords: n, note: 'Failed-test errno/syscall extracted from the matching verbose Vitest Serialized Error line; no result values changed.' };
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  enriched.push({ dataset: ds, failedRecordsEnriched: n });
}
for (const f of fs.readdirSync(path.join(MCP, 'logs-rep2'))) {
  if (!f.endsWith('.log')) continue;
  const dst = path.join(MCP, 'logs', f); if (!fs.existsSync(dst)) fs.copyFileSync(path.join(MCP, 'logs-rep2', f), dst);
}
const trialDir = path.join(MCP, 'logs', 'trial-nopoll');
fs.mkdirSync(trialDir, { recursive: true });
for (const f of fs.readdirSync(path.join(MCP, 'logs-nopoll-trial'))) if (f.endsWith('.log')) fs.copyFileSync(path.join(MCP, 'logs-nopoll-trial', f), path.join(trialDir, f));
fs.writeFileSync(path.join(trialDir, 'README.txt'), 'Exploratory follow-up only (not part of clean formal n). Same IDs B-1/D-1 in a separate temp base; polling off; both passed.\n');
const aux = path.join(MCP, 'data', 'aux-probes'); fs.mkdirSync(aux, { recursive: true });
for (const n of [1,2,3,4]) {
  const src = path.join(MCP, '..', 'temp', 'mcp-probe-' + n, 'evidence');
  const dst = path.join(aux, 'probe' + n + '-evidence');
  if (fs.existsSync(src) && !fs.existsSync(dst)) fs.cpSync(src, dst, { recursive: true });
}
const blocks = [JSON.parse(fs.readFileSync(path.join(MCP, 'data', 'results.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(MCP, 'data-rep2', 'results.json'), 'utf8'))];
const runs = blocks.flatMap((b) => b.runs.map((r) => ({ block: b.meta.tag || 'primary', ...r })));
const groups = {};
for (const g of ['A','B','C','D']) {
  const rs = runs.filter((r) => r.group === g);
  const errorCodes = {}; for (const r of rs) for (const ft of r.failedTests || []) errorCodes[ft.errorCode] = (errorCodes[ft.errorCode] || 0) + 1;
  groups[g] = {
    nRuns: rs.length, runIds: rs.map(r => r.id), exitCodes: rs.map(r => r.exitCode), failedCounts: rs.map(r => r.counts.failed), passedCounts: rs.map(r => r.counts.passed), totalTests: rs.reduce((n,r) => n + r.counts.total, 0),
    runsWithFailure: rs.filter(r => r.counts.failed > 0).length, runFailureRate: rs.filter(r => r.counts.failed > 0).length / rs.length,
    failedTestInstances: rs.reduce((n,r) => n + r.counts.failed, 0), errorCodes,
    peakConcurrencyPerRun: rs.map(r => r.overlap.peakConcurrentFiles), distinctWorkerPidsPerRun: rs.map(r => r.overlap.distinctWorkerPidCount), distinctDshHomesPerRun: rs.map(r => r.environment.actualDistinctDshHomes.length),
    allHomeMatchesExpected: rs.every(r => r.environment.homeMatchesExpected), allPathContainmentOk: rs.every(r => r.environment.pathContainmentOk), allAncestorMarkersEmpty: rs.every(r => r.environment.ancestorMarkerHits.length === 0), allPollingDisabled: rs.every(r => r.poll.enabled === false), allRealProfileUnchanged: rs.every(r => r.realProfileChangedDuringRun === false), suiteSpanPeaksPerRun: rs.map(r => r.reportSuiteSpanPeak), 
  };
}
const combined = {
  generatedAtIso: now(), scope: 'Clean formal blocks only: all polling disabled, two balanced blocks of 3 replicates per group, total 24 runs.',
  sources: ['data/results.json (A-1..D-3)', 'data-rep2/results.json (A-4..D-6)'],
  methodology: { perRun: 'Fresh run root; one vitest invocation with exactly the same three test files; group A shared DSH_HOME + maxWorkers=3; B shared + maxWorkers=1 --no-file-parallelism; C setup assigns a distinct DSH_HOME per test file + maxWorkers=3; D per-file + maxWorkers=1 --no-file-parallelism.', noPolling: true, githubTokens: 'GH_TOKEN and GITHUB_TOKEN set to empty strings for child vitest.', perFileHomeAssignment: 'C/D: harness setupFiles sets DSH_HOME to <runRoot>\\homes\\<fileId> before import; sentinel unassigned directory had no entries.' },
  groups, runs: runs.map(r => ({ id: r.id, block: r.block, group: r.group, replicate: r.replicate, startedAtIso: r.startedAtIso, endedAtIso: r.endedAtIso, durationMs: r.durationMs, exitCode: r.exitCode, counts: r.counts, failedTests: r.failedTests, overlap: r.overlap, runRoot: r.environment.runRoot, actualDistinctDshHomes: r.environment.actualDistinctDshHomes, dshAgentsHome: r.environment.dshAgentsHome, temp: r.environment.temp, childInitialDshHome: r.environment.childInitialDshHome, homeMatchesExpected: r.environment.homeMatchesExpected, pathContainmentOk: r.environment.pathContainmentOk, ancestorMarkerHits: r.environment.ancestorMarkerHits, gateFiles: r.environment.gateFiles, reportSuiteSpans: r.reportSuiteSpans, reportSuiteSpanPeak: r.reportSuiteSpanPeak, reportSuiteSpanPairs: r.reportSuiteSpanPairs, realProfileChangedDuringRun: r.realProfileChangedDuringRun, pollEnabled: r.poll.enabled, logPath: r.artifacts.logPath, reportPath: r.artifacts.reportPath }))
};
fs.writeFileSync(path.join(MCP, 'data', 'combined-summary.json'), JSON.stringify(combined, null, 2));
console.log(JSON.stringify({enriched, groups: Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{n:v.nRuns,runsWithFailure:v.runsWithFailure,failedTestInstances:v.failedTestInstances,errorCodes:v.errorCodes,peaks:v.peakConcurrencyPerRun,homes:v.distinctDshHomesPerRun,suiteSpanPeaks:v.suiteSpanPeaksPerRun}]))}, null, 2));
