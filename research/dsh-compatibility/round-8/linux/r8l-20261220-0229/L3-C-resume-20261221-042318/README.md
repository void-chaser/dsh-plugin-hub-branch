# 第八轮 Linux L3-C 补跑最终报告（`resume-20261221-042318` · 已安全停机并交回主控）

- **批次号**：`r8l-20261220-0229`
- **本地归档**：[L3-C-resume-20261221-042318](.) · [STATUS.md](STATUS.md) · [SHA256SUMS.txt](SHA256SUMS.txt)
- **远端独立目录**：`/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/resume-20261221-042318/`
- **源码树与制品**：`a62a25398248f554a7e2ac4c03d10fac79745216` · `group-B-w3bfix` 原始五包 · `Node v24.22.3` · `pnpm 11.28.5` · `Cordis 4.2.1`
- **复用镜像**：`dshhub-linux-ci:r8l-20261220-0229`（`sha256:9447cd10950f96de8e3108ec5d0be5b1ede2e485d00ae81a4a2a78272c3cd023`，未 pull / 未 build / 未联网）
- **停止状态**：`runner-resume` 已正常停止（`exited`、`ExitCode=143`、`signal_at=2026-12-20T20:52:32Z`），无残留进程，全部容器、镜像与证据已保留。

> **总结论**：**已按授权完成补跑环境隔离、CLI 启动参数修正、原脚本 Usage 探针缺陷修正及 `030` 实测；`030` 在离线聚合安装 `+5` 成功（`1.1s`、锁 `0b7a521b…`）后，因自定义隔离 profile 缺少官方 `@deepseek-ai/dsh-web-app` bundle（该包已存在于本地 `/work/hosts/rc3` 与 `rc4` 中，非产品缺陷、非缺失依赖包），3 个 Web 依赖插件停在 `pending (waiting for service: webServer)` 导致超时 `exit 1`。按失败即停规则未投递 `050`/`070`，用户本人已停止 `runner-resume` 收尾。正式目标仍为 `rc.3`，HIGH 与旧阻断保留，双 RC 正式支持、合并及发布 NO-GO。**

---

## 1. 测试脚本精确差异与补跑清单 SHA-256

- **差异文件**：
  - [030-rc3-all-lifecycle-and-contracts.sh.diff](audit/diffs/030-rc3-all-lifecycle-and-contracts.sh.diff)（453 行）
  - [050-rc4-all-lifecycle-and-contracts.sh.diff](audit/diffs/050-rc4-all-lifecycle-and-contracts.sh.diff)（447 行）
  - [070-summary.sh.diff](audit/diffs/070-summary.sh.diff)（184 行）
