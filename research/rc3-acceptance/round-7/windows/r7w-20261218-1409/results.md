# 第七轮 Windows 结果与可复核证据

日期：2026-12-18（Asia/Shanghai）。RUN：`WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409`。本文只记录实际跑过、实际退出码和明确未跑项；未跑不计通过。汇总和最终判断见 [README.md](README.md)，未关闭项见 [issues.md](issues.md)。

## 1. 隔离环境与边界

- 操作系统：Windows 原生；仅使用本机 Node `v26.15.0`（`D:\Apps\NodeJS\node.exe`）与本轮 shim 指向的 pnpm 11.25.0。安装按仓库锁定的 packageManager 使用 pnpm 11.21.0（`logs/C-01-install.log`、`logs/INSTALL-01-pnpm-install.log` 的完整输出；两者分开记账）。
- [scripts/env.ps1](scripts/env.ps1) 按槽位把 TEMP、TMP、TMPDIR、DSH_HOME、DSH_AGENTS_HOME 指向 RUN 下独立 `temp/<slot>-*`，并前置本轮 `scripts/shim` 的 pnpm 包装。最终验收槽为 `final`；中途验证槽为 `verify`、`dev`、`reverse`。无用户 profile 写入、无真实凭据。
- 所有源码验证在 `worktrees/r7-windows-final`（最终组合）与 `worktrees/r7-windows-verify`（隔离复验）；MCP 2×2 在 `worktrees/r7-windows-mcp` 的冻结 PA 状态进行。旧第六轮树及其他对话工作树只读、未修改。未操作 lab-host、Linux、WSL、Docker。
- 主 checkout 最终 `HEAD=952447f9eda5ad6f388d12484fc1238dfe413d06`、`status --porcelain` 0 行。final/verify 均 detached HEAD 同基线、status 60 行（未提交的候选改动），reverse2 干净回基线。未执行 commit、push、merge、tag、release。

## 2. 组合应用、哈希与反向检查

权威日志：[REV-03-final-formatted-apply-reverse-check.log](logs/REV-03-final-formatted-apply-reverse-check.log)，脚本 [scripts/final-reverse-check-formatted.ps1](scripts/final-reverse-check-formatted.ps1)。它从 new worktree 基线开始：

1. 校验 P、A、A2、B 四份 SHA-256；每份先 `git apply --binary --check` 再 `git apply --binary`，全部 exit 0。
2. 按 P → A → A2 → B 后，组合树 `8db38dc3f1f0fd2480db222101d95cd678a2a202`；`COMBINED_FILES=60`、`COMBINED_NUMSTAT=2228/136`、完整 diff `--check` exit 0。清单 [final-combined-files.tsv](artifacts/final-combined-files.tsv) 与 [final-combined-numstat.txt](artifacts/final-combined-numstat.txt)。
3. 反序 B → A2 → A → P 的每份 `apply -R --binary --check` 和 `apply -R --binary` 均 exit 0；`AFTER_REVERSE_STATUS_COUNT=0`，`AFTER_REVERSE_HEAD=952447f9...`，`AFTER_REVERSE_INDEX_TREE=9a4ba555e0381bbfeca402e658212473bb5ad01d` 等于 `BASE_TREE`，`RESULT=PASS`。

补丁与摘要：

| 项 | 文件 | SHA-256 | 备注 |
|---|---|---|---|
| P | [rc3-stabilization.patch](../../../stabilization/rc3-stabilization.patch) | `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F` | 第五轮冻结输入，未改 |
| A | [A-windows-gate.patch](../../../round-6/windows/r6w-20261218-1105/patches/A-windows-gate.patch) | `187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF` | 第六轮冻结输入，未改 |
| A2 | [A2-windows-posix-fixture-and-mcp-isolation.patch](patches/A2-windows-posix-fixture-and-mcp-isolation.patch) | `6B2D764DDD4B71A39F4F3135DE6678D29A94D23560371EC163842FA651460FCE` | 本轮唯一新候选，10 文件 +582/-55，相对 P+A |
| B | [B-provider-usage-usg-bug-01.patch](../../../round-6/windows/r6w-20261218-1105/patches/B-provider-usage-usg-bug-01.patch) | `41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791` | 第六轮冻结输入，未改 |
| PA 快照 | [PA-baseline-snapshot.patch](patches/PA-baseline-snapshot.patch) | `3B6133E434FF45C788D94B20D34A11B68EA4B9F262EB3B92B42F310AAD6B226C` | 基线到 P+A 的 44 文件完整快照，仅供审计；不是最终增量 |

