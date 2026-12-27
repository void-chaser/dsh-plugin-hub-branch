# R15A.4 Windows Notifier 验收工具修订与离线收口报告

日期：2026-12-22（Asia/Shanghai）  
批次：`research/notifier/round-15/windows/r15a4-20261222-113000/`  
结论：**离线收口达标，待主控独立复核。** 两套独立对照分别 **18/18、24/24** 符合；绑定真实 R12 历史文件的受限自检 **14/14**；默认 `check` 静态只读且零子进程；最终 ZIP 解包后再验清单、冻结包和静态检查通过。真机状态不变：**BLOCKED-ISOLATION，0/16 未实测**；不得据此启动 R15B、关闭 #20 或放行合并/发行。

## 1. 范围、输入与未触碰边界

- 只在全新独占批次写入；`main`、其他工作树、旧批次和冻结产品只读。受核时 `main` 与本地 `origin/main` 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`，`main` 干净；R14 候选非 commit 树为 `9da97e682fd1dace8d1806e495689bcb2cbaf188`，现场为 83 modified + 12 untracked + 0 staged，87 项清单通过。详见 `evidence/input-identity-audit.json`。
- 任务书 `handoff/33-windows-notifier-acceptance-closure.txt` SHA-256：`b8184ff0b4d81e29ae478c21b4fbede209fdc760b51f8060a1a007a8fc02d0c2`。R15A.3 输入清单自身 SHA-256：`52d0f9edf99bd68d67eb6b468e19188234d2017679ca39be8f19a0d3121a515c`。
- 冻结单包未改：`wingsky-1-dsh-notifier-0.2.13.tgz`，413808 B，172 成员，SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`。这是待验产品输入，不是 R15A.4 交付物。
- 未修改产品源码/构建、正式测试、依赖、门禁、CI、版本或历史证据；未提交、推送、发帖、发布；未运行真实 `run`、DSH、安装器、真实浏览器、审批工具、模型、网络探测或仓库构建/门禁命令；未改 profile、机器环境或网络环境。独立对照用纯内存合成页/受控夹具替换外部 I/O，不替换校验器或判据。

## 2. 增量修订摘要

1. **门控与安装绑定（`kit/lib/env-and-gate.cjs`、`orchestrator.cjs`）**：外侧隔离原件必须形状正确、关键字段齐全并与同批同环境时效、实时内侧状态一致；`null` 不再因外层哈希正确而通过，初启和重启前均前置阻断。锁文件按真实 importer/`packages` 解析，当前安装入口的 Notifier `file:` 依赖、同条解析与 SRI 必须绑定到同一本地冻结包；其他包同形声明不充数。安装审计要求宿主实际解析/加载与浏览器实收资源均有受控核证，不能只靠预期路径哈希。门控、锁文件与安装审计拒绝均发生在对应后续动作之前。
2. **业务重算与及时停止（`kit/lib/evaluator.cjs`、`cdp.cjs`、`reason-parser.cjs`）**：保留原有 16 项精确场景、禁发条件、正文/频道原因、首次恢复、+18s 采样/至少 5s 静默、+19s 反证、手刷与状态核对；用真实记录的时序、请求/响应、快照、调用链、结果矩阵、资源与清场台账交叉重算，缺字段不再默认为成功或空数组。错误证据在对应阶段阻断并返回业务失败，不推迟到最终报告。
3. **接收器断连语义（`kit/lib/webhook-lifecycle.cjs`）**：区分正常读到完整请求后响应、响应未完成即断开、以及等待结束；按真实事件序号/时刻与因果先后核对，不能把超时等待结束当作断开证据，也不强求旁路观察先于浏览器。
4. **实际浏览器代码的离线执行（`kit/selftest/page-runtime.template`、`kit/selftest/memory-dom.cjs`）**：独立内存 DOM、事件、时钟与后端快照中编译并执行实际观察、选择、保存与点击代码；后端状态与页面状态分别驱动，不用源码字符串匹配或后端结果直接伪造符合预期的 DOM。CFG-01 保存 PUT 成功、有效配置回读与唯一目标卡片同步先于探测；失败不得发送。最终审计将 CFG-01 的保存失败从仅最终重算推进到运行时及时停止：保存按钮不可用/点击未生效、PUT 非 200、或 PUT 返回 200 但 effective 回读仍与目标不符时，编排器立即记录 `cfg-01-off-save-gate` 并返回退出 2，绝不进入全局测试发送。对应 T12 第 14–16 个阻止用例实际驱动真实编排与内存页面；为此内存页面改为在渲染时克隆配置草稿，点击只改草稿，保存请求单独提交草稿，后端持久化独立，确保“响应 200 而未落盘”的负例确实未被页面引用别名短路。重挂仅允许在指定场景计时前；自动观察与双笔间不切换、不清空、不重配。
5. **旧回归保留**：R15A.2→R15A.3 修过的误报、假绿、正例兼容和历史结构问题保留；绑定真实 R12 历史文件的 T06/T10 等校准不退化。R15A.4 初步内存页面集成时曾出现自检失败，已修正为同一实际代码链通过，未降低断言或删除反例。
6. **真伪分层**：业务 16/16 与目录自洽只说明证据内部状态；合成/未证明外部来源时正式结果仍拒收（退出 2），不把内部通过冒充真机通过。本批没有用增加无关测试数追求全绿，自检仍为原有 14 组意图（T12 在同一组内由 13 个阻止用例扩展到 16 个）。

