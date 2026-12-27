# DSH Plugin Hub 第十三轮：Windows Notifier 补丁 B2 修复报告

> **批次**: `r13n-20261221-2029` · **执行日期**: 2026-12-21 · **角色**: Windows 离线修复执行者
> **工作树**: `WORKSPACE/dsh-plugin-hub\worktrees\r13-notifier-b2`（detached HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，完整恢复 R12 AB 后实施增量 B2）
> **范围**: 仅本地离线复现、最小修复、测试、构建、打包、补丁导出与 MCP 临时目录隔离复核。未启动真实 DSH Web 宿主、未联网、未写 HKCU、未触发系统通知或播放声音。
> **状态**: 本地候选已完成并停止，交回主控独立复核。未提交、推送、合并、发布、关单（#20 仍待后续验收后决定）。

---

## 1. 冻结输入、新树与独立回退证明

| 项目 | 值 |
| --- | --- |
| 基线 commit / `origin/main` | `952447f9eda5ad6f388d12484fc1238dfe413d06`（`main` 全程干净未变） |
| R9 tree | `058cb058f0258bce7c1da715727a9d668501283b`（`r9-min` 87 项未变，`staged=0`） |
| R12 AB tree | `007d087f0b6fe1f622c4f723265039c2da1e77cd`（`r12-notifier` 93 项未变，`staged=0`） |
| **本轮新树（AB+B2）** | `da096e2fe0e60ef16dc9f7e50efaf80f63679f49`（`r13-notifier-b2` 95 项，`staged=0`） |
| R12 `SHA256SUMS.txt` 复算 | `bdf0e38be47b1d8e2bc4af67a6c91ad97b5a6970ee1fa6df9946ed0bf59a4463`，87/87 通过，路径边界无越界 |
| 相对 AB 改动路径（4 文件） | `packages/dsh-notifier/src/client/index.tsx`、`test/client-dom/apply-lifecycle.test.ts`、`test/client-dom/status.test.ts`、`test/client-helpers.ts` |
| 相对 R9 改动路径（9 文件） | 以上 4 文件 + 补丁 A 未动 5 文件（`README.md`、`README.en.md`、`src/shared/tones.ts`、`test/unit/channels/system.test.ts`、`test/unit/channels/system-send.test.ts`） |

### 补丁与隔离索引验证

| 补丁文件 | 方向 | 字节 | SHA-256 |
| --- | --- | ---: | --- |
| [ab-to-abb2.patch](patches/ab-to-abb2.patch) | AB → AB+B2 | `52,397` | `99c73b035247d37af9f33fae21fc7945514d2aa96a69ef9415aefda5eaae63c2` |
| [r9-to-abb2.patch](patches/r9-to-abb2.patch) | R9 → AB+B2 | `69,038` | `bb8bca05ece905d519ae949e24960add34d6d14e92c9fe142f1c85516eb39470` |

[patch-independence-proof.json](evidence/patch-independence-proof.json) 结论：`allPassed = true`，`diffCheckAbExit = 0`，`diffCheckR9Exit = 0`，`realIndexStaged = 0`。
- `R9 → AB`（复用 R12 `r9-to-ab.patch`）：精确命中 `007d087f…`
- `AB → AB+B2`：精确命中 `da096e2f…`
- 撤回 B2（`AB+B2 → AB`）：精确回到 `007d087f…`
- `R9 → AB+B2` 与 `AB+B2 → R9`：精确命中 `da096e2f…` 与 `058cb058…`

---

## 2. 两项缺陷复现、修复与验收结论

### B2-H｜单客户端上一笔晚归档导致下一笔提前停读

