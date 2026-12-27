# 任务 56｜R16 MCP Manager 阶段 A 收口执行报告

- 日期：2026-12-26
- 工作树：`WORKSPACE/dsh-plugin-hub\worktrees\r16-mcp-closure`（干净）
- 分支：`fix/mcp-manager-r16-closure`（仅推送自有 `origin`，未碰 `upstream`）
- 基线：`origin/main` `374f90dc0a09f9680cc767501ac53ccc7acfb74f`
- 最终提交：`3acfb7e73d8b6ded1afd1d7728e31eb9d11f94dc`（`lefthook` 真实 `pre-commit` + `commit-msg` 通过）
- Draft PR：`https://github.com/void-chaser/dsh-plugin-hub/pull/27`（`Refs #23 #24 #17 #22 #8`，保持 Draft，零 emoji）
- 官方 Linux CI：`https://github.com/void-chaser/dsh-plugin-hub/actions/runs/51958619053`（首轮 `success`）

## 1. Issue #23 前置审批核验

- 只读查询 `void-chaser/dsh-plugin-hub#23`，脱敏原件：`issue-23-approval.json`。
- 维护者 `void-chaser` 已于评论 `8093813758` 批准 A/B/C 全部范围。
- 当前标签：`approved`（已摘除 `needs-proposal-review`）。未代打标签、未修改或评论任何 Issue。

## 2. 变更范围与边界核查（28 个文件，0 新增 `*.test.ts`）

- 组 1（BUG-MCP-01 + `#17` + 9 份 Windows 测试隔离，测试并入既有文件）：
  - `packages/dsh-mcp-manager/src/server/shared/tool-names.ts`
  - `packages/dsh-mcp-manager/src/server/shared/interface.ts`
  - `packages/dsh-mcp-manager/src/server/inject/middleware-register.ts`
  - `packages/dsh-mcp-manager/src/server/visibility/impl/mask/index.ts`
  - `packages/dsh-mcp-manager/src/client/float/quick-add.ts`
  - `packages/dsh-mcp-manager/src/server/api/routes-controllers.ts`
  - `packages/dsh-mcp-manager/test/unit/middleware.test.ts`
  - `packages/dsh-mcp-manager/test/unit/visibility.test.ts`
  - `packages/dsh-mcp-manager/test/client-dom/float-quick-add-save.test.ts`
  - `packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts`
  - `packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts`
  - `packages/dsh-mcp-manager/test/e2e/smoke-routes-session-shape.test.ts`
  - `packages/dsh-mcp-manager/test/e2e/smoke-routes-shape-support.ts`
  - `packages/dsh-mcp-manager/test/integration/apply-listeners-shape.test.ts`
  - `packages/dsh-mcp-manager/test/integration/dynamic-directory-concurrency.test.ts`
  - `packages/dsh-mcp-manager/test/unit/manager-shape-workspace.test.ts`
  - `packages/dsh-mcp-manager/test/unit/workspace.test.ts`
  - `packages/dsh-mcp-manager/test/unit/workspace/root-discovery.test.ts`
- 组 2（`#23` BUG-MCP-03 单层 `mcpServers` 导入兼容 A/B/C + 双语提示与文档）：
  - `packages/dsh-mcp-manager/src/server/config/import.ts`（按 lint 复杂度门禁拆出私有辅助函数）
  - `packages/dsh-mcp-manager/src/client/locales.ts`
  - `packages/dsh-mcp-manager/README.md`
  - `packages/dsh-mcp-manager/README.en.md`
  - `packages/dsh-mcp-manager/test/unit/store.test.ts`
  - `packages/dsh-mcp-manager/test/unit/unit-shape-routes-config.test.ts`
  - `packages/dsh-mcp-manager/test/client-unit/locales.test.ts`
