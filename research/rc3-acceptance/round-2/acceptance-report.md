# DSH Plugin Hub — DSH 0.3.0-rc.3 第二轮独立验收报告

日期：2026-12-17（Asia/Shanghai）  
被测提交：`952447f9eda5ad6f388d12484fc1238dfe413d06`  
结论：**BLOCKED — 已获得两套隔离 profile 的安装和真实宿主启动证据，但插件用户流程验收未完成**

## 结论摘要

本轮纠正了第一轮入口问题。实际系统 Node 为 `26.15.0`，并保留 Node `24.22.3` 执行包测试对照。npm 版 DSH `0.3.0-rc.3` 的绝对入口与 home resolver 已核验；在执行初始化前只读确认 A/B home、agents home、profile 和空 cwd 均位于本次临时目录。两环境未访问日常 profile 正文，也没有写入日常 DSH 配置。

A 环境通过 npm 安装四个本地功能 tarball；B 环境只将聚合包作为根包安装，临时 loopback registry 将四个子依赖全部映射到本轮本地 tarball；C 环境仅安装 Notifier，补充单插件安装路径。A/B/C 都通过独立 npm DSH 入口以 `127.0.0.1` 随机端口启动。A 用 Edge 实际打开 Web GUI，并保存预览说明弹窗截图。以上确认了制品来源、依赖解析隔离、宿主进程启动和初始 UI 渲染。

仍没有完成插件管理页、插件设置保存、Notifier 并发/409/超时/SSE、MCP 本地工具调用、Provider Usage 页面或请求、Verify Isolated 资源回收以及跨插件业务场景。因此本次不能对任何功能插件给出“真实用户流程通过”的结论。未调用真实付费模型或外部服务授权。

## 第一轮与第二轮对比

| 事项 | 第一轮 | 第二轮 |
|---|---|---|
| DSH 启动入口 | Desktop Electron `dsh.cmd` 实际指向日常 home，发现后停止并清理两个探针 profile | 使用 npm CLI 绝对入口；只读解析确认临时 home；无日常 profile 写入 |
| 隔离 profile | 未能证明；真实安装被阻断 | A 四个本地 tarball、B 聚合包及四个依赖均在新临时 home 中安装；两宿主均启动 |
| Web GUI | 未打开 | Edge 已渲染 A 的 Web GUI，截图显示预览说明弹窗 |
| `pnpm test` | 747/2/4（PASS/FAIL/SKIP） | Node 24、26 汇总仍为 747/2/4 |
| `pnpm test:scripts` | 1341/169/2 | Node26 为 1342/168/2；一项差异未归因，74 项未分类 |
| `pnpm pack:check` | 原始命令五包 `spawnSync pnpm ENOENT` | 原始命令仍相同失败；兼容 Windows 调用器五包通过 |
| 公开测试版结论 | 不建议 | 仍不建议，缺少插件 UI/业务流程证据且存在未查明测试失败 |

## 环境与制品

- 代码：`main`、`origin/main`、测试工作树均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`；结束时正式仓库与验收工作树 Git 状态干净。
- 系统：Windows；Node `26.15.0`、npm `12.2.1`、pnpm `11.25.0`。包级对照 Node `24.22.3`。
- DSH：`@deepseek-ai/dsh@0.3.0-rc.3`，`@deepseek-ai/cordis@4.2.1`。入口 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`。
- `pnpm install --offline --frozen-lockfile`：PASS（已是最新，无锁文件修改）；`pnpm build`：PASS。
- 五个 tarball 均由本轮工作树生成，版本 `0.2.13`；完整 SHA-256 和字节数见 `logs/pack-local.json`。
- 正式包名仍为 `@wingsky-1/*`。该名称空间迁移未在本轮范围内执行。

## 分层结果与汇总

- **L1**：独立依赖核验、build 与本地 tarball 生成通过；原始 `pack:check` 失败。兼容调用器运行的 `pack:check` 五包通过，单独标记。
- **L2**：Node 26 `pnpm test` 753 项：747 PASS、2 FAIL、4 SKIP；Node 24 汇总相同。Node 26 `pnpm test:scripts` 1512 项：1342 PASS、168 FAIL、2 SKIP；未在 Node 24 执行该完整套件。
- **L3**：A/B/C 隔离安装与 DSH 进程启动 PASS；官方 `dsh plugin add` 遇到 Windows `EPERM symlink`，故官方安装器端到端 FAIL/BLOCKED。真实账号认证/外部授权未做。
- **L4**：A Web GUI 初始页面经独立 Edge 临时 profile 实际渲染并有截图；插件页、设置、交互、主题/语言/视口、浏览器控制台完整检查未完成。Computer Use 清点到的 Edge 是已有个人浏览器窗口，本轮未触碰它；隔离 CDP 会话后续控制未稳定建立，不能把截图扩展成整页通过。
- **L5**：无真实模型/外部 API 调用；Notifier 事件、MCP 工具执行、Provider 请求归属、跨插件联动均未测试。

