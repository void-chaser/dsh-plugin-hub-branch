# 第三轮测试矩阵（对照第二轮 45 项）

- 环境：DeepSeek Harness 0.3.0-rc.3（`research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`）、Cordis 4.2.1、Node 26.15.0（主）、npm 11.21.3、pnpm 11.21.0（经 node + pnpm.mjs 调用）、Windows 11、Edge headless（自有持久进程，CDP）。
- 所有 DSH 运行均用本轮 `temp/home-*`、`agents-*`、`cwd-*`、独立 profile `verify_rc3_r3_*`、127.0.0.1 动态端口；未读取日常凭据/会话，未改日常 profile。日常 `USER_HOME\.dsh` mtime 保持会话开始前（2026-12-17T12:20:22Z）。
- 第二轮状态为历史读数；**第三轮状态**只记录本轮实际证据。PASS=本轮实际验证通过；FAIL=本轮实际验证失败；BLOCKED=受授权/环境限制；NOT TESTED=未完整执行（括注“部分”者列明已做的局部证据，但不判整项 PASS）。
- “复现频率”：除特别说明外，本轮每项执行 1 次；确定性问题（如 R3-01）在 `issues.md` 记重复次数。步骤/预期/实际详见 `acceptance-report.md` 与日志。

## 环境、隔离与制品

| # | 层级 | 测试 | 第二轮 | 第三轮 | 第三轮证据 / 限制 |
|---:|---|---|---|---|---|
| 1 | L1 | main、origin/main、测试提交核验 | PASS | PASS | main 与 worktree HEAD 均 `952447f9eda5ad6f388d12484fc1238dfe413d06`；工作区 porcelain 0 行（main 根为 `WORKSPACE/dsh-plugin-hub\main`） |
| 2 | L1 | Node/npm/pnpm 实际版本 | PASS | PASS | `node --version` v26.15.0；npm 11.21.3（npm-cli.js 实测；改正第二轮记的 12.2.1）；pnpm.mjs 11.21.0；Node 24.22.3 仅存在，未做本轮对照 |
| 3 | L1 | DSH npm 版版本/入口/Cordis | PASS | PASS | `@deepseek-ai/dsh` 0.3.0-rc.3，bin lib/bin.js；`@deepseek-ai/cordis` 4.2.1 |
| 4 | L1 | home/profile resolver 只读检查 | PASS | PASS | 本轮 A/B/C/F 只解析到 temp；host 经 DSH_HOME 启动成功（ui.mjs state） |
| 5 | L1 | 日常 profile 元数据基线 | PASS | PASS | `USER_HOME\.dsh` mtime 2026-12-17T12:20:22Z 未变；未读其中凭据/会话 |
| 6 | L1 | A/B 初始化前隔离预检 | PASS | PASS | round-3 temp 各槽独立 home/agents/cwd/profile；无共用 |
| 7 | L1 | `pnpm install --offline --frozen-lockfile` | PASS | NOT TESTED | 本轮未重跑；worktree 依赖沿用第二轮已安装状态 |
| 8 | L1 | Node26 `pnpm build` | PASS | NOT TESTED | 本轮未重跑 build；pack 用现有 lib（安装包哈希与第二轮同） |
| 9 | L1 | 五个本地 tarball 生成及 SHA256 | PASS | PASS | `logs/pack-local.json`：五包 bytes 330992/411593/6838/425528/100302，全部 `matchesRound2:true` |
| 10 | L1 | 原始 `pnpm pack:check` | FAIL | FAIL | `logs/r3-pack-check.log`：exit 1；五包均 `spawnSync pnpm ENOENT`，manifest PASS |
| 11 | L1 | pnpm spawn/tar 兼容调用器 pack check | PASS | NOT TESTED | 本轮未复跑第二轮的兼容 preload 调用器 |
| 12 | L2 | `pnpm test` Node26 | FAIL | FAIL | `logs/r3-pnpm-test-shim.log`：2 failed/17 passed files，747 PASS、2 FAIL、4 SKIP；失败为 paths.test.ts:78 与 atomic-write.test.ts:60 |
| 13 | L2 | `pnpm test` Node24.22.3 对照 | FAIL | NOT TESTED | 第二轮同口径 747/2/4；本轮未跑 |
| 14 | L2 | `pnpm test:scripts` Node26 | FAIL | FAIL | `logs/r3-pnpm-test-scripts.log`：1512 tests，1350 PASS、160 FAIL、2 SKIP；对第二轮 1342/168/2：r2-only 9、r3-only 1（“真实仓库锚：脚本 exit 0”）；未逐项归因 |
| 15 | L2 | `pnpm test:scripts` Node24 对照 | NOT TESTED | NOT TESTED | 本轮未执行 |

