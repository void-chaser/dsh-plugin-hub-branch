import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const [mode, phase] = process.argv.slice(2);
assert.match(mode, /^(settled|early)$/);
assert.match(phase, /^(save|reload)$/);
assert.match(process.version, /^v26\./);
const root = process.cwd();
const entry = resolve('../package/lib/index.js');
for (const capability of ['net', 'child', 'worker', 'addons']) assert.equal(process.permission.has(capability), false);
assert.equal(process.permission.has('fs.write', entry), false);
assert.equal(process.permission.has('fs.read', resolve('..')), false);
const digest = createHash('sha256').update(readFileSync(entry)).digest('hex');
assert.equal(digest, '39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4');
const saving = phase === 'save';
const prior = saving ? null : JSON.parse(readFileSync('observed.json', 'utf8'));
if (prior) assert.match(prior.dir, /^home-[a-zA-Z0-9]{6}$/);
const home = saving ? mkdtempSync(join(root, 'home-')) : join(root, prior.dir);
process.env.DSH_HOME = home;
const file = name => join(home, '@wingsky-1/dsh-notifier', name);
const disk = name => JSON.parse(readFileSync(file(name), 'utf8'));
const { apply } = await import(pathToFileURL(entry));
const routes = new Map();
let dispose;
let warnings = 0;
await apply({
  settings: { describe: () => [] }, logger: { warn() { warnings++; } },
  webServer: { register({path, handler}) { routes.set(path, handler); return () => routes.delete(path); } },
  on: () => () => {}, provide: () => () => {}, effect(start) { dispose = start(); }
});
assert.equal(readFileSync(file('version'), 'utf8').trim(), '0.2.13');
async function request(path, method = 'GET', body, expected = 200) {
  const url = '/api/dsh-notifier/' + path;
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
    url, method, headers: {host: '127.0.0.1'}, socket: {remoteAddress: '127.0.0.1'}
  });
  let status;
  const raw = await new Promise(done => routes.get(url)(req, {writeHead(n) {status = n;}, end: done}));
  assert.equal(status, expected, method + ' ' + path + ' returned ' + status);
  return JSON.parse(raw);
}
const patch = { notifySubagentDone: true, historyMaxAgeDays: 11, channels: [
  {type: 'browser', id: 'browser', enabled: true, popup: true, sound: false, whenVisible: true},
  {type: 'system', id: 'system', enabled: false, popup: false, sound: false}
] };
const initial = await request('config');
let revision = prior?.revision;
let started;
if (saving) {
  assert.deepEqual(initial.user, {});
  assert.deepEqual(await request('history'), {ok:true, records:[]});
  assert.deepEqual(await request('status'), {ok:true, channels:{}});
  const saved = await request('config', 'PUT', {patch, expectedRevision: initial.revision});
  revision = saved.revision;
  assert.ok(Number.isSafeInteger(revision));
  assert.notEqual(revision, initial.revision);
  assert.deepEqual(saved, {ok:true, user:patch, revision});
} else {
  const rejected = await request('config', 'PUT', {patch:{historyMaxAgeDays:1}, expectedRevision:prior.old}, 409);
  assert.equal(rejected.error.code, 'SETTINGS_CONFLICT');
}
const config = await request('config');
assert.equal(config.revision, revision);
assert.deepEqual(config.user, patch);
assert.deepEqual(disk('config.json'), patch);
for (const key of Object.keys(patch)) assert.deepEqual(config.effective[key], patch[key]);
if (saving) {
  started = performance.now();
  assert.deepEqual(await request('test', 'POST', {channelId:'browser'}), {ok:true, sseConnections:0});
  await new Promise(resolve => setTimeout(resolve, mode === 'settled' ? 650 : 150));
  assert.equal(process.permission.has('fs.write', home), true);
}
const {records} = await request('history');
const ts = saving ? records[0]?.ts : prior.ts;
assert.ok(Number.isSafeInteger(ts));
assert.deepEqual(records, [{ts, kind:'test', title:'DSH：测试通知', message:'通知链路工作正常（此通知来自测试按钮）', channels:[{channelId:'browser', status:'ok'}]}]);
assert.deepEqual(disk('history.jsonl'), records[0]);
const {channels} = await request('status');
const lastTs = saving ? channels.browser?.lastTs : prior.lastTs;
assert.ok(Number.isSafeInteger(lastTs));
const expected = {browser:{lastTs, lastStatus:'ok', failStreak:0}};
const persisted = existsSync(file('status.json')) && disk('status.json').browser?.lastStatus === 'ok';
if (persisted) assert.deepEqual(disk('status.json'), expected);
if (saving || persisted) assert.deepEqual(channels, expected);
else assert.deepEqual(channels, {});
dispose();
const elapsedMs = saving ? Math.ceil(performance.now() - started) : undefined;
assert.equal(routes.size, 0);
assert.equal(warnings, 0);
if (saving) {
  if (mode === 'early') assert.ok(elapsedMs < 500 && !persisted, 'missed early-dispose window');
  else assert.ok(persisted);
  writeFileSync('observed.json', JSON.stringify({dir:basename(home), revision, old:initial.revision, ts, lastTs}));
}
console.log(JSON.stringify({mode, phase, node:process.version, revision, stalePut:saving ? undefined : 409, history:records.length, status:channels.browser?.lastStatus ?? null, persisted, elapsedMs, warnings}));
if (!saving && mode === 'settled' && !persisted) process.exitCode = 1;
