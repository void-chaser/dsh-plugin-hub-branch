# R15-Tools 40.1 变更清单

本目录是 [r15-tools41-20261223-193850](./) 新批次，基准 T = `research/notifier/round-15/windows/r15-tools-20261223-161819` 保持只读。下列均为本机研究副本的修改或新增，不是正式插件源码、冻结候选、提交或发布。未删除 T 中任何文件。

## T → B 字节有变化（11 个）

| 文件 | T SHA-256 | B SHA-256 | 变更摘要 |
|---|---|---|---|
| `wsb-env.py` | `c492657c…` | `e9c11042…` | 离线入口先分派；归档退出/清理/DNS 阶段原因；SemVer 与版本严格等值；投放清单实际绑定 |
| `guest/bootstrap.ps1` | `cf5040bd…` | `70161a86…` | 按清单绑定驱动与同目录安全模块；共用参数构造 |
| `guest/probe-lib.ps1` | `38ee0292…` | `49c017f2…` | 安全参数构造、空可选值、引号与路径拒绝原因 |
| `guest/runtime-driver.mjs` | `2341e182…` | `cd202bbb…` | 驱动启动/释放计数与证据约束补修 |
| `guest/runtime-safety.mjs` | `cd3673d7…` | `28297b09…` | 官方释放回执/隔离门拒绝路径补修 |
| `notifier/kit/lib/cdp.cjs` | `a46fe9d8…` | `6329b6e8…` | 组合资源识别；套件清单重绑定 |
| `notifier/kit/lib/isolation-dns-policy.cjs` | `1bd750ae…` | `6b5e904e…` | DNS 隔离判定补修 |
| `notifier/kit/lib/live-isolation-probe.cjs` | `747a6ae3…` | `fd87e601…` | Windows PowerShell 5.1 兼容探针与观测摘要 |
| `notifier/kit/lib/orchestrator.cjs` | `cfb85015…` | `e6c5d81b…` | 实际刷新/生效目标/接收与结果证据编排补修 |
| `notifier/kit/selftest/run-selftest.cjs` | `c5544618…` | `fccc9b58…` | 自检与历史 R12 对照绑定 |
| `notifier/kit/MANIFEST.sha256` | `cf997f9b…` | `6728ad4c…` | 重算 27 行；自摘要 `6728ad4c68bc11d5d1e15778ade800db0714194f13305c57a9fda519f1f60909` |

完整摘要以副本外 `../r15-tools41-20261223-193850.MANIFEST.sha256` 和 [evidence/offline/run-summary.json](evidence/offline/run-summary.json) 的 `inputIdentity.modifiedB.members` 为准。T 的其余 26 个文件（含 R14 `.tgz`、四个旧 fixture、原历史适配器和旧日志）字节不变。

## 新增交付物

- `config.template.json`：可复用脱敏模板，占位与本机隔离，插件禁用/未授权；没有生成或复制 `config.local.json`。
- `offline/run-offline.ps1`：统一离线复测入口，生成 22 条命令记录、汇总并清理自有临时目录。
- `offline/integration.cjs`、`offline/probe-serialization.ps1`、`offline/sandbox_eval.py`：共用数据双向联测。
- `offline/runtime_gate_checks.mjs`、`offline/sandbox_helper_checks.ps1`、`offline/sandbox_manifest_checks.py`、`offline/sandbox_archive_fixture.py`：门禁、启动参数、清单/版本、合成归档回归。
- `evidence/offline/`：本次统一入口实跑的 22×2 份 stdout/stderr、[run-summary.json](evidence/offline/run-summary.json)、[commands.json](evidence/offline/commands.json)，共 46 个证据文件。
- `notifier/evidence/r15a4-lead.r15-tools41.cjs`、`lead-18-comparison-runner.r15-tools41.cjs`、`r15a4-independent-replay.r15-tools41.cjs` 及对应 `adapters-*.r15-tools41.json`：历史对照的新工具适配副本与落盘结果；旧原件仍保留。
- `REPORT.md`、`CHANGES.md`：修复报告与本清单。

交付副本共 100 个文件；副本外同名前缀 `.MANIFEST.sha256` 逐件记录相对路径与 SHA-256（不包含清单自身）。
