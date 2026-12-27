# DSH Plugin Hub 第四轮独立验收 — MCP Manager 业务验收报告

- slot: mcp（子代理 mcp-accept）；日期: 2026-12-17（Asia/Shanghai）；RUN: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006
- 环境: verify_rc4_mcp | DSH 0.3.0-rc.3 | Node v26.15.0 | 独立 Edge headless (CDP) | host 127.0.0.1:9211 | 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机，无外网/真实凭据）
- 制品: @wingsky-1/dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 状态汇总: 共 19 个场景，PASS 15，FAIL 3（high 1 / medium 2），BLOCKED 0，NOT TESTED 1。

## 0. 结论先行

- 最重要缺陷 **BUG-MCP-01（HIGH）**：在 DSH 0.3.0-rc.3 下，mcp__<id>__<tool> 直呼工具重新出现在模型工具列表且真实可执行（连续两轮 45 个 tools 中含 5 个 mcp__ 工具；直呼 echo 成功返回 marker），违背 README「模型只见 ws_mcp_*、直呼应被隐藏/拒绝」。
- **BUG-MCP-02（MEDIUM）**：默认空白新会话页，MCP 浮窗按钮被 dsh-provider-usage 用量胶囊完全遮挡（z-index 10 vs 40），真实鼠标点击打开的是用量面板；只能用 JS click 等替代进入。
- **BUG-MCP-03（MEDIUM）**：#17 导入接口按 README/UI 文案传标准 {mcpServers:{...}} 包裹 JSON 得 400；只有顶层 {serverName:config} 被接受。
- #17 的 cwd / serverCwd 分离（UI 新建、改名、改归属；POST/PATCH/旧客户端只传 cwd 的兼容）、持久化与重启自动重连均通过。
- #22 的未知 mainView 告警去重通过：3 次 reload 各恰好 1 条，P/W 切换 0 条，另一 workspace 的告警未被抑制。
- 未测 1 项：UI-05 hasSecrets 服务器改名/改归属拦截；另有 1 次未复现的 UI 主线程无响应列在观察 OBS-2。
- 清理：本 slot 启动的 host/browser/mock 已全部停止并按 PID 复核；TCP 9210/9211/9212 全 closed，node 进程命令行无本 slot 残留。

## 1. 方法与真实性分级

- 真实宿主：verify_rc4_mcp（隔离 DSH_HOME=temp/home-mcp）+ 候选安装制品；startHost 显式端口 9211。
- 真实 UI：独立 Edge headless CDP；真实鼠标点击用 Input.dispatchMouseEvent，输入用 CDP Input.insertText / 原生 setter；不是 jsdom。
- 合成部分：LLM 是本机 127.0.0.1:9210 的 OpenAI 兼容 mock Provider（由提示中的 [R4_CALL_B64] 指令触发 ws_mcp_* / mcp__ 工具调用）。因此这是一条「真实宿主会话 + 本地合成模型」的模型工具流，不是公网模型，也不是纯单测或合成 DOM 事件。
- 本地 stdio MCP echo 子进程（echo-mcp.mjs）真实 spawn，返回自身 cwd/pid/marker/收到 args，并写 JSONL 日志供比对。
- 部分流程（打开 MCP 浮窗）因 BUG-MCP-02 遮挡改用 JS el.click() 进入，已在 UI-04 说明；其它表单保存用真实鼠标。
- 仅写 RUN/subagents/mcp、logs/subagents/mcp、screenshots/mcp、temp state 与本 slot 预置目录；未改共享脚本/WT/正式仓/前轮证据/用户 DSH_HOME。

## 2. 缺陷详情

### BUG-MCP-01 [HIGH] mcp__<id>__<tool> 直呼工具重新出现在模型工具列表且可真实执行（中间层纪律被绕过）