- 组 3（`#24` 同构 Windows 并发 `rename`/`read` 退避重试 + 双平台 mock 单测）：
  - `packages/dsh-mcp-manager/src/server/shared/file-io.ts`
  - `packages/dsh-mcp-manager/test/unit/file-io-queue.test.ts`（含 `win32`/`linux` 双平台写重试与读重读分支）
- 组 4（目录门面结构基线）：
  - `scripts/data/dir-imports-baseline.json`：**仅更新 `dsh-mcp-manager`** 三项结构计数（`leafValueEdges 19->20`、`fileValueEdges 158->159`、`crossModuleRefs 194->195`；0 质量违规、0 环、0 未覆盖）。
  - 归因核实：`dsh-notifier crossModuleRefs 132->131` 源于历史提交 `62d5343c`（`fix(upgrade): 适配 DSH 0.2.2-rc.1 并准备 v0.2.11 (#1193)`）移除 `packages/dsh-notifier/src/server/api/impl/route/index.ts` 对 `shared/host-utils.js` 的引用（`src/index.ts` 为根文件 `fromModule === null`，迁至根后不再计入跨模块引用），与本 PR 及 PR #25 均无关；本次已将基线中 `dsh-notifier` 回退保留为 `132`，`verify-dir-imports` 通过（`exit 0`，仅报 1 条既有陈旧观察）。
- 红线面、`--min 121`、版本号 `0.2.13`、其他包及 `pnpm-lock.yaml` 零修改；`main/` 与全部旧工作树保持只读未改动。

## 3. 68/68 目标对照（R16-M2.1 冻结夹具）

- 运行器：`repro-68.mjs`；结果原件：`repro-68-result.json`。
- 被测构建产物：`packages/dsh-mcp-manager/lib/index.js`（SHA-256 `143a1e093fd26583cf2e3219f997a4d20f8179dfb1a8d402cc396dbbf154217a`，与打包单包一致）。
- 结果：`executedCases: 68, passed: 68, failed: 0`（`exit 0`）。

## 4. #24 Windows 真盘并发锁压测对比（16 轮 PowerShell 只读共享锁 + 并发读）

| 组别 | 实现来源 | 证据文件 | `renameEPERM` | `successfulWrites` | `emptyReads` | `malformedReads` | `leftoverTemps` | `finalFile.seq` |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 红组（原版对照） | 直接调用 `origin/main`（`374f90dc`）原版 `file-io.ts`（SHA-256 `1bcbfeb8...`） | `red-origin-main.json` | 16 | 0 | 0 | 0 | 0 | 0 |
| 红组（手写对照） | 既有单次 `rename` 对照 | `red-before-fix.json` | 16 | 0 | 0 | 0 | 0 | 0 |
| 绿组（修复后） | 本 PR 加固后 `src/server/shared/file-io.ts` | `green-after-fix.json` | 0 | 16 | 0 | 0 | 0 | 16 |

## 5. 候选单包与制品 SHA-256（供任务 57 复用）

| 文件 | 大小 (bytes) | SHA-256 |
| --- | ---: | --- |
| `artifacts/wingsky-1-dsh-mcp-manager-0.2.13.tgz` | 333594 | `7afdf24013b704ba1736e1bb3c97c71824cf142c184aa870178c916266a16bd6` |
| `packages/dsh-mcp-manager/lib/index.js` | 394940 | `143a1e093fd26583cf2e3219f997a4d20f8179dfb1a8d402cc396dbbf154217a` |
| `packages/dsh-mcp-manager/lib/client.js` | 154646 | `0c49f2f025f8b1cfff6a37dd36c8819800d0ea36f9c8afc5d60bc6b6b9ab1c9f` |

## 6. 本机门禁与测试结果

