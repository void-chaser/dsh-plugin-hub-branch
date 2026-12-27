import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sumsPath = join(root, "artifacts", "SHA256SUMS.txt");
const rows = readFileSync(sumsPath, "utf8").trim().split(/\r?\n/);
let failed = false;

for (const row of rows) {
  const [expected, name] = row.trim().split(/\s+/, 2);
  const path = join(root, "artifacts", name);
  const actual = createHash("sha256").update(readFileSync(path)).digest("hex");
  const pass = actual === expected && basename(path) === name;
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${actual}`);
  if (!pass) failed = true;
}

process.exitCode = failed ? 1 : 0;
