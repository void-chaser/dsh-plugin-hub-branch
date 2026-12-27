# DSH Plugin Hub 第十一轮：Windows Notifier 业务专项验收报告

> **批次**: `r11n-20261221-1556` · **执行日期**: 2026-12-21 · **角色**: 独立 Windows 插件业务验收与缺陷分析执行者
> **范围**: 仅 `@wingsky-1/dsh-notifier@0.2.13`（冻结原包）· **宿主**: DSH `0.3.0-rc.4`（Windows 原生隔离环境）
> **状态**: 验收完成，停止并交回主控裁决。未修改产品源码、正式测试源码、构建链、基线或真实用户 profile，未写 HKCU 注册表。

---

## 1. 候选身份、制品来源与隔离核验

| 检查项 | 预期 | 现场实测 | 结论 |
| --- | --- | --- | --- |
| `main` 检出 | `952447f9eda5ad6f388d12484fc1238dfe413d06`，干净 | `## main...origin/main`，无改动 | PASS |
| `r9-min` 工作树 | detached HEAD `952447f9…`，75 M + 12 未跟踪 | `modified=75 untracked=12 total=87`（验收前后不变） | PASS |
| 候选完整 Git tree | `058cb058f0258bce7c1da715727a9d668501283b` | 临时索引 `write-tree` = `058cb058f0258bce7c1da715727a9d668501283b` | PASS |
| Notifier 原包 SHA-256 | `a6cffc973eb96fcfff686737d97dfaf544a64041f23c7492facde696cbd25f55` | `411607 B`，SHA-256 完全一致 | PASS |
| 包版本与 `engines` | `0.2.13`, `dsh: >=0.3.0-rc.3` | `0.2.13`, `{ node: ">=20.0.0", dsh: ">=0.3.0-rc.3" }` | PASS |
| 离线单包安装与成员审计 | `file:` 来源、SHA-512 SRI、172/172 成员 | 172/172 逐文件 SHA-256 一致；`node_modules/@wingsky-1` 仅含 `dsh-notifier` | PASS |
| `toast.ps1` 编码 | UTF-8 with BOM（PS 5.1 要求） | `3533 B`，首 3 字节 `EF BB BF` | PASS |
| 隔离 Web 支持差异 | 仅隔离 profile 副本插入同版 `dsh-web-app` | `bundles`: `["@deepseek-ai/dsh-base", "@wingsky-1/dsh-notifier"]` -> `["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@wingsky-1/dsh-notifier"]` | PASS |

证据文件：[tgz-inspect.json](evidence/tgz-inspect.json) · [install-audit.json](evidence/rc4-notifier/install-audit.json) · [pnpm-lock.yaml](evidence/rc4-notifier/pnpm-lock.yaml)

---

## 2. Notifier 实际功能地图与职责边界

链路：`宿主事件 (DSH)` -> `事件订阅与翻译 (Notifier Server)` -> `裁决与路由 (Notifier Pipeline)` -> `渠道投递 (Channels / FrameBus / SSE)` -> `浏览器或 OS 呈现 (Client / Browser / Windows WinRT)` -> `用户操作` -> `宿主后续行为` -> `历史与状态落盘 (Stores)`。

