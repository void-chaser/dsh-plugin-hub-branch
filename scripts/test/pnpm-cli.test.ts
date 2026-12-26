#!/usr/bin/env node
/**
 * pnpm CLI 入口解析的定向回归（Windows 门禁启动 A.2）。
 *
 * 为什么要有纯函数用例：resolvePnpmInvocation 同时承担「pnpm run 给了 npm_execpath」与
 * 「直接 node 启动没有 npm_execpath」两条入口；Windows 上后者必须从 PATH 上的 pnpm.cmd
 * shim 里找回 JS 入口，不能再 spawn .cmd（EINVAL）或裸 pnpm（ENOENT）。这里用假 fs 钉住
 * 解析矩阵（含空格路径、相似前缀、解析失败不猜），另有一条 Windows 实机 spawn 用例证明
 * 参数数组直传不拆空格。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolvePnpmInvocation } from "../lib/pnpm-cli.ts";

/** 假 fs：Windows 路径大小写不敏感，统一按小写查表。 */
function fakeFs(files: Record<string, string>) {
  const table = new Map(Object.entries(files).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    fileExists: (p: string) => table.has(p.toLowerCase()),
    readFile: (p: string) => {
      const hit = table.get(p.toLowerCase());
      if (hit === undefined) throw new Error(`ENOENT: ${p}`);
      return hit;
    },
  };
}

test("非 win32：保持原样 pnpm，不读 npm_execpath、不碰文件系统", () => {
  const got = resolvePnpmInvocation({
    platform: "linux",
    env: { npm_execpath: "C:\\somewhere\\pnpm.cjs" },
    execPath: "/usr/bin/node",
    fileExists: () => {
      throw new Error("非 win32 不应扫描 PATH");
    },
    readFile: () => {
      throw new Error("非 win32 不应读 shim");
    },
  });
  assert.deepEqual(got, { command: "pnpm", prefixArgs: [] });
});

test("win32：npm_execpath 指向存在的 pnpm JS 入口（pnpm run 启动）→ node + 入口，路径含空格不拆", () => {
  const entry = "C:\\Program Files\\pnpm runtime\\node_modules\\pnpm\\bin\\pnpm.cjs";
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { npm_execpath: entry },
    execPath: "D:\\Apps\\Node JS\\node.exe",
    // 有效入口（绝对路径 + 完整 basename + 文件存在）优先，且不需要 PATH。
    ...fakeFs({ [entry]: "" }),
    readFile: () => {
      throw new Error("有 npm_execpath 时不应读 shim");
    },
  });
  assert.deepEqual(got, { command: "D:\\Apps\\Node JS\\node.exe", prefixArgs: [entry] });
});

test("win32：npm_execpath 只是后缀相似（not-pnpm.js）→ 不信任，回落已验证的 PATH 入口", () => {
  const exe = "C:\\Tools\\pnpm\\pnpm.exe";
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: {
      npm_execpath: "C:\\fake\\not-pnpm.js",
      PATH: "C:\\Tools\\pnpm",
      PATHEXT: ".EXE",
    },
    execPath: "D:\\node.exe",
    ...fakeFs({ "C:\\fake\\not-pnpm.js": "", [exe]: "" }),
  });
  assert.deepEqual(got, { command: exe, prefixArgs: [] });
});

test("win32：npm_execpath 是相对路径 → 即使同名文件存在也不信任；无其他候选即门禁故障", () => {
  assert.throws(
    () =>
      resolvePnpmInvocation({
        platform: "win32",
        env: { npm_execpath: "pnpm.cjs", PATH: "" },
        execPath: "D:\\node.exe",
        ...fakeFs({ "pnpm.cjs": "" }),
      }),
    /未找到可用的 pnpm CLI/,
  );
  const exe = "C:\\Tools\\pnpm\\pnpm.exe";
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { npm_execpath: "pnpm.cjs", PATH: "C:\\Tools\\pnpm", PATHEXT: ".EXE" },
    execPath: "D:\\node.exe",
    ...fakeFs({ "pnpm.cjs": "", [exe]: "" }),
  });
  assert.deepEqual(got, { command: exe, prefixArgs: [] });
});

test("win32：npm_execpath 指向磁盘上不存在的 pnpm.cjs → 回落已验证 PATH；无其他候选则抛错", () => {
  const missing = "C:\\missing\\node_modules\\pnpm\\bin\\pnpm.cjs";
  assert.throws(
    () =>
      resolvePnpmInvocation({
        platform: "win32",
        env: { npm_execpath: missing, PATH: "" },
        execPath: "D:\\node.exe",
        ...fakeFs({}),
      }),
    /未找到可用的 pnpm CLI/,
  );
  const exe = "C:\\Tools\\pnpm\\pnpm.exe";
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { npm_execpath: missing, PATH: "C:\\Tools\\pnpm", PATHEXT: ".EXE" },
    execPath: "D:\\node.exe",
    ...fakeFs({ [exe]: "" }),
  });
  assert.deepEqual(got, { command: exe, prefixArgs: [] });
});

