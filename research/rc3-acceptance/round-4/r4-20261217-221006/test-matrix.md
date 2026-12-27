# 第四轮测试矩阵（第三轮 45 项历史 + 本轮新增 82 场景）

- 本轮 run：`r4-20261217-221006`；被测候选是 main `952447f9` + `stabilization/rc3-stabilization.patch`（34 files）在独立 worktree，不是正式 main 本身。
- 状态口径：**PASS**=本轮有直接证据通过；**FAIL**=本轮实际失败；**BLOCKED**=环境/授权阻塞；**NOT TESTED**=未完整执行（表中可写“部分”表示某些子步有证据，但不把整项算 PASS）；N/A=不适用。状态统计只数主状态，括号/说明不算额外状态。
- 第三轮 45 项按第三轮矩阵保留题名、第二轮和第三轮状态。第三轮原始证据/长描述见 `../../round-3/test-matrix.md`。第四轮证据路径相对本轮 run 根（除注明外）。
- 新增 82 场景由四个独立 slot 子代理完成（mcp 19、usage 24、verify 21、notifier 18），与主控 A/B/C 集成证据分开统计。严重度沿用各 `findings.json`，主控复核见 `acceptance-report.md` 与 `issues.md`。

## 一、第三轮 45 项：第四轮复验结果