- **复现了吗**：**是**。在原样 AB（`src/client/index.tsx` 零改动）挂载真实 `SettingsCard`，使用可控 `fetch` 和按 50ms 细粒度推进并排空微任务的假时钟（[b2-before-repro.log](evidence/b2-before-repro.log)，`exit 1`，原 16 条全过、新增 3 条精确判红）。
- **用户会看到什么**：第 1 次测试超过 14.5s 预算后于 `t=16s` 晚归档 `FIRST-LATE`；`t=17s` 用户不手动刷新直接再点第 2 次，`POST /test` 共发 2 次，但客户端在 `t=17s` 仅发了 **1 次** `GET /history` 就把迟到的 `FIRST-LATE` 当作本次结果提前停读。`t=19s` 第 2 条 `SECOND-AFTER-LATE` 归档后，界面长期只有 1 条 `FIRST-LATE`、丢失第 2 条（手刷后才恢复）。
- **根因与最小修复**（`packages/dsh-notifier/src/client/index.tsx`）：
  - 在每次新的全局测试发送周期开始时（`POST /test` 之前）发起有界只读基线预取 `GET /history`（`HISTORY_FETCH_TIMEOUT_MS = 3s` 超时与可取消 `AbortController`）。
  - 维护周期对象 `testCycleRef`（`id`、`baselinePromise`、`baseline`、`baselineReady`、`accepted`、`inFlightPosts`、`exhausted`）：预取失败/超时**不吞点击**、照常发出唯一一笔 `POST /test`，且基线不明（`baseline === null`）时首轮只固定快照、绝不把旧记录当本次完成；同一周期内的重叠点击共享预取并按实际受理数累加 `needed`；预算耗尽标记 `exhausted = true` 强制下一笔重新预取；确认清空与卸载时调用 `resetTestCycle()` 取消在飞预取与轮询并推进代次。
  - 按任务书将原“首读已有结果”改为在 `onPostTest` 时产生新记录，并新增独立旧记录负例、首次加载中点击、预取失败、预取超时、重叠点击只归档一条、卸载后 `POST` 返回不重启轮询等确定性用例。
- **修后证据**：[targeted-tests-final.log](evidence/targeted-tests-final.log)（4/4 文件，`117 passed | 1 skipped`，`exit 0`）；B2-H 修后时间线显示 `t=17s` 先预取 `[FIRST-LATE]`，再发 `POST #2`，随后于 `17000/17150/17400/17800/18400/19300ms` 轮询直至精确收到并展示 2 条（最新在前：`SECOND-AFTER-LATE` 失败、`FIRST-LATE` 已投递），手刷不重复；10 次连续稳定性验证 [stability-10x.log](evidence/stability-10x.log) `10/10 exit 0`。
- **仍有哪些限制**：服务端 HTTP 协议仍无单次测试请求的唯一 ID，故不保证多客户端并发时的精确请求关联；超过 `14.5s` 预算的投递仍保留手动刷新，不伪报成功或失败。单频道草稿测试仍独立 dry-run，不写历史、不进全局轮询。
- **如何回退**：在工作树或隔离索引执行 `git apply --cached -R patches/ab-to-abb2.patch` 即可精确撤回 B2 回到 `AB = 007d087f…` 并重建。

### B2-S｜旧频道状态晚到覆盖新终态

- **复现了吗**：**是（正反双向均复现）**。在原样 AB 真实 `SettingsCard` 上（[b2-before-repro.log](evidence/b2-before-repro.log)，`exit 1`）：
  - 正向：`POST /test` 受理后于 `1767232800000` 发出旧 `GET /status`（挂起），`1767232800150` 归档新 `failed` 后先返回并显示「最近投递失败」；释放旧 `ok` 后界面被覆写为 `afterHasFail: false, afterHasOk: true`（「最近投递成功 · 10:00:00」）。
  - 反向：新 `ok` 先返回并显示「最近投递成功」，释放旧 `failed` 后被覆写为「最近投递失败 · 10:00:00」。
- **用户会看到什么**：即使通知记录里已经明确是失败（或成功），“通知频道”卡片的状态文字、状态点与失败徽标会突然闪回旧状态。
- **根因与最小修复**（`packages/dsh-notifier/src/client/index.tsx`）：
  - 为 `loadStatus` 增加单调序号（`statusReqSeqRef` / `statusAppliedSeqRef`）和实时 `mountedRef.current` 检查，丢弃任何较早发出但晚到的状态响应。
  - 在组件卸载 cleanup 中推进 `historyAppliedSeqRef` 与 `statusAppliedSeqRef`，防止卸载/重开后旧响应污染新卡片。
  - 移除 `POST /test` 200（仅表示受理）后的冗余立即 `loadStatus` 以及不可达的 `pollChannelStatus` 死分支与未使用 import，并同步修正 `sendTest` 上方仍称“单次刷新”的失实注释。
