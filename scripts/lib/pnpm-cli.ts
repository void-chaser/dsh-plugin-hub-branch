/**
 * pnpm CLI 的可执行入口解析（Windows 专项）。
 *
 * 为什么需要它：Windows 上 `pnpm` 是 `pnpm.cmd` 批处理 shim，而 Node 的 `spawnSync` /
 * `execFileSync` 不带 shell 时不能直接执行 `.cmd`（Node 22+ 之后报 EINVAL）；PATH 上只有
 * `pnpm.cmd` 而没有 `pnpm` 可执行文件时，直接 spawn "pnpm" 会 ENOENT。`pnpm run` 启动时
 * `npm_execpath` 指向真实 CLI 的 JS 入口（scripts/gate/pack-check.ts 已按这条可信入口走
 * node + 入口），而直接 `node scripts/...` 启动时该变量缺失，必须自己从 PATH 上的 shim
 * 找回 JS 入口。
 *
 * 只做解析、不做启动：调用方一律把结果作为 `(command, prefixArgs)` 参数数组传给
 * spawnSync/execFileSync（不拼 shell 命令），因此含空格的路径不需要转义。POSIX 保持原样。
 */
import { existsSync, readFileSync } from "node:fs";
import { win32 as pathWin32 } from "node:path";

export interface PnpmInvocation {
  command: string;
  prefixArgs: string[];
}

export interface PnpmInvocationOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  execPath?: string;
  fileExists?: (path: string) => boolean;
  readFile?: (path: string) => string;
}

/** 与 pack-check.ts 同一条认定：npm_execpath 的 basename 必须恰是 pnpm 的 JS 入口。 */
const PNPM_JS_ENTRY = /^pnpm\.(?:cjs|mjs|js)$/i;

/** 入口必须是绝对路径且 basename 完整匹配（not-pnpm.js、pnpm.cjs.bak 都不算）；存在性由调用点检查。 */
function isPnpmJsEntry(file: string): boolean {
  return pathWin32.isAbsolute(file) && PNPM_JS_ENTRY.test(pathWin32.basename(file));
}
const DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD";

/** Windows 环境变量名大小写不敏感；显式传入的 env（测试/子进程）是普通对象，这里自己归一。 */
function envValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const exact = env[name];
  if (exact !== undefined) return exact;
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : env[key];
}

/**
 * 从 PATH 上的批处理 shim 里解析它真正要跑的 pnpm JS 入口。
 *
 * 只认绝对路径且磁盘上确实存在的 `pnpm.<c|m>js` 字面量（先剥掉外层引号）；典型写法是
 * npm 生成的 `"%dp0%\\node_modules\\pnpm\\bin\\pnpm.cjs"` 与本机带的
 * `"%dp0%\\pnpm.mjs"`，也支持 shim 里直接写好的绝对路径。`%~dp0` / `%dp0%` 会先展开成
 * shim 自身所在目录。解析不出来就返回 undefined（该候选跳过，最终由调用方 fail-closed）。
 */
function pnpmEntryFromShim(
  shimPath: string,
  readFile: (path: string) => string,
  fileExists: (path: string) => boolean,
): string | undefined {
  let text: string;
  try {
    text = readFile(shimPath);
  } catch {
    return undefined;
  }
  const shimDir = pathWin32.dirname(shimPath);
  const expanded = text
    .replace(/%~dp0/gi, () => `${shimDir}\\`)
    .replace(/%dp0%/gi, () => `${shimDir}\\`);
  // 批处理注释（REM / @REM / ::）里的旧路径不是执行入口，先丢弃再找引用。
  const active = expanded
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:@?rem(?:\s|$)|::)/i.test(line))
    .join("\n");
  const candidates: string[] = [];
  for (const match of active.matchAll(/"([^"\r\n]*pnpm\.[cm]?js)"/gi)) {
    candidates.push(match[1]);
  }
  // 极少数手写 shim 不给路径加引号；只在无空格的裸路径上兜底。
  for (const match of active.matchAll(
    /(?:^|\s)([A-Za-z]:\\[^\s"']*?pnpm\.[cm]?js)(?=[\s"']|$)/gim,
  )) {
    candidates.push(match[1]);
  }
  for (const raw of candidates) {
    const candidate = pathWin32.normalize(raw.trim());
    // 完整文件名 + 绝对路径 + 磁盘上确实存在，三者缺一不可；缺文件的引用跳过继续找。
    if (isPnpmJsEntry(candidate) && fileExists(candidate)) return candidate;
  }
  return undefined;
}

/** PATH 上的可执行扩展名：优先 PATHEXT（统一小写去重），空/无有效项时回落到常见的四种。 */
function pathExtensions(env: NodeJS.ProcessEnv): string[] {
  const raw = envValue(env, "PATHEXT") ?? DEFAULT_PATHEXT;
  const extensions = [
    ...new Set(
      raw
        .split(";")
        .map((ext) => ext.trim().toLowerCase())
        .filter((ext) => ext.startsWith(".")),
    ),
  ];
  if (extensions.length === 0) return [".com", ".exe", ".bat", ".cmd"];
  return extensions;
}

/** PATH 按 Windows 规则以 `;` 分隔；去掉首尾空白与包裹目录的双引号，空目录跳过。 */
function pathDirectories(env: NodeJS.ProcessEnv): string[] {
  const raw = envValue(env, "PATH") ?? "";
  return raw
    .split(";")
    .map((rawDir) => rawDir.trim().replace(/^"(.*)"$/, "$1"))
    .filter((dir) => dir !== "");
}

/** 查 PATH 候选时需要的副作用入口（都可由 options 注入，纯解析逻辑因此可单测）。 */
interface PnpmPathContext {
  execPath: string;
  fileExists: (path: string) => boolean;
  readFile: (path: string) => string;
}

const DIRECT_PNPM_EXTENSIONS = new Set([".exe", ".com"]);
const NODE_PNPM_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);
const SHIM_PNPM_EXTENSIONS = new Set([".cmd", ".bat"]);