### 2.1 三处静态采集风险的正反离线证据

| 风险 | 正向受控路径 | 反向/错误分支 | 证据 |
|---|---|---|---|
| CFG-01 实际保存与目标同步 | 内存页面执行保存/回读/同步及探测代码，受控保存成功后才发送；全链 T11 | 运行时保存按钮禁用、PUT 500、PUT 200 但 effective 未持久化均在探测前退出 2、零全局发送点击；事后目标禁用/旁路或状态不一致被业务重算拦截 | `selftest-restricted.json` T03/T11/T12（第 14–16 阻止用例）；24 表 `disabled-target`、`stale-status`、`clean-synthetic` |
| 接收器“等待结束”与真实断连 | 收齐请求再响应、响应前断开分别记录 received/responded 或 client-closed 与实际时刻；生命周期单测与全链 T11 | 用超时/等待结束代替断开、先后倒置或耗时缺失被拒 | `selftest-restricted.json` T11/T12；18 表 `response-before-click`；24 表 `dom-before-receiver`、`missing-marker-times` |
| 观察/选择/手刷真实执行 | 页面模板和点击/轮询逻辑在独立内存页面真实执行，时钟步进 +18s/+19s 与点击因果可核 | 空点击、错行、晚状态读、复用图、缺静默末采集、错误恢复快照被拒 | `selftest-restricted.json` T03/T09/T11/T13；24 表 `card-only-stale`、`no-hold-capture`、`unrelated-sse`、`wrong-recovery`、`one-shot-reused` |

这些是离线受控证明；真实 Chromium 渲染、Windows 宿主加载/Toast、HKCU、扬声器实听仍未实测。

## 3. 第一套 18 组独立对照：逐项前后

数据源：R15A.3 原证据 `evidence/before-vs-after-18cases.json`（旧字段原样读取）与本批新鲜 `evidence/independent-18-replay.json`；展开表 `before-vs-after-18cases.tsv`。A.2 是历史原基线（PASS/FAIL/BLOCKED 为原始结论，`MISMATCH` 表示与预期相反）；A.3 与 A.4 按预期比较。**A.3 18/18 保持，A.4 18/18。**

