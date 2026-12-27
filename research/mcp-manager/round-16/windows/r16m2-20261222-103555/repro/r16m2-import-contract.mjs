// R16-M2 offline behavior assertions. Read-only research harness; not a product test.
// Run through run-modes.ps1: it allows reads only for this script, fixtures.json and the verified built entry.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const batch = resolvePath(here, "..");
const libPath = resolvePath("WORKSPACE/dsh-plugin-hub/worktrees/r16-mcp-import/packages/dsh-mcp-manager/lib/index.js");
const fixturesPath = join(here, "fixtures.json");
const args = process.argv.slice(2);
const modeIndex = args.indexOf("--mode");
const mode = modeIndex >= 0 ? args[modeIndex + 1] : "";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const preview = (v) => {
  const text = JSON.stringify(v);
  return text === undefined ? "undefined" : text.length > 360 ? `${text.slice(0, 360)}...` : text;
};

// Project actual onto the fields the fixed expectation declares; node:assert/strict
// then compares primitives and array order exactly. errorIncludes is only used where
// the proposal asks for an explicit diagnostic rather than a new success response.
function project(expected, actual, at = "$") {
  if (expected !== null && typeof expected === "object" && !Array.isArray(expected) && Object.hasOwn(expected, "errorIncludes")) {
    assert.ok(actual !== null && typeof actual === "object", `${at}: expected object with error, got ${preview(actual)}`);
    assert.equal(typeof actual.error, "string", `${at}.error: expected diagnostic string, got ${preview(actual.error)}`);
    for (const part of expected.errorIncludes) assert.ok(actual.error.includes(part), `${at}.error: missing ${JSON.stringify(part)} in ${JSON.stringify(actual.error)}`);
    return actual.error;
  }
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${at}: expected array, got ${preview(actual)}`);
    assert.equal(actual.length, expected.length, `${at}.length: wrong length; actual=${preview(actual)}`);
    return actual.map((item, i) => project(expected[i], item, `${at}[${i}]`));
  }
  if (expected !== null && typeof expected === "object") {
    assert.ok(actual !== null && typeof actual === "object" && !Array.isArray(actual), `${at}: expected object, got ${preview(actual)}`);
    const selected = {};
    for (const key of Object.keys(expected)) {
      assert.ok(Object.hasOwn(actual, key), `${at}.${key}: missing in ${preview(actual)}`);
      selected[key] = project(expected[key], actual[key], `${at}.${key}`);
    }
    return selected;
  }
  return actual;
}

function mirror(expected, actual) {
  if (expected !== null && typeof expected === "object" && !Array.isArray(expected) && Object.hasOwn(expected, "errorIncludes")) return actual.error;
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), "errorIncludes mirror needs an array");
    return expected.map((item, i) => mirror(item, actual[i]));
  }
  if (expected !== null && typeof expected === "object") {
    assert.ok(actual !== null && typeof actual === "object", "mirror needs an object");
    return Object.fromEntries(Object.entries(expected).map(([key, value]) => [key, mirror(value, actual[key])]));
  }
  return expected;
}

function compare(expected, actual) {
  try {
    assert.deepStrictEqual(project(expected, actual), mirror(expected, actual));
    return [];
  } catch (error) {
    assert.ok(error instanceof assert.AssertionError, `non-assertion harness error: ${error?.stack ?? String(error)}`);
    return [error.message];
  }
}

function evalDirect(lib, raw) {
  let servers;
  try {
    servers = lib.parseClaudeJson(raw);
  } catch (error) {
    return {
      parse: { ok: false, errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) },
      normalize: { ok: false, stage: "parse" },
    };
  }
  const parse = { ok: true, servers: clone(servers) || [] };
  try {
    const normalized = servers.map((server) => clone(lib.normalizeServer(server)));
    return { parse, normalize: { ok: true, servers: normalized } };
  } catch (error) {
    return {
      parse,
      normalize: { ok: false, stage: "normalize", errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) },
    };
  }
}

function evalRoute(lib, fixture, test, rawJson) {
  const events = [];
  const present = { global: new Set(test.existing.global), project: new Set(test.existing.project) };
  const makeStore = (scope) => ({
    find(name) {
      events.push({ op: "find", store: scope, name });
      return present[scope].has(name) ? { name } : undefined;
    },
  });
  const stores = { global: makeStore("global"), project: makeStore("project") };
  const manager = {
    store: stores.global,
    async setSession(cwd) {
      events.push({ op: "setSession", cwd });
    },
    async projectStoreOrThrow() {
      events.push({ op: "projectStore" });
      return stores.project;
    },
    async add(server, scope) {
      let observation;
      try {
        const normalized = clone(lib.normalizeServer(server));
        observation = { normalize: { ok: true, config: normalized } };
        present[scope].add(normalized.name);
      } catch (error) {
        observation = { normalize: { ok: false, errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) } };
        events.push({ op: "add", scope, name: server?.name, server: clone(server), ...observation });
        throw error;
      }
      events.push({ op: "add", scope, name: server?.name, server: clone(server), ...observation });
    },
    async update(name, patch, scope) {
      let observation;
      try {
        const normalized = clone(lib.normalizeServer(patch));
        observation = { normalize: { ok: true, config: normalized } };
        present[scope].add(normalized.name);
      } catch (error) {
        observation = { normalize: { ok: false, errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) } };
        events.push({ op: "update", scope, name, patch: clone(patch), ...observation });
        throw error;
      }
      events.push({ op: "update", scope, name, patch: clone(patch), ...observation });
    },
    summary() {
      events.push({ op: "summary" });
      return { r16m2MemorySummary: true };
    },
    redactError(error) {
      return error instanceof Error ? error.message : String(error);
    },
  };
  const routes = lib.makeRoutes(manager, resolvePath(batch, "out", "safe-process-cwd"));
  const route = routes.find((entry) => entry.path === lib.ROUTES.importJson);
  if (!route || typeof route.handler !== "function") throw new Error("built makeRoutes did not expose importJson handler");
  const body = { json: rawJson, scope: test.request.scope };
  if (test.request.cwd !== undefined) body.cwd = test.request.cwd === fixture.projectA ? fixture.projectA : test.request.cwd;
  if (Object.hasOwn(test.request, "overwrite")) body.overwrite = test.request.overwrite;
  const wireBody = Buffer.from(JSON.stringify(body), "utf8");
  const req = {
    method: "POST",
    url: lib.ROUTES.importJson,
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost:3080", origin: "http://localhost:3080", "sec-fetch-site": "same-origin", "content-type": "application/json", "content-length": String(wireBody.length) },
    async *[Symbol.asyncIterator]() { yield wireBody; },
    on() {},
  };
  const state = { status: 0, body: "", headers: {}, writableEnded: false, destroyed: false };
  const res = {
    get writableEnded() { return state.writableEnded; },
    get destroyed() { return state.destroyed; },
    writeHead(status, headers) { state.status = status; state.headers = headers || {}; },
    write(chunk) { state.body += String(chunk); },
    end(chunk) { if (chunk !== undefined) state.body += String(chunk); state.writableEnded = true; },
    setHeader() {},
    on() {},
    destroy() { state.destroyed = true; },
  };
  return Promise.resolve(route.handler(req, res)).then(() => {
    let payload;
    try { payload = JSON.parse(state.body || "null"); } catch { payload = state.body; }
    const rec = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
    return {
      status: state.status,
      imported: Array.isArray(rec.imported) ? rec.imported : null,
      skipped: Array.isArray(rec.skipped) ? rec.skipped : null,
      error: typeof rec.error === "string" ? rec.error : null,
      events,
    };
  });
}

async function main() {
  if (mode !== "current" && mode !== "target") throw new Error("--mode current|target is required");
  const permission = process.permission;
  const permissions = {
    model: typeof permission?.has === "function" ? "enabled" : "unavailable",
    fsReadLib: permission?.has("fs.read", libPath) === true,
    fsReadFixtures: permission?.has("fs.read", fixturesPath) === true,
    fsReadOutsideDenied: permission?.has("fs.read", join(here, "run-modes.ps1")) === false,
    fsWriteDenied: permission?.has("fs.write", join(batch, "out", "must-not-write.txt")) === false,
    childDenied: permission?.has("child") === false,
    workerDenied: permission?.has("worker") === false,
    addonDenied: permission?.has("addon") === false,
    netDenied: permission?.has("net") === false,
  };
  if (!Object.values(permissions).every((v) => v === true || v === "enabled")) throw new Error(`runtime permission self-check failed: ${JSON.stringify(permissions)}`);
  const envKeys = Object.keys(process.env).sort();
  if (envKeys.some((k) => /TOKEN|SECRET|PASSWORD|API_?KEY|PROXY|CREDENTIAL/i.test(k))) throw new Error("ambient sensitive environment keys were not cleared");
  const fixtures = JSON.parse(readFileSync(fixturesPath, "utf8"));
  const libBytes = readFileSync(libPath);
  const lib = await import(pathToFileURL(libPath).href);
  const results = [];
  let passed = 0;
  let failed = 0;
  let controls = 0;
  let controlFailed = 0;
  for (const test of fixtures.cases) {
    const raw = fixtures.inputs[test.inputRef];
    let actual;
    try {
      actual = test.kind === "direct" ? evalDirect(lib, raw) : await evalRoute(lib, fixtures, test, raw);
    } catch (error) {
      actual = { harnessError: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
    }
    const expected = test.expect[mode];
    const mismatches = compare(expected, actual);
    const pass = mismatches.length === 0;
    const isControl = test.id.startsWith("direct.bare.") || test.id.startsWith("route.atomic.bare.");
    if (isControl) controls += 1;
    if (pass) passed += 1;
    else {
      failed += 1;
      if (isControl) controlFailed += 1;
    }
    results.push({
      id: test.id,
      kind: test.kind,
      inputRef: test.inputRef,
      control: isControl,
      expected,
      pass,
      failures: mismatches,
      actual: test.kind === "route" ? { status: actual.status, imported: actual.imported ?? null, skipped: actual.skipped ?? null, error: actual.error ?? null, events: actual.events ?? null } : actual,
    });
  }
  const output = {
    schema: "r16-m2-behavior-run-v1",
    mode,
    harnessVersion: "1.0",
    node: process.version,
    builtEntry: libPath,
    builtEntrySha256: sha256(libBytes),
    fixturesSha256: sha256(readFileSync(fixturesPath)),
    candidateExports: Object.keys(lib).sort(),
    runtime: {
      argv: process.argv.slice(2),
      cwd: process.cwd(),
      envKeys,
      permission: permissions,
      readOnlyHarness: true,
      networkUsed: false,
      realHostStarted: false,
      realProfileUsed: false,
      oldProbeExecuted: false,
      candidateDiskWritesUsed: false,
    },
    modeMeaning: mode === "current"
      ? "Observed R9 built-entry contract: bare map works; outer mcpServers is not recognized. All cases expected green."
      : "Proposed format-compat contract (not implemented): the same candidate is expected to turn wrapper-success and wrapper-refusal cases red while controls stay green.",
    totals: { cases: fixtures.cases.length, passed, failed, controls, controlFailed },
    results,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  process.stdout.write(JSON.stringify({ schema: "r16-m2-behavior-run-v1", mode, fatal: error instanceof Error ? `${error.name}: ${error.message}` : String(error), stack: error instanceof Error ? error.stack : null }, null, 2) + "\n");
  process.exitCode = 2;
});
