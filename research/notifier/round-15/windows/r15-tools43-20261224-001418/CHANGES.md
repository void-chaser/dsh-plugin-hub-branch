# 任务 42 · 变更与修复记录

本副本源自 `r15-tools42-20261223-204121`（其保留不变），是任务 42 的续接新研究副本。只读基线 T=`r15-tools-20261223-161819` 保持只读；下列修改仅属验收/沙盒工具，不是正式插件、冻结候选、提交或发布。

## 相对 T 修改的已有工具

- `guest/probe-lib.ps1`：补 DNS 读取成功标志及异常/缺证处理，确保成功读系统 DNS 后可被下游识别，失败不被伪装成安全。
- `guest/bootstrap.ps1`：在来宾流程前增加对 DNS 原始读取状态/记录的 fail-closed 校验，并投放串联后的观测字段。
- `wsb-env.py`：增加归档独立 DNS 核验、运行时交付证据层级/迟到结果/类型/时限检查、证据归档与复判入口衔接；保持自动清场需实证，不把客户端未退出伪装成已清理。
- `notifier/kit/lib/live-isolation-probe.cjs`、`isolation-dns-policy.cjs`、`env-and-gate.cjs`：保留原始 DNS 记录并独立复算最终准入，不信任快照自报 `ok`/classification；修复判定对象被误作原始记录二次解析的接口错误。
- `notifier/kit/lib/evaluator.cjs`：将最终手动刷新点击、GET、DOM 与静默窗结束、发送时刻及最终记录绑定，拒收时序移前或未实证样本。
- `notifier/kit/lib/cdp.cjs`、`orchestrator.cjs`：补响应正文到达/唯一性验证、等待与证据归档衔接，避免早到响应代替真实最终响应。
- `notifier/kit/selftest/run-selftest.cjs`、`notifier/kit/MANIFEST.sha256`：更新上述行为的定向自检和清单摘要。
- `guest/runtime-safety.mjs`、`guest/runtime-driver.mjs`：纠正二启门禁的调用次数记账（必须确有唯一 first 调用，不预填成功）。保留原 `r15-official-dispose/2` 要求；随后在本副本增加辅助 runProfile Promise 观测 schema（见下），未实现或伪造官方 dispose 回调。

## 新增的同批串联/反例工具

`offline/run-offline.ps1`（及同内容 `run42.ps1`）、`offline/port42.py`、`offline/integration.cjs`、`offline/sandbox_to_notifier.cjs`、`offline/verify_sandbox_chain.py`、`offline/verify_guest_logic.py`、`offline/probe-logic.ps1`、`offline/probe-serialization.ps1`、`offline/runtime_gate_checks.mjs`、`offline/sandbox_archive_fixture.py`、`offline/sandbox_eval.py`、`offline/sandbox_helper_checks.ps1`、`offline/sandbox_manifest_checks.py`。未改产品源码、R14 tgz 或用户环境；未删除旧证据。

## 证据与未通过项

A 离线入口真实 `exit 0`、25 条子命令无失败；真实 smoke 来宾验证通过但外层两次 `exit 3`，经一次有人值守关闭确认后 cleanup `exit 0`。这些是继承基线 `r15-tools42-20261223-204121` 的结果。

## 续接 r15-tools42b-20261223-205926

- `guest/runtime-driver.mjs`、`guest/runtime-safety.mjs`：增加辅助 runProfile Promise 正常释放观测及 `r15-official-runprofile-dispose/1` receipt；不是官方 dispose 回调，不改 DSH 源码。新增 `offline/runprofile_observer_fixture.mjs`，仅合成测试 4/4。
- `wsb-env.py`：归档 reader 增加对该辅助 schema 的严格校验和 releaseCheck reason 耦合；旧 schema 分支保留，selftest 15/15 exit 0。
- 新 `offline/run-offline.ps1` 26 命令真实 exit 0。真实禁网 Sandbox runtime 外层 exit 3，来宾 `result.json ok=true`、runtime 双启与隔离正向数据成立；人工确认关闭并 cleanup exit 0。独立 `verify` 对原始归档真实 exit 1，剩余拒绝原因为 host 自动清场未证及原 host recorded verify 非 ok。B 部分通过，C 未启动，Notifier 新证据 0/16。

## 最终复测与 C 审查（2026-12-23 21:15–21:19 +08:00）

- 在授权额外实机复测一次内，新建 `evidence/sandbox/runtime-observer-20261223-02`（runId `c24f1cc0b36d163ad71df7c8bc454127`）：结果为外层真实 exit 0、stderr 空，见 `diagnostics/sandbox-runtime-02.exit.txt`。等待结果落盘时 CUA 只观察到本批退出提示并确认其关闭按钮一次；host 自动观察到退出并完成清理。未编辑原始结果或改为成功。
- `runtime.json` 两次真实 rc.4 空载均正常释放：pid 10160→10016、ready 2704/2697 ms，exit/shutdown code 均 0、未强杀、端口释放、仅回环、边界探测回环自验成功且非回环请求 0；二启决定 allowed、actualInvocations=1，结束 residualProcesses 空。
- 独立 reader 对本原始归档 `verify` 真实 exit 0、stderr 空、`ok=true,reasons=[]`，见 `diagnostics/archive-verify-runtime-02.json`。先前 archive-01 原档保留（外层 exit 3/verify exit 1），不改写不冒充。B 至此通过，含一次有人值守退出确认与自动清理实证。
- 审查 C：普通 runtime 入口仍严格禁插件，本副本无任务书允许的独立 R15B 专用投放/浏览器编排入口及原定 16 项固定夹具；旧矩阵仅 BLOCKED 行。未改信任边界、未自建通用执行器、未创建 C 沙盒、未安装/加载冻结包，16 项真实业务新证据 0/16，记为入口与夹具缺失的 BLOCKED。

详见 `REPORT.md`、`evidence/`、`diagnostics/`；未覆盖或删除旧批次原档。