| # | 层级 | 测试 | 第二轮 | 第三轮 | 第四轮 | 第四轮证据 / 限制 |
|---:|---|---|---|---|---|---|
| 1 | L1 | main、origin/main、测试提交核验 | PASS | PASS | PASS | main clean HEAD 952447f9；candidate WT 同 HEAD 上 34 个 modified（+253/-73）；main porcelain=0，候选未提交。 |
| 2 | L1 | Node/npm/pnpm 实际版本 | PASS | PASS | PASS | env-preflight：Node v26.15.0、pnpm 11.25.0、DSH 0.3.0-rc.3；DSH 绝对入口为 rc3 的 lib/bin.js。 |
| 3 | L1 | DSH npm 版版本/入口/Cordis | PASS | PASS | PASS | DSH 0.3.0-rc.3 由 rc3 node_modules 入口加载；peer 按 catalog rc.3；未用桌面 App 自带高版本。 |
| 4 | L1 | home/profile resolver 只读检查 | PASS | PASS | PASS | env-preflight：dshHomeIsolated=true、TEMP/TMP/TMPDIR 与默认不同；A/B/C/四子代理真实 host 均用 temp/home-*。 |
| 5 | L1 | 日常 profile 元数据基线 | PASS | PASS | PASS | 结束时只读 Get-Item：USER_HOME\.dsh LastWriteTimeUtc=2026-12-17T12:20:22.612Z，与第三轮基线一致；logs/daily-profile-meta-final.json。 |
| 6 | L1 | A/B 初始化前隔离预检 | PASS | PASS | PASS | 预置脚本 prepare-subagent-envs.mjs：四槽各自 home/agents/cwd/tmp/profile；preflight 的祖先目录没有 .git/.dsh/.mcp.json。 |
| 7 | L1 | `pnpm install --offline --frozen-lockfile` | PASS | NOT TESTED | NOT TESTED | 本轮未重跑 pnpm install --offline --frozen-lockfile；worktree 沿用已安装依赖。 |
| 8 | L1 | Node26 `pnpm build` | PASS | NOT TESTED | PASS | gate-build exit 0（6.6s）。 |
| 9 | L1 | 五个本地 tarball 生成及 SHA256 | PASS | PASS | PASS | logs/pack-local.json：5 个 0.2.13 tgz 已生成，字节数 331183/411598/425985/100688/6838；artifacts/SHA256SUMS.txt。 |
| 10 | L1 | 原始 `pnpm pack:check` | FAIL | FAIL | PASS | gate-packCheck：pnpm pack:check exit 0（4.5s）；第三轮的 pnpm ENOENT 未重现。 |
| 11 | L1 | pnpm spawn/tar 兼容调用器 pack check | PASS | NOT TESTED | NOT TESTED | 本轮未跑第二轮的 spawn/tar 兼容预加载调用器；原生 pack:check 已过。 |
| 12 | L2 | `pnpm test` Node26 | FAIL | FAIL | FAIL | gate-test exit1（28.1s）；gate-test-nobail exit1 33.4s。全量：shared 749 pass/4 skip；notifier 1699/16 fail/11 skip；mcp 1978/12 fail；provider 3780/7 fail/8 skip；verify 388 pass → 合计 8594 pass/35 fail/23 skip。 |
| 13 | L2 | `pnpm test` Node24.22.3 对照 | FAIL | NOT TESTED | NOT TESTED | 本轮没有 Node24.22.3 对照。 |
| 14 | L2 | `pnpm test:scripts` Node26 | FAIL | FAIL | FAIL | gate-test-scripts（可丢弃副本）exit1 486.2s：1512 tests，1397 pass、113 fail、2 skip；日志 logs/gate-test-scripts.log。 |
| 15 | L2 | `pnpm test:scripts` Node24 对照 | NOT TESTED | NOT TESTED | NOT TESTED | 本轮没有 Node24 的 test:scripts 对照。 |
| 16 | L3 | 官方 `dsh plugin add` 隔离安装 | FAIL | PASS（受控） | PASS | 受控：verify S01–S04 用目录/tgz + web 模板 + pnpm 的官方 add exit0；主控 B 用本地 registry 的 dsh plugin add exit0 恢复 bundles。无 pnpm 时 fail-closed（S05 BLOCKED）；默认 registry 直接加 aggregate tgz exit1 见报告来源风险。 |
| 17 | 四插件/L3 | A npm 安装四个本地 tgz | PASS | PASS | PASS | A profile dependencies 为 4 个 file: 指到本轮 4 个 tgz；已安装 lib/index.js 与 tgz 匹配。 |
| 18 | 聚合包/L3 | B 仅聚合包根安装 | PASS | PASS | PASS | B profile dependencies 仅 @wingsky-1/dsh-plugins-all；四个传递依赖单独验证为本次制品。 |
| 19 | 聚合包/L3 | 验证依赖 tarball 来源 | PASS | PASS | PASS | logs/installed-packages-fingerprint.json 与重装后指纹：5 个 lib/index.js hash 全匹配 tgz；本地 registry 安装的四个依赖替换旧同名源。 |
| 20 | L3 | DSH A 真实启动 | PASS | PASS | PASS | A host 在独立 profile/8447 启动，真实 Edge 中文设置、真实会话、重启后旧会话回读可见。 |
| 21 | L3 | DSH B 真实启动 | PASS | PASS | PASS | B 纯聚合 host 在 9431 启动；真实 UI 发送消息、工具调用、重启、卸载重装后均可运行。 |
| 22 | L3 | C 单插件 Notifier 安装和 DSH 启动 | PASS | PASS | PASS | C profile 仅 @wingsky-1/dsh-notifier；bundles=base/web-app/notifier；真实 UI/会话/通知 history 可读。 |
| 23 | L3 | 外部 DeepSeek 账号认证 | BLOCKED | BLOCKED | BLOCKED | 未登录真实账号；不读真实凭据；用本地 127.0.0.1 mock Provider 经真实宿主。 |
| 24 | L4 | 浏览器实际进入 A Web GUI | PASS | PASS | PASS | 真实 Edge 进入 A：Preview Notice→中文设置/会话→截图 r4-09、r4-15、r4-16 等。 |
| 25 | L4 | B/C 浏览器 UI | NOT TESTED | PASS | PASS | B 真实浏览器闭环与 C 仅 Notifier UI 均已打开（r4-b-02、r4-b-05、r4-c-02 等）。 |
| 26 | L4 | 插件管理页面、启停、重复注册、宿主原生功能 | NOT TESTED | NOT TESTED（部分） | FAIL | 仅重复注册子项 FAIL：复制 B profile 后向 bundles 追加独立 Notifier，dump-config 出现两条 dsh-notifier，但宿主 6 秒后仍工作、三个 Hub API 200，与发布说明 duplicate entry 报错不一致（副本/仅 bundles，待确认）；启停 UI/宿主原生未完整测试。 |
| 27 | Notifier | 设置各项、保存/刷新/重启持久化 | NOT TESTED | PASS | NOT TESTED | 子代理只验证设置保存/冲突等，没有做 Notifier 设置项的宿主重启持久化；本轮未完整执行该项（部分证据另见 #28）。 |
| 28 | Notifier/Issue #3 | 并发保存、409、草稿保留、超时恢复 | NOT TESTED | PASS | PASS | Notifier N-02..N-06：双页 409/覆盖、双击 1 PUT、离线重试、超时恢复、迟到响应冲突加载最新；N-05 迟到写入子步骤夹具 BLOCKED。 |
| 29 | Notifier | 通知按钮、Windows toast、浏览器通知/提示音 | NOT TESTED | NOT TESTED（部分） | NOT TESTED | 仅通知管线记录/真实测试请求到达；浏览器 Notification 弹窗、Windows toast、声音未亲自观察（N-15..N-17）。 |
| 30 | Notifier | 历史记录、筛选、清理、SSE 首连/重连/回放/去重 | NOT TESTED | NOT TESTED（部分） | NOT TESTED | 部分：SSE since 补拉无漏重、生产客户端重连去重通过（N-13/N-14）；历史/清理有操作验证，但筛选未测且发送测试后列表自动刷新失败（#20）。 |
| 31 | Notifier | 任务、错误、审批、提问、多会话/子代理归属 | NOT TESTED | NOT TESTED（部分） | NOT TESTED | 部分：A/B/C 真会话产生 done/turn-end 历史（browser/system ok）；真实审批/提问/失败/子代理/多会话归属未测（N-18）。 |
| 32 | Notifier | 本地无副作用 webhook 接收端 | NOT TESTED | PASS | PASS | N-10..N-12 真实 127.0.0.1 webhook 接收：慢 3000ms 成功、HTTP500 失败原因、挂起超 10s 超时不重试风暴；认证头到达，GET 配置掩码。 |
| 33 | MCP Manager | 配置页添加/编辑/删除/启停 | NOT TESTED | NOT TESTED（部分） | PASS | MCP UI-01 新建、UI-02 改名迁移、UI-03 project→global；DELETE 旧条目随迁移发生；无独立 UI 删除按钮专项，仅导入 delete/PATCH/API-04 覆盖删除路径。 |
| 34 | MCP Manager | 本地 MCP server 工具发现和调用 | NOT TESTED | PASS | PASS | TOOL-01 经真实 DSH 会话 ws_mcp_list 发现 1 server/2 tools，ws_mcp_call echo 实参到达真实 stdio MCP，marker 正确。 |
| 35 | MCP Manager | ToolStep/ToolCallParent/ToolsService 身份、错误、超时 | NOT TESTED | NOT TESTED | NOT TESTED | 部分：TOOL-01 真调用、LIFE-02 超时 REQUEST_TIMEOUT、LIFE-03 崩溃错误/重连、LIFE-04 非法 body 400；未检查 ToolStep/ToolCallParent/ToolsService 内部身份对象。 |
| 36 | MCP Manager | workspace 隔离、同名服务、异常/重连/进程回收 | NOT TESTED | NOT TESTED（部分） | PASS | WS-01 两工作空间同名 server 各自 child；LIFE-01..03 重启持久化/旧进程回收/自动重连/超时/崩溃错误；API-06 跨空间 tool-disable 拒直调。 |
| 37 | Provider Usage | 页面、图表、悬浮组件、空/异常数据 | NOT TESTED | PASS | PASS | Usage U-S01..U-S18：悬浮胶囊/设置/趋势、真实会话统计、多模型、空异常态、适配器失败/超时 stale 恢复、报告生成与推送；U-S20 等缺陷另列。 |
| 38 | Provider Usage | 请求归属、用量更新、持久化/恢复 | NOT TESTED | PASS | PASS | A/B 真实会话多次 144→432→720 tok；明细 input104+output24+cacheRead16=144，calls5/toolCalls2 与 UI/趋势一致；重启后不丢不重；多模型 714/4 calls 持久化。 |
| 39 | Provider Usage | Windows 最终 ACL | BLOCKED | FAIL | FAIL | USG-BUG-02：主控 Get-Acl 确证 real host 8 个非 atomicWrite 产物 inherited 四 ACE（Administrators Full/SYSTEM Full/Authenticated Users Modify/Users RX），atomicWrite 4/11 才受保护。 |
| 40 | Verify Isolated | 官方脚本隔离启动/版本/插件挂载 | FAIL | PASS（无 --browser） | PASS | verify S08–S10/S01–S04：官方脚本隔离启动（目录/tgz）、连续 3 次 --browser 1s/5s/30s 9/9 点 dsh/Edge/CDP 存活、snapshot 可达；#15 仅 shell 安装面已验。 |
| 41 | Verify Isolated | 正常/异常退出及资源回收 | NOT TESTED | FAIL | NOT TESTED | 部分：S18 kill dsh 异常退出 → exit1、cleanup done、home 删、端口关；S19 正常 Ctrl+C、S20 端口冲突、S21 启动失败清理未测。 |
| 42 | 聚合包 | 单包与聚合包功能等价、插件间干扰 | NOT TESTED | NOT TESTED（部分） | FAIL | 核心等价 PASS：A（4 单包）与 B（纯 aggregate）同链路同计数 144→432→720 tok、5 calls/3 turns/2 toolCalls、hist6；C 只 Notifier。但默认空白页用量胶囊遮 MCP 浮窗（BUG-MCP-02，1440/1920 真实点击）属跨插件干扰，故该项整体 FAIL。 |
| 43 | L4 | 中英文、深浅主题、宽度响应式与弹窗/菜单 | NOT TESTED | PASS | NOT TESTED | 部分：中→English→中文即时切换并穿过刷新/宿主重启保持（r4-10..14、lead-i18n-narrow-audit）；760/600px scrollWidth=innerWidth 但出现工作区抽屉，浮窗重叠风险；深浅主题本轮未复测。 |
| 44 | L5 | 真实付费模型或外部服务授权请求 | BLOCKED | BLOCKED | BLOCKED | 未向真实付费或外部服务发请求；仅本地 mock。 |
| 45 | L3/L4 | 重启、卸载、重新安装恢复 | NOT TESTED | NOT TESTED（部分） | PASS | B 卸载→官方 remove exit0（deps={} bundles base/web only；数据 digest 同）；重启基础 DSH 仍读旧会话，Hub API 404。本地 registry 官方 add exit0 恢复依赖全部候选哈希；旧会话/用量/服务器恢复，新 MCP echo 成功（示例 after 1584→1872 / history12→14）。另 A/B 重启、迁移见报告。 |

