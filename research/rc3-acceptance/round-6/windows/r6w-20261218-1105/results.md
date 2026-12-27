# 结果与可复核证据

- 日期：2026-12-18（Asia/Shanghai）
- RUN：`WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105`
- 统一环境：PowerShell 先 dot-source `RUN/scripts/env.ps1 -Slot gate` 或 `-Slot provider`，再在对应 worktree 执行。`A-41` 记录：worktree cwd、隔离的 TEMP/TMP/TMPDIR/DSH_HOME/DSH_AGENTS_HOME，PATH 前置本轮 `scripts/shim/pnpm.cmd`，Node v26.15.0（`D:\Apps\NodeJS\node.exe`），pnpm 11.21.0，直接 node 时 `npm_execpath` 不存在。
- 退出码口径遵循仓库规则：0 通过；1 判红；门禁 exit 2 是门禁故障而非测试红灯。下面的“未跑/跳过”不计通过。

## A.1 Windows gh 桩隔离：BLOCKED

- 两处相关测试依赖 POSIX：`scripts/test/observe-workflow-exec.test.ts` 用 bash 桩/WSL bash；`scripts/test/orphan-baseline.test.ts` 生成无扩展名的 `sh` `gh` 桩并以冒号拼 PATH。Windows PATH 用分号，前缀会变成无效 PATH 项，后面真正安装的 `gh.exe` 仍可用；扩展名缺失的脚本桩也不能由 CreateProcess 直接执行。R5 曾观察到这类测试落回真实 gh（HTTP 401/404）。
- 本轮新增本地 [gh-guard.cjs](scripts/gh-guard.cjs)（`NODE_OPTIONS=--require` 预加载，拦截 child_process 中的 gh 调用并写带 `R6_GH_GUARD_MARKER` 的 JSONL 后再抛 `R6_GH_GUARD`，不会调用真实 gh）。`A-02` 自测拦截了 `execFileSync`，marker 匹配，首个解析候选为 `C:\Program Files\GitHub CLI\gh.exe`（27 个 PATH 项）。
- `A-03` 用 guard 实跑 `orphan-baseline.test.ts` 的 `#718: overlay-baseline 查询 Workflow Runs 失败必须 fail-loud`：node --test exit 1，是预期的首个 gh 调用被 `R6_GH_GUARD` 拦截（stdout 中为 `/pulls` 首次调用），没有到达 Github CLI；`A-03-orphan-guard-probe.jsonl` 的 marker、cwd（temp/gate-tmp）、resolved 路径均匹配。说明这些测试在 Windows **不能保证 mock 隔离**，不是产品判红。
- 结论：mark **BLOCKED**。本轮没有修改这两个夹具、没有运行 `observe-workflow-exec` 或依赖 gh 的用例，也没有跑全量 `test:scripts`；安全范围仅下表和 A.2/A.3 的定向测试。详见 [A-01-gh-isolation.md](logs/A-01-gh-isolation.md)。

## A.2 / A.3 工程工具链：已修

### 修复前复现

| 日志 | 命令（槽 A，已激活 env） | exit | 修复前观察 |
|---|---|---:|---|
| [A-01-baseline-local-gate-changed.log](logs/A-01-baseline-local-gate-changed.log) | `node scripts/gate/local-gate.mjs --tier changed` | 2 | 首步 `spawnSync pnpm.cmd` EINVAL，step1 之外 40 步 skip，GATE-FAULT（41 步计划）。 |
| [A-01-baseline-verify-npm-layout.log](logs/A-01-baseline-verify-npm-layout.log) | `pnpm verify:npmlayout` | 1 | `pnpm ENOENT`，四包布局校验未能启动。 |
| [A-01-baseline-dir-imports-hard.log](logs/A-01-baseline-dir-imports-hard.log) | `node scripts/gate/verify-dir-imports.mjs --package dsh-mcp-manager --package dsh-notifier` | 1 | 21 条硬判据伪红（Windows 分隔符）。 |
| [A-01-baseline-dir-imports-soft.log](logs/A-01-baseline-dir-imports-soft.log) | 同上加 `--soft`（provider-usage） | 1 | 19 条软判伪红。 |
| [A-10-before-dir-imports-criteria.log](logs/A-10-before-dir-imports-criteria.log) | `node --test scripts/test/verify-dir-imports-criteria.test.ts` | 1 | 17 pass / 3 fail，client 子树未按 `/` 认领。 |