- 场景: TOOL-02；issue: 未编号（rc.3 适配回归 / 安全纪律）
- 影响: 模型可直接调所有 MCP 工具，绕过 ws_mcp_call 的根校验/中间层工具级禁用等面；README 的模型不可见承诺失效。
- 最小复现: (1) verify_rc4_mcp 的 project 级 ui-proj-1 已 connected（cwd=...\temp\cwd-mcp\proj-p）。 (2) 在真实 UI 会话发送含 [R4_CALL_B64: base64({name:'ws_mcp_list',arguments:{}})] 的消息；mock 记录的请求 tools[] 有 45 项，含 5 个 mcp__oC9T1AVzO3E___* 。 (3) 再发一轮普通文本并抓请求：tools[] 仍含这 5 个（非首帧竞态）。 (4) 发送 [R4_CALL_B64: base64({name:'mcp__oC9T1AVzO3E___echo',arguments:{message:'r4-direct-probe'}})]；toolcall-attempt present=true，tool 结果 {"server":"r4-echo-mcp",...,"marker":"ui-proj-1-P","args":{"message":"r4-direct-probe"}}。
- 根因/源码线索: 静态线索（未改代码、未做修复验证）：packages/dsh-mcp-manager/src/server/visibility/impl/mask/index.ts:106,114 以 face.tools.restrict({deny:[...]}) 隐藏直呼工具；候选依赖的 DSH 0.3.0-rc.3 @deepseek-ai/dsh-tools README:89-93 与 lib/types/index.d.ts:113-123 说明 restrict 仅作用于继承工具，本 scope 自身注册/包含仍可见且取交集。middleware-register.ts:962 起的 pre-execute 直呼守卫也未拦下该调用（精确原因待针对性单测）。
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s10-mock-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s11a-second-turn-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s12-direct-call-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s12-direct-call-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/12-visibility-second-turn.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/13-direct-call-attempt.png

### BUG-MCP-02 [MEDIUM] 默认空白会话 MCP 浮窗按钮被 provider-usage 用量胶囊完全覆盖（z-index 10 vs 40），真实点击打开用量面板

- 场景: UI-04；issue: 未编号（与 dsh-provider-usage 相邻 UI 集成）
- 影响: 空白新会话页鼠标无法进入 MCP 管理器（默认窗口宽度）；只能借 JS/键盘等替代操作。
- 最小复现: (1) 1440x1000 在默认空白新会话页（无对话）。 (2) document.querySelector('[data-dsh-mcp-float]') 按钮 rect x=1366 y=80 w=64 h=29；provider-usage 胶囊 rect x=1365 y=88 w=73 h=26。 (3) elementFromPoint(1398,94) 返回 .dou-float（aria-label=用量统计）；真实鼠标点 (1398,94) 打开用量面板（截图 03）。
- 根因/源码线索: float.ts:631-636 floatTopOffset 在空白会话返回 cfg.blankY=40（state.ts:128 默认），pill top = [data-conversation-scroll] rect.top 40 + 40 = 80；packages/dsh-provider-usage/src/client/index.tsx:212-247 repositionPill 用同一 rect.top 40 + DEFAULT offsetY 48 = 88，z-index 40 覆盖 10。1440 时 conversationHost 区 x280..1248，两浮窗都右对齐：MCP x1176..1240，用量 x1175..1248；1920 同样重叠。非 MCP 自身改动，属两插件默认布局冲突。
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/geo-container-probe.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/03-mcp-manager-open.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/04-mcp-panel-via-jsclick.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/04-ui-at-1920x1080.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/ui-03-mcp-manager-open-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/ui-04-mcp-panel-via-jsclick-snapshot.json

### BUG-MCP-03 [MEDIUM] 按 README/UI 文案粘贴标准 {mcpServers:{...}} 包裹 JSON 导入返回 400，只接受顶层 {serverName:config}

- 场景: API-05；issue: #17
- 影响: 用户按文档/文案粘贴业界常见 mcpServers 文件会被拒绝，导入可用性受损（数据不大，但属功能与文档不一致）。
- 最小复现: (1) POST /api/dsh-mcp/import/json {json:JSON.stringify({mcpServers:{'import-wrap-1':{command:'node',args:['x.js']}}}),scope:'project',cwd:'<proj-p>'} (2) 得到 400 unsupported entry (need command or url)。 (3) 对照组：同样的 server 配置改成顶层 {'import-plain-probe-DO-NOT-ADD':{...}} → 200 imported:['import-plain-probe-DO-NOT-ADD']，随后 DELETE 清理。
- 根因/源码线索: src/server/config/import.ts:65-66 parseClaudeJson 把顶层每个 key 当 server 条目；'mcpServers' 对象无 command/url 被拒。UI 文案与 README 的 mcpServers 措辞期望包裹格式。
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-wrapper-response.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-plain-control.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-plain-control-cleanup.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/30-import-wrapper-probe.png