| # | 场景（归属 ID） | 预期 | R15A.2 历史原件 | R15A.3 | R15A.4 |
|---:|---|---|---|---|---|
| 1 | fixture-control（HIST-01） | PASS | PASS | PASS | PASS |
| 2 | known-non-silent（HIST-01） | REJECT | FAIL | BLOCKED：browser-notification-not-silent | BLOCKED：同左 |
| 3 | known-unrelated-second-row（B3-01） | REJECT | FAIL | BLOCKED：卡片内容不符 | BLOCKED：同左 |
| 4 | known-false-visible-webhook（HIST-02） | REJECT | FAIL | BLOCKED：频道失败却标可见 success/ok | BLOCKED：同左 |
| 5 | known-missing-receiver-times（B3-02） | REJECT | BLOCKED | BLOCKED：收/发与耗时缺失/非法 | BLOCKED：同左 |
| 6 | no-page-post a（B3-03a） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：无 POST/未接受/缺停轮询/恢复快照非新终态 | BLOCKED：同左 |
| 7 | no-page-post b（B3-03b） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：同左 | BLOCKED：同左 |
| 8 | first-recovery-still-old（B3-03b） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：恢复快照非最终新记录 | BLOCKED：同左 |
| 9 | correct-window（HIST-01） | PASS | PASS | PASS | PASS |
| 10 | late-status-read（HIST-01） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：静默/保持窗口额外状态读 | BLOCKED：同左 |
| 11 | unrelated-notification（HIST-01） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：浏览器通知内容不符 | BLOCKED：同左 |
| 12 | response-before-click（HIST-02） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：接收器到/响应早于点击 | BLOCKED：同左 |
| 13 | wrong-visible-failure-reason（HIST-03） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：页面可见原因不符 | BLOCKED：同左 |
| 14 | second-500-after-final-history（B3-01） | REJECT | PASS（MISMATCH 假绿） | BLOCKED：归档/显示早于终态、耗时不符 | BLOCKED：同左 |
| 15 | R12 structured channels（HIST-03） | PASS | BLOCKED（假拒） | PASS | PASS |
| 16 | R12 structured channels（HIST-04） | PASS | BLOCKED（假拒） | PASS | PASS |
| 17 | localized-timeout（HIST-04） | PASS | FAIL（假拒） | PASS | PASS |
| 18 | bounded-history-200（HIST-01） | PASS | FAIL（假拒） | PASS | PASS |

覆盖构成：6 个正向/兼容控制、8 个历史假绿反例、4 个 R15A.2 假拒正例；合计 18。精确错误数组见 TSV/JSON。

## 4. 第二套 24 组独立对照：逐项前后

数据源：冻结的 `evidence/pre-r15a3-lead-new24.txt`（旧 A.3 观察）、`before-vs-after-24cases.tsv`、本批新鲜 `evidence/independent-24-replay.json`。旧 A.3 为 **6 MATCH / 18 MISMATCH**；A.4 为 **24/24 符合，mismatches=0，violations=0**。`pass=n/a` 仅用于未启动任何业务阶段的门控拒绝；`inj` 为注入命中计数器，不代替真实动作台账。审查类 `internal` 仅指内部一致性，`formalExit` 是含来源层的正式退出码。

