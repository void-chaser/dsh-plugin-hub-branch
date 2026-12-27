'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
for (const flag of ['fs.write', 'net', 'child', 'worker', 'addons', 'fs.read']) assert.equal(process.permission?.has(flag), false);
const kit = path.join(__dirname, 'r15a3-20261222-101647/kit');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const manifest = fs.readFileSync(path.join(kit, 'MANIFEST.sha256'));
assert.equal(sha(manifest), '52d0f9edf99bd68d67eb6b468e19188234d2017679ca39be8f19a0d3121a515c');
const files = manifest.toString().trimEnd().split(/\r?\n/);
assert.equal(files.length, 23);
for (const line of files) {
  const [, expected, name] = /^([a-f0-9]{64}) \*([a-zA-Z0-9./_-]+)$/.exec(line);
  const f = path.join(kit, name);
  assert(!name.includes('..') && !path.isAbsolute(name) && fs.realpathSync(f) === f);
  assert.equal(sha(fs.readFileSync(f)), expected);
}
const fixture = path.join(kit, 'selftest/run-selftest.cjs');
const src = fs.readFileSync(fixture, 'utf8').split('// ---------- Test runner ----------');
assert.equal(src.length, 2);
const { buildOrchestrationHarness, E, O, writeManifest } = vm.compileFunction(
  src[0] + '\nreturn { buildOrchestrationHarness, E, O, writeManifest };', ['require', '__dirname'], { filename: fixture },
)(createRequire(fixture), path.dirname(fixture));
const faults = [];
function test(name, ok, details) {
  if (!ok) faults.push(name);
  console.log(ok ? 'MATCH' : 'MISMATCH', name, JSON.stringify(details));
}
async function run(name, options, expected) {
  const h = buildOrchestrationHarness(options);
  const { deps, opts, vfs, actions, outDir } = h;
  assert(deps.syntheticMode && deps.fsOps === vfs && vfs._files instanceof Map);
  for (const f of ['spawn', 'spawnSync', 'stopProcess', 'fetch', 'connectCdp', 'collectLiveIsolation', 'getFreePort', 'isPortListening', 'mkdtemp']) assert.equal(typeof deps[f], 'function');
  delete deps.verifyKitIntegrity;
  delete deps.verifyTgzOnDisk;
  const read = f => JSON.parse(vfs.readFileSync(f, 'utf8'));
  if (name === 'outer-null') {
    const input = opts['isolation-evidence'];
    const ev = read(input);
    vfs.writeFileSync(path.join(path.dirname(input), 'outer-isolation-evidence.json'), 'null');
    ev.outerEvidence.sha256 = sha('null');
    vfs.writeFileSync(input, JSON.stringify(ev));
  }
  const write = vfs.writeFileSync.bind(vfs);
  let injections = 0;
  vfs.writeFileSync = (p, data, ...args) => {
    if (name === 'other-package-lock' && path.basename(p) === 'pnpm-lock.yaml') {
      const sri = /integrity: (sha512-[^,]+)/.exec(data)[1];
      data = ['importers:', '  .:', '    dependencies:', "      '@wingsky-1/dsh-notifier':", '        specifier: 0.2.13', '        version: 0.2.13', '      other:', '        specifier: file:./other.tgz', '        version: file:./other.tgz', 'packages:', "  'other@file:./other.tgz':", `    resolution: {integrity: ${sri}, tarball: file:./other.tgz}`].join('\n');
      injections++;
    }
    if (name === 'no-tool-result' && path.basename(p) === 'mock-llm.jsonl' && data.includes('answer-verification')) {
      data = data.trim().split('\n').map(l => { const e = JSON.parse(l); delete e.rawToolContent; return JSON.stringify(e); }).join('\n') + '\n';
      injections++;
    }
    return write(p, data, ...args);
  };
  const connect = deps.connectCdp;
  let boots = 0;
  deps.connectCdp = async (...args) => {
    const c = await connect(...args);
    const n = ++boots;
    const evalPage = c.evalPage.bind(c);
    c.evalPage = async (fn, ...a) => {
      const res = await evalPage(fn, ...a);
      if (name === 'preseeded' && fn.toString().includes('R15_VERIFIED:') && !injections) { injections++; return true; }
      if (a[0]?.p === '/api/dsh-notifier/history' && Array.isArray(res?.json?.records)) {
        const rows = res.json.records;
        if (name === 'restart-drift' && n === 2 && rows.length) { rows[0].title = 'Changed'; injections++; }
        if (name === 'r14-zh') for (const r of rows) {
          if (r.kind === 'ask' && r.title === 'MultiSessA') {
            r.title = 'DSH：等待审批';
            r.message = '任务「MultiSessA」等待审批（工具「r15_noop_guarded」）\n理由：R15-MULTI-A-REASON\n请到 DSH 界面确认或拒绝';
            injections++;
          }
          if (r.kind === 'question' && r.title === 'MultiSessB') {
            r.title = 'DSH：向你提问';
            r.message = '任务「MultiSessB」需要你回答\n问题：R15-MULTI-B-QUESTION\n请到 DSH 界面回答';
            injections++;
          }
        }
      }
      return res;
    };
    return c;
  };
  const rc = await O.executeRunCommand(opts, deps);
  if (['other-package-lock', 'restart-drift', 'r14-zh', 'no-tool-result', 'preseeded'].includes(name)) assert(injections > 0, name);
  const count = step => actions.filter(a => a.step === step).length;
  const summary = path.join(outDir, 'results-summary.json');
  const result = { rc, installs: count('official-install'), starts: count('host-start'), submit: count('multi-b-submit-answer'), allow: count('multi-allow-once'), probe: actions.filter(a => a.scenario === 'RST-01-post-restart').length,
    failures: vfs.existsSync(summary) ? read(summary).results.filter(r => r.status !== 'PASS').flatMap(r => r.errors).slice(0, 4) : [] };
  test(name, expected(result), result);
  return h;
}
function reviews(h) {
  const { vfs, outDir } = h;
  const read = f => vfs.readFileSync(path.join(outDir, f));
  const write = (f, value) => vfs.writeFileSync(path.join(outDir, f), value);
  const original = new Map(vfs._files);
  function review(name, change, condition) {
    vfs._files.clear();
    for (const [f, buf] of original) vfs._files.set(f, buf);
    const edit = (p, fn) => { const v = JSON.parse(read(p)); fn(v); write(p, JSON.stringify(v)); };
    const obs = (id, fn) => edit('evidence/observations.json', v => fn(v[id]));
    change(edit, obs);
    if (name !== 'clean-synthetic') assert([...original].some(([f, b]) => !vfs._files.get(f).equals(b)), name);
    writeManifest(outDir, 'SHA256SUMS.txt', [], vfs);
    const v = E.verifyResultDirectory(outDir, { fsOps: vfs });
    assert(v.directoryIntegrity.ok, name);
    assert(!v.externalProvenance.ok && v.exitCode !== 0);
    test(name, condition(v), { pass: v.businessEvaluation.counts.PASS, internal: v.internalConsistency.ok, formalExit: v.exitCode, reasons: [...v.internalConsistency.errors, ...v.businessEvaluation.failed.flatMap(x => x.errors)].slice(0, 2) });
  }
  const reject = v => !v.internalConsistency.ok || !v.businessEvaluation.overallPassed;
  review('clean-synthetic', () => {}, v => !reject(v) && v.exitCode === 2);
  review('nonzero-install', edit => edit('evidence/commands-and-exit-codes.json', v => { v.find(x => x.step === 'official-install').exitCode = 1; }), reject);
  review('card-only-stale', (_, obs) => obs('HIST-03', o => { o.channelDom = { matchCount: 1, dotTone: 'ok', statusText: '最近投递成功', failBadgeVisible: false }; }), reject);
  review('disabled-target', (_, obs) => obs('HIST-03', o => { o.savedChannels.find(c => c.type === 'webhook').enabled = false; }), reject);
  review('no-hold-capture', (_, obs) => obs('HIST-01', o => { delete o.pageFetchesAfterHold; }), reject);
  review('unrelated-sse', (_, obs) => obs('HIST-01', o => { Object.assign(o.sseFramesAtSample[0].data, {title:'Other task', body:'Other event', message:'Other event'}); }), reject);
  review('stale-status', (_, obs) => obs('HIST-03', o => { const s = o.statusApi.channels[o.targetChannelId]; s.lastTs = o.t0Ms - 60000; s.lastError = {code:'reasonWebhookRequestFailed'}; }), reject);
  review('dom-before-receiver', (_, obs) => obs('HIST-02', o => { o.archiveObservedRelMs = [400]; o.autoDomVisibleRelMs = [500]; }), reject);
  review('wrong-recovery', (_, obs) => obs('B3-03b', o => { const r = o.pageFetchesAtSample.find(f => f.status === 200 && f.recordsSnapshot)?.recordsSnapshot.at(-1); assert(r); r.title = 'Other task'; }), reject);
  review('missing-marker-times', (_, obs) => obs('MULTI-02', o => { delete o.toolResultReceivedAtMs; delete o.markerEmittedAtMs; }), reject);
  review('different-call', (_, obs) => obs('MULTI-02', o => { o.questionCallId = 'other-call'; }), reject);
  review('one-shot-reused', () => { const buf = read('screenshots/HIST-01-auto.png'); for (const f of JSON.parse(read('meta.json')).screenshots) write(f, buf); }, reject);
  review('one-port-only', edit => edit('evidence/cleanup.json', c => { assert.equal(c.portChecks.length, 4); c.portChecks.length = 1; }), reject);
  review('contradictory-matrix', () => write('matrix.tsv', read('matrix.tsv').toString().replace('HIST-01\tPASS', 'HIST-01\tBLOCKED\tmissing\nHIST-01\tPASS')), reject);
}
(async () => {
  const h = await run('control', {}, r => r.rc === 0 && r.starts === 2 && r.probe === 1);
  await run('isolation-control', {failPreStartLive:true}, r => r.rc === 3 && !r.installs);
  await run('restart-control', {corruptConfigAfterRestart:true}, r => r.rc === 2 && !r.probe);
  await run('outer-null', {}, r => r.rc === 3 && !r.installs);
  await run('other-package-lock', {}, r => !r.starts && r.rc === 2);
  await run('restart-drift', {}, r => !r.probe && r.rc !== 0);
  await run('forced-stop', {forceKillOnRestart:true}, r => r.starts === 1 && !r.probe && r.rc !== 0);
  await run('preseeded', {}, r => !r.submit && !r.allow && r.rc !== 0);
  await run('no-tool-result', {}, r => !r.allow && r.rc !== 0);
  await run('r14-zh', {}, r => r.rc === 0);
  reviews(h);
  console.log('unexpected outcomes:', faults.length, faults.join(' '));
  if (faults.length) process.exitCode = 1;
})().catch(err => { console.error(err); process.exitCode = 2; });