### 改动定位

- [scripts/lib/pnpm-cli.ts](../../../../../worktrees/r6-windows-gate/scripts/lib/pnpm-cli.ts)（新）：`resolvePnpmInvocation(options)`；非 win32 返回裸 `pnpm`；win32 先看 `npm_execpath` 的 pnpm JS 入口，否则遍历 PATH×PATHEXT 解析 pnpm 的 .cmd/.bat shim（展开 `%~dp0`/`%dp0%`）或 .exe/.com，得到 JS 入口后由 `process.execPath` 作为 command 传入。解析失败抛错，由调用方 fail-closed。
- [local-gate.mjs](../../../../../worktrees/r6-windows-gate/scripts/gate/local-gate.mjs) 与 [verify-npm-layout.ts](../../../../../worktrees/r6-windows-gate/scripts/gate/verify-npm-layout.ts)：复用该解析；运行参数为数组，未拼 shell 命令；保留显式 cmd 步骤、cwd/env、输出、退出码、fail-fast 与 exit 2 语义。
- [scripts/lib/dir-imports-path.ts](../../../../../worktrees/r6-windows-gate/scripts/lib/dir-imports-path.ts)（新）与 [verify-dir-imports.mjs](../../../../../worktrees/r6-windows-gate/scripts/gate/verify-dir-imports.mjs)：`toPosixRelative` 与 `isClientSubtreeSource`，`client/` 只匹配精确子树；硬/软门禁与基线未放宽、未写基线。
- 回归：新增 [pnpm-cli.test.ts](../../../../../worktrees/r6-windows-gate/scripts/test/pnpm-cli.test.ts)（8 项）、[dir-imports-path.test.ts](../../../../../worktrees/r6-windows-gate/scripts/test/dir-imports-path.test.ts)（4 项）；[local-gate-exit.test.ts](../../../../../worktrees/r6-windows-gate/scripts/test/local-gate-exit.test.ts) 与 [verify-dir-imports-criteria.test.ts](../../../../../worktrees/r6-windows-gate/scripts/test/verify-dir-imports-criteria.test.ts) 各加 2 项（覆盖无 npm_execpath、含空格 shim、exit 2 不执行后续步骤、client 相似前缀/真实违规仍判红、`--write-baseline` 拒绝）。[scripts/README.md](../../../../../worktrees/r6-windows-gate/scripts/README.md) 仅补两条 lib 索引。

### 最终验证（子代理与主控均执行）

