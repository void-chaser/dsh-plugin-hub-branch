# R15-WSB2 + R15A.5 审核报告（2026-12-23）

## 结论

本批完成一场真实禁网 Windows Sandbox 基础 smoke、DSH 停机证据边界的静态核对、二启 fail-closed 门补正，以及受限离线回归。另做的一次 receiver 物理宿主本机回环请求检查越出任务书的 Sandbox 来宾范围，该项不计入验收。**未完成任务书目标**：没有在 Sandbox 来宾中启动 Edge 或真实 DSH `0.3.0-rc.4`，未验证空载页面、设置控件、正常 DSH 释放或二启；该 smoke 外层 `exit 3`，SandboxClient 随后自然归零，本批 cleanup `exit 0`。最终 14 项自检（含 T11/T12）、10 项停机门纯函数检查及固定 18/24 对照在受限离线模式通过，但这不代表实机或业务验收；本工具副本仍待主控审核，不得送测或代 R15B。

## WSB2 边界与停点

只读现场：`Containers-DisposableClientVM=1`、`HypervisorPresent=true`、任务开始时无 WindowsSandbox 进程。`WindowsSandbox.exe /?` 返回 `0x80071308`，只说明该 help 查询非零，没有用它推断启动器失败。之后按任务书入口启动一次 smoke，真实 `.wsb`、双映射和隔离证据在 `runs/smoke-1/`；来宾记录 WDAG 身份、仅回环、site-local DNS trio 无路由、32 MiB 三方摘要相同，`verify` exit 0。外层 exit 3（shutdownWait 后仍有 WindowsSandboxClient PID 15244）。该客户端随后自然归零，确切 scratch `WORKSPACE/R15WSB2-8ci8211q` 以本批 runId `50d9c9754d16a314a4b67b92deddc78d` 经 `cleanup` exit 0 删除。没有强杀，也没有启动第二场。尝试读取关闭提示的 CUA 窗口截图/无障碍树失败；未观察到关闭提示，也不能断言其是否出现或是否需要人工确认。WSB1 主控已确认 `runtime-3` 两次 DSH `exitCode=null`。本轮未尝试 DSH runtime；该场次只有单一 smoke 实例，不含跨 Sandbox 场次的真实 `previousSentinelAbsent` 证据。

## 停机链修订及证据边界

- 只读检查安装版 DSH：`dsh-host-webserver/lib/index.js:629–643` 的 listen disposer 等待 `server.close`、关闭连接和 upgrade/TLS sockets；`profile-boot-CNviJeja.js:47–58` 可见 `interrupt(forceAfterDispose=true)` 仍安排强制退出。没有找到可供验收直接读取的官方 disposal 完成日志、HTTP 或 IPC 回执；未修改安装源码，没有编造接口。
- `guest/runtime-driver.mjs` 现只报告实际观测到的 `exitCode`/`signalCode`/`exited`/`forceKilled`/`aliveAfter` 等。移除了把信号或进程消失当作“graceful”的自报布尔；仍保留无退出时的清理路径，但明确标为强制清理，不认作正常释放。
- `guest/runtime-safety.mjs` 要求有结构化的 `official-dispose-resolved` 完成证据才能证明正常释放，并评估首启、隔离复检、端口释放和后继启动许可。当前驱动如实写 `completionEvidence:null`，真实启动结果因此只能得到 `proven=false`，第二启门返回不允许；没有为通过门禁制造该事件。`runDshWebLaunch` 的 `ok` 也要求该释放判定通过。
- 新驱动未在来宾运行；`evidence/runtime-safety-selftest.json` 是纯函数/受限离线自检，使用手构造的带证正控测试判定逻辑，绝非真实 DSH 已正常释放的证据。

## A.5 副本和验证

冻结输入：R14 原 tgz SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，413,808 B、172 成员。最终新副本内部 `MANIFEST.sha256` 为 26 条，自摘要 `9f616ce12b346a2c5131f086514c9435b89bde7a58c4b044b75eb1f2d9eaa280`。kit `run-r15.cjs check` exit 0、bad/oob/dup/link/extra=0，冻结包成员与关键双 lib 摘要吻合。

| 验证 | 命令/限制 | 结果 |
| --- | --- | --- |
| JavaScript 语法 | bundled Node v24.22.3 `node --check`；最终重点复核 `webhook-lifecycle.cjs`、`webhook-receiver.mjs`、`evaluator.cjs`、`run-selftest.cjs` | 各 exit 0 |
| 固定 14 项自检 | Node v24.22.3 `--permission`；只读 kit + R12 文件，完整输出在 `evidence/selftest-receiver-final.raw.txt` | 14/14，exit 0；`permissionRestricted=true`、`r12BoundFromFile=true`、`realHostRun=false` |
| 固定 18 项对照 | `notifier/evidence/lead-18-comparison-runner.cjs`；Node `--permission` 只读新副本与精确 R12；不修改原定义/期望 | 18/18、0 mismatch，exit 0 |
| 固定 24 项复判 | `notifier/evidence/r15a4-independent-replay.cjs`；同受限只读新副本 | 24/24、0 mismatch、0 violations，exit 0 |
| `kit check` | 最终清单，Node v24.22.3 | 26/26，exit 0，0 子进程 |
| 新增定向断言 | T14 扩充，固定业务矩阵数量不变；`completeAndRecordResponse` 由内存 `EventEmitter` 驱动 | 含在自检 14/14 exit 0：根 importer 绑定、非根同形锁拒绝、ESM load 成功后记录、ping 合法/无关帧拒绝、缺终态拒收、实际 `finish` 记时、`end()` 后提前 `close` 记时、伪造未结束证据拒绝 |
| 停机门纯函数自检 | bundled Node v24.22.3 `--permission --allow-fs-read=<guest> --allow-fs-read=<evidence>` | `evidence/runtime-safety-selftest.json`：10/10，exit 0；`realDshLaunched=false` |
| T11/T12 合成编排 | 上述套件内存页面/VFS | 含在自检中均通过；不等于真实浏览器或真实 DSH |
| receiver 物理宿主回环 probe | Node 宿主进程访问动态 `127.0.0.1`；**越出任务书来宾范围，不计验收** | 早先观察到 HTTP 200/客户端提前断开后清理，exit 0；临时进程和目录已清理。不能替代禁网来宾验证，也不是本轮新增事件断言的证据 |
| 真实 WSB2 基础 smoke | `python -I -B wsb-env.py smoke --archive runs/smoke-1` | 外层 exit 3，cleanup status `needs-confirmation-client-running`；来宾 `verify.ok=true`，独立复判 exit 0；SandboxClient 后续自然归零，按确切 runId cleanup exit 0。无 runtime/DSH/Edge |

