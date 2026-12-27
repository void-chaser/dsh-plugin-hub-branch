# Windows 第七轮：工程基础收尾与 A2+B 组合候选验证

日期：2026-12-18（Asia/Shanghai）。RUN：`WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409`。状态：本地增量，已验收留证；未提交、未推送、未合并、未发布。

## 结论先行

1. **A2 + B 可以一起进入受控候选复验。** 在基线 `952447f9` 上按 P → A → A2 → B 叠加，组合树 `8db38dc3f1f0fd2480db222101d95cd678a2a202`，60 个文件，+2228/-136。解包后 build、typecheck、lint、format、contract、test:contract、pack:check、npm 布局、dir-imports、aggregate，以及本轮 A2、B 定向测试均有真实 exit 0 证据。**这不是可合并或可发布放行。**
2. **local-gate 退出码是可信判红，不是工具故障，也不是全绿。** 最终 `local-gate --tier changed` exit 1：build exit 0；首个失败 `test ./packages/dsh-mcp-manager` exit 1。Vitest 4 failed files / 117 passed（121），12 failed / 1978 passed（1990）；fail-fast 后 39 步 skipped。剩余 12 个失败都在本轮未改的 MCP manager unit 测试，属于第六轮已见的 Windows mode / rename / tmp 语义红灯；第六轮 15 个中本轮隔离的 3 个目标文件已转为通过。
3. **MCP 的 2×2 证据支持测试夹具的跨文件共享 DSH_HOME + 并行争用，不足以断言普遍产品缺陷。** 正式 n 为每组 6 run：A（共享 + 并行）2/6 run 失败，B（共享 + 串行）、C（每文件独立 + 并行）、D（独立 + 串行）均 0/6。详见 [mcp/README.md](mcp/README.md) 与 [mcp/matrix.md](mcp/matrix.md)。
4. **可以结束第七轮 Windows 工程基础收尾，把后续工作重心转到 Notifier 的用户价值与体验验证。** 这里结束的是本轮 A2/B 收尾及归因工作，不是宣告 Windows 工程全绿。剩余 12 个旧红、39 个未执行的门禁步骤和第六轮未修 Windows 失败必须作为未关闭工程债务 / 发布阻断继续保留；在这些解除且获提交、合并、发布授权之前，候选保持不可合并、不可发布。

## 输入、边界与补丁顺序

仅 Windows 原生环境。未介入 lab-host、Linux、WSL、Docker 或其工作树。main 只读，开发和验收均在独立 worktree 与隔离 TEMP/TMP/TMPDIR、DSH_HOME、DSH_AGENTS_HOME、隔离 PATH shim 下执行。未改 shared 运行基础、插件业务范围外源码、ACL、MCP 工具权限、Notifier、UI、依赖版本、锁文件、CI 或发布配置；未放开断言、未加 skip、未改基线。

冻结基线 `952447f9eda5ad6f388d12484fc1238dfe413d06`。按以下顺序应用，均逐份 `git apply --binary --check` 和 `git apply --binary` exit 0：

| 序 | 补丁 | 相对本轮的作用 | SHA-256 |
|---:|---|---|---|
| 1 | [rc3-stabilization.patch](../../../stabilization/rc3-stabilization.patch) | 第五轮冻结候选 P，34 文件 | `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F` |
| 2 | [A-windows-gate.patch](../../../round-6/windows/r6w-20261218-1105/patches/A-windows-gate.patch) | 第六轮冻结 A，10 文件 | `187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF` |
| 3 | [A2-windows-posix-fixture-and-mcp-isolation.patch](patches/A2-windows-posix-fixture-and-mcp-isolation.patch) | **本轮唯一新候选增量**，10 文件 +582/-55 | `6B2D764DDD4B71A39F4F3135DE6678D29A94D23560371EC163842FA651460FCE` |
| 4 | [B-provider-usage-usg-bug-01.patch](../../../round-6/windows/r6w-20261218-1105/patches/B-provider-usage-usg-bug-01.patch) | 第六轮冻结 B，USG-BUG-01，8 文件 | `41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791` |

