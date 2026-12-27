# R15-WSB1 执行报告：可复用 Windows 沙盒离线测试基础环境

- 执行日期：2026-12-23
- 批次目录：`WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\wsb1-20261223-1125`
- 依据任务书：`WORKSPACE/dsh-plugin-hub\handoff\38-windows-sandbox-environment.txt`
- 只读基准：`WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\wsb-20261223-1100`（`SHA256SUMS.txt` = `36f30a2c7729232db740b0ab25171755cd3aee788299f3c917124cc4f5ebe966`，独立核对 21/21 通过，无越界/重名/链接/额外文件）

## 1. 结论摘要

已在物理宿主机零系统改动、仓库与旧证据全只读的前提下，建成并通过端到端实测验证的 **Windows 沙盒离线测试基础环境**：

- **可复用**：单入口 `wsb-env.py`（`check` / `selftest` / `smoke` / `runtime` / `verify` / `cleanup`），配置与脚本分离，预留但默认硬拒绝的插件接口契约。
- **环境层通过**：基础沙盒（两次独立 `smoke` 证实全新重置）、隔离硬前置（初查/二启前/收尾三次核验）、只读输入拒绝与双栈回环传输、离线工具链（Node `24.22.3`、`26.15.0`、pnpm `11.28.5`、`dsh 0.3.0-rc.4` 与纯合成离线安装）、真实 Edge（保留浏览器沙箱，无 `--no-sandbox`）纯回环点击、真实 DSH `0.3.0-rc.4` 空载 Web 首启与同来宾二启全部通过独立 `verify`（`exit 0`）。
- **未达成 / 保留边界**：
  1. **无人值守自动退出未通过**：`smoke-2`、`smoke-3`、`runtime-3` 在 `shutdownWait`（45s/90s）结束后仍检出 `WindowsSandbox*` 进程，外层如实返回 `exit 3`（`needs-confirmation-client-running`）。虽然在后台命令收尾后复查进程归零（可能受任务作业对象收尾影响，而非已确认的人工点击关机弹窗），但**不能声称无人值守自动退出已通过**。
  2. **与旧 A.4 门禁不兼容**：来宾双源 DNS 一致列 `fec0:0:0:ffff::1`、`::2`、`::3`（绑定回环 `ifIndex=200`，路由表无可达路径）。环境层单列为 `site-local-trio-no-route`；未修改旧 A.4 门禁。
  3. **技能提示说明**：当前会话可用技能列表中不含 `dsh-doc` / `computer-use`；本轮未做桌面 GUI 自动化点击，直接从 `app.asar` 与历史记录核对 CLI 布局并全靠命令行/CDP 实测完成。
  4. **未开展业务验收**：未安装/测试任何 Hub 插件，未修 Notifier/A.4，未运行 R15B，未触碰 R16。

## 2. 环境与源码只读核验

- `main`：`952447f9eda5ad6f388d12484fc1238dfe413d06`，`## main...origin/main`，干净。
- `worktrees/r15-notifier-qa`：`952447f9eda5ad6f388d12484fc1238dfe413d06`，detached，干净。
- 宿主：`Microsoft Windows 11 专业版 10.0.26300.10253`，`Containers-DisposableClientVM=1`，`HypervisorPresent=true`，无 CBS/WU 待重启，可用内存 `15.8–16.45 GB`，D 盘可用 `3232.57 GB`，启动器 `C:\Windows\System32\WindowsSandbox.exe` 存在。
- 冻结输入未变：
  - R14 原包 `wingsky-1-dsh-notifier-0.2.13.tgz`：`d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`（MATCH）
  - 基准 `wsb-20261223-1100\SHA256SUMS.txt`：`36f30a2c7729232db740b0ab25171755cd3aee788299f3c917124cc4f5ebe966`（MATCH）
  - A.4 主控复核脚本 `r15a4-lead.cjs`：`83163486d946f49653b3ba5d9bbfbb6abc9d8f9da9a648ad3ba43fb1dc9d1069`（MATCH）

## 3. 全场次执行记录与问题定位