## 3. 场景明细（issue / 状态 / 环境 / 制品 / 操作 / 预期 / 实际 / 频率 / 证据）

### ENV-01 · PASS · issue — — 制品哈希校验、verify_rc4_mcp 配置与真实宿主启动

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: prep.mjs 计算依赖 tgz 与安装副本 sha256；--dump-config 校验 profile；startHost('mcp', {port:9211}) 显式端口启动真实 DSH。
- 预期: 哈希与 BRIEF 一致；profile 载入 r4mock provider 与 dsh-mcp-manager；宿主可用。
- 实际: mcp tgz 与安装 lib/index.js 哈希匹配；notifier tgz sha256=5ea1bc55… 亦匹配；--dump-config exit 0 含 r4mock 与 mcp-manager；宿主在 127.0.0.1:9211 启动。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/artifact-hashes.txt | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/config-dump.txt

### UI-01 · PASS · issue #17 — 真实 UI 快速接入新建：POST 的 cwd=会话、serverCwd=服务目录且落盘/子进程一致

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: MCP 管理器→快速接入，填 name=ui-proj-1 scope=project command=node args=echo-mcp.mjs env(R4_ECHO_LOG/R4_ECHO_MARKER/R4_ECHO_LABEL) cwd=svc 中文 空格，真实 CDP 鼠标点击 保存；抓 Network 请求并读 store 与 echo 子进程日志。
- 预期: POST body cwd=proj-p、serverCwd=svc 中文 空格；store 的 cwd 为服务目录；子进程 cwd 与 marker 正确。
- 实际: POST /api/dsh-mcp/servers 201；捕获 body 同时含 cwd=...\temp\cwd-mcp\proj-p 与 serverCwd=...\temp\cwd-mcp\svc 中文 空格；store cwd=svc 中文 空格；echo-ui-proj-1.jsonl pid=45132 cwd=svc 中文 空格 marker=ui-proj-1-P；UI 显示 共 1 台 · 运行中 1。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s06-network-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s06-servers-after-ui-save.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s06-after-ui-save-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-ui-proj-1.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/07-filled-quick-add-form.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/08-after-ui-save.png

### UI-02 · PASS · issue #17 — 真实 UI 编辑改名迁移：POST 新名（保留 serverCwd）→ DELETE 旧名

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 编辑 rename-me（无 env）；把 #dm-f-name 改为 rename-me-2，真实点击 保存；抓 POST/DELETE 与 store。
- 预期: 改名后新条目仍指向原服务目录 svc-plain，旧条目消失；迁移以 POST+DELETE 完成且不把 server cwd 当作会话 cwd。
- 实际: 捕获 POST 新名 {name:'rename-me-2', cwd:proj-p, scope:'project', serverCwd:svc-plain}，随后 DELETE ?name=rename-me&scope=project；summary 中 rename-me 消失、rename-me-2 connected；store cwd=svc-plain。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s22-rename-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s22-rename-after-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/22-rename-edited-form.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/22-rename-after-save.png

### UI-03 · PASS · issue #17 — 真实 UI 编辑改归属 project→global：迁移后全局 store 生效

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 在 9 台运行中状态下编辑 rename-me-2，把 #dm-f-scope 由 project 改 global，真实点击 保存；抓 POST/DELETE 并核对 summary/store。
- 预期: POST 新条目 scope=global、cwd=proj-p、serverCwd=svc-plain；DELETE 旧 project 条目；全局列表增 rename-me-2 且仍 connected。
- 实际: s25 重试成功：POST /api/dsh-mcp/servers 带 scope global + serverCwd svc-plain，随后 DELETE ?name=rename-me-2&scope=project；1s 后对话框回到 添加服务器，summary 9 connected 且 rename-me-2:global、api-global:global；final-state-summary.json 的 global store 含 rename-me-2 cwd=svc-plain，project store 7 台已无它。s23 首次尝试页面无响应（表单镜头后再测同流程成功）；另见 OBS-2。
- 频率: 重试 1/1 成功；首试 1 次页面无响应未复现
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s25-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/final-state-summary.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/25-scope-edit-before.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/25-scope-edit-after.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/23-scope-to-global-form.png

