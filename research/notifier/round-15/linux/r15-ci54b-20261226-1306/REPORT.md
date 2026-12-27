# 任务 54b｜Draft PR #25 官方 GitHub Actions Linux CI 全绿验收报告

**结论：官方 Linux CI 全绿通过（16/16 执行 job 全部 `pass`，1 项 `Coverage collection` 按 `fullGate=false` 跳过）。PR #25 保持 Draft 态，已具备转 Ready 合并并关闭 #20 的全部技术条件，待用户本人确认合并。**

## 一、基本信息与身份零漂移核验

| 项目 | 实测结果 |
|---|---|
| 仓库与 PR | [void-chaser/dsh-plugin-hub#25](https://github.com/void-chaser/dsh-plugin-hub/pull/25)（OPEN、Draft、`Refs #20`，标签 `bug`） |
| 分支与提交 | `fix/notifier-history-refresh-winio` · `db6f9384` -> `b659ee29460641a9c71b9618a1f3cc7903077878` |
| 改动范围 | 仅 `packages/dsh-notifier/**` 17 个文件（与 `origin/main` `952447f9` 对比） |
| 产品源码零漂移 | `git diff --exit-code 8e227445... HEAD -- src package.json README*.md` **exit 0**（154 份 `src/**` 与 16/16 冻结包 `R15WINIO` 逐字节一致） |
| 工作树与线上边界 | `main/`、`r15-notifier-pr` 干净；`r14-notifier-b3`（95）与 `r15-notifier-winio`（99）原封未动；`#20` 仍 OPEN；未触碰 `upstream`，未合并、未发布 |

## 二、两轮官方 CI 闭环

### 1. 解锁自动触发与第一轮运行（`51900777296` @ `db6f9384`）

- 用户在 GitHub 网页端重置 Actions 开关后，为 PR #25 添加无害标签 `bug`，2 秒内成功触发全仓首次自动 `pull_request` 官方 CI 运行：[run #51900777296](https://github.com/void-chaser/dsh-plugin-hub/actions/runs/51900777296)。
- 第一轮 16/17 项核心通过（含 Ubuntu 全量 105 文件 / 1,788 单测 0 失败、10/10 段 Stryker 变异与聚合通过），仅 `Build / Contract / Smoke / Pack` 中 `Scripts self-test` 报 1 处纯测试辅助类型缺漏：`packages/dsh-notifier/test/client-helpers.ts(277,23): error TS2883`（`mountSettingsCard` 缺显式返回类型）。
- 完整日志已归档于 [run1-51900777296/job-160466543970-failed.log](run1-51900777296/job-160466543970-failed.log) 与 [run1-51900777296/run.json](run1-51900777296/run.json)。

### 2. 纯测试最小补强与第二轮全绿（`51902336112` @ `b659ee29`）

- 仅修改 `packages/dsh-notifier/test/client-helpers.ts` 2 行（引入 `type RenderResult` 并为 `mountSettingsCard` 标注 `: Promise<RenderResult>`），严禁改动 `src/**`。
- 本地通过 `tsc -p packages/dsh-notifier/test/tsconfig.json --noEmit`、`typecheck`、`lint`、`prettier --check`、`client-dom`（60/60）及真实 `lefthook` 钩子（`pre-commit` + `commit-msg`），常规提交 `b659ee29` 并推送至 `origin`。
- 自动触发第二轮官方 CI：[run #51902336112](https://github.com/void-chaser/dsh-plugin-hub/actions/runs/51902336112)，历时 12 分钟，**16/16 执行 job 全部绿灯通过**。

## 三、官方 CI 全量 Job 结果（Run `51902336112`）

| Job | 结论 | 耗时 | 说明 |
|---|---|---:|---|
| Detect changed packages | PASS | 7s | `global=false`，`fullGate=false`，仅命中 `dsh-notifier` |
| Upstream contract warn | PASS | 22s | 通过 |
| Build / Red-line approval | PASS | 11s | 0 红线触碰 |
| Build / Test / Typecheck (`dsh-notifier`) | **PASS** | 33s | **105/105 文件、1,788 passed / 0 failed / 1 skipped**；原 Windows 9 项 POSIX 失败（`capabilities-real-port` 11/11、`system-temp` 12/12、`legacy-shape-service` 10/10）与新增双平台并发测试（`file-io-concurrency` 31/31、`history` 46/46）在 Ubuntu 26.04 全部绿灯 |
| Mutation gate (`dsh-notifier` × 10 段) | **10/10 PASS** | 1m02s–8m45s | 详见第四节 |
| Coverage collection (global single-run) | SKIPPED | 0s | 按 `fullGate=false` 规程跳过 |
| Mutation gate verdict (aggregate) | **PASS** | 5s | `covered 87.7% vs threshold 60% (killed 5898 + timeout 15 / covered 6742)` |
| Build / Contract / Smoke / Pack | **PASS** | 2m30s | `verify-dir-imports`、导出面快照、`client contract`、`threshold-monotonic`、`plugin-locale`、`pack:check`、`verify:npmlayout`、`aggregate:check`、`stryker:check`、`test:scripts`（含 `service-contract-wiring`）、`typecheck scripts`、`lint`、`format:check`、`forbid-homedir`、`forbid-module-state`、`docs:check` 等全绿 |

## 四、Stryker 十段变异实测明细（来源：官方下载 10 份 JSON Artifact）

完整机读摘要见 [run2-51902336112/mutation-summary.json](run2-51902336112/mutation-summary.json)。说明：`client` 段沿用仓库既有 `src/client/**/*.ts` 口径，不含 `index.tsx`；官方 `mutation-gate.mjs` 汇总口径为 `covered 87.7% vs threshold 60%`（`killed 5898 + timeout 15 / covered 6742`），去重后为 `89.16%`。

| 变异段 | killed | timeout | survived | noCoverage | covered % | 结论 |
|---|---:|---:|---:|---:|---:|---|
| api | 473 | 0 | 55 | 6 | 89.58% | PASS |
| channels | 1606 | 4 | 264 | 41 | 85.91% | PASS |
| client | 996 | 0 | 125 | 8 | 88.85% | PASS |
| config | 923 | 1 | 103 | 25 | 89.97% | PASS |
| events | 325 | 0 | 34 | 1 | 90.53% | PASS |
| pipeline | 354 | 2 | 27 | 13 | 92.95% | PASS |
| sdk | 177 | 0 | 19 | 7 | 90.31% | PASS |
| shared | 179 | 3 | 31 | 1 | 85.45% | PASS |
| stores | 270 | 3 | 27 | 2 | 91.00% | PASS |
| upgrade | 595 | 2 | 144 | 11 | 80.57% | PASS |
| **官方判分汇总** | **5898** | **15** | **829** | — | **87.7%** | **PASS (vs 60%)** |

本次改动涉及的后端/共享源码单文件变异实测：
- `packages/dsh-notifier/src/shared/tones.ts`：15 killed / 0 survived / 0 noCoverage（**100.00%**）
- `packages/dsh-notifier/src/server/shared/file-io.ts`：59 killed + 3 timeout / 14 survived / **0 noCoverage**（**81.58%**）
- `packages/dsh-notifier/src/server/stores/impl/history/index.ts`：169 killed + 3 timeout / 18 survived / 2 noCoverage（**90.53%**）

## 五、下一步建议

1. **纯 Notifier PR #25 已具备转 Ready 合并条件**：用户确认后可将 PR #25 正文首行 `Refs #20` 改为 `Fixes #20`、转为 Ready 并 squash merge，同步关闭 `#20`。
2. **仓库其余非 Notifier 事项保持原边界**：通用底座（`scripts/**` 30 文件 + `dsh-plugins-all` + 根 README 与其余三包 `engines.dsh`）另行拆层 2 PR；MCP Manager `#23`/`#24`、Windows CI `#14` 与发版前人工项 `EXCL-01..03`（`#8`）继续独立跟踪，正式发版仍须后续另行授权。