- **核心修正**（仅补跑副本，未修改首轮冻结文件与产品代码，未放宽任何断言）：
  1. 官方 CLI 启动参数由 `["web", "--profile", profile, "--host", "127.0.0.1", "--port", String(port)]` 修正为 `["--profile", profile, "--host", "127.0.0.1", "--port", String(port), "--no-open"]`（对齐 [verify-isolated.mjs:625](../../../../../../worktrees/w8-w3b-fix-20261220-165400/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs#L625)）。
  2. 使用全新隔离槽 `rc3-all-resume` / `rc4-all-resume`，移除 `rm -rf`，增加存在即停保护（`exit 65`）。
  3. 令牌仅内存捕获，落盘前脱敏 `token=...` 与假密钥。
  4. **额外修正原冻结脚本两处 Usage 保留键探针缺陷**（依据 [adapters.ts](../../../../../../worktrees/w8-w3b-fix-20261220-165400/packages/dsh-provider-usage/src/server/data-routes/adapters.ts#L99-L168)）：`POST /adapters/inspect` 改为传入合成 `bad-proto-adapter.mjs` / `bad-ctor-adapter.mjs` 文件（原脚本缺 `file` 会落到 `400 invalid-file`）；`POST /adapters/select` 将 `adapterId` 修正为 `adapterName`。
  5. 收紧 `h1`/`h2-restart` 全部接口状态、JSON 字段、Verify 唯一/`modelInvocable`/槽内路径、假密钥零泄漏与正常退出判定；`070` 增加首轮 6 项锚 SHA-256 校验与独立字段复核。
- **补跑清单与锚点**（均经 `check-resume-contract.py` + 远端 `--strict-remote` 核验）：
  - [resume-manifest.json](resume-batch/control/resume-manifest.json)：`c284f5096f5b3b390431486d266547ec16d2175495d14184e3f08d1661227a82`
  - [jobs-manifest.sha256](resume-batch/input/jobs-manifest.sha256)：`48fa2f39300cf922016c9418688f53b480363d1915b4469528bc37eea720d6d0`
    - `jobs/030-rc3-all-lifecycle-and-contracts.sh`：`557e34df142335b9d38c13f923ec2912d1c46b78be806e7fa86f31eadc19770d`
    - `jobs/050-rc4-all-lifecycle-and-contracts.sh`：`08dc7aef0e7db4ad5a3212c8647247b1f9d435a146c129025298cb09e2c800ae`
    - `jobs/070-summary.sh`：`7923642bd84bad72c26ee579701b46c1dd26c7a007f1720456805a78390acb7a`
  - [first-round-anchors.sha256](resume-batch/input/first-round-anchors.sha256)：`6ff468e3ddd38c401ebf44ba84bef371af750e3da9ca2647198b93b63b6f6d8f`（6/6 与 lab-host 原始报告一致）
  - 父批次冻结清单 `control/manifest.json`：`6386150f5d5c3604182fe0df3176b159c96e6e5f7e87b63f5d53af488c7c1f46`（全程未动）

---

## 2. 首轮与补跑统一对照及真实退出码

| 作业 | 首轮（`L3-C-20261221-032100`） | 补跑（`resume-20261221-042318`） | 最终采纳状态与说明 |
|---|---|---|---|
| `010-env-isolation-audit` | **`0`**（`1s`） | 未重跑（已接纳） | **PASS**（离线/`1000:1001`/`tree=a62a2539…`/双宿主 `cordis@4.2.1`） |
| `020-rc3-single-install` | **`0`**（`3s`） | 未重跑（已接纳） | **PASS**（`rc.3` 单包 `786ms`，锁零公网，`lib/index.js=491ff949…`） |
| `030-rc3-all-lifecycle-and-contracts` | **`1`**（`4s`：安装成、启动报 `select a profile only once`） | **`1`**（`48s`：安装成 `1.1s`/锁 `0b7a521b…`、CLI 参数已修、启动因缺 `dsh-web-app` bundle 3 插件 `pending waiting for service: webServer` 超时） | **安装 PASS；启动/重启/HTTP API 未通过（harness 缺官方 bundle）** |
| `040-rc4-single-install` | **`0`**（`3s`） | 未重跑（已接纳） | **PASS**（`rc.4` 单包 `800ms`，锁零公网，`lib/index.js=491ff949…`） |
| `050-rc4-all-lifecycle-and-contracts` | 未执行 | 未投递（`030` 失败即停） | **未测** |
| `060-verify-isolated-dual-rc` | **`0`**（`6s`：`0/0/1/2`） | 未重跑（已接纳） | **PASS（脚本预期行为）**：`rc.3` 无凭据探针为 **skip**；**`rc.4` `exit 2` 为版本拒绝负例（非 `rc.4` 功能兼容通过）** |
| `070-summary` | 未执行 | 未投递（`030` 失败即停） | **未测** |

---

## 3. 四层验证状态与初启/重启矩阵（严格分层）

| 层级 / 场景 | Linux `rc.3` | Linux `rc.4` | 备注 |
|---|---|---|---|
| **插件安装成功**（官方 CLI + 本地 overrides） | 单包 **PASS**；聚合 **PASS**（`1.1s`，锁 `0b7a521b…`） | 单包 **PASS**；聚合 **未测** | 均零公网来源，解包哈希一致 |
| **宿主启动（不含 `dsh-web-app` bundle）** | `030` **FAIL (`exit 1`)**（3 插件等 `webServer`） | 未测 | 实测 [030-profile-package.json](audit/ssh/030-profile-package.json) 缺 `@deepseek-ai/dsh-web-app`；`060` 内部由 `verify-isolated` 自动插入后成功启动 `rc.3` `dsh web` |
| **初次启动 (`h1`) / 重启 (`h2-restart`) 激活** | **未测**（未达鉴权 URL） | **未测** | Verify 唯一注册未在 Linux 聚合槽实测 |
| **HTTP API 契约**（Notifier / MCP / Usage / 保留键 / 零泄漏） | **未测** | **未测** | `030` 未到 API 阶段 |
| **Verify 脚本实跑**（独立 `060`） | `01-help=0`、`02-probe=0 (skip)`、`03-fail=1`，`leftover=0` | `04-reject=2`（明确报 `0.3.0-rc.4` vs `0.3.0-rc.3`），`leftover=0` | 保留 `rc.4` 功能阻断 |
| **完整业务行为 / 浏览器交互** | **未测** | **未测** | 无浏览器组件；审批点击、问题回答、UI 切换、真实投递、真实凭据均未测 |

---

## 4. Windows 与 Linux 双平台兼容矩阵（基于 `a62a2539…` / `group-B-w3bfix`）

| 维度 | Windows（已接纳 W3-C） | Linux 原生（L3-A/B/C + 补跑） | 对照结论 |
|---|---|---|---|
| Node / pnpm / Cordis | `v24.22.3` / `11.28.5` / `4.2.1` | `v24.22.3` / `11.28.5` / `4.2.1` | 工具链已对齐 |
| 双 RC 宿主依赖锁 | 已安装可用 | 双锁 `737` 条目 / `6` 官方锚 / `0` 坏源 / `0` 缺 SRI | 一致 |
| 官方默认布局（`hoisted` / `autoInstallPeers: false`） | 双 RC 通过 | `020`/`030`/`040` 实测确认 | 一致 |
| 自定义 profile 需补 `@deepseek-ai/dsh-web-app` | 是（`webAppBundleAddedInIsolatedCopy: true`） | 是（`030` 缺此项即 3 插件 `pending webServer`） | **宿主一致行为，非 Linux 差异** |
| 实验五包单包安装（rc.3 / rc.4） | 双 RC 通过 | 双 RC 通过（`020`/`040`，`786ms`/`800ms`） | 一致 |
| 聚合安装 + 初启/重启 + HTTP API | 双 RC 通过（`-03` 槽） | 仅 `rc.3` 安装通过；运行/重启/API 未完成 | Linux 运行面待补 |
| Verify 脚本 `rc.3` 探针与受控失败 | `0 (skip)` / `1`、`leftover=0` | `0 (skip)` / `1`、`leftover=0` | 一致 |
| Verify 脚本 `rc.4` 版本检查 | `exit 2`（拒绝 `0.3.0-rc.4`） | `exit 2`（拒绝 `0.3.0-rc.4`） | 一致（硬阻断保留） |
| Verify 内测声明提取警告 | 复现（`.cmd` shim） | **同样复现（原生 Linux）** | **跨平台宿主产物/解析正则差异，非 Windows `.cmd` 独有** |
| npm v11 `allowScripts` 跳过 4 包脚本 | — | 跳过 4 包，但未阻断 `060` `dsh web` 启动 | 观察项（原生 subprocess/pty 边界未测） |
| `pnpm 11.28.5` 忽略 `[redacted]` | — | 实际落在 `$XDG_DATA_HOME/pnpm/store/v11` | 跨环境构建/CI 需注意 |
| 在线审批点击 / 问题回答 / 弹窗声音 | `pwsh` ACL `Win32 5` 阻断未测 | 无浏览器组件未测 | 均未测 |

---

## 5. 问题分类、未测项与真正阻断项

- **测试 harness 缺陷（非产品缺陷）**：
  1. 首轮 `030`/`050` 误传前置 `web` 位置参数（已在补跑副本修正并证实消除）。
  2. 补跑 `030` 未按官方 `plugin-setup.mjs:118-125` 向自定义 profile 补入宿主已装的 `"@deepseek-ai/dsh-web-app"` bundle。
  3. 原冻结 `030`/`050` 的 Usage 保留键探针存在两处字段错误（`adapters/inspect` 缺 `file`、`adapters/select` 误写 `adapterId`），已在补跑副本修正但尚未到达执行点。
- **宿主/工具链行为变化**：
  - `verify-isolated.mjs` 内测声明提取警告在双平台 `0.3.0-rc.3` 均复现（宿主客户端常量/布局变化与提取正则不匹配）。
  - npm v11 跳过 `dsh-subprocess-local`/`koffi`/`node-pty`/`protobufjs` 4 包 `allowScripts`。
  - `pnpm 11.28.5` 忽略 `[redacted]`，使用 `$XDG_DATA_HOME/pnpm/store/v11`。
- **历史/既有阻断项（本轮未解除）**：
  - `verify-isolated.mjs:168` 硬编码 `0.3.0-rc.3`，在 `rc.4` 返回 `exit 2`。
  - 4 个功能包正式源码仍锚定 `0.3.0-rc.3` 精确 peers（双 RC `engines.dsh` 仅为实验包声明）。
  - Windows 12 项未改 MCP manager 旧 unit 红灯与 39 步 skipped 门禁。
  - `scripts/data/dir-imports-baseline.json` 含 `dsh-notifier.crossModuleRefs: 132→131` 额外变更。
  - BUG-MCP-02 聚合空白页浮窗遮挡；真实浏览器审批点击/问题回答/桌面通知投递/真实凭据均未测。

---

## 6. 五个核心问题直接回答

1. **`rc.3` 和 `rc.4` 是否可共用相同五包？**
   - **Windows 已测隔离范围**：实验五包 `group-B-w3bfix` 可共装、重启并激活，但 Verify 脚本仍以 `exit 2` 拒绝 `rc.4`。
   - **Linux 原生范围**：已证明双 RC 单包安装、`rc.3` 聚合安装及 Verify 双 RC 脚本行为完全一致；但 **Linux 聚合 Web 启动、重启与 HTTP API 契约因缺少 `dsh-web-app` bundle 配置尚未实测完成**，当前不能宣称 Linux 全量共装运行已闭环。
2. **是否发现 Linux 特有的产品兼容问题？**
   - **已测范围内未发现任何 Linux 特有产品兼容缺陷。** 两次 `030` 停止均属测试脚本问题；`verify-isolated` 内测声明提取警告经 Linux 对照证实为**跨平台共性警告**（并非 Windows 独有）。
3. **除 Verify 版本门控外，还有哪些明确的跨版本适配需求？**
   - ① 四功能包正式支持双 RC 需评估正式 `engines.dsh`/peer 声明策略（目前仅实验包生效）；
   - ② `verify-isolated.mjs` 内测声明提取正则需适配当前宿主产物；
   - ③ 自动化隔离测试/自定义 profile 装配 Web 插件时需按官方 `plugin-setup.mjs` 显式引入 `@deepseek-ai/dsh-web-app` bundle；
   - ④ CI/离线脚本需留意 `pnpm 11.28.5` 忽略 `[redacted]` 与 npm v11 `allowScripts` 跳过 4 包原生脚本的运行影响。
4. **当前是否具备结束第八轮 Linux 研究的条件？**
   - **部分具备，但严格口径上仍有 1 个小缺口**：安装、隔离、锁来源、双宿主一致性、Verify 双 RC 拒绝负例与跨平台警告对照均已闭环；唯一未完成的是 Linux 上 `030`/`050` 聚合 Web 启动、重启与 HTTP API 契约（只需零联网补入 3 行 `@deepseek-ai/dsh-web-app` bundle 配置即可完成）。建议由主控裁决：接受当前停点归档，还是另行授权一次 5 分钟离线 `resume-2` 补齐该最后拼图。
5. **后续正式兼容支持所需的最小修改是什么？**
   - ① 正式确定并评审四功能包对 `0.3.0-rc.3 || 0.3.0-rc.4` 的 `engines.dsh`/peer 策略（不以实验包直接发布）；
   - ② `verify-isolated.mjs:168` 版本门控按正式支持范围调整并复核内测声明提取警告；
   - ③ 清理合并阻断（`dir-imports-baseline.json` 中 Notifier 计数差异、Windows 12 旧红与 39 skip 门禁、BUG-MCP-02 浮窗遮挡）；
   - ④ 在真实浏览器环境中补齐 Notifier 审批/问题回答点击与真实投递验收。

---

## 7. 最终 runner 停止与资源保留状态

证据：[sudo-docker-resume-stop.txt](audit/ssh/sudo-docker-resume-stop.txt) · [post-stop-verify.txt](audit/ssh/post-stop-verify.txt) · [sudo-docker-resume-check.txt](audit/ssh/sudo-docker-resume-check.txt)。

- 旧 runner `/dshhub-linux-ci-r8l-20261220-0229-runner`：`exited`（`ExitCode=255`、`FinishedAt=2026-12-20T20:08:06Z`），容器与首轮证据完整保留。
- 补跑 runner `/dshhub-linux-ci-r8l-20261220-0229-runner-resume-20261221-042318`：**`exited`（`ExitCode=143`、`signal_at=2026-12-20T20:52:32Z`）**，队列 `pending=0`、`running=0`、`failed=1`（`030`），无残留进程。
- 镜像 `dshhub-linux-ci:r8l-20261220-0229`（`sha256:9447cd10…`）、原始冻结清单 `6386150f…`、首轮 6 项锚文件、补跑目录与证据均完整保留，未执行任何删除/清理/提交/推送/合并/发布操作。
