'use strict';
// R15-Tools41 compatibility: full runs now perform 24 UI refresh clicks (not 16).
// Every scenario independently audits its actual clicks and the page-role history GETs they trigger.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { EventEmitter } = require('node:events');
for (const f of ['net', 'child', 'addons', 'worker', 'fs.write', 'fs.read']) assert.equal(process.permission?.has(f), false, f);
const dir = path.resolve(__dirname, '..', 'kit');
const hash = b => createHash('sha256').update(b).digest('hex');
const manifest = fs.readFileSync(path.join(dir, 'MANIFEST.sha256'));
// R15-Tools45 closure copy: bind the adapted check to the updated rc.5 kit manifest.
assert.equal(hash(manifest), '751cde94382bebc22e074cab8c2784732a7b462151fe7ee6d627d4303b041248');
const rows = manifest.toString().trimEnd().split(/\r?\n/);
assert.equal(rows.length, 27);
for (const row of rows) {
  const [,digest,name] = /^([a-f0-9]{64}) \*([a-zA-Z0-9./_-]+)$/.exec(row);
  const full = path.join(dir,name);
  assert(!name.includes('..') && !path.isAbsolute(name) && fs.realpathSync(full) === full);
  assert.equal(hash(fs.readFileSync(full)),digest);
}
const fixture = path.join(dir,'selftest/run-selftest.cjs');
const use = createRequire(fixture);
const [setup,runner] = fs.readFileSync(fixture,'utf8').split('// ---------- Test runner ----------');
assert(runner && setup.split('    getLogs: () =>').length === 2);
// Expose the synthetic page and event source, without changing the controller or its decisions.
const withPage = setup.replace('    getLogs: () =>','    page: () => ({doc,win,emitSse}), getLogs: () =>');
const { buildOrchestrationHarness, E, O } = vm.compileFunction(withPage + '\nreturn { buildOrchestrationHarness, E, O };', ['require','__dirname'], {filename: fixture})(use,path.dirname(fixture));
const { MemoryElement } = use('./memory-dom.cjs');
const { isNotifierClientScriptResource } = use('../lib/cdp.cjs');
const { attachResponseLifecycle } = use('../lib/webhook-lifecycle.cjs');
const mismatches = [];
const refreshRules = Object.freeze({
  'control': Object.freeze({ actualClicks: 24, trackedClicks: 24, getsPerTracked: 1 }),
  'disabled-save': Object.freeze({ actualClicks: 0, trackedClicks: 0, getsPerTracked: 0 }),
  'put-500': Object.freeze({ actualClicks: 0, trackedClicks: 0, getsPerTracked: 0 }),
  'not-persisted': Object.freeze({ actualClicks: 0, trackedClicks: 0, getsPerTracked: 0 }),
  'wrong-importer': Object.freeze({ actualClicks: 0, trackedClicks: 0, getsPerTracked: 0 }),
  'effective-disabled': Object.freeze({ actualClicks: 5, trackedClicks: 5, getsPerTracked: 1 }),
  'no-refresh': Object.freeze({ actualClicks: 2, trackedClicks: 1, getsPerTracked: 0 }),
  'r14-ping': Object.freeze({ actualClicks: 24, trackedClicks: 24, getsPerTracked: 1 }),
  'no-page-marker': Object.freeze({ actualClicks: 24, trackedClicks: 24, getsPerTracked: 1 }),
});
function auditRefresh(b, rule) {
  const issues = [];
  const events = Array.isArray(b.refreshEvents) ? b.refreshEvents : [];
  if (b.refresh !== rule.actualClicks) issues.push(`actual Refresh clicks ${b.refresh} != ${rule.actualClicks}`);
  if (events.length !== rule.trackedClicks) issues.push(`tracked Refresh events ${events.length} != ${rule.trackedClicks}`);
  let associatedGets = 0;
  events.forEach((event, index) => {
    const gets = event.gets;
    if (event.addedGetCount !== rule.getsPerTracked) issues.push(`refresh[${index}] added history GETs ${event.addedGetCount} != ${rule.getsPerTracked}`);
    if (gets.length !== rule.getsPerTracked) issues.push(`refresh[${index}] observer GET records ${gets.length} != ${rule.getsPerTracked}`);
    associatedGets += gets.length;
    if (rule.getsPerTracked === 1 && gets.length === 1) {
      const g = gets[0];
      if (g.role !== 'page') issues.push(`refresh[${index}] GET role ${g.role} != page`);
      if (g.method !== 'GET') issues.push(`refresh[${index}] method ${g.method} != GET`);
      if (g.pathname !== '/api/dsh-notifier/history') issues.push(`refresh[${index}] pathname ${g.pathname} != /api/dsh-notifier/history`);
      if (g.status !== 200) issues.push(`refresh[${index}] GET status ${g.status} != 200`);
      if (!Number.isFinite(g.startTs) || !Number.isFinite(g.endTs) || g.startTs !== event.clickAt || g.endTs < g.startTs) issues.push(`refresh[${index}] GET not temporally bound to click`);
      if (!g.snapshotArray || g.snapshotLen !== g.recordCount || !Number.isInteger(g.recordCount) || g.recordCount < 1) issues.push(`refresh[${index}] GET snapshot/count mismatch`);
      if (!/^[a-f0-9]{64}$/.test(g.snapshotSha256 || '')) issues.push(`refresh[${index}] GET snapshot digest missing`);
    }
  });
  if (b.refreshGet !== associatedGets) issues.push(`observed history GETs ${b.refreshGet} != associated GETs ${associatedGets}`);
  if (associatedGets !== rule.trackedClicks * rule.getsPerTracked) issues.push(`associated GET total ${associatedGets} != ${rule.trackedClicks * rule.getsPerTracked}`);
  return {
    ok: issues.length === 0,
    issues,
    expected: { actualClicks: rule.actualClicks, trackedClicks: rule.trackedClicks, getsPerTracked: rule.getsPerTracked },
    actual: { actualClicks: b.refresh, trackedClicks: events.length, refreshGets: b.refreshGet, associatedGets },
    requiredGet: rule.getsPerTracked === 1 ? { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', status: 200, startTsEqualsClickAt: true, snapshotSha256: 'matches canonical recordsSnapshot' } : null,
  };
}
function check(id,ok,facts) {
  console.log(ok ? 'MATCH' : 'MISMATCH', id, JSON.stringify(facts));
  if (!ok) mismatches.push(id);
}
function protocols() {
  const classify = url => isNotifierClientScriptResource('http://127.0.0.1:46100/plugins/'+url,'text/javascript');
  const direct = classify('dsh-notifier/client.js');
  const combo = classify('??@wingsky-1/dsh-notifier/client.js&rev=synthetic');
  const multi = classify('??other/client.js,@wingsky-1/dsh-notifier/client.js&rev=synthetic');
  check('rc4-entry',combo && multi,{direct,combo,multi});
  const req = Object.assign(new EventEmitter(), {complete:true});
  const res = new EventEmitter();
  let t = 0;
  const listener = attachResponseLifecycle(req,res,{now:()=>t});
  req.emit('close');
  const eof = listener.clientClosedAtMs;
  t = 1050;
  res.emit('close');
  t = 3005;
  check('receiver-events',eof === null && listener.clientClosedAtMs === 1050,{eof,earlyClose:listener.clientClosedAtMs,waitEnd:t});
  listener.dispose();
}
async function run(id,opts,expected) {
  const h = buildOrchestrationHarness(opts);
  const {deps, vfs, outDir} = h;
  assert(deps.syntheticMode && deps.fsOps === vfs && vfs._files instanceof Map);
  for (const f of ['spawn','spawnSync','stopProcess','fetch','connectCdp','collectLiveIsolation','getFreePort','isPortListening','mkdtemp']) assert.equal(typeof deps[f],'function');
  delete deps.verifyKitIntegrity;
  delete deps.verifyTgzOnDisk;
  const b = {hosts:0,send:0,refresh:0,refreshGet:0,submit:0,allow:0,hit:0};
  const refreshTrace = [];
  const spawn = deps.spawn;
  deps.spawn = (...args) => { if (args[2].env.R15_MODE === 'host') b.hosts++; return spawn(...args); };
  const write = vfs.writeFileSync.bind(vfs);
  vfs.writeFileSync = (p,bytes,...args) => {
    if (id === 'wrong-importer' && path.basename(p)==='pnpm-lock.yaml') {
      const changed = bytes.replace('  .:\n    dependencies:', '  unrelated:\n    dependencies:');
      assert.notEqual(bytes,changed); b.hit++; bytes = changed;
    }
    return write(p,bytes,...args);
  };
  const act = deps.onAction;
  let current = '';
  deps.onAction = event => {
    act(event);
    if (event.step !== 'click-global-send-test') return;
    current = event.scenario;
    if (id === 'r14-ping' && event.scenario === 'B3-02' && !b.pingScheduled) {
      b.pingScheduled = true;
      deps.clock.scheduleAt(event.atMs + 30000, () => {
        const {emitSse,win} = h.page();
        emitSse({type:'ping'});
        assert.equal(win.__r15Spy.sseFrames.at(-1).data.type,'ping');
        b.hit++;
      });
    }
  };
  const connect = deps.connectCdp;
  deps.connectCdp = async (...args) => {
    const c = await connect(...args);
    const original = c.evalPage.bind(c);
    c.evalPage = async (fn,...a) => {
      const val = await original(fn,...a);
      if (id === 'effective-disabled' && a[0]?.method === 'GET' && a[0].p === '/api/dsh-notifier/config') {
        const target = val.json.effective.channels.find(x=>x.id==='wh-slow');
        if (target) { target.enabled=false; val.text=JSON.stringify(val.json); b.hit++; }
      }
      return val;
    };
    return c;
  };
  const click = MemoryElement.prototype.click;
  MemoryElement.prototype.click = function() {
    const label = this.innerText;
    if (label === '发送测试') {
      b.send++;
      if (current === 'HIST-02') b.slowClicks=(b.slowClicks||0)+1;
    }
    if (label === '允许一次') b.allow++;
    if (label === '提交') b.submit++;
    if (label === '刷新') {
      b.refresh++;
      const allFetches = () => h.page().win.__r15Spy.fetches;
      const isHistoryGet = f => f.role==='page' && f.method==='GET' && f.pathname==='/api/dsh-notifier/history';
      const reads = () => allFetches().filter(isHistoryGet).length;
      const before = reads();
      const existing = new Set(allFetches());
      const clickAt = deps.clock.now();
      if (id === 'no-refresh') { assert(this._listeners.delete('click')); b.hit++; }
      click.call(this);
      // The observer pushes the GET record synchronously when the click calls fetch; its
      // reference is mutated in place once the response completes. Retain that reference
      // so baseline/preflight GETs remain auditable even after the orchestrator clears the spy.
      const added = allFetches().filter(f => !existing.has(f) && isHistoryGet(f));
      b.refreshGet += reads()-before;
      refreshTrace.push({clickAt, addedCount:added.length, records:added});
      return;
    }
    click.call(this);
    if (label === '提交' && id === 'no-page-marker') {
      const text = this.ownerDocument.querySelector('.chat-messages');
      assert(text.innerText.includes('R15_VERIFIED:'));
      text.innerText = 'MultiSessB'; b.hit++;
    }
  };
  try { b.rc = await O.executeRunCommand(h.opts,deps); }
  finally { MemoryElement.prototype.click = click; }
  const read = f=>JSON.parse(vfs.readFileSync(path.join(outDir,f),'utf8'));
  const canonical = v => JSON.stringify(v);
  const factOf = g => ({
    role:g.role,method:g.method,pathname:g.pathname,startTs:g.startTs,endTs:g.endTs,status:g.status,
    recordCount:g.recordCount,snapshotArray:Array.isArray(g.recordsSnapshot),
    snapshotLen:Array.isArray(g.recordsSnapshot)?g.recordsSnapshot.length:null,
    snapshotSha256:Array.isArray(g.recordsSnapshot)?hash(canonical(g.recordsSnapshot)):null,
  });
  b.refreshEvents = refreshTrace.map(e=>({clickAt:e.clickAt,addedGetCount:e.addedCount,gets:e.records.map(factOf)}));
  b.stage = read('meta.json').abortedStage;
  const summary = read('results-summary.json');
  b.pass = summary.counts.PASS;
  b.failures = summary.results.filter(r=>r.status!=='PASS').map(r=>[r.id,r.errors[0]]).slice(0,2);
  if (['r14-ping','wrong-importer','effective-disabled','no-refresh','no-page-marker'].includes(id)) assert(b.hit>0,id);
  if (b.rc===0) {
    const audit = E.verifyResultDirectory(outDir,{fsOps:vfs});
    assert(audit.directoryIntegrity.ok && !audit.externalProvenance.ok && audit.exitCode !== 0);
    b.internal = audit.internalConsistency.ok;
    b.formalExit = audit.exitCode;
  }
  b.refreshAudit = auditRefresh(b, refreshRules[id]);
  check(id, expected(b) && b.refreshAudit.ok, b);
}
(async()=>{
  protocols();
  const ok = b=>b.rc===0 && b.pass===16 && b.internal && b.formalExit===2;
  const normalClicks = b=>b.hosts===2 && b.send===17 && b.refresh===24 && b.refreshGet===24 && b.submit===1 && b.allow===1 && b.slowClicks===1;
  const cfgBlocked = b=>b.rc===2 && b.stage==='cfg-01-off-save-gate' && b.hosts===1 && b.send===0 && b.refresh===0 && b.refreshGet===0 && b.submit===0 && b.allow===0;
  await run('control',{},b=>ok(b) && normalClicks(b));
  await run('disabled-save',{cfgSaveDisabled:true},cfgBlocked);
  await run('put-500',{cfgSaveHttpStatus:500},cfgBlocked);
  await run('not-persisted',{cfgSaveIgnorePersist:true},cfgBlocked);
  await run('wrong-importer',{},b=>b.hosts===0 && b.rc===2 && b.stage==='pre-launch-install-audit' && b.send===0 && b.refresh===0 && b.refreshGet===0 && b.submit===0 && b.allow===0);
  await run('effective-disabled',{},b=>!b.slowClicks && b.rc!==0 && b.hosts===1 && b.send===3 && b.refresh===5 && b.refreshGet===5 && b.submit===0 && b.allow===0);
  await run('no-refresh',{},b=>b.hosts===1 && b.send===2 && b.refresh===2 && b.refreshGet===0 && b.submit===0 && b.allow===0 && b.rc!==0);
  await run('r14-ping',{},b=>ok(b) && normalClicks(b) && b.pingScheduled===true);
  await run('no-page-marker',{},b=>b.submit===1 && !b.allow && b.hosts===1 && b.send===16 && b.refresh===24 && b.refreshGet===24 && b.slowClicks===1 && b.rc!==0);
  console.log('unexpected outcomes:',mismatches.length,mismatches.join(' '));
  if (mismatches.length) process.exitCode=1;
})().catch(err=>{console.error(err); process.exitCode=2;});
