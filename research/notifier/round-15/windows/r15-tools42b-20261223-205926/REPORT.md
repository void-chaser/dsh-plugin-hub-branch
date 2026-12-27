# 任务 42 / R15 续接实测报告（副本 r15-tools42b-20261223-205926）

最终状态：**A 通过；B 通过（一次有人值守退出确认，自动清理与独立复判 exit 0）；C 未启动，缺少任务书授权的专用 R15B 入口与固定业务夹具；Notifier 16 项真实业务 0/16 新证据。** 待主控独立审核，不表示产品通过。

## 1. 工具修复

四项原有修复及同批工具继承自 `r15-tools42-20261223-204121`。本轮只改本副本，未改正式产品、R14 冻结 tgz、官方源码、用户 profile/配置、系统设置或安全策略。`main` 保持干净，HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`。

1. `guest/runtime-driver.mjs`、`guest/runtime-safety.mjs`：旧实测驱动固定 `completionEvidence:null`。现由 Electron `--expose-internals` 加载钩子调用官方导出 `runProfile`，持有其返回 Promise，记录请求/退出时间，仅在正常 resolve 为 shutdown code 0 时产出 `r15-official-runprofile-dispose/1`。**这是辅助 Promise 观测，不是官方 `runtime.dispose` 回调；未修改 DSH 官方源码或磁盘文件。** 纯策略夹具 `offline/runprofile_observer_fixture.mjs` 4/4（`syntheticOnly=true, actualDshUsed=false`），不计真实证据。
2. `wsb-env.py`：保留旧 `r15-official-dispose/2` 严门，新增对辅助 schema 的严格身份、rc.4 版本、nonce 格式、pid、四段时间因果、resolved/shutdownCode 0/未拒绝/未强杀与 recorded releaseCheck.reason 耦合校验。Python 编译 exit 0；既有纯数据 `selftest` 15/15，真实 exit 0。新 schema 完整负例矩阵尚未补入 selftest。

## 2. A 离线整链：PASS

`offline/run-offline.ps1` 真实 **exit 0**：`PASS; commands=26; failures=0; scratchRemoved=True`。`evidence/task42-offline/run-summary.json` 为 `allPassed=true, failures=[]`，raw stdout `diagnostics/offline-run-b.stdout.txt`。这是工具和离线夹具通过，不是真实业务通过。

## 3. B 禁网 Windows Sandbox 真实空载：PASS

一次额外实机复测（`runtime-observer-20261223-02`，runId `c24f1cc0b36d163ad71df7c8bc454127`，scratch `R15WSB1-dbuhykv_`）；外层实际 **exit 0**，stderr 空，见 `diagnostics/sandbox-runtime-02.exit.txt`、`sandbox-runtime-02.stdout.txt`。

- 在真实来宾 `out/result.json` 已落盘、不在授权/安全弹窗前，CUA 观察到本批客户端错误“正在关闭远程环境。连接将关闭。”并只确认其关闭按钮一次，随后进程消失。等待期内 host 自行观察到退出并完成自动清理，未人工改证据或代为点击授权。这是**有人值守退出确认**，不是无人值守成功。
- `host.json`：`passed=true`、`launcherExitCode=0`、`automaticCleanup=true`、`cleanupStatus=auto-cleaned`、`scratchCleanup.cleaned=true/reason=ok`、`scratchExists=False`；`verify.ok=true/reasons=[]`、`inputUnchanged=true`、`lateResultObserved=false`、`clientPidsAfterWait=[]`。boot 22.89 s，结果到达 160.61 s，总计 181.16 s。
- `result.json`：`stage=done, ok=true, errorType=null, isolationInitialOk=true, isolationFinalOk=true, runtime.ok=true`；`runtime-driver-stdio.json` 记录 `exitCode=0`。运行时完整交付 2294 文件、1,123,014,357 B，精确成员与摘要复核通过，`runtimeDeliverySummary` 层级读取正确。
- `runtime.json` 两次真实 rc.4 DSH 空载：首启 pid 10160、ready 2704 ms；二启 pid 10016、ready 2697 ms。两次 `ok=true`、root 401、`onlyLoopbackListen=true`、`portFreed=true`、`edgeCheck.ok=true`、非回环请求 0、Edge boot 成立、HTML 200、10 个 JS 200、textLen 79；stopInfo `exitCode=0, signalCode=null, forceKilled=false, aliveAfter=false`，shutdown receipt code 0，`releaseCheck.proven=true`。二启决定 `allowed=true, actualInvocations=1, reason=first-release-proven-and-isolation-ok`；结束时 residualProcesses 为空。
- **独立归档复判**：`wsb-env.py verify evidence/sandbox/runtime-observer-20261223-02` 真实 **exit 0**，stderr 空；`diagnostics/archive-verify-runtime-02.json` 为 `ok=true,reasons=[]`，first/second normalRelease 均 proven，cleanup automatic true/status auto-cleaned/scratchCleaned true，clientPidsAfterWait 空。当前无 WindowsSandbox 进程。
- 先前 `runtime-observer-20261223-01` 无值守确认被如实留为部分通过（外层 exit 3、verify exit 1）；未改其 host.json，未拿它冒充成功。本轮只有上述一次额外实机复测。

## 4. C / R15B 16 项：BLOCKED

A、B 已通过后审查 C 输入。现有本副本仅有常规 `wsb-env.py` 的禁插件 smoke/runtime 与离线工具，无任务书第 16 条允许的**单独 R15B 专用入口**，也没有经过审阅、绑定唯一冻结包和原定 16 项时序/故障注入的投放脚本。旧 `r15n-20261222-001255` 只有全 BLOCKED 的 matrix/report，没有可复用 runner。默认入口明确禁止插件装载；临时改它或把普通 runtime 扩成可安装 Notifier 的入口会改变信任边界并另建架构，任务书要求此时停止该分支。未创建 C 沙盒，未安装冻结包或运行任何业务，**Notifier 16 项 0/16 新证据**。这是测试入口/夹具缺失阻塞，不是产品失败证据。

## 5. 待主控/用户裁决

1. 是否接受辅助 runProfile Promise receipt 与第一次不碰原始档、第二次有人值守正常收尾的 B 证据。
2. 是否提供或授权建设限定唯一冻结 tgz、R15B 专用入口、回环 Webhook/模型替身/计数审批夹具和 16 项固定编排的下一工具批次；在此之前 C 保持 BLOCKED。
3. R14 冻结 `ABB3=9da97e68…` 未动；#20 保持打开。未提交、推送、合并、发布或进入第十六轮。
