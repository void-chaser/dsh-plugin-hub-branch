'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');

for (const scope of ['net', 'fs.write', 'child', 'worker', 'addons', 'fs.read']) {
  assert.equal(process.permission?.has(scope), false);
}
const dir = path.join(__dirname, 'r16m2-20261222-103555', 'repro');
function verified(name, expected) {
  const file = path.join(dir, name);
  assert.equal(fs.realpathSync(file), file);
  const bytes = fs.readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  return bytes.toString('utf8');
}
const source = verified('r16m2-import-contract.mjs', '63cb5304fb258237a3bef3774ac69225957745b86e6b90e5ac2aea8a7eca45c3');
const fixtures = JSON.parse(verified('fixtures.json', '064f38d57bfb4f0c57e4d33a08bd42402c36b8403249099b66b9ccb4c7a7d17b'));
const segment = source.slice(source.indexOf('const preview ='), source.indexOf('function evalDirect('));
const compare = vm.compileFunction(segment + '\nreturn compare;', ['assert'])(assert);
const get = id => fixtures.cases.find(t => t.id === id).expect.target;
const results = [];
function check(id, expected, actual, want) {
  const observed = compare(expected, actual).length === 0;
  results.push({ id, want, observed, matched: want === observed });
}
for (const [id, name] of [['route.refuse.enabled_false_requires_prompt', 'demo'], ['route.refuse.later_enabled_false_requires_prompt', 'second']]) {
  const e = get(id);
  const valid = { status: 400, error: `server ${name} enabled:false`, imported: null, skipped: null, events: [{ op: 'setSession', cwd: '$projectA' }, { op: 'projectStore' }] };
  check(`correct-rejection-${name}`, e, valid, true);
  check(`wrong-diagnostic-${name}`, e, { ...valid, error: 'unsupported entry' }, false);
  check(`instead-200-${name}`, e, { ...valid, status: 200 }, false);
  check(`nonzero-write-intent-${name}`, e, { ...valid, events: [...valid.events, { op: 'add', scope: 'project', name: 'first' }] }, false);
}
const direct = get('direct.bare.dual_formats');
check('dual-good', direct, structuredClone(direct), true);
const extra = structuredClone(direct);
extra.normalize.servers[1].sourceEnv = ['synthetic'];
check('not-dropped-sourceEnv', direct, extra, false);
const changed = structuredClone(direct);
changed.normalize.servers[1].url = 'different';
check('wrong-url', direct, changed, false);
const route = get('route.dual.bare.project');
const retained = structuredClone(route);
retained.events.find(x => x.op === 'add' && x.name === 'aa-remote').normalize.config.sourceEnv = ['synthetic'];
check('route-not-dropped-sourceEnv', route, retained, false);
const missing = structuredClone(route);
missing.events.pop();
check('missing-summary', route, missing, false);
assert.equal(new Set(results.map(r => r.id)).size, 13);
const mismatches = results.filter(r => !r.matched).length;
console.log(JSON.stringify({ results, mismatches }, null, 2));
if (mismatches) process.exitCode = 1;