- **修后证据**：[targeted-tests-final.log](evidence/targeted-tests-final.log) 中 `test/client-dom/status.test.ts` 新增 4 条真实 `SettingsCard` 用例全部通过（不强求 `POST` 后发双 `GET /status`，改用挂载期挂起的 `GET /status` 与归档后读取乱序复验）：正向/反向乱序均严格保持状态文字、`.dsu-status[data-dsu-tone]` 与 `.dn-ch-failBadge` 与最新终态及通知记录一致；状态短暂失败保留旧态；`skipped` 沿用历史直达解释；卸载重开后旧响应不污染新卡片。
- **仍有哪些限制**：未修改服务端 `/status` 协议或引入请求 ID；若用户主动发起外部并发请求，仍以客户端发起序号为准。真实桌面通知、扬声器实听、公网外投均未测。
- **如何回退**：同 B2-H（`ab-to-abb2.patch` 一起撤回至 `AB`）。

---

## 3. 新单包制品与 R12 对照

证据：[tgz-diff-r12-vs-r13.json](evidence/tgz-diff-r12-vs-r13.json)

| 对比项 | R12 单包 | R13 新单包 |
| --- | --- | --- |
| 路径 | `round-12/windows/r12n-20261221-1646/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz` | [artifacts/wingsky-1-dsh-notifier-0.2.13.tgz](artifacts/wingsky-1-dsh-notifier-0.2.13.tgz) |
| 字节 / SHA-256 | `413,238 B` / `3dd16e539da02cf9e7a71e1e9ebde054a44eb9ecb09fcb1b5895170e04d37518` | `413,403 B` / `aa361057f0cf9e53b8069e452f8fa1e6f74e4d6e3306eb8b9e94777441c97a63` |
| 成员总数 / 差异 | `172` | `172`（**仅 1 项变化**） |
| 变化成员 | — | `lib/client.js`（`258,851 B / e2d8fb61…` → `261,554 B / 20072b43…`） |
| 来源核验 | — | `lib/index.js` 逐字节不变（`39ebc3b8…`）；两份 `lib` 与工作树实际产物 `100%` 匹配 |

---

## 4. 环境隔离、构建、测试与门禁复核

