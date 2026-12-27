import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const round = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-2';
const profile = path.join(round, 'temp/dsh-home-a/profiles/verify_rc3_r2_a');
const driver = path.join(profile, 'node_modules/@wingsky-1/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/browser-driver.mjs');
const statePath = path.join(round, 'temp/browser-a-live.state');
const userDataDir = path.join(round, 'temp/browser-profile-a-live');
const hostLog = fs.readFileSync(path.join(round, 'logs/dsh-host-a.log'), 'utf8');
const url = hostLog.match(/dsh web: (https?:\/\/[^\s]+)/)?.[1];
if (!url) throw new Error('Isolated DSH access URL is absent');
const run = (args) => execFileSync(process.execPath, [driver, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

try {
  const launch = JSON.parse(run(['launch', '--state', statePath, '--port', '0', '--user-data-dir', userDataDir, '--json']));
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  state.dshWebUrl = url;
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
  const snapshotRaw = run(['snapshot', '--state', statePath, '--url', 'state', '--json']);
  const consoleRaw = run(['console', '--state', statePath, '--url', 'state', '--wait-ms', '1000', '--json']);
  const screenshotPath = path.join(round, 'screenshots/dsh-web-a.png');
  run(['screenshot', '--state', statePath, '--url', 'state', '--path', screenshotPath, '--json']);
  const snapshot = JSON.parse(snapshotRaw);
  const consoleResult = JSON.parse(consoleRaw);
  console.log(JSON.stringify({
    browser: { chromePath: launch.chromePath, pid: launch.pid, port: launch.port },
    page: snapshot,
    console: consoleResult,
    screenshot: screenshotPath,
  }, null, 2));
} finally {
  if (fs.existsSync(statePath)) {
    try { run(['quit', '--state', statePath, '--json']); } catch {}
  }
}
