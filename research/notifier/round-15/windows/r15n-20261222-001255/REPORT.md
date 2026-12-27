# DSH Plugin Hub 第十五轮：Windows Notifier 冻结单包独立业务验收报告（`BLOCKED-ISOLATION`）

> **批次**: `r15n-20261222-001255` · **执行日期**: 2026-12-22 · **角色**: 独立 QA 验收者
> **工作树**: `WORKSPACE/dsh-plugin-hub\worktrees\r15-notifier-qa`（detached `952447f9eda5ad6f388d12484fc1238dfe413d06`，干净，仅作隔离操作位置）
> **唯一输入候选**: R14 `ABB3` tree `9da97e682fd1dace8d1806e495689bcb2cbaf188` / 冻结单包 `wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`，SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`）
> **总体判定**: **`BLOCKED-ISOLATION`**（前置硬门控未通过，禁止启动宿主、安装器、浏览器或夹具）

---

## 1. 直接回答主控六问

1. **当前最终安装包是否在真实隔离宿主中正确加载？**
   **BLOCKED（未启动宿主）。** 冻结原包身份与完整性已只读核验通过（`PASS`），但因本机不满足“仅允许本机回环”的硬性前置条件，按任务书要求禁止启动 DSH CLI、安装器或宿主，因此没有真实加载证据。
2. **通知历史自动刷新问题是否已经达到技术关闭条件？**
   **BLOCKED（未验证真实宿主路径）。** 常规四场景、B3-1、B3-2、B3-3a/b 均未在真实 Windows `0.3.0-rc.4` 宿主与真实浏览器中执行。仅凭 R14 离线 9/9 不能在本轮关闭 #20。
3. **审批、提问和多会话隔离是否完成真实业务闭环？**
   **BLOCKED（未执行）。** 会话 A 待审批、B 真实提问与答案精确回传续跑、A 执行计数全程为 0、A 拒绝及独立允许 0→1 均未在本轮执行。
4. **是否存在影响普通用户正常使用的实际产品缺陷？**
   **未发现新增产品缺陷（因为未运行被测产品）。** 本轮阻断属于**测试环境隔离缺口**，不是 Notifier 产品缺陷或 R14 候选回归。
5. **哪些项目仍需本人观察、额外授权或不同环境？**
   - **前置不同环境/授权**：需要具备可证实“默认拒绝非回环出站、仅允许 `127.0.0.1`/`::1` 回环”的 Windows 原生 `0.3.0-rc.4` 测试环境（详见 §5 最小解阻方案）。
   - **明确排除、待另行授权与人工观察**：Windows 真实桌面 toast 实见与 HKCU `AppUserModelId` 注册表写入、`bell`/`chime`/系统提示音扬声器实听、真实外部模型/凭据与公网 Bark/Webhook 外投。
6. **是否建议结束 Notifier 当前阶段的专项维护，转入下一个插件？**
   **否（暂不建议）。** #20 与多会话闭环仍缺真实隔离宿主实证；建议先解决 §5 的仅回环 Windows 测试环境缺口，完成一次冻结单包真实业务验收后再决定关闭 #20 与切换下一插件。

---

## 2. 阶段一：身份与冻结单包核验（`PASS`）

证据：[evidence/identity-and-r14-verification.json](evidence/identity-and-r14-verification.json)（`allIdentityChecksPassed: true`）。

| 核验项 | 期望 | 实测 | 结论 |
| --- | --- | --- | :---: |
| `main` 检出 | 干净，`952447f9eda5ad6f388d12484fc1238dfe413d06` | `HEAD=origin/main=952447f9…`，工作区干净 | PASS |
| `r15-notifier-qa` 工作树 | 自 `origin/main` 建独立 detached | 已建，`--git-common-dir` 指向 `main/.git`，干净无改动 | PASS |
| `R14/SHA256SUMS.txt` | `685ecaed…87b0d`，87 项二进制格式 | `685ecaed…87b0d`，`ok=87 bad=0 oob=0 dup=0` | PASS |
| `r14-notifier-b3` 候选树 | `83 M + 12` 未跟踪、`staged=0`、`9da97e68…` | `83 M + 12` 未跟踪、`staged=0`、临时索引 tree `9da97e68…` | PASS |
| `patches/abb2-to-abb3.patch` | `f00d2524…dc13f` | `15,137 B`，匹配 | PASS |
| `patches/r9-to-abb3.patch` | `9d068e4c…f32b0` | `77,147 B`，匹配 | PASS |
| 冻结单包 `.tgz` | `413,808 B`，`d4a0357c…60e87`，172 成员 | `413,808 B`，`d4a0357c…60e87`，172 成员 | PASS |
| `package/lib/client.js` | `c7f0e845…c7e0f` | `263,178 B`，匹配 | PASS |
| `package/lib/index.js` | `39ebc3b8…f0e4` | `524,680 B`，匹配 | PASS |

注：未修改真实 Git 索引，未在 `r14-notifier-b3`、`main` 或任何历史归档写入文件；`r15-notifier-qa` 未安装依赖、未应用补丁、未构建或打包。

---

## 3. 阶段二：仅回环隔离硬门控核查（`BLOCKED-ISOLATION`）

证据：[evidence/isolation-preflight-readonly.txt](evidence/isolation-preflight-readonly.txt)（纯只读采集，未发公网探测）。

| 检查维度 | 当前现场事实 | 是否满足“仅允许本机回环” |
| --- | --- | :---: |
| 用户与权限 | `hx370-windows\local-user`（SID `…-1001`），`IsAdmin: False` | 无法配置/启用系统级出站策略 |
| 活动网络接口 | `WLAN`（`192.0.2.1` / `2409:8d4c:…`）、`Clash Plus` Meta Tunnel（`198.18.0.1` / `fdfe:dcba:9876::1`）、`private-network`（`192.0.2.1` / `fd7a:115c:…`）、`vEthernet (FSE HostVnic)` | **否**（存在多个活动非回环接口） |
| IPv4 / IPv6 默认路由与 DNS | `Clash Plus` 持有 metric-0 的 IPv4/IPv6 默认路由（`198.18.0.2` / `fdfe:dcba:9876::2`）及 DNS；`WLAN` 同时持有 IPv4/IPv6 默认路由与 DNS | **否** |
| 代理与 TUN 绕过风险 | WinHTTP 为 Direct、WinINET `ProxyEnable=0`，但 `MyClash` / `MyClashCore` / `MyClashHelperService` 运行 **TUN 模式**，清除 `HTTP_PROXY`/`HTTPS_PROXY` 无法阻止外联 | **否** |
| 继承环境变量 | 父进程存在 `DEEPSEEK_API_KEY`、`CUSTOM_API_KEY`（值已脱敏未读取） | 需最小白名单剔除（不足以替代网络隔离） |
| Windows 防火墙默认出站策略 | Domain / Private / Public 三配置 `Enabled=True`，但 `Firewall Policy` 均为 **`BlockInbound,AllowOutbound`** | **否**（默认放行出站） |
| 现有出站 Block 规则 | 系统全部 3 条启用的出站 Block 规则（`codex_sandbox_offline_block_loopback_udp`、`_loopback_tcp`、`_outbound`）的 `LocalUser` 过滤均为 **`CodexSandboxOffline`（SID `…-1003`）**；既不覆盖 `local-user`（`…-1001`），又连回环 TCP/UDP 一并阻止 | **否** |
| 现成隔离环境/虚拟化 | `docker` 不存在、`WindowsSandbox.exe`/`WindowsSandboxClient.exe` 不存在、`vmms` 服务不存在、`AppIDSvc` 停止；`wsl`（`Ubuntu-26.04`，Stopped）为 Linux 而非 Windows 原生 `0.3.0-rc.4` | **否** |

严格遵守停止条件：**未启动任何 DSH CLI、安装器、宿主、浏览器、本地模型替身或回环 Webhook 接收器；未向公网发探测请求；未修改系统防火墙、网卡、hosts、注册表、代理、沙箱或 ACL；未申请提权。**

---

## 4. R12 外部模型列表 HTTP 401 静态溯源

详见 [evidence/r12-http401-static-trace.md](evidence/r12-http401-static-trace.md)。

- R12 的 `slot-old/host-h1.log:2`、`slot-new/host-h1.log:2`、`slot-new/host-h2.log:2` 均打印：
  `[llm-deepseek-api-key] model listing from https://api.deepseek.com/models failed (LlmError: https://api.deepseek.com/models answered HTTP 401); using the bundled catalog`