| # | 对照名称 | 类型与预期 | R15A.3 旧实际 → 判定 | R15A.4 新实际 → 判定 |
|---:|---|---|---|---|
| 1 | control | 编排：rc=0 且 starts=2、probe=1 | rc0, installs1, starts2, submit1, allow1, probe1 → MATCH | rc=0；pass=16/16；cdp=2；inj=0 → MATCH |
| 2 | isolation-control | 编排：rc=3 且 installs=0 | rc3, installs0, starts0, submit0, allow0, probe0 → MATCH | rc=3；pass=n/a；cdp=0；inj=1 → MATCH |
| 3 | restart-control | 编排：rc=2 且 probe=0 | rc2, installs1, starts2, probe0，重启审核三失败 → MATCH | rc=2；pass=15/16；cdp=2；inj=1 → MATCH |
| 4 | outer-null | 编排：rc=3 且 installs=0 | rc0, installs1, starts2, probe1 → MISMATCH | rc=3；pass=n/a；cdp=0；inj=1 → MATCH |
| 5 | other-package-lock | 编排：rc=2 且 starts=0 | rc0, installs1, starts2, probe1 → MISMATCH | rc=2；pass=0/16；cdp=0；inj=1 → MATCH |
| 6 | restart-drift | 编排：rc≠0 且 probe=0 | rc1, installs1, starts2, probe1，history content/order changed → MISMATCH | rc=2；pass=15/16；cdp=2；inj=1 → MATCH |
| 7 | forced-stop | 编排：rc≠0、starts=1、probe=0 | rc1, starts2, probe1，force-kill/非优雅停止 → MISMATCH | rc=2；pass=15/16；cdp=1；inj=1 → MATCH |
| 8 | preseeded | 编排：rc≠0、submit=0、allow=0 | rc1, submit1, allow1，marker 预置 → MISMATCH | rc=2；pass=11/16；cdp=1；inj=1 → MATCH |
| 9 | no-tool-result | 编排：rc≠0、allow=0 | rc1, allow1，缺 raw tool result → MISMATCH | rc=2；pass=11/16；cdp=1；inj=1 → MATCH |
| 10 | r14-zh | 编排：rc=0 | rc1，A/B 中文标题或正文不符 → MISMATCH | rc=0；pass=16/16；cdp=2；inj=1 → MATCH |
| 11 | clean-synthetic | 审查：内部一致且 16/16，但外部来源未证 → 正式 exit2 | pass16, internal=true, formalExit=2 → MATCH | formalExit=2；pass=16/16；internal=true；inj=0 → MATCH |
| 12 | nonzero-install | 审查：识别 official-install 非零并拒收 | pass16, internal=false, formalExit=2，command-exit-nonzero:official-install:1 → MATCH | formalExit=2；pass=16/16；internal=false；inj=1；首因同左 → MATCH |
| 13 | card-only-stale | 审查：HIST-03 卡片状态/DOM 不符并拒收 | pass15, internal=false, formalExit=1，samples/summary 与观察不符 → MATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 samples-vs-observations:HIST-03 → MATCH |
| 14 | disabled-target | 审查：保存目标禁用并拒收 | pass16, internal=true, formalExit=2, reasons=[] → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 HIST-03 观察不符 → MATCH |
| 15 | no-hold-capture | 审查：缺静默末采集并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 HIST-01 观察不符 → MATCH |
| 16 | unrelated-sse | 审查：SSE 通知内容不符并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 HIST-01 观察不符 → MATCH |
| 17 | stale-status | 审查：状态时刻及原因不符并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 HIST-03 观察不符 → MATCH |
| 18 | dom-before-receiver | 审查：慢 200 未响应即归档/显示并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 HIST-02 观察不符 → MATCH |
| 19 | wrong-recovery | 审查：首恢复快照非最终新记录并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 B3-03b 观察不符 → MATCH |
| 20 | missing-marker-times | 审查：缺结果收到/标记发出原始时刻并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 MULTI-02 观察不符 → MATCH |
| 21 | different-call | 审查：问答 callId 改变并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=15/16；internal=false；inj=1；首因 MULTI-02 观察不符 → MATCH |
| 22 | one-shot-reused | 审查：全场景复用一图/证据矛盾并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=2；pass=16/16；internal=false；inj=8；截图采集长度不符 → MATCH |
| 23 | one-port-only | 审查：清场端口只核一个并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=1；pass=16/16；internal=false；inj=1；登记四端口实核一端口 → MATCH |
| 24 | contradictory-matrix | 审查：同 ID 先阻后过/重复矛盾并拒收 | pass16, internal=true, formalExit=2 → MISMATCH | formalExit=2；pass=16/16；internal=false；inj=1；matrix-duplicate-id:HIST-01 → MATCH |

前 10 行为受控编排，后 14 行为审查/重算层。旧失败原因为按旧证据直接记录；新失败数组、期望值全量在新鲜 JSON/TSV，不在报告摘录中改写旧值。

## 5. 原 16 项业务验收能力：实现、模拟、真机状态

全部 16 项均由验收工具链实现并在受控离线全链/独立重算中有证据；**真机一律未实测**，不是“通过真实宿主”。`coverage-16-items.tsv` 为逐项实现路径、模拟方式、真机状态和主证据的机器可读表。

