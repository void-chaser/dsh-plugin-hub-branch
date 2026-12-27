# DSH Plugin Hub 第三轮独立验收报告

- 日期：2026-12-17（Asia/Shanghai）
- 对象：DSH Plugin Hub 基线 `952447f9eda5ad6f388d12484fc1238dfe413d06`（main 与 `worktrees/rc3-acceptance` 同提交）
- 运行环境：DeepSeek Harness **0.3.0-rc.3**（`research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`，直接用 Node 启动）、`@deepseek-ai/cordis` 4.2.1、Node v26.15.0、npm 11.21.3、pnpm 11.21.0（`pnpm.mjs`，在隔离 PATH 中经 shim 调用）、Windows、Microsoft Edge（独立 headless + 专用 profile + CDP）。
- 工作范围：本报告与全部证据在 `research/rc3-acceptance/round-3/`。**未修改任何产品代码、workflow、版本号、Issue 状态；未 push、未用任何真实账号或外部付费服务。**

## 0. 总判定（一页）

**结论：有条件通过“核心业务真实可用”验收；不通过稳定版就绪判定。**

- 本轮首次把验证从“安装/启动/页面能开”推进到“在真实 rc.3 宿主 + 真实 Edge 上完成插件业务操作，并核对落盘与下一轮请求”。三条最强证据链：
  1. Notifier：UI 改设置 → 保存 → 刷新/重启保持；双页签 409 冲突 → 加载最新/覆盖；断网/超时后按钮恢复并可重试；本地 webhook 实测收到 POST 与自定义头；由真实 DSH 会话（本地 OpenAI 兼容 Provider）触发任务完成、轮次完成、任务出错、向你提问四类通知并落历史。
  2. MCP Manager：UI「快速接入」新增本地 stdio MCP → 真实 DSH 会话里模型经 `ws_mcp_list` 发现工具、经 `ws_mcp_call` 以实参调用 → mock MCP 服务端日志收到相同实参并返回结果到 UI；禁用/启用、工具级禁用、杀子进程后自动重连均有真实宿主读数。
  3. Provider Usage：真实 DSH 的 6 次模型调用自动入账（864 token，输入 624/输出 144/缓存 96），用量可视化、趋势等 6 个 tab 有渲染截图；经真实 UI 添加本地自定义适配器后胶囊从“无数据”变“42 次”并在面板展示；适配器抛错/挂起能被隔离并展示错误。
- 本轮新增的确定性问题：**R3-01**（Verify Isolated `--browser` 的独立 Edge 就绪后约 1 秒内死亡，两次复现，P1 限该包）、**R3-02**（MCP Manager「快速接入」表单 cwd 被当前会话目录覆盖，P2，已定位到 `quick-add.ts:234-238`）、**R3-11**（Windows 实际 DACL 继承过宽，POSIX 0600 未兑换为受限 ACL，P3/安全语义）。另见 R3-03～R3-10 的 P3 观察。
- “公开测试版”建议：**可有条件发布**——但须先修 R3-01（或明确把 `--browser` 标为不可用/试验性）与 R3-02，并在 release notes 如实列出未验项（见 §5）；不能把“全套稳定可用”作为宣传口径。
- “稳定版”建议：**不建议**。阻塞：两套测试仍红（`pnpm test` 2 FAIL；`test:scripts` 160 FAIL）；#9–#14 的 Windows 问题未关闭且 ACL 不满足安全预期；Verify Isolated 主宣传路径 `--browser` 失效；系统 toast/浏览器 Notification 的真实可见性、审批事件、MCP 超时/多工作区隔离、报告生成等仍未验证。
- 第二轮 45 项：第三轮 PASS 24 / FAIL 5 / BLOCKED 2 / NOT TESTED 14（第二轮 17 / 6 / 3 / 19）。逐项见 `test-matrix.md`。

## 1. 环境、隔离、证据等级

### 1.1 隔离环境

- 独立槽位 A/B/C/D/E/F：`temp/home-<slot>`（DSH_HOME）、`temp/agents-<slot>`（DSH_AGENTS_HOME）、空 `temp/cwd-<slot>`、profile `verify_rc3_r3_<slot>`、动态 127.0.0.1 端口。profile 先由 `--from-default-profile web --dump-config` 建 web 模板。
- DSH 进程经 `spawn(node, [DSH_BIN, "--profile", ..., "--host", "127.0.0.1", "--port", "0", "--no-open"])` 启动，PID/origin 写 `temp/state/`。带令牌的 URL 只写 `temp/state/*.secret.json` 与原日志；`logs/` 已脱敏（`token=***`）。
- 浏览器为独立 Edge headless（专用 `temp/browser-profile`，不读日常 profile），通过 CDP 做**受信任**点击/输入、真实 `page.eval` 同源 fetch、截图；每个新 CDP 会话必须 `Emulation.setDeviceMetricsOverride(1280,900)`（否则默认 500×320，第二轮“停在预览弹窗”的根因）。
- 没有读取 `USER_HOME/.dsh` 的凭据/会话/旧令牌，没有改日常 profile 或桌面版 DSH。会话前该目录 mtime 已是 `2026-12-17T12:20:22.6122156Z`，结束时未变。

### 1.2 哪些是真的、哪些是本地替代