中间树：P+A 树 `d5eeb0c0aee9c35b65dddcb10d0b63397c1674de`；加上格式化后的 A2 为 `75451487e3f2418dca563c6a15cc5627739c22f9`；再加 B 为最终组合树 `8db38dc3f1f0fd2480db222101d95cd678a2a202`。基线树 `9a4ba555e0381bbfeca402e658212473bb5ad01d`。

过程留档注意：`APPLY-01-patch-sequence.log` 是旧 7 文件 A2 时期的中间记录，`C-*` 是后续隔离/格式化前的阶段记录；它们不作为最终验收依据。最终唯一有效 A2 是上表文件。早期中间补丁在 `patches/superseded/`；`PA-baseline-snapshot.incomplete-untracked-missing.patch` 已知漏掉 A 的未跟踪新文件，仅留错误样本，不能应用。

## 3. 最终工程验证

最终组合 candidate 在 `worktrees/r7-windows-final` 上运行；驱动脚本为 [scripts/final-core-validations.ps1](scripts/final-core-validations.ps1)、[scripts/final-targeted-tests.ps1](scripts/final-targeted-tests.ps1)、[scripts/final-local-gate.ps1](scripts/final-local-gate.ps1)。每个命令的 stdout/stderr 与退出码落盘到 `logs/FINAL-*.log` 与 `.exit.txt`。最终证据如下：

| ID | 命令摘要 | exit | 实得结果 |
|---|---|---:|---|
| FINAL-03 | `pnpm build` | 0 | 构建通过；完整输出见[日志](logs/FINAL-03-build.log) |
| FINAL-04 | `pnpm typecheck` | 0 | 通过 |
| FINAL-05 | `pnpm typecheck:scripts` | 0 | 通过 |
| FINAL-06 | `pnpm lint` | 0 | 1018 files，0 error / 0 warning，116 suppressed |
| FINAL-07 | `pnpm contract` | 0 | 通过；有 README missing-doc-key 警告，无失败；见[日志](logs/FINAL-07-contract.log) |
| FINAL-08 | `pnpm test:contract` | 0 | 11 个测试文件 / 385 tests 通过 |
| FINAL-09 | `pnpm pack:check` | 0 | manifest 与四包 tarball + 聚合包检查通过 |
| FINAL-10 | `pnpm verify:npmlayout` | 0 | 经本轮 pnpm 入口解析通过 |
| FINAL-11 | 直接 `node scripts/gate/verify-npm-layout.ts` | 0 | 无 `npm_execpath` 也通过 |
| FINAL-12 | `node scripts/gate/verify-dir-imports.mjs --package dsh-mcp-manager --package dsh-notifier` | 0 | 两包硬判通过；notifier crossModuleRefs 132→实测131 仅报告，不改基线 |
| FINAL-13 | 同上 provider-usage `--soft` | 0 | 软判通过 |
| FINAL-14 | `pnpm aggregate:check` | 0 | 四个子包一致 |
| FINAL-20 | `pnpm format:check` | 0 | `All matched files use Prettier code style!` |
| FINAL-17 | 13 份脚本定向测试，`node --test`（gh/sh/git 替身预载） | 0 | 217 tests，216 pass，0 fail，1 skipped；gh guard 命中日志不存在，fixture 命中 88 行 |
| FINAL-18 | B 定向 unit（Vitest） | 0 | 1 file / 8 tests passed |
| FINAL-19 | B 定向 integration（Vitest，清除 NODE_OPTIONS） | 0 | 1 file / 3 tests passed |

FINAL-17 的 13 个脚本测试为：`gate-wiring.test.ts`、`gate-wiring-lib.test.ts`、`mjs-freeze-guard.test.ts`、`verify-npm-layout.test.ts`、`forbid-raw-exit2.test.ts`、`dir-imports-path.test.ts`、`local-gate-exit.test.ts`、`local-gate-steps.test.ts`、`pnpm-cli.test.ts`、`observe-workflow-exec.test.ts`、`orphan-baseline.test.ts`、`windows-posix-fixture.test.ts`、`verify-dir-imports-criteria.test.ts`。1 个 skipped 是既有 Windows 无 POSIX SIGKILL 语义的信号用例，不计通过。见 [FINAL-17-targeted-script-tests.log](logs/FINAL-17-targeted-script-tests.log) 与 [FINAL-17-fixture-hits.jsonl](logs/FINAL-17-fixture-hits.jsonl)。