| 项 | 场景 | 离线实现/模拟证据 | 真机 |
|---|---|---|---|
| INST-01 | Windows rc.4 隔离安装、实际解析加载、浏览器实收资源核证 | 锁/门控/安装审计离线夹具；T05/T11/T12；24 编排与审查 | BLOCKED-ISOLATION |
| HIST-01 | 仅浏览器快速投递、静默唯一通知 | T03/T07/T08/T09/T11/T13；18 正反；24 control/采集反例 | 未实测 |
| HIST-02 | Webhook 延迟实测后 200、正文/频道因果一致 | T06/T07/T08/T11；18 时序正反；24 编排/重算 | 未实测 |
| HIST-03 | Webhook 500 持久化、真实页面失败状态与可见原因 | T06/T07/T11；绑定 R12 历史；18 中英文正反；24 状态反例 | 未实测 |
| HIST-04 | timeoutSec=1 超时；断连终态与实测耗时 | T06/T08/T11；18 本地化 timeout 正例；生命周期测试 | 未实测 |
| B3-01 | 重叠双笔，约 9s 先 200 后 500，静默/终态边界 | T09/T11；18 中两项 B3-01；24 观察器与归档反例 | 未实测 |
| B3-02 | 跨周期晚归档，首 16s、次约 2s，真实耗时 | T07/T11；18 receiver-times 反例；24 r14-zh 与耗时反例 | 未实测 |
| B3-03a | 发送前预取失败，首次拦截立即 500 | T07/T10/T11；18 no-page-post；24 恢复/注入边界 | 未实测 |
| B3-03b | 预取/首读中断，首恢复快照即最终新 500 | T07/T10/T11；18 两项恢复反例；24 wrong-recovery | 未实测 |
| CFG-01 | 设置保存、effective 回读、关/开对照、真实点击 | T03/T11/T12；24 disabled-target、状态/端口反例 | 未实测 |
| MULTI-01 | 并发 A 审批/B 提问通知归属、本地化与唯一正文 | T07/T11/T12；24 r14-zh、missing-marker-times | 未实测 |
| MULTI-02 | B 真实 UI 提交唯一答案、原始结果回传、后续专属标记 | T07/T11/T12；24 different-call、missing-marker-times 等 | 未实测 |
| MULTI-03 | B 期间 A 仍待审批、执行计数恒 0、答案不串 | T11/T12 全链状态/计数/归属检查 | 未实测 |
| MULTI-04 | 回到 A 真实拒绝，宿主 rejected、最终执行仍 0 | T11/T12 全链审批/结果/计数 | 未实测 |
| MULTI-05 | 独立允许一次样本真实点击，执行恰 0→1 不重复 | T03/T11/T12 实际点击与计数/重复检查 | 未实测 |
| RST-01 | 优雅关停重启一次，包/配置/历史/状态/观察器一致，重启前复核 | T09/T11/T12；24 restart-control/drift/forced-stop | 未实测 |

T11 的“全链”是真实编排在独立内存页面/虚拟目录和受控外设上的离线执行，不是实际 Windows 安装或 Chromium；T12 共 16 个真实编排阻止用例；对前置失败后的后续动作计数为零，其中新增三项验证 CFG-01 保存失败时零全局发送点击且 `abortedStage=cfg-01-off-save-gate`。T13 分开内部自洽与外部来源并抓全部篡改反例。

## 6. 实际最终命令、退出码与观察

完整入口在 `commands-and-exit-codes.tsv`；下表是最终冻结工具上实际执行并留档的命令。开发迭代中曾出现自检/重放暂时非零，均为被修订捕获的缺陷，最终结果以本表及原始证据为准。

