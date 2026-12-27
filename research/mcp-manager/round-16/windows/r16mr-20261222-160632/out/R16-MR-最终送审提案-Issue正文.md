> 状态：本地最终送审正文，尚未线上发布，不是已批准或已实施的产品修复。目标仓库：`void-chaser/dsh-plugin-hub`。原 Issue 编号：**待定位确认**（`BUG-MCP-03` 为本地维护编号，不借用 `#8`、`#17`、`#20` 或其他 Issue）。

# 提案：让 MCP 粘贴导入向后兼容无歧义的单层 `mcpServers` 包装

## 本次请维护者裁决的三项决策

- **决策 A（主变更）**：在公开配置面导出 `parseClaudeJson` 增加向后兼容、无歧义的**单层 `mcpServers` 包装**支持，保持现有合法裸输入不变。
- **决策 B（新包装禁用项策略）**：新包装内若存在显式 `"enabled": false` 的条目，建议在**解析阶段整批拒绝（HTTP 400）并明确提示**，不静默启用。
- **决策 C（范围隔离）**：批量事务/回滚、覆盖浅合并、旧裸输入 `enabled:false` 既有行为、作用域（含非法 `scope`/`cwd`）及会话重绑**独立评审，不混入本次补丁**。

## 最小对照（两个可直接解析的合法 JSON）

示例 A（裸映射）：

```json
{
  "demo": {
    "command": "example-mcp",
    "args": ["alpha"]
  }
}
```

示例 B（单层 `mcpServers` 包装）：

```json
{
  "mcpServers": {
    "demo": {
      "command": "example-mcp",
      "args": ["alpha"]
    }
  }
}
```

- **现状**：界面与文档称“mcpServers JSON 导入”，但当前 `parseClaudeJson` 仅接受顶层裸映射。示例 A 可解析；示例 B 返回 HTTP 400 `server "mcpServers": unsupported entry (need command or url)`。
- **目标**：示例 B 剥离一层外壳后，与示例 A 生成相同的条目、字段映射与顺序。离线研究断言已在未改构建制品上确认该预期差异（本提案不是已完成的修复）。

## 拟议解析规则与拒绝边界

在 `JSON.parse` 之后、现有逐项映射与 `normalizeServer` 之前判断，不修改调用方入参，不在 UI 预先偷偷剥壳，**不递归**：

1. 根为普通对象，且唯一顶层键为 `mcpServers`。
2. 其值为**非空**普通对象映射。
3. 其值不是旧式单个服务器入口：仅当 `typeof value.command === "string"` 或 `typeof value.url === "string"` 时视为名为 `mcpServers` 的裸服务器（避免误判内层名为 `command`、`url`、`mcpServers` 的对象值服务器）。
4. 满足以上条件才剥离一层，后续沿用现有 stdio / streamable-http 映射与 `normalizeServer`。

| 输入形状 | 目标行为 |
| --- | --- |
| 合法裸映射（单条、多条、含未知字段的旧同名项、合法兄弟） | 保持现状 |
| 顶层 `{}` | 保持现有空成功语义 |
| 裸入口名为 `mcpServers`（字符串 `command` 或 `url`，带或不带合法兄弟） | 仍按裸映射处理；字符串入口优先 |
| 唯一顶层 `mcpServers` + 非空映射（含内层对象值名为 `command`/`url`/`mcpServers`） | 剥一层；按原键序映射；HTTP 的 `sourceEnv` 仅在映射中间态记录键名，规范化原对象无此自有字段 |
| 空包装 `{"mcpServers":{}}`、双层包装 | 解析阶段拒绝（HTTP 400），不剥成空成功、不递归 |
| 外层混用兄弟服务器或元数据（两种键序） | 解析阶段拒绝（HTTP 400），不静默吞项 |
| 内层非对象 / 缺有效入口 | 解析阶段拒绝，定位内层键名，不调用 add/update |
| 内层非法服务器名 / 不支持协议（如 `ws://`） | 结构解析通过，逐项规范化阶段拒绝并报原规则 |
| 根为 null / 数组 / 基础类型、畸形 JSON | 保持拒绝 |

## 明确保护的现有行为

