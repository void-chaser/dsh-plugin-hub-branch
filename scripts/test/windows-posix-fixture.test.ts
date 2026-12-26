import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";

// 仅 Windows 需要这条预载：它把 PATH 上无扩展名的 gh / git 桩交给 Git for Windows 的 bash 跑，
// 并在找不到 gh 桩时于派发前 fail-closed（不落到真实 gh.exe）。
const preload = join(import.meta.dirname, "fixtures", "windows-posix-tool-preload.cjs").replaceAll(
  "\\",
  "/",
);
const skip = process.platform === "win32" ? false : "Windows 专属：Git Bash POSIX 夹具预载";

function workspace(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "r7-posix-fixture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  return { dir, bin };
}

function runDriver(dir: string, source: string, env: Record<string, string | undefined>) {
  const driver = join(dir, "driver.mjs");
  writeFileSync(driver, source);
  return spawnSync(process.execPath, [driver], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: join(dir, "bin") + delimiter + (process.env.PATH ?? ""),
      NODE_OPTIONS: `--require "${preload}"`,
      ...env,
    },
  });
}

test("gh 桩经 Git Bash 命中：ESM 命名导入也拿到预载补丁且证据不记令牌", { skip }, (t) => {
  const { dir, bin } = workspace(t);
  writeFileSync(join(bin, "gh"), "#!/bin/sh\nprintf 'R7_FAKE_GH argv=%s\\n' \"$*\"\n", {
    mode: 0o755,
  });
  const log = join(dir, "hits.jsonl");
  const source = [
    'import { execFileSync } from "node:child_process";',
    'const out = execFileSync("gh", ["issue", "list"], { encoding: "utf8", env: { ...process.env, GH_TOKEN: "R7-SENTINEL" } });',
    'process.stdout.write("OUT:" + out);',
  ].join(String.fromCharCode(10));
  const result = runDriver(dir, source, { R7_POSIX_FIXTURE_LOG: log });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^OUT:R7_FAKE_GH argv=issue list/);
  const hit = readFileSync(log, "utf8");
  assert.match(hit, /"marker":"R7_POSIX_FIXTURE_HIT"/);
  assert.match(hit, /"command":"gh"/);
  assert.ok(!hit.includes("R7-SENTINEL"), "证据日志不得包含环境里的令牌");
});

test("PATH 没有 gh 桩时在派发外部进程前 fail-closed", { skip }, (t) => {
  const { dir } = workspace(t);
  const source = [
    'import { execFileSync } from "node:child_process";',
    "try {",
    '  execFileSync("gh", ["api", "user"], { encoding: "utf8" });',
    '  process.stdout.write("DISPATCHED");',
    "} catch (error) {",
    '  process.stdout.write("GUARD:" + error.message);',
    "}",
  ].join(String.fromCharCode(10));
  const result = runDriver(dir, source, {});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /GUARD:R7_GH_FIXTURE_MISSING/);
  assert.ok(!result.stdout.includes("DISPATCHED"), "抛错后其后的派发分支不得执行");
});

test("gh 的显式路径或带 shell 的调用被拒绝，即使 PATH 有夹具也不改道真实 gh", { skip }, (t) => {
  const { dir, bin } = workspace(t);
  writeFileSync(join(bin, "gh"), "#!/bin/sh\nprintf 'R7_FAKE_GH\\n'\n", { mode: 0o755 });
  const source = [
    'import { execFileSync } from "node:child_process";',
    "const checks = [",
    '  () => execFileSync("C:/Program Files/GitHub CLI/gh.exe", ["api", "user"], { encoding: "utf8" }),',
    '  () => execFileSync("gh", ["api", "user"], { encoding: "utf8", shell: true }),',
    "];",
    "for (const check of checks) {",
    '  try { check(); process.stdout.write("DISPATCHED"); }',
    '  catch (error) { process.stdout.write("GUARD:" + error.message + ";"); }',
    "}",
  ].join(String.fromCharCode(10));
  const result = runDriver(dir, source, {});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.match(/GUARD:R7_GH_FIXTURE_MISSING/g)?.length, 2, result.stdout);
  assert.ok(!result.stdout.includes("DISPATCHED"), result.stdout);
});

test("git 桩也经 Git Bash 重定向；没有 git 桩时原样透传真 git", { skip }, (t) => {
  const { dir, bin } = workspace(t);
  const source =
    'import { execFileSync } from "node:child_process";\nprocess.stdout.write(execFileSync("git", ["--version"], { encoding: "utf8" }));';
  writeFileSync(join(bin, "git"), "#!/bin/sh\nprintf 'R7_FAKE_GIT argv=%s\\n' \"$*\"\n", {
    mode: 0o755,
  });
  const fake = runDriver(dir, source, {});
  assert.equal(fake.status, 0, fake.stderr);
  assert.match(fake.stdout, /^R7_FAKE_GIT argv=/);
  rmSync(join(bin, "git"));
  const driver = join(dir, "driver.mjs");
  writeFileSync(driver, source);
  const real = spawnSync(process.execPath, [driver], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_OPTIONS: `--require "${preload}"`,
      PATH: bin + delimiter + (process.env.PATH ?? ""),
    },
  });
  assert.equal(real.status, 0, real.stderr);
  assert.match(real.stdout, /^git version /);
});