| 阶段 | 实际命令（PowerShell 中调用） | 退出码 | 实际观察与证据 |
|---|---|---:|---|
| 语法自检 | `node --check <B>\kit\lib\orchestrator.cjs`；`node --check <B>\kit\selftest\run-selftest.cjs` | 均 0 | 两文件语法检查通过；无临时 DBG 输出残留 | 最终控制台记录 |
| 清单再生成 | `node -e "const m=require(process.argv[1]); console.log(JSON.stringify(m.writeManifest(process.argv[2])))" <B>\kit\lib\manifest.cjs <B>\kit` | 0 | count=26；`kit/MANIFEST.sha256` 自身 SHA-256 `5b00a519ec5fa13b73f66b29c9adf5502e21d49fe48986140ec597b4c4493a9f` | `kit/MANIFEST.sha256` |
| 默认静态 check | `node --permission --allow-fs-read=<B>\kit <B>\kit\run-r15.cjs check` | 0 | 清单 ok=true、26/26、bad/oob/dup/link/extra=0；内含冻结 tgz ok、413808 B；`processesSpawned=0`、`scope=static-readonly-zero-subprocess`；`evidence/check-restricted.json` |
| 绑定真实 R12 历史自检 | `node --permission --allow-fs-read=<B>\kit --allow-fs-read=<H> <B>\kit\selftest\run-selftest.cjs --r12-history <H>`，`<H>` 为 R12 批次真实 `history-refresh-4cases.json` | 0 | passed=14、failed=0、total=14；r12BoundFromFile=true；permissionRestricted=true；realHostRun=false；T11 全链与含 16 个阻止用例的 T12 均通过；`evidence/selftest-restricted.json` |
| 第一套独立 18 | `node --permission --allow-fs-read=<R> <B>\evidence\lead-18-comparison-runner.cjs`，`<R>=WORKSPACE/dsh-plugin-hub\research` | 0 | total=18、mismatches=0；6 个控制/兼容正例、8 个历史假绿反例、4 个兼容正例全部符合预期；`evidence/independent-18-replay.json` |
| 第二套独立 24 | `node --permission --allow-fs-read=<R> <B>\evidence\r15a4-independent-replay.cjs` | 0 | total=24、matched=24、mismatches=0、violations=0；`evidence/independent-24-replay.json` |
| 最终封装 | PowerShell/.NET：仅在独立 staging 父目录放最终 `kit/`，`ZipFile.CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Optimal,$false)` 生成唯一候审 ZIP | 0 | 553703 B、27 条目、全部在 `kit/` 下；ZIP SHA-256 `6e066f667c56372348553fb609786cbc8ddd613b8a32ee5c7b9dfdbc782d8971` | `evidence/zip-extract-verification.json` |
| 解包后独立复验 | 在独占临时目录 `ZipFile.ExtractToDirectory`；`node --permission --allow-fs-read=<tmp>\kit <tmp>\kit\run-r15.cjs check` | 0 | 解出清单自身与源 kit 均为 `5b00a519ec5fa13b73f66b29c9adf5502e21d49fe48986140ec597b4c4493a9f`；ok=true、26/26、tgz ok、spawned=0；临时目录用完清理；`evidence/zip-extract-verification.json` |
| 只读收口完整性复读 | `git -C <main> rev-parse HEAD`、`git -C <main> rev-parse origin/main`、`git -C <main> status --porcelain`、`git -C <r14> status --porcelain` 及冻结包/R12/任务书 Get-FileHash | 0 | main 与 origin/main 均 `952447f9…` 且干净；R14 仍 83 modified + 12 untracked + 0 staged；冻结包、R12 历史、任务书哈希与入场一致；`evidence/final-integrity-recheck.json` |
| 批次封签 | 生成/逐行校验 `SHA256SUMS.txt`（见下） | 0 | 覆盖候选 ZIP、整套 kit、两份前后表、覆盖表、证据、报告和本命令表；逐行重算哈希全部一致；自引用不写入自身 | `SHA256SUMS.txt` |

说明：`<B>` 为本报告批次绝对路径；受限命令实际在 PowerShell 7 中通过 `node --permission` 执行。若本机外部设置了 `NODE_OPTIONS`，复现前可置空，本批结果不依赖外部 Node 选项。未把旧 A.2/A.3 原件的预期红算作本批判定失败；本批原件只读保留在各自旧批次，A.3 旧文件仅作基线读取，未改其内容。开发迭代时曾出现“CFG 保存失败晚判”“忽略持久化夹具被页面引用别名短路”“草稿改动使历史 DOM 陈旧”等暂红，均通过修正工具/夹具逻辑与上表最终全绿，不存在放宽断言、跳过用例或额外无关测试。