### 45 项汇总

| 状态 | 第四轮 | 说明 |
|---|---:|---|
| PASS | 27 | 本轮直接证据通过；#16 为受控环境 PASS（pnpm PATH/registry 是前提，详见报告） |
| FAIL | 5 | #12/#14 测试套件、#26 重复注册观察、#39 ACL 缺口、#42 跨插件浮窗遮挡 |
| BLOCKED | 2 | #23/#44 真实外部授权未请求 |
| NOT TESTED | 0 | #7/#11/#13/#15/#27/#29/#30/#31/#35/#41/#43，其中若干为部分证据，不按 PASS 计 |
| N/A | 0 | |

> 注意：#27 第三轮曾 PASS，但第四轮 Notifier 子代理没有做设置项宿主重启持久化，本轮只把它标 NOT TESTED（不沿用旧 PASS）；#43 只复验语言切换/持久化与窄屏量测，深浅主题未复测。第三轮 PASS 不是本轮 PASS。

## 二、本轮新增 82 个场景（子代理逐项）

原样索引自各 `subagents/<slot>/findings.json`；“证据首项”仅列一条便于定位，完整证据、操作、预期/实际、频率、限制在对应 `report.md`。

| slot | ID | 状态 | 场景/结果摘要 | 证据首项 |
|---|---|---|---|---|
| mcp | ENV-01 | PASS | 制品哈希校验、verify_rc4_mcp 配置与真实宿主启动 | logs/subagents/mcp/artifact-hashes.txt |
| mcp | UI-01 | PASS | 真实 UI 快速接入新建：POST 的 cwd=会话、serverCwd=服务目录且落盘/子进程一致 | logs/subagents/mcp/s06-network-requests.json |
| mcp | UI-02 | PASS | 真实 UI 编辑改名迁移：POST 新名（保留 serverCwd）→ DELETE 旧名 | logs/subagents/mcp/s22-rename-requests.json |
| mcp | UI-03 | PASS | 真实 UI 编辑改归属 project→global：迁移后全局 store 生效 | logs/subagents/mcp/s25-requests.json |
| mcp | UI-04 | FAIL | 默认空白会话：MCP 浮窗按钮被用量统计胶囊完全遮挡，真实点击打开的是用量面板 | logs/subagents/mcp/geo-container-probe.json |
| mcp | API-01 | PASS | POST /servers 的 serverCwd 矩阵：显式/中文空格/空/null/相对/旧客户端只传 cwd/global | logs/subagents/mcp/s08-api-matrix-results.json |
| mcp | API-02 | PASS | PATCH ?cwd= 定位 + enabled 开关 + 跨工作空间同名服务器互不影响 | logs/subagents/mcp/s18-mutations-summary.json |
| mcp | API-04 | PASS | JSON 导入 plain 映射：imported/skipped/overwrite/delete 与子进程生命周期 | logs/subagents/mcp/s31-import-responses.json |
| mcp | API-05 | FAIL | 按 README/UI 文案粘贴标准 mcpServers 包裹 JSON 导入得 400 | logs/subagents/mcp/s30-import-wrapper-response.json |
| mcp | API-06 | PASS | tool-disable 跨空间防串台校验；禁用后 ws_mcp_call 被拒；解除后恢复 | logs/subagents/mcp/s19-echo-disabled-snapshot.json |
| mcp | LIFE-01 | PASS | 宿主重启后持久化读回、旧子进程回收、自动重连；UI 刷新可见 | logs/subagents/mcp/s07-servers-after-setSession.json |
| mcp | LIFE-02 | PASS | 工具调用超时：toolCallTimeoutMs=800 时 sleep 2500 得到 REQUEST_TIMEOUT，连接保持 | logs/subagents/mcp/s19-timeout-snapshot.json |
| mcp | LIFE-03 | PASS | MCP 子进程崩溃：ws_mcp_call 得到连接关闭错误，自动重连新 pid 后 echo 成功 | logs/subagents/mcp/s19-crash-snapshot.json |
| mcp | LIFE-04 | PASS | health / resume 契约与非法 body 400 | logs/subagents/mcp/final-state-summary.json |
| mcp | WS-01 | PASS | 多工作空间同名 server 隔离：W 只列 W 的 server；P/W 各自调用到各自 child | logs/subagents/mcp/s16-W-list-requests.json |
| mcp | TOOL-01 | PASS | 真实会话（本地 mock LLM）ws_mcp_list 与 ws_mcp_call echo/where 成功 | logs/subagents/mcp/s10-ws-mcp-list-snapshot.json |
| mcp | TOOL-02 | FAIL | HIGH：mcp__<id>__<tool> 直呼工具出现在模型工具列表两轮不消失，且直呼 echo 真实执行成功 | logs/subagents/mcp/s10-mock-requests.json |
| mcp | WARN-01 | PASS | 未知 mainView 告警：每 episode 1 次，P/W 多次 reload 不互相抑制、切换不刷屏 | logs/subagents/mcp/s26-reload-P-events.json |
| mcp | UI-05 | NOT TESTED | hasSecrets 服务器改名/改归属应被拦截（防凭据丢失） | subagents/mcp/scripts/s22-ui-rename-migration.mjs |
| usage | U-S01 | PASS | 真实 UI 会话→采集→悬浮窗/设置/趋势基线 | logs/subagents/usage/s01-after-baseline.json |
| usage | U-S02 | PASS | 真实 UI 多模型用量、分模型聚合与重启持久化 | logs/subagents/usage/ui-multi-model-log.json |
| usage | U-S03 | PASS | 真实 UI 添加适配器 A：检查→确认→即时取数 | logs/subagents/usage/ui-add-a-inspect.json |
| usage | U-S04 | PASS | 真实 UI 添加适配器 B 并切换 r4mock 的适配器 | logs/subagents/usage/ui-add-b-adapters.json |
| usage | U-S05 | PASS | 真实 UI 停用再启用适配器（降级与恢复） | logs/subagents/usage/ui-switch-0-before-switch.json |
| usage | U-S06 | PASS | 适配器上游 HTTP 500 → stale → 恢复 | logs/subagents/usage/ui-failure-log.json |
| usage | U-S07 | PASS | 适配器取数挂起超时 → stale → 恢复 | logs/subagents/usage/ui-failure-2-wait.json |
| usage | U-S08 | PASS | 适配器文件热更新（有效→无效→恢复） | logs/subagents/usage/ui-hotreload.json |
| usage | U-S09 | PASS | 适配器检查拒绝：不存在/坏版本/语法错误；重复名 | logs/subagents/usage/ui-inspect-nonexistent.json |
| usage | U-S10 | PASS | 正常适配器/用量状态跨宿主重启持久化 | logs/subagents/usage/restart2-probe.json |
| usage | U-S11 | PASS | 真实宿主生成日报/周报/月报（本地模型） | logs/subagents/usage/report-generate-daily-1797519505852.json |
| usage | U-S12 | PASS | 报告通知真实推送至本地 webhook 接收器 | logs/subagents/usage/reports-inspect.json |
| usage | U-S13 | PASS | 重复生成同周期报告去重（manual generate） | logs/subagents/usage/report-generate-daily-latest.json |
| usage | U-S14 | PASS | 真实调度 tick 自动补发并推送（合成过期 lastRun） | logs/subagents/usage/report-schedule-catchup.json |
| usage | U-S15 | PASS | atomicWrite 私有父目录：首次/覆盖/失败清理/最终 ACL | logs/subagents/usage/acl13-windows.json |
| usage | U-S16 | PASS | atomicWrite 宽松父目录：首次/覆盖/失败清理/最终 ACL | logs/subagents/usage/acl13-windows.json |
| usage | U-S17 | PASS | Windows ACL 依赖工具不可用/非零退出时 fail-closed | logs/subagents/usage/acl13-windows.json |
| usage | U-S18 | PASS | Windows 额外进程/时延开销（对照基准） | logs/subagents/usage/acl13-windows.json |
| usage | U-S19 | FAIL | 契约接受带 Node ESM import 的用户适配器（与文档零 import 冲突） | logs/subagents/usage/ui-inspect-import.json |
| usage | U-S20 | FAIL | providers:["__proto__"] 被接受并破坏适配器/统计状态；需手改文件才恢复 | logs/subagents/usage/ui-inspect-reserved.json |
| usage | U-S21 | FAIL | #13 仅 Provider atomicWrite 收紧 ACL；其他真实写入仍继承宽松 DACL | logs/subagents/usage/acl13-windows.json |
| usage | U-S22 | BLOCKED | 报告失败重试链端到端未能触发（两份合成失败均被判永久错误） | logs/subagents/usage/report-retry-permanent-500.json |
| usage | U-S23 | NOT TESTED | 从 UI 删除用户适配器（功能/入口缺失） | logs/subagents/usage/ui-switch-0-before-switch.json |
| usage | U-S24 | NOT TESTED | 历史/迁移及 MCP、Notifier 写路径未逐一在宽松父目录矩阵实测 | logs/subagents/usage/acl13-windows.json |
| verify | S01 | PASS | 官方 DSH 安装器：目录包 + web 模板 + pnpm | logs/subagents/verify/installer-matrix.json |
| verify | S02 | PASS | 官方 DSH 安装器：本地 .tgz + web 模板 + pnpm | logs/subagents/verify/installer-matrix.json |
| verify | S03 | PASS | 官方安装器：目录包 + 无 web 模板 + pnpm（仅安装面） | logs/subagents/verify/installer-matrix.json |
| verify | S04 | PASS | 官方安装器：tgz + 无 web 模板 + pnpm（仅安装面） | logs/subagents/verify/installer-matrix.json |
| verify | S05 | BLOCKED | 官方安装器：tgz + web 模板，但 PATH 无 pnpm | logs/subagents/verify/installer-matrix.json |
| verify | S06 | NOT TESTED | 官方安装产物 i1/i2 的真实 DSH rc.3 web + 独立 Edge 加载 | logs/subagents/verify/installer-matrix.json |
| verify | S07 | PASS | 候选脚本/入口与第四轮制品一致性 | logs/subagents/verify/preflight.json |
| verify | S08 | PASS | 无浏览器隔离启动：目录包 | logs/subagents/verify/nobrowser-n1-dir.json |
| verify | S09 | PASS | 无浏览器隔离启动：本地 tgz | logs/subagents/verify/nobrowser-n2-tgz.json |
| verify | S10 | PASS | 连续 3 次 --browser 运行：PID/CDP/snapshot 稳定（1s/5s/30s） | logs/subagents/verify/browser-suite-summary.json |
| verify | S11 | FAIL | Preview Notice 自动点击后立即误报 no-skip-button / onboardingBlocked | logs/subagents/verify/b2-tgz-auto-checkpoint-1000.json |
| verify | S12 | FAIL | DSH rc.3 “开始使用”弹窗仍不被 driver 探测/报告 | logs/subagents/verify/b2-tgz-auto.json |
| verify | S13 | PASS | 提取失败提示（#19 改进）可见且建议手动检查首启弹窗 | logs/subagents/verify/audit-synth.json |
| verify | S14 | PASS | 真实 UI 恢复：关闭弹窗后插件页出现“隔离验证” | logs/subagents/verify/b2-tgz-auto.json |
| verify | S15 | PASS | 审计 v5：合法 sessions v4 与运行期文件不误报 | logs/subagents/verify/b2-tgz-auto.json |
| verify | S16 | PASS | 审计 --audit：未知顶层文件、session 内额外文件、逃逸 junction 仍报警 | logs/subagents/verify/audit-synth.json |
| verify | S17 | PASS | 隔离实例内 session v4/运行期临时目录收口 | logs/subagents/verify/b2-tgz-auto.json |
| verify | S18 | PASS | 非预期中断后清理与退出码（kill dsh） | logs/subagents/verify/nobrowser-results.json |
| verify | S19 | NOT TESTED | 正常 Ctrl+C 退出（130 透传）与清理 | logs/subagents/verify/ctrlc-test.log |
| verify | S20 | NOT TESTED | 端口冲突启动失败及清理 |  |
| verify | S21 | NOT TESTED | 启动阶段失败（如 DSH_VERIFY_CHROME 无效 / PATH 无 dsh）及清理 |  |
| notifier | N-01 | PASS | 启动真实 DSH 0.3.0-rc.3 + 独立 Edge，核对已加载 notifier 制品并打开通知中心 | logs/subagents/notifier/n01-boot-probe.json |
| notifier | N-02 | PASS | 双页面并发保存：409 冲突、草稿保留、加载最新、明确覆盖 | logs/subagents/notifier/notifier-03-conflict.json |
| notifier | N-03 | PASS | 双击保存只发出一次 PUT | logs/subagents/notifier/notifier-04-network.json |
| notifier | N-04 | PASS | 离线保存失败提示、按钮恢复、草稿保留，恢复后退避重试成功 | logs/subagents/notifier/notifier-04-network.json |
| notifier | N-05 | PASS | PUT 被拦截挂起后的客户端超时恢复与重试 | logs/subagents/notifier/notifier-05-timeout.json |
| notifier | N-06 | PASS | 页面级 fetch 包装立即写入服务端但 20s 后才返回响应：超时后冲突与加载最新 | logs/subagents/notifier/notifier-06-late-response.json |
| notifier | N-07 | PASS | 真实 UI 新增 Webhook 频道并保存：配置掩码与真实请求认证头 | logs/subagents/notifier/notifier-07-webhook-add.json |
| notifier | N-08 | PASS | 未落盘 Webhook 草稿的发送测试不泄漏真实请求，并提示先保存 | logs/subagents/notifier/notifier-07-webhook-add.json |
| notifier | N-09 | FAIL | 发送测试通知后通知记录列表不自动刷新：候选新增 loadHistory 一行未生效 | logs/subagents/notifier/notifier-08-realtest-history.json |
| notifier | N-10 | PASS | 慢 webhook（3000ms）真实到达、成功归档且不阻断其他频道 | logs/subagents/notifier/notifier-11-slow-webhook.json |
| notifier | N-11 | PASS | webhook 返回 HTTP 500：记录具体失败原因，其他频道仍成功 | logs/subagents/notifier/notifier-12-error-webhook.json |
| notifier | N-12 | PASS | webhook 挂起超过 10s：超时失败落记录，无重试风暴 | logs/subagents/notifier/notifier-13-timeout-webhook.json |
| notifier | N-13 | PASS | SSE since 补拉：不漏不重，fresh 连接不重放旧事件 | logs/subagents/notifier/notifier-14-sse-replay.json |
| notifier | N-14 | PASS | 生产 Notifier 客户端 EventSource 重连补拉 seq13，重复帧不重复提示 | logs/subagents/notifier/notifier-15-client-sse-reconnect.json |
| notifier | N-15 | NOT TESTED | 浏览器系统弹窗（Notification API）未亲自观察 | subagents/notifier/scripts/_probe-page.mjs |
| notifier | N-16 | NOT TESTED | Windows 系统 toast 未观察 |  |
| notifier | N-17 | NOT TESTED | 浏览器/系统声音与手势解锁未测 |  |
| notifier | N-18 | NOT TESTED | 真实业务事件（审批/提问/失败/子代理/多会话/重启去重）未测 |  |