最终 format:check 前曾发现 5 个本轮改动文件未符合 Prettier；只在 final/verify/dev 这 5 文件运行格式化，未动断言/阈值，重生成 A2 补丁、组合树与哈希后再做上述全套复验。失败前旧日志保存在 `logs/pre-format-superseded/`，旧中间补丁在 `patches/superseded/`，均不作为最终结果。

## 4. local-gate 实际结果与红灯

- [FINAL-15-local-gate-changed-dryrun.log](logs/FINAL-15-local-gate-changed-dryrun.log)，exit 0：tier=changed 升级 pr，base=origin/main，变更文件 60；命中 `dsh-mcp-manager`, `dsh-notifier`, `dsh-plugins-all`, `dsh-provider-usage`, `dsh-verify-isolated` 且因全局面回退全量。列出约 41 步（含 build、5 包 test/typecheck、契约、lint、脚本自测等），最后 `--dry-run：未执行`。
- [FINAL-16-local-gate-changed.log](logs/FINAL-16-local-gate-changed.log)，**exit 1**（[exit txt](logs/FINAL-16-local-gate-changed.exit.txt)）：build exit 0；第 2 步 `test ./packages/dsh-mcp-manager` exit 1。Vitest `Test Files 4 failed | 117 passed (121)`，`Tests 12 failed | 1978 passed (1990)`。随后 `因首个失败跳过 39 步`，总结 `结果：FAIL`。
- 4 个失败文件（全部不在本轮改动清单，且为第六轮已见旧红）：`packages/dsh-mcp-manager/test/unit/catalog.test.ts`（1：removeRootEntry 写回失败仅 warn 计数/无 tmp 残留）；`.../test/unit/file-io.test.ts`（5：0600/0644/0700 期望 POSIX permission bits 实得 438；目录 rename 期望 EISDIR 实得 EPERM 两项）；`.../test/unit/unit-shape-store-save.test.ts`（4：save 失败 tmp ENOENT/scandir victim、rename EPERM/EBUSY 重试后 mode、显式 path mode）；`.../test/unit/upgrade/storage-layout.test.ts`（2：搬移/空形态 mode）。
- 第六轮同一 manager 全集是 15 failed / 7 文件（1975 passed），其中 3 个失败文件就是本轮已隔离的 `smoke-apply-shape`、`smoke-config-post-shape`、`apply-listeners-shape`；本轮这 3 个文件通过，剩余仍为同样 4 个文件 12 项。无证据表明候选新增 manager 失败；仍未做全仓干净基线全量对照。
- 退出码语义：exit 1 是具体断言失败的可信判红，不是 exit 2 门禁故障。39 个未执行步骤是未知，不计通过；[README.md](README.md) 已单列，不宣称 full gate 全绿。

## 5. MCP 四组对照与隔离修复

### 5.1 正式 2×2

由只读子代理在 `worktrees/r7-windows-mcp` 完成；未改源码，DATA 与命令在 [mcp/](mcp/README.md)。只将 polling=false 两个干净块合并为正式 n：共 24 run（每组 6）、480 个测试实例，仅 MCP 三文件 / 20 tests：

| 组 | DSH_HOME | 并行 | 失败 run / 6 | 测试 pass / fail | 退出码 |
|---|---|---|---:|---|---|
| A | 共享 | 多文件并行 | 2 | 118 / 2 | 0,0,1,0,1,0 |
| B | 共享 | 串行 | 0 | 120 / 0 | 全 0 |
| C | 每文件独立 | 多文件并行 | 0 | 120 / 0 | 全 0 |
| D | 每文件独立 | 串行 | 0 | 120 / 0 | 全 0 |

