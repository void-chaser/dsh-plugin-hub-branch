// R16-M2.1 offline behavior assertions. Read-only research harness; not a product test.
// No top-level side effects so verify-13-cases.mjs can import compare/validateFixturesIntegrity directly.
// Usage (separate arguments, not --mode=current):
//   node --permission --allow-fs-read=<script> --allow-fs-read=<fixtures> --allow-fs-read=<manifest> --allow-fs-read=<lib> r16m21-import-contract.mjs --mode current|target
// Integrity negative-check mode (does not import lib/index.js):
//   node --permission --allow-fs-read=<script> --allow-fs-read=<manifest> --allow-fs-read=<candidate> r16m21-import-contract.mjs --verify-integrity-only <candidate>
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const EXPECTED_LIB_PATH = resolvePath(
  "WORKSPACE/dsh-plugin-hub/worktrees/r16-mcp-import/packages/dsh-mcp-manager/lib/index.js",
);
export const EXPECTED_LIB_BYTES = 392548;
export const EXPECTED_LIB_SHA256 = "491ff9499f938082230c724d95f0ee04321c75003a797a3b5ed982ad01e03aeb";
export const EXPECTED_FIXTURES_SHA256 = "064f38d57bfb4f0c57e4d33a08bd42402c36b8403249099b66b9ccb4c7a7d17b";
export const EXPECTED_MANIFEST_SHA256 = "21dab3c32b8c11d2e5890a05c0ad84f989bc330e868612325925deb7a253c462";

const here = dirname(fileURLToPath(import.meta.url));
const batch = resolvePath(here, "..");
const fixturesPath = join(here, "fixtures.json");
const manifestPath = join(here, "approved-manifest.json");

const REFUSAL_OMIT_ON_OK_FALSE = new Set(["error", "errorName"]);
const REFUSAL_OMIT_ON_400 = new Set(["imported", "skipped", "error"]);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const preview = (v) => {
  const text = JSON.stringify(v);
  return text === undefined ? "undefined" : text.length > 360 ? `${text.slice(0, 360)}...` : text;
};

// Strictly compare actual against expected:
// 1. errorIncludes validates actual.error as a string containing every required substring
//    WITHOUT returning early; all sibling keys (ok, status, events, stage, ...) are still checked.
// 2. Strict own-key check rejects unexpected own properties (e.g. sourceEnv retained after
//    normalizeServer, or extra unexpected fields). Only explicitly open refusal metadata
//    (error/errorName when expected.ok === false, or imported/skipped/error when expected.status === 400,
//    with omitted imported/skipped required to be null on 400) may be omitted from expected.
// 3. Collects all mismatches in order so multi-field regressions are fully visible.
function assertMatch(expected, actual, at = "$", failures = []) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) {
      failures.push(`${at}: expected array, got ${preview(actual)}`);
      return failures;
    }
    if (actual.length !== expected.length) {
      failures.push(`${at}.length: expected ${expected.length}, got ${actual.length}; actual=${preview(actual)}`);
      return failures;
    }
    for (let i = 0; i < expected.length; i += 1) {
      assertMatch(expected[i], actual[i], `${at}[${i}]`, failures);
    }
    return failures;
  }
  if (isPlainObject(expected)) {
    if (!isPlainObject(actual)) {
      failures.push(`${at}: expected object, got ${preview(actual)}`);
      return failures;
    }
    const expectedKeys = Object.keys(expected);
    const hasErrorIncludes = Object.hasOwn(expected, "errorIncludes");
    for (const key of expectedKeys) {
      if (key === "errorIncludes") {
        const parts = expected.errorIncludes;
        if (!Array.isArray(parts) || parts.length === 0 || parts.some((p) => typeof p !== "string" || p.length === 0)) {
          failures.push(`${at}.errorIncludes: invalid expectation ${preview(parts)}`);
          continue;
        }
        if (!Object.hasOwn(actual, "error") || typeof actual.error !== "string") {
          failures.push(`${at}.error: expected diagnostic string, got ${preview(actual.error)}`);
          continue;
        }
        for (const part of parts) {
          if (!actual.error.includes(part)) {
            failures.push(`${at}.error: missing ${JSON.stringify(part)} in ${JSON.stringify(actual.error)}`);
          }
        }
        continue;
      }
      if (!Object.hasOwn(actual, key)) {
        failures.push(`${at}.${key}: missing in ${preview(actual)}`);
        continue;
      }
      assertMatch(expected[key], actual[key], `${at}.${key}`, failures);
    }
    const allowOmittedOkFalse = expected.ok === false;
    const allowOmitted400 = expected.status === 400;
    for (const key of Object.keys(actual)) {
      if (Object.hasOwn(expected, key)) continue;
      if (key === "error" && hasErrorIncludes) continue;
      if (allowOmittedOkFalse && REFUSAL_OMIT_ON_OK_FALSE.has(key)) continue;
      if (allowOmitted400 && REFUSAL_OMIT_ON_400.has(key)) {
        if ((key === "imported" || key === "skipped") && actual[key] !== null) {
          failures.push(`${at}.${key}: expected null on 400 refusal, got ${preview(actual[key])}`);
        }
        continue;
      }
      failures.push(`${at}.${key}: unexpected own field (value=${preview(actual[key])})`);
    }
    return failures;
  }
  try {
    assert.strictEqual(actual, expected);
  } catch {
    failures.push(`${at}: expected ${preview(expected)}, got ${preview(actual)}`);
  }
  return failures;
}

