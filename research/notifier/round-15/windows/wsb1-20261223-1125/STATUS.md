# R15-WSB1 分层状态表（2026-12-23）

批次：`research/notifier/round-15/windows/wsb1-20261223-1125`
范围：Windows 沙盒离线基础设施与空载冒烟（零 Hub 业务插件、未执行 R15B、未进入 R16）。

| 层级 | 状态 | 关键证据与备注 |
| --- | --- | --- |
| 宿主只读预检 | PASS | Win11 专业版 `10.0.26300.10253`，`Containers-DisposableClientVM=1`，`HypervisorPresent=true`，无待重启，可用内存 `15.8–16.45 GB`，D 盘可用 `3232.57 GB`（`evidence/host-check.json`，`exit 0`） |
| 门控负例自检 | PASS | 15/15 通过（`evidence/selftest.json`，`exit 0`）；含错哈希、缺隔离、开网络、可写输入、嵌套映射、旧 runId、意外输出文件、外部 DNS、未授权插件、敏感路径、忙碌客户端拒清、占位符配置；另有 `verify` 对 `runtime-1`/`runtime-2` 失败归档正确 `exit 1` |
| 基础沙盒与全新重置 | PASS | `smoke-2`、`smoke-3`、`runtime-3` 均独立全新实例；`smoke-3` 与 `runtime-3` 实测 `previousSentinelAbsent=true`，证实来宾状态重置 |
| 隔离硬前置（环境层） | PASS（不兼容旧 A.4 判据） | 初次、二启前、收尾均验证仅动态回环接口（实测 `ifIndex=200`）、无非回环地址/网关/隧道/代理/转发、WinHTTP 直连；双源 DNS 一致为 `fec0:0:0:ffff::1..3` 且无路由（`site-local-trio-no-route`），明确标注 `legacyR15a4Compatible=false` |
| 映射与传输 | PASS | `C:\WSBInput` 试写被 `UnauthorizedAccessException` 拒绝且宿主复核输入未变；IPv4/IPv6 回环 TCP 双栈收发独有字节通过；32 MiB 读/写 `45/30`、`43/34 ms`，`dsh-runtime.zip`（1.12 GB / 2,294 文件）拷贝 `1,295 ms`、校验解压 `4,881 ms` |
| 离线工具链 | PASS | 来宾核验 5 个关键二进制 SHA-256 全匹配；`node v24.22.3`、`pnpm 11.28.5`、`dsh 0.3.0-rc.4`、`host-node v26.15.0` 全 `exit 0`；纯合成零依赖无脚本 `pnpm add --offline --ignore-scripts` `exit 0`（`1,180 ms`） |
| 真实 Edge 浏览器 | PASS | 使用来宾自带 Edge（保留浏览器沙箱，无 `--no-sandbox`），CDP 仅 `127.0.0.1`；纯回环页面 nonce、真实鼠标点击、服务器实收 1 次、0 错误/0 异常/0 非回环请求、优雅退出、端口释放 |
| DSH `0.3.0-rc.4` 空载 Web 首启 | PASS | `runtime-3` 首启 `3,332 ms` 就绪、仅监听 `127.0.0.1`、无令牌根 `401`；Edge 认证加载 `DeepSeek Harness`、`hasDshBoot=true`、HTML 及 10 个 JS 均 `200`、0 错误/0 非回环请求/0 外部域名尝试；优雅退出、端口释放 |
| DSH `0.3.0-rc.4` 同来宾二启 | PASS | 二启前隔离复核 `exit 0`；二启 `3,327 ms` 就绪，Edge 加载与首启一致（`200`、0 错误、0 外部尝试），优雅退出、端口释放、来宾残留进程 `[]` |
| 清场（外层自动 vs 复核） | PARTIAL（需确认/非自动） | 所有成功场次 `wsb-env.py` 在 `shutdownWait`（45s/90s）结束时仍观测到 `WindowsSandbox*` 客户端驻留，均如实返回 `exit 3`（`needs-confirmation-client-running`）；待进程归零后 `cleanup` 全 `exit 0`，终检 `wsb_running=0`、`scratch_left=0` |
| 无人值守自动退出 | UNVERIFIABLE / NOT-PASSED | 未能证明本机 Windows Sandbox 客户端可在无人工确认下自动完全退出（与基准 `third` 一致） |
| Notifier/Hub 业务验收 | NOT-RUN（本轮范围外） | R14 冻结、R15B 仍 `BLOCKED-ISOLATION`（未授权）、#20 未关、R16 未动 |
