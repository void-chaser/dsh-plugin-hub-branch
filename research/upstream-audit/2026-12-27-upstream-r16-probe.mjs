// Isolated dynamic reproduction of UPSTREAM wingsky-1/dsh-plugin-hub (6e7a4280)
// R16 cross-workspace same-name MCP server migration.
// Uses strictly temporary directory, dummy disabled servers, zero network, zero real user config.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const upstreamBare = join(process.env.TEMP, 'dsh-plugin-hub-upstream-audit-20261227');
function gitShow(path) {
  return execFileSync('git', ['-C', upstreamBare, 'show', `HEAD:${path}`], { encoding: 'utf8' });
}

const upstreamSha = execFileSync('git', ['-C', upstreamBare, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(upstreamSha, '6e7a4280cf3a091ca8af81f79148988c7739f857');

// Extract upstream pure TS source for quick-add.ts, core/api.ts, routes-controllers.ts, manager.ts
const quickAddSrc = gitShow('packages/dsh-mcp-manager/src/client/float/quick-add.ts');
const apiSrc = gitShow('packages/dsh-mcp-manager/src/client/core/api.ts');
const routesCtrlSrc = gitShow('packages/dsh-mcp-manager/src/server/api/routes-controllers.ts');
const managerSrc = gitShow('packages/dsh-mcp-manager/src/server/connection/orchestrator/manager.ts');

// Sanity check: confirm upstream exact code shapes
assert.ok(quickAddSrc.includes('`${state.API.servers}?name=${encodeURIComponent(state.editingName ?? "")}&scope=${state.editing?.scope}`'));
assert.ok(routesCtrlSrc.includes('if (typeof rec.cwd === "string" && rec.cwd !== "") await manager.setSession(rec.cwd);'));
assert.ok(routesCtrlSrc.includes('const root = await manager.rootForRequest(scope, cwd);'));
assert.ok(routesCtrlSrc.includes('await manager.remove(name, scope, scope === SCOPE_PROJECT ? root : cwd);'));
assert.ok(apiSrc.includes('function assertActionSession(state: McpState, scope: string, generation: number)'));
assert.ok(apiSrc.includes('function cwdQueryOf(state: McpState): string'));
assert.ok(managerSrc.includes('cwd !== undefined\n        ? await projectRootForCwd(') || managerSrc.includes('cwd !== undefined\r\n        ? await projectRootForCwd('));

const root = await fs.mkdtemp(join(tmpdir(), 'upstream-r16-probe-'));
try {
  const projA = join(root, 'proj-a');
  const projB = join(root, 'proj-b');
  const projC = join(root, 'proj-c');
  const globalDir = join(root, 'dsh-home');
  for (const d of [projA, projB, projC, globalDir]) {
    await fs.mkdir(d, { recursive: true });
    if (d !== globalDir) await fs.mkdir(join(d, '.git'), { recursive: true });
  }
  const fileOf = (scope, projRoot) =>
    scope === 'global' ? join(globalDir, 'mcp.json') : join(projRoot, '.dsh', 'mcp.json');

  async function readStore(file) {
    try { return JSON.parse(await fs.readFile(file, 'utf8')); }
    catch { return {}; }
  }
  async function writeStore(file, data) {
    await fs.mkdir(join(file, '..'), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data, null, 2));
  }
  async function findProjectRoot(cwd) {
    let cur = resolve(cwd);
    for (let i = 0; i < 6; i++) {
      try {
        await fs.access(join(cur, '.git'));
        return cur;
      } catch {}
      const parent = resolve(cur, '..');
      if (parent === cur) break;
      cur = parent;
    }
    return resolve(cwd);
  }

  const strip = (s) => stripTypeScriptTypes(s)
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, '')
    .replace(/^export\s+/gm, '');

  const quickAddJs = strip(quickAddSrc);
  // Real upstream api.ts stripped (replace only fetch helper import with literal fetch)
  const apiJs = strip(apiSrc);

  async function runScenario({ id, name, initServerA, initServerB, switchHostAfterPost }) {
    for (const f of [fileOf('global'), fileOf('project', projA), fileOf('project', projB), fileOf('project', projC)]) {
      await fs.rm(f, { force: true });
    }
    await writeStore(fileOf('project', projA), { [name]: initServerA });
    await writeStore(fileOf('project', projB), { [name]: initServerB });
    await writeStore(fileOf('global'), {});

    const manager = {
      projectRoot: projB, // host currently bound to B
      async setSession(cwd) {
        this.projectRoot = cwd === '' ? undefined : await findProjectRoot(cwd);
      },
      async rootForRequest(scope, cwd) {
        if (scope !== 'project') return '@global';
        const captured = this.projectRoot;
        const r = cwd !== undefined ? await findProjectRoot(cwd) : captured;
        if (r === undefined) throw new Error('no active project session');
        return r;
      },
      async add(rec, scope) {
        const target = scope === 'global' ? fileOf('global') : fileOf('project', this.projectRoot);
        const data = await readStore(target);
        data[rec.name] = { name: rec.name, transport: rec.transport, command: rec.command, url: rec.url, cwd: rec.cwd, enabled: false };
        await writeStore(target, data);
        return data[rec.name];
      },
      async remove(srvName, scope, cwd) {
        const r = scope === 'project' ? await findProjectRoot(cwd) : undefined;
        const target = scope === 'global' ? fileOf('global') : fileOf('project', r);
        const data = await readStore(target);
        if (!(srvName in data)) throw new Error(`not found: ${srvName} in ${target}`);
        delete data[srvName];
        await writeStore(target, data);
      },
      summary() { return {}; },
      summaryForRoot() { return {}; },
    };

    const routesCtrlJs = strip(routesCtrlSrc);
    const wireLog = [];
    const alerts = [];

    const serverCtx = {
      ROUTES: { servers: '/api/dsh-mcp/servers' },
      ROUTE_FENCE: { servers: { guarded: false } },
      SCOPE_PROJECT: 'project',
      MIDDLEWARE_GLOBAL_ROOT: '@global',
      apiPorts: { get: () => ({ workspace: { normalizeScope: (s) => (s === 'global' ? 'global' : 'project') } }) },
      guardRouteAccess: () => true,
      guardLoopbackMethod: () => true,
      queryParam: (url, k) => {
        const v = url.searchParams.get(k);
        return v === null ? undefined : v;
      },
      requireNameParam: (url, res) => {
        const n = url.searchParams.get('name');
        if (!n) { serverCtx.writeJson(res, 400, { error: 'missing name' }); return undefined; }
        return n;
      },
      readJsonBody: async (req) => (req._rawBody ? JSON.parse(req._rawBody) : undefined),
      writeJson: (res, code, body) => { res.code = code; res.text = JSON.stringify(body); },
      URL,
    };
    const serverHelpers = {
      scopeParam: (url) => (url.searchParams.get('scope') === 'global' ? 'global' : 'project'),
      handleError: (res, err) => { res.code = 400; res.text = JSON.stringify({ error: String(err) }); },
    };
    const buildServersRoute = runInNewContext(`${routesCtrlJs}\nbuildServersRoute`, serverCtx);
    const serversRoute = buildServersRoute(manager, serverHelpers);

    const fields = Object.fromEntries(
      ['Name', 'Scope', 'Transport', 'Args', 'Cwd', 'Command', 'Url', 'Headers', 'Env', 'Enabled']
        .map((k) => [`form${k}`, { value: '', checked: false, dispatchEvent() {} }]),
    );
    const state = {
      ...fields,
      API: { servers: '/api/dsh-mcp/servers' },
      currentCwd: undefined,
      projectRoot: undefined,
      sessionResolved: false,
      sessionGeneration: 2,
      editingName: undefined,
      editingGeneration: undefined,
      editing: undefined,
    };
    const actions = { refresh() {}, switchTab() {} };

    const clientCtx = {
      el: () => ({ appendChild() {}, addEventListener() {}, setAttribute() {} }),
      t: (k, p) => `${k}:${JSON.stringify(p)}`,
      window: { alert: (msg) => alerts.push(msg) },
      document: { getElementById: () => null, querySelector: () => null },
      AbortController,
      Event,
      URL,
      encodeURIComponent,
      setTimeout,
      clearTimeout,
      console: { warn() {} },
      guardLoopbackMethod: () => true,
      fetch: async (path, options = {}) => {
        const before = manager.projectRoot ?? null;
        const req = { url: path, method: options.method ?? 'GET', _rawBody: options.body };
        const res = { code: 0, text: '' };
        await serversRoute.handler(req, res);
        const u = new URL(path, 'http://localhost');
        const body = options.body ? JSON.parse(options.body) : {};
        const label = (p) => p === projA ? 'A' : p === projB ? 'B' : p === projC ? 'C' : p;
        wireLog.push({
          method: req.method,
          url: path,
          bodyCwd: label(body.cwd ?? null),
          queryCwd: label(u.searchParams.get('cwd')),
          hostRootBefore: label(before),
          hostRootAfter: label(manager.projectRoot ?? null),
          status: res.code,
        });
        if (switchHostAfterPost && req.method === 'POST') {
          await manager.setSession(projB);
        }
        return {
          ok: res.code >= 200 && res.code < 300,
          status: res.code,
          json: async () => JSON.parse(res.text),
          text: async () => res.text,
        };
      },
    };
    const clientMod = runInNewContext(`${apiJs}\n${quickAddJs}\n({ beginEdit, saveForm })`, clientCtx);

    // 1. User starts editing Project A's server in gen 1, changes scope to global
    state.sessionResolved = true;
    state.currentCwd = projA;
    state.projectRoot = projA;
    state.sessionGeneration = 1;
    clientMod.beginEdit(state, actions, { ...initServerA, name, scope: 'project', hasSecrets: false });
    state.formScope.value = 'global';

    // 2. Session becomes unknown (gen 2), host is currently bound to Project B
    state.sessionResolved = false;
    state.currentCwd = undefined;
    state.projectRoot = undefined;
    state.sessionGeneration = 2;
    assert.equal(manager.projectRoot, projB);

    // 3. User clicks Save
    await clientMod.saveForm(state, actions);

    const readVal = async (f) => {
      const e = (await readStore(f))[name];
      return e ? (e.command ?? e.url ?? null) : null;
    };
    return {
      id,
      wireLog,
      alerts,
      after: {
        A: await readVal(fileOf('project', projA)),
        B: await readVal(fileOf('project', projB)),
        C: await readVal(fileOf('project', projC)),
        global: await readVal(fileOf('global')),
      },
    };
  }

  const results = [
    await runScenario({
      id: 'case-1-stdio-with-cwd-A',
      name: 'example',
      initServerA: { transport: 'stdio', command: 'offline-a', cwd: projA, enabled: false },
      initServerB: { transport: 'stdio', command: 'offline-b', cwd: projB, enabled: false },
      switchHostAfterPost: false,
    }),
    await runScenario({
      id: 'case-2-stdio-no-cwd',
      name: 'example',
      initServerA: { transport: 'stdio', command: 'offline-a', enabled: false },
      initServerB: { transport: 'stdio', command: 'offline-b', enabled: false },
      switchHostAfterPost: false,
    }),
    await runScenario({
      id: 'case-3-http-no-cwd',
      name: 'example',
      initServerA: { transport: 'streamable-http', url: 'https://a.example.test/mcp', enabled: false },
      initServerB: { transport: 'streamable-http', url: 'https://b.example.test/mcp', enabled: false },
      switchHostAfterPost: false,
    }),
    await runScenario({
      id: 'case-4-cwd-A-but-host-switches-to-B-after-POST',
      name: 'example',
      initServerA: { transport: 'stdio', command: 'offline-a', cwd: projA, enabled: false },
      initServerB: { transport: 'stdio', command: 'offline-b', cwd: projB, enabled: false },
      switchHostAfterPost: true,
    }),
    await runScenario({
      id: 'case-5-stdio-with-cwd-C',
      name: 'example',
      initServerA: { transport: 'stdio', command: 'offline-a', cwd: projC, enabled: false },
      initServerB: { transport: 'stdio', command: 'offline-b', cwd: projB, enabled: false },
      switchHostAfterPost: false,
    }),
  ];

  console.log(JSON.stringify({ upstreamSha, results }, null, 2));
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
