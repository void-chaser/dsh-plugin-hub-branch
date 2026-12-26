"use strict";

/**
 * 第七轮 Windows 测试夹具预载（仅测试子进程通过 NODE_OPTIONS=--require 加载）。
 *
 * Windows 的 Node 不能直接执行无扩展名的 POSIX 桩（gh / git）——直接 spawnSync
 * 会 ENOENT，.cmd 桩会 EINVAL。本地测试把 PATH 里的无扩展名桩交给 Git for Windows
 * 自带的 bash.exe 执行：bash 读脚本首行 shebang 并按 POSIX 规则跑它，参数数组原样传递。
 *
 * fail-closed：要派发 gh 却找不到 PATH 中的 gh 桩时，在创建子进程前抛错；绝不会落到
 * Windows 上真实的 gh.exe（那会真的访问 GitHub API）。git 找不到桩时原样调用真 git。
 *
 * 证据：若进程环境设置了 R7_POSIX_FIXTURE_LOG，每次重定向追加一行 JSON（只记
 * 命令名、夹具路径、参数个数与第一个参数，不记环境，避免把令牌写进日志）。
 */

const childProcess = require("node:child_process");
const fs = require("node:fs");
const { syncBuiltinESMExports } = require("node:module");
const path = require("node:path");

if (process.platform === "win32") install();

function install() {
  const originalExecFileSync = childProcess.execFileSync;
  const originalSpawnSync = childProcess.spawnSync;
  let cachedBash;

  function envValue(env, name) {
    if (!env) return undefined;
    const key = Object.keys(env).find(
      (candidate) => candidate.toLowerCase() === name.toLowerCase(),
    );
    return key === undefined ? undefined : env[key];
  }

  function unquote(part) {
    return part.trim().replace(/^"(.*)"$/, "$1");
  }

  function findFixture(name, env) {
    const raw = envValue(env ?? process.env, "PATH") ?? "";
    for (const part of raw.split(path.delimiter)) {
      const dir = unquote(part);
      if (dir === "") continue;
      const candidate = path.win32.join(dir, name);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // 该 PATH 项下没有候选：继续找下一项。
      }
    }
    return undefined;
  }

  function resolveBash() {
    if (cachedBash !== undefined) return cachedBash;
    const execPath = originalExecFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
    const gitRoot = path.resolve(execPath, "..", "..", "..");
    for (const parts of [
      ["bin", "bash.exe"],
      ["usr", "bin", "bash.exe"],
    ]) {
      const candidate = path.join(gitRoot, ...parts);
      if (fs.existsSync(candidate)) {
        cachedBash = candidate;
        return candidate;
      }
    }
    throw new Error("R7_POSIX_FIXTURE: 找不到 Git for Windows 的 bash.exe：" + gitRoot);
  }

  function logHit(command, fixture, args, env) {
    const logPath = envValue(env, "R7_POSIX_FIXTURE_LOG");
    if (!logPath) return;
    try {
      fs.appendFileSync(
        logPath,
        JSON.stringify({
          marker: "R7_POSIX_FIXTURE_HIT",
          command,
          fixture,
          argCount: args.length,
          firstArg: typeof args[0] === "string" ? args[0] : "",
        }) + String.fromCharCode(10),
        "utf8",
      );
    } catch {
      // 证据日志不可写不应改变被测脚本的行为。
    }
  }

  function redirectGh(command, args, env, options) {
    if ((options && options.shell) || /[\\/]/.test(command)) {
      throw new Error(
        "R7_GH_FIXTURE_MISSING: 拒绝派发真实 gh（" + command + "）：测试只允许 PATH 上的 bash 夹具",
      );
    }
    const fixture = findFixture("gh", env);
    if (fixture === undefined) {
      throw new Error(
        "R7_GH_FIXTURE_MISSING: PATH 上找不到 gh 夹具，已在派发外部进程前失败：" + command,
      );
    }
    logHit(command, fixture, args, env);
    return { command: resolveBash(), args: [fixture, ...args] };
  }

  function redirectGit(command, args, env) {
    const fixture = findFixture("git", env);
    if (fixture === undefined) return undefined;
    logHit(command, fixture, args, env);
    return { command: resolveBash(), args: [fixture, ...args] };
  }

  function redirect(command, args, options) {
    if (typeof command !== "string" || command === "") return undefined;
    const stem = path.win32
      .basename(command)
      .toLowerCase()
      .replace(/\.(?:exe|cmd|bat|com)$/, "");
    if (stem !== "gh" && stem !== "git") return undefined;
    const env = options && options.env !== undefined ? options.env : process.env;
    return stem === "gh"
      ? redirectGh(command, args, env, options)
      : redirectGit(command, args, env);
  }

  function wrapSync(original) {
    return function wrapped(command, args, options) {
      const argv = Array.isArray(args) ? args : [];
      const opts = Array.isArray(args) ? options : args;
      const mapped = redirect(command, argv, opts);
      if (mapped === undefined) return original.call(childProcess, command, args, options);
      return original.call(childProcess, mapped.command, mapped.args, opts);
    };
  }

  childProcess.execFileSync = wrapSync(originalExecFileSync);
  childProcess.spawnSync = wrapSync(originalSpawnSync);
  syncBuiltinESMExports();
}