1. 合法同名 `mcpServers` 服务器。
2. 合法兄弟服务器和旧未知字段。
3. 根空对象 `{}` 现有语义。
4. `project` / `global` 作用域隔离。
5. 重复导入默认跳过（返回 `skipped`）。
6. 严格 JSON 布尔 `overwrite: true` 才覆盖（`"true"`、`1`、省略均跳过；粘贴界面不发送 `overwrite`）。
7. 双条映射顺序及既有字段映射（含 `sourceEnv` 不进入规范化结果）。
8. 非回环身份准入及现有路由围栏边界。

## 禁用项提示与中英文文案

若维护者批准决策 B，新包装内显式 `enabled:false` 的条目将整批拒绝并给出以下提示（不静默启用，也不直接建议删除 `enabled:false`）：

- **中文**：`服务器 {name} 标记为 enabled:false，本批未导入。请先确认是否允许启用；如需保持禁用，请将该项排除在本次导入之外。`
- **英文**：`Server {name} is marked enabled:false. Nothing was imported. Confirm before enabling it; omit this entry to keep it out of this import.`

配套界面/说明文案：

- 说明：中「支持裸映射或单层 mcpServers 包装；不合并其他顶层字段。」／英 “Supports a bare map or a single mcpServers wrapper; other top-level keys are not merged.”
- 空包装：中「mcpServers 中没有任何服务器条目。」／英 “mcpServers contains no server entries.”
- 混合格式：中「不支持 mcpServers 包装与同级键混用；请只保留 mcpServers 映射或改用裸映射。」／英 “Mixing an mcpServers wrapper with sibling keys is not supported; keep only the mcpServers map or use a bare map.”

> 既有行为披露：旧裸输入即使显式写 `enabled:false`，也会在当前映射中丢失并在规范化后变为 `enabled:true`。是否修改旧裸行为属于兼容变更，归入决策 C 独立评审。

## 风险、副作用披露与回滚边界

- **公开行为与启动副作用**：`parseClaudeJson` 是已登记的配置面公开导出；导入路由部分输入将从 HTTP 400 变为 HTTP 200，保存成功后在 `enabled !== false` 时可能触发服务器启动/连接流程。因此须按仓库规则先完成方案评审，由维护者本人添加 `approved` 并解除 `needs-proposal-review` 后另行派发实施。
- **不承诺所有 HTTP 400 零写入或零会话变化**：格式映射失败本身不调用 `add`/`update`，但路由在解析前只要收到非空 `cwd`（包括界面全局模式携带 `cwd`）即可能调用 `setSession(cwd)`；且既有逐项规范化/保存路径在后项非法名或不支持协议返回 400 时，前项可能已落盘。
- **不扩大范围**：不新增公开导出、依赖、传输、配置版本或存储结构变更。
- **回滚**：回退代码可恢复“仅认裸映射”的解析行为，但**不会自动撤销已经导入的配置条目**；如需清理须备份后手工移除对应条目。

## 批准后正式测试与验收要求

实施仅在获批后于独立工作树进行，并须补齐：

1. **解析与规范化**：合法 JSON A/B 等价、双条顺序、保留名区分、所有拒绝边界与阶段；在 **JSON 序列化前**直接用 `Object.hasOwn` 验证规范化原对象不存在 `sourceEnv` 自有字段（含 `undefined` 值）。
2. **失败判据**：断言须逐项核实失败阶段、HTTP 状态、动作事件与诊断文案，不得只凭退出码或失败 ID 集合判断。
3. **真实落盘与新 Store 重读**：使用真实导入路由与隔离磁盘配置文件，配合独立新 Store 重读验证项目/全局归属、默认跳过、严格布尔 `overwrite: true` 及新包装禁用项零写入。
4. **客户端与门禁**：客户端控制器、双语文案与仓库适用正式测试及门禁，附真实退出码；内存记录器不能替代最终落盘验收。

## 请求维护者确认

请审阅上述 **A / B / C** 三项决策并明确批准范围。若同意，请维护者本人添加 `approved` 标签并解除 `needs-proposal-review`；如需调整或仅部分批准，请评论具体要求。
