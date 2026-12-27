# 第二轮问题与待确认事项

## AC-002 — P2 — Windows 测试失败未完全归因

- **影响**：Notifier、Provider Usage、脚本工具及打包检查。
- **环境**：Windows；Node 26.15.0；pnpm 11.25.0；提交 `952447f9...`。
- **复现**：独立 worktree 中运行 `pnpm test`、`pnpm test:scripts`、`pnpm pack:check`。
- **预期**：测试夹具/进程入口遵守 Windows 路径与权限语义，脚本测试可复现并完整通过。
- **实际**：`pnpm test` 747 PASS、2 FAIL、4 SKIP；`test:scripts` 1342 PASS、168 FAIL、2 SKIP；原始 `pack:check` 五包因 `spawnSync pnpm ENOENT` 失败。
- **频率**：两个包级测试在 Node24/26 汇总相同；脚本测试 Node26 运行一次，168 项失败。
- **证据**：`logs/pnpm-test-scripts-node26.log`、`logs/windows-failure-summary.json`、原始命令记录。
- **初步根因**：已看到 Windows 路径分隔符、POSIX mode、Bash/POSIX 工具、symlink 权限与 `.cmd` 子进程解析等签名；74 项仍未分类。分类未证明每项根因。
- **建议方向**：同提交跨 Windows/Linux CI 对照，逐项保留错误并验证 Windows ACL；不要删减断言。
- **是否阻塞发布**：是，作为发布前质量门槛。

## AC-004 — P1 — 官方 DSH 插件安装在 Windows 因 symlink 权限失败

- **影响**：四插件独立安装、聚合依赖安装、官方插件管理器完整流程。
- **环境**：DSH npm CLI `0.3.0-rc.3`、Node26、隔离 A profile、本轮本地 tgz。
- **复现**：先确认 profile path 在 temp，再通过官方 `dsh plugin add` 添加本地包。
- **预期**：插件管理器完成依赖安装并由 DSH profile 加载。
- **实际**：DSH 初始化路径在 temp，但 pnpm 在 Windows Codex 沙箱创建链接时收到 `EPERM symlink`。使用 npm + 本地 tarball 可成功安装，A/B 宿主也能启动；这不覆盖官方安装器验收。
- **频率**：本轮官方安装路径一次失败；npm 备用路径成功。
- **证据**：安装命令输出和本轮日志；profile manifests；`logs/host-browser-session-a.json`、`logs/dsh-start-b.json`。
- **初步根因**：受限 Windows 环境拒绝 pnpm 的 symlink 操作；需在许可链接创建的原生 Windows runner 复测，以区分环境限制与产品安装器兼容性。
- **建议方向**：在隔离、允许 pnpm 所需链接的 Windows runner 上执行同一官方流程并保存实际加载证据。
- **是否阻塞发布**：是，官方受支持的安装路径尚未验证。

## AC-005 — P1 — 插件 UI 和主要业务流程未完成

- **影响**：Notifier、MCP Manager、Provider Usage、Verify Isolated、聚合包。
- **环境**：A/B DSH rc.3 隔离 profiles；浏览器首次页面能渲染。
- **复现**：A Edge 截图显示 Web GUI 预览提示；本轮未进入插件页或插件设置。
- **预期**：按用户流程验证加载、设置、事件、MCP 工具调用、统计和重启恢复。
- **实际**：只确认安装文件、宿主启动、初始页面显示；没有完整插件 UI 或业务证据。
- **频率**：所有插件主要功能流程本轮均未测试。
- **证据**：`screenshots/dsh-web-a.png`；A/B manifests 与 DSH 启动记录。
- **初步根因**：本轮时间/浏览器自动化链路受限，UI 测试停留于初始画面；目前不能归因产品功能缺陷。
- **建议方向**：使用受控的隔离交互浏览器完成完整 L4/L5 用例，并分别记录模拟与真实业务事件。
- **是否阻塞发布**：是。

## AC-006 — P2 — Verify Isolated 验证脚本未接受本地 tarball 输入

- **影响**：`dsh-verify-isolated` 工具及验收流程。
- **环境**：Windows、独立临时 DSH_HOME、绝对 npm DSH CLI、本地 0.2.13 tarball。
- **复现**：执行包自带 `verify-isolated.mjs`，传入四个 `.tgz` 文件路径。
- **预期**：隔离工具将提供的测试插件安装到其新建 DSH home 并完成启动/浏览器检查。
- **实际**：脚本将 `.tgz` 视为非目录，原样交给 `dsh plugin add`，随后返回错误退出 1；没有进入宿主验证阶段。测试目录保留在本轮 temp。
- **频率**：本轮一次。
- **证据**：`logs/verify-isolated-a.log`。
- **初步根因**：脚本入参检测/安装器包规格对本地 tarball 不兼容；需比对脚本契约，确认用户支持范围。
- **建议方向**：依照正式输入契约复验目录或 registry 包规格；不得把脚本失败算成 DSH 本身隔离失败。
- **是否阻塞发布**：该工具本身的核心场景未通过，阻塞其发布验收。

## AC-003 — P3 — README 配置示例字段警告（沿用第一轮）

第一轮 `pnpm contract` 对 Provider Usage 和 MCP Manager 的 README 样例产生配置键警告。本轮未复跑或修改正式文件。详情保留于上级目录 `research/rc3-acceptance/issues.md`。

## Issue #3 — Notifier 并发保存和超时恢复未验收

GitHub Issue #3 要求验证并发保存、过期版本冲突、超时恢复和草稿保留。本轮未操作 Notifier 设置页面；四项状态均为 **NOT TESTED**，Issue 保持待复核。[Issue #3](https://github.com/void-chaser/dsh-plugin-hub/issues/3)

## 仍需确认

- Node24 下完整 `pnpm test:scripts` 与 Node26 的差异。
- 168 个脚本失败中 74 项的实际根因，以及其余分类对应每一项测试的最终归属。
- Windows 文件敏感数据最终 ACL；POSIX mode 测试结果不足以判断安全状态。
- DSH 插件页面中包启用/禁用、注册和日志证据；宿主启动不代表插件加载成功。
- Notifier 多页并发、409 和超时草稿保护；通知、SSE 回放与事件归属。
- MCP ToolStep、ToolCallParent、ToolsService 运行时兼容、真实本地工具调用和不同 workspace 隔离。
- Provider Usage rc.3 字段解析、Provider/会话归属、历史恢复。
- Verify Isolated 的浏览器启动、异常退出清理与用户日常 home 不污染。
- 英文/简体中文、深浅主题、不同窗口尺寸下的布局。