test("win32：shim 注释（REM / @REM / ::）里的旧路径不是入口，只认真正的调用行", () => {
  const shimDir = "C:\\Users\\me\\npm";
  const shim = `${shimDir}\\pnpm.cmd`;
  const oldEntry = "C:\\old\\node_modules\\pnpm\\bin\\pnpm.cjs";
  const newEntry = `${shimDir}\\node_modules\\pnpm\\bin\\pnpm.cjs`;
  const call = '"D:\\Apps\\node.exe" "%dp0%\\node_modules\\pnpm\\bin\\pnpm.cjs" %*';
  // 三个注释前缀都必须被丢弃：若注释被当成候选，会命中存在的 oldEntry。
  for (const comment of ["REM", "@rem", "::"]) {
    const withComment = fakeFs({
      [shim]: ["@echo off", `${comment} "${oldEntry}" %*`, call].join("\r\n"),
      [oldEntry]: "",
      [newEntry]: "",
    });
    const got = resolvePnpmInvocation({
      platform: "win32",
      env: { PATH: shimDir, PATHEXT: ".CMD" },
      execPath: "D:\\node.exe",
      ...withComment,
    });
    assert.deepEqual(
      got,
      { command: "D:\\node.exe", prefixArgs: [newEntry] },
      `注释前缀 ${comment}`,
    );
  }
  const commentOnly = fakeFs({
    [shim]: ["@echo off", `REM "${oldEntry}" %*`, `:: "${oldEntry}" %*`].join("\r\n"),
    [oldEntry]: "",
  });
  assert.throws(
    () =>
      resolvePnpmInvocation({
        platform: "win32",
        env: { PATH: shimDir, PATHEXT: ".CMD" },
        execPath: "D:\\node.exe",
        ...commentOnly,
      }),
    /未找到可用的 pnpm CLI/,
    "只在注释里出现的旧路径不得被采用",
  );
});

test("win32：shim 首个引用缺失或名字不符时跳过，继续解析后面的有效入口", () => {
  const shimDir = "C:\\Users\\me\\npm";
  const shim = `${shimDir}\\pnpm.cmd`;
  const good = `${shimDir}\\alt\\pnpm.mjs`;
  const text = [
    "@echo off",
    '"D:\\node.exe" "%dp0%\\node_modules\\pnpm\\bin\\pnpm.cjs" %*',
    '"D:\\node.exe" "%dp0%\\fake\\not-pnpm.js" %*',
    '"D:\\node.exe" "%dp0%\\alt\\pnpm.mjs" %*',
  ].join("\r\n");
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { PATH: shimDir, PATHEXT: ".CMD" },
    execPath: "D:\\node.exe",
    ...fakeFs({
      [shim]: text,
      [`${shimDir}\\fake\\not-pnpm.js`]: "",
      [good]: "",
    }),
  });
  assert.deepEqual(got, { command: "D:\\node.exe", prefixArgs: [good] });
  // 只有缺失/名字不符的引用时不得退而采用它们。
  assert.throws(
    () =>
      resolvePnpmInvocation({
        platform: "win32",
        env: { PATH: shimDir, PATHEXT: ".CMD" },
        execPath: "D:\\node.exe",
        ...fakeFs({
          [shim]: text.replace(/^.*alt.*$/m, ""),
          [`${shimDir}\\fake\\not-pnpm.js`]: "",
        }),
      }),
    /未找到可用的 pnpm CLI/,
  );
});

test("win32：npm_execpath 缺失 → PATH 上的 pnpm.cmd shim 解析出含空格的 pnpm.mjs", () => {
  const shimDir = "C:\\Users\\me\\npm shim";
  const shim = `${shimDir}\\pnpm.cmd`;
  const entry = "C:\\Program Files\\WindowsApps\\runtime\\node_modules\\pnpm\\bin\\pnpm.mjs";
  const fs = fakeFs({
    [shim]: `@echo off\r\n"D:\\Apps\\NodeJS\\node.exe" "${entry}" %*\r\n`,
    [entry]: "",
  });
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { PATH: `C:\\Windows\\System32;"${shimDir}"`, PATHEXT: ".EXE;.CMD" },
    execPath: "D:\\Apps\\Node JS\\node.exe",
    ...fs,
  });
  assert.deepEqual(got, {
    command: "D:\\Apps\\Node JS\\node.exe",
    prefixArgs: [entry],
  });
});

