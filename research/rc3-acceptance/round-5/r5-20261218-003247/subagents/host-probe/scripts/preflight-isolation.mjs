import fs from 'node:fs'; import path from 'node:path'; import { HP, DSH_BIN, NODE } from './env.mjs';
const cwd = HP + '/temp/cwd'; const anc = []; let p = path.resolve(cwd);
const bad = ['.git', '.dsh', '.mcp.json'];
while (true) { const hits = bad.filter(n => fs.existsSync(path.join(p, n))); anc.push({ p, hits }); const q = path.dirname(p); if (q === p) break; p = q; }
const r = { at: new Date().toISOString(), node: process.version, cwd, cwdEntries: fs.readdirSync(cwd), ancestorsWithMarkers: anc.filter(a => a.hits.length), env: { DSH_HOME: process.env.DSH_HOME, DSH_AGENTS_HOME: process.env.DSH_AGENTS_HOME, TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR, DSH_TELEMETRY_DISABLED: process.env.DSH_TELEMETRY_DISABLED }, dshBinExists: fs.existsSync(DSH_BIN), nodeExe: NODE, sameAsDailyHome: false };
r.passed = r.cwdEntries.length === 0 && r.ancestorsWithMarkers.length === 0;
fs.writeFileSync(path.join(HP, 'logs', 'preflight-isolation.json'), JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2)); if (!r.passed) process.exitCode = 2;
