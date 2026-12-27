# 第九轮双平台最终验收报告（Windows + Linux × rc.3 / rc.4）

日期：2026-12-21（Asia/Shanghai）  
批次：Linux `r9l-20261221-0612`（lab-host） · Windows `r9-20261221-0519`  
唯一源码候选：Git tree `058cb058f0258bce7c1da715727a9d668501283b`（非 commit；原始 `main` `952447f9eda5ad6f388d12484fc1238dfe413d06` 干净只读；`worktrees/r9-min` `75 M + 12 未跟踪` 只读未触碰）  
唯一产品输入：原始五包 `0.2.13`（`SHA256SUMS` 自身 SHA-256 `fbc87c8533b6fb548ca659b093131593ed85a0a3ea074a3f125edb5023697285`，共 `494` 成员文件，零重打包、零公开同名包回退）  
总判定：**定向运行契约四组合全部实测通过（`010`/`030`/`050`/`070` 均 `exit 0`）；正式合并、双 RC 正式支持及正式发行仍为 `NO-GO`。**

## 1. 五包与冻结锚点

| 项目 | 值 |
|---|---|
| `@wingsky-1/dsh-mcp-manager` `0.2.13` | `332628 B` / `141` 成员 / `1887b447…` / `engines.dsh: >=0.3.0-rc.3` |
| `@wingsky-1/dsh-notifier` `0.2.13` | `411607 B` / `172` 成员 / `a6cffc97…` / `engines.dsh: >=0.3.0-rc.3` |
| `@wingsky-1/dsh-plugins-all` `0.2.13` | `7007 B` / `8` 成员 / `af6f5624…` / 聚合包（无新增 `engines.dsh`） |
| `@wingsky-1/dsh-provider-usage` `0.2.13` | `426615 B` / `138` 成员 / `7ae5770a…` / `engines.dsh: >=0.3.0-rc.3` |
| `@wingsky-1/dsh-verify-isolated` `0.2.13` | `101439 B` / `35` 成员 / `11db55dc…` / `engines.dsh: >=0.3.0-rc.3` |
| `verify-isolated.mjs` / `SKILL.md` | `2b03afd4eb2429c6dc75420f83e4f9dcbe9a9b9c858edb29bfa894e6fa86f045` / `b2e02b69fc0d0ef26b01a4c374b12af48c6070c1cc1842a19d4fadb8d23c04b1` |
| Linux 冻结清单 `control/manifest.json` | `3,830 B` / `f8d48b9f0a6668f12f776f38e9910a4e6524ffe740940e604bbdd33ad0b5cdfd`（`16` 受控项，同步 `18` 文件） |
| 复用旧镜像（`pull_policy: never`） | `dshhub-linux-ci:r8l-20261220-0229`（`sha256:9447cd10950f96de8e3108ec5d0be5b1ede2e485d00ae81a4a2a78272c3cd023`） |
| 旧批次未动复核 | `r8l` `6386150f…`、`r8l-resume` `c284f509…`、`r6l` `cdb21b48…` 全部一致 |

## 2. Linux 执行链与隔离验证