### UI-04 · FAIL · issue 未编号（相邻 UI 集成） — 默认空白会话：MCP 浮窗按钮被用量统计胶囊完全遮挡，真实点击打开的是用量面板

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 1440x1000 与 1920x1080：document.elementFromPoint(MCP 按钮中心)；在 1440 用真实 CDP 鼠标点击按钮中心；再以 JS el.click() 对照。
- 预期: MCP 管理器浮窗按钮可被真实点击并展开浮窗。
- 实际: MCP 按钮 rect x=1366 y=80 w=64 h=29 z-index:10；provider-usage 胶囊 rect x=1365 y=88 w=73 h=26 z-index:40；中心点 elementFromPoint 返回用量胶囊；真实点击打开的是 'opencode-go-builtin 用量' 面板（截图 03），MCP 未开。JS el.click() 可开 MCP（04）。1920x1080 仍被覆盖（04-ui-at-1920x1080.png）。
- 频率: 2/2 视口 elementFromPoint 被遮挡；1440 真实点击 1/1 命中用量胶囊
- 严重度: medium
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/geo-container-probe.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/03-mcp-manager-open.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/04-mcp-panel-via-jsclick.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/04-ui-at-1920x1080.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/ui-03-mcp-manager-open-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/ui-04-mcp-panel-via-jsclick-snapshot.json

### API-01 · PASS · issue #17 — POST /servers 的 serverCwd 矩阵：显式/中文空格/空/null/相对/旧客户端只传 cwd/global

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: session cwd=proj-p，依次 POST 7 个 server，变化 serverCwd；核对响应、两份 mcp.json 与 echo 子进程日志的 cwd/marker。
- 预期: serverCwd 成为 server.cwd 并决定子进程 cwd；cwd 只切会话；空/null 不写 cwd；只传 cwd 的旧客户端保持原语义；global 写全局 store。
- 实际: 全部 201 created/connected：api-explicit-2→svc-plain(pid 26084)；api-cnspace→svc 中文 空格(35572)；api-emptycwd→summary/store 无 cwd，子进程 cwd=temp/cwd-mcp(37816)；api-nullcwd→同(45020)；api-relative→store 原样 'svc-relative'，子进程 cwd=temp/cwd-mcp/svc-relative(46684)；api-legacy（仅 cwd=proj-legacy）→会话切到 proj-legacy 且 server.cwd=proj-legacy(41548)、项目 store 落在 proj-legacy；api-global（scope global, serverCwd=svc-alt, cwd=proj-p）→全局 store cwd=svc-alt、子进程 cwd=svc-alt(12056)、会话仍 proj-p。
- 频率: 7/7
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s08-api-matrix-results.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s08-project-store.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s08-global-store.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s08-servers-P-after-matrix.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-api-matrix.jsonl

### API-02 · PASS · issue #17 — PATCH ?cwd= 定位 + enabled 开关 + 跨工作空间同名服务器互不影响

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 对 P 的 iso-echo PATCH enabled false→true→cwd=svc 中文 空格→恢复→以 cwd=W PATCH 同一 name；每个动作后读 summary 与子进程。
- 预期: enabled 布尔返回 202 并断/连子进程；PATCH cwd 定位到对应 workspace；改 W 不影响 P。
- 实际: enabled:false→202，旧 pid 18512 死；enabled:true→202 connected 新 pid 44848；PATCH cwd→200 connected 新 pid 48960 cwd=svc 中文 空格；恢复后 connected；cwd=W PATCH → 仅 W iso-echo disabled，P iso-echo 保持 connected；恢复 W→202。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s18-mutations-summary.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s18-store-P-after.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-iso-P.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-iso-W.jsonl