## L3/L4/L5 宿主与插件

| # | 插件/层级 | 测试 | 第二轮 | 第三轮 | 第三轮证据 / 限制 |
|---:|---|---|---|---|---|
| 16 | L3 | 官方 `dsh plugin add` 隔离安装 | FAIL | PASS（受控） | PATH 前置本机 `pnpm.cmd` shim，slot F 先 `--from-default-profile web --dump-config` 再 `plugin --profile … add` 四个 tgz：exit 0、bundles 自动含四插件、UI 显示四插件。无 pnpm PATH 的 D 槽仍 exit 1（官方 add 环境前提）。`logs/official-add-f.log`、`hosts-bcf-ui.json` |
| 17 | 四插件/L3 | A npm 安装四个本地 tgz | PASS | PASS | `logs/prep-a-c.log`：绝对 file: tgz，exit 0；A dependencies 4 项，bundles 经 echo 官方同逻辑写入后启动 |
| 18 | 聚合包/L3 | B 仅聚合包根安装 | PASS | PASS | `logs/aggregate-local-registry-install.json`：npm exit 0、8 个 loopback 请求；B 根依赖仅聚合包 |
| 19 | 聚合包/L3 | 验证依赖 tarball 来源 | PASS | PASS | `logs/installed-packages-fingerprint.json`：五包已安装 lib/index.js 哈希与 tgz 内一致（hashMatch=true） |
| 20 | L3 | DSH A 真实启动 | PASS | PASS | 独立 profile；多轮重启（pid 7532 → origin 14745 最新）；真实页面/会话/API 可用；`logs/host-a.log`（脱敏） |
| 21 | L3 | DSH B 真实启动 | PASS | PASS | `logs/hosts-bcf-ui.json`：B UI 进入；`logs/b-functional-check.json`：浮窗/设置 tab/六 API 200。B 的已安装插件只显示「插件全家桶」根，不列四子插件（DSH 按 bundle 根包展示） |
| 22 | L3 | C 单插件 Notifier 安装和 DSH 启动 | PASS | PASS | `hosts-bcf-ui.json`：C 已安装插件仅 Notifier 且页面可达；`screenshots/host-c-plugins.png` |
| 23 | L3 | 外部 DeepSeek 账号认证 | BLOCKED | BLOCKED | 未登录、未用任何真实凭据；用本地 OpenAI 兼容 mock Provider 走真实 DSH 请求链路 |
| 24 | L4 | 浏览器实际进入 A Web GUI | PASS | PASS | 真实 Edge（persistent, CDP）：预览说明→继续→开始使用→关闭→主界面；`screenshots/a-01…a-10`、`s-01-main-mock.png`；首轮 500×320 视口问题已用 setViewport(1280,900) 解决 |
| 25 | L4 | B/C 浏览器 UI | NOT TESTED | PASS | B：`screenshots/b-01-notifier-settings.png`、`b-02-usage-settings.png`，打开了 Notifier 与用量统计设置页；C：`host-c-plugins.png`，已安装插件仅 Notifier（未打开其设置页） |
| 26 | L4 | 插件管理页面、启停、重复注册、宿主原生功能 | NOT TESTED | NOT TESTED（部分） | 页面/四个已安装插件与启用开关已观察（a-05/a-06）；未做插件级启停切换、重复注册、宿主原生功能回归、卸载/重装 |
| 27 | Notifier | 设置各项、保存/刷新/重启持久化 | NOT TESTED | PASS | `logs/notifier-01-save-reload.json`（`notifySubagentDone` false→true，revision 稳定）、`notifier-02-restart.json`（重启 host 后仍 true） |
| 28 | Notifier/Issue #3 | 并发保存、409、草稿保留、超时恢复 | NOT TESTED | PASS | `notifier-03-conflict.json`（双页签 409、加载最新、覆盖两支）、`notifier-04-network.json`（双点 1 PUT、断网失败/重试）、`notifier-05-timeout.json`（14.3s 超时、按钮恢复）、`notifier-06-late-response.json`（合成迟到：超时→409→加载最新） |
| 29 | Notifier | 通知按钮、Windows toast、浏览器通知/提示音 | NOT TESTED | NOT TESTED（部分） | 发送测试通知真实送达；浏览器/系统通道状态 ok（`notifier-08-real-test.json`）。未获得 Notification 权限，未验证真实可见 toast/弹窗/声音 |
| 30 | Notifier | 历史记录、筛选、清理、SSE 首连/重连/回放/去重 | NOT TESTED | NOT TESTED（部分） | 历史列表/清空/刷新/再发送已 PASS（`notifier-09-history.json`）；本版 UI 无筛选控件；SSE 首连/断线补拉/去重未构造（未测） |
| 31 | Notifier | 任务、错误、审批、提问、多会话/子代理归属 | NOT TESTED | NOT TESTED（部分） | 已用真实 DSH 会话验证：任务完成+轮次完成（`session-01-plain.json` 后 history 新增 done/turn-end；12 条原始历史切片见 `logs/notifier-history.jsonl`）、任务出错（`notifier-10/11-error-delivered.json`）、向你提问（`notifier-12-question.json`）。审批等待、子代理事件、多会话并发归属未测；history 仅存标题无 sessionId |
| 32 | Notifier | 本地无副作用 webhook 接收端 | NOT TESTED | PASS | `scripts/webhook-server.mjs` 127.0.0.1:11043：测试通知恰收 1 个 POST，自定义 `X-R3-Auth` 请求头到达、body 为 `{event:'test',...}`，停用后新增 0（`logs/notifier-08-real-test.json`）；保留的 history 切片（`logs/notifier-history.jsonl`）中 done/turn-end/error/question 各条的 `webhook:webhook-1` 均为 ok |
| 33 | MCP Manager | 配置页添加/编辑/删除/启停 | NOT TESTED | NOT TESTED（部分） | UI 快速接入新增 r3-echo 成功（`mcp-01-add.json`）；PATCH 启停/工具禁用经同源 API 验证（`mcp-02-controls.json`）；未做 UI 编辑/删除/改名/导入 |
| 34 | MCP Manager | 本地 MCP server 工具发现和调用 | NOT TESTED | PASS | 真实会话 mock LLM 调 `ws_mcp_list` → 发现 `@@global/r3-echo` echo/marker；调 `ws_mcp_call` → 结果 `R3MCP[r3g] echo: hello from dsh r3`；服务端 `temp/mcp/echo-calls.jsonl` 收到实参（`session-02-mcp-list.json`、`session-03-mcp-call.json`） |
| 35 | MCP Manager | ToolStep/ToolCallParent/ToolsService 身份、错误、超时 | NOT TESTED | NOT TESTED | 只观察 DSH UI 的“工具调用 ws_mcp_call”与结果；未做工具错误/参数错/超时（15s+25s）/内部身份对象验证 |
| 36 | MCP Manager | workspace 隔离、同名服务、异常/重连/进程回收 | NOT TESTED | NOT TESTED（部分） | 已证：杀 echo 子进程后 status 自动恢复 connected 新 pid（`mcp-02-controls.json`）；disable/enable 生效；工具级 disable API 落盘。未做两个工作空间同名 server 隔离、超时、崩溃错误提示 |
| 37 | Provider Usage | 页面、图表、悬浮组件、空/异常数据 | NOT TESTED | PASS | `usage-01-probe.json` 等 + `screenshots/u-01…u-19`：6 tab、今日 864 Token 环图、模型 100% r3mock、热力图、趋势、空态“无数据”、自定义适配器 42 次胶囊与面板、bad/hang 适配器错误展示 |
| 38 | Provider Usage | 请求归属、用量更新、持久化/恢复 | NOT TESTED | PASS | 6 次真实 r3mock 调用 → `dsh-provider-usage/trend/details/2026-12-17.jsonl` 6 detail（每行 `session`/`turn`/`step`/`provider:'r3mock'`/`model:'r3-mock'`、input 104/output 24/cacheRead 16）；聚合 864/624/144/96 与 UI 一致；首轮 seed 用来自本轮真实会话，未用假账 |
| 39 | Provider Usage | Windows 最终 ACL | BLOCKED | FAIL | `logs/r3-windows-acl.txt`：本轮 temp home 的文件 DACL 全为继承项 `Authenticated Users:(I)(M)`、`Users:(I)(RX)`，并非 0600 等价的仅所有者；见 `issues.md` R3-11。默认用户家目录未测 |
| 40 | Verify Isolated | 官方脚本隔离启动/版本/插件挂载 | FAIL | PASS（无 --browser） | `vi-run2/3`：脚本创建临时 DSH_HOME+profile+端口 2354、就绪断言通过、dsh 子进程 34064 活；用自有 Edge 打开带令牌 URL 后 See Plugins 且 `hasNotifier:true`（`vi-run3-summary.json`、`screenshots/vi2-02-plugins.png`）。`--browser` 路径失败见 #41/R3-01 |
| 41 | Verify Isolated | 正常/异常退出及资源回收 | NOT TESTED | FAIL | 异常：taskkill dsh → vi 退出码 1、verdict.ok=false、cleanup done、home 删除；但 vi-tmp2 残留 `dsh-acl-skill-*`、`dsh-spill-*`、`dsh-subprocess-*`、`node-compile-cache`（`vi-run3-summary.json`、`vi-run3.stderr.log`）。正常退出未测。`--browser` 浏览器启动即死（`vi-run2-summary.json`，R3-01） |
| 42 | 聚合包 | 单包与聚合包功能等价、插件间干扰 | NOT TESTED | NOT TESTED（部分） | B 仅做功能面存在性（浮窗 2 个、设置含通知中心/用量统计、6 API 200、无 exception；`b-functional-check.json`）；未在 B 复跑真实会话/通知/用量全流程，未做干扰对照 |
| 43 | L4 | 中英文、深浅主题、宽度响应式与弹窗/菜单 | NOT TESTED | PASS | `logs/ui-polish-check.json`：深 #151517→浅 #fff→深；520×760 主界面 scrollWidth=innerWidth、设置 dialog 宽 520 无横向溢出、内层 tab 可横滚；`ui-polish-language.json`：combobox 切 English 成功再切回中文。未逐字审插件内英文与键盘导航 |
| 44 | L5 | 真实付费模型或外部服务授权请求 | BLOCKED | BLOCKED | 本轮未向付费/外部服务发送；全部用 127.0.0.1 本地 mock。遵照“单独征得同意前不做” |
| 45 | L3/L4 | 重启、卸载、重新安装恢复 | NOT TESTED | NOT TESTED（部分） | host 重启后 Notifier revision/值保持、Provider Usage 数据文件保留、插件四开关状态一致；未做插件级卸载→重装→恢复（含 mcp/notifier 数据） |