| 环节 | 负责方 | 关键实现位置 |
| --- | --- | --- |
| 产生 `approval/request`、`user-questions/request`、`session/event`、`agent/status`、`agent/disposed`、`agent/turn-stopping`、`agent/error` | **DSH 宿主** | 官方 `@deepseek-ai/*` |
| 旁观订阅（`{ global: true, prepend: true }` 不接管决策）、翻译双语文案 | **Notifier 服务端** | `src/index.ts`, `src/server/events/impl/{listen,translate,state,session}/` |
| 裁决（总开关 -> `test` 短路 -> 事件开关 -> 动态 kind 确认 -> 多窗免打扰/豁免）、按 `enabled` 路由 | **Notifier 服务端** | `src/server/pipeline/impl/{service,judge,route,dispatch}/` |
| 投递（`browser` 帧总线 / SSE，`system` WinRT toast 或 `SoundPlayer`，`bark`，`webhook`） | **Notifier 服务端** | `src/server/channels/impl/{system,bark,webhook,dry-run}/`, `src/server/api/impl/stream/` |
| SSE 订阅、`hello` 三态、断线 `?since=` 补拉、可见性策略、多标签租约、Web Audio 解锁与 1500ms 节流 | **Notifier 客户端** | `src/client/notify/{session,policy,lease,audio,display,title}.ts`, `src/client/index.tsx` |
| 原生通知弹出、权限授权、后台挂起/自动播放策略 | **浏览器** | Web `Notification` API / `AudioContext` |
| WinRT toast 呈现、AUMID 注册表项、系统 Wav 播放 | **Windows OS** | `toast.ps1`, `C:\Windows\Media\*.wav` |
| 点击通知行为 | **Notifier 客户端 + 浏览器** | `src/client/index.tsx:275-282`（仅 `window.focus()` + `notification.close()`） |
| 审批允许/拒绝、回答提交后是否继续/中止执行 | **DSH 宿主** | 官方 UI 与 `dsh-tools` / `dsh-user-questions` |
| 持久化 (`config.json` / `history.jsonl` / `status.json` / `seq.json` / `version`) | **Notifier 服务端** | `src/server/{config,stores,api/impl/stream}/` |

### 承诺与边界分类

1. **已正式承诺**：6 类内置事件（`ask`/`question`/`done`/`subagent-done`/`error`/`turn-end`）通知、多渠道（`browser`/`system`/`bark`/`webhook`）、每通道独立 `enabled`/`popup`/`sound`、免打扰多时段及紧急豁免、SSE `?since=` 补拉、草稿 dry-run SSRF 保护、官方 LAN 认证围栏与 405/403、通知不含工具参数、配置掩码与乐观并发、状态诚实（`ok`/`failed`/`skipped` + `soundWarning`）。
2. **实现具备但文档未明确**：
   - 全局「发送测试通知」在 `src/client/index.tsx:1296-1304` 仍留有 `pollChannelStatus` 分支，但当前 UI 频道卡测试均传 `channelId` 走 `dryRun`，该分支实际不可达。
   - `/diagnostics`（`src/server/channels/impl/capabilities/index.ts:66`）仅探测 `FOLLOW_SYSTEM_TONE` (`default`) 对应的音色文件，未检查 `ding`/`bell`/`chime`/`pop` 四种音色文件的存在性。
   - `docs/architecture/dsh-notifier.md:147` 将 `revision` 描述为「SHA-256 摘要前 32 位」，实际 `ConfigStore`（`src/server/config/impl/service/index.ts:70,256`）及 `PUT /config`（`src/server/api/impl/settings/index.ts:60`）要求非负整数 `number`。
3. **宿主负责**：审批/提问弹窗 UI、允许/拒绝/回答后的工具执行与会话续跑、Windows `pwsh` 沙箱 ACL、会话标题生成（`session/title` 异步追加）。
4. **尚不存在（仅体验建议，不报缺陷）**：点击浏览器/系统通知后**精准跳转到对应会话**、在系统通知上**直接点击允许/拒绝审批**。README 仅承诺提示「请到 DSH 界面确认或拒绝」，实现为 `window.focus()` + `notification.close()`。
5. **测试覆盖与真实体验缺口**：Windows 真机 `toast.ps1` 弹窗、真机 `SoundPlayer` 音频、多窗口/多标签真实桌面交互、公网 Bark/Webhook 与真实凭据。

---

## 3. 验收矩阵与分层证据

> 说明：严格区分 **A**（服务端决定投递）、**B**（渠道调用实际发生）、**C**（浏览器/OS API 接受）、**D**（桌面实际出现通知）、**E**（用户实际听到声音）。本轮无头 Edge 拦截验证覆盖 **A–C**；因未获 HKCU 注册表变更授权及无人耳监听，**D–E 均单列未验证**。

### 第一优先级：审批、提问与会话归属（DSH `0.3.0-rc.4`）