最终顺序、逐份哈希/check/apply、组合树、完整 diff check 与反向卸载证据见 [REV-03-final-formatted-apply-reverse-check.log](logs/REV-03-final-formatted-apply-reverse-check.log)：反向 B → A2 → A → P 每份 exit 0，卸载后 status 0、HEAD 与索引树回到基线 `9a4ba555e0381bbfeca402e658212473bb5ad01d`，RESULT=PASS。组合文件全集为 [artifacts/final-combined-files.tsv](artifacts/final-combined-files.tsv)，逐文件增删为 [artifacts/final-combined-numstat.txt](artifacts/final-combined-numstat.txt)。

[patches/PA-baseline-snapshot.patch](patches/PA-baseline-snapshot.patch)（SHA-256 `3B6133E434FF45C788D94B20D34A11B68EA4B9F262EB3B92B42F310AAD6B226C`）是从基线到 P+A 的 44 文件完整快照，供审计/重建中间态，不是最终候选增量。`PA-baseline-snapshot.incomplete-untracked-missing.patch` 是曾漏掉 A 的未跟踪新文件的坏快照，只作错误留档，**禁止应用**。`patches/superseded/` 是早期中间稿，禁止作为验收补丁；`logs/APPLY-01-patch-sequence.log` 与 `C-*` 是中间阶段记录，最终判定仅使用格式化后的 `FINAL-*`、`D-*` 与 `REV-03`。

## A2 改了什么

- **Windows 门禁与工具链（7 个 scripts 文件）**：`scripts/lib/gate-wiring-lib.ts` 查表边界统一 `/`；`scripts/lib/pnpm-cli.ts` 只信任绝对路径且 basename 为 `pnpm.js` / `pnpm.cjs` / `pnpm.mjs` 的存在入口，忽略 shim 注释中的旧调用并验证候选，解析不了回落或 fail-closed；新增 [scripts/test/fixtures/windows-posix-tool-preload.cjs](../../../../../worktrees/r7-windows-final/scripts/test/fixtures/windows-posix-tool-preload.cjs)，为 `gh` / `sh` / `git` 提供 Windows 下可命中的替身，避免脚本测试落到真实可执行文件；对应测试覆盖夹具命中、入口拒绝/回退、带空格/引号参数与退出码。旧 gh 依赖测试不再需要 bash/WSL。未改产品代码与断言。
- **MCP 三份 shape 测试隔离（3 个测试文件）**：`smoke-apply-shape`、`smoke-config-post-shape`、`apply-listeners-shape` 在求值包入口之前为每个测试文件独占 `mkdtemp` 临时 `DSH_HOME`，用顶层动态 import 加载，finally/afterAll 恢复原环境并清理。理由是共享 gate-home 下并行写 `version` 在 Windows 出现 `EPERM rename`。未改产品实现、断言、阈值或测试数量。隔离后 D-01 目标 3 文件 20/20、exit 0；D-02 同共享 gate 环境且 `--maxWorkers=3` 连续 12 次，每次 20/20、exit 0（[D-01](logs/D-01-mcp-isolation-targeted.log)、[D-02](logs/D-02-mcp-isolation-regression.log)、[exit](logs/D-02-mcp-isolation-regression.exit.txt)）。
- 补丁文件头与完整改动直接见 [A2 补丁](patches/A2-windows-posix-fixture-and-mcp-isolation.patch)；最终经 Prettier 重排 5 个文件后，重新生成补丁、哈希、组合树并全量复验，未改语义或断言。早期中间稿在 `patches/superseded/`。

## 最终验证一览

所有“exit 0”取自对应 `.exit.txt` 或命令落盘结果；通过日志、退出码与限制同时记录在 [results.md](results.md)。

