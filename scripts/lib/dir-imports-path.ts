#!/usr/bin/env node
/**
 * dir-imports-path — verify-dir-imports 相对路径归属的纯函数（Windows 专项 A.3）。
 *
 * 为什么独立成库：verify-dir-imports.mjs 顶层即执行 CLI，单测无法 import 它；而「rel() 已归一化
 * 为 `/`，却拿 path.sep（win32 为 `\\`）比较」这条 bug 的回归必须在两种分隔符下都被钉住。
 * 这里只做无副作用的字符串归一：原生 relative() 结果按调用方给出的平台分隔符转成 `/` 形式，
 * 再按精确边界判断 client 子树；门禁的 rel() 与归属判断共用同一个分隔符参数，避免再漂移。
 */

/** 把原生 relative() 结果按给定平台分隔符转成 `/` 形式（POSIX 的 sep 也是 `/`）。 */
export function toPosixRelative(nativeRelativePath: string, separator: string): string {
  if (separator === "") throw new Error("separator 不能为空");
  return nativeRelativePath.split(separator).join("/");
}

/**
 * 相对路径是否落在 `src/client/` 子树。
 *
 * `separator` 是产生该相对路径的平台分隔符（通常传 `path.sep`）：Windows 的 `client\\ui.ts`
 * 与 POSIX 的 `client/ui.ts` 归一后都必须命中。只认精确的 `client/` 前缀：src 根的普通文件
 * `client`、相似前缀 `client2/…` / `client-old/…`、嵌套的 `server/client/…` 都不是 client 子树，
 * 不得借本条跳过「未覆盖源文件」判据。
 */
export function isClientSubtreeSource(relativePath: string, separator: string = "/"): boolean {
  return toPosixRelative(relativePath, separator).startsWith("client/");
}