### API-04 · PASS · issue #17 — JSON 导入 plain 映射：imported/skipped/overwrite/delete 与子进程生命周期

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: POST /api/dsh-mcp/import/json 传顶层 plain map {'import-echo-2':{command,args,cwd:svc 中文 空格,env}}；重复导入；overwrite=true 改 cwd/marker；DELETE；核对响应与 echo 日志。
- 预期: 首次 imported；重复 skipped 且不新增子进程；overwrite 更新并起新子进程；DELETE 后条目与子进程消失。
- 实际: 首次 200 imported:[import-echo-2] 子进程 27848/41980 cwd=svc 中文 空格 marker=import-2-P；重复 200 imported:[] skipped:[import-echo-2]；overwrite 200 imported:[import-echo-2] 新子进程 49516/28852 cwd=svc-plain marker=import-2b-P，随后旧 pid stdin-end；DELETE 200 后 summary 无该条目、子进程已死。（s18 早前 plain 导入同名流程也一致：40872→37556 后 DELETE。）
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s31-import-responses.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-import-2.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-import-1.jsonl

### API-05 · FAIL · issue #17 — 按 README/UI 文案粘贴标准 mcpServers 包裹 JSON 导入得 400

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: POST /api/dsh-mcp/import/json {json: JSON.stringify({mcpServers:{'import-wrap-1':{command:'node',args:['x.js']}}}), scope:'project', cwd:proj-p}；随后以同 payload 的顶层 plain map 作对照（随后 DELETE）。
- 预期: README:6/107 与 UI 提示 '粘贴 mcpServers JSON 导入' 暗示常见 mcpServers 包裹格式可导入（或至少给出支持格式说明）。
- 实际: 包裹格式 400 {error:'server "mcpServers": unsupported entry (need command or url)'}；对照 plain map 200 imported:[import-plain-probe-DO-NOT-ADD]。parseClaudeJson 只接受顶层 {serverName: config}。
- 频率: 1/1（plain 对照 1/1）
- 严重度: medium
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-wrapper-response.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-plain-control.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-plain-control-cleanup.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/30-import-wrapper-probe.png

### API-06 · PASS · issue — — tool-disable 跨空间防串台校验；禁用后 ws_mcp_call 被拒；解除后恢复

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: PATCH /api/dsh-mcp/tool-disable?cwd=P：server=@proj-w/iso-echo,tool=echo,disabled=true（跨空间）→再以 P 的同一 server 调用；真实会话 ws_mcp_call echo；disabled:false 后再调。
- 预期: 跨空间 400；同空间 200 并写 user-state；ws_mcp_call 返回禁用错误而非执行；恢复后可执行。
- 实际: 跨空间 400 'server "@...proj-w/iso-echo" 不属于当前工作空间；路由一致性校验失败（防跨空间串台）'；P 的 iso-echo 200，user-state disabledTools[proj-p].iso-echo=['echo']；真实 ws_mcp_call → Error: ws_mcp_call: 工具 "@.../iso-echo/echo" 已被用户在「MCP」浮窗禁用…；disabled:false→200 后 echo 成功 pid=37832 marker=iso-P cwd=svc-plain。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-echo-disabled-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-echo-reenabled-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-iso-P.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/19-echo-disabled.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/19-echo-reenabled.png

### LIFE-01 · PASS · issue #17 — 宿主重启后持久化读回、旧子进程回收、自动重连；UI 刷新可见

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: stopHost→确认旧 echo 子进程已死→同端口重启（真实 DSH）；等自动重连；POST /api/dsh-mcp/session {cwd:proj-p}；读 store/summary，检查 echo 新 startup。
- 预期: 重启后配置仍在，旧子进程不残留，自动重连，子进程 cwd/marker 与原配置一致。
- 实际: 旧 host 30452 停后旧 echo 子进程 49932/45132 均 dead；新 host 33296；当时 1 台，重启后自动 connected，echo 新 pid 39204（discover）与 20292（real）cwd=svc 中文 空格 marker=ui-proj-1-P；POST session 200。s30 再次重启后 health {servers:9,connected:9,tools:45}、GET /servers 9 台 connected。
- 频率: 2/2 重启均恢复
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s07-servers-after-setSession.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s07-servers-reconnected.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s07-health-after-restart.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-ui-proj-1.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-after-restart-health.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-after-restart-servers.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/09-after-restart-reconnect.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/29b-final-after-wait.png

