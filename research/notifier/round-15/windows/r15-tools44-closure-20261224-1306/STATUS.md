# 任务 45｜任务 44 追加闭环：真实状态与断点

- 批次：`r15-tools44-closure-20261224-1306`
- 状态时间：2026-12-24 14:24 +08:00（最终交付断点，交回主控独立审核）
- 当前结论：
  - **A 离线补修与同版回归：PASS**（新副本完成第 6–11 条集中补修，无 Bypass 正常策略 `run-offline.ps1` **28/28 PASS** / exit 0；4 个新增定向检查全部 exit 0；工具冻结 `final-tool-hashes.txt` 25/25 未漂移）。
  - **B-2 真机空载 rc.5 双启验收：FAIL（外层原判 `exit 3`、`passed=false`；独立 `wsb-env.py verify` `exit 1`）**。8 张设置截图（含两张 `menu.png`）已全部验收并完整归档，两启官方 `runProfile` `shutdown(0)` 正常释放、`portFreed=true`、隔离快照 3/3 `ok=true`、值守清理与独立 `cleanup_evidence.py` 复判 `exit 0`。**但两项真实阻塞导致不得判 B-2 通过**：
    1. **跨进程时钟偏差判红**：Edge 渲染器 `Date.now()` 比 Node `Date.now()` 快 `6–7 ms`（首启）与 `13–14 ms`（二启），致严格跨进程链式比较报 `interaction-timing-inconsistent`（Node 内部 12 步时间序列两启均严格单调）。
    2. **宿主连接异常提示持续存在**：两启 `connectionStatus.warningPersisted=true`，页面加载后、等待 8s 后、关闭设置模态后均持续显示 `连接异常，刷新重试`，设置页显示 `permission catalog has no active Host connection`（`不可用`）；`wsEvents` 仅见 `created /api/remote.mux`，`consoleErrors=0`、`pageExceptions=0`、`failedRequests=0`、`non200Responses=0`。按任务书第 15 条，不报宿主可用。
  - **C 真实 Notifier 16 项业务：未启动（0/16 未测）**。
- 额度消耗（独立记账，不重置历史）：
  - 历史旧账：补修 4/4、额外实例 2/2 已尽（保留不变）。
  - 本次追加授权：集中补修 **1/1**（已冻结，投放后未改）；全新禁网 B-2 实例 **1/1**（已消耗，未重试）；人工退出确认 **1 次**（用户关闭 `WindowsSandboxRemoteSession` PID 12444 退出提示）。

## 一、输入与旧件完整性核验

- `handoff/44-r15-resume.txt` SHA-256 `311a7c776754d331729300409ce648fb33c8b63a57caa264e71be8a2523244a4`（一致）。
- `handoff/45-r15-tools44-closure.txt` SHA-256 `debf6d1dd4e5397518b5d596df5b49d622704539eef9c2f111f887e122185baa`（一致）。
- 旧批 `r15-tools44-resume-20261224-0926` `evidence/final-tool-hashes.txt` 16/16 一致、`kit/MANIFEST.sha256` 27/27 一致；收尾复核旧批 `0/16` 漂移。
- R14 `SHA256SUMS.txt` 87/87 一致；`wingsky-1-dsh-notifier-0.2.13.tgz` 413808 B / 172 成员 / SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，双 lib 一致；`r14-notifier-b3` 工作树 95 项差异、0 暂存。
- 本机 DSH `0.3.0-rc.5` ASAR SHA-256 `dcba596dba0a2658307a1565ff0bce2b01303d826e6b8fe52d977cff6eda4e96`。
- `main/` Git 干净（`HEAD=origin/main=952447f9eda5ad6f388d12484fc1238dfe413d06`），未写、未 fetch、未联网。

## 二、A 阶段：集中补修、旧版复现与离线回归

修前最小复现保存在 `evidence/before-fixes-repro.json`。工具差异清单见 `evidence/tool-diff-summary.json`（新增 2 文件、修改 12 文件、未变 50 文件）。