| 层 | 本轮实现 | 性质 |
|---|---|---|
| 宿主 / Web GUI / 插件运行 / 宿主路由 / 落盘 | 真实 rc.3 `dsh web` + 真实 Edge + 打包产物 | 真实 |
| 模型响应 | 本机 `scripts/mock-llm-server.mjs`，通过官方 `@deepseek-ai/dsh-llm-pi-ai/provider`（openai-completions，指向 127.0.0.1:14964）接入；DSH Agent 循环、工具调用、用量账本均由宿主真实完成 | 本地模拟 Provider，经真实宿主；不代表真实模型质量 |
| MCP 服务端 | `scripts/mock-mcp-echo.mjs`（Node stdio JSON-RPC，echo/marker 两工具） | 本地 MCP 服务，真实走 DSH→MCP 中间层 |
| webhook 接收端 | `scripts/webhook-server.mjs` 监听 127.0.0.1:11043，把请求写入 JSONL | 本机接收器，真实 HTTP 出站投递 |
| Provider Usage 适配器 | `scripts/r3-usage-adapter.mjs`、bad/hang 变体，由真实宿主加载 | 本地自定义适配器，真实走宿主路由/超时隔离 |
| 迟到响应 | `notifier-06` 在页面内包装 `window.fetch`：服务端真实写入但响应被扣 20s | **合成点**，已明确标注，不冒充原生网络栈 |

### 1.3 证据和复现约定

- `logs/*.json` 是各脚本的最终断言与实测读数，`screenshots/*.png` 是当时的 Edge 截图（主流程 1280×900，窄屏 520×760）。
- 复现频率：除特别说明外，每个成功场景执行 1 次；R3-01 完整复现 2 次；测试套件各 1 次。失败后又修正脚本自身问题（如等待时机、React 输入方式）才通过的，不把脚本 bug 当产品缺陷。
- 重跑需按 `README.md` 的顺序重建 `temp`（本轮结束已删）；部分脚本断言了当次状态/revision，冷启动应从头按序执行或调整初始状态。截图和日志是当次事实记录，不会随重跑自动改写。
- 证据引用：本报告只列文件名，均位于 `research/rc3-acceptance/round-3/logs|screenshots/`。

## 2. 阶段一：制品、安装链与 Windows 兼容性

### 2.1 五包 tarball

用 `pnpm pack` 重打五包（`logs/pack-local.json`）；SHA-256 与第二轮逐一相等（`matchesRound2:true`），安装后 `lib/index.js` 的 sha 与 tarball 内一致（`logs/installed-packages-fingerprint.json` 全 `hashMatch:true`）。

| 包（版本均 0.2.13） | 字节 | SHA-256 前 12 位 |
|---|---:|---|
| dsh-mcp-manager | 330,992 | fe2a7d6889dc |
| dsh-notifier | 411,593 | 1c841b313318 |
| dsh-plugins-all | 6,838 | e59629dc343b |
| dsh-provider-usage | 425,528 | 6c6da499bb43 |
| dsh-verify-isolated | 100,302 | 120a09f8c41e |

### 2.2 A/B/C 与官方 add F：关键方法学修正

**DSH 只加载 profile `package.json` 里 `dsh.profile.bundles` 列出的 bundle。仅 `npm install` 到 profile 的依赖不会自动进入 bundles。** 官方 `dsh plugin add` 的 `reconcileProfilePlugins` 会代做这一步；我们的 A/B/C 用手写同逻辑的 `scripts/activate-bundles.mjs` 追加。核实第二轮留下的日志后，第二轮 A/B/C 的启动读数没有插件已加载的证据，只能算安装/启动；本轮以 UI 四个已安装插件与设置页实际出现为准。

| 槽 | 方式 | 结果 |
|---|---|---|
| A | `npm install` 4 个本地 tgz（绝对 file: 路径）→ 按官方同逻辑写 bundles → 启动 | 成功；设置里有通知中心（Notifier）与用量统计；UI 四插件为已启用；A 是主业务实例。`logs/prep-a-c.log` |
| B | 本地 loopback registry 安装**仅聚合包**为根依赖（4 个子依赖映射到本轮本地 tgz，8 个 loopback 请求，npm exit 0）→ bundles | 启动成功；UI 的“已安装插件”只列聚合包根「插件全家桶」（DSH 展示 bundle 根包），但两个浮窗、通知中心、用量统计、6 个宿主 API 全 200。`logs/aggregate-local-registry-install.json`、`hosts-bcf-ui.json`、`b-functional-check.json` |
| C | 仅 Notifier 单包 + bundles | 启动成功；已安装插件只有通知器（`screenshots/host-c-plugins.png`）。未打开 C 的设置页。 |
| D | 原始 PATH 无 pnpm 下 `dsh plugin --profile … add <notifier.tgz>` | exit 1：`'pnpm' is not recognized…`（`logs/official-add-d.log`）。属环境前提，不判产品缺陷。 |
| E | PATH 加 `scripts/shim/pnpm.cmd` 后 `dsh plugin add notifier`（未先建 web 模板的新 profile） | exit 0，但 bundles 只有 base + notifier，缺 `@deepseek-ai/dsh-web-app`，无 Web UI（探路记录 `logs/official-add-e.log`）。 |
| F | 先 `--from-default-profile web --dump-config` 建模板，再在隔离 PATH shim 下官方 `dsh plugin add` 四个 tgz | exit 0（2.4s），package.json dependencies 与 bundles 自动含四插件；启动后 UI 四插件在列、页面可达（`logs/official-add-f.log`、`hosts-bcf-ui.json`、`screenshots/host-f-plugins.png`）。**受控 PASS**。 |