### 82 场景汇总与缺陷映射

| slot | PASS | FAIL | BLOCKED | NOT TESTED | 合计 | 缺陷编号（严重度） |
|---|---:|---:|---:|---:|---:|---|
| mcp | 15 | 3 | 0 | 1 | 19 | BUG-MCP-01 HIGH；BUG-MCP-02 MEDIUM；BUG-MCP-03 MEDIUM |
| usage | 18 | 3 | 1 | 2 | 24 | USG-BUG-01 HIGH；USG-BUG-02 HIGH；USG-BUG-03 MEDIUM；另 U-S18 WARN |
| verify | 14 | 2 | 1 | 4 | 21 | V4-BUG-01 P2；V4-BUG-02 P2（#19 known limitation） |
| notifier | 13 | 1 | 0 | 4 | 18 | F-R4-NOTIFIER-01 P3（#20 / R3-03） |
| 合计 | 60 | 9 | 2 | 11 | 82 | 9 个缺陷：HIGH 3、P2/medium 5、P3 1 |

**FAIL 场景**：MCP UI-04、API-05、TOOL-02；Usage U-S19、U-S20、U-S21；Verify S11、S12；Notifier N-09。每条 FAIL 对应一个缺陷。
**BLOCKED 场景**：Usage U-S22（报告失败重试链没触发：两种合成失败都被 DSH 映射成 terminal/permanent，未进入 retry）；Verify S05（PATH 无 pnpm 的官方安装）。另 Notifier N-05 的迟到写入子步骤被 CDP 夹具阻塞，整场景不因此改状态；Verify B1 初跑夹具失败被移入 harness-attempts，不计正式 PASS。
**NOT TESTED**：MCP UI-05 hasSecrets 改名/改归属；Usage U-S23 删除适配器（无 UI/API 入口，属功能缺口）、U-S24 全写面宽松父目录矩阵；Verify S06 安装后真实 web+Edge、S19–S21 正常退出/端口冲突/启动失败清理；Notifier N-15 浏览器通知、N-16 Windows toast、N-17 声音、N-18 真实业务事件与跨重启去重。

