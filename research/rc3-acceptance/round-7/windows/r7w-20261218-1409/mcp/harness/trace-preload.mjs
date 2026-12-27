// R7 MCP 2x2 harness-only preload: records process lifetimes and node:fs/promises rename() calls whose destination basename is 'version'.
// Loaded via NODE_OPTIONS=--import for formal matrix runs only. Does not modify product or test source.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';

const ev = process.env.MCP_HARNESS_EVIDENCE_DIR;
if (ev) {
  const pid = process.pid;
  const now = () => Date.now();
  const iso = (t) => new Date(t).toISOString();
  const procDir = path.join(ev, 'proc');
  const traceDir = path.join(ev, 'trace');
  fs.mkdirSync(procDir, { recursive: true });
  fs.mkdirSync(traceDir, { recursive: true });
  const argv1 = process.argv[1] ?? '';
  const norm = argv1.replaceAll('\\', '/');
  const role = norm.endsWith('/vitest/vitest.mjs') ? 'vitest-main' : /\/workers\/(forks|threads)\.js$/.test(norm) ? 'vitest-worker' : 'other';
  const procFile = path.join(procDir, pid + '.json');
  const procRecord = { pid, ppid: process.ppid, role, argv1, execArgv: process.execArgv, nodeOptions: process.env.NODE_OPTIONS ?? null, startTs: now(), startIso: iso(now()), dshHomeAtStart: process.env.DSH_HOME ?? null };
  fs.writeFileSync(procFile, JSON.stringify(procRecord, null, 2));
  process.on('exit', (code) => {
    try {
      const endTs = now();
      fs.writeFileSync(procFile, JSON.stringify({ ...procRecord, endTs, endIso: iso(endTs), exitCode: code }, null, 2));
    } catch {}
  });
  if (role === 'vitest-worker') {
    const traceFile = path.join(traceDir, pid + '.jsonl');
    const log = (obj) => { try { fs.appendFileSync(traceFile, JSON.stringify(obj) + '\n'); } catch {} };
    const origRename = fsp.rename;
    if (typeof origRename === 'function' && !globalThis.__r7McpTracePatched) {
      globalThis.__r7McpTracePatched = true;
      fsp.rename = async function r7TracedRename(from, to) {
        const watched = path.basename(String(to)) === 'version';
        const t0 = now();
        if (watched) log({ ev: 'rename-start', pid, from: String(from), to: String(to), t: t0, iso: iso(t0) });
        try {
          const result = await origRename.call(this, from, to);
          if (watched) { const t1 = now(); log({ ev: 'rename-ok', pid, from: String(from), to: String(to), t: t1, iso: iso(t1), durMs: t1 - t0 }); }
          return result;
        } catch (err) {
          if (watched) { const t1 = now(); log({ ev: 'rename-error', pid, from: String(from), to: String(to), t: t1, iso: iso(t1), durMs: t1 - t0, code: err?.code ?? null, errno: err?.errno ?? null, message: String(err?.message ?? err) }); }
          throw err;
        }
      };
      try { syncBuiltinESMExports(); } catch {}
    }
  }
}