| 编号 | 场景 | 证据层 | 状态 | 实测摘要与关键数据 |
| --- | --- | --- | --- | --- |
| `INST-01` | 冻结原包离线单包安装与审计 | 制品/锁 | PASS | `exit 0`，172/172 成员 SHA-256 一致，无兄弟包泄漏 |
| `BASE-01` | `/health` 与 `/diagnostics` 基线 | A | PASS | `platform=win32`, `popup=ok`, `sound=ok`, `verdict=ok` |
| `BASE-02` | 未开设置页即建 SSE 并收 `hello` | B/C | PASS | 页面加载即连 `/api/dsh-notifier/events`，收 `{type:"hello",seq:0,covered:true}` |
| `P1-01a` | `ask_user_question` 产生通知 | A/B/C | PASS | 历史记录与拦截 `Notification` 均含任务名 `TaskAlpha` 与问题 `R11N-Q-ALPHA`（D/E 未验） |
| `P1-01b` | UI 选择回答后原会话接收并继续 | 端到端 | PASS | 点击 `OptionA_Continue` + `提交`，mock LLM 工具结果收到 `{"answers":[{"id":"q1","selected":["OptionA_Continue"]}]}` 并完成轮次 |
| `P1-02` | 内置 `pwsh` 工作区内执行探测 | 宿主 | UNVERIFIABLE | 返回 `r11n-pwsh-ok`，未触发审批亦未出现第八轮的 Windows 沙箱 ACL 报错；故无法用默认工作区命令触发 `pwsh` 在线审批 |
| `P1-03` | 隔离无副作用夹具审批「允许一次」 | A/B/C+执行计数 | PASS | 待审批期间工具执行数 **`0`**；通知含 `TaskAlpha` / `r11n_noop_guarded` / `R11N-ALLOW-REASON`；点击「允许一次」后 `outcome=allowed-once`，执行数 **`0 -> 1`**，返回成功 JSON |
| `P1-04` | 隔离无副作用夹具审批「拒绝」 | A/B/C+执行计数 | PASS | 点击「拒绝」后 `outcome=rejected`，工具执行数保持 **`0`**，返回 `Error: the user rejected tool "r11n_noop_guarded"` |
| `P1-05` | 会话 A（后台审批）与会话 B（前台提问）并发归属 | A/B/C+执行计数 | PASS | 两个独立 `sessionId`（`ce8de220…` vs `54ce5e70…`），通知分别准确标注 `MultiSessA`/`R11N-MULTI-A-REASON` 与 `MultiSessB`/`R11N-MULTI-B-QUESTION`；回答 B 后 A 执行数仍为 `0`，无串会话 |
| `P1-07` | 中止进行中的审批请求 | A/B/C+执行计数 | PASS | 点击停止生成后，执行数为 `0`，历史仅含 `ask`，无虚假 `done` 通知 |
| `P1-08` | 浏览器通知点击行为 | C | PASS | `onclick` 调用 `window.focus()` 与 `notification.close()`，符合当前产品承诺 |

### 第二优先级：通知体验、渠道矩阵与 Windows 音色

| 编号 | 场景 | 证据层 | 状态 | 实测摘要与关键数据 |
| --- | --- | --- | --- | --- |
| `P2-01a` | 正常完成（`turn-end` + `done`） | A | PASS | 顺序产出 `turn-end` 与 `done`（含任务标题与耗时） |
| `P2-01b` | 模型 HTTP 500 错误（`error`） | A | PASS | 重试耗尽后产出 `error` 通知，未误报 `done` |
| `P2-02` | 免打扰时段与 `allowKinds` 豁免 | A | PASS | 当前分钟窗命中：`done` 记 `suppressed: "quiet"`；豁免的 `error` 正常投递 `browser: ok` |
| `P2-03a` | `whenVisible: false` 可见 vs 隐藏 + 静音 | A/B/C | PASS | `visible` 时 0 次 `Notification`；`hidden` 时弹出 `turn-end` 与 `done` 且 `silent: true` |
| `P2-03b` | `playOnly`（只响不弹）+ `system` 双关 | A/B/C | PASS | `browser` 帧 `playOnly: true`、0 弹窗、Web Audio 播放 1 组（2 个振荡器 `880/660Hz`）；`system`（`popup:false, sound:false`）记 `skipped (reasonSkipConfig)` |
| `P2-04` | Windows `sound: "bell"`（`popup: false`）与浏览器 `ding` | A/B/C | **FAIL** | **`NTF-BUG-02` 现场复现**：`system` 返回 `skipped (reasonSkipEnvironment)`（`Windows Chimes.wav` 不存在）；同批 `browser sound: "ding"` 正常 `silent: true` + Web Audio 自播 `1318/1760Hz` |
| `P2-05` | Windows `sound: "chime"` 文件映射核查 | 静态+文件系统 | **FAIL** | **`NTF-BUG-03` 确认**：主候选 `C:\Windows\Media\Windows Chord.wav` 不存在（实际为 `chord.wav`），静默回退至 `Windows Notify System Generic.wav` |
| `P2-06` | 连续 200ms 两次测试（防误去重与节流） | A/B/C | PASS | SSE 收到 **2 帧**（未误去重）；Web Audio 仅播 **1 组**（`PLAY_THROTTLE_MS = 1500` 生效）；`system` 第 2 次记 `skipped (reasonThrottled)`（1000ms 节流生效） |
| `P2-D` | Windows 真实桌面 toast 弹窗呈现 | D | NOT RUN | 会执行 `toast.ps1` 写入/覆写 `HKCU\SOFTWARE\Classes\AppUserModelId\DSH.dsh-notifier`，未经用户独立授权不执行 |
| `P2-E` | 扬声器实际可听声音（浏览器/系统） | E | NOT RUN | 无人工听觉观察，需用户按第 7 节步骤复核 |

