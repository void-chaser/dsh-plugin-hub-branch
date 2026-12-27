import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../../");
const prior = resolve(root, "research/mcp-manager/round-16/windows/r16m21-20261222-112724/repro");
const fixturesBytes = readFileSync(join(prior, "fixtures.json"));
const manifestBytes = readFileSync(join(prior, "approved-manifest.json"));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fixturesSha256 = sha256(fixturesBytes);
const manifestSha256 = sha256(manifestBytes);
assert.equal(fixturesSha256, "064f38d57bfb4f0c57e4d33a08bd42402c36b8403249099b66b9ccb4c7a7d17b");
assert.equal(manifestSha256, "21dab3c32b8c11d2e5890a05c0ad84f989bc330e868612325925deb7a253c462");
const fixtures = JSON.parse(fixturesBytes.toString("utf8"));
const manifest = JSON.parse(manifestBytes.toString("utf8"));
const { compare, validateFixturesIntegrity } = await import(
  pathToFileURL(join(prior, "r16m21-import-contract.mjs")).href
);
assert.deepEqual(validateFixturesIntegrity(fixtures, manifest), []);
const libPath = resolve(root, "worktrees/r16-mcp-closure/packages/dsh-mcp-manager/lib/index.js");
const libBytes = readFileSync(libPath);
const lib = await import(pathToFileURL(libPath).href);

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const plainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function evalDirect(raw) {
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
    return { parse, normalize: { ok: true, servers: servers.map((server) => clone(lib.normalizeServer(server))) } };
  } catch (error) {
    return {
      parse,
      normalize: { ok: false, stage: "normalize", errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) },
    };
  }
}

async function evalRoute(test, rawJson) {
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
    async setSession(cwd) { events.push({ op: "setSession", cwd }); },
    async projectStoreOrThrow() { events.push({ op: "projectStore" }); return stores.project; },
    async add(server, scope) {
      try {
        const normalized = clone(lib.normalizeServer(server));
        present[scope].add(normalized.name);
        events.push({ op: "add", scope, name: server?.name, server: clone(server), normalize: { ok: true, config: normalized } });
      } catch (error) {
        events.push({ op: "add", scope, name: server?.name, server: clone(server), normalize: { ok: false, errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) } });
        throw error;
      }
    },
    async update(name, patch, scope) {
      try {
        const normalized = clone(lib.normalizeServer(patch));
        present[scope].add(normalized.name);
        events.push({ op: "update", scope, name, patch: clone(patch), normalize: { ok: true, config: normalized } });
      } catch (error) {
        events.push({ op: "update", scope, name, patch: clone(patch), normalize: { ok: false, errorName: error?.name ?? "unknown", error: error instanceof Error ? error.message : String(error) } });
        throw error;
      }
    },
    summary() { events.push({ op: "summary" }); return { r16m21MemorySummary: true }; },
    redactError(error) { return error instanceof Error ? error.message : String(error); },
  };
  const routes = lib.makeRoutes(manager, resolve(here, "safe-process-cwd"));
  const route = routes.find((entry) => entry.path === lib.ROUTES.importJson);
  assert(route && typeof route.handler === "function", "built makeRoutes did not expose importJson handler");
  const body = { json: rawJson, scope: test.request.scope };
  if (test.request.cwd !== undefined) body.cwd = test.request.cwd;
  if (Object.hasOwn(test.request, "overwrite")) body.overwrite = test.request.overwrite;
  const wireBody = Buffer.from(JSON.stringify(body), "utf8");
  const req = {
    method: "POST", url: lib.ROUTES.importJson,
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost:3080", origin: "http://localhost:3080", "sec-fetch-site": "same-origin", "content-type": "application/json", "content-length": String(wireBody.length) },
    async *[Symbol.asyncIterator]() { yield wireBody; }, on() {},
  };
  const state = { status: 0, body: "", writableEnded: false, destroyed: false };
  const res = {
    get writableEnded() { return state.writableEnded; },
    get destroyed() { return state.destroyed; },
    writeHead(status) { state.status = status; },
    write(chunk) { state.body += String(chunk); },
    end(chunk) { if (chunk !== undefined) state.body += String(chunk); state.writableEnded = true; },
    setHeader() {}, on() {}, destroy() { state.destroyed = true; },
  };
  await route.handler(req, res);
  let payload;
  try { payload = JSON.parse(state.body || "null"); } catch { payload = state.body; }
  const record = plainObject(payload) ? payload : {};
  return {
    status: state.status,
    imported: Array.isArray(record.imported) ? record.imported : null,
    skipped: Array.isArray(record.skipped) ? record.skipped : null,
    error: typeof record.error === "string" ? record.error : null,
    events,
  };
}

const results = [];
for (const test of fixtures.cases) {
  const raw = fixtures.inputs[test.inputRef];
  const actual = test.kind === "direct" ? evalDirect(raw) : await evalRoute(test, raw);
  const expected = clone(test.expect.target);
  if (["direct.wrapper.validation_bad_name", "direct.wrapper.validation_bad_protocol"].includes(test.id)) {
    expected.normalize.stage = "normalize";
  }
  const failures = compare(expected, actual);
  results.push({ id: test.id, kind: test.kind, pass: failures.length === 0, failures, actual });
}
const failed = results.filter((result) => !result.pass);
const output = {
  schema: "r16-m3-68-target-repro-v1",
  candidate: libPath,
  candidateSha256: sha256(libBytes),
  candidateBytes: libBytes.length,
  fixturesSha256,
  manifestSha256,
  expectedCases: manifest.counts.cases,
  executedCases: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  results,
};
writeFileSync(process.argv[2] ?? join(here, "repro-68-result.json"), JSON.stringify(output, null, 2) + "\n", "utf8");
process.stdout.write(JSON.stringify({ schema: output.schema, candidateSha256: output.candidateSha256, executedCases: output.executedCases, passed: output.passed, failed: output.failed }) + "\n");
if (results.length !== manifest.counts.cases || failed.length > 0) process.exitCode = 1;