- **前置核查**：使用第八轮已记录入口 `-i ~/.ssh/id_ed25519_lab-host -o IdentitiesOnly=yes`（`BatchMode=yes`、`StrictHostKeyChecking=yes`）直连 `lab-host`，非 `sudo` 预检 `exit 0`（[lab-host-readonly-preflight-20261221.txt](audit/ssh/lab-host-readonly-preflight-20261221.txt)、[extra](audit/ssh/lab-host-readonly-preflight-extra-20261221.txt)）；用户本人只读 `sudo` Docker 核查通过（[sudo-docker-readonly-check-20261221.txt](audit/ssh/sudo-docker-readonly-check-20261221.txt)：`active`、`/vol2/docker` `22G` 可用、镜像完整 ID 吻合、两旧 `r8l` 容器均为 `Exited`、零 `r9l` 冲突）。
- **定向同步与复算**：上传 `18` 文件允许列表 tar（`1,483,919 B` 净荷），远端全量复算 `REMOTE_VERIFY_EXIT=0`（[remote-verify-20261221.txt](audit/sync/remote-verify-20261221.txt)：`18/18`、`SHA256SUMS` 5/5、`jobs-manifest.sha256` 4/4、Debian `bash -n` 4/4、Python AST、`compose config --quiet`、权限及旧批锚点全过）。
- **容器隔离实证**（[sudo-docker-start-20261221.txt](audit/ssh/sudo-docker-start-20261221.txt) / [reports/runner-env.txt](reports/runner-env.txt)）：`running`、`1000:1001`、`network_mode: none`、`/proc/net/route` 零非回环路由、`read_only: true`、`capDrop=[ALL]`、`CapEff=0`、`NoNewPrivs=1`、`Seccomp=2`、`2 CPU`/`3 GiB`/`512 PID`；挂载仅本批 `input:ro`/`work`/`reports` 及 `r8l` `prepare.ok:ro`/`hosts:ro`，无旧 `artifacts`/`trees`/`reports` 遮挡，无 Docker socket 或宿主端口。
- **串行作业退出码与耗时**（[reports/results.tsv](reports/results.tsv) / [reports/070-round9-linux-summary.json](reports/070-round9-linux-summary.json)）：
  - `010-env-isolation-audit`：`exit 0`（`2s`，`Node v24.22.3`、`pnpm 11.28.5`、`cordis 4.2.1`、双宿主与 `web-app`/`session-controller` 吻合、`494` 归档成员核验通过、`legacyRc4Exit2Unset=true`）
  - `030-rc3-all-lifecycle-and-contracts`：`exit 0`（`19s`，`h1`/`h2`/`verify` 全过）
  - `050-rc4-all-lifecycle-and-contracts`：`exit 0`（`20s`，`h1`/`h2`/`verify` 全过）
  - `070-round9-linux-summary`：`exit 0`（`0s`，`envOk=true`、`rc3Ok=true`、`rc4Ok=true`、`errors=[]`）
- **脱敏与回读**：从 lab-host 拉回全部 `70` 份报告文件，与远端 SHA-256 逐文件一致（[audit/sync/remote-reports.sha256](audit/sync/remote-reports.sha256)）；远端与本地双端正则扫描（假密钥、URL `[redacted]`、`dsh-auth-*` Cookie、`Bearer`、`sk-`）均为 **`0` 命中**；Verify 日志令牌在落盘前已脱敏为 `[REDACTED_TOKEN]`。
- **优雅停机状态**：队列 `pending=0`/`running=0`/`failed=0`/`done=4` 后投递 `STOP` 哨兵；`runner.stopped` 记录 `stopped_at=2026-12-21T05:19:09Z`、`reason=STOP`，`runner.ready` 已移除；`ps` 无 CI 残留（仅宿主机自带 lab-host `Harness 0.2.2-rc.5`，未触碰）。用户已以只读 `sudo docker ps -a` 复核 Docker daemon 层容器状态（[sudo-docker-post-stop-20261221.txt](audit/ssh/sudo-docker-post-stop-20261221.txt)）：`dshhub-linux-ci-r9l-20261221-0612-runner` 为 **`Exited (0)`**，两个旧 `r8l` 容器仍为 `Exited (143)` / `Exited (255)`。

## 3. Windows + Linux × rc.3 / rc.4 四组合完整对照矩阵

Windows 数据引自 [r9-20261221-0519/REPORT.md](../../r9-20261221-0519/REPORT.md)（归档已复核）；Linux 数据引自 [reports/030-r9l-rc3-all.json](reports/030-r9l-rc3-all.json)、[reports/050-r9l-rc4-all.json](reports/050-r9l-rc4-all.json) 与 [reports/070-round9-linux-summary.json](reports/070-round9-linux-summary.json)。