- 静态定位：`r12n-verify.cjs:176` 使用 `...process.env` 透传了 `DEEPSEEK_API_KEY`，触发官方 `@deepseek-ai/dsh-llm-deepseek-api-key`（`src/config.ts:55`、`src/index.ts:68-71,114-124`）及 `dsh-llm-deepseek`（`src/listing.ts:247,261`）向 `https://api.deepseek.com/models` 发起请求。
- 对照：R11 的 `r11n-run-all.cjs:178-186` 使用最小白名单未透传 `DEEPSEEK_API_KEY`，其三组宿主 stdout/stderr 均无该 401 行。
- 但静态扫描同时确认宿主目录存在 `dsh-host-product-telemetry-otel`、`dsh-session-telemetry-otel` 等模块，因此仅靠白名单仍不能构成“整个进程树无法外联”的硬保证。

---

## 5. 最小解阻方案（交主控/用户裁决）

按优先顺序，提供任一一种经核实的可执行条件后即可复用本轮已核验的 R14 冻结单包与 `r15-notifier-qa` 重跑验收：

1. **方案 A（推荐，最干净）：独立的无外网 Windows 测试环境（VM / 物理测试机 / Windows Sandbox）**
   - 仅保留回环，不配外网网卡/默认路由/TUN，预置 Windows 原生 DSH `0.3.0-rc.4`（或受控离线拷贝）、Node/pnpm、Edge/Chromium 及本批 R14 单包 `d4a0357c…` 与最小离线夹具。