- 第二轮 AC-004 的“官方 add 在 temp profile 中 symlink EPERM”本轮**未复现**：在 PATH 中有可用 pnpm、且用 web 模板的条件下 F 槽成功。没有 pnpm 的默认 Windows PATH 下 D 槽仍失败，故文档应写明两个前提：**PATH 有 pnpm** 且 **先建 web 模板 profile**。
- 建议在手工安装文档明确 `npm install` 后还需把 bundle 写入 `dsh.profile.bundles`，否则会“装了但不生效”。

### 2.3 测试套件（均 exit 1，不判绿）

| 命令 | 结果 | 说明 |
|---|---|---|
| `pnpm test`（先把 shim 目录加入 PATH） | Test Files 2 failed / 17 passed；Tests **2 failed / 747 passed / 4 skipped** | 与第二轮同读数。失败：`packages/dsh-notifier/test/unit/shared/paths.test.ts:78`（Windows 反斜杠 toast 路径断言）、`packages/dsh-provider-usage/test/unit/shared/atomic-write.test.ts:60`（Windows mode 得 0666 不是 0600）。`logs/r3-pnpm-test-shim.log` |
| `pnpm test:scripts` Node26 | 1512 tests：**1350 pass / 160 fail / 2 skip** | 第二轮 1342/168/2；r2 独有 9 项、r3 独有 1 项（“真实仓库锚”）；160 FAIL 未逐项归因，不能算通过。`logs/r3-pnpm-test-scripts.log` |
| `pnpm pack:check`（原始命令） | exit 1 | 五包均 `spawnSync pnpm ENOENT`（`logs/r3-pack-check.log`），与第二轮一致；本轮未复跑兼容 preload 调用器。 |
| Node24.22.3 对照 | 未跑 | 仅确认机器上有 Node24；第二轮 747/2/4 为历史读数。 |
| install / build（第二轮已跑的 #7/#8） | 本轮 NOT TESTED | 本轮沿用 worktree 现有依赖与已构建 lib 重新 pack；不把它们记 PASS。 |

### 2.4 GitHub #9–#15 汇总

| Issue | 主题 | 第三轮状态与证据 |
|---|---|---|
| #9 | 统一 Windows 路径比较、工作树与临时目录跨盘 | **NOT TESTED（未关闭）**：本轮未专门构造同盘/跨盘、junction/symlink 对照；`test:scripts` 仍有大量路径/平台失败（160），不能关闭。 |
| #10 | 修复 Windows 下 pnpm、Bash、tar 的子进程调用 | **FAIL（未修复）**：原始 `pnpm pack:check` 仍 ENOENT；`pnpm test` 只有把 shim 放进 PATH 才跑起来。 |
| #11 | 缺入口反向测试移到夹具、避免并行扫描残缺源码 | **NOT TESTED**：未移动真实入口；未单独复跑 `surface-extract-lib.test.ts`。 |
| #12 | Windows 链接测试区分夹具创建失败与产品失败 | **NOT TESTED**：未单独复跑 symlink 夹具对照。 |
| #13 | POSIX 0600 与 Windows 实际访问权限 | **FAIL（本轮首测实际 ACL）**：见 R3-11 与 `logs/r3-windows-acl.txt`。 |
| #14 | 增加 Windows CI 覆盖 | **仅方案交付**：`windows-ci-proposal.md`（job 拓扑、YAML 草稿、关闭判据、安全约束）。未改 `.github/**`，未在 windows-latest 实跑。 |
| #15 | 复核官方安装器与本地 tarball 隔离启动 | **PASS（受控，含前提）**：见 §2.2 A/B/C/F；官方路径成功依赖 PATH pnpm shim + web 模板。 |
| #3 | 复核 Notifier 设置并发保存与超时恢复 | **PASS**：见 §3.1，四份独立证据（409 / 断网 / 超时 / 合成迟到响应）。 |

## 3. 阶段二：真实 Web GUI 业务验证

所有下列场景都在 **A**（或注明的 B/C/VI）真实 rc.3 宿主、真实 Edge、隔离数据目录中进行；步骤以实际点击/输入为主，明确标注少数同源 API 调用。

### 3.1 Notifier 设置保存、并发、断网与超时（#3）

环境：A（后续接 mock LLM），1280×900 Edge，设置 → 通知中心 → 通知事件/通知频道/通知记录。每次成功场景 1 次。