- 全通过（`exit 0`）：`mcp-build`、`mcp-typecheck`、`tsc -p packages/dsh-mcp-manager/test/tsconfig.json --noEmit`、`all-build`、`all-typecheck`、`contract-check`、`pack-check`、`verify-npm-layout`、`export-surface-snapshot --package dsh-mcp-manager`（零 diff）、`verify-dir-imports --package dsh-mcp-manager --package dsh-notifier`（1 条既有陈旧观察）、`threshold-monotonic`、`stryker:check`（`--min 121`）、`docs:check`、`format:check`、`lint`（0 error / 0 warning）、`verify:scripts-index`、`red-line-approval`（提交前后均为 `OK`，`changedFiles=28`）。
- Windows 定向回归（隔离 `C:\Windows\Temp`）：15 份改动/新增覆盖文件连跑 3 轮，每轮 `280/280` PASS（`exit 0`）；补充 Linux 读路径不重试分支后 `file-io-queue.test.ts` `8/8` PASS（`exit 0`）。
- Windows 全包对照记录（真实退出码 `exit 1`，不虚报全绿）：既有 Windows 4 文件 12 项历史 POSIX/权限断言失败（与 `origin/main` 基线及 R7 一致），另有 `manager-shape-ui-cache.test.ts` 偶发清理竞争 1 次（单跑 3 轮 `14/14` PASS）。未修改历史 POSIX 断言，交官方 Ubuntu Linux CI 裁决。

## 7. 官方 GitHub Actions Linux CI（Run `51958619053`，首轮全绿）

- 运行地址：`https://github.com/void-chaser/dsh-plugin-hub/actions/runs/51958619053`
- 总体结论：`success`（44 个执行 job 全部 `pass`；`Coverage collection (global single-run)` 按 `fullGate=false` 设计跳过）。
- 完整检查列表见 `checks.txt` 与 `run.json`。

### 关键 Job 与 Ubuntu 全包单测

| Job | 结果 | 耗时 | 关键数据 |
| --- | --- | --- | --- |
| `Detect changed packages` | pass | 8s | - |
| `Build / Red-line approval` | pass | 7s | - |
| `Upstream contract warn` | pass | 18s | - |
| `Build / Test / Typecheck (dsh-mcp-manager)` | pass | 40s | **`121/121` 文件、`2,005/2,005` 用例、`0` 失败**（`--min 121`） |
| `Build / Test / Typecheck (dsh-notifier)` | pass | 25s | - |
| `Build / Test / Typecheck (dsh-provider-usage)` | pass | 36s | - |
| `Build / Test / Typecheck (dsh-verify-isolated)` | pass | 35s | - |
| `Build / Test / Typecheck (dsh-plugins-all)` | pass | 26s | - |
| `Build / Contract / Smoke / Pack` | pass | 3m10s | - |
| `Mutation gate verdict (aggregate)` | pass | 10s | 见下表 |

### Stryker 变异聚合与 `dsh-mcp-manager` 8 段明细

| 包名 | 覆盖率 | 阈值 | Killed | Timeout | Covered | 结果 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `dsh-mcp-manager` | **76.34%** | 60% | 6748 | 36 | 8886 | pass |
| `dsh-notifier`（缓存复用） | 87.7% | 60% | 5898 | 15 | 6742 | pass |
| `dsh-provider-usage`（缓存复用） | 74.4% | 60% | 6382 | 48 | 8642 | pass |

`dsh-mcp-manager` 8 段执行明细：`client-panel`（6m19s）、`entry`（7m13s）、`manager`（6m28s）、`middleware`（9m57s）、`routes`（1m52s）、`runtime`（8m29s）、`servers`（4m18s）、`supervisor`（4m6s），全部 `pass`。

## 8. 边界与下一步

- 严格停在 Draft PR `#27` 态：未转 Ready、未合并、未关闭任何 Issue、未启动沙盒、未发版。
- 下一步：主控复核后派发任务 57，复用本批 `artifacts/wingsky-1-dsh-mcp-manager-0.2.13.tgz` 在禁网沙盒补齐 `#23`/`#17`/`#22`/`BUG-MCP-01` 真机 UI 验收与截图归档，再决定转 Ready 与合并。