### 第三优先级：可靠性、状态一致性与历史复核

| 编号 | 场景 | 证据层 | 状态 | 实测摘要与关键数据 |
| --- | --- | --- | --- | --- |
| `P3-01` | **`F-R4-NOTIFIER-01` / #20** 历史自动刷新 | A/B/C+DOM | **FAIL** | **`NTF-BUG-01` 4/4 场景复现**（快/慢 2s/500 失败/1s 超时），详见第 4 节毫秒时间线与截图 |
| `P3-02` | SSE 握手、`?since=` 补拉与 gap 提示 | B/C | PASS | 无水位首连 0 回放；`?since=4` 回 `covered:true` 并补拉 `seq:5`；`?since=100003` 回 `covered:false` |
| `P3-03` | 重启持久化（`h1` -> `h2`） | 持久性 | PASS（局部）/ 409 未重测 | `config.json`（`notifyTurnEnd:false`）、`history.jsonl`（2->2）、`status.json`（4->4 键）、`seq.json`（5->6）全部跨重启保持；脚本传入字符串 `expectedRevision:"stale-rev-0000"` 正确返回 `400`（整数冲突 `409` 本轮未重测） |
| `P3-04` | 慢/超时 webhook 不阻塞浏览器渠道 | A | PASS | 同条通知 `webhook:wh-to` 报 `failed (timeout)`，而 `browser` 仍 `ok` |
| `P3-06` | 草稿 dry-run 拒回环 vs 保存投递放行 | A | PASS | 按设计：`dry-run` 返回 `status:"failed"`（`回环地址（127.0.0.0/8）`），已保存 webhook 正常投递本机接收器 |
| `P3-07` | 方法 405 与跨站 Origin 403 围栏 | 协议 | PASS | `DELETE /api/dsh-notifier/health` -> `405`；`Origin: https://evil.example` -> `403` |

UI 截图证据：[ui-01-events-tab.png](screenshots/ui-01-events-tab.png) · [ui-02-channels-tab.png](screenshots/ui-02-channels-tab.png) · [f01-slow-no-refresh.png](screenshots/f01-slow-no-refresh.png) · [f01-slow-after-refresh.png](screenshots/f01-slow-after-refresh.png)

---

## 4. 已确认产品缺陷清单与最小修复方案

### `NTF-BUG-01`（P2/P3，历史遗留未修：`F-R4-NOTIFIER-01` / #20）— 发送测试通知后历史记录界面不自动刷新