/** `pnpm run` 启动的可信入口：npm_execpath 是 pnpm 的 JS 文件时直接 node 执行它。 */
function invocationFromNpmExecPath(
  env: NodeJS.ProcessEnv,
  execPath: string,
  fileExists: (path: string) => boolean,
): PnpmInvocation | undefined {
  const npmExecPath = envValue(env, "npm_execpath");
  if (npmExecPath === undefined || !isPnpmJsEntry(npmExecPath)) return undefined;
  const candidate = pathWin32.normalize(npmExecPath);
  // 只有真正存在的 JS 文件才是可信入口；无效值走 PATH 的已验证候选，绝不信任。
  if (!fileExists(candidate)) return undefined;
  return { command: execPath, prefixArgs: [candidate] };
}

function invocationFromShimCandidate(
  candidate: string,
  context: PnpmPathContext,
): PnpmInvocation | undefined {
  const entry = pnpmEntryFromShim(candidate, context.readFile, context.fileExists);
  if (entry === undefined) return undefined;
  return { command: context.execPath, prefixArgs: [entry] };
}

/** 把一个存在的 PATH 候选按扩展名翻译成可直传 spawn/execFile 的调用；不认识/解析不出就跳过。 */
function invocationForCandidate(
  candidate: string,
  ext: string,
  context: PnpmPathContext,
): PnpmInvocation | undefined {
  if (!context.fileExists(candidate)) return undefined;
  if (DIRECT_PNPM_EXTENSIONS.has(ext)) return { command: candidate, prefixArgs: [] };
  if (NODE_PNPM_EXTENSIONS.has(ext)) return { command: context.execPath, prefixArgs: [candidate] };
  if (SHIM_PNPM_EXTENSIONS.has(ext)) return invocationFromShimCandidate(candidate, context);
  return undefined;
}

function invocationFromPath(
  env: NodeJS.ProcessEnv,
  context: PnpmPathContext,
): PnpmInvocation | undefined {
  const extensions = pathExtensions(env);
  for (const dir of pathDirectories(env)) {
    for (const ext of extensions) {
      const candidate = pathWin32.join(dir, `pnpm${ext}`);
      const invocation = invocationForCandidate(candidate, ext, context);
      if (invocation !== undefined) return invocation;
    }
  }
  return undefined;
}

/**
 * 解析调用 pnpm 所需的 `{ command, prefixArgs }`：最终执行
 * `spawn/execFile(command, [...prefixArgs, ...args], { shell: false })`。
 *
 * - 非 win32：原样 `{ command: "pnpm", prefixArgs: [] }`（行为不变）。
 * - win32 且 `npm_execpath` 是 pnpm JS 入口（`pnpm run` 启动）：`node <入口>`，与 pack-check 一致。
 * - win32 且缺失（直接 `node` 启动）：按 PATH × PATHEXT 找 `pnpm.exe`（直接执行）或
 *   `pnpm.cmd`/`pnpm.bat`（读 shim，取其中 JS 入口后用 `node <入口>`）。
 * - 都解析不出：抛错，由调用方按门禁故障处理（不退回到 `shell: true` 拼命令）。
 */
export function resolvePnpmInvocation(options: PnpmInvocationOptions = {}): PnpmInvocation {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") return { command: "pnpm", prefixArgs: [] };

  const env = options.env ?? process.env;
  const execPath = options.execPath ?? process.execPath;
  const fileExists = options.fileExists ?? existsSync;
  const fromNpmExecPath = invocationFromNpmExecPath(env, execPath, fileExists);
  if (fromNpmExecPath !== undefined) return fromNpmExecPath;

  const context: PnpmPathContext = {
    execPath,
    fileExists,
    readFile: options.readFile ?? ((path: string) => readFileSync(path, "utf8")),
  };
  const fromPath = invocationFromPath(env, context);
  if (fromPath !== undefined) return fromPath;

  throw new Error(
    "未找到可用的 pnpm CLI：npm_execpath 未指向存在的 pnpm JS 入口（绝对路径，basename 须为 pnpm.js/pnpm.cjs/pnpm.mjs），且 PATH 上没有可解析出有效 JS 入口的 pnpm.cmd/pnpm.bat 或可直跑的 pnpm.exe/pnpm.com（可用 pnpm run 启动以提供 npm_execpath）",
  );
}