脚本失败的 168 项按签名归类：Windows path separator 40；未分类断言/夹具 74；Bash/POSIX 工具 8；Windows symlink 权限 28；Windows temp/path 3；外部/POSIX 工具差异 12；Windows 子进程解析 3。74 项保持未查明；该分类并非每项最终根因证明。详细信息见 [Windows 失败分析](windows-failure-analysis.md)。

## 各插件实际可用程度

| 包 | 本轮能确认 | 未确认 |
|---|---|---|
| `dsh-notifier` | A 本地 tarball 已安装；宿主 UI 首页可显示 | 设置与 Issue #3 并发/409/草稿/超时恢复；通知、Windows toast、声音、历史、SSE、事件归属均未测试 |
| `dsh-mcp-manager` | A 本地 tarball 已安装；B 依赖解析来自本地 tarball | MCP 设置 UI、本地 MCP server 连接、工具发现/调用、身份、超时、禁用、隔离与重连未测试 |
| `dsh-provider-usage` | A 本地 tarball 已安装；B 依赖解析来自本地 tarball | 统计 UI/图表、Provider 请求、会话归属、持久化恢复及 Windows ACL 未验证 |
| `dsh-verify-isolated` | A/B 中相关包文件存在；其自带验收命令被独立运行 | 自带脚本无法把本地 `.tgz` 正确送入 `dsh plugin add`，退出 1；独立实例浏览器、退出清理等流程未通过 |
| `dsh-plugins-all` | B 仅以聚合包作为根安装；四个子依赖全部从本轮 tarball 经临时 registry 安装；DSH B 能启动 | 插件页面/功能等价、重复安装、卸载、重装和 UI 联动未测 |

## 问题与风险

1. **AC-002，P2，发布风险**：Windows 测试套件仍有 168 个脚本失败和 2 个包测试失败；74 个脚本失败原因未查明。Node 升级未解决已复现问题。
2. **AC-004，P1，验收阻塞**：官方 DSH 插件安装链在 Windows 沙箱触发 `EPERM symlink`。本地 npm 安装可以替代确认制品来源与宿主加载启动，但未等价验证官方安装路径。
3. **AC-005，P1，发布阻塞**：Notifier、MCP、Provider Usage 的真实 UI/业务操作，以及插件启停、重启、卸载均未覆盖；Issue #3 场景未完成。
4. **AC-006，P2/P3**：`dsh-verify-isolated` 自带脚本对 tarball 输入不兼容，当前无法经该工具验证完整隔离生命周期；需再判断是否是脚本输入契约或测试夹具问题。
5. **AC-003，P3**：第一轮 `pnpm contract` 记录的 README 配置键警告尚未复核或修复，本轮不改源码。

Notifier Issue #3 要求复核并发保存、过期版本冲突、超时和草稿保留；本轮未操作设置 UI，不能标记该 issue 为通过。[Issue #3](https://github.com/void-chaser/dsh-plugin-hub/issues/3)

## 发布建议

- **首个公开测试版：不建议。** L3/L4 只到安装、宿主启动、初始 UI 渲染；用户实际插件功能和失败恢复没有证据，且 Windows 测试失败未完全定因。
- **正式稳定版：不建议。** 需要完成插件真实操作、聚合包卸载/重装、通知和 SSE、MCP ToolStep/ToolCallParent/ToolsService 真实调用、用量归属/恢复、双语主题布局以及 Windows ACL 检查。
- 本轮没有确认已成功加载插件后的确定产品运行缺陷。这个状态是“缺少足够运行时证据”，不能解读为运行无缺陷。

## 清理与完整性

本轮脚本已请求关闭 DSH、Edge/CDP 和 loopback registry 子进程；loopback registry 在 npm 安装结束后关闭。临时 DSH_HOME、Agents home、profile、browser profile、缓存与 artifacts 保留用于复现。所有测试宿主只监听 `127.0.0.1`。`main` 与验收 worktree 的 `git status --short` 均为空；没有修改正式源文件、依赖声明、锁文件、系统 Node 配置、日常 DSH/Codex 环境；没有 Git 提交/推送、PR、npm 发布或 Release。