1. **用户影响与严重程度**：中等（P2/P3 UX 缺陷）。用户点击「通知记录」tab 下的「发送测试通知」后，明明服务端投递并归档成功，页面仍持续显示「暂无通知记录」或旧列表，误导用户以为测试失败或丢失。不导致数据丢失。
2. **触发条件**：在「设置 -> 通知中心 -> 通知记录」点击全局「发送测试通知」（`channelId === undefined`）。
3. **最小复现步骤**：清空历史 -> 点「发送测试通知」-> 等待 2–3.5s 不手动刷新 -> 观察 DOM 为空 -> 点「刷新」-> 记录出现。
4. **预期行为与依据**：测试投递完成后，历史记录列表应自动展示新生成的测试通知及其逐出口状态（含成功/失败/超时/跳过）。
5. **实际行为及证据（4/4 复现）**：见 [f-r4-notifier-01.json](evidence/rc4-phase3/f-r4-notifier-01.json)：
   - `fast-browser-only`：`POST /test` `1->26ms (200)`；客户端 `GET /history` `26->30ms`（`recordCount: 0`）；服务端记录 `ts=22ms`；`+2500ms` 不刷新 DOM=`0`；手动刷新 DOM=`1`。
   - `slow-webhook-2000ms`：`POST /test` `1->41ms (200)`；客户端 `GET /history` `45->49ms`（`recordCount: 0`）；webhook `44ms` 收到、`2053ms` 返回 200；`+3500ms` 不刷新 DOM=`0`（见 [f01-slow-no-refresh.png](screenshots/f01-slow-no-refresh.png)）；手动刷新 DOM=`1`（见 [f01-slow-after-refresh.png](screenshots/f01-slow-after-refresh.png)）。
   - `fail-webhook-500`：`POST /test` `1->34ms`；`GET /history` `34->40ms`（`0`）；webhook `34ms` 返回 500；`+2000ms` 不刷新 DOM=`0`；手动刷新 DOM=`1`（`failed reasonWebhookHttp 500`）。
   - `timeout-webhook-1s`：`POST /test` `1->42ms`；`GET /history` `42->46ms`（`0`）；webhook `41ms` 收到后 1s 超时；`+2500ms` 不刷新 DOM=`0`；手动刷新 DOM=`1`（`failed reasonWebhookRequestFailed`）。
6. **涉及位置**：
   - `packages/dsh-notifier/src/client/index.tsx:1283-1305`（`r9-min` 新增的 `loadHistory({ value: true })` 紧跟 `POST /test` 200 返回立即触发，抢在异步 `dispatch`/`archive` 完成前；且下方 `pollChannelStatus` 在 `channelId === undefined` 分支提前 return，而在 `channelId !== undefined` 时已被 `dryRun` 提前拦截）。
   - `packages/dsh-notifier/src/server/api/impl/probe/index.ts:135-139`（`/test` fire-and-forget 立即回 200）。
   - `packages/dsh-notifier/src/server/pipeline/impl/service/index.ts:102-120`（`await dispatch` 后才 `archive`）。
7. **根因与可信度**：**高（已 100% 证实）**。纯异步竞态——数据已写入，是客户端拉取过早且无后续刷新/重试。
8. **最小修复建议**：
   - 最小方案 A（仅改客户端，不改 HTTP 契约）：在 `sendTest()` 全局分支记录 `prevTopTs`，对 `/history` 执行有界只读轮询（如 10 次、退避 300ms -> 1500ms，总预算覆盖慢 webhook 常用窗口），出现比 `prevTopTs` 更新的 `kind === "test"` 记录即停并刷新 `statusMap` + `history`；组件卸载时经 `alive` 取消。
   - 可选方案 B（后续如需覆盖 60s 长超时 webhook）：`/test` 或 SSE 通知归档完成事件。首轮建议优先最小方案 A。
9. **可能影响**：仅 `SettingsCard` 历史 tab 的「发送测试通知」交互；不改其他插件与服务端接口。
10. **必要回归测试**：client-dom 单测覆盖快/慢/失败/卸载取消；真实隔离 rc.4 UI 复跑 `fast`/`slow-2s`/`fail-500`/`timeout-1s` 四例。
11. **回退方式**：还原 `src/client/index.tsx` 单处 `sendTest` 分支即可。

---

### `NTF-BUG-02`（P2，Windows 新增确认缺陷）— `bell` 音色在 Windows 上指向不存在的 `Windows Chimes.wav` 且无回退

1. **用户影响与严重程度**：较高（P2）。Windows 用户在系统频道选择内置 `bell` 音色时，**完全无声**：
   - 若「只响不弹」（`popup: false, sound: "bell"`）：每次投递返回 `skipped (reasonSkipEnvironment)`，不播放任何声音。
   - 若「弹 + 响」（`popup: true, sound: "bell"`）：`buildSystemCommand` 将 toast 设为 `silent: true`，同时 `prepareSound` 返回 `NO_SOUND`，导致 **toast 静音且无自播**，仅附 `soundWarning: reasonSkipEnvironment`。
