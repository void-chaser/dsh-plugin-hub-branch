#!/usr/bin/env node
/**
 * dir-imports-path 的定向回归（Windows 专项 A.3）。
 *
 * 钉住两种平台分隔符的原生 relative() 产物经归一后都能命中 `client/` 子树；同时钉住精确边界：
 * `client2/`、`client-old/`、`server/client/` 等相似前缀/嵌套目录不是 client 子树，不能被跳过。
 * 真实 fixture 上的「带 client 认领仍拦截违规」由 verify-dir-imports-criteria.test.ts 覆盖。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { isClientSubtreeSource, toPosixRelative } from "../lib/dir-imports-path.ts";

test("两种分隔符：原生相对路径归一后都命中 client/ 子树（含嵌套）", () => {
  for (const [nativePath, separator] of [
    ["client/ui.ts", "/"],
    ["client/ui/widget.ts", "/"],
    ["client\\ui.ts", "\\"],
    ["client\\ui\\widget.ts", "\\"],
  ] as const) {
    const normalized = toPosixRelative(nativePath, separator);
    assert.equal(normalized, normalized.split("\\").join("/"), "归一后不得残留反斜杠");
    assert.ok(normalized.startsWith("client/"), normalized);
    assert.equal(isClientSubtreeSource(nativePath, separator), true, nativePath);
  }
});

test("win32 / posix 的 path.relative 产物配各自 sep 都判 client 子树", () => {
  const winRel = win32.relative(
    "C:\\repo\\packages\\pkg\\src",
    "C:\\repo\\packages\\pkg\\src\\client\\ui.ts",
  );
  assert.equal(winRel, "client\\ui.ts");
  assert.equal(isClientSubtreeSource(winRel, win32.sep), true);
  const posixRel = posix.relative("/repo/packages/pkg/src", "/repo/packages/pkg/src/client/ui.ts");
  assert.equal(posixRel, "client/ui.ts");
  assert.equal(isClientSubtreeSource(posixRel, posix.sep), true);
});

test("精确边界：client/ 单独子树命中；相似前缀、嵌套 client 与 src 根同名文件不算", () => {
  for (const sep of ["/", "\\"]) {
    const join = (...parts: string[]) => parts.join(sep);
    for (const hit of [join("client", "ui.ts"), join("client", "a", "b.ts")]) {
      assert.equal(isClientSubtreeSource(hit, sep), true, hit);
    }
    for (const miss of [
      "client",
      join("client2", "ui.ts"),
      join("client-old", "ui.ts"),
      join("client_extra", "ui.ts"),
      "clientx.ts",
      join("clientish", "ui.ts"),
      join("server", "client", "ui.ts"),
      join("server", "client2", "ui.ts"),
      join("shared", "client", "ui.ts"),
    ]) {
      assert.equal(isClientSubtreeSource(miss, sep), false, miss);
    }
  }
});

test("非法 separator fail-closed（不静默拼回原串）", () => {
  assert.throws(() => toPosixRelative("client/ui.ts", ""), /separator 不能为空/);
});
