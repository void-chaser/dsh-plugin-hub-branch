import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const entry = process.argv[2];
assert.match(process.version, /^v26\./);
assert.equal(process.env.DSH_HOME, process.cwd());
assert.deepEqual(Object.keys(process.env).map(s => s.toUpperCase()).sort(), ['DSH_HOME','HOME','SYSTEMROOT','TEMP','TMP','USERPROFILE']);
const net = process.permission.has('net'), child = process.permission.has('child');
assert.equal(net, false);
assert.equal(child, false);
assert.equal(process.permission.has('fs.write', entry), false);
const store = join(process.cwd(), '@wingsky-1', 'dsh-notifier');
const channels = [
  { type: 'browser', id: 'browser', enabled: true, popup: true, sound: false, whenVisible: false },
  { type: 'system', id: 'system', enabled: false, popup: false, sound: false },
];
mkdirSync(store, {recursive: true});
writeFileSync(join(store, 'config.json'), JSON.stringify({channels, notifyTurnEnd: true, historyMaxAgeDays: 7}));
const plugin = await import(pathToFileURL(entry));
const hooks = new Map(), routes = new Map(), warnings = [];
let release;
const approval = 'approval/request', question = 'user-questions/request';
const ctx = {
  settings: {describe: () => []}, logger: {warn: w => warnings.push(w)},
  webServer: {register({path, handler}) { routes.set(path, handler); return () => routes.delete(path); }},
  provide(key) { assert.equal(key, 'wingsky.notifier'); return () => {}; },
  on(name, handler, options) {
    assert.equal(hooks.has(name), false);
    assert.equal(options.global, true);
    if ([approval, question].includes(name)) assert.equal(options.prepend, true);
    hooks.set(name, handler);
    return () => hooks.delete(name);
  },
  effect(setup) { release = setup(); return release; },
};

function get(name) {
  const url = '/api/dsh-notifier/' + name;
  const res = new EventEmitter();
  res.frames = [];
  res.writeHead = status => { res.status = status; };
  res.write = text => { if (text.startsWith('data: ')) res.frames.push(JSON.parse(text.slice(6))); return true; };
  res.destroy = () => { res.destroyed = true; res.emit('close'); };
  const body = Promise.withResolvers();
  res.end = text => body.resolve(JSON.parse(text));
  routes.get(url.split('?')[0])({url, method: 'GET', headers: {host: '127.0.0.1'}, socket: {remoteAddress: '127.0.0.1'}}, res);
  if (name.startsWith('events')) { assert.equal(res.status, 200); return res; }
  return body.promise.then(data => { assert.equal(res.status, 200); assert.equal(data.ok, true); return data; });
}