2. **触发条件**：Windows 主机 + 系统频道 `sound: "bell"`。
3. **最小复现步骤**：配置 `system: { enabled: true, popup: false, sound: "bell" }` -> `POST /api/dsh-notifier/test` -> 查看 `GET /api/dsh-notifier/history`。
4. **预期行为与依据**：README「音色 × 平台映射」承诺 `bell` 为有效内置音色，应播放系统存在的对应 wav 文件（`C:\Windows\Media\chimes.wav`），并建议带通用回退候选。
5. **实际行为及证据**：
   - `C:\Windows\Media\Windows Chimes.wav` 实测 `exists: false`，而 `chimes.wav` 为 `exists: true`（[win32-media-check.json](evidence/win32-media-check.json)）。
   - `P2-04` 实测（[timeline-p1p2-clean.jsonl](evidence/timeline-p1p2-clean.jsonl) 第 23 行）：`system` 投递结果 `{"channelId":"system","status":"skipped","reason":{"code":"reasonSkipEnvironment"}}`。
6. **涉及位置**：`packages/dsh-notifier/src/shared/tones.ts:66-71`（`win32File: ["Windows Chimes.wav"]`）。
7. **根因与可信度**：**高（已 100% 证实）**。Windows 内置 `chimes.wav` 没有 `Windows ` 前缀，`tones.ts` 误写为 `Windows Chimes.wav` 且未设回退项；同时 Windows 不合成兜底 WAV（`tone-file.ts:28`）。
8. **最小修复建议**：将 `bell.win32File` 改为 `["chimes.wav", "Windows Notify System Generic.wav"]`（与 `ding`/`pop` 一样带存在性回退）。同步核查并更新 `packages/dsh-notifier/README.md` 与 `README.en.md` 中音色映射表及单测断言。
9. **可能影响**：仅 `packages/dsh-notifier` 音色文件解析与文档（`bell` 在 Windows 从无声恢复为播放 `chimes.wav`）。
10. **必要回归测试**：Windows 上对全部 5 档（`default`/`ding`/`bell`/`chime`/`pop`）校验 `toneFileCandidates("win32", tone)` 至少首个候选真实存在。
11. **回退方式**：还原 `src/shared/tones.ts` 与 README 表。

---

### `NTF-BUG-03`（P3，Windows 新增确认缺陷）— `chime` 音色主候选 `Windows Chord.wav` 不存在并静默回退

1. **用户影响与严重程度**：较低（P3）。Windows 上选 `chime` 音色不会无声，但永远无法播到预期的 `chord.wav`，而是静默回退到 `Windows Notify System Generic.wav`（与 `default` 音色相同）。
2. **触发条件**：Windows 主机 + 系统频道 `sound: "chime"`。
3. **最小复现步骤**：检查 `C:\Windows\Media\Windows Chord.wav` 与 `chord.wav` 的存在性（[win32-media-check.json](evidence/win32-media-check.json)）。
4. **预期行为与依据**：README 承诺 `chime` 映射独立和弦音色；系统实际存在 `C:\Windows\Media\chord.wav`。
5. **实际行为及证据**：`Windows Chord.wav` 为 `false`，`chord.wav` 为 `true`；`tones.ts:80` 配置为 `["Windows Chord.wav", "Windows Notify System Generic.wav"]`，因此恒命中第二个回退项。
6. **涉及位置**：`packages/dsh-notifier/src/shared/tones.ts:72-81`。
7. **根因与可信度**：**高（已 100% 证实）**。与 `NTF-BUG-02` 同源（误加 `Windows ` 前缀）。
8. **最小修复建议**：与 `NTF-BUG-02` 同批次将 `chime.win32File` 改为 `["chord.wav", "Windows Notify System Generic.wav"]`，同步更新双语 README 映射表。
9. **影响与回退**：同 `NTF-BUG-02`。

---

## 5. 非缺陷观察项与历史问题归因