| 场次 | 模式 | 结果 / 退出码 | 引导 / 至 result / 总计 | 关键发现与处置 |
| --- | --- | --- | --- | --- |
| `check` | 只读预检 | PASS / `0` | — | 初次因 Python 默认 GBK 解码中文 OS 名失败；修复为 UTF-8 解码与 `[Console]::OutputEncoding=UTF8` 后 `exit 0` |
| `selftest` | 纯数据负例 | PASS / `0` | — | `15/15` 全通过（`evidence/selftest.json`） |
| `smoke-1` | 4096 MiB | 中止（脚本缺陷） | 180s 无 `started.json` | 根因：`bootstrap.ps1` 用 `. (Join-Path ...)` dot-source 且 `runtime-driver.mjs` 用 `-File`，被来宾默认 `Restricted` 执行策略拦截。修复：先核 `probe-lib.ps1` SHA-256 再经 `scriptblock::Create` 加载（不改执行策略）；同时修复 `cleanup_scratch` `os.walk(topdown=False)` 对已删目录 `lstat` 的错误。已停止归属 PID `5752`/`27408` 并清理临时目录（`exit 0`），留证 `runs/smoke-1/ABORT-NOTE.json` |
| `smoke-2` | 4096 MiB | 来宾 PASS / `verify 0` / 外层 `3` | `10.52s / 18.23s / 69.15s` | 32 MiB 读/写 `45/30 ms`；`site-local-trio-no-route`；45s 后客户端仍在，外层 `exit 3`；后复查进程归零并 `cleanup exit 0` |
| `smoke-3` | 4096 MiB | 来宾 PASS / `verify 0` / 外层 `3` | `9.12s / 17.18s / 115.79s` | 携 `--prev-sentinel-id` 验证 `previousAbsent=true`；32 MiB 读/写 `52/29 ms`；90s 后客户端仍在，外层 `exit 3`；后复查进程归零并 `cleanup exit 0` |
| `runtime-1` | 8192 MiB | 二启前拦停 / `verify 1` / 外层 `3` | `10.17s / 99.57s / 215.55s` | 工具链、合成 pnpm、Edge 纯回环与 DSH 首启全通过；二启前复查因精简子环境缺 `USERNAME`/`USERPROFILE` 及 PowerShell 重定向管道默认 `gb2312` 致 `netsh winhttp` 中文乱码误拒。修复：`probe-lib.ps1` 改为校验真实 Windows 令牌（仅落脱敏布尔 `tokenMatchesWdag`）并在调用 `netsh` 前后临时设 `OutputEncoding=UTF8` |
| `runtime-2` | 8192 MiB | 断言拦停 / `verify 1` / 外层 `3` | `9.47s / 144.79s / 259.99s` | `pre-second-launch` 隔离复查 `ok=true`（`exit 0`），证实探针修复生效；但 `waitFor` 在 `stdout` 刷出 `[redacted]` 前即因端口收到无令牌 `401` 提前退出，导致 Edge 无令牌导航收到 `401/404`。修复：`runtime-driver.mjs` 改为严格等待 `tokenUrl` 出现后再核对未认证 `401` 并用认证 URL 导航 |
| `runtime-3` | 8192 MiB | **来宾全 PASS / `verify 0` / 外层 `3`** | `10.17s / 160.54s / 275.50s` | **端到端全绿**：`previousAbsent=true`、5 关键二进制 SHA-256 全匹配、工具链全 `exit 0`、合成 pnpm `1,180 ms`、Edge 纯回环 `12,916 ms`（无 `--no-sandbox`）、DSH 首启 `3,332 ms` + Edge `12,833 ms`、二启前隔离 `exit 0`、DSH 二启 `3,327 ms` + Edge `12,767 ms`、来宾残留进程 `[]`、`network-final.json ok=true`；90s 后宿主客户端仍驻留故外层如实 `exit 3`，后复查归零并 `cleanup exit 0` |

`verify` 负例复核：`verify runs/runtime-1` 退出码 `1`，`verify runs/runtime-2` 退出码 `1`，均准确列出全部失败原因。