| 日志 | 命令（槽 A） | exit | 结果 |
|---|---|---:|---|
| [A-37-targeted-tests-after-lint-refactor.log](logs/A-37-targeted-tests-after-lint-refactor.log) / [A-50-lead-rerun-four-files.log](logs/A-50-lead-rerun-four-files.log) | `node --test` 上述四份测试（子代理 final / 主控重跑） | 0 / 0 | 44 tests：43 pass、1 skip、0 fail（既有 Windows 无 POSIX SIGKILL 的 1 项 skip）。 |
| [A-36-lint-after-refactor.log](logs/A-36-lint-after-refactor.log) / [A-52-lead-lint.log](logs/A-52-lead-lint.log) | 子代理 `pnpm lint` / 主控 `node tools/lint/bin/lint.mjs` | 0 / 0 | 1014 文件，error 0、warning 0。 |
| [A-35-typecheck-scripts-after-refactor.log](logs/A-35-typecheck-scripts-after-refactor.log) / [A-51-lead-typecheck-scripts.log](logs/A-51-lead-typecheck-scripts.log) | `pnpm typecheck:scripts` | 0 / 0 | tsc 无报错。 |
| [A-31-verify-scripts-index.log](logs/A-31-verify-scripts-index.log) / [A-53-lead-verify-scripts-index.log](logs/A-53-lead-verify-scripts-index.log) | `pnpm verify:scripts-index` | 0 / 0 | 索引 133 条存在，引用面 116 条已登记；剩余仅报告项。 |
| [A-40-build.log](logs/A-40-build.log) | `pnpm build` | 0 | 修后重建通过。 |
| [A-42-pack-check.log](logs/A-42-pack-check.log) | `pnpm pack:check` | 0 | manifest、四个 tarball、聚合包 PASS。 |
| [A-43-verify-npm-layout-pnpm-run.log](logs/A-43-verify-npm-layout-pnpm-run.log) / [A-44-verify-npm-layout-direct-node.log](logs/A-44-verify-npm-layout-direct-node.log) | `pnpm verify:npmlayout` / 直接 `node scripts/gate/verify-npm-layout.ts`（npm_execpath=False） | 0 / 0 | 四包各两次 PASS；直接 node 入口也通过。 |
| [A-45-verify-dir-imports-hard.log](logs/A-45-verify-dir-imports-hard.log) | `node scripts/gate/verify-dir-imports.mjs --package dsh-mcp-manager --package dsh-notifier` | 0 | 两包 PASS（manager 122 TS/107 扫/18 interface；notifier 152/119/10）。notifier crossModuleRefs 132→实测131 只报告，未写基线、不判红。 |
| [A-46-verify-dir-imports-soft.log](logs/A-46-verify-dir-imports-soft.log) | `node scripts/gate/verify-dir-imports.mjs --package dsh-provider-usage --soft` | 0 | provider-usage 软闸 PASS（119 TS/98 扫/15 interface）。 |
| [A-38-related-guard-tests.log](logs/A-38-related-guard-tests.log) | `node --test` 五份相关守卫测试 | 1 | 94 tests，91 pass / 3 fail；3 个失败均在未改的 gate-wiring 相关测试，详见 issues。 |
| [A-48-final-status.log](logs/A-48-final-status.log) | git status/diff/--check | 0 | diff --check 无输出。 |

### A.4 local-gate --tier changed 实测

- 隔离自检 [A-41](logs/A-41-isolation-check.log)：worktree cwd，TEMP/TMP/TMPDIR、DSH_HOME、DSH_AGENTS_HOME 均指向 RUN/temp/gate-*；pnpm.cmd 来自 RUN/scripts/shim；node v26.15.0；pnpm 11.21.0；[redacted]=False（exit 0）。
- [A-47](logs/A-47-local-gate-changed.log)：`node scripts/gate/local-gate.mjs --tier changed` **exit 1**（不是 exit 2）。首次行显示 tier=changed 升级到 pr，base=origin/main，变更文件=44；命中 shared/scripts/.github/包管理文件后计划 41 步。
- 第 1 步实跑为 `D:\Apps\NodeJS\node.exe` 加解析出的 pnpm JS 入口与参数数组（无 EINVAL），build **exit 0**。第 2 步 `test ./packages/dsh-mcp-manager` **exit 1**：Vitest Test Files 7 failed / 114 passed（121），Tests 15 failed / 1975 passed（1990）。随后输出“退出码 1 —— 后续步骤不再执行（fail-fast）”；摘要显示其余 **39 步 skip**，整体“结果：FAIL”，local-gate exit 1。
- 这 15 个失败位于未改的 dsh-mcp-manager 既有测试：e2e smoke-apply-shape（enabled:false）、smoke-config-post-shape（#125）、integration apply-listeners-shape，以及 catalog/file-io/unit-shape-store-save/upgrade/storage-layout 中 Windows 权限位（期望 0600 实得 438/384 类）、目录 rename EISDIR 实得 EPERM、tmp 枚举 ENOENT 等。没有修改、skip 或放宽这些测试；本轮也没有可用的 local-gate 修复前完整基线（修复前首步就 EINVAL exit 2），因此只记为首个真实阻塞，不冒称全部历史或全部新回归。

