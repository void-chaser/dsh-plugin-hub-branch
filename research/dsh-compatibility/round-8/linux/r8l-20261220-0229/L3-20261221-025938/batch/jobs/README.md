# r8l-20261220-0229 串行作业说明（L3-C）

所有作业须在 `prepare.ok` 就绪且 `runner`（`network_mode: none`、`1000:1001`）启动后，按以下顺序逐个拷入 `/work/queue/pending/`；`runner.sh` 会在执行前强制对照只读 `/input/jobs-manifest.sha256` 校验每个脚本的 SHA-256。

| 顺序 | 脚本 | 前置 | 超时 | 预期退出码 | 输出证据 | 失败停止 |
|---:|---|---|---:|---:|---|---|
| 1 | `010-env-isolation-audit.sh` | `prepare.ok` | 1800s | `0` | `/reports/010-env-audit.json` | 是 |
| 2 | `020-rc3-single-install.sh` | `010` 过 | 1800s | `0` | `/reports/020-rc3-single.json` + 锁 | 是 |
| 3 | `030-rc3-all-lifecycle-and-contracts.sh` | `020` 过 | 1800s | `0` | `/reports/030-rc3-all.json` + 锁 + stdout/stderr | 是 |
| 4 | `040-rc4-single-install.sh` | `030` 过 | 1800s | `0` | `/reports/040-rc4-single.json` + 锁 | 是 |
| 5 | `050-rc4-all-lifecycle-and-contracts.sh` | `040` 过 | 1800s | `0` | `/reports/050-rc4-all.json` + 锁 + stdout/stderr | 是 |
| 6 | `060-verify-isolated-dual-rc.sh` | `030` 过 | 1800s | `0`（内部断言 `rc.4` = `exit 2`） | `/reports/060-verify-dual-rc.json` + 4 组 out/err | 是 |
| 7 | `070-summary.sh` | `010`–`060` 过 | 600s | `0` | `/reports/l3-summary.json` | 是 |

首批不含 Chromium / Playwright；需要浏览器点击的交互（Notifier 审批/问题点击、MCP UI 拖拽/切换）在 JSON 中显式记录为 `untestedNoBrowser`，不得表述为通过。