全部命令在最小环境白名单（`HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`DSH_HOME`/`DSH_AGENTS_HOME`/`TEMP`/`TMP`/`TMPDIR` 隔离至无 `.git`/`.dsh`/`.mcp.json` 标记的批次独占目录，[env-tmpdir-probe.json](evidence/env-tmpdir-probe.json) 与 [gate-tmpdir-check.log](evidence/gate-tmpdir-check.log) 均确认 `markerFree=true` / `OK=true`）、Node `v24.22.3`、pnpm `11.21.0` 离线 `--frozen-lockfile --offline --ignore-scripts`（复用 472 包、0 下载、未装 lefthook）下运行。

| 类别 | 命令 / 检查 | 退出码 | 结果摘要 |
| --- | --- | ---: | --- |
| 原样 AB 基线 | `notifier build` / `typecheck` | `0` / `0` | [baseline-ab-build.log](evidence/baseline-ab-build.log) / [typecheck](evidence/baseline-ab-typecheck.log) |
| 原样 AB 基线 | `notifier test`（105 文件） | `1` | `102 passed \| 3 failed`（`1718 passed \| 9 failed \| 11 skipped`）：9 项均与 R5 Windows 环境限制一致（`capabilities-real-port` 6、`system-temp` 2、`legacy-shape-service` 1） |
| 修前复现 | `apply-lifecycle.test.ts`（原样 AB `src/`） | `1` | `3 failed \| 16 passed (19)`（[b2-before-repro.log](evidence/b2-before-repro.log)） |
| 修后定向 | `system` + `system-send` + `apply-lifecycle` + `status` | `0` | `4/4` 文件，`117 passed \| 1 skipped`（[targeted-tests-final.log](evidence/targeted-tests-final.log)） |
| 修后稳定性 | `apply-lifecycle` + `status` 连续 10 次 | `0` | `10/10 exit 0`（[stability-10x.log](evidence/stability-10x.log)） |
| smoke 与契约 | 全部 `e2e/*` + `bundle/*` | `0` | `5/5` 文件，`26 passed \| 3 skipped`（[smoke-and-bundle-all.log](evidence/smoke-and-bundle-all.log)） |
| 修后格式/lint | 4 个改动文件 `prettier` / `lint` | `0` / `0` | `0 error / 0 warning` |
| 修后构建/类型 | `notifier build` / `typecheck` | `0` / `0` | [notifier-build-final.log](evidence/notifier-build-final.log) / [typecheck](evidence/notifier-typecheck-final.log) |
| 修后全包测试 | `notifier test`（105 文件） | `1` | `101 passed \| 4 failed`（`1728 passed \| 10 failed \| 11 skipped`）：同一 9 项既有 Windows 环境限制 + 1 项既有 `real-context-events.test.ts` 2000ms 时序轮换（[notifier-test-final.log](evidence/notifier-test-final.log)；独立单跑 [diag-real-context-events.log](evidence/diag-real-context-events.log) `exit 0`，未覆盖终跑记录） |
| 门禁（无标记隔离） | `pnpm gate:changed` / `pnpm gate:pr` | `1` / `1` | 均升级 `pr`；五包 build `exit 0`；**MCP `test temp ancestor has .dsh` 失败彻底消退**（从 R12 的 20 文件 302 条骤降至 4 文件 12 条，精确匹配第七轮 Windows 已知 POSIX mode/rename/tmp 失败：`catalog.test.ts` 1、`file-io.test.ts` 5、`unit-shape-store-save.test.ts` 4、`storage-layout.test.ts` 2）；后续 39 步 fail-fast skip，非 `exit 2` |
| 独立补充闸 | `export-surface` / `verify-dir-imports`（`dsh-notifier`） | `0` / `0` | 零 diff、单调基线通过 |
| 独立补充闸 | `docs:check` / `gate:homedir` / `gate:module-state` / `plugin-locale` / `verify-host-seams` | 全 `0` | 全部通过 |
| 五包构建后产物闸 | `contract` / `pack:check` / `verify:npmlayout` | 全 `0` | 注：在首次单包构建前跑的同名日志为缺他包产物 `exit 1`，五包构建后均 `exit 0`（[contract-full-after-build.log](evidence/contract-full-after-build.log) 等） |
| 全仓 lint/format/stryker | `lint` / `format:check` / `stryker:check` | `1` / `1` / `1` | **Notifier 均 0 问题**；分别仅剩 R9 既有 `dsh-verify-isolated` `smoke-core.ts:16:8`、`dsh-mcp-manager` `mcp-ownership-boundary.test.ts`、`dsh-mcp-manager` / `dsh-provider-usage` 拓扑登记缺口 |

---

## 5. 清场、剩余风险与停点

- **清场与现场核对**（[cleanup-and-worktree-check.json](evidence/cleanup-and-worktree-check.json)）：本轮 `runtime/` 已彻底删除，残留 Node 进程 `0`，批次脱敏扫描 `sensitive_hits=0`。`main` 干净（`952447f9…`），`r9-min`（87 项，`staged=0`）和 `r12-notifier`（93 项，`staged=0`）未变；`r13-notifier-b2` 保留供主控复核。
- **剩余风险与未测边界**：
  - 未启动真实 DSH Web 宿主（离线组件测试不等同于宿主端到端验收）；
  - 服务端协议无请求 ID，多客户端并发仍不保证精确关联；
  - 真实桌面弹窗、扬声器实听、公网 Bark/Webhook 及并发会话 B 回答闭环均未测；
  - Windows 全仓门禁仍受既有 `dsh-mcp-manager` 4 文件 12 条 POSIX 语义失败、R9 既有他包 lint/format/stryker 项及 Notifier 既有 9 项环境限制与时序波动影响。
- **是否具备交给下一位独立验收者的条件**：**是（仅限本轮 B2 离线修复候选）**。后续独立验收者须先证实仅走本机回环的出站隔离后，再用 Windows rc.4 和本批冻结单包 `aa361057…` 验收四个常规场景、晚归档、状态乱序与并发会话 B 回答闭环。
- **停点**：交回主控独立复核。不自行关闭 #20、不开始第十四轮、不宣布 Notifier 全面通过或项目可以发行。
