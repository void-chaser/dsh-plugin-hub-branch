# 第四轮问题清单（issues）

- Run：`r4-20261217-221006`；日期：2026-12-17（Asia/Shanghai）。
- 被测：main `952447f9eda5ad6f388d12484fc1238dfe413d06` + 独立 worktree 中未提交的 `rc3-stabilization.patch`（34 个修改文件）。
- 本轮只做独立验收与证据收集；**没有创建/评论/关闭 GitHub issue、没有推送、没有改版本号**。文中的 id 是本地验收编号，不是维护者已确认的跟踪单号。
- 判定环境：Windows，真实 DSH 0.3.0-rc.3 宿主和真实 Edge；模型用本地回环 OpenAI-compatible mock（脚本化工具调用），不是实际远端模型。四个 slot 的独立场景合计 82 个：PASS 60 / FAIL 9 / BLOCKED 2 / NOT TESTED 11；每条 FAIL 对应下面 1 个缺陷，共 9 个缺陷：HIGH 3、P2/medium 5、P3 1。

## 一、本轮新发现

| ID | 严重度 | 场景 / issue | 摘要 | 状态 |
|---|---|---|---|---|
| BUG-MCP-01 | HIGH | TOOL-02；rc.3 适配回归 | 模型请求工具列表出现并可实际直调 `mcp__<id>__<tool>`，绕过 ws_mcp_* 中间层纪律 | 子代理真宿主确证；主控多轮未复现，待定位触发条件 |
| BUG-MCP-02 | MEDIUM | UI-04；跨插件 UI 集成 | 默认空白新会话的 MCP 浮窗被 Provider Usage 用量胶囊完全遮挡 | 已确认 |
| BUG-MCP-03 | MEDIUM | API-05；#17 | 标准 `{mcpServers:{...}}` 导入被 400 拒绝，只接受顶层 plain map | 已确认 |
| USG-BUG-01 | HIGH | U-S20；#21 | 适配器 providers 接受保留键 `__proto__`，enabled 映射丢键，状态损坏 | 子代理与主控均确证关键部分 |
| USG-BUG-02 | HIGH | U-S21；#13 范围 | 仅 atomicWrite 收紧 DACL；其他 7 个真实产物仍继承宽 ACL | 主控 Get-Acl 复核确证 |
| USG-BUG-03 | MEDIUM | U-S19；#21 | 文档明确“零 import”自包含，检查/添加却接受含 `node:fs` import 的适配器并运行 | 已确认（契约不一致） |
| V4-BUG-01 | P2 | Verify S11；#16 | Preview Notice 自动点“继续”后约 250ms 重探误报 onboardingBlocked/no-skip-button | 确认；3/3 browser runs |
| V4-BUG-02 | P2 | Verify S12；#19 | rc.3 “开始使用”弹窗（root.inert=false）不被自动探测/报告 | 确认（已知未恢复限制） |
| F-R4-NOTIFIER-01 | P3 | N-09；#20 / R3-03 | 发送测试通知后 history 不自动刷新；候选新增的一次 loadHistory 仍早于归档 | 未修复；专用 6/6 FAIL |

### BUG-MCP-01（HIGH）直呼工具泄漏