回归定位备注：受限 Node 曾从 `evidence/` 的外层脚本副本启动并以 `ERR_ACCESS_DENIED` exit 1 结束；脚本自身的相对 kit 路径指向不存在的外层 kit，不是产品失败。改用 `notifier/evidence/` 的既有可运行副本后，18/24 均以实际 exit 0 完成。没有改动冻结对照定义或放宽权限断言。

## 本机基础 smoke 凭据

- `host.json`：runId `50d9c9754d16a314a4b67b92deddc78d`，challenge 为本批随机值；实际 `.wsb` `4096 MiB`，配套 scratch/input/output 均为本场随机独占目录。
- 外层结果：launcher PID `12212`、launcher exit `0`、`bootSeconds=10.88`、`elapsedToResultSeconds=18.94`、`elapsedTotalSeconds=118.06`。等待上限后 `WindowsSandboxClient` PID `15244` 仍存活，因此 `automaticCleanup=false`、`cleanupStatus=needs-confirmation-client-running`，命令 exit `3`。
- 两次来宾隔离快照：同一 runId，`ok=true`，动态 Loopback ifIndex `200`；无非回环活动接口/地址/网关/隧道/转发，WinHTTP direct，代理/注册表 DNS 数目 0；双源 DNS 仅 `fec0:0:0:ffff::1..3`，无到该组三地址路径。精确分类 `site-local-trio-no-route`，`legacyR15a4Compatible=false`。
- 32 MiB payload：`33554432 B`，SHA-256 `578cb2b8950963cfb1ffed28840baefae6e8f063b2b299e99745b1e930c2a71b`；来宾写出文件与回传内容由 launcher `verify` 重算一致。
- 收尾：客户端随后自然归零；指定 `cleanup <WORKSPACE/R15WSB2-8ci8211q> --run-id 50d9c9754d16a314a4b67b92deddc78d` 真实 exit `0`，scratch 目录不存在、`WindowsSandbox*` 进程 0。GUI 只读观察失败，未操作任何弹窗。

## 副本内改动摘要

- CDP 对 `/plugins/??...&rev=...` 组合资源解析有序 client.js 包路径及 rev；资源分类需要 JavaScript MIME。加载审核只接受 SHA-256 与 Notifier client entry 同时对应的实收资源，不再退回“第一个候选资源”。
- 设置保存正控补充保存后的 effective 回读与唯一目标卡前置检查；手刷刷新记录点击、页面 GET 与 DOM 快照；观察循环异常及时中止。这些仍是候选工具代码，未在真实浏览器验证。
- 多会话续跑标记未在 B 页面可见时立即抛出，A 拒绝/独立 allow 均不继续；跨项复核 A 的动作计数。
- SSE 判据剔除协议 ping 后比较业务帧，仍拒绝无关业务帧。
- profile install lock binding 限定本次官方安装实际工作目录 importer（`.`），非根 workspace importer 的同形声明不能满足门控。官方 CLI ESM load hook 改为只有 `nextLoad` 成功返回后才写真实加载记录。
- 接收器改为在真实响应 `finish` 后记录 `responded`，用它的事件时刻而非发送前或等待结束时刻计算 elapsed；`terminalEvidence` 绑定已结束证据。若 `end()` 已调用但客户端在 `finish` 前断开，只要 `writableFinished=false` 就用实际 `close` 时刻记提前断开；没有实际关闭/结束事件时只记 `response-terminal-unobserved`，由判据拒收，绝不以等待结束时间代填。
- 接收器正常完成/提前断开的实际事件适配由同一 `lib/webhook-lifecycle.cjs` 函数供 fixture 调用；内存 EventEmitter 定向断言验证事件和时钟边界，不进行真实网络或浏览器验证。
- `readStrictManifest` 加严归档复判的普通文件、根边界、重复项、链接/硬链、容量、摘要及额外项检查；新增只读 `audit-results` CLI 路径。

这些代码改动均位于 `notifier/kit` 新副本，**尚未构成独立送审合格结论**。原 R15A.4 与 WSB1 输入保持只读。

## 交接与限制

本批含一个真实 Sandbox 基础 smoke，但不含真实 Edge 截图、真实 rc.4 页面前后 DOM、DSH 空载运行/安全正常释放/二启证明。没有发外网探测，没有真实凭据、模型请求、插件安装或消息/审批/通知投递。`evidence/selftest-final.json` 与其原始输出、`evidence/fixed-replay-summary.json` 是受限离线结果；`evidence/receiver-loopback-e2e.json` 仅证早先本机回环偏差，不计验收。交接档按工作空间规则增量记录；主控独立审核前停止，不开始 R15B、不关 #20、不进 R16。
