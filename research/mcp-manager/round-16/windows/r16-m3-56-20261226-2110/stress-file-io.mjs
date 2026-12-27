import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

if (process.platform !== "win32") throw new Error("This pressure test requires Windows");
const mode = process.argv[2];
const out = process.argv[3];
if ((mode !== "red" && mode !== "green") || !out) {
  throw new Error("Usage: node stress-file-io.mjs <red|green> <output.json>");
}

const here = dirname(fileURLToPath(import.meta.url));
const home = await import("node:fs/promises").then(({ mkdtemp }) => mkdtemp(join(tmpdir(), "r16-mcp-io-")));
process.env.DSH_HOME = home;
const target = join(home, "@wingsky-1", "dsh-mcp-manager", "mcp.json");
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify({ seq: 0 }), "utf8");

let writeFileAtomic;
let readTextFile;
if (mode === "green") {
  const built = resolve(here, "../../../../../worktrees/r16-mcp-closure/packages/dsh-mcp-manager/src/server/shared/file-io.ts");
  ({ writeFileAtomic, readTextFile } = await import(pathToFileURL(built).href));
} else {
  readTextFile = async (file) => {
    try {
      return await readFile(file, "utf8");
    } catch {
      return null;
    }
  };
}

const metrics = { mode, iterations: 16, renameEPERM: 0, otherWriteErrors: 0, successfulWrites: 0, emptyReads: 0, malformedReads: 0 };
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
  const child = spawn("powershell.exe", ["-NoProfile", "-Command", command], { stdio: "inherit", windowsHide: true });
  let childError;
  child.once("error", (error) => {
    childError = error;
  });
  const deadline = Date.now() + 10000;
  for (;;) {
    if (childError) throw childError;
    if (child.exitCode !== null) throw new Error(`PowerShell exited before lock marker: ${child.exitCode}`);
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
  if (mode === "green") {
    try {
      await writeFileAtomic(target, data);
      metrics.successfulWrites += 1;
    } catch (error) {
      if (error?.code === "EPERM") metrics.renameEPERM += 1;
      else metrics.otherWriteErrors += 1;
    }
  } else {
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, data, "utf8");
      await rename(temporary, target);
      metrics.successfulWrites += 1;
    } catch (error) {
      if (error?.code === "EPERM") metrics.renameEPERM += 1;
      else metrics.otherWriteErrors += 1;
      await rm(temporary, { force: true });
    }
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
process.stdout.write(JSON.stringify(metrics) + "\n");