- 操作（mcp slot 真 UI 会话、真实 stdio MCP）：project 级 `ui-proj-1` connected 后发 `ws_mcp_list` 轮次与后续普通轮次；再发 `mcp__oC9T1AVzO3E___echo` 的 `[R4_CALL_B64]` 直呼。
- 实际：两次模型请求 `tools[]` 各 45 项，都有 5 个 `mcp__oC9T1AVzO3E___*`；直呼发出 `toolcall-attempt` 并收到真实 echo 结果 `{server:'r4-echo-mcp', marker:'ui-proj-1-P', args:{message:'r4-direct-probe'}}`。预期只有 `ws_mcp_*` 四件套且直呼不可达。
- 根因线索（未改代码验证）：`packages/dsh-mcp-manager/src/server/visibility/impl/mask/index.ts:106,114` 用 `face.tools.restrict({deny})` 隐藏；所依赖 DSH 0.3.0-rc.3 的 `@deepseek-ai/dsh-tools` 文档/types 说明 restrict 只隐藏继承工具，自身 scope 注册的工具仍可见。`middleware-register.ts:962` pre-execute 直呼守卫此次未拦住。精确触发与修法待专项单测。
- 影响：若成立，模型可见并可直调全部 MCP 工具，绕过 `ws_mcp_call` 根校验与工具级禁用，README 的模型不可见承诺失效。
- 主控独立复核：`logs/lead-mcp-direct-verify.json`（B 加第二个 project server 后 40 tools、direct=[]，ws_mcp_list 2 servers/4 tools）、`lead-mcp-direct-after-restart.json`、`lead-b-new-session-leak-test.json`、`lead-mcpclone-replay.json`（克隆 mcp 槽 9 servers/45 tools）、`lead-mcpclone-dynamic-leak-test.json`、`lead-mcpclone-new-session-leak-test.json` 均只在 40 项内看到 4 个 ws_mcp_*，直呼无。结论是“子代理一次性状态已确证存在；主控常规路径未复现，不能称全环境必现，也不能按已修关闭”。
- 证据：`logs/subagents/mcp/s10-mock-requests.json`、`s11a-second-turn-requests.json`、`s12-direct-call-requests.json`、`s12-direct-call-snapshot.json`；`screenshots/mcp/12-visibility-second-turn.png`、`13-direct-call-attempt.png`。

### BUG-MCP-02（MEDIUM）默认空白页浮窗被用量胶囊覆盖

- 操作：mcp slot 1440x1000 默认空白新会话；量按钮矩形并真实 CDP 点击中心；1920x1080 复量。
- 实际：MCP 按钮 rect `(1366,80,64x29)`，z-index 10；Usage 胶囊 `(1365,88,73x26)`，z-index 40。`elementFromPoint(1398,94)` 返回 `.dou-float`（aria-label 用量统计）；真实点击打开的是用量面板（截屏 03）。JS `el.click()` 才能开 MCP。1920 同样重叠。
- 根因线索：MCP `float.ts:631-636` 空白会话 `floatTopOffset = cfg.blankY 40` → top ~80；Usage `src/client/index.tsx:212-247` 用 `offsetY 48` → top ~88，同样右对齐且后者 z-index 更高。不是 MCP 单包 CSS 自伤，是两插件默认布局冲突。
- 影响：默认宽度/空白新会话下鼠标几乎无法进入 MCP 管理器。该项使主控跨插件聚合项 #42 为 FAIL。
- 证据：`logs/subagents/mcp/geo-container-probe.json`、`screenshots/mcp/03-mcp-manager-open.png`、`04-ui-at-1920x1080.png`、`04-mcp-panel-via-jsclick.png`。

### BUG-MCP-03（MEDIUM）标准 mcpServers 包裹格式导入 400

- 操作：`POST /api/dsh-mcp/import/json`，json 为 `{"mcpServers":{"import-wrap-1":{"command":"node","args":["x.js"]}}}`，scope project。
- 实际：400 `server "mcpServers": unsupported entry (need command or url)`；同 server 去壳后的顶层 plain map 对照 200 imported，并已 DELETE 清理。README 与 UI 文案提示粘贴 mcpServers JSON。
- 根因线索：`src/server/config/import.ts:65-66 parseClaudeJson` 把顶层 key 当 server 条目，不认识包裹对象。影响为常见格式导入不可用，数据未损坏。
- 证据：`logs/subagents/mcp/s30-import-wrapper-response.json`、`s30-import-plain-control.json`、`s30-import-plain-control-cleanup.json`；`screenshots/mcp/30-import-wrapper-probe.png`。

### USG-BUG-01（HIGH）provider 保留键破坏 registry/enabled 状态

