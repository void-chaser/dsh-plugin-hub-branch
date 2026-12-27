import { execFileSync } from "node:child_process";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { access, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

if (process.platform !== "win32") throw new Error("This pressure test requires Windows");
const out = process.argv[2];
if (!out) {
  throw new Error("Usage: node stress-file-io-origin-main.mjs <output.json>");
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../../../../worktrees/r16-mcp-closure");
const commit = execFileSync("git", ["-C", repoRoot, "rev-parse", "origin/main"], {
  encoding: "utf8",
}).trim();

const sha256 = (content) => createHash("sha256").update(content).digest("hex");

// Materialize unmodified origin/main file-io.ts and paths.ts into an isolated temp tree
// mirroring packages/dsh-mcp-manager/src/server/shared/ so relative imports resolve identically.
const sandbox = await mkdtemp(join(tmpdir(), "r16-origin-main-io-"));
const sharedDir = join(sandbox, "packages", "dsh-mcp-manager", "src", "server", "shared");
await mkdir(sharedDir, { recursive: true });

const originFileIo = execFileSync(
  "git",
  ["-C", repoRoot, "show", `${commit}:packages/dsh-mcp-manager/src/server/shared/file-io.ts`],
  { encoding: "buffer" },
);
const originPaths = execFileSync(
  "git",
  ["-C", repoRoot, "show", `${commit}:packages/dsh-mcp-manager/src/server/shared/paths.ts`],
  { encoding: "buffer" },
);

const fileIoPath = join(sharedDir, "file-io.ts");
const pathsPath = join(sharedDir, "paths.ts");
await writeFile(fileIoPath, originFileIo);
await writeFile(pathsPath, originPaths);
await cp(join(repoRoot, "shared"), join(sandbox, "shared"), { recursive: true });

const home = await mkdtemp(join(tmpdir(), "r16-mcp-io-origin-"));
process.env.DSH_HOME = home;
const target = join(home, "@wingsky-1", "dsh-mcp-manager", "mcp.json");
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify({ seq: 0 }), "utf8");

const { writeFileAtomic, readTextFile } = await import(pathToFileURL(fileIoPath).href);

const metrics = {
  mode: "red-origin-main",
  sourceRef: `origin/main:${commit}:packages/dsh-mcp-manager/src/server/shared/file-io.ts`,
  fileIoSha256: sha256(originFileIo),
  pathsSha256: sha256(originPaths),
  iterations: 16,
  renameEPERM: 0,
  otherWriteErrors: 0,
  successfulWrites: 0,
  emptyReads: 0,
  malformedReads: 0,
};

let reading = true;
const reader = (async () => {
  while (reading) {
    const text = await readTextFile(target);
    if (text === null || text === "") metrics.emptyReads += 1;
    else {
      try {
        JSON.parse(text);
      } catch {
        metrics.malformedReads += 1;
      }
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 1));
  }
})();

const quotePs = (value) => value.replaceAll("'", "''");
async function holdReadLock(round) {
  const ready = `${target}.${round}.ready`;
  const command = `$stream = [System.IO.File]::Open('${quotePs(target)}', [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read); [System.IO.File]::WriteAllText('${quotePs(ready)}', 'ready'); Start-Sleep -Milliseconds 160; $stream.Dispose()`;
  const child = spawn("powershell.exe", ["-NoProfile", "-Command", command], {
    stdio: "inherit",
    windowsHide: true,
  });
  let childError;
  child.once("error", (error) => {
    childError = error;
  });
  const deadline = Date.now() + 10000;
  for (;;) {
    if (childError) throw childError;
    if (child.exitCode !== null)
      throw new Error(`PowerShell exited before lock marker: ${child.exitCode}`);
    try {
      await access(ready);
      break;
    } catch {
      if (Date.now() > deadline) throw new Error("PowerShell did not acquire the file read lock");
      await new Promise((resolveWait) => setTimeout(resolveWait, 5));
    }
  }
  return child;
}

for (let seq = 1; seq <= metrics.iterations; seq += 1) {
  const child = await holdReadLock(seq);
  const data = JSON.stringify({ seq, payload: "x".repeat(256) });
  try {
    await writeFileAtomic(target, data);
    metrics.successfulWrites += 1;
  } catch (error) {
    if (error?.code === "EPERM") metrics.renameEPERM += 1;
    else metrics.otherWriteErrors += 1;
  }
  if (child.exitCode === null && child.signalCode === null) await once(child, "close");
}

reading = false;
await reader;
const leftovers = (await readdir(dirname(target))).filter((name) => name.endsWith(".tmp"));
metrics.leftoverTemps = leftovers.length;
metrics.finalFile = await readFile(target, "utf8").then((text) => JSON.parse(text));
metrics.finishedAt = new Date().toISOString();
await writeFile(out, JSON.stringify(metrics, null, 2) + "\n", "utf8");
await rm(home, { recursive: true, force: true });
await rm(sandbox, { recursive: true, force: true });
process.stdout.write(JSON.stringify(metrics) + "\n");
