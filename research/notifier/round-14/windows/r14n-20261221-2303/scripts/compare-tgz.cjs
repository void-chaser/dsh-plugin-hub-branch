const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, relative, resolve } = require("node:path");

const [oldTgz, newTgz, outJson, extractDir] = process.argv.slice(2);
assert.ok(oldTgz && newTgz && outJson, "usage: compare-tgz.cjs <old.tgz> <new.tgz> <out.json> [extractDir]");

const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

function extract(tgz, dest) {
  execFileSync("tar", ["-xzf", tgz, "-C", dest], { stdio: "pipe" });
}

function listFiles(root, cur = root, out = {}) {
  for (const name of readdirSync(cur)) {
    const full = join(cur, name);
    const st = statSync(full);
    if (st.isDirectory()) listFiles(root, full, out);
    else {
      const rel = relative(root, full).replace(/\\/g, "/");
      out[rel] = { bytes: st.size, sha256: sha256File(full) };
    }
  }
  return out;
}

const work = mkdtempSync(join(tmpdir(), "r14-tgz-cmp-"));
try {
  const dirOld = extractDir ? join(extractDir, "r13") : join(work, "old");
  const dirNew = extractDir ? join(extractDir, "r14") : join(work, "new");
  const fs = require("node:fs");
  fs.mkdirSync(dirOld, { recursive: true });
  fs.mkdirSync(dirNew, { recursive: true });
  extract(resolve(oldTgz), dirOld);
  extract(resolve(newTgz), dirNew);
  const oldFiles = listFiles(dirOld);
  const newFiles = listFiles(dirNew);
  const allKeys = [...new Set([...Object.keys(oldFiles), ...Object.keys(newFiles)])].sort();
  const changed = [];
  const added = [];
  const removed = [];
  for (const k of allKeys) {
    if (!(k in oldFiles)) added.push({ path: k, new: newFiles[k] });
    else if (!(k in newFiles)) removed.push({ path: k, old: oldFiles[k] });
    else if (oldFiles[k].sha256 !== newFiles[k].sha256 || oldFiles[k].bytes !== newFiles[k].bytes) {
      changed.push({ path: k, old: oldFiles[k], new: newFiles[k] });
    }
  }
  const report = {
    oldTgz: { path: resolve(oldTgz), bytes: statSync(oldTgz).size, sha256: sha256File(oldTgz), members: Object.keys(oldFiles).length },
    newTgz: { path: resolve(newTgz), bytes: statSync(newTgz).size, sha256: sha256File(newTgz), members: Object.keys(newFiles).length },
    added,
    removed,
    changed,
    onlyClientJsChanged:
      added.length === 0 &&
      removed.length === 0 &&
      changed.length === 1 &&
      changed[0].path === "package/lib/client.js",
  };
  require("node:fs").writeFileSync(outJson, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(report, null, 2));
} finally {
  rmSync(work, { recursive: true, force: true });
}