| 场景 | 步骤（摘要） | 预期 | 实际 | 证据 |
|---|---|---|---|---|
| S1 保存→刷新→重启保持 | 勾「子任务完成」→ 保存；重开设置；reload；强杀重启宿主后再进设置 | 落盘配置与 UI 一致，刷新/重启仍生效 | checkbox false→true；rev 1142124451→3557225519；reload 后仍 true 且 rev 不变；重启 host 后仍 true、rev 仍 3557225519；`config.json` 有 override | `logs/notifier-01-save-reload.json`、`notifier-02-restart.json`；`n-01…n-04` |
| S2 双页签 409 → 加载最新 | p1 开「轮次完成」保存（rev→1027524573）；p2（旧 rev）也勾同一项并保存 | 409 提示、草稿保留、可重新加载 | 出现“配置已在其他窗口被修改”及「加载最新（放弃我的修改）」/「保留我的修改并覆盖」/「忽略」，显示“有 1 处未保存修改”；点加载最新后出现已加载最新配置，rev 仍 1027524573 | `logs/notifier-03-conflict.json`；`n-05…n-07b` |
| S3 第二次 409 → 明确覆盖 | p1 reload 后改另一项保存；p2 用旧 rev 再保存 | 冲突后明确覆盖应写入自己的草稿 | 再次 409；点「保留我的修改并覆盖」后 rev→4038626121，effective `turnEnd=false`、`taskError=false`，checkbox 一致，冲突清除 | `logs/notifier-03-conflict.json`；`n-08`、`n-09` |
| S4 连续点击 | 包装窗口 fetch 计数，对「保存」按钮快速可信点击两次 | 一次修改只发一次 PUT | 仅 1 个 PUT（序列 GET,PUT）；后续重读配置值随保存变化。第一次脚本对 toast 时序的断言过严已改为按配置/按钮状态判定 | `logs/notifier-04-network.json`；`n-10` |
| S5 断网失败与重试 | CDP `Network.setBlockedURLs` 阻断 `*api/dsh-notifier/config*` 后保存 | 明确失败提示、按钮恢复可点、草稿不丢、服务端不改；解禁重试成功 | 显示“保存失败：Failed to fetch”；按钮 disabled=false、草稿保持期望值；服务端有效值仍旧；解除阻断再点 → 成功且 rev 变化 | `logs/notifier-04-network.json`；`n-11`、`n-12` |
| S6 保存超时恢复 | CDP Fetch 截住 PUT（GET 放行）不响应，直到客户端超时 | 约 15s 显示超时；按钮恢复；草稿保留；不产生写入 | 约 14.3s 出现“保存超时：网络请求未在 15 秒内完成，请重试”；保存按钮启用、无“保存中”、草稿保留；服务端 rev 未变。之后 CDP `Fetch.continueRequest` 报 `Invalid InterceptionId.`（浏览器已 abort） | `logs/notifier-05-timeout.json`；`n-13`、`n-14` |
| S7 迟到响应（合成） | 页面内包装 `window.fetch`：真实发出 PUT 且服务端已写入，但把响应扣 20s；客户端 15s 超时后重试 | 超时后重试遇到 409，能加载最新并恢复 | 14.4s 超时；此时 API 显示服务端 `turnEnd=true`、rev 166447718，而 UI 草稿仍旧；重试 → 409；加载最新 → checkbox true、rev 166447718 | `logs/notifier-06-late-response.json`；`n-16…n-18`；**已标 synthetic** |

说明：S6 证明 CDP 原生延迟下客户端超时与恢复；原生迟到响应在当前 Chromium 已被 abort，S7 用受控页面包装补齐了“服务端已落盘但响应迟到”的状态逻辑，不能与原生网络行为混同。

### 3.2 Notifier 渠道、真实投递与历史

| 场景 | 步骤（摘要） | 预期 | 实际 | 证据 |
|---|---|---|---|---|
| Webhook 渠道 UI 新增 | 通知频道 → 添加 Webhook → 选 custom → 填显示名、本地 URL、认证 header（名 `X-R3-Auth`、本地一次性 secret）→ 启用 → 保存频道 | 保存成功；GET 不回明文凭据 | 保存成功 rev 1134738134；channels 增 `webhook-1`（enabled、custom、超时 10s、模板）；GET config 只有掩码（`hasSecret:false`，无明文），落盘 `config.json`。secret 不进本报告 | `logs/notifier-07-webhook.json`；`n-20…n-22` |
| 渠道卡「发送测试」 | 点 Webhook 卡片发送测试 | 作为草稿 dry-run 设计会拒绝回环 | 显示投递失败，原因“回环地址（127.0.0.0/8）去保存放弃草稿”；接收器 0 请求、history 0。**安全设计（R3-09），需改文案以免误以为故障** | 同上、`notifier-history` 前后 |
| 真实测试投递 | 通知记录 →「发送测试通知」 | 本地接收器 1 个真实 POST；history 出现三通道 ok | 恰 1 个 POST `/notifier-webhook`，content-type JSON，含 `x-r3-auth`，body `{event:"test",title:"DSH：测试通知",body:"通知链路工作正常…",severity:"info",ts}`；history 1 条 `channels` browser/system/webhook-1 全 ok。**测试后列表不自动刷新（R3-03）**，点刷新后出现 | `logs/notifier-08-real-test.json`；`n-23…n-25` |
| 停用再测 | 频道页取消启用→保存频道→发送测试→重新启用 | 停用后不再出站，历史仍记录其他通道 | 停用 rev 90154254；再测接收器新增 0，history 第二条只含 browser/system ok（无 webhook）；重启用 rev 661892840 | `logs/notifier-08-real-test.json`、`notifier-09-history.json`；`n-26`、`n-27` |
| 历史清空 | 通知记录 → 清理记录 → 确认（二次）→ 发送测试 → 刷新 | 清空后记录消失；再发送可再显示；本版无筛选 | 二次确认后 API records=0、界面“暂无通知记录”；再发送 API 有 1 条但 UI 不自动刷新，点刷新出现。UI 无筛选控件（原任务所述筛选本版不存在） | `logs/notifier-09-history.json`；`n-28…n-33` |
| 真实会话事件：任务完成/轮次完成 | 在 A 输入普通中文消息发送（mock LLM 经官方 provider 返回 SSE） | 宿主真实触发通知并落历史 | 回复出现后 history 新增 `done`（任务完成）与 `turn-end`（轮次完成）；channels 见下 | `logs/session-01-plain.json` + `logs/notifier-history.jsonl`；`s-02` |
| 真实任务出错事件 | UI 先打开「事件开关：任务出错」并保存；新会话发 `[R3_ERROR] …`；等重试耗尽 | error 通知投递 | 配置 `notifyTaskError` false→true（rev 661892840→1716610688）；UI 显示“处理失败”、重试 5 次、`Connection error.: connect ECONNREFUSED 127.0.0.1:14964`；history 新增 `error`，三通道 ok。之前开关关闭时记录 `suppressed:kind-off`（符合门控） | `logs/notifier-10-error-event.json`、`notifier-11-error-delivered.json`；`n-34…n-36` |
| 真实向你提问事件 | 新会话发指令并让 mock 调 `ask_user_question`（R3_CALL_B64） | 出现提问 UI 并通知 | 约 1s 见问题；history 新增 `question`，三通道 ok | `logs/notifier-12-question.json`；`n-37` |