## 4. 耗时对比（vs 基准 `wsb-20261223-1100`）

| 指标 | 基准 second / third | R15-WSB1 smoke-2 / smoke-3 / runtime-3 | 备注 |
| --- | --- | --- | --- |
| 引导至 `started.json` | `10.89s / 9.83s` | `10.52s / 9.12s / 10.17s` | 稳定约 9–11s |
| 32 MiB 读（宿主→来宾） | `49 ms / 39 ms` | `45 ms / 52 ms / 43 ms` | 仅作观察，无硬阈值 |
| 32 MiB 写（来宾→宿主） | `49 ms / 35 ms` | `30 ms / 29 ms / 34 ms` | 仅作观察，无硬阈值 |
| `dsh-runtime.zip` 宿主打包 | — | `1,034 ms`（`1,123,675,479 B`，2,294 文件） | `ZIP_STORED`，剔除 `python` |
| 运行时包拷贝至来宾本地 | — | `1,295 ms` | 仅 `runtime-3` |
| 来宾安全解压（`C:\WSBWork\rt`） | — | `4,881 ms` | 逐项校验路径/ADS/重复/符号链接 |
| 合成零依赖离线 `pnpm add` | — | `1,180 ms` | `v11.28.5`，`--offline --ignore-scripts` |
| DSH `0.3.0-rc.4` 空载 Web 启动就绪 | — | 首启 `3,332 ms` / 二启 `3,327 ms` | 仅本地 `127.0.0.1` 动态端口 |

## 5. 给主控的旧 A.4 门禁适配建议（仅建议，未修改旧文件）

在 `r15a4-20261222-113000\kit\lib\live-isolation-probe.cjs:119` 与 `env-and-gate.cjs:492` 中，当前判据要求 DNS 地址集合必须为空，因此会拒绝 Windows Sandbox 禁网状态下默认注入的 `fec0:0:0:ffff::1`、`::2`、`::3`。建议后续经主控审核后，仅在**同时满足以下全部条件**时新增独立分类 `site-local-trio-no-route`：

1. `.NET` 与 `Get-DnsClientServerAddress` 两种系统来源一致且恰好只有这 3 个地址（允许去 `%scopeId` 后归一化比对）。
2. 全机仅存在 1 个 `Loopback` 网卡（动态 `ifIndex`，不硬编码 `1` 或 `200`），无非回环单播、网关、活动适配器或隧道。
3. 注册表 `Tcpip*\Parameters` 及接口下无手工/DHCP DNS；无代理 env/HKCU/PAC；WinHTTP 为直连；IP 转发为 `0`。
4. `ActiveStore` 路由表非空且完整可读，所有路由均绑定该动态回环 `ifIndex`、下一跳为 `0.0.0.0`/`::`，且前缀仅属回环/本地广播/组播白名单——即无任何到达 `fec0::/10` 的路由。

任何其他非回环 DNS、来源不一致、命令出错或存在可达路由时，继续 fail-closed 拒绝。

## 6. 收尾与脱敏核验

- 终检 `WindowsSandbox*` 进程数：`0`。
- 终检 `WORKSPACE/R15WSB1-*` 临时目录数：`0`。
- 敏感信息扫描（`runs/`、`evidence/`）：`0` 命中（无令牌明文、无 `AccountPassword`、无宿主用户名 `local-user`、无 API Key、无机器名）。
- `main` 与 `worktrees/r15-notifier-qa` 均干净未动。
- `SHA256SUMS.txt` 见批次根目录（自身哈希在最终回复与交接档另报）。

## 7. 下一步建议与停止线

本轮至此停止。后续由主控独立复核本批次：

1. 确认环境层可否作为后续插件专项的共用基座（并明确客户端关机确认属于已知人工/宿主限制，不能标为全自动无人值守）。
2. 另派工具校准任务处理 A.4 主控复核指出的 6 组偏差及 `site-local-trio-no-route` 判据适配。
3. 仅在工具重新独立复核通过且用户另行授权后，再派 R15B 执行 Notifier 业务验收。