## B. USG-BUG-01：已修并完成定向/宿主闭环

### 复现与最小改动

- R4 原始证据 [round-4 issues.md](../../../round-4/r4-20261217-221006/issues.md)（第 46–53 行）记录：providers 含 `__proto__` 时 inspect/add 200、enabled 缺键、stats 504 timeout 等。本轮没有重启旧代码完整宿主复现 504，不冒充实测。`B-baseline-unit-red.log` 修复前 unit exit 1（7 failed files / 67 passed，共 74 files；Tests 12 failed / 3249 passed / 20 skipped），新增 unit 8 项中 6 项红，证明测试覆盖了缺陷。
- B 改动：`packages/dsh-provider-usage/src/shared/contracts.ts:149` 新增 `isObjectPrototypeName(name) = Object.hasOwn(Object.prototype, name)`；`isProviderList` 逐项拒绝 Object.prototype 自有键，diagnostic 给“providers 不可包含对象原型保留名（如 __proto__、constructor）”。`prototype` 不是自有键，保持合法；这是按原型自有属性的机制判据，不是新增黑名单。
- `shared/interface.ts:25` 只在门面转出 helper 给 server 侧，不改包公开导出面。`server/data-routes/adapters.ts:103` 的 `parseSelectRequest` 在 clearing 早返前拒绝保留名（坏切换/清空 400，正常名清空仍合法）。`server/registry/registry.ts:250` select 顶层拒绝保留名，`:301` 的 `snapshot.enabled` 改用 `Object.create(null)`。`server/registry/user-adapters.ts:291` 的 `adapterStateMap` 改用 `Object.create(null)`。`server/pipeline/stats-service.ts:199` 的 `merged` 改为 `Object.create(null)` 后 `Object.assign(saved.state)`，避免普通对象展开丢 own `__proto__`。
- 旧数据安全：readAdapterStateResult 会把旧 state 的自有 `__proto__` 原样读出，不删除/隔离/改写旧文件；registry 启动恢复时它不在候选中，给出“恢复启用选择失败 … 未改写当前启用关系”诊断，正常映射照常恢复。随后正常选择落盘会保留旧键，不污染原型。
- 新增 [unit provider-name-safety.test.ts](../../../../../worktrees/r6-windows-provider/packages/dsh-provider-usage/test/unit/registry/provider-name-safety.test.ts)（8 tests）与 [integration provider-name-safety.test.ts](../../../../../worktrees/r6-windows-provider/packages/dsh-provider-usage/test/integration/registry/provider-name-safety.test.ts)（3 tests，真实临时目录/handlers/registry/StatsService，覆盖 add/select/clear、重启、拒绝无部分写入、旧坏清单与 own `__proto__` 原样保留）。无网络、无真实凭据。

### 最终验证与基线

