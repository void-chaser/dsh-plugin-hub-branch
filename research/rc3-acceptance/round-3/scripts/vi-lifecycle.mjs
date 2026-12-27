
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { R3, NODE, WT, EDGE, PNPM_MJS, delay, cleanLine } from './env.mjs';

const vi = path.join(WT, 'packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs');
const tmp = path.join(R3, 'temp', 'vi-tmp');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });
const shim = path.join(R3, 'scripts', 'shim');
const outFile = path.join(R3, 'logs', 'vi-run2.stdout.log');
const errFile = path.join(R3, 'logs', 'vi-run2.stderr.log');
const ofd = fs.openSync(outFile, 'w'); const efd = fs.openSync(errFile, 'w');
const env = { ...process.env, PATH: shim + path.delimiter + process.env.PATH, TEMP: tmp, TMP: tmp, DSH_VERIFY_CHROME: EDGE, DSH_TELEMETRY_DISABLED: '1' };
const args = [vi, '--port', '0', '--browser', '--no-build', '--audit', '--json', '--evidence-dir', path.join(R3, 'temp', 'vi-evidence'), '--', path.join(WT, 'packages/dsh-notifier')];
const child = spawn(NODE, args, { cwd: R3, env, stdio: ['ignore', ofd, efd] });
let exit = null; let exited = new Promise(res => child.on('close', (code, signal) => { exit = { code, signal }; res(exit); }));
console.log('spawned vi pid', child.pid);
const t0 = Date.now();
while (Date.now() - t0 < 90000) {
  await delay(500);
  if (exit) break;
  const err = fs.existsSync(errFile) ? fs.readFileSync(errFile, 'utf8') : '';
  if (err.includes('就绪断言通过')) break;
}
if (exit) { console.log('exited before ready', JSON.stringify(exit)); console.log(fs.readFileSync(errFile, 'utf8').slice(-2000)); process.exit(1); }
await delay(1500);
const errText = fs.readFileSync(errFile, 'utf8');
console.log('READY after ms', Date.now() - t0);
const homes = fs.existsSync(tmp) ? fs.readdirSync(tmp).filter(n => n.startsWith('dsh-verify-')) : [];
console.log('homes', homes);
const home = homes.map(n => path.join(tmp, n)).find(p => fs.existsSync(path.join(p, 'verdict.json')));
if (!home) { console.log('no verdict home', errText.slice(-1000)); process.exit(1); }
const verdict = JSON.parse(fs.readFileSync(path.join(home, 'verdict.json'), 'utf8'));
console.log('verdict summary', JSON.stringify({ ok: verdict.ok, pid: verdict.pid, port: verdict.port, ready: verdict.ready, cleanup: verdict.cleanup, onboarding: verdict.onboarding && { skip: verdict.onboarding.skip, source: verdict.onboarding.source, version: verdict.onboarding.version }, dsh: verdict.dsh, browser: verdict.browser && { port: verdict.browser.port, state: verdict.browser.state } }).slice(0, 1200));
let bstate = null; try { bstate = JSON.parse(fs.readFileSync(path.join(home, 'browser.state'), 'utf8')); } catch {}
let cdpOk = false; try { const rr = await fetch('http://127.0.0.1:' + bstate.port + '/json/version'); cdpOk = rr.ok; } catch (e) { cdpOk = 'ERR ' + e.message; }
let bpidAlive = false; try { process.kill(bstate.pid, 0); bpidAlive = true; } catch {}
console.log('BROWSER_AFTER_READY', JSON.stringify({ pid: bstate.pid, port: bstate.port, alive: bpidAlive, cdpOk }));
// read verdict at this moment (cleanup running)
// simulate dsh process dying unexpectedly
const k = spawnSync('taskkill', ['/PID', String(verdict.pid), '/T', '/F'], { encoding: 'utf8' });
console.log('taskkill dsh exit', k.status, (k.stdout || '').trim().slice(0, 200));
const timeout = new Promise(res => setTimeout(() => res('timeout'), 60000));
const r = await Promise.race([exited, timeout]);
console.log('vi exit', JSON.stringify(r));
await delay(500);
let stdout = fs.readFileSync(outFile, 'utf8');
let finalVerdict = null; try { finalVerdict = JSON.parse(stdout.trim()); } catch (e) { console.log('stdout not JSON, len', stdout.length, stdout.slice(0, 300)); }
if (finalVerdict) {
  fs.writeFileSync(path.join(R3, 'logs', 'vi-run2-verdict.json'), JSON.stringify({ ...finalVerdict, web: undefined, _webRedacted: true }, null, 1));
  console.log('FINAL_VERDICT', JSON.stringify({ ok: finalVerdict.ok, cleanup: finalVerdict.cleanup, exitReason: finalVerdict.exitReason, exitCode: finalVerdict.exitCode, audit: finalVerdict.audit && { ok: finalVerdict.audit.ok, suspicious: finalVerdict.audit.suspicious && finalVerdict.audit.suspicious.length } }).slice(0, 1000));
}
console.log('home still exists', fs.existsSync(home), 'tmp children after', fs.existsSync(tmp) ? fs.readdirSync(tmp) : []);
const evdir = path.join(R3, 'temp', 'vi-evidence');
console.log('evidence dir', fs.existsSync(evdir) ? fs.readdirSync(evdir).slice(-5) : 'none');
const evNew = fs.existsSync(evdir) ? fs.readdirSync(evdir).filter(n => n.includes(verdict.profile)) : [];
for (const d of evNew) console.log('evidence files', d, fs.readdirSync(path.join(evdir, d)));
console.log('stderr tail');
console.log(errText.split(/\r?\n/).slice(-30).map(cleanLine).join('\n').slice(-4500));
fs.writeFileSync(path.join(R3, 'logs', 'vi-run2-summary.json'), JSON.stringify({ spawnedAt: new Date(t0).toISOString(), readyMs: Date.now() - t0, browserAfterReady: { pid: bstate.pid, alive: bpidAlive, cdpOk }, viExit: exit, homeStillExists: fs.existsSync(home) }, null, 1));
process.exit(0);