保留的 12 条历史切片（`logs/notifier-history.jsonl`）：test×1、done×4、turn-end×4、error×2（其中一条 suppressed=kind-off，无 channels）、question×1。`done` 的 system 通道状态是 `skipped`，`turn-end`/error/question/按配置投递的 test 的 browser 与 webhook 均 `ok`。

**重要限制**：这里的“ok”是 Notifier 裁决管线记录的通道结果（例如系统 toast 脚本执行返回），**不等于用户肉眼看到 Windows toast、浏览器 Notification 弹窗或听到声音**。我们没有授予浏览器通知权限，也未实际确认屏幕弹窗/声音；审批等待、子代理完成事件、跨会话并发归属、SSE 无水位重连/补拉/去重未构造测试。history 记录没有 sessionId 字段，只有任务标题。

### 3.3 MCP Manager（真实会话端到端）

| 场景 | 步骤（摘要） | 预期 | 实际 | 证据 |
|---|---|---|---|---|
| UI 快速接入新增 | 浮窗 MCP 管理器→快速接入：name r3-echo、scope global、stdio、command 为 node、args 指向本地 echo、env 两行（MCP_MARKER、MCP_LOG）、保存 | 连上并发现 echo/marker 两工具 | API servers: global r3-echo status connected tools echo,marker；落盘 `mcp.json` 含 command/args/env；`已安装`服务；实际 pid 子进程存在。**同时暴露 R3-02：表单 cwd 被覆盖为默认工作区** | `logs/mcp-01-add.json`、`mcp-config-evidence.json`；`m-01…m-04` |
| 真实 `ws_mcp_list` | 新会话用 mock 让模型发 `ws_mcp_list` 调用 | DSH 把工具目录给出 | 约 1s 内 UI 显示 `工具调用 ws_mcp_list · {}` 及 `@@global/r3-echo (2 tools): echo, marker`；宿主 system-reminder 也列出 MCP snapshot；工具数 37→40 | `logs/session-02-mcp-list.json`；`m-05` |
| 真实 `ws_mcp_call` | mock 以 `{server:"@global/r3-echo",tool:"echo",arguments:{message:"hello from dsh r3"}}` 调 ws_mcp_call | UI 收到结果，服务端实参对账 | 约 0.8s UI 显示 `R3MOCK[r3g] echo: hello from dsh r3` 并回给模型成最终答复；`temp/mcp/echo-calls.jsonl` 新增 `{kind:"call",name:"echo",arguments:{message:"hello from dsh r3"}}` | `logs/session-03-mcp-call.json`；`m-06` |
| 控制面（同源 API） | 真实页面 `page.eval` fetch 调宿主路由：PATCH servers enabled、PATCH tool-disable、杀 echo 子进程后轮询 | 启停生效、工具禁用持久化、子进程失效能重连 | enabled=false 后 counts.disabled=1（已存在子进程退出未测具体延迟）；重现 enabled → connected 新 pid 6160；杀 pid 后 15s 内 status 恢复 connected 且 pid 变 6804（未观察到 reconnecting）；tool-disable echo → 200 okay 且 `user-state.json` 写入 disabledTools，再恢复 false | `logs/mcp-02-controls.json` |

未测/缺口：UI 编辑/改名/删除、JSON 导入、`.mcp` 导入；工具禁用后真实会话调用拒绝的文案；超时（toolCallTimeoutMs 默认 15000 + 25s 尾结算）；服务端崩溃错误 UX；两个工作空间同名服务不串台；内部 ToolStep/ToolCallParent/ToolsService 身份对象。页面控制台反复出现 `[dsh-mcp-manager] 读不到当前会话…` warning（R3-08），未见异常 exception。

### 3.4 Provider Usage（真实用量 + 适配器框架）

