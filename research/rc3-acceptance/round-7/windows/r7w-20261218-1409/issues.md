# 剩余项、未验证范围与发布风险

日期：2026-12-18。状态：A2/B 的 Windows 收尾候选已经完成并留证；没有提交、推送、合并或发布。本文件只记录剩余项，不代表获准扩大修复范围。

## A2+B 的判断

- **组合候选**：可以共同进入候选复验/维护者审查；最终树 `8db38dc3f1f0fd2480db222101d95cd678a2a202`（见 [results.md](results.md)）。这是“当前范围已有可信验证”的判断，不是合并或发布放行。
- **门禁是否可信**：最终 local-gate exit 1 是实际的 mcp-manager 测试失败，exit 1 可信；不是 exit 2 故障。但整套门禁不是全绿，39 步因 fail-fast 未执行，因此不能写成 full gate 通过。
- **是否结束工程基础专项**：可以结束第七轮 Windows 工程基础收尾并把后续重点转入 Notifier 用户体验验证；Windows 发布阻断仍保留，解决并获授权前候选不可合并、不可发布。停止继续扩修，不是宣告无工程债。

## 未关闭事项

| ID | 状态 / 影响 | 已确认事实与证据 | 下一步边界 |
|---|---|---|---|
| WIN7-R-01 MCP manager 12 个旧 Windows 测试红 | **未关闭；合并/发布阻断** | [FINAL-16](logs/FINAL-16-local-gate-changed.log)：4 failed files / 117 passed（121），12 failed / 1978 passed（1990）。全部在本轮未改的 unit：`catalog.test.ts` 1（写回失败 warn/临时文件清理）；`file-io.test.ts` 5（POSIX mode bits 0600/0644/0700 期望、rename EISDIR 实得 EPERM 两项）；`unit-shape-store-save.test.ts` 4（保存失败 tmp ENOENT、rename 重试/mode、显式 path mode）；`upgrade/storage-layout.test.ts` 2（mode）。第六轮为 15 failed / 7 文件；本轮把同 home 并行争用的 3 个 shape 测试隔离后这 3 文件通过，余下与 [r6 WIN6-R-02](../../../round-6/windows/r6w-20261218-1105/issues.md) 同类。 | 另立 Windows 权限/rename 语义及测试夹具专项。不得放宽断言、skip 或改阈值。修前不宣称 local-gate 全绿。 |
| WIN7-R-02 39 步 fail-fast 未执行 | **未验证；门禁未完成** | [FINAL-16](logs/FINAL-16-local-gate-changed.log) 明示首个失败后跳过 39 步；[FINAL-15 dry-run](logs/FINAL-15-local-gate-changed-dryrun.log) 列出计划。本轮另行完成的 build/typecheck/lint/contract/test:contract/pack/check/layout/dir-imports/aggregate/format 与定向测试见 [README 表](README.md#最终验证一览)，不等同整套门禁。 | 解除 R-01 后重跑 `local-gate --tier changed` 并保留退出码；本轮不沿门禁链扩修。 |
| WIN7-R-03 MCP 并发产品边界 | **未证实为普遍产品缺陷；验证限制** | [mcp/matrix.md](mcp/matrix.md) 正式 n=6/组：A 共享+并行 2/6 run 失败，B/C/D 0/6；失败都为同 home 的 `version` EPERM rename，且仅 A 失败。去掉并行或共享任一因子零失败。带轮询的尝试不计正式样本；小样本不能外推零风险。 | A2 已按文件隔离测试 DSH_HOME（D-01 20/20、D-02 12 次 20/20）。若产品要承诺多进程同写 home，另立产品专项验证，不能据现有 n 宣称已修普遍缺陷。 |
| WIN7-R-04 r6 gh 预载干扰 B integration | **工具交互未定位；验证限制** | [DIAG-01](logs/DIAG-01-b-integration-under-gh-guard-FAILED.log) / [DIAG-02](logs/DIAG-02-b-integration-under-gh-guard-repro-FAILED.log) 在带 r6 gh guard 预载时 B integration 3/3 fail，gh 命中日志路径不存在；清除 `NODE_OPTIONS` 后 [FINAL-19](logs/FINAL-19-b-integration.log) 3/3 pass。未定位具体机制。 | 只在需要 gh 隔离的脚本定向测试加载 r6 guard，之后清除环境；不得全局套给 B integration。这不计为 B 产品回归，但未来若必须全仓预载 guard 需独立最小复现。 |
| WIN7-R-05 1 个脚本用例 skip | **既有证据限制，不计通过** | [FINAL-17](logs/FINAL-17-targeted-script-tests.log)：217 tests /216 pass /0 fail /1 skip。唯一 skip 写明 Windows 无 POSIX SIGKILL 语义。 | 保留 skip 原因和数字；不要把 217 个都写成通过。属旧语义限制。 |
| WIN7-R-06 第六轮 B 全包 7 个旧失败未重跑 | **未关闭；发布风险** | [r6 issues WIN6-R-06](../../../round-6/windows/r6w-20261218-1105/issues.md)：provider-usage 包全量有 7 个未改 Windows 测试失败（mode/mtime 等），本轮只重跑 B 定向 unit 8/8 与 integration 3/3，未重跑全包，因此不能用 11 项通过代表全包通过。 | 独立 Windows 文件权限/时间戳测试治理；本轮不扩修。 |
| WIN7-R-07 发布脚本裸 pnpm 解析 | **继承自第六轮；静态风险未执行** | [r6 WIN6-R-04](../../../round-6/windows/r6w-20261218-1105/issues.md)：`scripts/release/collect-tgz-evidence.mjs` 仍直接 `execFileSync("pnpm", ...)`，未接本轮 pnpm-cli 解析。本轮未改发布脚本、未执行发布。 | 如触达发布链另按发布规则验证，需授权；不推 tag、不改版本。 |
| WIN7-R-08 notifier crossModuleRefs stale 报告 | **只报告，不判红；不阻断本轮** | [FINAL-12](logs/FINAL-12-dir-imports-hard.log)：基线 132、实测 131，仅打印提示；本轮未运行 `--write-baseline` 或改基线。 | 后续基线治理，不借本轮扩大范围。 |

## 明确未做 / 不外推

- 未修上述 12 个 manager 红灯、未修改它们的测试/产品实现/断言，未跳过它们；这些均落在本轮 A2 允许范围之外。
- 未跑完整 `test:scripts`、完整各包 test、完整 gate 后续步骤或干净基线全量对照；只跑本报告列出的定向测试和核心检查。
- 未介入 lab-host、Linux、WSL、Docker 或它们的工作树；未验证其他平台。未改 shared 运行基础、Notifier、ACL、MCP 工具权限、UI、依赖版本、锁文件、CI、发布配置或红线判据。
- 未提交、推送、合并、打 tag、发布；未改用户 profile、真实凭据或旧补丁/旧树。

## 建议的下一步

1. 结束第七轮工程基础收尾：维护者审查 [A2 补丁](patches/A2-windows-posix-fixture-and-mcp-isolation.patch) 与 [组合证据](README.md)，确认后再决定提交/合并。未经另行确认不做任何 Git 远端/发布操作。
2. 将 Notifier 用户体验验证作为下一阶段重心；对 Windows 工程红灯另立专项，不阻断产品体验取证但阻断合并/发布。
3. 在 R-01 修复后按 R-02 重跑整套 local-gate；同时按优先级处理 r6 的 B 全包 7 个旧失败与发布脚本风险。修完前保持 Windows 全门禁未通过、不可合并/发布的判断。