| 日志 | 命令（槽 B，统一 env） | exit | 结果 |
|---|---|---:|---|
| [B-final-targeted-unit.log](logs/B-final-targeted-unit.log) / [B-lead-rerun-unit.log](logs/B-lead-rerun-unit.log) | `node node_modules/vitest/vitest.mjs run --project unit packages/dsh-provider-usage/test/unit/registry/provider-name-safety.test.ts`（子代理 / 主控） | 0 / 0 | 1 file，8 tests passed。 |
| [B-final-targeted-integration.log](logs/B-final-targeted-integration.log) / [B-lead-rerun-integration.log](logs/B-lead-rerun-integration.log) | 同 vitest `--project integration` 对应 integration 文件 | 0 / 0 | 1 file，3 tests passed（stderr 的坏适配器拒收日志为预期）。 |
| [B-final-typecheck.log](logs/B-final-typecheck.log) / [B-lead-typecheck.log](logs/B-lead-typecheck.log) | cwd 包目录 `pnpm typecheck` | 0 / 0 | tsc --noEmit 通过。 |
| [B-final-build.log](logs/B-final-build.log) / [B-lead-build.log](logs/B-lead-build.log) | cwd 包目录 `pnpm build` | 0 / 0 | bundle host 完成；主控重建后 `lib/index.js` SHA-256 仍为 `C5EB1A62D24FF601D2B498290824FC906AFB068829A1FD86A91F1FE86D8D7BF4`。 |
| [B-final-lint.log](logs/B-final-lint.log) / [B-lead-lint.log](logs/B-lead-lint.log) | 根 `node tools/lint/bin/lint.mjs` | 0 / 0 | 1012 文件，error 0、warning 0，抑制 116。 |
| [B-final-contract-provider.log](logs/B-final-contract-provider.log) / [B-lead-contract-provider.log](logs/B-lead-contract-provider.log) | `pnpm contract --packages dsh-provider-usage` | 0 / 0 | 仅 provider scope（1/4 包）PASS：产物、仅类型导入、客户端契约、config-matrix、catalog-peers；不是根全量 contract。 |
| [B-unit-full-1.log](logs/B-unit-full-1.log) | cwd 包目录最终 `pnpm test` | 1 | 75 files：5 failed / 70 passed；Tests 7 failed / 3791 passed / 8 skipped。 |
| [B-clean-baseline-hotreload.log](logs/B-clean-baseline-hotreload.log) | 干净候选导出副本单跑未改 hotreload 用例 | 1 | 1 failed / 11 passed，同样 `expected v2 to be v1`，支持非本轮引入。 |

- 7 个全包失败都在未改文件：integration history/composition-root（文件 0600 权限断言）、integration upgrade/upgrade-chain、unit registry/hotreload（等长同 mtime 重写未切换）、unit registry/registry-pure（removableBackupFiles、isUntraversedPath 2 项）、unit report/report-executor（2 项，chmod 权限类）。前四类除 hotreload 外修复前红基线 B-baseline-unit-red 也失败；hotreload 用干净候选导出副本单跑同红。未放宽/跳过测试。
- 干净基线全包对照未跑成：在 `RUN/temp/provider-work/clean-baseline` 用 junction 复用 node_modules 后执行 pnpm test 被 `ERR_P[redacted]` 拒绝 exit 1（[B-clean-baseline-test.log](logs/B-clean-baseline-test.log)）；只完成了 hotreload 单文件干净对照，不能宣称干净基线全包一致。
- 早期根 `pnpm contract` / `pnpm test:contract` exit 1 是未改的其他包缺 `lib/client.js`；provider scope 已过，但根全量未过，不藏。早期 typecheck-1 因 shared 未构建 fail，后已重建最终 typecheck 通过。

### 真实 DSH 0.3.0-rc.3 隔离宿主与 UI