| 场景 | 步骤（摘要） | 预期 | 实际 | 证据 |
|---|---|---|---|---|
| 真实用量入账 | 前序 6 次真实 r3mock 调用（普通对话、MCP 列表/调用、错误重试等）后看设置→用量统计 | 用量随真实会话入账并与宿主数字一致 | 用量可视化显示 864 token（输入 624 输出 144 缓存 96，调用 6、模型 r3mock 100%、活跃 1/180、峰值桶 12-17 864）；`trend/details/2026-12-17.jsonl` 6 条 detail 带 session/turn/step/provider r3mock/model r3-mock/input104 output24 cacheRead16；无手造数字 | `logs/usage-01-probe.json`、`usage-02-tabs.json`、`provider-usage-trend-details.jsonl`；`u-01…u-07` |
| 空态与六 tab | 安装后未发会话时看胶囊/卡片；有数据后依次打开 用量可视化/使用趋势/用量报告/历史报告/适配器/悬浮窗 | 空态可用，各 tab 有内容 | 会话前胶囊“无数据”；内置适配器 opencode-go/zai-coding-cn 无数据、deepseek-official 显示 DeepSeek 余额 -- 谷/距峰（缓存）；趋势图日柱/指标/图例/日期轴（864）；报告页调度默认关；历史报告 0 份；悬浮窗位置可配 | `logs/usage-01-probe.json`、`usage-02-tabs.json`；`u-01…u-06` |
| 自定义适配器经 UI 添加 | 适配器 → r3mock → + 添加适配器 → 可信输入本地 `r3-usage-adapter.mjs` 绝对路径 → 检测文件 → 确认添加 | 检测通过、启用后胶囊/面板显示适配器输出 | 检测：名 r3-usage-local、展示名、version 2；确认后 `adapters.json` 含 user-file/enabled；stats?provider=r3mock ok capsuleHtml `<span>42 次</span>`；reload 后胶囊“42 次”、title 缓存/更新时间；面板有自定义 HTML 两行。添加后原页胶囊要 reload 才更新（R3-06）；`lastSuccessAt` 为 null 而 fetchedAt 有值（R3-07 观察） | `logs/usage-07-adapters.json.json`、`usage-07-stats_provider_r3mock.json`、`usage-07-health.json`；`u-12…u-17` |
| 异常适配器：抛错 | 同源 POST /adapters/add 注册 `r3-usage-bad.mjs`（fetchData 抛 R3_INTENTIONAL_ADAPTER_FAILURE），等 2.5s 读 stats | 错误隔离、不崩宿主、可切回 | stats `{status:"cached", ok:false, reason:"fetch-failed", error:"R3_INTENTIONAL_ADAPTER_FAILURE"}`；页面仍可操作 | `logs/usage-09-adapter-errors.json`；`u-18` |
| 异常适配器：挂起 | 注册 `r3-usage-hang.mjs`（不 resolve，等 abort） | 超时后报错并可切回 | 约等 10s 后 stats `ok:false, error:"fetchData 超时"`（具体计时下限不作强断言）；之后 select 回 r3-usage-local → ok true、`<span>42 次</span>` | `logs/usage-09-adapter-errors.json`；`u-19` |

说明：Provider Usage 的“用量可视化/趋势”本轮核对的是 DSH 自己记录的会话 token 趋势，未发现按会话/Provider 对账（billing reconciliation）功能；插件的 provider 适配器主要显示配额/余额类信息（本轮用自定义样例）。报告（日报/周报/月报）实际生成与推送会触真实 LLM，未在此轮做（留作 NOT TESTED）。

### 3.5 Verify Isolated（自带 skill 脚本与隔离实例）

| 场景 | 步骤（摘要） | 预期 | 实际 | 证据 |
|---|---|---|---|---|
| 带 --browser 启动 | `node …/verify-isolated.mjs --port 0 --browser --no-build --audit --json -- <packages/dsh-notifier>`（隔离 TEMP、PATH 含 dsh shim、DSH_VERIFY_CHROME=Edge） | 起隔离 DSH_HOME + Edge，driver 可截图 | READY 约 11.2s，DSH 子进程活；随即 browser.state 中 Edge pid 已不在、CDP fetch failed、browser-driver snapshot 报“浏览器实例未运行（pid=… 不在）”。**两次复现**。改由我们自己的持久 Edge 打开 token URL 才能继续 | `logs/vi-run2-summary.json`、`vi-run2-verdict.json`、`vi-run2.stderr.log`；R3-01 |
| 独立对照 | PTC 内直接 spawn Edge（ignore/pipe stdio）与 spawn browser-driver launch，对比状态 | 帮助定位 | 直接 spawn 的 Edge 持续存活 /json/version 200；driver launch 在 PTC 内 exit 0 但没写 state 且 stderr 有 `Unable to move the cache: 拒绝访问 (0x5)`、`Unable to create cache` 等。归因置信度低：候选 job object/process.exit 有关，未修 | R3-01 中记录，相关临时 state 已清理 |
| 不带 --browser 启动并打开页面 | `--port 0 --no-build --audit --json -- dsh-notifier 包路径`（无 --browser），用自持久 Edge 打开带令牌 URL；首次英文 Preview Notice→Continue，Get started→关闭；点 Plugins | 隔离实例可用，Notifier 已安装 | READY 约 5.9s，dsh 子进程 34064 活；页面跳过两弹窗后 Plugins 可见，“已安装插件”含 Notifier（`hasNotifier:true`）；截图 `vi2-02`。开页面时无 JS exception 记录 | `logs/vi-run3-summary.json`、`vi-run3-verdict.json`、`vi-run3.stderr.log`；`vi2-01`、`vi2-02` |
| 异常中断/回收 | 对 dsh 子进程 taskkill /T /F，等 vi 退出并读 verdict | 退出非 0、判失败、清理 home | vi exit 1，verdict ok=false，cleanup=done，隔离 DSH_HOME 已删；但 `TEMP` 下残留 `dsh-acl-skill-*`、`dsh-spill-*`、`dsh-subprocess-*`、`node-compile-cache`（若四类都对应本轮）；`--audit` 在仅浏览 UI 后报 suspicious=4（新增 sessions 及 session.v4.jsonl.zstd 等，R3-04）。正常退出（Ctrl+C）未测 | `logs/vi-run3-summary.json`、`vi-run3-verdict.json`、`vi-run3.stderr.log` |
| rc.3 内测声明提取 | 看每次运行的 stderr 警告 | 从产物提取版本/命名空间 | “未能从 dsh 产物提取内测声明版本与命名空间（布局或客户端常量变化？）”，首次弹窗未被预置跳过（R3-05）；靠手工跳过后可用 | `vi-run3.stderr.log`、`vi2-01` |

