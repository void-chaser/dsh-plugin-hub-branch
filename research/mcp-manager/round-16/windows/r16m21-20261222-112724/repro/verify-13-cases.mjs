// R16-M2.1 replay of the exact 13 named lead checks against the real compare()
// imported directly from r16m21-import-contract.mjs (no vm slicing, no alternate comparator).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compare, EXPECTED_FIXTURES_SHA256 } from "./r16m21-import-contract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

for (const scope of ["net", "fs.write", "child", "worker", "addon"]) {
  assert.equal(process.permission?.has(scope), false, `expected permission denied: ${scope}`);
}

const fixturesPath = join(here, "fixtures.json");
const fixturesBytes = readFileSync(fixturesPath);
const fixturesSha = sha256(fixturesBytes);
assert.equal(fixturesSha, EXPECTED_FIXTURES_SHA256, `fixtures hash mismatch: ${fixturesSha}`);
const fixtures = JSON.parse(fixturesBytes.toString("utf8"));

const get = (id) => fixtures.cases.find((t) => t.id === id).expect.target;
const results = [];
function check(id, expected, actual, want) {
  const failures = compare(expected, actual);
  const observed = failures.length === 0;
  results.push({ id, want, observed, matched: want === observed, failures });
}

for (const [id, name] of [
  ["route.refuse.enabled_false_requires_prompt", "demo"],
  ["route.refuse.later_enabled_false_requires_prompt", "second"],
]) {
  const e = get(id);
  const valid = {
    status: 400,
    error: `server ${name} enabled:false`,
    imported: null,
    skipped: null,
    events: [{ op: "setSession", cwd: "$projectA" }, { op: "projectStore" }],
  };
  check(`correct-rejection-${name}`, e, valid, true);
  check(`wrong-diagnostic-${name}`, e, { ...valid, error: "unsupported entry" }, false);
  check(`instead-200-${name}`, e, { ...valid, status: 200 }, false);
  check(`nonzero-write-intent-${name}`, e, { ...valid, events: [...valid.events, { op: "add", scope: "project", name: "first" }] }, false);
}

const direct = get("direct.bare.dual_formats");
check("dual-good", direct, structuredClone(direct), true);
const extra = structuredClone(direct);
extra.normalize.servers[1].sourceEnv = ["synthetic"];
check("not-dropped-sourceEnv", direct, extra, false);
const changed = structuredClone(direct);
changed.normalize.servers[1].url = "different";
check("wrong-url", direct, changed, false);

const route = get("route.dual.bare.project");
const retained = structuredClone(route);
retained.events.find((x) => x.op === "add" && x.name === "aa-remote").normalize.config.sourceEnv = ["synthetic"];
check("route-not-dropped-sourceEnv", route, retained, false);
const missing = structuredClone(route);
missing.events.pop();
check("missing-summary", route, missing, false);

assert.equal(new Set(results.map((r) => r.id)).size, 13);
const mismatches = results.filter((r) => !r.matched).length;
console.log(JSON.stringify({ schema: "r16-m21-lead-13-replay-v1", fixturesSha256: fixturesSha, total: results.length, matched: results.length - mismatches, mismatches, results }, null, 2));
if (mismatches > 0) process.exitCode = 1;