A 的两次失败（A-3 `smoke-config-post-shape` 与 A-5 `smoke-apply-shape`）均为 `EPERM rename`、errno -4048，目标为同一共享 `DSH_HOME` 的 `@wingsky-1/dsh-mcp-manager/version`；当时两测试套件时间重叠（约 51ms / 53ms），至少两个 worker 进程活着。仅删并行或仅分家 home 都没有失败。探索性带文件轮询的尝试（7 个失败）不计 n，也不用于产品归因；详见 [mcp/matrix.md](mcp/matrix.md) 的局限和证据目录。

### 5.2 最小测试隔离与复核

A2 只改三个 MCP shape 测试夹具：在 import 包入口前以 `mkdtempSync` 建每文件独立 `DSH_HOME`，保存/设置环境，顶层动态 import，afterAll/finally 恢复/清理。不修改产品实现、断言或测试选择。结果：

- [D-01-mcp-isolation-targeted.log](logs/D-01-mcp-isolation-targeted.log) / [exit](logs/D-01-mcp-isolation-targeted.exit.txt)：3 files / 20 tests passed，exit 0。
- [D-02-mcp-isolation-regression.log](logs/D-02-mcp-isolation-regression.log) / [exit](logs/D-02-mcp-isolation-regression.exit.txt)：在共享 gate 环境、`--maxWorkers=3` 下连续 12 次，每次 3 files / 20 tests pass；run 1..12 exit 全 0，`runs=12 failedRuns=0`。
- 真实 final gate 的 manager 全集也显示这三目标文件未失败（总 121 文件，仅 4 个未改 unit 文件失败）；正式 gate 未到脚本自测，因此不能用它证明 fixture 守卫命中，fixture 命中由 FINAL-17 单独证明。

**归因边界**：综合证据更支持夹具跨文件共享 DSH_HOME + 并行争用；不能据此断言一般产品缺陷，也不能证明多进程同写同一 DSH_HOME 的产品级承诺。n=6/组且独立环境零失败，只是同条件强证据，不是零风险保证。若未来要求多进程写同一 home 的产品契约，应另外立项验证。

## 6. gh 守卫与 B integration 的工具交互

- 最终脚本定向用 r6 冻结的 [gh-guard.cjs](../../../round-6/windows/r6w-20261218-1105/scripts/gh-guard.cjs) 预载（`NODE_OPTIONS=--require`）。[FINAL-15-gh-guard-selftest.log](logs/FINAL-15-gh-guard-selftest.log) exit 0、命中 JSONL 有 marker；FINAL-17 的真实脚本测试 88 条命中来自 Windows POSIX fixture 替身，gh 守卫 JSONL 不存在（零真实 gh 调用），fixture log 见上。
- 诊断中发现：同一个 r6 gh 守卫预载会让 B 的 provider-usage integration 三目标 3/3 fail（期望读回 `route-safe-adapter` 实得空、临时文件 ENOENT 等，guard 日志不存在），[DIAG-01](logs/DIAG-01-b-integration-under-gh-guard-FAILED.log) / [DIAG-02](logs/DIAG-02-b-integration-under-gh-guard-repro-FAILED.log)；清除 `NODE_OPTIONS` 后 FINAL-19 3/3 pass。未定位到 guard 内部具体机制，不把该失败算作 B 回归或产品缺陷。只把守卫限定在需要脚本夹具隔离的 node tests，并随后清除；未来不得无差别把该 preload 套在 B integration 上。

## 7. 收尾与环境状态

- 最终 main 仍基线、干净；final/verify 候选状态 60 项未提交；reverse2 回基线干净；worktree 列表保留旧树和本轮新树，不清理他人或旧证据。无提交/推送/合并/发布，无版本号、锁文件、CI、发布脚本改动。
- 交付文本证据已脱敏：本地用户名替换为 `REDACTED_USER`，变化清单见 [SANITIZE-01-redaction.log](logs/SANITIZE-01-redaction.log)。常见 token/Bearer 模式扫描 0 命中；未把凭据、env 原文写入日志。随后生成的 [SHA256SUMS.txt](SHA256SUMS.txt) 对脱敏后文件校验。
- 旧第六轮遗留（本轮未扩修）：B 全包仍有 7 个旧 Windows 测试失败、发布脚本 `collect-tgz-evidence.mjs` 仍静态裸 pnpm、部分其他平台/全量测试未跑。详见 [issues.md](issues.md) 与 [第六轮 issues](../../../round-6/windows/r6w-20261218-1105/issues.md)。