### 3.6 聚合包 B / C 与 UI 横向检查

- B（仅聚合根依赖）不是“装上就等于功能都在”，本轮真的启动了它：两个浮窗按钮在（用量统计、MCP 管理器），设置里有「通知中心」「用量统计」且都打开，六个宿主 API 返回 200，无 JS exception（仅 MCP 那条 warning）。`logs/b-functional-check.json`、`screenshots/b-01`、`b-02`。未在 B 复跑真实会话/通知/用量全流程，等价性只到“功能面存在”。
- C（仅 Notifier）：已安装列表只有通知器；未做进一步设置操作。
- UI 横向：通用设置→浅色/深色，body 背景色 `rgb(21,21,23)` ↔ `rgb(255,255,255)` 实际切换；语言 combobox 从中文切 English 再切回中文生效（`New Session/Plugins/Settings` 可见）；视口 520×760 主界面 `scrollWidth==innerWidth`，设置 dialog 宽 520 无横向溢出、内层 tab 可横滚；截图 `polish-01…07`。未逐字审插件内英文翻译、键盘导航/焦点落点。

## 4. 五个包的真实可用程度

| 包 | 本轮实际完成 | 可用程度 | 主要缺口 |
|---|---|---|---|
| dsh-notifier | 设置读/写/持久；#3 冲突、断网、超时、迟到状态；webhook 真实投递与头；渠道停用；历史清空；真实 done/turn-end/error/question 事件 | **高（本轮证据最厚）**；核心可进公开测试版 | 真实可见 toast/浏览器弹窗/声音未验；审批等待/子代理/多会话归属/SSE 补拉未验；R3-03 列表不自动刷新；渠道测试文案易误解（R3-09） |
| dsh-mcp-manager | UI 新增全局 stdio server → 真实会话 ws_mcp_list/ws_mcp_call；启停；工具禁用持久；杀子进程自动重连 | **中高，核心可用** | R3-02 cwd 被覆盖（P2）；UI 编辑/删除/导入未验；超时/错误 UX/多工作区隔离/身份对象未验；console warning R3-08 |
| dsh-provider-usage | 真实 6 次调用入账 864 token；六 tab UI；自定义适配器 UI 添加+面板/胶囊；坏适配器/挂起隔离；趋势数据落盘 | **中高，核心可视化与适配器可用** | 报告生成/推送未验；R3-06 需 reload；R3-07 lastSuccessAt 观察；Windows ACL（R3-11，涉及同仓 atomic-write） |
| dsh-verify-isolated | 无 --browser 隔离实例可启动、可开 UI、插件在；强杀可清理 home；官方脚本选项/证据目录 | **受限可用；不能作为无附加说明的公开能力宣传** | **R3-01 --browser 失效（P1）**；R3-05 rc.3 内测声明提取失败；R3-04审计误报；TEMP 残留；正常退出未验 |
| dsh-plugins-all | B 仅聚合根可安装、加载、打开功能面；同点依赖指纹一致 | **中（聚合安装面通过）** | 未在 B 复跑完整业务对照；B 只显示根包属 DSH 展示；依赖子包各自缺陷仍存在 |

## 5. 发布建议

### 5.1 公开测试版（针对 rc.3）

**建议：可有条件发布，不建议“全套无保留”发布。**

1. 发布前必须处理：R3-01（修好 `--browser` 或从本版公开能力里明确剔除/标试验性，并在 README 说明手开带令牌 URL 也可用）；R3-02（表单 cwd 不应被静默覆盖）。
2. release notes 必须如实写出：本轮只验证到本地 mock Provider、回环 webhook、本地 stdio MCP；真实 DeepSeek 登录/付费模型/Bark/公网 webhook 未做；真实 Windows toast/浏览器 Notification 弹窗与声音未目视/耳听确认；审批等待、子代理事件、多会话并发、SSE 补拉、MCP 超时/多工作区、报告生成、卸载重装未验。
3. 若做不到 1，则建议**只对 Notifier / MCP Manager / Provider Usage 三个核心业务包（及聚合）开放测试**，并把 Verify Isolated 明确标为不可用或暂不随公开测试版宣传。
4. R3-03/R3-04/R3-05/R3-06/R3-09 可带已知问题发布测试版，但应有 Issue 跟踪与修复计划；R3-11 应在安全说明中明示 POSIX 0600 在 Windows 不提供同等 ACL 限制。

### 5.2 稳定版

**不建议。** 稳定版前至少：

- `pnpm test` 转绿或明确平台豁免并改断言（现 2 FAIL，含模式权限）；`test:scripts` 160 FAIL 逐项归因修复；`pack:check` 原始命令在 Windows 可跑；#9–#14 关闭；Node24 对照跑通。
- R3-01、R3-02 及 Windows ACL（R3-11）修完并回归；Verify Isolated 正常退出/强制中断/残留临时目录闭环。
- 补齐：真实通知权限下弹窗/toast/声音可见性、审批等待/子代理/多会话通知、MCP 超时与多工作区、Provider Usage 报告生成/推送、卸载→重装→数据恢复、重复注册；`--audit` 误报清除。

## 6. 缺陷索引（详见 `issues.md`）