- 操作：usage slot 通过真实设置 UI 检查并添加 `u4mock-reserved-provider.mjs`（name u4mock-c，providers `['__proto__']`），随后看 adapters/stats/history、硬刷新；主控在 disposable mclone 用真实 host API 复验。
- 实际（子代理）：inspect/add 200，adapters.json host 有 c enabled；enabled 缺 `__proto__` 键；`stats?provider=__proto__` 504 `{error:'stats timeout'}`；设置页“暂无启用的 provider / 共0个”，硬刷新仍空。之后 select r4mock/u4mock-a 200 且 A 有数，但 UI 仍 0；重启后原始 API 映射读数与报告叙述有出入，卸载 c 并重启后恢复。**结论以原始日志为准：UI 状态损坏确证，最初选中的 r4mock 被破坏有日志，重启后的每一步不写成统一结论。**
- 主控复核（mclone，无原 r4mock 选中项）：inspect/add 200、enabled 仍仅三个 builtin 且无新 c 的键、`stats?provider=__proto__` 504（4ms）、`stats?provider=r4mock` 200 stale `no-adapter`、硬刷新后 enabled 仍 3 builtin、host 列表含 c enabled true。即复现“收下保留键、enabled 丢键、超时、刷新后坏状态”，未在 mclone 重演“原选中映射消失”的特定前提。
- 根因：`src/server/registry/registry.ts:294-295` 普通对象 `const enabled: Record<string,string> = {}; enabled[provider]=name;` 遇到 `__proto__` 赋值为原型操作，不成为自有键；之前 candidatesByProvider 是 Map。校验只查 version/name/providers 形状，未拒保留键。
- 影响：用户可经正常 UI 把适配器状态弄坏，刷新不能恢复，需要手改文件/重启；响应超时造成 UI 空白状态。建议拒保留键 + Map/Object.create(null) + 契约测试。
- 证据：`logs/subagents/usage/ui-inspect-reserved.json`、`ui-add-c-adapters.json`、`ui-add-c-stats.json`、`ui-proto-probe.json`、`ui-proto-fresh-reload.json`、`after-host-restart-probe.json`、`after-remove-proto-probe.json`、`user-adapters-after-remove-c.json`；`screenshots/usage/u-20..u-24`；`logs/lead-usage-proto-recheck.json`。

### USG-BUG-02（HIGH）#13 Windows ACL 只覆盖 atomicWrite，真实产物大面积仍继承宽权限

- 现状：候选在 win32 atomicWrite 内用 whoami SID + `icacls /inheritance:r /grant:r *SID:F` 收紧。直接单测式调用通过：private/loose parent 首次/覆盖后 DACL 仅当前用户且 protected；失败时不残留临时文件；whoami/icacls 缺失或非零时 fail-closed。
- 实际：真实 usage host 的 11 个产物只有 4 个 protected（`dsh-provider-usage/reports/daily-2026-12-16.html`、它的 `.meta.json`、`reports/config.json`、`user-adapters.json`）。其余 7 个 inherited=4：Provider 的 `trend/details/2026-12-17.jsonl`、`adapter-state.json`；Notifier 的 `config.json`、`status.json`、`history.jsonl`；MCP 的 `mcp.json`、`user-state.json`。主控 Get-Acl 直接复核这 7 个文件，均带继承的 Administrators Full、SYSTEM Full、Authenticated Users Modify、Users ReadAndExecute。
- 根因：Provider aggregate `store.ts:80` / `history.ts:59` 用 appendFile，`user-adapters.ts:418-438` open/rename；Notifier、MCP 的 `server/shared/file-io.ts` 的 writeOnce 只 writeFile(mode)+rename，未用受限写入。README 已限定 #13 仅 atomicWrite，所以也可视为范围缺口；但真实文件含 MCP env 透传、通知 webhook、用量历史等，安全影响不因范围措辞消失。
- 影响：同机其他 Users 成员可读/改这些文件；Windows 下 0600 语义没有覆盖主要写入面。需维护者裁决 #13 范围；若全写面安全，应统一收紧并回归。
- 性能观察（WARN U-S18）：12 次 atomicWrite 均值 37.8ms（中位 37.6，30.2–47.9）对 baseline 1.5ms（1.1–2.4），约 +36ms/写，主要 whoami/icacls 外部进程；未测高并发，不是单独缺陷。
- 证据：`logs/subagents/usage/acl13-windows.json`；源码路径见上。

### USG-BUG-03（MEDIUM）零 import 文档契约未被检查/添加执行