const make = id => {
  const log = [{type: 'session/title', data: {title: 'old'}}, {type: 'session/title', data: {title: `Task-${id}`}}];
  return {id, session: {id, header: {}, snapshotEvents: () => log}};
};
const A = make('A'), B = make('B');
const ask = (agent, reason) => ({agent, toolName: 'sample', reason, args: {text: 'NOT_PUBLIC'}});
const quiz = (agent, text) => ({agent, questions: [{id: 'q1', question: text}, {id: 'q2', question: 'NOT_PUBLIC'}]});
const emit = (name, ...args) => hooks.get(name)(...args);
const waterfall = [];
function pending(name, request, label) {
  const gate = Promise.withResolvers();
  const row = {label, calls: 0};
  waterfall.push(row);
  const result = emit(name, Object.freeze(request), (...args) => {
    row.calls++;
    assert.deepEqual(args, []);
    return gate.promise;
  });
  assert.equal(row.calls, 1);
  assert.equal(result, gate.promise);
  return async value => {
    gate.resolve(value);
    assert.equal(await result, value);
    row.returnedOriginal = true;
  };
}
const answer = value => ({answers: [{id: 'q1', selected: [value]}]});
const status = (agent, status) => emit('agent/status', {agent, status});
const end = (agent, turn, kind) => emit('session/event', agent.session, {type: 'turn/end', data: {turn, reason: {kind}}});
const stop = agent => emit('agent/turn-stopping', {agent, turn: 1, signal: new AbortController().signal});
const summary = ({kind, title, message}) => JSON.stringify([kind, title, message]);
const report = {node: process.version, net, child, host: 'not run', transport: 'in-memory only'};
try {
  await plugin.apply(ctx);
  report.globalSubscriptions = [...hooks.keys()];
  assert.equal(hooks.size, 7);
  const {effective} = await get('config');
  assert.deepEqual(effective.channels, channels);
  assert.equal(effective.notifyTurnEnd, true);
  const live = get('events');
  assert.equal(live.frames.shift().type, 'hello');
  const frames = live.frames;
  status(A, 'running'); status(B, 'running');
  const a = pending(approval, ask(A, 'RA'), 'approval A');
  const b = pending(approval, ask(B, 'RB'), 'approval B');
  assert.equal(frames.length, 2);
  await b('cancelled'); await a('rejected');
  const drain = () => new Promise(resolve => process.once('beforeExit', () => resolve()));
  if (process.argv[3] === '--read-race') {
    status(A, 'running'); status(B, 'running');
    const a = pending(approval, ask(A, 'RA'), 'approval A');
    const b = pending(approval, ask(B, 'RB'), 'approval B');
    await b('cancelled'); await a('rejected');
    const readers = 4;
    const readsPerReader = 16;
    await Promise.all(Array.from({length: readers}, async () => {
      for (let i = 0; i < readsPerReader; i++) await get('history');
    }));
    await drain();
    const {readFileSync} = await import('node:fs');
    const {records} = await get('history');
    const disk = readFileSync(join(store, 'history.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const owners = rows => rows.map(r => r.message.match(/任务「(Task-[AB])」/)?.[1] ?? null);
    const matched = rows => JSON.stringify(rows.map(summary).sort()) === JSON.stringify(frames.map(summary).sort());
    Object.assign(report, {
      readers, readsPerReader, waterfall, frames: owners(frames), history: owners(records), disk: owners(disk),
      warnings: warnings.map(w => ({historyWrite: w.includes('历史记录写入失败'), code: /\bE[A-Z]+\b/.exec(w)?.[0], rename: w.includes('rename')})),
      complete: matched(records) && matched(disk),
    });
    if (!report.complete) process.exitCode = 1;
  } else {
  const qb = pending(question, quiz(B, 'QB'), 'question B');
  const qa = pending(question, quiz(A, 'QA'), 'question A');
  assert.equal(frames.length, 4);
  await qa(answer('NOT_PUBLIC_A')); await qb(answer('NOT_PUBLIC_B'));
  const mixedA = pending(approval, ask(A, 'RA2'), 'mixed A');
  const mixedB = pending(question, quiz(B, 'QB2'), 'mixed B');
  await mixedB(answer('NOT_PUBLIC_B2')); await mixedA('unavailable');
  const orphan = pending(question, quiz(undefined, 'Q0'), 'no agent');
  await orphan(answer('NOT_PUBLIC_0'));
  const malformed = pending(question, {agent: B, questions: [{id: 'q1'}]}, 'malformed B');
  await malformed(answer('NOT_PUBLIC_3'));
  const badAsk = pending(approval, {agent: A, get toolName() { throw new Error('input'); }}, 'malformed A');
  await badAsk('unavailable');
  assert.equal(frames.length, 7);
  assert.equal(warnings.filter(w => w.includes('宿主事件处理失败')).length, 2);
  stop(A); stop(B); stop(A); stop(B);
  end(A, 1, 'completed'); end(B, 1, 'aborted');
  emit('agent/error', {agent: B, turn: 1, step: 2, error: new Error('failure-B')});
  status(B, 'idle'); status(A, 'idle'); status(A, 'idle');
  assert.equal(frames.length, 11);
  emit('agent/disposed', {agent: A});
  stop(B);
  assert.equal(frames.length, 11);
  status(B, 'running'); end(B, 2, 'completed'); status(B, 'idle');
  assert.equal(warnings.filter(w => w.includes('agent=B kind=aborted')).length, 1);
  assert.equal(warnings.length, 3);
  const expected = [
    ['ask', 'Task-A', '理由：RA'], ['ask', 'Task-B', '理由：RB'],
    ['question', 'Task-B', '问题：QB'], ['question', 'Task-A', '问题：QA'],
    ['ask', 'Task-A', '理由：RA2'], ['question', 'Task-B', '问题：QB2'],
    ['question', null, '问题：Q0'], ['turn-end', 'Task-A'], ['turn-end', 'Task-B'],
    ['error', 'Task-B', '第 1 轮第 2 步：failure-B'], ['done', 'Task-A'], ['done', 'Task-B'],
  ];
  assert.equal(frames.length, expected.length);
  report.observed = frames.map(({kind, message, seq}, i) => {
    const [type, title, line] = expected[i];
    const task = message.match(/任务「([^」]+)」/)?.[1] ?? null;
    assert.deepEqual([seq, kind, task], [i + 1, type, title]);
    assert.equal(message.includes('old'), false);
    if (line) assert.equal(message.split('\n')[1], line);
    if (type === 'ask') assert.match(message, /工具「sample」/);
    return {seq, kind, task, detail: line ? message.split('\n')[1] : undefined};
  });
  const sameA = make('A'), sameB = make('B');
  for (const agent of [sameA, sameB]) agent.session.snapshotEvents().push({type: 'session/title', data: {title: 'same'}});
  const twinA = pending(approval, ask(sameA, 'same reason'), 'same title A');
  const twinB = pending(approval, ask(sameB, 'same reason'), 'same title B');
  await twinB('cancelled'); await twinA('rejected');
  assert.equal(frames.length, 14);
  assert.equal(frames[12].kind, 'ask');
  assert.match(frames[12].message, /任务「same」/);
  report.identicalTitleAndContent = {sameVisibleText: summary(frames[12]) === summary(frames[13]), keys: Object.keys(frames[12])};
  const replay = get('events?since=2');
  assert.equal(replay.frames.shift().type, 'hello');
  assert.deepEqual(replay.frames, frames.slice(2));
  const drain = () => new Promise(resolve => process.once('beforeExit', () => resolve()));
  await drain();
  const {records} = await get('history');
  assert.deepEqual(records.map(summary).sort(), frames.map(summary).sort());
  for (const r of records) assert.deepEqual(r.channels, [{channelId: 'browser', status: 'ok'}]);
  for (const f of frames) assert.equal(f.sound.mode, 'silent');
  assert.doesNotMatch(JSON.stringify([frames, records]), /NOT_PUBLIC/);
  assert.equal(waterfall.every(row => row.calls === 1 && row.returnedOriginal), true);
  Object.assign(report, {waterfall, frames: frames.length, matchingHistory: records.length, replay: replay.frames.length, malformedGuarded: 2, extraDoneOnAbort: false});
  }
} finally {
  release?.();
}
assert.equal(hooks.size, 0);
assert.equal(routes.size, 0);
console.log(JSON.stringify({...report, remainingSubscriptions: hooks.size, remainingRoutes: routes.size}));