export function compare(expected, actual) {
  return assertMatch(expected, actual, "$", []);
}

export function validateFixturesIntegrity(fixtures, manifest) {
  const errors = [];
  if (!isPlainObject(fixtures)) return ["fixtures root must be a plain object"];
  if (!isPlainObject(manifest)) return ["manifest root must be a plain object"];
  if (fixtures.schema !== manifest.fixturesSchema) {
    errors.push(`fixtures schema mismatch: expected ${JSON.stringify(manifest.fixturesSchema)}, got ${JSON.stringify(fixtures.schema)}`);
  }
  if (!isPlainObject(fixtures.inputs)) {
    errors.push("fixtures.inputs must be a plain object");
  } else {
    const actualInputs = Object.keys(fixtures.inputs).sort();
    const expectedInputs = [...manifest.inputKeys].sort();
    const missingInputs = expectedInputs.filter((k) => !Object.hasOwn(fixtures.inputs, k));
    const extraInputs = actualInputs.filter((k) => !expectedInputs.includes(k));
    if (missingInputs.length > 0) errors.push(`missing inputs: ${missingInputs.join(", ")}`);
    if (extraInputs.length > 0) errors.push(`extra inputs: ${extraInputs.join(", ")}`);
    for (const key of actualInputs) {
      if (typeof fixtures.inputs[key] !== "string") {
        errors.push(`input ${JSON.stringify(key)} must be a string`);
      }
    }
  }
  if (!Array.isArray(fixtures.cases) || fixtures.cases.length === 0) {
    errors.push("fixtures.cases must be a non-empty array");
    return errors;
  }
  const seen = new Set();
  const manifestById = new Map(manifest.cases.map((c) => [c.id, c]));
  let directCount = 0;
  let routeCount = 0;
  for (let i = 0; i < fixtures.cases.length; i += 1) {
    const c = fixtures.cases[i];
    if (!isPlainObject(c) || typeof c.id !== "string" || c.id === "") {
      errors.push(`cases[${i}] has invalid id`);
      continue;
    }
    if (seen.has(c.id)) {
      errors.push(`duplicate case id: ${c.id}`);
      continue;
    }
    seen.add(c.id);
    const spec = manifestById.get(c.id);
    if (!spec) {
      errors.push(`unexpected case id not in approved manifest: ${c.id}`);
      continue;
    }
    if (c.kind !== spec.kind) {
      errors.push(`case ${c.id}: kind mismatch (expected ${spec.kind}, got ${c.kind})`);
    }
    if (c.kind === "direct") directCount += 1;
    else if (c.kind === "route") routeCount += 1;
    if (c.inputRef !== spec.inputRef) {
      errors.push(`case ${c.id}: inputRef mismatch (expected ${spec.inputRef}, got ${c.inputRef})`);
    }
    if (!isPlainObject(fixtures.inputs) || !Object.hasOwn(fixtures.inputs, c.inputRef)) {
      errors.push(`case ${c.id}: missing inputRef ${JSON.stringify(c.inputRef)}`);
    }
    if (!isPlainObject(c.expect)) {
      errors.push(`case ${c.id}: expect must be a plain object`);
    } else {
      for (const m of ["current", "target"]) {
        if (!isPlainObject(c.expect[m]) || Object.keys(c.expect[m]).length === 0) {
          errors.push(`case ${c.id}: expect.${m} must be a non-empty plain object`);
        }
      }
    }
  }
  const missingCases = manifest.cases.filter((c) => !seen.has(c.id)).map((c) => c.id);
  if (missingCases.length > 0) {
    errors.push(`missing case ids (${missingCases.length}): ${missingCases.slice(0, 10).join(", ")}${missingCases.length > 10 ? "..." : ""}`);
  }
  if (fixtures.cases.length !== manifest.counts.cases) {
    errors.push(`case count mismatch: expected ${manifest.counts.cases}, got ${fixtures.cases.length}`);
  }
  if (directCount !== manifest.counts.direct) {
    errors.push(`direct count mismatch: expected ${manifest.counts.direct}, got ${directCount}`);
  }
  if (routeCount !== manifest.counts.route) {
    errors.push(`route count mismatch: expected ${manifest.counts.route}, got ${routeCount}`);
  }
  return errors;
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
      // Recorder note: normalizeServer(patch) only validates the input patch, NOT a merged config.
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
      return { r16m21MemorySummary: true };
    },
    redactError(error) {
      return error instanceof Error ? error.message : String(error);
    },
  };
  const routes = lib.makeRoutes(manager, resolvePath(batch, "out", "safe-process-cwd"));
  const route = routes.find((entry) => entry.path === lib.ROUTES.importJson);
  if (!route || typeof route.handler !== "function") throw new Error("built makeRoutes did not expose importJson handler");
  const body = { json: rawJson, scope: test.request.scope };
  if (test.request.cwd !== undefined) body.cwd = test.request.cwd;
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
    const rec = isPlainObject(payload) ? payload : {};
    return {
      status: state.status,
      imported: Array.isArray(rec.imported) ? rec.imported : null,
      skipped: Array.isArray(rec.skipped) ? rec.skipped : null,
      error: typeof rec.error === "string" ? rec.error : null,
      events,
    };
  });
}

