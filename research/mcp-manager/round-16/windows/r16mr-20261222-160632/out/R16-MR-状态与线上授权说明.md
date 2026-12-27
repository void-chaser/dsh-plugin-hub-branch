# R16-MR 状态、授权缺口与维护者审批检查点说明

日期：2026-12-22（Asia/Shanghai）。当前状态：**`READY-FOR-REVIEW`**（本地提案准备与技术自审完成，**尚未线上查询或送审**）。

## 1. 已完成阶段

- **第一阶段（冻结证据核验与研究收尾）**：已完成。见 [phase1-frozen-verification.txt](../evidence/phase1-frozen-verification.txt)。
  - `main` 干净（`952447f9…`）；`worktrees/r16-mcp-import` detached、`87` 项、`0` 暂存、tree `058cb058…`、包子树 `4df93eeb…`、索引 `5d8fec7f…`、受保护配置 `2ad54988…`、构建入口 `491ff949…`（392,548 B）。
  - 历史清单复算一致：M1 `11/11`（`e78ccc55…`）、M2 `15/15`（`60596c2c…`）、M2.1 `21/21`（`b493a4ed…`）。
  - 已核对主控接纳事实：47 固定输入、68 固定断言（39 直接、29 路由；16 子集对照）、13/13 主控对照、`current` 68/68（exit 0）、`target` 51/68 与 17 项预期差异（exit 1）。两项 M2.1 工具限制（外层不校验失败原因、JSON 克隆隐藏 `undefined` 自有键）已转入批准后正式测试要求，未重启研究工具修复。
  - 本地 `research/upstream-issues.jsonl` 检索 `mcpServers|import/json|parseClaudeJson|包裹|外壳` 命中 `0` 条（仅本地快照，不代表目标仓库线上无对应 Issue）。
- **第二阶段（送审提案最终修订）**：已完成。见 [R16-MR-最终送审提案-Issue正文.md](R16-MR-最终送审提案-Issue正文.md)。
  - A/B 已拆为两个可直接 `JSON.parse` 的合法 JSON，无注释。
  - 禁用项提示已改为要求确认是否启用或排除该项，不劝删 `enabled:false`，中英文一致。
  - 仅围绕 A / B / C 三项决策，完整列出 8 项受保护现有行为与不承诺所有 400 零写入/零会话变化。
- **第三阶段（技术方案自审）**：已完成。见 [R16-MR-技术方案自审.md](R16-MR-技术方案自审.md)（非正式批准）。

## 2. 未启动阶段与停点原因

- **第四阶段（线上定位原 Issue 与申请评审）**：**未执行**。本轮未获用户明确的 GitHub 线上读取/评论/标签授权，按任务书要求停止线上操作，**未调用 `gh`、未访问 GitHub、未操作 `void-chaser/dsh-plugin-hub` 或 `wingsky-1/dsh-plugin-hub`、未建 Issue、未打标、未发帖**。
- **第五阶段（维护者人工审批检查点）**：待第四阶段送审完成后触发。
- **第六阶段（批准结果核实）**与 **第七阶段（实施前收口）**：**未启动**（严格依赖维护者本人批准）。

## 3. 继续进入第四阶段所需的最小授权

若希望由 Agent 代为线上定位并提交评审，请用户明确授权以下范围（**仅限 `void-chaser/dsh-plugin-hub`，绝不触碰 `wingsky-1/dsh-plugin-hub`**）：

1. **只读授权**：允许使用 `gh` CLI 检查 `void-chaser/dsh-plugin-hub` 当前登录身份、权限、标签体系及搜索匹配 MCP Manager `mcpServers` 包装导入 400 的原 Issue（确认唯一匹配及是否已有同类提案/批准记录）。
2. **写入授权（可选分步或一并授予）**：若找到唯一匹配原 Issue、仓库存在 `needs-proposal-review` 标签且尚无重复提案，允许在该原 Issue 发布 [R16-MR-最终送审提案-Issue正文.md](R16-MR-最终送审提案-Issue正文.md) 作为评论，并添加 `needs-proposal-review` 标签，随后重新只读读取确认结果。
   - 若无匹配、存在多个候选、缺少标签或权限不足，Agent 将停止写入并返回候选列表与缺口，不自行建新 Issue 或改标签体系。

## 4. 维护者人工审批提醒（第五阶段用）

送审完成后，必须由**维护者本人**完成：
- 审核提案中的 **A / B / C** 三项决策并确认批准范围；
- 若同意，本人添加 `approved` 标签并解除 `needs-proposal-review`；
- Agent 永不代打 `approved` / `api-approved`，不自行解除待审，不进入 R16-M3。

## 5. 不变状态

- `BUG-MCP-03` 未关闭、`#20` 未关闭、R15B 阻塞状态不变、合并与发行仍 **NO-GO**。
- 未修改正式产品源码、正式测试、API、版本、依赖、锁文件、CI、门禁或历史证据，未干扰第十五轮研究区。
