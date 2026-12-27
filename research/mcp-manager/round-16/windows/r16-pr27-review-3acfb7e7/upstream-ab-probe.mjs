import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const lib = pathToFileURL('WORKSPACE/dsh-plugin-hub/main/worktrees/upstream-r16-verify/packages/dsh-mcp-manager/lib/index.js');
const source = await fs.readFile(lib);
const sha = createHash('sha256').update(source).digest('hex');
assert.equal(sha, '8b12066d90e4f103ebc886ad0c107211c2efa0d69b21b77f1d641637bf878057');

const root = await fs.mkdtemp(join(tmpdir(), 'r16-upstream-ab-'));
process.env.DSH_HOME = join(root, 'profile');
const output = { reviewedCommit: 'd2107796', libSha: sha, root, requests: [], managerRoots: [], result: {} };

try {
  const hooks = registerHooks({
    load(url, context, next) {
      if (url !== lib.href) return next(url, context);
      return {
        format: 'module',
        shortCircuit: true,
        source: source.toString() + '\nexport {McpManager, McpStore, configFile, projectConfigFile};',
      };
    },
  });
  const m = await import(lib.href);
  hooks.deregister();

  const project = join(root, 'project');
  const a = join(root, 'project-a');
  const b = join(root, 'project-b');
  for (const p of [project, a, b]) await fs.mkdir(join(p, '.git'), { recursive: true });
  const files = { global: m.configFile(), project: m.projectConfigFile(project) };
  const reload = async path => {
    const store = new m.McpStore(path);
    await store.load();
    return store;
  };
  const manager = new m.McpManager({ logger: { warn() {}, info() {}, debug() {} } }, await reload(files.global));
  for (const key of ['start', 'ensureMiddlewareServer', 'acceptConnection']) manager[key] = () => {};
  const routes = m.makeRoutes(manager, project);

  async function request(method, path, body = undefined) {
    const text = body === undefined ? '' : JSON.stringify(body);
    const wire = Buffer.from(text);
    const req = {
      method,
      url: path,
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: 'localhost',
        origin: 'http://localhost',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        'content-length': String(wire.length),
      },
      async *[Symbol.asyncIterator]() { if (wire.length) yield wire; },
      on() {},
    };
    const res = {
      text: '',
      writeHead(code) { this.code = code; },
      write(data) { this.text += data; },
      end(data) { this.text += data ?? ''; this.writableEnded = true; },
      on() {},
      setHeader() {},
    };
    const url = new URL(path, 'http://localhost');
    const route = routes.find(r => r.path === url.pathname);
    assert.ok(route, 'missing route ' + url.pathname);
    await route.handler(req, res);
    let parsed;
    try { parsed = res.text ? JSON.parse(res.text) : undefined; } catch { parsed = res.text; }
    output.requests.push({ method, path, body, code: res.code, response: parsed });
    return { code: res.code, body: parsed };
  }

  await manager.setSession(a);
  output.managerRoots.push(manager.projectRoot);
  await manager.add({ name: 'same', command: 'offline-a', enabled: false, transport: 'stdio', cwd: a }, 'project');
  await manager.setSession(b);
  output.managerRoots.push(manager.projectRoot);
  await manager.add({ name: 'same', command: 'offline-b', enabled: false, transport: 'stdio', cwd: b }, 'project');

  await manager.setSession(a);
  output.managerRoots.push(manager.projectRoot);
  const stateFields = Object.fromEntries(
    ['Name', 'Scope', 'Transport', 'Args', 'Cwd', 'Command', 'Url', 'Headers', 'Env', 'Enabled']
      .map(k => ['form' + k, { value: '', dispatchEvent() {} }]),
  );
  const state = {
    ...stateFields,
    API: m.ROUTES,
    currentCwd: a,
    projectRoot: a,
    sessionResolved: true,
    sessionGeneration: 1,
    unknownSessionFrames: 0,
    activeTab: 'quick',
  };
  const actions = { refresh() {}, switchTab() {} };
  const context = {
    window: {
      alert(message) { throw new Error('unexpected alert: ' + message); },
      __ModuleLoader__: { load(pkg) { context.apiExports = pkg.factory(() => ({})); } },
    },
    console: { warn() {} },
    document: { getElementById() { return null; }, querySelector() { return null; } },
    AbortController, Event, setTimeout, clearTimeout,
    async fetch(path, options = {}) {
      const body = options.body ? JSON.parse(options.body) : undefined;
      const result = await request(options.method ?? 'GET', path, body);
      return { ok: result.code >= 200 && result.code < 300, status: result.code, json: async () => result.body };
    },
  };
  const client = await fs.readFile(new URL('client.js', lib), 'utf8');
  runInNewContext(
    client.replace('return module.exports\n', 'return {saveForm, beginEdit, bindSession}\n'),
    context,
  );
  const ui = context.apiExports;
  ui.beginEdit(state, actions, { ...((await reload(m.projectConfigFile(a))).find('same')), scope: 'project', hasSecrets: false });
  state.formScope.value = 'global';

  // Simulate the stale page session and host rebinding to project B.
  await manager.setSession(b);
  output.managerRoots.push(manager.projectRoot);
  ui.bindSession({ sessions: { list: { getSnapshot: () => ({}) } } }, state, actions);
  output.managerRoots.push(manager.projectRoot);
  output.sessionState = {
    resolved: state.sessionResolved,
    generation: state.sessionGeneration,
    editingGeneration: state.editingGeneration,
    formCwd: state.formCwd.value,
  };
  await ui.saveForm(state, actions);

  const readCommand = async path => (await reload(path)).find('same')?.command ?? null;
  output.result = {
    projectA: await readCommand(m.projectConfigFile(a)),
    projectB: await readCommand(m.projectConfigFile(b)),
    global: await readCommand(files.global),
  };
  output.interpretation = {
    upstreamActualSave: output.result.projectB === 'offline-b' && output.result.projectA === null ? 'safe' : 'cross-workspace deletion reproduced',
    postCarriesProjectA: output.requests.some(r => r.method === 'POST' && r.body?.cwd === a),
    deleteCarriesProjectA: output.requests.some(r => r.method === 'DELETE' && (r.body?.cwd === a || String(r.path).includes(encodeURIComponent(a)))),
  };
} finally {
  await fs.rm(root, { recursive: true, force: true });
}

console.log(JSON.stringify(output, null, 2));