1. **B-2 菜单证据归档闭环（第 6 条）**：`wsb-env.py` 同步 `settings-first-menu.png` / `settings-second-menu.png` 至 `ALLOWED_OUTPUT_RUNTIME` 与 `SETTINGS_PNG_FILES`；新增 `read_png_dimensions()`（PNG magic + IHDR + 正尺寸）及 `copy_allowed_outputs()`；`runtime-driver.mjs` 写入 PNG `width`/`height` 与只读 `connectionStatus`/`wsEvents`/`non200Responses` 观测；直接入口保留并拒绝多余 `menu.png`。`b2_archive_roundtrip_test.py` 实际走 outbox 检查→复制→封存→删除原 outbox→独立重读：**9/9 OK（exit 0）**。
2. **C 批次号（第 7 条）**：`orchestrator.cjs` 修复为严格 UTC `r15b-YYYYMMDDTHHMMSS`（修复旧版 `r15b-20261224103645.` 去 `T` 且带尾点）；`evaluator.cjs` 与 `r15b_business_host_check.py` 校验真日历时间及 host/guest 时间窗。
3. **C 退出码（第 8 条）**：`guest/r15b-bootstrap.ps1` 与 `offline/r15b_business_host_check.py` 修正为仅缺外部来源复核时识别 `PRECONDITION_FAIL=2`（不再误判 `1`），严格校验 `returncode == exitCode`、`16/16` 与零其他错误。
4. **C 官方释放（第 9 条）**：`kit/fixtures/official-cli.cjs`、`kit/lib/orchestrator.cjs` 接入官方 `runProfile` + `await handle.shutdown.shutdown(0)` + 退出前写回执；`evaluator.cjs` 与 `r15b_business_host_check.py` 新增并严格校验 `official-runprofile-shutdown`（nonce/PID/版本/序次/非空 attempts/严格整数退出码 0/因果时序）。
5. **C 外侧复判与完整离线正控（第 10–11 条）**：`r15b-sandbox.py` 预声明网络字段显式标为未实测策略字段，先拒未知/重解析 outbox 项再拷贝，交叉核 `guest.ok`/退出码/复判结论；`r15b-bootstrap.ps1` 解包后校 `MANIFEST.sha256` 27 成员；`r15b_business_host_check.py` 校 `original-r15-kit.zip` 成员及 `guest` 矛盾。`r15b_c_contract_test.py` 走真实 Node `verify-results` 与 Python `r15b_business_host_check.py`：**8/8 OK（exit 0）**。
6. **最终同版离线回归（第 12 条）**：
   - 中间首次失败已保留：`evidence/offline-regression-attempt1/`（原因：`port42.py` 旧假 PNG 无 IHDR、`r15a4-lead.r15-tools41.cjs` 硬编码旧 `MANIFEST.sha256`）。
   - 最终正常策略 `pwsh` 运行 `tools/offline/run-offline.ps1`（无 Bypass）：**exit 0，28/28 PASS（21 个 exit 0、7 个预期 exit 1、`failures=0`、`scratchRemoved=True`）**；`wsb-env.py selftest` **65/65 PASS**；`notifier selftest` **14/14 PASS**（Node 26 `--permission`）。证据：`evidence/offline-regression/run-summary.json`、`evidence/offline-regression-final-summary.json`。
   - 单列定向检查（`evidence/closure-targeted-checks/`）：`b2_archive_roundtrip_test.py` **exit 0（9/9）**、`r15b_c_contract_test.py` **exit 0（8/8）**、`r15b_business_host_check_selftest.py` **exit 0（10/10）**、`r15b-sandbox.py selftest` **exit 0**。
7. **冻结清单**：
   - `evidence/final-tool-hashes.txt`（25 项）：SHA-256 `201573d2fbec76af244ae18263832ce09e52c5d085a1162dfdad7b621a3407a1`（收尾复核 25/25 无漂移）。
   - `tools/notifier/kit/MANIFEST.sha256`（27 项）：SHA-256 `751cde94382bebc22e074cab8c2784732a7b462151fe7ee6d627d4303b041248`。

## 三、B-2 真机禁网空载 rc.5 双启实测

