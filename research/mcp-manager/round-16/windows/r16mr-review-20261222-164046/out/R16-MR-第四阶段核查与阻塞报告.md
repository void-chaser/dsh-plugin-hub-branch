# R16-MR 第四阶段线上核查与阻塞报告

日期：2026-12-22（Asia/Shanghai）。目标仓库：`void-chaser/dsh-plugin-hub`（`github.com`）。未触碰上游仓库 `wingsky-1/dsh-plugin-hub`。

**当前结论**：**未发布评论、未添加标签、未创建或重开 Issue、未核实批准，状态为 `BLOCKED`（停在第四阶段写入前）。** 不能标为 `WAITING-MAINTAINER`，也未进入 R16-M3 或 R16-M4。

## 1. 核查范围、身份与权限

- 输入核验：`handoff/35-windows-mcp-review-submit.txt`（`e6dbca56…`）、`handoff/35-mcp-import-comment.txt`（5,106 B，`5d091369…`）、`r16mr-20261222-160632/SHA256SUMS.txt`（4/4，`8984a818…`）均一致；`main` 干净（`952447f9…`），`worktrees/r16-mcp-import` 87 项/0 暂存。
- 当前登录身份：`gh api --hostname github.com user` 首次 `connectex` 超时（exit 1），重试成功（exit 0）：`login: "void-chaser"`（`type: User`）。
- 目标仓库权限：`gh api --hostname github.com repos/void-chaser/dsh-plugin-hub`（exit 0）：`archived: false`、`disabled: false`、`has_issues: true`、`private: false`、`default_branch: "main"`、`permissions: { admin: true, maintain: true, pull: true, push: true, triage: true }`。
- 全仓条目核查：`repos/void-chaser/dsh-plugin-hub/issues?state=all&per_page=100`（exit 0）共 **22** 项（**20 个 Issue** + **2 个已关闭 PR `#6`、`#7`**），无分页遗漏。

## 2. 两项实质性阻塞

### 阻塞 1：仓库中不存在匹配的原 Issue

按标题穷举全部 20 个 Issue，并逐个读取 4 个 MCP / Meta 条目全文与评论（`gh issue view`，均 exit 0）：

| 编号 | 状态 | 标题 | 评论数 | 关键词命中 | 判定 |
| --- | --- | --- | :---: | --- | --- |
| `#4` | CLOSED | 复核 MCP 管理器的目录一致性与依赖约束 | 0 | 无 | 排除（目录/依赖，已关闭） |
| `#8` | OPEN | DSH 0.3.0-rc.3 发布前验收：Windows 兼容性与真实插件功能（Meta） | 2 | 无 | 排除（Meta 总单，禁借用） |
| `#17` | OPEN | [dsh-mcp-manager] 分离快速接入的服务 cwd 和项目选择目录 | 0 | 无 | 排除（服务 cwd 与项目目录） |
| `#22` | OPEN | [dsh-mcp-manager] 复核首屏项目绑定警告和多工作空间切换 | 0 | 无 | 排除（首屏绑定与多工作空间） |

其余 16 个 Issue（`#1`–`#3`、`#5`、`#9`–`#16`、`#18`–`#21`）均为 Notifier、Provider Usage、Verify Isolated 或构建/CI/Windows 路径夹具问题，无一匹配 MCP Manager `mcpServers` 包装导入 400（本地编号 `BUG-MCP-03`）。

> 附记：一次 `gh api search/issues` 组合 7 个 `OR` 关键词返回 HTTP 422（GitHub 搜索语法限制），改用全量枚举 `issues?state=all&per_page=100`（共 20 个非 PR Issue）与逐个 `gh issue view` 完整覆盖，无漏检风险。

### 阻塞 2：仓库缺少评审工作流所需的标签

`gh label list --repo void-chaser/dsh-plugin-hub --limit 200`（exit 0）仅存在 **10** 个默认标签：
`bug`、`accessibility`、`documentation`、`duplicate`、`enhancement`、`good first issue`、`help wanted`、`invalid`、`question`、`wontfix`。

**以下标签均不存在**：`needs-proposal-review`、`approved`、`api-approved`。

## 3. 未执行的动作

- 未创建新 Issue、未重开任何 Issue、未在任何 Issue 发布评论。
- 未创建或修改任何标签、未操作上游仓库 `wingsky-1/dsh-plugin-hub`。
- 未创建 `worktrees/r16-mcp-m3` 或 `worktrees/r16-mcp-m4`。
- 未派发 M3/M4 子代理、未修改产品源码/正式测试/API/版本/依赖/门禁/历史批次。
- 未干扰第十五轮 Notifier 专项。

## 4. 最小解阻条件（供用户/维护者决定）

若要继续完成 R16-MR 送审并进入批准后流程，请明确授予以下**最小补充决定与授权**（仅限 `void-chaser/dsh-plugin-hub`）：

1. **原单载体**：是否授权新建一条专门记录该业务问题的原 Issue（标题例如 `[dsh-mcp-manager] 粘贴导入支持单层 mcpServers 包装（避免返回 HTTP 400）`），还是由用户先行手动创建并告知编号？（不借用 `#8`、`#17`、`#20`、`#22`。）
2. **标签体系**：是否由维护者本人先行创建（或另授创建）`needs-proposal-review` 与 `approved` 标签？（维护者仍须本人添加 `approved` 并解除 `needs-proposal-review`，Agent 永不代批。）
3. **评论授权**：在上述原单编号与 `needs-proposal-review` 标签就绪后，是否仍授权在该原单发布固定正文 `handoff/35-mcp-import-comment.txt`（5,106 B，SHA-256 `5d091369…`）一次并添加 `needs-proposal-review`？

> 注：也可选择由维护者本人直接在线建单、建标、贴入 `handoff/35-mcp-import-comment.txt` 并完成 A/B/C 审批，再回复批准结果与实际 Issue 编号，由主控只读核实后直接转入 R16-M3 / R16-M4 实施派发。