| ID | 严重度 | 摘要 | 证据 |
|---|---|---|---|
| R3-01 | P1（限 verify-isolated） | `--browser` 的 Edge 约 1 秒内死亡，driver 全线失败 | `vi-run2-summary.json`、两次复现 |
| R3-02 | P2 | MCP 快速接入 cwd 被 currentCwd 覆盖 | `mcp-01-add.json`；源码 `packages/dsh-mcp-manager/src/client/float/quick-add.ts:234-238` |
| R3-11 | P3（安全语义） | Windows DACL 为继承的宽松项（Authenticated Users M、Users RX）；mode 0600→0666 | `r3-windows-acl.txt`、`r3-pnpm-test-shim.log` |
| R3-04 | P3 | `--audit` 把正常打开 UI 产生的 sessions 写入判可疑（4 项） | `vi-run3-verdict.json` |
| R3-05 | P2/P3 | rc.3 内测声明版本提取失败，首启弹窗不自动跳过 | `vi-run3.stderr.log`、`vi2-01` |
| R3-03 | P3 | 发送测试后通知记录不自动刷新 | `notifier-08-real-test.json`、`notifier-09-history.json` |
| R3-06 | P3 | 添加适配器后胶囊要 reload 才变 | `usage-07-*`、`u-14/u-15/u-17` |
| R3-07 | P3 | stats `lastSuccessAt` 恒 null 而 fetchedAt 有值 | `usage-07-stats_provider_r3mock.json` |
| R3-08 | P3 | mcp-manager 读不到当前会话 warning 噪声 | `logs/a-plugins-snapshot.json` 等 |
| R3-09 | 设计观察 | 渠道卡「发送测试」恒 dry-run 且拒回环，文案易误解 | `notifier-07/08` |
| R3-10 | 环境/文档 | `dsh plugin add` 需 PATH 有 pnpm 且先建 web 模板 | `official-add-d/e/f.log` |

另：第二轮 AC-003（README 字段警告）未复测；AC-006（verify-isolated 传 `.tgz`）本轮用目录路径，未用 `.tgz` 重测，仍未关闭。

本轮没有在独立工作树写最小修复：问题都先停在定位/建议（符合“必要的最小修复可做而非必须做”，也避免在未充分回归下改动）。所有建议写入 `issues.md`。

## 7. 未测 / 风险（不得读作可用）

- 真实 DeepSeek 账号登录、付费/公网外部请求、真实 Bark/公网 webhook；所有验证用 127.0.0.1。
- 浏览器 Notification 权限允许后的系统弹窗、Windows toast 实际可见性、实际声音；审批等待/子代理/多会话并发归属；SSE 首连/断线补拉/刷新去重（只有 API history 与清空）。
- MCP：UI 编辑/删除/导入、工具禁用后真实调用的拒绝文案、超时/错误、多工作区同名隔离、ToolStep/ToolCallParent/ToolsService 身份对象。
- Provider Usage 报告实际生成与推送（会真实请求 LLM，未授权）、Provider 用量计费对账、窗口/账本更多边界。
- Verify Isolated 正常退出；`.tgz` 入参；更多清理边界。
- 插件级停用/卸载/重装/数据恢复、重复注册、聚合 B 的业务全流程对照、Node24 对照、`pnpm install --offline`/`build` 本轮复跑。
- 键盘可操作性/焦点、逐字 i18n 审批。

## 8. 清理与终态

- 清理前 `taskkill /PID <p> /T /F` 结束 4 棵本轮进程树：host A 7532（含 mcp echo 24816）、Edge 44288、webhook 35620、mock-llm 40976。之后按命令行匹配 `rc3-acceptance/round-3` 的进程数 **0**。
- `round-3/temp` 删除（约 2,048,940,457 字节，含隔离 home/profile、browser-profile、pnpm store、含令牌 state、vi-tmp、原始日志）。最终 `Test-Path` = false；记录 `logs/r3-cleanup.json`。日志中带令牌 URL 已脱敏为 `token=***`。
- 日常 DSH：`USER_HOME/.dsh` mtime 仍为 `2026-12-17T12:20:22.6122156Z`（会话前），未改其 profile、未读其凭据/会话。
- Git：main HEAD = worktree HEAD = `952447f9eda5ad6f388d12484fc1238dfe413d06`；两者 `git status --porcelain` 均 0 行。main 未写；worktree 无改动；无提交/推送。
- 本轮产物全在 `research/rc3-acceptance/round-3/`（本地研究区）：4 份主文档 + `windows-ci-proposal.md`、`logs/` 73 个文件、`screenshots/` 97 张、`scripts/` 68 个文件、`artifacts/` 5 个 tgz。

## 9. 交付物入口

| 文件 | 用途 |
|---|---|
| `README.md` | 环境、槽位、证据约定、复跑入口、终态清理 |
| `test-matrix.md` | 第二轮 45 项逐项更新（含第三轮状态/证据）+ 本轮新增场景矩阵 |
| `acceptance-report.md` | 本报告 |
| `issues.md` | R3-01～R3-11：复现、影响、归因置信度、修复建议 |
| `windows-ci-proposal.md` | #14 的 Windows CI 方案（未改 workflow） |
| `scripts/` | 可复跑脚本、mock LLM/MCP/webhook、shim、库 |
| `logs/`、`screenshots/`、`artifacts/` | 当次原始读数（脱敏）与截图、重打制品 |

关键证据起点：`logs/notifier-history.jsonl`（12 条真实历史）、`logs/session-03-mcp-call.json`（MCP 端到端）、`logs/usage-01-probe.json`（864 token 账本 UI）、`logs/r3-pnpm-test-shim.log` 与 `r3-pnpm-test-scripts.log`（套件红）、`logs/vi-run2-summary.json`（--browser 失败）、`logs/r3-windows-acl.txt`（ACL）、`logs/r3-cleanup.json`（收尾）。