### LIFE-02 · PASS · issue #17 — 工具调用超时：toolCallTimeoutMs=800 时 sleep 2500 得到 REQUEST_TIMEOUT，连接保持

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: PATCH iso-echo toolCallTimeoutMs 800→200；真实会话 ws_mcp_call sleep {ms:2500}；核对结果与 server 状态；恢复 timeout=15000 后再 echo。
- 预期: 调用在阈值附近返回结构化超时错误，server 不崩溃；恢复后可成功调用。
- 实际: ws_mcp_call 结果 'Error: ws_mcp_call: 远端工具返回错误：MCP tool "sleep" failed: REQUEST_TIMEOUT: Request timed out；可先用 ws_mcp_detail 核对参数 schema 后重试'；server 仍 connected；恢复 15000 后 echo 成功（pid=22468 marker=iso-P）。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-timeout-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-after-timeout-echo-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/19-timeout.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/19-after-timeout-echo.png

### LIFE-03 · PASS · issue #17 — MCP 子进程崩溃：ws_mcp_call 得到连接关闭错误，自动重连新 pid 后 echo 成功

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 真实会话 ws_mcp_call iso-echo crash（子进程 exit 17）；观察错误、echo-iso-P.jsonl 重启记录与状态序列；再 ws_mcp_call echo。
- 预期: 错误明确、server 自动重连（reconnect 默认 500ms 起），随后调用可用。
- 实际: 结果含 'MCP connection closed'；echo-iso-P.jsonl 记录新 startup pid 36644（initialize+tools/list）；随后 echo 成功返回 pid=36644 marker=iso-P cwd=svc-plain。状态采样为 connected（采样间隔未捕到中间态）。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-crash-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-after-crash-echo-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-crash-status-seq.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-iso-P.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/19-crash.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/19-after-crash-echo.png

### LIFE-04 · PASS · issue #17 — health / resume 契约与非法 body 400

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: GET /api/dsh-mcp/health；POST /api/dsh-mcp/resume 依次 {cwd:proj-p}、{}、[]；随后 PATCH timeout 检验。
- 预期: health 返回统计；resume 合法 body 200；非 object body 400。
- 实际: health 200（s27 实测 {ok:true, servers:9, connected:9, tools:45, catalogCacheEntries:12, middleware:{units:4, connections:9, connected:9}}；s30 重启后同口径 {servers:9, connected:9, tools:45, middleware.units:2}，已保存 final-state-summary.json）；resume {cwd:P} 200；{} 200；[] 400 {error:'invalid JSON body'}。PATCH 600/15000 各 200；切换瞬间 health connected 8，1.5s 后回到 9。s27 stdout 未单独落盘，数字见本记录与 final-state-summary。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/final-state-summary.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-crash-status-seq.json

### WS-01 · PASS · issue — — 多工作空间同名 server 隔离：W 只列 W 的 server；P/W 各自调用到各自 child

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 在 W(proj-w) 与 P(proj-p) 各建同名项目级 iso-echo（不同 env marker/log/cwd）；在 W 会话 ws_mcp_list 与 ws_mcp_call where tag=W；切 P 会话 ws_mcp_call 同名 where tag=P。
- 预期: 列表只含当前 root 的项目级+global；同名 server 调用互不串台（不同 pid/cwd/marker）。
- 实际: W：2 servers/10 tools（api-global+iso-echo），响应含 @...\proj-w\iso-echo（5 tools）；W where → marker=iso-W pid=19132 cwd=svc-alt。切 P：P where 同名 iso-echo → marker=iso-P pid=18512 cwd=svc-plain。两个 workspace 的同名 server 各自用各自子进程。
- 频率: 1/1 每边
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s16-W-list-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s16-W-list-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s17-W-where-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s17-P-where-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-iso-W.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-iso-P.jsonl | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/16-W-ws-mcp-list.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/17-W-where.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/17-P-where.png

