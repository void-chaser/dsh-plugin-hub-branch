// R7 MCP 2x2 harness-only vitest setupFiles. NOT product/test source.
// Records per-test-file worker pid + real env paths; in per-file mode assigns DSH_HOME per test file.
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, expect } from 'vitest';

const evidenceDir = process.env.MCP_HARNESS_EVIDENCE_DIR;
const mode = process.env.MCP_HARNESS_HOME_MODE ?? 'shared';
let testPath = '';
try { testPath = String(expect.getState().testPath ?? ''); } catch (e) { testPath = 'ERR:' + String(e); }
const fileId = basename(testPath).replace(/\.test\.ts$/, '') || ('unknown-' + process.pid);
let homeAssigned = null;
if (mode === 'per-file') {
  const homesBase = process.env.MCP_HARNESS_HOMES_BASE;
  if (!homesBase) throw new Error('MCP_HARNESS_HOMES_BASE missing in per-file mode');
  homeAssigned = join(homesBase, fileId);
  mkdirSync(homeAssigned, { recursive: true });
  process.env.DSH_HOME = homeAssigned;
}
const startedAt = Date.now();
const record = {
  fileId, testPath, mode, pid: process.pid, ppid: process.ppid,
  workerId: process.env.VITEST_WORKER_ID ?? null,
  poolId: process.env.VITEST_POOL_ID ?? null,
  dshHome: process.env.DSH_HOME ?? null,
  homeAssigned,
  dshAgentsHome: process.env.DSH_AGENTS_HOME ?? null,
  temp: process.env.TEMP ?? null, tmp: process.env.TMP ?? null, tmpDir: process.env.TMPDIR ?? null,
  userProfileIsolated: process.env.MCP_HARNESS_PROFILE_ISOLATED ?? null,
  ghTokenLen: (process.env.GH_TOKEN ?? '').length,
  githubTokenLen: (process.env.GITHUB_TOKEN ?? '').length,
  startTs: startedAt, startIso: new Date(startedAt).toISOString(),
};
if (evidenceDir) {
  mkdirSync(join(evidenceDir, 'files'), { recursive: true });
  writeFileSync(join(evidenceDir, 'files', fileId + '.start.json'), JSON.stringify(record, null, 2));
}
afterAll(() => {
  const endTs = Date.now();
  if (evidenceDir) {
    writeFileSync(join(evidenceDir, 'files', fileId + '.end.json'), JSON.stringify({ ...record, endTs, endIso: new Date(endTs).toISOString(), durationMs: endTs - startedAt }, null, 2));
  }
});