- 归档：`runs/b2-runtime-closure-20261224-1315`
- `runId`：`0995f9d056fc0adb280299dcebe67206`；`challenge`：`4a3f11a2d4327c1633880db7501f775b`
- 独占目录：`WORKSPACE/R15WSB45-2dr75189`（已安全清理，现不存在）
- 原始控制台：`evidence/b2-runtime-closure-console.json`；**外层原码 `3`、`passed=false`**（`evidence/b2-runtime-closure-exit.txt`）。
- 启动耗时：`bootSeconds=19.22`，`elapsedToResultSeconds=171.34`，`elapsedTotalSeconds=217.64`。
- **实际通过的部分**：
  - 8 张 PNG（`settings-{first,second}-{before,menu,open,after}.png`）均通过允许名单、magic、IHDR、尺寸（1256×808）、字节数及 SHA-256 校验并完整归档；首二启 `menu.png` 与 `open.png` 已人工读图核实。
  - 三阶段隔离快照 `network-{initial,pre-second-launch,final}.json` 均 `ok=true`、`reasons=[]`、`site-local-trio-no-route`。
  - `result.json` `ok=true`、`stage=done`、只读拒写 `true`、双栈回环 `true`。
  - 两启均 `official-runprofile-shutdown-resolved-before-exit` 正常释放、`portFreed=true`、`secondLaunchDecision.allowed=true`、`launchInvocations=["first","second"]`。
- **外层判红及真实发现（均未改写、未重试）**：
  - 两条校验失败：`runtime-settings-first:interaction-timing-inconsistent`（Edge 渲染器 `Date.now()` 快于 Node `6–7 ms`）、`runtime-settings-second:interaction-timing-inconsistent`（快于 Node `13–14 ms`）；两启 Node 内部 12 步时间序列 `NON_MONO=[]`。
  - **宿主连接异常持续**：首启 `1798089429143` 至 `1798089437596`、二启 `1798089478639` 至 `1798089487076`，均在等待 8s 后仍显示 `连接异常，刷新重试`（`recoveredAtMs=null`、`warningPersisted=true`），设置页显示 `permission catalog has no active Host connection`（`不可用`）。`wsEvents` 均仅见 `created /api/remote.mux`，`consoleErrors=0`、`pageExceptions=0`、`failedRequests=0`、`non200Responses=0`。静态待核假设：`runtime-driver.mjs` 空载 `cordis.patch.yml` 禁用了 `remote-connection`。
- **两份独立复判**：
  - `wsb-env.py verify`（`evidence/b2-closure-env-verify.json`）：**exit 1**，`reasons` 仅含上述 2 条时序及当时客户端未退出的 3 条清场状态（原始结果保留）。
  - `sandbox_to_notifier.cjs`（`evidence/b2-closure-bridge-verify.json`，Node 26 `--permission` 只读）：**exit 1**，`outer-evidence-missing-or-invalid`（B-2 `runtime` 模式未产生 `outer-isolation-evidence.json`）。
- **退出确认与安全清场**：
  - 用户确认关闭 `WindowsSandboxRemoteSession`（PID 12444）退出提示后，复查 `WindowsSandbox*` 进程为 `0`。
  - `wsb-env.py cleanup ... --mode attended --confirmed-normal-exit`：**exit 0**，`cleaned=true`，`receiptSha256=4280ef6049f8a287b1de340ee43aef0a1a3835339dfe50e658608a79eec89855`（`evidence/b2-closure-cleanup-attended.stdout.json`）。
  - `cleanup_evidence.py --expect-mode attended`：**exit 0**，`ok=true`、`reasons=[]`（`evidence/b2-closure-cleanup-attended-independent.json`）。
  - 事后复查：`WindowsSandbox*` 进程 `0`，`WORKSPACE/R15WSB45-2dr75189` 不存在，无 `R15WSB*`/`r15tools44*`/`r15tools45*` 残留目录。

## 四、停止点与下一最小必要条件

- 任务 45 授权范围与额度已全部执行完毕；交回主控独立审核即停。
- 下一最小必要条件（供主控裁决，须新授权与新副本）：
  1. 在 `runtime-driver.mjs` 修正跨进程时间戳来源（或按单一 Node 时钟记录观测区间）消除 Edge/Node `6–14 ms` 偏差；
  2. 排查并验证空载 `cordis.patch.yml` 禁用 `remote-connection` 是否导致 `/api/remote.mux` 无法建立宿主连接及 `连接异常，刷新重试` 提示持续存在；
  3. 明确 B-2 阶段是否需要 `sandbox_to_notifier.cjs` 桥接（若需要，由 `wsb-env.py` 或专用适配器输出同批 `outer-isolation-evidence.json`）；
  4. 以上完成并重新通过同版离线回归后，另授新禁网实例复测 B-2；**B-2 完全通过前不得启动真实 C（0/16）**。
- 未改 `main/`、产品代码、R14 冻结候选、历史批归档或任何线上状态；未进入 R16。
