# 测试矩阵

状态解释：PASS=本次实际验证通过；FAIL=本次实际验证失败；BLOCKED=因隔离/权限条件停止；NOT TESTED=未执行；N/A=不适用。本表 26 项：PASS 8、FAIL 3、BLOCKED 6、NOT TESTED 9、N/A 0。

| # | 层级 | 测试项 | 状态 | 本次证据/说明 |
|---:|---|---|---|---|
| 1 | L1 | 本地 main、origin/main、验收提交 SHA 一致 | PASS | 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`；GitHub 最新提交查询相同 |
| 2 | L1 | DSH、Cordis、嵌入 Node/pnpm 版本 | PASS | DSH app.asar、CLI 与运行时版本文件：rc.3 / 4.2.1 / 24.22.3 / 11.28.5 |
| 3 | L1 | 独立工作树按锁文件安装依赖 | PASS | `pnpm install --frozen-lockfile`，472 包；未改 lockfile |
| 4 | L1 | 全仓构建 | PASS | `pnpm build`，退出码 0，日志 `build.log` |
| 5 | L1 | 包与脚本类型检查 | PASS | `pnpm typecheck`、`pnpm typecheck:scripts`，退出码均 0 |
| 6 | L1 | 宿主/客户端契约 | PASS | `pnpm contract` 退出码 0；有配置样例缺键警告 |
| 7 | L1 | lint、文档和格式检查 | PASS | `pnpm lint`、`pnpm docs:check`、`pnpm format:check`，退出码均 0 |
| 8 | L2 | 全仓包测试 | FAIL | 747 PASS、2 FAIL、4 SKIP；Windows path separator 与 POSIX mode 断言 |
| 9 | L2 | 脚本测试 | FAIL | 1341 PASS、169 FAIL、2 SKIP；1512 总项，失败含 Windows/沙箱执行器和路径夹具问题，未全部定因 |
| 10 | L1 | pack 完整性门禁 | FAIL | `pnpm pack:check` 失败：`spawnSync pnpm ENOENT` |
| 11 | L1 | 五个本地包 tarball 构建 | PASS | 五包均由当前工作树 `pnpm pack` 生成；SHA-256 在 `artifacts/SHA256SUMS.txt` |
| 12 | L3 | DSH 插件管理命令的 home/profile 隔离 | BLOCKED | `dsh plugin add` 写入日常 `.dsh`；AC-001。已清理本次 profile |
| 13 | L3 | A 方案：四个功能包本地 tgz 安装到隔离 DSH | BLOCKED | CLI 实际写入日常 profile；安装后卸载并清理，不作为隔离安装 PASS |
| 14 | L3 | B 方案：只装聚合包且四依赖来自本地构建 | BLOCKED | 未安装；聚合 tarball 元数据仅有 semver `0.2.13`，本次没有本地 registry/DSH 解析证据 |
| 15 | L3 | DSH Web 启动、认证、独立端口、重启恢复 | BLOCKED | 为避免写入日常 home，未启动 Web |
| 16 | L4 | 浏览器插件管理页、控制台、网络请求 | BLOCKED | 无安全隔离的运行实例，未打开浏览器 |
| 17 | L4/L5 | Notifier 设置保存、刷新/重启、并发、409、草稿恢复 | NOT TESTED | Issue #3 的真实 UI 场景未执行；只执行包级测试 |
| 18 | L4/L5 | Notifier 通知按钮、Windows toast、浏览器通知/音效 | NOT TESTED | 无宿主与浏览器；没有真实或模拟事件 UI 证据 |
| 19 | L4/L5 | Notifier 历史、筛选、清理、SSE 重连/回放/去重 | NOT TESTED | 无宿主事件流测试 |
| 20 | L5 | Notifier 多会话/子代理归属与任务/审批/错误事件 | NOT TESTED | 未运行 DSH 业务事件 |
| 21 | L5 | MCP 添加/编辑/禁用/启用/删除与本地服务器调用 | NOT TESTED | 未在宿主中装载 MCP Manager |
| 22 | L5 | MCP ToolStep、ToolCallParent、ToolsService 身份/错误/超时 | NOT TESTED | 没有真实 DSH 工具调用 |
| 23 | L5 | Provider 用量页面、请求归属、持久化/恢复 | NOT TESTED | 未配置或调用 Provider |
| 24 | L3/L5 | 真实模型或外部服务授权调用 | BLOCKED | 未获具体付费模型/外部授权；未读取现有凭据 |
| 25 | L5 | Webhook、本地 MCP、跨插件联动 | NOT TESTED | 未启动接收端或宿主工作流 |
| 26 | L4 | 中英文、明暗主题、宽度布局、脱敏截图 | NOT TESTED | 没有安全运行的浏览器 UI；`screenshots/` 留空 |

## 状态统计

| 状态 | 项数 |
|---|---:|
| PASS | 8 |
| FAIL | 3 |
| BLOCKED | 6 |
| NOT TESTED | 9 |
| N/A | 0 |
| 合计 | 26 |

矩阵状态不替代分项测试统计：`pnpm test` 为 747/2/4；`pnpm test:scripts` 为 1341/169/2（PASS/FAIL/SKIP）。
