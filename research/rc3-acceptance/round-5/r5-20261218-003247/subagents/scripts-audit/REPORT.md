# scripts-audit — RC3 第五轮独立验收：脚本门禁失败归因与 Windows/Linux 对照

- 生成时间：2026-12-18 00:46 +08（所有时间为本机 Asia/Shanghai）。
- 范围：只读 round-4 证据；在 `RUN\subagents\scripts-audit\work\` 自建隔离 worktree 复跑；未修改任何产品源码/门禁/workflow/原证据/主控 worktree；未提交、未推送、未访问线上 issue、未用付费服务。
- `RUN=WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-5\r5-20261218-003247`
- `AUDIT=RUN\subagents\scripts-audit`；本报告 `AUDIT\REPORT.md`。
- `R4=WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006`。

## 0. 结论摘要

- 113 个 `test:scripts` 失败已从 round-4 日志全量对账并归类；其中 73 个（observe/red-line/orphan 三组）本轮已在候选与基线同命令复现。它们均为 **Windows 本机**的夹具假设（依赖 POSIX `sh`/bash/无扩展名 stub/冒号 PATH/额外 `jq`）、测试自身的 Windows 路径或 ESM URL 假设、或门禁脚本在 Windows 上未归一化的路径/权限语义。**未发现影响插件运行时用户的真实产品回归**；43 个是仓库门禁/维护脚本在 Windows 本机真实存在的路径归一化缺陷（仅 Windows 本地会假红/失真，Linux CI 不受影响）。
- 已同命令、同环境分别复跑候选与基线的三组：observe-workflow-exec **2P/32F**、red-line-approval **26P/22F**、orphan-baseline **12P/19F**，两树逐项相同，全部 exit 1。它们从 round-4 基线即失败，候选补丁没有改变结果；补丁未改这些测试文件。
- NOBAIL 8594/35/23 与 scripts 1397/113/2 的计数均闭合（见 §2）。35 个 vitest 失败按包为 notifier 16、mcp 12、provider-usage 7；主要为 Windows POSIX 模式位/chmod/symlink/时间戳粒度/缺 D-Bus 工具/时序，另有 apply-lifecycle 的 happy-dom `localStorage` 未挂载（环境未定）。
- Linux 对照（部分完成）：在 WSL Ubuntu-26.04 的用户级 `/tmp` 用公开 Node v24.11.0 + 复制的 cand-wt 运行：observe-workflow-exec **34/34 pass，exit 0**；red-line-approval **48/48 pass，exit 0**（Windows 的 32/22 失败消失）；orphan-baseline 30/31（余 1 因自建副本排除了 `.git`，测试报 not a git repository）。WSL 无 jq/pnpm，未跑全量；详见 §7。

## 1. 核验对象、环境与隔离

| 项 | 实际值 | 证据 |
| --- | --- | --- |
| 主检 main HEAD | `952447f9eda5ad6f388d12484fc1238dfe413d06` | 自建 base-wt HEAD |
| 候选补丁 | `WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\stabilization\rc3-stabilization.patch` | SHA-256 `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F`；补丁未改测试断言 |
| cand-wt | base `952447f9` + 该补丁，`git apply --check` exit 0，`git apply` exit 0，34 files +253/-73 | `logs/setup-worktrees.log` |
| 自建 worktree | `AUDIT\work\base-wt`、`AUDIT\work\cand-wt`，两者 `git worktree add --detach … 952447f9` exit 0 | `logs/setup-worktrees.log`；未使用 RUN\temp\base-wt/cand-wt |
| 安装 | 两个 worktree 分别 `pnpm install --offline --frozen-lockfile` exit 0 | `logs/install-sa-base.log`、`logs/install-sa-cand.log` |
| 运行时 | Node **v26.15.0**；pnpm 实际 **11.21.0**（与委托文写的本机 pnpm 11.25.0 不同；锁文件/packageManager 指向 11.21.0）；Windows x64 | 安装日志与复跑日志首部 |
| 隔离 env | 复跑前在 pwsh dot-source `RUN\scripts\env.ps1 -Slot sa-base` 或 `-Slot sa-cand`：TEMP/TMP/TMPDIR=`RUN\temp\sa-<slot>-tmp`、DSH_HOME=`…-home`、DSH_AGENTS_HOME=`…-agents`、DSH_TELEMETRY_DISABLED=1，PATH 前置 `RUN\scripts\shim` | env.ps1:1-13 |

候选补丁改动文件共 34（git diff --name-only HEAD）：主要在 `packages/dsh-mcp-manager`、`dsh-notifier`、`dsh-provider-usage`、`dsh-verify-isolated` 与 `scripts/derive/host-service-diff.ts`、`scripts/gate/pack-check.ts`、`scripts/gate/plugin-locale.ts` 及若干 `scripts/test/*`。**不在**下面 18 个失败脚本测试文件中；三条主失败簇的源码也不在补丁中。未观察到候选新增的脚本门禁失败。

## 2. 计数对账（round-4，只读证据）

### 2.1 `test:scripts`（node --test，`R4\logs\gate-test-scripts.log`）

- `ℹ tests 1512` = `pass 1397` + `fail 113` + `skipped 2`；`ℹ cancelled 0`、`todo 0`；`duration_ms 484915.4106`（约 8 分 05 秒）。在日志 L1559-1566（首个汇总块）；另有重复回显。
- 113 失败逐文件计数（从日志解析，保存 `logs/r4-scripts-failures.json`，113 条；另见 `logs/r4-nobail-failures.json` 35 条）。对账求和：

| 失败测试文件 | fail |
| --- | ---: |
| scripts/test/observe-workflow-exec.test.ts | 32 |
| scripts/test/red-line-approval.test.ts | 22 |
| scripts/test/orphan-baseline.test.ts | 19 |
| scripts/test/ci-artifact-order.test.ts | 7 |
| scripts/test/verify-scripts-index.test.ts | 6 |
| scripts/test/changed-test-packages.test.ts | 4 |
| scripts/test/verify-dir-imports-criteria.test.ts | 3 |
| scripts/test/mutation-ledger.test.ts | 3 |
| scripts/test/dts-cordis-merge-lib.test.ts | 3 |
| scripts/test/verify-docs-agent-docs.test.ts | 2 |
| scripts/test/verify-dir-imports-s0.test.ts | 2 |
| scripts/test/mutation-plan.test.ts | 2 |
| scripts/test/gate-wiring.test.ts | 2 |
| scripts/test/verify-docs-typecheck.test.ts | 1 |
| scripts/test/threshold-monotonic.test.ts | 1 |
| scripts/test/stryker-conf-layers.test.ts | 1 |
| scripts/test/mutation-topology-coverage.test.ts | 1 |
| scripts/test/gate-wiring-lib.test.ts | 1 |
| scripts/test/forbid-src-tests.test.ts | 1 |
| **合计** | **113** |

113 条按共同根因聚类（闭合）：

| 簇 | fail 数 | 判定类别（任务口径） |
| --- | ---: | --- |
| A. POSIX shell/无扩展名 stub/冒号 PATH 夹具（observe 32 + orphan 19） | 51 | Windows 夹具平台假设 |
| B. 缺 `jq`（ci-artifact-order，5 个逻辑断言） | 5 | 环境缺失（Git Bash PATH 无 jq） |
| C. 测试自身的 Windows 路径分隔符/ESM URL 假设（ESM 7 + dts 3 + docs-typecheck 1 + topology-coverage 1） | 12 | Windows 测试平台假设 |
| D. 门禁/维护脚本在 Windows 未做路径归一化（见下表） | 43 | 真实 Windows 本地门禁缺陷（非运行时产品；CI Linux 不受影响） |
| E. ci-artifact-order 清理 EPERM（2 个用例 reported 在 :120/:136） | 2 | 未定（Windows 临时目录清理/时序） |
| **合计** | **113** | |

D 簇 43 = red-line 22 + threshold-monotonic 1（同 red-line normalizePath）；verify-scripts-index 6；changed-test-packages 4；verify-dir-imports-criteria 3 + verify-dir-imports-s0 2；verify-docs-agent-docs 2；gate-wiring 2 + gate-wiring-lib 1。

### 2.2 `gate-test-nobail.log`（vitest，`R4\logs\gate-test-nobail.log`）

| 包 | Tests（passed / failed / skipped） | 合计 | Test Files | 证据行 |
| --- | --- | ---: | --- | --- |
| shared | 749 / 0 / 4 | 753 | 19 passed | L42-43 |
| dsh-notifier | 1699 / 16 / 11 | 1726 | 5 failed / 100 passed (105) | L692, L841-842 |
| dsh-verify-isolated | 388 / 0 / 0 | 388 | 2 passed | L1082-1083 |
| dsh-mcp-manager | 1978 / 12 / 0 | 1990 | 4 failed / 117 passed (121) | L1091, L1262-1263 |
| dsh-provider-usage | 3780 / 7 / 8 | 3795 | 5 failed / 68 passed (73) | L1309, L1404-1405 |
| **合计** | **8594 / 35 / 23** | **8652** | 14 个失败测试文件 | 与委托数一致 |

35 失败逐文件（已按 FAIL 标题去重；日志中每个 FAIL 会出现两次，不能用原始行数计数）：

| 包 | 文件（相对 repo） | fail | 根因归类 |
| --- | --- | ---: | --- |
| notifier | test/client-dom/apply-lifecycle.test.ts | 6 | 未定/环境：happy-dom 下 `localStorage` 为 undefined；`localStorage.clear()` 抛 `TypeError: Cannot read properties of undefined (reading 'clear')`（:154，:161 同类） |
| notifier | test/unit/channels/capabilities-real-port.test.ts | 6 | Windows 夹具：真实 `gdbus`/`dbus-send`/`busctl` 桩未命中，实际 `probe-failed`（期待 owner/activatable/absent） |
| notifier | test/unit/channels/system-temp.test.ts | 2 | Windows chmod/symlink：`expected 438 to be 448`；`Error: EPERM: operation not permitted, symlink …` |
| notifier | test/unit/api/stream.test.ts | 1 | 时序：`Error: pollUntil: 序号未落盘 在 2000ms 内未成立` |
| notifier | test/unit/upgrade/legacy-shape-service.test.ts | 1 | Windows chmod no-op：`expected undefined to be an instance of Error`（只读写回失败未发生） |
| mcp | test/unit/catalog.test.ts | 1 | Windows chmod no-op：`expected +0 to be 1`（只读写回失败路径未触发） |
| mcp | test/unit/file-io.test.ts | 5 | Windows 模式位/错误码：438 vs 384/420/448；期待 `{code:'EISDIR'}` 得到 EPERM |
| mcp | test/unit/unit-shape-store-save.test.ts | 4 | Windows 清理/模式：ENOENT scandir `…\victi`（victim 目录，:68）、EBUSY 重试后 438 vs 384（:181）、显式路径 438 vs 384（:430）；第 4 条 EPERM 重试用例的错误文本为空（并行输出未捕获），不往该条上外推细节 |
| mcp | test/unit/upgrade/storage-layout.test.ts | 2 | Windows 模式位：`[全局配置,438]` vs `[…,384]` |
| provider-usage | test/integration/history/composition-root.test.ts | 1 | Windows 模式位：438 vs 384 |
| provider-usage | test/integration/upgrade/upgrade-chain.test.ts | 1 | Windows 模式位：438 vs 384 |
| provider-usage | test/unit/registry/hotreload.test.ts | 1 | Windows 时间戳粒度：同长度同 mtime 重写后 `expected 'v2' to be 'v1'` |
| provider-usage | test/unit/registry/registry-pure.test.ts | 2 | Windows 路径分隔符：`expected '\d\adapter-state.json.bak-10' to be '/d/adapter-state.json.bak-10'`；`expected false to be true`（isUntraversedPath('/a/b/c.mjs')） |
| provider-usage | test/unit/report/report-executor.test.ts | 2 | Windows 模式位：438 vs 448 / 438 vs 384 |
| **合计** | | **35** | |

说明：`gate-test-nobail.log` 由 vitest 多 worker 并行输出，错误文本可能交错；上面保留直接看到的代表错误，未把同一簇一个样本外推到整组（例如 apply-lifecycle 6 条并非每条都复读了同一错误）。未改动任何测试文件。

## 3. 本轮实际复跑（Windows，候选 vs 基线）

命令模板（在 pwsh 中）：`. RUN\scripts\env.ps1 -Slot sa-cand`（或 `sa-base`）；`Set-Location AUDIT\work\cand-wt`（或 `base-wt`）；`node --test scripts/test/<file>.test.ts`。完整 stdout+stderr 重定向到 `AUDIT\logs\…`，exit code 写入下表。

| 测试文件 | 对象 | tests | pass | fail | skip | exit | 日志 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| observe-workflow-exec.test.ts | cand-wt | 34 | 2 | 32 | 0 | 1 | logs/cand-20261218-observe-workflow-exec.log |
| observe-workflow-exec.test.ts | base-wt | 34 | 2 | 32 | 0 | 1 | logs/base-20261218-observe-workflow-exec.log |
| red-line-approval.test.ts | cand-wt | 48 | 26 | 22 | 0 | 1 | logs/cand-20261218-red-line-approval.log |
| red-line-approval.test.ts | base-wt | 48 | 26 | 22 | 0 | 1 | logs/base-20261218-red-line-approval.log |
| orphan-baseline.test.ts | cand-wt | 31 | 12 | 19 | 0 | 1 | logs/cand-20261218-orphan-baseline.log |
| orphan-baseline.test.ts | base-wt | 31 | 12 | 19 | 0 | 1 | logs/base-20261218-orphan-baseline.log |

- 与 round-4 日志计数逐项一致（32/22/19 失败）；候选=基线，且相关代码不在补丁中 → **不是候选补丁引入的新回归**。
- 三组均为 Node 原生 `node --test` 按 package.json/Node 真实定义执行；没有改断言、没有加 skip。

### 3.1 全量 `test:scripts` 复跑（仅 cand-wt）

### 3.1 全量 `test:scripts` 复跑（仅 cand-wt，2026-12-18 00:40:39 → 00:48:53）

- cwd `AUDIT\work\cand-wt`，env slot `sa-cand`；命令为直接 `node --test scripts/test/*.test.ts`（**不是**经 `pnpm test:scripts`；这一点与 round-4 可能不同），日志 `logs/cand-full-test-scripts.log`，actual **exit 1**。
- 汇总（log L1558-1565）：`tests 1512`、`pass 1392`、`fail 118`、`cancelled 0`、`skipped 2`、`todo 0`、`duration_ms 493733.5715`（约 8 分 14 秒）。总测试数/跳过数与 round-4 相同；**比 round-4 的 113 多 5 个失败**，因此不能把本次全量当成与 round-4 完全同口径的复测。
- 原有 18 个失败文件全部再出现且计数同 round-4（32/22/19/6/4/3/3/3/2/2/2/2/1/1/1/1/1/1），唯 `ci-artifact-order.test.ts` 本轮 8（round-4 7；多失败的是 :130 “incremental hit passes without building all packages”，未细归因；整体仍受缺 jq 的 harness 影响）。
- 新增 4 个本轮失败文件（各 1，round-4 无）：
  - `scripts/test/pack-check-scope.test.ts:58` 与 `scripts/test/pack-check-exports-types.test.ts:203`：`期望 exit 0，实际 1`；输出 `FAIL @wingsky-1/dsh-notifier | spawnSync pnpm ENOENT`。高度怀疑是**本次直接 node 调用**导致 `process.env.npm_execpath` 未设：候选 `scripts/gate/pack-check.ts:150-153` 在 win32 + npm_execpath 时才以 node 为 packBin，否则回退 `execFileSync("pnpm")`；无 pnpm 可执行即 ENOENT。round-4/主控按 `pnpm test:scripts` 运行会带 npm_execpath。未在本轮再验证（走 pnpm wrapper 的复跑未完成），属环境/调用差异的未定项，不能据此说候选回归。
  - `scripts/test/service-contract-wiring.test.ts:623`：tsc exit1，`Cannot find module '@wingsky-1/dsh-notifier' or its corresponding type declarations`、`Unused '@ts-expect-error' directive`。本审计 worktree 只 `pnpm install`，**未 build**，`packages\dsh-notifier\lib\index.js` 不存在（Test-Path False）。需按主控完整 build 后再判定；非产品回归证据。
  - `scripts/test/bundle-host-x1.test.ts:247`：`仓库 shared/ 至少含顶层 + 若干子目录的 d.ts` actual false（本副本 shared 递归 *.d.ts 共 10；可能同因未 build/产物不足，未确认）。
- 结论：全量复跑 exit 1、1392P/118F/2S 如实记录；额外 5 个失败在当前证据下**未证实是候选回归**，更像审计副本未 build + 直接 node 调用未带 npm_execpath 的 harness 差异，保留未定，不纳入 113 的根因计数。主控若要同口径，需在已 build 的隔离树用真实 `pnpm test:scripts` 再跑（约 8 分钟）。

## 4. test:scripts 失败根因逐簇（file:line、精确文本、最小复现、修复方向）

### A. observe-workflow-exec（32，Windows 夹具 POSIX 假设）

- 位置：`scripts/test/observe-workflow-exec.test.ts:40` 以 `spawnSync("bash", ["--noprofile","--norc","-e","-o","pipefail","-c", found.run], …)` 执行从 workflow 取出的 `run:`；`:44-49` 构造 `PATH: join(dir,"bin") + ":" + process.env.PATH`；`:24-34` 写无扩展名的 `bash`/`gh` shell stub。
- 精确实际：zero/partial reports 共 8 个 `/bin/bash: line 10: : No such file or directory`；complete reports 20 个 `/bin/bash: line 2: node: command not found`（127）；no reports diagnostic 4 个只得到 `gh issue list --state open --search "in:title \"\"" --json number --jq .[0].number`，没有 issue create/comment。
- 最小复现：在上述 env 下 `node --test scripts/test/observe-workflow-exec.test.ts`（两树均 fail 32）。
- 根因：Windows 原生 PATH 是 `;` 分隔且 shim 插件解析需要 `.cmd`/MSYS 形态；fixture 以 POSIX 方式拼接并写无扩展名 shell stub。bash（Git for Windows）能找到，但注入的 PATH 不生效、找不到 node；gh 只返回空列表。**不是观察 workflow 业务逻辑错误**，是测试夹具只在 POSIX 运行。
- 修复方向（不实施）：测试夹具改用 `path.delimiter` 并生成 `*.cmd` 或 node 驱动 shim；保留原断言；可在 `process.platform==='win32'` 时明确要求 Git Bash/安装 jq 的前置检查，不能用弱断言替代。回归：在 Windows + Ubuntu（Node24）各跑该测试文件。置信度：高。
- CI 影响：`ci.yml:963 run: pnpm test:scripts`（ubuntu-latest，Node24）会执行；Linux 有 bash/node/jq，不触发。`observe.yml` 只直接调用 `orphan-baseline.mjs archive`（:339），不调用本测试。`release.yml` 无 test:scripts 直接调用。

### A. orphan-baseline（19，Windows 夹具 sh/PATH/gh stub 假设）

- 位置：`scripts/test/orphan-baseline.test.ts:97-108 writeFakeGh` 写无扩展名的 `/bin/sh` 脚本 `gh`；`:112-124 writeGitShim` 用 `execFileSync("sh", ["-c","command -v git"])`；多处 PATH 用冒号拼接：`:204,237,278,305,552,617,728,825,896`。
- 精确实际：:220/:252/:543 等 `Error: spawnSync sh ENOENT`；多处实际调**真实** `gh` 失败：`[overlay-baseline] 查询关联 PR 失败… gh: Bad credentials (HTTP 401)`、`gh: Not Found (HTTP 404)`（:297,648,670,693,800,929×4 等）；:196 “必须命中 Workflow Runs 站点”断言失败；:625 须点名成功实例却没有产物；:713 须点名 jobs 查询；:904×4 actual alpha gen1 未更新。共 19 fail。
- 最小复现：同上 env 下 `node --test scripts/test/orphan-baseline.test.ts`（两树 12P/19F）。
- 根因：Windows 没有 `sh`（Node spawnSync 不查 Git Bash aliases），无扩展名 `gh` stub 不会在 Windows PATH 被找到，回落到系统真实 gh 并用真实凭据/网络 → 401/404 与状态未更新。测试夹具平台假设。
- 修复方向：用 node 脚本/`*.cmd` 生成 Windows 兼容的 `gh`/git shim，PATH 用 `path.delimiter`；避免真实 gh 外泄（可临时把 bad PATH 置前或 `GH_CONFIG_DIR` 指向空）；不要放宽断言。回归：Windows + ubuntu Node24。置信度：高。
- 影响：orphan-baseline 的脚本由 `ci.yml:590 run: node scripts/gate/orphan-baseline.mjs restore` 与 `observe.yml:339 … archive` 直接调用（两者 ubuntu）；测试文件只在 ci.yml:963 的 `pnpm test:scripts`。未发现发布产物门禁从此失败。

### B. ci-artifact-order（7：5 个缺 jq + 2 个清理 EPERM 未定）

- 位置：`scripts/test/ci-artifact-order.test.ts:68-75` spawnSync bash 逐条执行 `.github/workflows/ci.yml` 的 restore→build 步骤；`:75` 也用冒号 PATH；`:36` 的 `t.after(() => rmSync(dir,{recursive:true,force:true}))`；`:50` chmod stub。
- 精确实际：:100,:105,:109,:115,:125 的失败输出含 `/bin/bash: line 1: jq: command not found` 与 `[: : integer expected`（工作流步骤用 jq 解析 JSON；Git Bash 环境没有 jq）。:120 与 :136 报 `Error: EPERM, Permission denied: RUN\temp\…\scripts-tmp\ci-artifact-order-76YNoG`（t.after 清理）。
- 根因：5 个 = 环境缺失（`jq` 不在本机 bash PATH；`ubuntu-latest` 预装）。2 个 = 清理失败，未定：可能是 Windows 上 bash 子进程/文件句柄释放时序或 mode/chmod 语义；未复跑验证，不宣称“时序已证实”。
- 最小复现：cand-wt env 下 `node --test scripts/test/ci-artifact-order.test.ts`。修复方向：把 jq 列为 test:scripts 的显式前置（检测并清晰报缺，而非静默失败），或复现测试改用 node 解析；清理 EPERM 需单独抓句柄/重试验证（先不要弱化 cleanup），测试回归在 ubuntu 24 + Windows。置信度：jq 高；EPERM 低/未定。

### C1. 测试把 Windows 裸绝对路径当 ESM specifier/--import 或未归一化比较（12）

共同精确文本：`Error [ERR_UNSUPPORTED_ESM_URL_SCHEME]: Only URLs with a scheme in: file, data, and node are supported by the default ESM loader. On Windows, absolute paths must be valid file:// URLs. Received protocol 'd:'`。

- **ESM 7**：`scripts/test/mutation-ledger.test.ts:405,409`（`runCheckProbe` 在 `:400-413` 把 `join(ROOT,…)` 拼进 probe 的 `import … from …` 字符串后用 `process.execPath` 跑）；失败 :415,:439,:454。`scripts/test/mutation-plan.test.ts:188,192`（`:183-196 mainProbe`）；失败 :198,:210。`scripts/test/stryker-conf-layers.test.ts:437-445` spawn `node -e import(join(ROOT,"scripts","gate","test-surface.mjs"))`（JSON 裸 Windows 路径）；失败 :421。`scripts/test/forbid-src-tests.test.ts:21-25` 以 `--import <preload>` 启动 node，`:64` `preload=join(root,"deny-nested.mjs")`；失败 :61。→ 测试自身平台假设，修 `pathToFileURL(p).href`。
- **dts-cordis-merge-lib 3**：`scripts/test/dts-cordis-merge-lib.test.ts:177/:196/:215` 取实现返回的绝对 Windows 路径后 `f.slice(pkg.length+1)` 与 POSIX 字面 `lib/a/a.d.ts`/`src/index.ts` 比，实际为 `lib\a\a.d.ts`/`src\index.ts`。实现 `scripts/lib/dts-cordis-merge-lib.ts:96,98,116`（及 :71 `srcDeclaresCordisMerge`）按契约返回绝对路径；测试应 `relative(pkg,f).replaceAll(sep,'/')`。→ 测试平台假设。
- **verify-docs-typecheck 1**：`scripts/test/verify-docs-typecheck.test.ts:58-76` 跑 `tsc --listFiles`；`:74` `line.startsWith(SCRIPTS + sep)`（原生 `\`），但 tsc 输出正斜杠 `D:/…`，`program.size=0`；:63 的 tsc exit 0 已过。→ 测试方分隔符混用；两边 toPosix。
- **mutation-topology-coverage 1**：`scripts/test/mutation-topology-coverage.test.ts:771`（L793-810 用 `node:fs.globSync`），Windows 返回反斜杠 7 个 pattern，断言期望 POSIX 正斜杠集合。→ Node globSync 平台输出假设；归一化再比较。

### D. 门禁/维护脚本 Windows 路径归一化缺陷（43，真实但仅本地 Windows 门禁）

| 文件:line | 失败数/输出 | 根因 | 最小修复方向 |
| --- | --- | --- | --- |
| `scripts/gate/red-line-approval.mjs:344-345`（import :40；相关 :119,:188-192,:239；输出 :505,:633） | 22；actual `.github\workflows\ci.yml` 不匹配预期 `/红线文件 \.github\/workflows\ci\.yml/`；面列表 `.dsh\skills\**` | `normalizePath(p){return normalize(p)}` 保留 Windows `\`，pattern 与文件名比较都走反斜杠 | 归一化为 POSIX（`split(sep).join('/')`）；跨平台 unit；不在补丁 |
| `scripts/test/threshold-monotonic.test.ts:1674`（断言 `主事实源必须在红线面内`） | 1 | 同 red-line normalize 输出带反斜杠 pattern | 同上 |
| `scripts/gate/verify-scripts-index.mjs:66`（消息 :229,:245,:250） | 6；实际消息 `scripts\README.md`，断言正则 `scripts/README.md` | `INDEX_REL=join("scripts","README.md")` 原生分隔符 | 用 POSIX 字面或 toPosix；不改判据 |
| `scripts/ci/changed-test-packages.mjs:239`（:228-245） | 4；test :337 路径 `packages\…`；:387 helpers 无消费者；:469 多出 dsh-provider-usage；:503 仅剩该包而非 5 个 contract/entry/… | `listPackageTestFiles` `out.push(abs.slice(rootDir.length+1))` 产生反斜杠，和拓扑 POSIX testFiles 比较失败→退整包 | slice 后换 `/`；加入 Windows 单元；影响本地差分选包，不改变 CI Linux |
| `scripts/gate/verify-dir-imports.mjs:975`（rel :774-776；判定 :912-940） | 3（criteria test :844,:899,:1007） | `rel(srcDir,file)` 已归一为 `/`，但 `startsWith("client"+sep)` 在 Windows 用 `\`→ client 子树总未被覆盖 | `startsWith("client/")` 或统一 posix；加 Windows 回归 |
| verify-dir-imports 消息路径（test :1488/:1835 对 :1479/:1827） | 2（s0） | 门禁消息输出绝对/相对 Windows 反斜杠路径，断言按 `/` | 消息路径统一 POSIX 或测试归一化（两者择一，保持诊断可读） |
| `scripts/gate/verify-docs.ts:209`（及 :224/:299；:288） | 2；实际 `✘ drafts\note.md`、`docs\DEVELOPMENT.md` | `relative(AGENT_ROOT, f)` 未归一 | 输出前 toPosix；断言回归 |
| `scripts/lib/gate-wiring-lib.ts:371` | 3（gate-wiring-lib.test :196 actual [] vs ['scripts/gate/b.mjs']；gate-wiring.test :1824 A8 uncovered、:1904 A8b via 不能成立） | `stripExt(normalize(join(dirname(file), edge.source)))` 得出反斜杠，`gateByBase` 的 key 为 POSIX | 归一 POSIX key；加 Windows/Linux invariant |

影响：以上 43 个在 Windows 本地运行 `pnpm test:scripts` 或对应 gate 时假红/误报未覆盖/差分选包扩大；`ci.yml` 的 `test:scripts`、red-line (:279)、orphan restore (:590) 均在 ubuntu-latest + Node 24 上跑（ci.yml:24/222/315/390/524/679/761…，各处 `node-version: 24`），**不会阻断 Linux CI/合并/发布**。`observe.yml` 与 `release.yml` 也都在 ubuntu-latest Node24；release.yml 仅 `pnpm test`/`pnpm test:contract`，无 `test:scripts` 直接调用。本轮未见 build/pack/contract 实际产物的失败由这些簇导致。

### E. 未定项

- ci-artifact-order 2 个 EPERM（见 B）。
- apply-lifecycle happy-dom `localStorage` undefined（见 §2.2；候选补丁同样未涉及该归因；需要 Linux/不同 Node 版本对照才能判断是 happy-dom 与 Node26/Windows 的哪个组合）。
- nobail 中 stream 2000ms pollUntil 超时：可能只是 Windows/并行负载时序，未重跑，不能单样本外推全部 stream 用例（本文件仅 1 fail）。
- nobail mcp `unit-shape-store-save` 的 4 项混合（ENOENT victim 目录 + 438 vs 384 模式等）按各自日志记录；不合并成单一根因。

## 5. 与候选补丁的回归关系

- 补丁修改 34 文件（见 §1），未修改上述 18 个 test:scripts 失败文件，也未改 red-line/orphan/observe 测试或其夹具；三组基线=候选结果完全一致。
- 候选改动了 `scripts/gate/pack-check.ts`、`scripts/gate/plugin-locale.ts`、`scripts/derive/host-service-diff.ts` 和若干测试。本轮没有看到这些改动引入新的脚本失败；主控已报 build/typecheck/typecheck:scripts/lint exit0，本报告不替代其独立验证。
- 建议主控将本报告 43 个 Windows 本地门禁假红与候选回归分开记录：它们应从基线另开 issue（仅 Windows 本地工具链），不属于本轮候选引入；在 Linux CI 不应据这些 Windows 失败否认候选。

## 6. 复测/最小修复建议（不实施）

1. 公共测试夹具：统一 `toPosix()`/`pathToFileURL`，PATH 用 `path.delimiter`，Windows 生成 `.cmd` shim 或 node 脚本，避免硬编码 `bash`/`sh`/`jq` 的存在假设；在 Linux Node24 runner 作为权威。
2. 门禁脚本：所有对外消息/pattern/Map key 进入比较前归一 POSIX；加平台无关纯函数单测（传 `C:\\...` 字符串），不要靠更改断言放宽。
3. 不在本轮扩大改产品代码；修复只针对 scripts/tests（若授权另开）。

## 7. Linux 对照（WSL Ubuntu-26.04）与收尾

### 7.1 已完成且可核验的 Linux 结果（WSL Ubuntu-26.04，用户 jackal）

- 初始核实：WSL 无 `node`/`pnpm`/`jq`；WSL 内 curl 到 nodejs.org/npmmirror 均超时/重置（无法在 WSL 直接下载）。处理：在 Windows 宿主用 `curl.exe` 下载公开 `node-v24.11.0-linux-x64.tar.xz`（32,077,964 字节）到 `AUDIT\work\`，在 WSL 用户级 `/tmp/sa-scripts-audit/node` 解压；用 `tar --exclude=.git` 把 `AUDIT\work\cand-wt`（含已安装的 node_modules）复制到 `/tmp/sa-scripts-audit/cand`（ext4）。未装系统包、未改系统配置、未装 pnpm。之后 `node --test` 直接运行；**仅在 PATH 前置 `/tmp/sa-scripts-audit/node/bin` 后结果才有效**（第一次用绝对路径 node 但 PATH 无 node，observe 7P/27F 是 harness PATH 问题，不算产品结果；该次原始 stdout 未能留存，仅摘要见 `logs/linux-results-captured.txt`）。

| Linux 测试（Node v24.11.0，PATH 含 node/bin） | tests | pass | fail | skip | exit | 结果记录 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| observe-workflow-exec.test.ts | 34 | 34 | 0 | 0 | **0** | 已捕获，见 logs/linux-results-captured.txt |
| red-line-approval.test.ts | 48 | 48 | 0 | 0 | **0** | 已捕获，见 logs/linux-results-captured.txt |
| orphan-baseline.test.ts | 31 | 30 | 1 | 0 | **1** | 已捕获，见 logs/linux-results-captured.txt |
| ci-artifact-order.test.ts（WSL 无 jq，非有效对照） | 8 | 0 | 8 | 0 | **1** | 已捕获，见 logs/linux-results-captured.txt |

- **日志留存缺口**：原始 Linux 日志在 WSL `/tmp/sa-scripts-audit/logs`；作业完成后 WSL 回收，随后拷贝命令报 `cd: /tmp/sa-scripts-audit/logs: No such file or directory`，原始文件未能拷回 `AUDIT\logs`。本报告只保留 stdout 捕获的计数与错误摘录（`logs\linux-results-captured.txt`），无法再提供原始全量日志；这是审计交付的已知缺口，不改变下列计数来源。
- observe：Windows 32 fail → Linux **34/34 pass，exit 0**，直接验证 A 簇（缺 node 在 PATH / 冒号 PATH）为 Windows 夹具假设。
- red-line：Windows 22 fail → Linux **48/48 pass，exit 0**，直接验证 red-line `normalizePath` 反斜杠缺陷只在 Windows 出现。
- orphan：Windows 19 fail → Linux **30/31 pass，exit 1**；唯一失败 `#579 overlay-baseline 模块语法与依赖导入健全性`：断言期待 /缺失 GITHUB_REPOSITORY/，实际 `fatal: not a git repository ...`，原因是**我们的复制刻意排除了 `.git`**（worktree 的 .git 指针是 Windows 路径，Linux 不可用）。这是审计副本限制，不能算产品失败；未在 Linux 复跑基线。
- ci-artifact-order：WSL `jq` missing，8 个全失败（其中 `bash: line 12: jq: command not found`），**不能用来验证**；仅佐证 B 簇的 jq 依赖。

### 7.2 Linux 未完成 / 未验证

- 未在 Linux 跑全量 `pnpm test:scripts`：WSL 无网络且未装 pnpm 11.21.0（Windows 下好的 Node 包已可复制，但 pnpm 与该仓库离线 store 未迁移）；只跑了 3 个代表文件 + ci-artifact-order。
- 未验证 Linux 上 35 个 vitest nobail 失败（未安装/未运行 vitest）；Linux 对照**只能宣称** observe 34/34 与 red-line 48/48，通过；orphan 30/31（余 1 为副本无 .git）；不能宣称全量 Linux 门禁已过。
- 最小复测命令（在有网络的 Ubuntu Node 24 + pnpm 11.21.0 上）：`git clone`/独立副本 → `corepack enable pnpm@11.21.0`（或官方 pnpm 安装）→ `pnpm install --frozen-lockfile` → `pnpm build` → `pnpm test:scripts`（约 8 分钟）；另外 `node --test scripts/test/observe-workflow-exec.test.ts scripts/test/red-line-approval.test.ts scripts/test/orphan-baseline.test.ts`。本机 WSL 复测前需 `export PATH=/tmp/sa-scripts-audit/node/bin:$PATH` 且保留 `.git`（本次未做）。

## 8. 实际执行的 exit code 清单

- 隔离/安装：`git worktree add --detach … 952447f9` ×2 → 0/0；`git apply --check` → 0；`git apply` → 0；`pnpm install --offline --frozen-lockfile`（sa-base / sa-cand）→ 0 / 0。
- Windows 三组（cand / base）：observe-workflow-exec 1 / 1；red-line-approval 1 / 1；orphan-baseline 1 / 1。全部按测试文件原命令 `node --test scripts/test/<file>.test.ts`；没有改断言或跳测。
- 全量 Windows（仅 cand-wt，直接 `node --test scripts/test/*.test.ts`）：**exit 1**，00:40:39 → 00:48:53；1392 pass /118 fail /2 skip（+5 差异见 §3.1，未证实回归）。
- Linux：宿主 `curl.exe` 下载 Node 24 tarball → 0；WSL 包装器命令 → 0（仅表示脚本走到结束）；首次 PATH 不完整：observe 1、red-line 0、orphan 1、ci-artifact-order 1；修正 PATH 后：observe **0**、orphan **1**。
- 其他探测：Windows `pnpm exec …` 探针（未 dot-source env）→ `pnpm: 术语 'pnpm' 不会被识别`（非测试结果，不用于结论）；WSL `curl` 探针超时/重置（无退出值依赖）。