- **历史 Round 5 Notifier 测试时序轮换（`real-context-events`、`real-context-lifecycle`、`stores/status`、`api/stream`）**：本轮按只读边界未在 `r9-min` 重跑 vitest（标记 `NOT RUN`）。源码审查可见这些测试共享模块级单例（`statusStore` / `streamHub` / `agentStates`），且依赖 `pollUntil`、`500ms` debounce 落盘与异步队列，在 Windows 高并发下易发生时序竞争。建议修复轮之后作为独立 L4 测试稳定化任务排查，不与业务修复混改。
- **`crossModuleRefs 132 -> 131`**：只读 `git diff` 确认该改动位于 `r9-min` 的 `scripts/data/dir-imports-baseline.json:33`（收紧 1，非放宽）；`r9-min` 对 `shared/` 和 `packages/dsh-notifier/src/server/` **零修改**，仅修改 `scripts/gate/verify-dir-imports.mjs`（路径分隔归一化）和 `packages/dsh-notifier/src/client/index.tsx`（+1 行 `loadHistory`）。未刷新基线，不阻塞业务验收。
- **观察项 `NTF-OBS-01`（死代码）**：`src/client/index.tsx:1296-1304` 的 `pollChannelStatus` 在当前 UI 中不可达（`channelId !== undefined` 必走 `dryRun`）。可在修复 `NTF-BUG-01` 时一并清理或说明用途。
- **观察项 `NTF-OBS-02`（诊断盲区）**：`/diagnostics` 只探测 `default` 音色文件，导致 `bell` 缺失时仍报 `sound: "ok"`。修复 `NTF-BUG-02/03` 后可考虑可选增强：遍历检查全部 4 个内置音色。
- **观察项 `NTF-OBS-03`（文档漂移）**：`docs/architecture/dsh-notifier.md:147` 写 `revision` 为「SHA-256 摘要前 32 位」，未说明代码将其转为整数 `number`（传字符串会 400）。
- **观察项 `NTF-OBS-04`（注册表现状）**：本机 `HKCU\SOFTWARE\Classes\AppUserModelId\DSH.dsh-notifier` 已存在（`DisplayName = "DSH"`），本轮验收全程未触碰，核对前后保持原样。
- **观察项 `NTF-OBS-05`（体验建议）**：通知点击跳转原会话、通知内快捷审批均非当前承诺功能，列为未来可选体验建议。

---

## 6. 隔离清理核验

- `rc4-notifier`（Phase 1 & 2）与 `rc4-phase3`（Phase 3）所有子进程（Electron host、headless Edge、mock LLM、webhook receiver）均已正常 `SIGTERM` 终止，`aliveAfter: false`。
- 所有监听端口（如 Phase 3 的 `6469`/`6472`/`6515`/`3112`/`13024`）关闭验证 `listeningAfter: false`（见 [cleanup.json](evidence/rc4-phase3/cleanup.json)）。
- `%TEMP%\r11n-*` 临时运行目录已清空移除（检查结果为空）。
- `main` 干净，`r9-min` 保持 `75 M + 12 未跟踪` 不变，`HKCU\...\DSH.dsh-notifier` 未被修改。

---

## 7. 待用户本人或额外授权的人工验收步骤（Layer D / E）

> **注意**：触发 Windows 系统通知弹窗会执行 `toast.ps1`，每次调用都会幂等执行 `New-Item -Path "HKCU:\SOFTWARE\Classes\AppUserModelId\DSH.dsh-notifier" -Force` 并写入 `DisplayName = "DSH"`。请在您明确同意该行为后，于独立测试环境或日常 DSH 中按以下简短步骤观察：

1. **授权确认**：确认允许触发 `toast.ps1`（会写入/刷新上述 `HKCU` 项）以及通过扬声器播放提示音。
2. **浏览器通知（Layer D + E）**：打开「设置 -> 通知中心 -> 通知频道 -> 浏览器通知」，保持「启用/弹窗/声音」开启并开「页面可见也弹」；先点击页面任意处解锁音频，再点「试听」（确认能听到 4 种音色）；最小化窗口触发测试通知或 `ask_user_question`，确认桌面右下角出现通知及预期声音。
3. **Windows 系统通知（Layer D + E）**：在「系统通知」卡分别测试以下组合并记录实际所见/所闻：
   - 弹窗开 + 声音 `true`（跟随系统默认）：确认桌面弹出 toast 且有系统提示音；
   - 弹窗开 + 声音 `false`：确认弹出 toast 且静音；
   - 弹窗关 + 声音 `ding` / `pop`：确认不弹 toast 但能听到对应 wav 声；
   - 弹窗关 + 声音 `bell`（修复前预期无声，用于本人复现 `NTF-BUG-02`）；
   - 点击桌面 toast：确认仅切回窗口/关闭通知。