## 三、跨插件主控补充场景（不计入四子代理 82 场景）

| 场景 | 结果 | 证据 |
|---|---|---|
| A 四单包真实会话→MCP→用量→通知：144→432→720 tok；5 calls/3 turns/2 toolCalls；history6；重启后 1008 tok；新 echo 成功 | PASS | logs/lead-a-mcp-e2e.json、lead-a-lifecycle-restart.json、lead-a-restart-recheck.json；r4-20..24 |
| B 纯聚合同链：同 A 计数；重启后 1008 tok 新 echo 成功 | PASS | logs/lead-b-e2e-summary.json、lead-b-lifecycle-restart.json；r4-b-05..09 |
| C 仅 Notifier：真实会话后 history 2 条（turn-end suppressed kind-off + done browser/system ok）；Usage/MCP 路由 404 | PASS（Notifier 独立面） | logs/lead-c-e2e.json；r4-c-02 |
| B 官方卸载：remove exit0，deps={}，bundles 仅 base/web-app，数据摘要不变；重启基础 DSH 可读旧会话，Hub API 404 | PASS | logs/lead-b-uninstall.json、lead-b-after-uninstall-check.json；r4-b-10 |
| B 官方重装：默认 registry 加绝对 aggregate tgz exit1（传递依赖解析到旧同名 0.2.13 peer 0.2.2-rc.5，DSH 回滚）；本地 registry add exit0，4 依赖+聚合哈希均为候选，恢复旧数据并新 echo 成功 | PASS（受控来源）；风险见报告 | logs/lead-b-reinstall.json、lead-b-reinstall-local-registry.json、lead-b-after-reinstall-check.json |
| 旧存储迁移：显式重置 MCP/Notifier version 0.2.13 后重启，mcp.json/user-state.json/history.jsonl/status.json/seq.json 从 home 根迁到新目录，sha 与备份一致，legacy 留 .migrated.bak；两个 version 回 0.2.13 | PASS | logs/lead-migration-retry.json（首次 smoke 失败是脚本忘了清 version，不是产品） |
| 中英文/窄屏：English→中文即时切换、刷新和 host 重启后仍中文；760/600 px 无横向溢出，出现工作区抽屉与浮窗重叠风险 | 部分 PASS；深浅主题未复测 | logs/lead-i18n-narrow-audit.json；r4-25..27 |
| 设置语言持久化 | PASS | logs/lead-settings-persist.json；r4-11..14 |
| 重复注册/A+B 混装副本 | 文档不一致待确认（R4-OBS-01） | logs/lead-duplicate-check.json、lead-duplicate-dump-config.txt、lead-duplicate-observe.json |
| 主控独立复核 USG-BUG-01（mclone 真实 API） | PASS（复现缺陷）：__proto__ 被接受、enabled 丢键、stats?provider=__proto__ 504 timeout、刷新仍坏 | logs/lead-usage-proto-recheck.json；lead-usage-proto-recheck-reloaded.png |
| 主控独立复核 ACL（real usage host Get-Acl） | PASS（确认缺陷）：8 个历史/状态/配置产物 inherited 4 ACE；atomicWrite 产物仅当前 SID | 报告 ACL 段；subagent usage/acl13-windows.json |
| 主控多轮复核 BUG-MCP-01 | 未复现：B、重启、新会话、克隆 9/10 servers 均 tools 40 无 mcp__；子代理原证据仍成立，保留 HIGH 待复核 | lead-mcp-direct-verify.json、lead-mcp-direct-after-restart.json、lead-b-new-session-leak-test.json、lead-mcpclone-*.json |

## 四、环境/计时说明

- 主控真实窗口大小 1280x900；MCP 子代理 UI-04 的 1440x1000/1920x1080 几何测量与真实点击在 `logs/subagents/mcp/geo-container-probe.json` 与截图 03/04。主控窄屏另测 760x900、600x760，只作为布局观察，不能代替 1440 的真实点击证据。
- #9/#14 测试套件失败多为 Windows POSIX mode/chmod、DACL、symlink、D-Bus 缺失或时序断言；详见 acceptance-report 的门禁段，未逐项全部归因。
- 本轮网络只使用 127.0.0.1 回环；没有向付费/外网模型或服务发请求。