### TOOL-01 · PASS · issue — — 真实会话（本地 mock LLM）ws_mcp_list 与 ws_mcp_call echo/where 成功

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 真实 UI 会话（cwd proj-p）发送带 [R4_CALL_B64] 的提示，驱动 mock OpenAI Provider 发出 ws_mcp_list；再以 ws_mcp_call echo server=@<绝对root>/ui-proj-1、arguments {message:'r4-via-ws-call'}。
- 预期: 模型仅见 ws_mcp_*；ws_mcp_list 返回当前 root/server/tool；ws_mcp_call 返回真实 echo 的 cwd/marker/args。
- 实际: ws_mcp_list 返回 'Workspace ...proj-p: 7 servers / 35 tools'（含 tool schema 摘要）；ws_mcp_call 回照 {server:'r4-echo-mcp',tool:'echo',pid:20292,cwd:'...svc 中文 空格',marker:'ui-proj-1-P',args:{message:'r4-via-ws-call'}}。此流程为真实宿主+本地合成模型 Provider，不是公网模型/纯单测。
- 频率: 1/1
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s10-ws-mcp-list-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s10-mock-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s13-ws-call-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s13-ws-call-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/11-real-ws-mcp-list.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/14-ws-mcp-call.png

### TOOL-02 · FAIL · issue — — HIGH：mcp__<id>__<tool> 直呼工具出现在模型工具列表两轮不消失，且直呼 echo 真实执行成功

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 真实会话请求的 mock 记录检查 tools[]：第 1 轮 ws_mcp_list 请求、第 2 轮普通消息请求。再发 [R4_CALL_B64: {name:'mcp__oC9T1AVzO3E___echo', arguments:{message:'r4-direct-probe'}}] 直呼。
- 预期: README:108/256/328：模型只见 ws_mcp_* 四件套；mcp__ 直呼工具从模型工具表剥离，并在执行前被拒。
- 实际: 两轮请求 tools 均为 45 个，其中含 5 个直呼：mcp__oC9T1AVzO3E___crash/echo/hang/sleep/where（server id oC9T1AVzO3E）。直呼 echo 的 toolcall-attempt present=true，tool 返回 {"server":"r4-echo-mcp",...,"marker":"ui-proj-1-P","args":{"message":"r4-direct-probe"}} — 真实执行成功，未被拒。
- 频率: 2/2 请求均暴露；直呼执行 1/1 成功
- 严重度: high
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s10-mock-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s11a-second-turn-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s12-direct-call-requests.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s12-direct-call-snapshot.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/12-visibility-second-turn.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/13-direct-call-attempt.png

### WARN-01 · PASS · issue #22 — 未知 mainView 告警：每 episode 1 次，P/W 多次 reload 不互相抑制、切换不刷屏

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: P 页面 reload 后 1.2s 收 console 事件；点 W 的 新建会话 按钮（确认 /servers cwd=proj-w）收事件；reload W；点 P 新建会话；reload P；另外首轮进入与早期 reload 观测。
- 预期: 未知态告警去重（一次未知 episode 一条），切到另一个 workspace 的未知也能告警；已知/切换不产生误报或重复刷屏。
- 实际: s26：reload P→1 条；W 切换→0；reload W→1；P 切换→0；reload P→1。每次 /servers cwd 分别 proj-p→proj-w→proj-p，服务器数 9→3→9。早期 s14a 首轮 reload 收到 2 条（含跨 attach 的残留 1 条），s14b 清空后 reload 1 条。
- 频率: 3/3 reload 各 1 条；2/2 切换 0 条
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s26-reload-P-events.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s26-reload-W-events.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s26-reload-P2-events.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s14b-warning-switch-events.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/26-warning-multi-workspace.png

### UI-05 · NOT TESTED · issue #17 — hasSecrets 服务器改名/改归属应被拦截（防凭据丢失）

- 环境: verify_rc4_mcp（DSH_HOME=temp/home-mcp, cwd=temp/cwd-mcp）; DSH 0.3.0-rc.3; Node v26.15.0; 独立 Edge headless/CDP; host 127.0.0.1:9211; 本地 mock OpenAI Provider 127.0.0.1:9210（仅本机）
- 制品: wingsky-1-dsh-mcp-manager 安装 tgz sha256=6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e; 安装 lib/index.js sha256=bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571
- 操作: 未执行（时间/随机 UI 卡顿后未再跑有 secret server 的改名迁移路径）。
- 预期: README/源码 quick-add.ts:299-306：hasSecrets=true 时改名或改归属应被拒绝并提示新建同名条目。
- 实际: 未实测，无结论。静态线索：quick-add.ts 有 isMigratedEdit && hasSecrets 阻止分支。
- 频率: 0/0
- 证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/mcp/scripts/s22-ui-rename-migration.mjs | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/mcp/scripts/s25-scope-repro.mjs