- 操作：用含 `import fs from 'node:fs'` 的 u4mock-no-import.mjs 经真实 UI 检查/添加。实际 inspect 200、添加 u4mock-d 成功、stats 正常 cached（U-ADAPTER-D 4334 tok）。
- 根因：`packages/dsh-provider-usage/docs/adapter-guide.md:7,75,150` 明确“零 import、自包含”；校验只查 version/name/providers，不检查 import。适配器原本有 Node 权限，所以不是越权，而是契约/可移植性与文档不一致。
- 证据：`logs/subagents/usage/ui-inspect-import.json`、`ui-add-d-adapters.json`、`ui-add-d-stats.json`；`screenshots/usage/u-07-inspect-import.png`、`u-11-inspect-d.png`、`u-12-after-add-d.png`。

### V4-BUG-01（P2）Preview Notice 自动关闭后误报 blocked

- 子代理 verify slot 真实隔离 Edge/RC3 3/3 个 browser run（b2 tgz、b3 dir、b4 tgz）复现：默认 `--overlay-wait 1500` 自动点 Preview Notice“继续”已生效，但约 250ms 后再探，弹窗仍挂载/按钮暂时 disabled，`settleOverlays` 判无合法 skip → `onboardingBlocked.reason=no-skip-button`, buttons=[]，并出 warning。约 5s 后无需额外输入弹窗消失、rootInert=false。
- 根因：`scripts/browser-driver.mjs:573-607` round>0 只等 250ms；`scripts/lib/onboarding.mjs:152-168` enabled 按钮里找不到 skip 文案即返回 no-skip-button。
- 影响：调用者可能误以为 onboarding 阻塞，stderr 与 5s 后真实状态矛盾。非数据丢失。
- 证据：`logs/subagents/verify/b2-tgz-auto-checkpoint-1000.json`、`b3-dir-auto-checkpoint-1000.json`、`b4-tgz-auto-checkpoint-1000.json`、`b2-tgz-auto-checkpoint-5000.json`。

### V4-BUG-02（P2）rc.3 Get started 弹窗漏检（#19 已知未恢复）

- 实际：Preview Notice 后 rc.3 显示“开始使用”（只有 X aria-label=关闭、添加 API Key、登录，无 skip 文案；root.inert=false）。probe 首行要求 root.inert===true 才识别，于是早退 `{blocked:false}`，snapshot `ok:true` 且无 onboardingBlocked/dismissed 警告。suite 2/3、含 B1 共 3/4 browser run 复现；真实鼠标点关闭后插件页可达。
- 根因：`scripts/lib/onboarding.mjs:152-168` 的 `if (!root || root.inert !== true || !dialog) return { authRequired, blocked:false };`，SKIP_BUTTON_TEXTS 也未命中仅有 aria-label 的关闭按钮。
- 影响：新隔离 profile 被“开始使用”挡住时 snapshot 仍报成功且不警告，可能阻断全自动流程。候选改进了“提取失败→人工看弹窗”的 stderr 提示（#19 意图），但未恢复自动探测，所以 R3-05 仍未关闭。
- 证据：`logs/subagents/verify/b2-tgz-auto.json`、`b3-dir-auto.json`、`b1-driver-auto-after-continue.json`；`screenshots/verify/b2-tgz-auto-01-after-30s.png`。

### F-R4-NOTIFIER-01（P3，R3-03 未修复）发送测试后 history 不自动刷新

- 实际：真实 UI 点「发送测试通知」，POST 同时客户端 GET history 117–144ms 返回 0；记录到投递完成后（约 779–825ms，慢 webhook 3157ms、超时 10203ms 更晚）才归档；页面 9–12s 轮询仍“暂无通知记录”，手动刷新出现 1 条且不重复。6/6 专用失败（4 开 webhook + 2 关），支持性运行自动显示 0/9。
- 根因：`src/client/index.tsx:1293` sendTest 成功后新加的一次 `loadHistory({value:true})` 仍早于异步 dispatch/archive；server `/test` 立即 200，pipeline await dispatch 后才 archive（`src/server/api/impl/probe/index.ts:135-139`、`src/server/pipeline/impl/service/index.ts:102-119`）。
- 影响：第三轮就报的 UX 缺陷还在；候选修补无效，不造成数据丢失。建议 POST 返回可跟踪完成/订阅 SSE/归档后刷新，或延迟重拉直到新 record。
- 证据：`logs/subagents/notifier/notifier-08..13-*.json`；`candidate-notifier-client.diff.txt`。