| 检查 | 实际 exit | 最终证据 |
|---|---:|---|
| build | 0 | [FINAL-03-build.log](logs/FINAL-03-build.log) |
| typecheck | 0 | [FINAL-04-typecheck.log](logs/FINAL-04-typecheck.log) |
| typecheck:scripts | 0 | [FINAL-05-typecheck-scripts.log](logs/FINAL-05-typecheck-scripts.log) |
| lint（1018 文件，0 error / 0 warning，116 suppressed） | 0 | [FINAL-06-lint.log](logs/FINAL-06-lint.log) |
| contract | 0 | [FINAL-07-contract.log](logs/FINAL-07-contract.log) |
| test:contract（11 文件 / 385 tests） | 0 | [FINAL-08-test-contract.log](logs/FINAL-08-test-contract.log) |
| pack:check（四包 tarball + 聚合） | 0 | [FINAL-09-pack-check.log](logs/FINAL-09-pack-check.log) |
| verify:npmlayout 经 pnpm | 0 | [FINAL-10-npmlayout-pnpm.log](logs/FINAL-10-npmlayout-pnpm.log) |
| verify:npmlayout 直接 node，无 npm_execpath | 0 | [FINAL-11-npmlayout-direct.log](logs/FINAL-11-npmlayout-direct.log) |
| dir-imports 两包硬判 | 0 | [FINAL-12-dir-imports-hard.log](logs/FINAL-12-dir-imports-hard.log) |
| dir-imports provider-usage --soft | 0 | [FINAL-13-dir-imports-soft.log](logs/FINAL-13-dir-imports-soft.log) |
| aggregate:check | 0 | [FINAL-14-aggregate-check.log](logs/FINAL-14-aggregate-check.log) |
| format:check | 0 | [FINAL-20-format-check.log](logs/FINAL-20-format-check.log) |
| 13 个脚本测试（217 tests：216 pass / 0 fail / 1 skip） | 0 | [FINAL-17-targeted-script-tests.log](logs/FINAL-17-targeted-script-tests.log) |
| B unit（8/8） | 0 | [FINAL-18-b-unit.log](logs/FINAL-18-b-unit.log) |
| B integration（3/3） | 0 | [FINAL-19-b-integration.log](logs/FINAL-19-b-integration.log) |
| local-gate --tier changed --dry-run | 0 | [FINAL-15-local-gate-changed-dryrun.log](logs/FINAL-15-local-gate-changed-dryrun.log) |
| local-gate --tier changed（真实执行） | **1** | [FINAL-16-local-gate-changed.log](logs/FINAL-16-local-gate-changed.log) |
| MCP 隔离目标 20/20 | 0 | [D-01-mcp-isolation-targeted.log](logs/D-01-mcp-isolation-targeted.log) |
| MCP 隔离回归 12 次 × 20/20 | 12 次均 0 | [D-02-mcp-isolation-regression.log](logs/D-02-mcp-isolation-regression.log) |

`FINAL-17` 唯一 skip 是 `exit 2：被信号杀死 → 整体 2，判词含信号名`，注明 Windows 无 POSIX SIGKILL 语义，不是本轮新加；不计作通过。`FINAL-17` 的 gh 预载守卫日志 `FINAL-17-gh-guard.jsonl` 不存在，夹具命中日志 `FINAL-17-fixture-hits.jsonl` 有 88 行；守卫自测见 [FINAL-15-gh-guard-selftest.log](logs/FINAL-15-gh-guard-selftest.log)，有命中。正式 local-gate 未到脚本测试步骤，所以两个日志均未产生，不能写成守卫已在该步验证。

## 门禁红灯与归因