---

## 8. 向主控直接回答的八个核心问题

1. **当前 Notifier 的核心功能究竟是否可用？**
   **核心主链可用**。在 Windows DSH `0.3.0-rc.4` 上，审批提醒、提问提醒、允许/拒绝及执行次数、回答回传、并发多会话归属、中止不误报完成、免打扰及豁免、可见性策略、节流、渠道隔离、SSE 补拉、重启持久化与围栏均正常工作。
2. **哪些用户操作已经得到真实端到端验证？**
   真实隔离 GUI 下的：`ask_user_question` 提醒与提交回答续跑；无副作用审批夹具的「允许一次」（`0 -> 1`）与「拒绝」（`0 -> 0`）；并发 A（后台审批）与 B（前台提问）归属隔离；中止审批不误报完成；`done`/`turn-end`/`error` 提醒；免打扰抑制与豁免；`whenVisible` 显隐与 `playOnly`；「通知记录」发送测试通知 4 档时序与手动刷新；草稿 dry-run 拒回环；SSE `hello`/`?since=`/gap；重启持久化；HTTP 405/403 围栏。
3. **哪些问题是已经确认的产品缺陷？**
   共 **3 项**：`NTF-BUG-01`（`F-R4-NOTIFIER-01` / #20 未修，4/4 复现）、`NTF-BUG-02`（Windows `bell` 映射 `Windows Chimes.wav` 不存在导致完全无声，已现场复现）、`NTF-BUG-03`（Windows `chime` 主候选 `Windows Chord.wav` 不存在，静默回退通用音）。
4. **哪些只是环境、宿主、测试工具或设计限制？**
   - `P1-02`（工作区内 `pwsh` 未触发审批、无 ACL 报错）：宿主策略行为。
   - `P3-06`（draft dry-run 拒回环）：安全设计。
   - 点击通知不跳转原会话/不支持通知内审批：当前未承诺，属体验建议。
   - Round 5 并发时序轮换与 `crossModuleRefs 132 -> 131`：L4 测试与基线观察项。
   - `P3-03` 中脚本传字符串 `expectedRevision` 报 400：验收脚本入参类型问题（文档描述不清已单列 `NTF-OBS-03`）。
5. **哪些功能仍需用户本人或额外授权才能验证？**
   Windows 真实桌面 toast 弹窗（Layer D，需授权 `HKCU` AUMID 写入）、真实扬声器可听声音（Layer E，含浏览器与 Windows 音色试听）、真实外部 Bark/Webhook 服务与真实凭据、以及整数 `expectedRevision` 的 `409` 端到端重测。
6. **第一批最值得修复的具体问题是什么？**
   `NTF-BUG-02`（Windows `bell` 完全无声）、`NTF-BUG-03`（Windows `chime` 音色错误回退）以及 `NTF-BUG-01`（`F-R4-NOTIFIER-01` / #20 发送测试后历史不自动刷新）。
7. **建议按什么顺序修复？每项需要改动多大范围？**
   1. **先修 `NTF-BUG-02` + `NTF-BUG-03`（同源小改）**：改 `packages/dsh-notifier/src/shared/tones.ts`（2 行）+ 双语 README 音色表 + 单测（预计 3–4 文件）。
   2. **再修 `NTF-BUG-01`（#20）**：仅改 `packages/dsh-notifier/src/client/index.tsx` 中全局 `sendTest` 分支（有界轮询 `/history` 并更新列表，顺手清理不可达旧分支）+ client-dom 测试（预计 2–3 文件）。
   3. **顺手修文档观察 `NTF-OBS-03`**：补一句 `revision` 为非负整数（1 行）。
   以上均**不触碰 `shared/`、不改 HTTP 契约、不改其他插件、不改版本或锁**。
8. **下一轮能否进入最小代码修复阶段？**
   **可以**。三项缺陷根因明确、有可复现证据、改动面极小且可独立回退；建议主控裁决后在独立工作树按上述顺序执行最小修复，再补跑定向回归与用户本人桌面/声音复核。
