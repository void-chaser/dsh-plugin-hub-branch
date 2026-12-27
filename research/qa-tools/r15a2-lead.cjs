'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
for (const flag of ['fs.write', 'net', 'child', 'worker', 'addons', 'fs.read']) {
  assert.equal(process.permission?.has(flag), false, 'Use --permission with scoped read grants only');
}
const root = path.join(__dirname, 'r16q1-20261222-085346/notifier');
const history = path.join(__dirname, '../notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json');
const sink = path.join(root, 'evidence/independent-tests-r2');
const testPath = path.join(root, 'tests/run-tests.cjs');
const summary = path.join(sink, 'summary.json');
const read = fs.readFileSync.bind(fs);
function checked(file, hash) {
  const content = read(file);
  assert.equal(crypto.createHash('sha256').update(content).digest('hex'), hash, file);
  return content.toString('utf8');
}
checked(testPath, 'ce0f6d99dc54b3cc730a2d6e3e39a8ede0a3b1a314a6aea858da58233768fcb1');
checked(path.join(root,'tests/support.cjs'), 'ae5423d27644fc5d859bba79458549e5f14e20c30607808b1615434e9edc4bd6');
const archive = JSON.parse(checked(summary, 'dd2169eedeca834a773fd5629b20778a8160fde96fc4ec1e3e0967f7a4ba1add'));
const original = JSON.parse(checked(history, 'bb9d31503084dec9d1adfdfece5ec2bf9d051f377666e337c87b80cdb866535a'));
const manifest = checked(path.join(root, 'kit/MANIFEST.sha256'), 'ff9ace96efcc0055cdcfcb0074e3587a7dd6342fc86bae2e1e58fc78a9ffe140');
for (const line of manifest.trimEnd().split(/\r?\n/)) {
  const [, hash, rel] = /^([a-f0-9]{64}) \*([A-Za-z0-9_./-]+)$/.exec(line);
  assert(!rel.includes('..') && !path.isAbsolute(rel));
  checked(path.join(root, 'kit', rel), hash);
}
const S = require(path.join(root, 'tests/support.cjs'));
const cli = require(path.join(root, 'kit/run-r16.cjs'));
assert.equal(cli.main(['check']).code, 0);
const mem = new Map();
function virtual(p) {
  const name = path.resolve(p);
  assert(name === sink || name.startsWith(sink + path.sep), name);
  return name;
}
// The upstream suite removes its evidence root at startup. No write or delete reaches disk.
fs.rmSync = p => { mem.delete(virtual(p)); };
fs.mkdirSync = p => { mem.set(virtual(p), null); };
fs.writeFileSync = (p, data) => { mem.set(virtual(p), Buffer.from(data)); };
fs.existsSync = p => mem.has(virtual(p));
fs.lstatSync = p => {
  const key = virtual(p);
  if (!mem.has(key) && ![...mem.keys()].some(k => k.startsWith(key + path.sep))) throw new Error('absent');
  const buf = mem.get(key);
  return {isSymbolicLink: () => false, isFile: () => !!buf, size: buf?.length ?? 0};
};
fs.readFileSync = (p, enc) => {
  if (p === testPath) return read(p, enc);
  const data = mem.get(virtual(p));
  assert(Buffer.isBuffer(data), p);
  return enc ? data.toString(enc) : data;
};
const log = console.log;
try {
  console.log = (...args) => { if (args[0] === 'completed') log(...args); };
  require(testPath);
} finally { console.log = log; }
const rows = JSON.parse(mem.get(summary)).rows;
assert.equal(rows.length, 37);
assert.deepEqual(rows, archive.rows);
assert(!rows.some(r => r.observed.harnessError));
log('37/37 archived rows matched; separate T02b assertion returned');
const keyset = S.keys();
const trust = path.join(sink, 'review-trust.json');
fs.writeFileSync(trust, JSON.stringify(keyset.trust));
const dir = path.join(sink, 'review');
const raw = S.fixtureEvents(keyset);
const faults = [];
function probe(label, id, expect, change = () => {}) {
  const events = structuredClone(raw);
  const all = type => events.filter(([t,p]) => t === type && p.testId === id).map(x => x[1]);
  const one = type => all(type)[0];
  const hist = all('server.history');
  const fin = hist[1].records;
  change({events, all, one, hist, fin, rec:fin.at(-1), views:all('browser.historyView')});
  S.writeBundle(dir, events, {observer:keyset.observer});
  const out = cli.main(['verify-results', dir, '--trust', trust]);
  const v = JSON.parse(out.body);
  const result = v.results.find(r => r.id === id);
  assert(v.derivedEvidence.actionsChecked && v.derivedEvidence.cleanup.ok);
  assert.equal(out.code, v.exitCode);
  assert.notEqual(v.overall.status, 'PASS');
  const mismatch = expect === 'reject' ? result.status === 'PASS' : result.status !== expect;
  if (mismatch) faults.push(label);
  log(label,id,'expected',expect,'got',result.status,result.code,'overall',v.overall.code,'exit',out.code);
}
probe('fixture-control','HIST-01','PASS');
probe('known-non-silent','HIST-01','FAIL',({one}) => { one('browser.notification').silent = false; });
probe('known-unrelated-second-row','B3-01','FAIL',({views}) => { for (const v of views) v.cards[1].title = 'Unrelated'; });
probe('known-false-visible-webhook','HIST-02','FAIL',({views}) => { for (const v of views) v.cards[0].channels[1].status = 'failed'; });
probe('known-missing-receiver-times','B3-02','reject',({all}) => { for (const r of all('receiver.event')) delete r.event.elapsedMs; });
for (const id of ['B3-03a','B3-03b']) probe('no-page-post',id,'reject',({events}) => {
  const i = events.findIndex(([t,p]) => t === 'browser.fetch' && p.testId === id && p.method === 'POST');
  assert(i >= 0); events.splice(i,1);
});
probe('first-recovery-still-old','B3-03b','reject',({events,hist}) => {
  const i = events.findIndex(([t,p]) => t === 'browser.fetch' && p.testId === 'B3-03b' && p.method === 'GET' && p.status === 200);
  const get = events[i][1];
  events.splice(i,0,['browser.fetch',{...get, startMs:get.startMs, endMs:get.endMs, recordsSnapshot:hist[0].records}]);
  get.startMs += 400; get.endMs += 400;
});
function setWindow({one,views}) {
  const w = one('browser.quietWindow'), end = one('browser.fetch').endMs;
  w.openedAt=end+18000; w.closedAt=w.openedAt+w.quietHoldMs;
  views[0].atMs=w.openedAt; views[1].atMs=w.closedAt+100;
  return end;
}
probe('correct-window','HIST-01','PASS',setWindow);
probe('late-status-read','HIST-01','reject',facts => {
  const end=setWindow(facts);
  facts.events.push(['browser.fetch',{testId:'HIST-01',role:'page',method:'GET',pathname:'/api/dsh-notifier/status',startMs:end+19000,endMs:end+19020,status:200,error:null}]);
});
probe('unrelated-notification','HIST-01','reject',({one}) => { one('browser.notification').title = 'Different session'; one('browser.notification').body = 'Unrelated approval'; });
probe('response-before-click','HIST-02','reject',({all}) => { for(const {event} of all('receiver.event')) {event.arrivedAtMs -= 4000; if (event.respondedAtMs) event.respondedAtMs -= 4000;} });
probe('wrong-visible-failure-reason','HIST-03','reject',({views}) => { for(const v of views) v.cards[0].channels[1].reason = 'Webhook 请求失败（网络或超时）'; });
probe('second-500-after-final-history','B3-01','reject',({all,hist}) => {
  const last = all('receiver.event').at(-1).event;
  last.respondedAtMs = hist[1].atMs + 1500; last.elapsedMs = last.respondedAtMs - last.arrivedAtMs;
});
for (const [i,id] of [[2,'HIST-03'],[3,'HIST-04']]) probe('R12-structured-channels',id,'PASS',({rec}) => {
  const observed=original.cases[i]; assert.equal(observed.serverChannels[1].channelId, rec.channels[1].channelId);
  rec.channels = observed.serverChannels;
});
probe('localized-timeout','HIST-04','PASS',({rec}) => {
  const text=original.cases[3].autoDom.text[0].split('\n').find(s => s.startsWith('Webhook 请求失败'));
  assert.equal(text,'Webhook 请求失败（网络或超时）'); rec.channels[1].reason=text;
});
probe('bounded-history-200','HIST-01','PASS',({hist,views,rec}) => {
  const base = Array.from({length:200}, (_,i) => S.record(1700000000000+i*1000,'Old-'+i,[{channelId:'browser',status:'ok'}]));
  hist[0].records=base; hist[1].records=[...base.slice(1),rec];
  for(const v of views) v.cards = S.cards(hist[1].records);
});
log('fixture dimensions', {statusReads:raw.filter(([t,p])=>t==='browser.fetch' && p.pathname.endsWith('/status')).length, quietWindows:raw.filter(([t])=>t==='browser.quietWindow').length, shots:raw.filter(([t])=>t==='artifact.screenshot').length});
log('mismatches',faults.length, faults.join(', '));
if (faults.length) process.exitCode=1;