- 最终 `local-gate --tier changed`：tier changed 升级 pr，base=origin/main，变更文件 60，命中 5 个包并因 shared/scripts/.github/包管理面回退全量计划；计划约 41 步（见 dry-run）。真实执行 build exit 0，第 2 步 mcp-manager test exit 1，随后 39 步 skip、总结果 FAIL。退出码 1 是实际测试失败的可信判红，不是 exit 2 门禁故障。没有据 39 step skip 宣称整套门禁通过。
- 4 个失败文件及 12 项都与第六轮 [issues.md](../../../round-6/windows/r6w-20261218-1105/issues.md) 的旧 Windows 语义红灯同类：`test/unit/catalog.test.ts` 1（写回失败 warn/tmp 清理）、`test/unit/file-io.test.ts` 5（mode 0600/0644/0700 实得 438、目录 rename EISDIR 实得 EPERM 两项）、`test/unit/unit-shape-store-save.test.ts` 4（保存失败 tmp 枚举 ENOENT、rename 重试/mode、显式 mode）、`test/unit/upgrade/storage-layout.test.ts` 2（mode）。它们均未被候选改动。相比第六轮 15 failed / 7 文件，恰好少了本轮隔离的 3 个 shape 测试文件及 3 项失败。未观察到候选引入的新失败，但未做全仓干净基线全量对照。
- 39 步未执行是未验证项，不等同失败或通过。除 `FINAL-16` 真实门禁覆盖外，本轮已单独完成工程基础核心项（上表），但未逐条补跑计划中其余门禁步骤；下一步需在 12 个红灯解除后重跑完整 local-gate。
- 沿门禁链之外的剩余旧问题不扩修；本轮停止追绿，未修改 12 个失败对应测试、产品代码、阈值或豁免表。

## MCP 2×2 结论

只取两个 polling=false 的干净正式块，3 次/组/块，共 24 run、每组 n=6、480 个测试实例。A 2/6 run 失败（118 pass / 2 fail，exit 0,0,1,0,1,0），B/C/D 各 0/6（120/120，exit 全 0）。两个失败均为共享 home 下多 worker 对 `version` 的 `EPERM rename`（errno -4048）；只有“共享 DSH_HOME”与“多文件并行”两个因子同时存在时出现失败，去掉任一因子为零失败。结论支持夹具层争用，不能证明所有并发产品承诺失效。带轮询的探索性运行受观测方法影响，不计入 n；小样本不能外推零风险，独立环境未复现失败的最小反例仍待若需要。完整四格、时间重叠、PID、失败原文与局限见 [mcp/matrix.md](mcp/matrix.md)，数字见 [mcp/results.json](mcp/results.json)。

## 交付物索引

- [results.md](results.md)：环境、顺序/反向校验、最终验证证据、失败细节和 MCP 归因。
- [issues.md](issues.md)：未关闭项、已知限制、发布阻断、未执行项与建议下一步。
- [A2 补丁](patches/A2-windows-posix-fixture-and-mcp-isolation.patch)、[PA 快照](patches/PA-baseline-snapshot.patch)、[组合文件清单](artifacts/final-combined-files.tsv)、[增删统计](artifacts/final-combined-numstat.txt)。
- [MCP 四组矩阵](mcp/matrix.md)、[MCP 摘要](mcp/README.md)、[结果 JSON](mcp/results.json)、[命令清单](mcp/commands.md)。
- [SHA256SUMS.txt](SHA256SUMS.txt)：对交付文档、补丁、脚本、日志、artifacts 与 mcp 证据逐文件校验（排除 `temp/`、`patches/superseded/`、manifest 自身，以及自检时会重写、避免自指陈旧的 `logs/FINAL-21-deliverable-selfcheck.log` 和同名 `.exit.txt`；`logs/pre-format-superseded/` 作为历史证据也纳入）。
- [logs/FINAL-21-deliverable-selfcheck.log](logs/FINAL-21-deliverable-selfcheck.log)：交付自检 PASS（105 个本地 Markdown 链接无断链、关键路径/哈希/树/增删统计一致、主 checkout 干净）；其退出码在 [logs/FINAL-21-deliverable-selfcheck.exit.txt](logs/FINAL-21-deliverable-selfcheck.exit.txt)。
- [logs/SANITIZE-01-redaction.log](logs/SANITIZE-01-redaction.log)：交付文本证据已把本地账号名替换为 `REDACTED_USER`，其余内容不改，哈希在脱敏后生成；常见凭据模式扫描 0 命中。

## 停止与交接判断

本轮在 Windows 允许范围内完成 A2、MCP 对照与 A2+B 组合复验，并对范围外红灯记录归因后停止，不扩围。可以结束第七轮工程基础收尾并将下一步重心转 Notifier 体验验证；任何提交、推送、合并、发布仍须用户另行确认。未关闭 Windows 全门禁前不得宣称可合并或可发布。