function checkPermission(extraReadPath, requireLib) {
  const permission = process.permission;
  const permissions = {
    model: typeof permission?.has === "function" ? "enabled" : "unavailable",
    fsReadManifest: permission?.has("fs.read", manifestPath) === true,
    fsReadTarget: permission?.has("fs.read", extraReadPath) === true,
    fsReadOutsideDenied: permission?.has("fs.read", join(here, "run-modes.ps1")) === false,
    fsWriteDenied: permission?.has("fs.write", join(batch, "out", "must-not-write.txt")) === false,
    childDenied: permission?.has("child") === false,
    workerDenied: permission?.has("worker") === false,
    addonDenied: permission?.has("addon") === false,
    netDenied: permission?.has("net") === false,
  };
  if (requireLib) {
    permissions.fsReadLib = permission?.has("fs.read", EXPECTED_LIB_PATH) === true;
  }
  if (!Object.values(permissions).every((v) => v === true || v === "enabled")) {
    const err = new Error(`runtime permission self-check failed: ${JSON.stringify(permissions)}`);
    err.exitCode = 2;
    throw err;
  }
  const envKeys = Object.keys(process.env).sort();
  if (envKeys.some((k) => /TOKEN|SECRET|PASSWORD|API_?KEY|PROXY|CREDENTIAL/i.test(k))) {
    const err = new Error("ambient sensitive environment keys were not cleared");
    err.exitCode = 2;
    throw err;
  }
  return { permissions, envKeys };
}

function fatalError(msg) {
  const err = new Error(msg);
  err.exitCode = 2;
  return err;
}