2. **方案 B（最小本机系统级改动，须由管理员本人配置并单独授权）**
   - 新建专用标准本地测试账号（如 `dsh-qa-loopback`），由管理员在 Windows 防火墙为该 SID 配置两条显式规则：放行 `127.0.0.0/8` 与 `::1/128`，**阻止其余全部 IPv4/IPv6（含 `198.18.0.0/15` TUN 与 `192.0.2.1/10` private-network）出站 TCP/UDP/ICMP**（注意不可直接复用现有 `CodexSandboxOffline` 规则，因为它连回环也阻止）。
   - 同时确认 `Clash Plus` / `MyClashHelperService` 不会绕过该用户的 WFP/防火墙出站阻断（若 TUN 在驱动层先接管，则须停用 TUN 或改走方案 A）。
   - 验收脚本仍须使用最小环境变量白名单（剥离 `DEEPSEEK_API_KEY`/`CUSTOM_API_KEY` 等）。

（不建议以“只靠最小 env 白名单 + 临时 `DSH_HOME` + 浏览器拦截”绕过本硬前置。）

---

## 6. 逐条验收矩阵摘要

完整逐条明细见 [matrix.tsv](matrix.tsv) 与 [matrix-summary.json](matrix-summary.json)：

- **PASS**：6 项（`ID-01`–`ID-05` 身份与冻结单包核验，`ISO-02` R12 HTTP 401 静态溯源）
- **BLOCKED**：17 项（`ISO-01` 前置硬门控，及受其阻断的 `INST-01`、`HIST-01`–`04`、`B3-01`–`03b`、`CFG-01`、`MULTI-01`–`05`、`RST-01`）
- **UNVERIFIABLE**：3 项（明确排除项：`EXCL-01` 真实桌面 toast/HKCU、`EXCL-02` 扬声器实听、`EXCL-03` 真实外部模型/凭据/外投）

---

## 7. 清场、工作树与停点

详见 [evidence/cleanup-and-worktree-check.json](evidence/cleanup-and-worktree-check.json)：

- 本批启动进程数：`0`；开启端口数：`0`；临时运行时目录：`0`。
- `main` 保持干净（`952447f9…`）；`r14-notifier-b3` 保持 `83 M + 12` 未跟踪、`staged=0`、`ABB3 = 9da97e68…` 未动；`r15-notifier-qa` 保持干净 detached `952447f9…`。
- 已止步并交回主控裁决。未提交、推送、合并、发布、改线上 Issue 或向下委派。