test("win32：npm 生成的 shim（%~dp0 / %dp0%）展开为自身目录，取 pnpm.cjs", () => {
  const shimDir = "C:\\Users\\me\\AppData\\Roaming\\npm";
  const shim = `${shimDir}\\pnpm.cmd`;
  const entry = `${shimDir}\\node_modules\\pnpm\\bin\\pnpm.cjs`;
  const fs = fakeFs({
    [shim]: [
      "@ECHO off",
      "SET dp0=%~dp0",
      '"%_prog%"  "%dp0%\\node_modules\\pnpm\\bin\\pnpm.cjs" %* ',
    ].join("\r\n"),
    [entry]: "",
  });
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { PATH: shimDir, PATHEXT: ".CMD" },
    execPath: "D:\\node.exe",
    ...fs,
  });
  assert.deepEqual(got, { command: "D:\\node.exe", prefixArgs: [entry] });
});

test("win32：PATH 上的 pnpm.exe 直接作为 command，不走 node、不加前缀参数", () => {
  const exe = "C:\\Tools\\pnpm dir\\pnpm.exe";
  const fs = fakeFs({ [exe]: "" });
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { PATH: "C:\\Windows;C:\\Tools\\pnpm dir", PATHEXT: ".CMD;.EXE" },
    execPath: "D:\\node.exe",
    ...fs,
  });
  assert.deepEqual(got, { command: exe, prefixArgs: [] });
});

test("win32：npm_execpath 不是 pnpm JS（如 npm-cli.js）时忽略它，回落到 PATH 解析", () => {
  const exe = "C:\\Tools\\pnpm\\pnpm.exe";
  const fs = fakeFs({ [exe]: "" });
  const got = resolvePnpmInvocation({
    platform: "win32",
    env: { npm_execpath: "C:\\npm\\bin\\npm-cli.js", PATH: "C:\\Tools\\pnpm", PATHEXT: ".EXE" },
    execPath: "D:\\node.exe",
    ...fs,
  });
  assert.deepEqual(got, { command: exe, prefixArgs: [] });
});

test("win32：解析不出 JS 入口时抛错（不退回 shell / 不把 .cmd 当 command）", () => {
  const fs = fakeFs({
    "C:\\Windows\\pnpm.cmd": '@echo off\r\nnode "C:\\corepack\\corepack.cjs" pnpm %*\r\n',
  });
  assert.throws(
    () =>
      resolvePnpmInvocation({
        platform: "win32",
        env: { PATH: "C:\\Windows", PATHEXT: ".CMD" },
        execPath: "D:\\node.exe",
        ...fs,
      }),
    /未找到可用的 pnpm CLI/,
  );
});

if (process.platform === "win32") {
  test("Windows 实机：无 npm_execpath 时从含空格的 shim → 含空格的 pnpm.cjs，参数数组含空格不被拆", () => {
    const dir = mkdtempSync(join(tmpdir(), "dsh pnpm cli "));
    try {
      const cliDir = join(dir, "runtime dir");
      mkdirSync(cliDir);
      const cli = join(cliDir, "pnpm.cjs");
      writeFileSync(
        cli,
        'process.stdout.write(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: process.env.DSH_TEST_PNPM_ENV ?? null }));\nif (process.argv.slice(2).includes("--exit-7")) process.exit(7);\n',
      );
      const shimDir = join(dir, "shim dir");
      mkdirSync(shimDir);
      const shim = join(shimDir, "pnpm.cmd");
      writeFileSync(shim, `@echo off\r\n"${process.execPath}" "${cli}" %*\r\n`);
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        PATH: `${shimDir};${process.env.PATH ?? ""}`,
        PATHEXT: ".CMD",
      };
      delete env.npm_execpath;
      const inv = resolvePnpmInvocation({ platform: "win32", env, execPath: process.execPath });
      assert.equal(inv.command, process.execPath);
      assert.equal(inv.prefixArgs.length, 1);
      assert.equal(inv.prefixArgs[0].toLowerCase(), cli.toLowerCase());
      const args = [
        "--filter",
        "pkg name",
        "pack",
        "--pack-destination",
        join(dir, "out dir"),
        "",
        "--x=1 2",
        'q"uote',
      ];
      const res = spawnSync(inv.command, [...inv.prefixArgs, ...args], {
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, DSH_TEST_PNPM_ENV: "kept value" },
      });
      assert.equal(res.status, 0, `fake pnpm 启动失败：${res.error ?? ""}${res.stderr ?? ""}`);
      const got = JSON.parse(res.stdout);
      assert.deepEqual(got.argv, args, "参数数组逐项直传：含空格、空串、引号都不拆不改");
      assert.equal(got.cwd, dir);
      assert.equal(got.env, "kept value", "子进程环境应原样传给 pnpm CLI");
      // 非零退出码原样回传（门禁据此区分 exit 1/2），不吞成 0。
      const failed = spawnSync(inv.command, [...inv.prefixArgs, "--exit-7"], {
        cwd: dir,
        encoding: "utf8",
      });
      assert.equal(failed.status, 7);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
