# 第十五轮执行状态（r15n-20261222-001255）

- 总体判定：**`BLOCKED-ISOLATION`**（前置仅回环隔离门控未通过，禁止启动宿主“先试试看”）
- 执行日期：2026-12-22
- 身份：独立 QA 验收者（未改代码、未构建、未打包、未向下委派）
- 独立验收工作树：`WORKSPACE/dsh-plugin-hub\worktrees\r15-notifier-qa`（detached HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，干净，仅作隔离操作位置，未打补丁/未装依赖/未构建）
- 身份与冻结包核验：**PASS**（`R14 SHA256SUMS.txt` `685ecaed…` `87/87` 复算通过、`oob=0`/`dup=0`；`r14-notifier-b3` `83 M + 12` 未跟踪/`staged=0`/临时索引 tree `9da97e68…`；单包 `413,808 B`/`d4a0357c…`/`172` 成员/`lib/client.js=c7f0e845…`/`lib/index.js=39ebc3b8…`）
- 仅回环隔离门控：**`BLOCKED-ISOLATION`**（见 `evidence/isolation-preflight-readonly.txt`）
  1. 活动外网接口：`WLAN`（IPv4/IPv6 默认路由与 DNS）、`Clash Plus` Meta Tunnel（TUN 模式，IPv4/IPv6 metric-0 默认路由与 TUN DNS，不受代理环境变量控制）、`private-network`。
  2. Windows 防火墙三配置均 `Enabled=True`，但默认策略均为 **`BlockInbound,AllowOutbound`**（非默认拒绝出站）。
  3. 系统全部 3 条启用的出站 Block 规则均仅限定 `LocalUser=CodexSandboxOffline`（`S-1-5-21-3283867574-511119842-1940552326-1003`），不覆盖当前非管理员用户 `local-user`（`...-1001`），且同时拦截回环 TCP/UDP。
  4. 无现成 Windows 隔离环境：`docker` 不存在、`WindowsSandbox.exe`/`WindowsSandboxClient.exe` 不存在、`vmms` 服务不存在、`AppIDSvc` 停止；`wsl`（`Ubuntu-26.04`）为 Linux 而非 Windows 原生 `0.3.0-rc.4`。
  5. 当前父进程环境存在 `DEEPSEEK_API_KEY`、`CUSTOM_API_KEY`（未读取值）；已完成 R12 HTTP 401 静态溯源（`evidence/r12-http401-static-trace.md`）。
- 未启动项：DSH CLI、安装器、宿主、浏览器、本地模型替身、回环 Webhook 接收器均未启动；未发公网探测；未改防火墙/网卡/hosts/注册表/代理/沙箱/ACL；未申请提权。
- #20 与 Notifier 阶段收尾建议：**暂不技术关闭 #20，暂不结束 Notifier 本轮业务验收**。需先提供可证实的 Windows 仅回环隔离环境（最小解阻方案见 `REPORT.md` §5），再重新派发本单包实测。
- 清场：本批未启动任何进程或端口、未创建临时 runtime 目录；`main`、`r14-notifier-b3` 及历史归档均未修改。