## 7. 完整复现入口（只读离线）

在 PowerShell 7 中执行以下块；只读取本批和 R12 原始历史文件，输出 JSON 到控制台，不启动宿主/浏览器/安装器，不改网络或旧证据：

```powershell
$env:NODE_OPTIONS=''
$B='WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\r15a4-20261222-113000'
$H='WORKSPACE/dsh-plugin-hub\research\notifier\round-12\windows\r12n-20261221-1646\evidence\slot-new\history-refresh-4cases.json'
$R='WORKSPACE/dsh-plugin-hub\research'

node --permission "--allow-fs-read=$B\kit" "$B\kit\run-r15.cjs" check
node --permission "--allow-fs-read=$B\kit" "--allow-fs-read=$H" "$B\kit\selftest\run-selftest.cjs" --r12-history "$H"
node --permission "--allow-fs-read=$R" "$B\evidence\lead-18-comparison-runner.cjs"
node --permission "--allow-fs-read=$R" "$B\evidence\r15a4-independent-replay.cjs"
```

解包复验（只用新临时目录；不要覆盖旧证据）：

```powershell
$U=Join-Path $env:TEMP ('r15a4-review-'+[guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath "$B\deliverables\r15a4-notifier-offline-qa-kit.zip" -DestinationPath $U
node --permission "--allow-fs-read=$U\kit" "$U\kit\run-r15.cjs" check
# 核完确认 $U 为本轮创建的临时目录后再 Remove-Item -LiteralPath $U -Recurse -Force
```

批次完整性：在 `$B` 下逐行以 `"<64hex> *<relpath>"` 重算 `Get-FileHash -Algorithm SHA256`，任何不符即抛错，最终逐行全部一致。`SHA256SUMS.txt` 不计自身；它覆盖候选 ZIP、整套 kit、所有报告/表格与证据。候审 ZIP 自身不是内部清单成员，因为内部清单仅覆盖只读 `kit/`；ZIP 的哈希由独立 `evidence/zip-extract-verification.json`、批次清单和最终交回消息三重记录。

R15B（**不要在本批复现或擅自执行**）仅在另行授权、合格仅回环 Windows 虚拟机中按随包 `kit/README-OPERATOR.md` 步骤 2/3 使用本地私有配置；本批未运行，真机 0/16。

## 8. 交付物、摘要与未解决事项

- 候审 ZIP：`deliverables/r15a4-notifier-offline-qa-kit.zip`，**553703 B，27 条目，SHA-256 `6e066f667c56372348553fb609786cbc8ddd613b8a32ee5c7b9dfdbc782d8971`**。内部 `kit/MANIFEST.sha256` 覆盖 26 文件（kit 共 27 文件含清单自身），自身 SHA-256 `5b00a519ec5fa13b73f66b29c9adf5502e21d49fe48986140ec597b4c4493a9f`。
- 工具：只读 `kit/`（含单页 `README-OPERATOR.md`、运行入口、库、自检、模板、示例配置、冻结包原字节）；未包含账户、凭据、私有配置或真实环境数据。
- 本批：`STATUS.md`、`REPORT.md`、`coverage-16-items.tsv`、两份 `before-vs-after-*.tsv` 与对应 JSON、两份独立受限重放脚本、原始受限结果及输入身份/最终完整性/ZIP 复验证据、`commands-and-exit-codes.tsv`、`SHA256SUMS.txt`。
- 本批原始开发记录/最终哈希：候选 ZIP 与 `kit/MANIFEST.sha256` 如上；全部文件的最终 SHA-256 由批次封签 `SHA256SUMS.txt` 逐行给出。开发过程中较旧的中间封装哈希不具交付效力，已全部以最终值替换。
- 尚未解决：真机 16 项实收未执行（BLOCKED-ISOLATION，0/16）；外部无网卡 VM 前提、真实 Windows rc.4 安装/Chrome 渲染/Toast、HKCU 与实听需另行授权和现场证据。离线收口通过不改变 R14 冻结、不解除 R15B 阻塞、不关闭 #20，合并与发行仍 NO-GO；停止于主控独立复核。