| 验收维度 | Windows rc.3 | Windows rc.4 | Linux rc.3 | Linux rc.4 |
|---|---|---|---|---|
| 宿主与工具 | 官方 `0.3.0-rc.3` / pnpm `11.28.5` | 官方桌面 asar `0.3.0-rc.4` / pnpm `11.28.5` | `0.3.0-rc.3` / `cordis 4.2.1` / Node `v24.22.3` / pnpm `11.28.5` | `0.3.0-rc.4` / `cordis 4.2.1` / Node `v24.22.3` / pnpm `11.28.5` |
| 离线聚合安装 | `exit 0`、`+5`、`下载 0` | `exit 0`、`+5`、`下载 0` | `init=0` / `add=0`、独立 store 在槽内 | `init=0` / `add=0`、独立 store 在槽内 |
| 锁 SRI / `494` 成员 | 5/5 SRI、`494/494` | 5/5 SRI、`494/494` | 5/5 SRI、`494/494`（锁 `d3815963…`） | 5/5 SRI、`494/494`（锁 `d3815963…` 同哈希） |
| 默认安装 → Web 装配 | `[base, All]` → 插入同版 `web-app` | `[base, All]` → 插入同版 `web-app` | `[base, All]` → `[base, web-app, All]`（仅隔离副本） | `[base, All]` → `[base, web-app, All]`（仅隔离副本） |
| 初启 / 同槽重启 `skills/list` | 均 HTTP `200`、Verify 唯一 `modelInvocable`、摘要一致 | 均 HTTP `200`、Verify 唯一 `modelInvocable`、摘要一致 | 均真实 `session/create` + RPC `skills/list` `200`（`totalSkills=4`、Verify 唯一、`modelInvocable=true`、非软链、路径与 SHA 吻合） | 同左（`totalSkills=4`、Verify 唯一、`modelInvocable=true`、非软链、路径与 SHA 吻合） |
| 初启 / 重启退出与端口 | 主动 SIGTERM，端口/浏览器调试端口关闭 | 主动 SIGTERM，端口/浏览器调试端口关闭 | `h1` `3605ms`/端口 `43707`、`h2` `3259ms`/端口 `45203`，均 `exitCode=0`、`forcedKill=false`、`portClosed=true` | `h1` `4074ms`/端口 `45649`、`h2` `3232ms`/端口 `42039`，均 `exitCode=0`、`forcedKill=false`、`portClosed=true` |
| Notifier `health` / `config` | `200`、`ok:true` | `200`、`ok:true` | `h1`/`h2` 均 `200`、`ok:true`、`platform:"linux"`、`config` `200` | `h1`/`h2` 均 `200`、`ok:true`、`platform:"linux"`、`config` `200` |
| MCP `health` / `servers` | `200`、`ok:true` | `200`、`ok:true` | `h1`/`h2` 均 `200`、`ok:true`（`0/0/0`）、`servers` `200` | `h1`/`h2` 均 `200`、`ok:true`（`0/0/0`）、`servers` `200` |
| Usage `health` / `stats` 与保留键 | `200`、`ok:true`（无凭据） | `200`、`ok:true`（无凭据） | `health` `200`/`ok:true`（`adapterCount=3`、`errorCount=1`¹）、`stats` `200`（`no-api-key`）；`inspect` 拒 `422`（含“对象原型保留名”）、`select` 拒 `400`；own `__proto__` 与 `synthetic-keep` 保留、假密钥 `0` 命中 | 同左（`health` `200`/`ok:true`、`errorCount=1`¹、`stats` `200` `no-api-key`、保留键拒绝与 own 数据保留全过、假密钥 `0` 命中） |
| Verify 正常路径 | `exit 0`、`ready=true`、`ok=true`、`cleanup=done`（端口 `5438`、无残留） | `exit 0`、`ready=true`、`ok=true`、`cleanup=done`（端口 `7748`、无残留） | `exit 0`、`ready=true`、`ok=true`、`cleanup=done`（端口 `35289`、`pid=760`、`dshHomeExists=false`、`tempLeft=0`、哨兵不变） | `exit 0`、`ready=true`、`ok=true`、`cleanup=done`（端口 `45171`、`pid=1093`、`dshHomeExists=false`、`tempLeft=0`、哨兵不变） |
| Verify `provider-usage` 探针 | `skip`（`exitCode=0`，无凭据） | `skip`（`exitCode=0`，无凭据） | `skip`（`exitCode=0`，无凭据） | `skip`（`exitCode=0`，无凭据） |
| Verify 受控失败（不存在路径） | `exit 1`（`add` 失败、无残留、哨兵不变） | `exit 1`（`add` 失败、无残留、哨兵不变） | `exit 1`（`add` 失败、`tempLeft=0`、哨兵不变） | `exit 1`（`add` 失败、`tempLeft=0`、哨兵不变） |
| Verify 低版本 / 非法版本拒绝 | 20×4 官方与 Verify 矩阵一致 | 20×4 官方与 Verify 矩阵一致 | `0.3.0-rc.2` 与 `not-a-version` 均 `exit 2`、`tempLeft=0` | `0.3.0-rc.2` 与 `not-a-version` 均 `exit 2`、`tempLeft=0` |
| 内测声明提取 warning | 出现（非阻塞） | 出现（非阻塞） | 出现（非阻塞） | 出现（非阻塞） |
| 真实浏览器 / 真实凭据 / 真实投递 | 页面渲染已测；审批点击与真实凭据未测 | 页面渲染已测；审批点击与真实凭据未测 | `UNTESTED_NO_BROWSER` / `SKIP` | `UNTESTED_NO_BROWSER` / `SKIP` |

