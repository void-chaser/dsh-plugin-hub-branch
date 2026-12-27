# 任务 42 · 第十五轮续接执行报告（R15-Tools 42）

日期：2026-12-23  
执行副本：`r15-tools42-20261223-204121`  
只读基线：`r15-tools-20261223-161819`（主控复核用；原件未覆盖）

## 结论

- **工具修复：完成到当前可验证边界。** 四项定向缺陷均在新副本中补修，并补了同批证据串联工具；正式插件、DSH 源码、R14 冻结包、用户 profile 均未改。
- **A 完整离线流程：通过。** `offline/run-offline.ps1` 实际退出码 `0`，`allPassed=true`、`failures=[]`，25 条子命令均符合预期。
- **B 沙盒实际运行：部分通过，未达到进入 C 的条件。** 真实禁网 Windows Sandbox 的来宾隔离采集与验证阶段通过；两次外层命令均以 `exit 3` 结束，因为 Windows Sandbox 客户端进程在等待窗结束后仍运行，需一次人工关闭确认。没有启动真实 DSH/Edge runtime，因为旧驱动仍不能产生官方正常 dispose 的绑定证据。
- **C / Notifier 16 项真实业务：未启动，0/16 新证据。** B 的运行时正常释放、二启和完整实机空载链未通过，不能投放冻结包或声称业务验收通过。

## A · 四项补修与离线实跑

1. **沙盒 DNS 读取成功状态**：`guest/probe-lib.ps1` 在成功读取系统 DNS 后设置 `systemReadOk=true`，读取失败或异常保留错误而非成功形状；`guest/bootstrap.ps1` 在运行前拒绝缺证或读取失败。`wsb-env.py` 的归档侧独立核验原始记录、布尔读取状态及三地址/空集分支，不能仅凭外层 `ok` 代证。
2. **Notifier 原始 DNS 证据到最终门禁**：保留原始 DNS 记录并由验收侧独立复算；`live-isolation-probe.cjs` 返回的判定结果不再被 `env-and-gate.cjs` 误当原始 DNS schema 二次解析。快照自身 `ok`、分类名及旧布尔值均不替代原始事实。
3. **运行时归档读写结构**：`wsb-env.py` 归档读取与 `verify.runtimeSummary.runtimeDeliverySummary` 写端对齐，同时严格拒收超限、缺证、错误类型和迟到结果；运行门继续检查阶段顺序、时限和交付清单。
4. **最终手动刷新证据绑定发送时间**：`evaluator.cjs` 将最终手动刷新点击、GET、DOM 观测绑定到静默窗结束及最终发送记录，发送前移到更早时间的篡改样本被拒；`cdp.cjs` / `orchestrator.cjs` 补了实际响应唯一性及证据等待，避免仅凭首个响应早到放行。
5. **同批串联与反例工具**：新增 `offline/integration.cjs`、`sandbox_to_notifier.cjs`、`verify_sandbox_chain.py`、`port42.py`、`probe-logic.ps1`、`probe-serialization.ps1`、`runtime_gate_checks.mjs`、`sandbox_archive_fixture.py`、`sandbox_eval.py`、`sandbox_helper_checks.ps1`、`sandbox_manifest_checks.py`、`verify_guest_logic.py` 及统一入口 `run-offline.ps1`。证据由真实沙盒来宾输出，经实际 Notifier parser/gate 解析；未用各模块独立合成的成功对象替代串联。

**A 原始证据**：`evidence/task42-offline/run-summary.json`（`allPassed=true`、25 commands、`failures=[]`）、`commands.json`、`invocation.log` 及各命令 stdout/stderr。`evidence/task42-smoke-to-notifier/` 是用真实 smoke 归档重放实际串联的正控及两份负控。

**串联实果**：正控 `positive.json` 的 `network-initial`、`network-final` 均为 `readable=true`、DNS `ok=true`、`mode=site-local-trio-no-route`、真实 `gateOk=true` 且 `errors=[]`。负控 `read-success-false-with-old-ok-true.json` 首帧 `gateOk=false`，报 `live-dns-system-read-error`、`live-host-or-lan-reachable`；负控 `external-raw-dns-with-trio-classification.json` 首帧 `gateOk=false`，报非回环 DNS、来源不一致、非精确三地址及声明/实测矛盾等。两负控最终帧在本地环境中恢复为安全值；全量归档仍应拒首帧，不能拿末帧替代。

## B · 真实禁网沙盒 smoke 与停止位置

- 批次目录：`evidence/sandbox/smoke-20261223-2049/`、`evidence/sandbox/smoke-rerun-20261223-2051/`。两次来宾 `result.json` 均 `ok=true`、`verify.ok=true`；`host.json` 记 `inputUnchanged=true`、`lateResultObserved=false`、`automaticCleanup=false`、`cleanupStatus=needs-confirmation-client-running`。两次外层实际退出码均为 `3`，原因相同：等待窗口结束时 `WindowsSandboxClient` 仍在运行。
- 通过 CUA 只读观测并处理本批的 Windows Sandbox 关闭提示（一次人工确认），窗口消失并核对无对应 RemoteSession 残留。随后按确切 scratch/runId 执行 `wsb-env.py cleanup` 得 `exit 0`；`cleanup-confirmed.json` 记 `cleaned=true`、`reason=ok`。这是一次已确认的收尾，不宣称为全自动无人值守退出。原 `host.json` 的自动清场失败如实保留。
- **运行时停止位置**：`wsb-env.py` 当前经 `runtime-driver.mjs` / `runtime-safety.mjs` 调真实 DSH 时，只有可证明官方 dispose completion 落在正常请求与进程退出之间才可判 `release proven`。当前驱动仍是外部进程退出形状，`completionEvidence=null`，不满足 `inspectNormalRelease` 的 `r15-official-dispose/2` 门禁。未伪造官方回调证据，未放宽门禁，未启动 DSH 或二启；C 不启动。最小解阻条件：在授权的新工具副本中提供可验证的官方正常 dispose 观测接口并完成离线回归，再由主控审核是否允许禁网实机运行时复测。

## 修改范围与退出码

- 自 T 基线修改的工具文件：`wsb-env.py`、`guest/bootstrap.ps1`、`guest/probe-lib.ps1`、`guest/runtime-driver.mjs`、`guest/runtime-safety.mjs`、`notifier/kit/lib/{cdp,evaluator,env-and-gate,isolation-dns-policy,live-isolation-probe,orchestrator}.cjs`、`notifier/kit/selftest/run-selftest.cjs`、`notifier/kit/MANIFEST.sha256`。具体差异可用 T 与本副本逐文件哈希/`git diff --no-index` 复核，另见 `CHANGES.md`。
- 实际退出码：A 离线入口 `0`；B smoke 首次外层 `3`、隔离复测外层 `3`、来宾阶段实质通过；人工确认清场 `0`；C 未执行（没有退出码）。`wsb-env` 自检和各离线子项以 `evidence/task42-offline/run-summary.json` 为准。
- 没有提交、推送、合并、发布，也没有关闭 #20 或进入第十六轮。