## 第三轮汇总（45 项对照）

| 状态 | 第二轮 | 第三轮 | 变化说明 |
|---|---:|---:|---|
| PASS | 17 | 24 | +9 项首次 PASS；第 16 由 FAIL→受控 PASS；其余为第二轮已 PASS 的本轮复验/待复跑项（7/8/11/13/15 本轮未跑，未计入 PASS） |
| FAIL | 6 | 5 | #10/#12/#14 同型仍在；#39 由 BLOCKED 变 FAIL（有 ACL 证据）；#41 新增失败；#16 移出 FAIL；#40 由 FAIL 转 PASS（无 --browser 路径） |
| BLOCKED | 3 | 2 | #23/#44 仍未授权；#39 已测 |
| NOT TESTED | 19 | 14 | 仍不能把“有部分证据”写成 PASS 的 14 项已标于上表 |
| N/A | 0 | 0 | |

本轮**新增场景**不计入 45 项（状态同口径）：

| 新场景 | 状态 | 证据 |
|---|---|---|
| Notifier Webhook 渠道（自定义 URL/header/模板）UI 新增并保存 | PASS | `notifier-07-webhook.json`；GET /config 掩码，无明文 `headerValue`；`n-21…n-24` |
| Notifier 测试投递 → 停用 webhook → 再测 → 重新启用 | PASS | `notifier-08-real-test.json`（启用收到 POST；停用后 0 POST，history 增记录不含 webhook） |
| Notifier 真实 done/turn-end（本地 LLM 真会话） | PASS | `session-01-plain.json` 后 history 3 条含浏览器/系统/webhook 通道状态；`n-history-*` |
| Notifier 真实任务出错通知（任务出错开关 UI 打开后） | PASS | `notifier-11-error-delivered.json`：newRecs kind=error，channels 三个 ok；截图 `n-36-error-delivered.png` |
| Notifier 真实向你提问通知 | PASS | `notifier-12-question.json`：kind=question，channels 三个 ok；截图 `n-37-question-event.png` |
| Notifier 初开（任务出错关闭）错误被抑制并记录 suppressed=kind-off | PASS（行为观测） | `notifier-10-error-event.json` |
| MCP 快速接入 UI 新增本地 stdio MCP | PASS（同时发现 R3-02 cwd 覆盖） | `mcp-01-add.json`、`mcp.json` |
| MCP 工具禁用 API 持久化（user-state.json） | PASS | `mcp-02-controls.json`（200 ok、disabledTools 写入后恢复） |
| MCP 杀子进程后自动重连 | PASS | `mcp-02-controls.json`（pid 828→6160→6804） |
| Provider Usage 自定义适配器经真实 UI 添加并启用 | PASS | `usage-07-adapters.json.json`、`u-13/u-14`，stats capsuleHtml 42 次 |
| Provider Usage 异常适配器（抛错/挂起）错误降级 | PASS | `usage-09-adapter-errors.json`：bad→fetch-failed/error；hang→fetchData 超时；随后选回正常适配器 ok |
| 官方 dsh plugin add（PATH shim + web 模板，四 tgz） | PASS（受控） | `official-add-f.log`、`hosts-bcf-ui.json` |
| B/C 启动后的真实 UI/API | PASS（功能面） | `hosts-bcf-ui.json`、`b-functional-check.json` |
| 深浅主题/语言切换/520px 窄屏 | PASS | `ui-polish-check.json`、`ui-polish-language.json`、`polish-*.png` |
| Windows 实际 ACL 只读审计 | FAIL | `r3-windows-acl.txt`（R3-11） |

## 判定与限制

1. 测试套件不能判绿：`pnpm test` 2 FAIL 与第二轮一致；`test:scripts` 160 FAIL 中，74 项未查明类与路径/平台断言仍需按 `windows-ci-proposal.md` 在真实 Windows runner 复核（#9–#14）。
2. 本轮没有修改产品代码、workflow、package 版本、issue 标签/状态，也没有 push；全部修复建议写在 `issues.md`。
3. “本地 mock Provider”走的是 DSH 官方 `@deepseek-ai/dsh-llm-pi-ai/provider`（openai-completions 协议）与真实 DSH Agent 循环，不是直接合成 DSH 事件；但模型文本是脚本生成的，不代表真实 DeepSeek 模型质量。
4. 只能声称“经真实 DSH 0.3.0-rc.3 宿主与真实 Edge，在隔离 profile 中完成上述路径”；未做的项已如实写明，不用“应该可用”代替。