## 二、R3-01 至 R3-11 去向

| 第三轮编号 | 第三轮要点 | 第四轮结果与证据 | 建议 |
|---|---|---|---|
| R3-01 P1 | Verify --browser 的 Edge 1s 内死 | **通过（候选修复）**：#16 连续 b2 tgz/b3 dir/b4 tgz --browser 三次，1s/5s/30s 共 9/9 点 dsh/Edge/CDP 存活，snapshot 可达；kill dsh clean-up 正常 | 可关，附受控环境 |
| R3-02 P2 | MCP 快速接入 cwd 被当前会话静默覆盖 | **通过（候选修复）**：UI 新建 POST 同带 cwd=project serverCwd=显式值，服务端按 serverCwd 写 store 与 child cwd。主控 A/B 加 r4-a/b-echo 后 cwd 保持 cwd-a/cwd-b | 可关 |
| R3-03 P3 | Notifier 发送测试后列表不自动刷新 | **未修复**：本轮 F-R4-NOTIFIER-01，专用 6/6 FAIL | 不关，修后复测 |
| R3-04 P3 | Verify --audit 把正常 sessions 判可疑 | **通过（候选修复）**：S18 b2–b4 合法 session.v4 0 误报；合成未知顶层/额外文件/越界 junction 3/3 告警；runtime-tmp 在隔离 home | 可关 |
| R3-05 P2/P3 | Verify 在 rc.3 无法预置跳过首启弹窗 | **部分/未关闭**：V4-BUG-02；提取失败提示更清楚，但 Preview Notice 后“开始使用”仍漏检，2/3 suite（含 B1 3/4） | #19 保持未恢复标注；关联 V4-BUG-02 |
| R3-06 P3 | Usage 添加适配器后胶囊要 reload | **通过（候选修复）**：U-S03/04 添加后立即悬浮胶囊显示 U-ADAPTER-A 4323 tok、title u4mock-a·缓存；无 reload，1 次 POST /select 后 enabled 映射正确 | 可关 |
| R3-07 P3 | Usage lastSuccessAt 一直 null | **未完全关闭/需语义澄清**：加 u4mock-a 后首次 stats cached、fetchedAt 有值、lastSuccessAt 仍 null；随后失败样本 lastSuccessAt 为上一成功 fetchedAt 1797518668597。是否契约预期未定 | 维持观察，README/类型说明字段语义 |
| R3-08 P3 | MCP 控制台 mainView 未知 warning 噪声 | **按 #22 去重目标通过**：3 次 reload 各 1 条，P/W 切换 0，另一未知 workspace 不被抑制；告警未消失而是每 episode 1 条 | 可按去重口径关闭（仍非静默） |
| R3-09 设计 | Notifier 草稿 dry-run 拒回环，真实测试可以收 | **仍属设计，不计缺陷**：N-10..12 用真实 127.0.0.1 receiver 走“发送测试通知”成功；草稿 dry-run 安全拒绝 loopback 保留 | 建议 UI 文案更清晰 |
| R3-10 环境 | 官方 dsh plugin add 要 PATH 的 pnpm + web 模板 | **仍是环境前提**：verify S05 无 pnpm add exit1 fail-closed；有 shim+web 的 S01–04 add exit0；主控 B 用官方 add + 本地 registry 成功 | 文档写清；非产品缺陷 |
| R3-11 P3 | Windows 0600 未转 ACL | **部分修复**：atomicWrite 的 12 次直接测试现为 protected 仅 SID；但全写面仍 7/11 继承宽 ACE（USG-BUG-02） | 不关；#13 范围裁决后统一收紧 |

## 三、补充观察（未计入 9 个缺陷）