## 4. 其他观察（非缺陷判定 / 需跟进）

- OBS-1 relative cwd 语义: serverCwd='svc-relative' 原样持久化（store cwd='svc-relative'），子进程 cwd 解析为宿主进程 cwd 下的 svc-relative=...\temp\cwd-mcp\svc-relative 且 connected。是否支持相对 cwd 未见 README 说明；若换宿主 cwd 则指向会变。未计 FAIL，建议文档澄清或保存时规范化为绝对路径。  证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s08-api-matrix-results.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/echo-api-matrix.jsonl
- OBS-2 一次未复现的 UI 主线程无响应: s23 首次把 rename-me-2 的 #dm-f-scope 设为 global 后截图显示表单重置为空白 添加服务器（归属仍是全局）；此后 page.evaluate 全部超时，Page.handleJavaScriptDialog 报 No dialog is showing，持续 >60s。该次未写 store。stopBrowser + reload 后恢复（s24），逐步重做 s25 成功。仅 1 次，原因未定（自动化输入边界或客户端竞态均可能），需复测。  证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/23-scope-to-global-form.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/24-after-reload-recovered.png | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s25-requests.json
- OBS-3 瞬时状态: PATCH toolCallTimeoutMs / enabled 后健康一度报 connected 8/9，约 1.5s 后回到 9；读 summary 的短暂过渡未捕获到 reconnecting。属异步接受语义（202 Accepted）范围，非失败。  证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s19-crash-status-seq.json
- OBS-4 测试边界/真实性: ws_mcp_* 与直呼测试走真实 DSH 0.3.0-rc.3 宿主、真实 session 与真实 stdio MCP 子进程；LLM 为本地 127.0.0.1:9210 OpenAI 兼容 mock（由 prompt 中 [R4_CALL_B64] 驱动工具调用），不是公网真实模型，也不是纯单测/合成 DOM 事件。UI 使用独立 Edge headless + CDP 真实鼠标/输入；部分流程（打开 MCP 浮窗）因 UI-04 遮挡用 JS click 进入，已在 UI-04 说明。

## 5. 未测 / 阻塞

- BLOCKED: 0。
- NOT TESTED UI-05（#17）: hasSecrets=true 服务器的改名/改归属拦截（quick-add.ts:299-306）未实测，无结论。

## 6. 清理情况

- 只清理由本 slot 启动的进程：按 state/tag 的 PID 精确定位 taskkill /T /F；未使用按进程名杀。
- 已停止 PID：host 30452, 33296, 43016, 47840；browser 21092, 19536, 41124, 38988, 26880；mock LLM 36176。
- 复核：最终对 host state/tag state/browser/mock PID 逐一 alive=false；TCP 9210/9211/9212 全部 closed；Get-CimInstance Win32_Process name=node.exe 的 CommandLine 无 verify_rc4_mcp / subagents\mcp / echo-mcp.mjs / mock-llm-mcp.mjs 匹配。
- 清理证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/cleanup.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/cleanup-after-s30.json | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/host-mcp.log | WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/cleanup-final.json
- 清理后未再启动任何 host/browser/mock。

## 7. 证据与脚本索引

- 报告: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/mcp/report.md
- 机器可读结果: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/mcp/findings.json
- 脚本目录: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/mcp/scripts/（prep.mjs, echo-mcp.mjs, mock-llm-mcp.mjs, mcp-lib.mjs, s01…s31, cleanup.mjs）
- 日志与原始证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/
- 截图: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/mcp/
- 终态汇总: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/final-state-summary.json；导入接口证据: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/s30-import-wrapper-response.json, s31-import-responses.json；清理: WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp/cleanup.json, cleanup-final.json

---
状态口径：PASS=按预期通过；FAIL=可复现偏差并给严重度；BLOCKED=环境/权限阻碍；NOT TESTED=未执行无结论。频率为「成功/尝试」；多轮统计在文本内注明。