async function main() {
  const args = process.argv.slice(2);
  const checkIdx = args.indexOf("--verify-integrity-only");
  if (checkIdx >= 0) {
    const candidateArg = args[checkIdx + 1];
    if (!candidateArg) throw fatalError("--verify-integrity-only requires a path");
    const candidatePath = resolvePath(candidateArg);
    checkPermission(candidatePath, false);
    const manifestBytes = readFileSync(manifestPath);
    const manifestSha = sha256(manifestBytes);
    if (manifestSha !== EXPECTED_MANIFEST_SHA256) {
      throw fatalError(`manifest hash mismatch before parse: expected ${EXPECTED_MANIFEST_SHA256}, got ${manifestSha}`);
    }
    const manifest = JSON.parse(manifestBytes.toString("utf8"));
    let candidate;
    try {
      candidate = JSON.parse(readFileSync(candidatePath, "utf8"));
    } catch (error) {
      process.stdout.write(JSON.stringify({ schema: "r16-m21-integrity-check-v1", ok: false, errors: [`invalid JSON: ${error instanceof Error ? error.message : String(error)}`] }, null, 2) + "\n");
      process.exitCode = 2;
      return;
    }
    const errors = validateFixturesIntegrity(candidate, manifest);
    process.stdout.write(JSON.stringify({ schema: "r16-m21-integrity-check-v1", ok: errors.length === 0, candidatePath, manifestSha256: manifestSha, caseCount: Array.isArray(candidate?.cases) ? candidate.cases.length : null, errors }, null, 2) + "\n");
    process.exitCode = errors.length === 0 ? 0 : 2;
    return;
  }

  const modeIndex = args.indexOf("--mode");
  const mode = modeIndex >= 0 ? args[modeIndex + 1] : "";
  if (mode !== "current" && mode !== "target") {
    throw fatalError("--mode current|target (separate arguments) is required");
  }

  const { permissions, envKeys } = checkPermission(fixturesPath, true);

  // Pre-load integrity checks BEFORE parsing fixtures/manifest or importing built entry.
  const manifestBytes = readFileSync(manifestPath);
  const manifestSha = sha256(manifestBytes);
  if (manifestSha !== EXPECTED_MANIFEST_SHA256) {
    throw fatalError(`manifest hash mismatch before parse: expected ${EXPECTED_MANIFEST_SHA256}, got ${manifestSha}`);
  }
  const fixturesBytes = readFileSync(fixturesPath);
  const fixturesSha = sha256(fixturesBytes);
  if (fixturesSha !== EXPECTED_FIXTURES_SHA256) {
    throw fatalError(`fixtures hash mismatch before parse: expected ${EXPECTED_FIXTURES_SHA256}, got ${fixturesSha}`);
  }
  const libBytes = readFileSync(EXPECTED_LIB_PATH);
  const libSha = sha256(libBytes);
  if (libBytes.length !== EXPECTED_LIB_BYTES) {
    throw fatalError(`built entry byte length mismatch before import: expected ${EXPECTED_LIB_BYTES}, got ${libBytes.length}`);
  }
  if (libSha !== EXPECTED_LIB_SHA256) {
    throw fatalError(`built entry hash mismatch before import: expected ${EXPECTED_LIB_SHA256}, got ${libSha}`);
  }

  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  const fixtures = JSON.parse(fixturesBytes.toString("utf8"));
  const integrityErrors = validateFixturesIntegrity(fixtures, manifest);
  if (integrityErrors.length > 0) {
    throw fatalError(`fixtures integrity check failed: ${integrityErrors.join("; ")}`);
  }

  const lib = await import(pathToFileURL(EXPECTED_LIB_PATH).href);
  const controlSet = new Set(manifest.controlsSubsetIds);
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
      throw fatalError(`harness error evaluating case ${test.id}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    }
    const expected = test.expect[mode];
    const mismatches = compare(expected, actual);
    const pass = mismatches.length === 0;
    const isControl = controlSet.has(test.id);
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
      actual: test.kind === "route"
        ? { status: actual.status, imported: actual.imported ?? null, skipped: actual.skipped ?? null, error: actual.error ?? null, events: actual.events ?? null }
        : actual,
    });
  }

  // Post-run completeness check against approved manifest.
  if (results.length !== manifest.counts.cases) {
    throw fatalError(`post-run completeness failure: expected ${manifest.counts.cases} results, got ${results.length}`);
  }
  const executedIds = new Set(results.map((r) => r.id));
  if (executedIds.size !== manifest.counts.cases || manifest.cases.some((c) => !executedIds.has(c.id))) {
    throw fatalError("post-run completeness failure: executed ID set does not match approved manifest");
  }

  const output = {
    schema: "r16-m21-behavior-run-v1",
    mode,
    harnessVersion: "2.1",
    node: process.version,
    builtEntry: EXPECTED_LIB_PATH,
    builtEntryBytes: libBytes.length,
    builtEntrySha256: libSha,
    fixturesSha256: fixturesSha,
    manifestSha256: manifestSha,
    preLoadVerified: true,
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
      updateNormalizeNote: "route update recorder calls normalizeServer(patch) on the input patch only; it does not verify merged stored config.",
      syntheticProjectAConstant: fixtures.projectA,
      syntheticProjectANote: "Synthetic identifier only; not a real Windows path or proven project binding.",
    },
    integrity: {
      approvedManifestCounts: manifest.counts,
      executedCases: results.length,
      directCases: results.filter((r) => r.kind === "direct").length,
      routeCases: results.filter((r) => r.kind === "route").length,
      controlsSubset: controls,
      errors: [],
    },
    modeMeaning: mode === "current"
      ? "Observed R9 built-entry contract: bare map works; outer mcpServers is not recognized. All 68 cases expected green."
      : "Proposed single-layer wrapper contract (not implemented): the same unmodified candidate is expected to fail 17 cases while the 16-case bare control subset and other refusals stay green.",
    totals: { cases: fixtures.cases.length, passed, failed, controls, controlFailed },
    results,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
  if (failed > 0) process.exitCode = 1;
}

const isMain = process.argv[1] && resolvePath(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    const exitCode = error?.exitCode === 2 ? 2 : 2;
    process.stdout.write(JSON.stringify({
      schema: "r16-m21-behavior-run-v1",
      fatal: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    }, null, 2) + "\n");
    process.exitCode = exitCode;
  });
}
