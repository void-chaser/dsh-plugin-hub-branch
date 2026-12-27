import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const run = process.argv[2];
const out = {};
const pathSeg = (p) => p.split(/[\\/]+/).filter(Boolean);
function ancestorCheck(p) { const segs = pathSeg(path.resolve(p)); return { path: p, hasDotGit: segs.includes('.git'), hasDotDsh: segs.includes('.dsh'), hasMcpJson: segs.includes('.mcp.json') }; }
out.node = process.version; out.execPath = process.execPath;
out.platform = process.platform; out.arch = process.arch;
out.env = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR, DSH_HOME: process.env.DSH_HOME, DSH_AGENTS_HOME: process.env.DSH_AGENTS_HOME, DSH_TELEMETRY_DISABLED: process.env.DSH_TELEMETRY_DISABLED };
out.cwd = process.cwd();
out.tempAncestors = [process.env.TEMP, process.env.TMP, process.env.TMPDIR].map(ancestorCheck);
out.tempDistinctFromDefault = path.resolve(process.env.TEMP || '') !== path.resolve('USER_HOME/AppData/Local/Temp');
out.dshHomeIsolated = !path.resolve(process.env.DSH_HOME || '').startsWith('USER_HOME/.dsh');
for (const cmdfile of ['node','pnpm','dsh']) { try { out[cmdfile+'Path'] = execFileSync('where.exe', [cmdfile], {encoding:'utf8'}).trim().split(/\r?\n/); } catch (e) { out[cmdfile+'Path'] = 'ERR '+e.message; } }
for (const [k, cmd, args] of [['node','node',['--version']],['pnpm','pnpm',['--version']],['dsh','dsh',['--version']]]) { try { out[k+'Version'] = execFileSync(cmd, args, {encoding:'utf8', shell: process.platform==='win32' && k!=='node'}).trim(); } catch(e) { out[k+'Version']='ERR '+(e.stdout||'')+(e.stderr||'')+e.message; } }
fs.writeFileSync(path.join(run,'logs','env-preflight.json'), JSON.stringify(out,null,2));
console.log(JSON.stringify(out,null,2));
const ok = out.tempAncestors.every(x => !x.hasDotGit && !x.hasDotDsh && !x.hasMcpJson);
console.log('ANCESTOR_OK='+ok); process.exitCode = ok ? 0 : 2;