- **OBS-REG-01（重复注册/混装，待确认）**：在 disposable home-dup 复制 B profile，只在 bundles 末尾加 `@wingsky-1/dsh-notifier`（依赖仍只 aggregate）；`--dump-config` 确实出现两次 dsh-notifier，但 host 运行 6s 仍活、三个 Hub API 200、UI 可载，不符发布说明“聚合+独立混装报 duplicate entry”。仅测 bundles 追加、未设 direct dependency/未测双实例副作用，需维护者确认是 fail-loud 文档/实现不一致；本轮 #26 因此为 FAIL（部分）。证据 `logs/lead-duplicate-check.json`、`lead-duplicate-dump-config.txt`、`lead-duplicate-observe.json`。
- **OBS-MCP-1** 相对 `serverCwd='svc-relative'` 原样存储，子进程以宿主 cwd 解析到 `cwd-mcp/svc-relative` 且 connected；换宿主 cwd 语义会变。建议文档澄清或规范化绝对路径。
- **OBS-MCP-2** 子代理一次改 scope 操作后表单空白、page.evaluate >60s 不响应，该次未写 store；stopBrowser+reload 后整个流程成功。仅 1 次未复现，原因未定。
- **OBS-MCP-3** PATCH timeout/enabled 后短暂 connected 8/9，约 1.5s 回 9；异步接受的过渡，非失败。
- **U-S23 功能缺口**：适配器列表无删除 UI/按钮/API，只能手改 user-adapters.json + 重启（记为 NOT TESTED，不是缺陷编号）。
- **U-S22** 报告生成失败重试链 BLOCKED：mock HTTP500 与空 assistant SSE(144) 都被 DSH 映射 terminal `provider-finish-failed` kind permanent，retry.attempts0 maxAttempts5，ledger 短时后清空、旧 daily 保留、receiver 未新增；两种失败都未进入 retry，不能断言无重试。
- 子代理 U-S18 还观察到非法 adapter errors 在热恢复后仍保留、会话标题生成请求 144 tok 不入账（不计缺陷，报告有记录）。
- **验收操作事故（不是候选缺陷）**：usage 子代理早先脚本误连 lead host-a，改了 Notifier 报告配置；立即回滚，`logs/incident-lead-home-a-rollback.json` 记 notifierMatchesBefore=true、reportConfigMatchesBefore=true，无投递/无历史；`lead-incident-independent-verify.json` 复核 histCount8、usage 1008/7 calls/3 turns仍一致。残留：notifier/webhook/config 文件被新建/写过（revision 变化），值已回滚；不计产品证据。
- **主控夹具/脚本错误（不作为产品缺陷）**：手工 workspace.json 用正斜杠导致 attach 失败（改回反斜杠即成功）；后台 tab 的 requestAnimationFrame 停使 MCP 面板首次看似打不开（Page.bringToFront 后正常）；外部 PTC 120s 超时截断脚本后已补采证据；A 重启断言把 [a] 写成 [b] 已由 recheck 日志更正；迁移第一次失败是脚本忘删 version 文件，重试删掉即 PASS；`lead-b-after-reinstall-check` 前两次是脚本变量手误，第三次 exit0。这些不是候选缺陷，原始失败日志保留。

## 四、未测/边界

- 真实 DeepSeek 账号、付费/公网模型、公网 Bark/webhook 未请求；只做本地回环模拟。
- 真实浏览器 Notification 弹窗、Windows toast 实际显隐、声音未观察；Notifier history/browser/system 的 `ok` 只是管线裁决，不能当用户已看到/听到。
- 真实审批/提问/失败/子代理/多会话事件归属未测（Notifier N-18）；本轮真会话只覆盖 done/turn-end 抑制和测试通知。
- Verify S06 官方安装后真实 web+Edge、S19 正常 Ctrl+C、S20 端口冲突、S21 启动阶段失败清理未测；S05 无 pnpm 受阻；B1 初跑浏览器夹具失败不算正式 PASS。
- MCP 的 UI-05 hasSecrets 改名/改归属拦截未测；`mcpServers` 导入缺陷已列。
- Node 24 对照、离线安装复跑、pnpm pack 兼容预加载调用器本轮未重跑。
- 全量单测 35 fail 已给包级计数与主要归因，尚未逐条全部根因归类。
