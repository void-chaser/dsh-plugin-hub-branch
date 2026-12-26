/**
 * dsh-mcp-manager — server/shared/tool-names.ts：模型可见注册名的唯一派生点。
 *
 * 为什么落共享层：中间层转发与虚拟单元注册都按同一个名字查表，规则一旦出现第二份，
 * 某些工具就会永远查不到——名字是键，不是展示文本。
 *
 * 为什么不进 constants.ts：本文件依赖 node:crypto（超长名的哈希回退），而 constants.ts
 * 处在 config 域的模块求值路径上，必须保持零 import。
 */

import { createHash } from "node:crypto";

/** DeepSeek 函数名契约：最多 64 字符、仅 [A-Za-z0-9_-]。 */
const MAX_PUBLIC_NAME_LENGTH = 64;
const INVALID_NAME_CHARS = /[^A-Za-z0-9_-]/g;
const HASH_LENGTH = 12;

/** 注册名前缀（mcp__<id>__<tool> 的唯一常量源，与 publicToolName 同源）。 */
export const MCP_TOOL_PREFIX = "mcp__";
/** id 段与工具段之间的分隔符（mcp__<id>__<tool>）。 */
export const MCP_TOOL_SEPARATOR = "__";

/** 注册名按分隔符切分后的单个候选（segment 与 tool 均非空）。 */
export interface RegisteredToolSplit {
  readonly segment: string;
  readonly tool: string;
}

/** 从 (serverName, rawName) 派生模型可见的公开工具名。 */
export function publicToolName(serverName: string, rawName: string): string {
  const joined = `${MCP_TOOL_PREFIX}${serverName}${MCP_TOOL_SEPARATOR}${rawName}`;
  const normalized = joined.replace(INVALID_NAME_CHARS, "_");
  if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized;
  const hash = createHash("sha256")
    .update(`${serverName}\0${rawName}`)
    .digest("hex")
    .slice(0, HASH_LENGTH);
  return `${normalized.slice(0, MAX_PUBLIC_NAME_LENGTH - HASH_LENGTH - 1)}_${hash}`;
}

/**
 * 枚举注册名 `mcp__<segment>__<tool>` 的全部合法切分点（segment 与 tool 均非空）。
 *
 * 不能只取首个 `__`：官方 serverName 允许 `_`（默认随机 id 来自 base64url，含 `_`）。
 * 当 id 以 `_` 结尾（如 `oC9T1AVzO3E_`）或内含 `__` 时，首个 `__` 会错切为较短段，
 * 导致与自有集合失配并同时击穿可见性遮罩与 pre-execute 守卫（BUG-MCP-01）。
 * 按重叠步进（`separator + 1`）扫描可覆盖连续下划线边界。
 */
export function splitAllRegisteredNames(name: string): RegisteredToolSplit[] {
  if (typeof name !== "string" || !name.startsWith(MCP_TOOL_PREFIX)) return [];
  const rest = name.slice(MCP_TOOL_PREFIX.length);
  const candidates: RegisteredToolSplit[] = [];
  let fromIndex = 1;
  while (fromIndex < rest.length) {
    const separator = rest.indexOf(MCP_TOOL_SEPARATOR, fromIndex);
    if (separator === -1) break;
    const tool = rest.slice(separator + MCP_TOOL_SEPARATOR.length);
    if (tool === "") break;
    candidates.push({ segment: rest.slice(0, separator), tool });
    fromIndex = separator + 1;
  }
  return candidates;
}

/**
 * 返回注册名中所有命中 `isOwnedServerId` 的 `(segment, tool)` 候选。
 *
 * - `0` 个：不属于本插件（共存边界，不得隐藏或拦截官方/兄弟插件工具）；
 * - `1` 个：在当前自有集合内唯一归属；
 * - `>1` 个：多个自有 id 均可前缀匹配同一注册名（存在归属歧义），调用方须 fail-closed，
 *   不得任取首个匹配。
 */
export function matchOwnedRegisteredTools(
  name: string,
  isOwnedServerId: (id: string) => boolean,
): RegisteredToolSplit[] {
  const candidates = splitAllRegisteredNames(name);
  if (candidates.length === 0) return [];
  return candidates.filter((candidate) => isOwnedServerId(candidate.segment));
}
