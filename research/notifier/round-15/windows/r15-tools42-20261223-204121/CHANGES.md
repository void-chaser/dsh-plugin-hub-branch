# 任务 42 · 变更与修复记录

本目录 `r15-tools42-20261223-204121` 是任务 42 的新研究副本。只读基线 T=`r15-tools-20261223-161819` 保持只读；下列修改仅属验收/沙盒工具，不是正式插件、冻结候选、提交或发布。

## 相对 T 修改的已有工具

- `guest/probe-lib.ps1`：补 DNS 读取成功标志及异常/缺证处理，确保成功读系统 DNS 后可被下游识别，失败不被伪装成安全。
- `guest/bootstrap.ps1`：在来宾流程前增加对 DNS 原始读取状态/记录的 fail-closed 校验，并投放串联后的观测字段。
- `wsb-env.py`：增加归档独立 DNS 核验、运行时交付证据层级/迟到结果/类型/时限检查、证据归档与复判入口衔接；保持自动清场需实证，不把客户端未退出伪装成已清理。
- `notifier/kit/lib/live-isolation-probe.cjs`、`isolation-dns-policy.cjs`、`env-and-gate.cjs`：保留原始 DNS 记录并独立复算最终准入，不信任快照自报 `ok`/classification；修复判定对象被误作原始记录二次解析的接口错误。
- `notifier/kit/lib/evaluator.cjs`：将最终手动刷新点击、GET、DOM 与静默窗结束、发送时刻及最终记录绑定，拒收时序移前或未实证样本。
- `notifier/kit/lib/cdp.cjs`、`orchestrator.cjs`：补响应正文到达/唯一性验证、等待与证据归档衔接，避免早到响应代替真实最终响应。
- `notifier/kit/selftest/run-selftest.cjs`、`notifier/kit/MANIFEST.sha256`：更新上述行为的定向自检和清单摘要。
- `guest/runtime-safety.mjs`、`guest/runtime-driver.mjs`：纠正二启门禁的调用次数记账（必须确有唯一 first 调用，不预填成功）。正常释放证据门仍保留原 `r15-official-dispose/2` 要求；本批未实现或伪造该官方回调，故真实运行时停于门禁前。

## 新增的同批串联/反例工具

`offline/run-offline.ps1`（及同内容 `run42.ps1`）、`offline/port42.py`、`offline/integration.cjs`、`offline/sandbox_to_notifier.cjs`、`offline/verify_sandbox_chain.py`、`offline/verify_guest_logic.py`、`offline/probe-logic.ps1`、`offline/probe-serialization.ps1`、`offline/runtime_gate_checks.mjs`、`offline/sandbox_archive_fixture.py`、`offline/sandbox_eval.py`、`offline/sandbox_helper_checks.ps1`、`offline/sandbox_manifest_checks.py`。未改产品源码、R14 tgz 或用户环境；未删除旧证据。

## 证据与未通过项

A 离线入口真实 `exit 0`、25 条子命令无失败；真实 smoke 来宾验证通过但外层两次 `exit 3`，经一次有人值守关闭确认后 cleanup `exit 0`。B 的真实 DSH/Edge、正常 dispose、二启未证；C 未启动。详见 `REPORT.md` 与 `evidence/`。
