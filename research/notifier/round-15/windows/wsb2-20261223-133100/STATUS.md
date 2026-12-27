# R15-WSB2 + R15A.5 当前状态（2026-12-23）

批次：`research/notifier/round-15/windows/wsb2-20261223-133100`

结论：**部分离线校准完成；真实 WSB2 空载 DSH/Edge 与工具送审目标均未完成，现交主控独立审核。** 已补上“无正常释放凭据就不得二启”的驱动门和接收器实际终态记时；只有受限离线/合成结果，未安装 Hub 包、未运行 R15B、未进入 R16。

| 范围 | 状态 | 观测 |
| --- | --- | --- |
| WSB2 宿主前置 | PASS（只读） | Windows Sandbox 功能 `InstallState=1`、HypervisorPresent=true；场次前空闲，随后完成一场真实基础 smoke。`WindowsSandbox.exe /?` 返回 `0x80071308` 是独立命令观测，不能据此判断 `.wsb` 场次启动失败 |
| WSB2 基础禁网 smoke | PASS（来宾）/ PARTIAL（外层） | 新 `.wsb` 六禁项及双映射经回读；来宾初始/收尾双探针 `ok=true`、WDAG 身份、仅回环、site-local DNS trio 无路由；32 MiB 回传三方哈希一致。`verify smoke-1` exit 0；外层 smoke exit 3，等待结束时 WindowsSandboxClient 仍在 |
| 外层清场与二启 | 部分清场 / 二启未做 | WindowsSandboxClient 后续自然归零；确切 scratch 与 runId 使用本批 cleanup exit 0 清理，最终进程/路径 0。GUI 只读接口失败，未观察到关闭提示，不能断言其是否出现或是否需要人工点击；未二启 |
| DSH/Edge 空载环境 | 未实测 | 没有运行真实 Edge 或 DSH，未获得真实页面、CDP、设置控件、DSH 停机或第二次启动证据 |
| DSH 停机可信度 | BLOCKED / UNVERIFIED（已加离线门） | WSB1 两次 DSH `exitCode=null`；安装包静态读取显示 `interrupt(forceAfterDispose=true)` 仍强制退出，退出码不足以证明官方 disposal 完成。`guest/runtime-driver.mjs` 现仅记录实际 exit/signal，不提供 `completionEvidence`；`runtime-safety.mjs` 因此判定正常释放未证并阻断二启。没有用该离线门替代真实 DSH 验证 |
| 停机门纯函数自检 | PASS（受限离线） | `evidence/runtime-safety-selftest.mjs` 用 Node v24.22.3 `--permission` 只读 guest/evidence，exit 0；10/10，含两正控及 exit null/强清/强制退出/signal/页面失败/isolation drift/端口未释放/无凭据/时间不符反例。`realDshLaunched=false`，没有真实 DSH 正控 |
| A.5 工具副本静态完整性 | PASS | 最终候审 kit `check` exit 0，26/26，bad/oob/dup/link/extra=0；`MANIFEST.sha256` 自摘要 `9f616ce12b346a2c5131f086514c9435b89bde7a58c4b044b75eb1f2d9eaa280`。冻结 R14 tgz `d4a0357c…` 413,808 B、172 成员及双 lib 摘要吻合 |
| A.5 原 14 项自检/定向断言 | PASS（受限离线） | 最终 Node v24.22.3 `--permission`；14/14，exit 0；绑定 R12 历史，`permissionRestricted=true`，`realHostRun=false`。T04/T14 覆盖 importer 绑定、ESM 成功加载、ping/无关帧及 receiver 终态；新增内存事件定向断言验证响应用真实 `finish` 时刻、`end()` 后提前 `close` 用真实关闭时刻、伪造未结束终态证据被拒 |
| 固定 18 项比较 | PASS（合成） | 原 frozen runner 与原对照期望不改；受限 Node/只读新副本及 R12 后 18/18，0 mismatch，exit 0 |
| 固定 24 项复判 | PASS（合成） | 原 replay 与原对照期望不改；受限 Node/只读新副本后 24/24，0 mismatch、0 violations，exit 0 |
| 接收器 probe | 执行偏差，不计验收 | 早先端到端 Node probe 在物理宿主访问 `127.0.0.1`，观察到 HTTP 200/客户端提前断开终态后清理；任务书明确要求在禁网 Sandbox 来宾中做。该结果不能替代来宾验证，也没有用内存定向断言冒充来宾实测 |
| T11/T12 全合成编排 | PASS（受限离线） | Node `--permission` 最终固定自检包含 T11/T12，14/14 exit 0；不代表真实主机/页面执行 |

## 最终验证文件

- `notifier/kit/MANIFEST.sha256`：26 条、自摘要 `9f616ce12b346a2c5131f086514c9435b89bde7a58c4b044b75eb1f2d9eaa280`。
- `evidence/selftest-receiver-final.raw.txt`：最终 kit 的完整受限离线输出；`evidence/selftest-final.json` 为其摘要，14/14、exit 0。
- `evidence/runtime-safety-selftest.json`：10/10、exit 0，纯函数/受限离线，未启动真实 DSH。
- `evidence/fixed-replay-summary.json`：固定 18/24 均 exit 0，均为合成；最终重跑使用 `notifier/evidence/` 下保持原定义的副本。

## 变更边界

只编辑 WSB2 新环境副本、Notifier 工具副本及批次证据，不改 R15A.4、WSB1、产品或正式插件。`config.local.json` 仅将 scratch prefix 改为 `R15WSB2-`；smoke 使用该配置启动一场基础沙盒，不启动 DSH/Edge。未提交、推送、发布或触碰用户 DSH profile。

## 需主控复核的缺口

1. DSH 工具 runtime 仍未实测；启动器 CLI 读到 `0x80071308` 无法说明 GUI 提示内容。没有关闭提示截图或 CUA 只读树，人工确认状态未判定。真实正常释放需要官方可验证完成事件；当前仅驱动 fail-closed，没有造出该证据。
2. WSB2 只完成一次基础 smoke；Edge/DSH 空载页面、设置控件、正常停机和二启未测。来宾未运行新 driver；不能把信号触发、PID 消失、端口空闲或离线纯函数正控称作真实 DSH 清理。
3. A.5 新副本 14/14 与固定 18/18、24/24 均是离线/合成结果；接收器正常完成/提前断开细化已由内存 EventEmitter 定向断言验证，没有新增物理宿主请求，也未在禁网来宾真实页面验证。物理宿主 receiver probe 仍是任务执行偏差。六组问题的真实收集/判定阶段仍待主控复核，工具不是业务送审资格。
4. R15B 原 16 项全部未测。交主控独立审核前停止，不进入 R15B、不关闭 #20、不进入 R16。