- 启动真实宿主入口：`WORKSPACE/dsh-plugin-hub/research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`，Node v26.15.0；每次独立临时 DSH_HOME/DSH_AGENTS_HOME、127.0.0.1 回环端口、合成适配器目录（`RUN/temp/provider-work`）、无网络/真实凭据，未使用日常 dsh.cmd/profile。脚本见 `RUN/temp/provider-work/host-verify1.mjs`、`host-verify2*.mjs`。
- 第一实例（B-report 记录端口 11787、PID 50068；`HOST_VERIFY1_OK`，[日志](logs/B-host-verify-1.log)）：初始 enabled 仅 3 个 builtin；正常 inspect/add synthetic `host-good-adapter`（providers `normal-one`、`normal-two`、`prototype`）200 并全部出现在 enabled/host；坏 `__proto__` 混合 providers 和 `constructor` 的 inspect/add 均 422 `invalid-adapter`，detail 含“对象原型保留名”；拒绝前后 adapter-state.json hash `532b32c9…b769`、user-adapters.json hash `7891e18e…c01e` 字节不变、host/enabled 不变；select 或清空保留名 400，正常清空/恢复 200 并落盘；stats 对 `__proto__`/`constructor` 200 stale ok:false configured:false reason no-adapter error:null（不再 504），normal-one 200 fresh ok:true configured:true。
- 真实 Edge UI（B-report 第 5.2 节；主控未另开浏览器复核）：Headless Edge 打开真实插件配置页，看到 normal-one/normal-two/prototype 的 host-good-adapter 启用映射，无保留名行；Page.reload 后 window marker 为 undefined 证明真实刷新，再次进入配置仍保持相同映射。配置大 DOM 的一次 Page.captureScreenshot 20 秒 timeout 未生成该截图；DOM/配置断言已落盘，非产品失败。UI 相关证据文件名见 [B-report.md](logs/B-report.md)。
- 重启 + 旧坏状态：停第一实例后向隔离 adapter-state.json 注入 own `"__proto__":"host-good-adapter"`（[B-host-verify-2-seed.log](logs/B-host-verify-2-seed.log)），hash 变 `7a50e09d…3b30`，user-adapters hash 仍 `7891e18e…c01e`；同 DSH_HOME 启动第二实例（B-report 记录端口 4140、PID 19496；`HOST_VERIFY2_OK`，[日志](logs/B-host-verify-2.log)）：health/adapters 200，enabled 不含 own `__proto__`，errors 有该坏键不在当前候选的恢复诊断且说明未改写；raw 文件 own `__proto__` 仍保留、hash/list hash 未变；stats `__proto__` 200 stale no-adapter，normal-one 200 cached；正常 clear/restore 后 raw hash 回到 seed `7a50e09d…3b30`、list 不变，旧键没有被删。
- 清理：子代理称停止自建 DSH/Edge 后 `SELF_TEST_REMAINING=0`；主控与收尾检查见 [issues.md](issues.md) 的“清理与收尾自检”。

## 补丁复核

- [A-61-patch-clean-apply.log](logs/A-61-patch-clean-apply.log)：候选树 `3694560e…` 解压副本上 A check/apply 0，10 文件哈希逐一相同。 
- [B-61-patch-clean-apply.log](logs/B-61-patch-clean-apply.log)：B check/apply 0，8 文件哈希逐一相同。
- [AB-01-combined-apply.log](logs/AB-01-combined-apply.log)：干净候选先 A 后 B，A check/apply 0，B after A check/apply 0，18 文件对比 `DIFF_COUNT=0`；最终 A/B SHA-256 与 `patches/SHA256SUMS.txt` 一致。
- 最终 A Hash 以 [A-62-final-hash.log](logs/A-62-final-hash.log) 为准（`187EAE…EF34EF`）；A-60 的旧行来自首次 CRLF 草稿，已废弃。

## 收尾自检

- [WIN-FINAL-01-checks.log](logs/WIN-FINAL-01-checks.log)（由 [final-checks.ps1](scripts/final-checks.ps1) 生成，采样 `2026-12-18T11:41:29+08:00`）：main 仍在 `952447f9eda5ad6f388d12484fc1238dfe413d06`、branch=main、status 0 行；gate/provider 的 HEAD 同为主候选 HEAD，index tree 都是 `3694560e4ca6b7852d0c4ee5fe388d487d532f92`，cached 34 文件 `+253/-73`。gate 工作区相对候选为 6 个 tracked 修改 + 4 个 untracked；provider 为 6 个 tracked 修改 + 2 个 untracked；两者 `git diff --check` 均 exit 0，各自 `git apply --reverse --check` 均 exit 0。
- 同上日志：两份补丁 SHA-256 与 [SHA256SUMS.txt](patches/SHA256SUMS.txt) 一致；原 34 文件候选补丁 SHA-256 仍 `E8E33E8E…34850F`。CommandLine 匹配本轮标记的 node.exe/msedge.exe 数量 **0**，11787/4140/9333 监听数 **0**。[WIN-FINAL-02-doc-jobs.log](logs/WIN-FINAL-02-doc-jobs.log)：三份报告本地链接全存在、无 running/stopping job（只有一条更早已完成的旧 job）。
- [handoff/README.md](../../../../../handoff/README.md) 已先重读再仅更新 Windows 的当前决策、L4、阶段说明、Windows 快照、USG/工程门禁两行和阶段记录；回读确认 lab-host/Linux 及其阶段记录保留，handoff 本地链接全存在。