> ¹ 注：`usageHealthSummary` 如实记录 `{"version":2,"provider":"opencode-go","adapterCount":3,"errorCount":1}`、`usageStatsSummary` 为 `{"adapterName":"deepseek-official-builtin","status":"cached","ok":false,"configured":true,"reason":"fetch-failed","error":"no-api-key"}`，符合隔离无凭据并预置合成 `adapter-state` 的现场状态，未掩盖为真实取数通过。

## 4. 五个核心问题的最终答案

1. **四种组合（Windows/Linux × rc.3/rc.4）能否共用同一套五包？**  
   **在第九轮定向运行契约范围内可以。** 同一套原始 `0.2.13` 五包（`SHA256SUMS` `fbc87c85…`、`494` 成员）在 Windows 与 Linux 的 `0.3.0-rc.3` 和 `0.3.0-rc.4` 上均完成离线聚合安装、同版 `dsh-web-app` 装配、初启/重启真实 `skills/list` 唯一注册、三插件健康与防御接口检查、Verify 正反例及清理。但这**不等于**业务 UI、真实凭据、审批点击、真实通知或未来未测版本均已验证。
2. **Linux rc.4 Verify 是否实际启动且清理？**  
   **是。** `050-r9l-rc4-all-verify-normal`（已取消 `R8L_REQUIRE_RC4_VERIFY_EXIT2`）实际启动 `dsh web`（`0.3.0-rc.4`、端口 `45171`、`pid=1093`），返回 `ready=true`、`ok=true`、`exit 0`、`cleanup=done`，且 `portClosed=true`、`pidGone=true`、`dshHomeExists=false`、`tempLeft=0`、`sentinelUnchanged=true`、`tokenInStdout=false`。
3. **是否发现 Linux 特有产品兼容缺陷？**  
   **已测范围内 0 个。** 第八轮 Linux 聚合启动超时已证实为隔离 profile 缺 `@deepseek-ai/dsh-web-app` 装配；续接期间修正的 `Bearer`/RPC/正则/环境隔离问题均为验收脚本自身缺陷，修正后双 RC 一次全通。
4. **第九轮技术验证能否结束？**  
   **可以结束本轮“最低版本策略 + 双平台双 RC 同包定向复核”技术验证**（四组合证据已齐备，Docker daemon 层 `Exited (0)` 已复核）。
5. **哪些是真正的合并与发行阻断（为何仍 `NO-GO`）？**  
   - **安全与缺陷**：`BUG-MCP-01` HIGH 仍保留跟踪；`BUG-MCP-02/03`、`USG-BUG-03`、`V4-BUG-01/02`、`F-R4-NOTIFIER-01 / #20`（含归档后未刷新与时序失败）未因第九轮关闭。
   - **门禁与测试**：Windows 旧门禁 `local-gate` 仍有 12 个 MCP unit 红灯及 39 步跳过；未复跑整仓 Linux/Ubuntu CI、全量 vitest 与非回环权限/审批链路。
   - **业务与未测项**：`provider-usage` 真实凭据取数 `SKIP`；Linux 无浏览器，审批点击、问题回答、MCP UI 切换、桌面弹窗/声音与真实通知投递未测；双宿主内测声明提取 warning 仍在（非阻塞）。
   - **发行治理**：正式命名空间、旧 `0.2.13` 同名包解析策略与发行顺序仍待维护者裁决；候选仍未提交、未合并、未发布。

## 5. 停机后只读 `sudo` 复核（已完成）

本批 `runner` 已通过 `STOP` 哨兵完成优雅停机（`runner.stopped` 已写、`runner.ready` 已删、队列全空、`ps` 无 CI 残留）。用户已在 lab-host 终端以只读 `sudo` 复核（[audit/ssh/sudo-docker-post-stop-20261221.txt](audit/ssh/sudo-docker-post-stop-20261221.txt)）：

- `dshhub-linux-ci-r9l-20261221-0612-runner`：**`Exited (0) 42 minutes ago`**
- `dshhub-linux-ci-r8l-20261220-0229-runner-resume-20261221-042318`：`Exited (143) 9 hours ago`
- `dshhub-linux-ci-r8l-20261220-0229-runner`：`Exited (255) 10 hours ago`

未删除容器、镜像、卷或历史证据。

---

本报告交付后停止，交回项目主控审查。未修改产品源码、官方 DSH、历史候选或旧批次；未提交、推送、合并、发布或关闭 HIGH。
