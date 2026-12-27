# DSH Plugin Hub 第十二轮：Windows Notifier 最小代码修复与定向业务回归报告

> **批次**: `r12n-20261221-1646` · **执行日期**: 2026-12-21 · **角色**: 独立代码修复执行者
> **工作树**: `WORKSPACE/dsh-plugin-hub\worktrees\r12-notifier`（detached HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，完整恢复 R9 tree）
> **范围**: 仅 `@wingsky-1/dsh-notifier@0.2.13` 两组独立补丁（A/B）+ 隔离环境 `P3-03` 整数 `expectedRevision` `409` 补测。
> **状态**: 本地候选已完成并停止，交回主控裁决。未提交、推送、合并、发布、改线上 Issue 或清理工作树；未写 HKCU 注册表、未调用 `toast.ps1`、未播扬声器声。

---

## 1. 起点、候选树与补丁核验

| 项目 | 值 |
| --- | --- |
| 基线 commit / `origin/main` | `952447f9eda5ad6f388d12484fc1238dfe413d06`（`main` 全程干净未动） |
| R9 起点完整 Git tree | `058cb058f0258bce7c1da715727a9d668501283b`（`r9-min` 87 项全程只读未变） |
| R9 完整导出差异（base→R9） | [base-to-r9-full.patch](patches/base-to-r9-full.patch)（`272,174 B`，SHA-256 `8f9e13c633585b7c55772d58c36b40afb7eb9b3075fef18e026f5adc2350ab3f`） |
| 新工作树恢复核验 | 专用临时 `GIT_INDEX_FILE` 纳入 75 M + 12 未跟踪共 87 项，`write-tree` 精确等于 `058cb058f0258bce7c1da715727a9d668501283b`；真实索引 `staged=0` |
| **补丁 A tree（仅 A）** | `a19b390f4ad543a3b7579711d8ca6c8bb58fc56a` |
| **补丁 B tree（仅 B，相对 R9 独立）** | `7d629ec1e2dc384cec23a81980ed637d1c4b92a6` |
| **组合候选 tree（A+B）** | `007d087f0b6fe1f622c4f723265039c2da1e77cd` |
| 相对 R9 改动文件总数 | **7 文件**（全部位于 `packages/dsh-notifier/` 内，0 新增文件，0 碰 `package.json`/锁/门禁/基线/其他包/根 `shared/`） |

### 补丁清单与独立回退证明

| 补丁文件 | 方向 | 字节 | SHA-256 | 涉及路径 |
| --- | --- | ---: | --- | --- |
| [r9-to-a.patch](patches/r9-to-a.patch) | R9 → A |（见 proof JSON） |（见 proof JSON） | `README.md`, `README.en.md`, `src/shared/tones.ts`, `test/unit/channels/system.test.ts`, `test/unit/channels/system-send.test.ts` |
| [a-to-ab.patch](patches/a-to-ab.patch) | A → A+B |（见 proof JSON） |（见 proof JSON） | `src/client/index.tsx`, `test/client-dom/apply-lifecycle.test.ts` |
| [r9-to-b.patch](patches/r9-to-b.patch) | R9 → B（独立） |（见 proof JSON） |（见 proof JSON） | 同上 2 文件 |
| [r9-to-ab.patch](patches/r9-to-ab.patch) | R9 → A+B（组合） |（见 proof JSON） |（见 proof JSON） | 以上全部 7 文件 |

隔离临时索引正反向/独立撤回证明（[patch-independence-proof.json](evidence/patch-independence-proof.json)）：
- `R9 → A → A+B` 正向精确命中 `a19b390f…` → `007d087f…`（均 `checkExit=0`）
- `A+B → A → R9` 反向精确回到 `a19b390f…` → `058cb058…`（均 `checkExit=0`）
- `R9 → B → A+B → 撤回 A → B → 撤回 B → R9` 全部精确命中（均 `checkExit=0`）
- `R9 → A+B → R9` 组合直接正反向精确命中（均 `checkExit=0`）
- `allPassed = true`

---

## 2. 按缺陷汇报

### 补丁 A：`NTF-BUG-02` & `NTF-BUG-03`（Windows 音色素材映射）

- **修前证据**：
  - 本机只读素材核验（[win32-media-readonly.json](evidence/win32-media-readonly.json)、[win32-tone-resolution-before.json](evidence/win32-tone-resolution-before.json)）：`Windows Chimes.wav`（`exists: false`）→ `bell` 选中 `null`；`Windows Chord.wav`（`exists: false`）→ `chime` 静默回退 `Windows Notify System Generic.wav`。
  - 修复前跑失败测试（[patch-a-before-fail.log](evidence/patch-a-before-fail.log)）：`3 failed | 58 passed | 1 skipped`，`exit 1`。
- **改动位置**（5 文件）：
  - `packages/dsh-notifier/src/shared/tones.ts`：`bell.win32File` 改为 `["chimes.wav"]`（按任务书要求不引入通用音回退）；`chime.win32File` 改为 `["chord.wav", "Windows Notify System Generic.wav"]`（保留末级通用音回退）。其余音色、Web Audio 音符、其他平台、默认音、静音与弹窗行为均未变。
  - `packages/dsh-notifier/README.md`、`README.en.md`：同步双语映射表（`bell` → `chimes.wav`；`chime` → `chord.wav` 缺失回退 `Windows Notify System Generic.wav`）。
  - `packages/dsh-notifier/test/unit/channels/system.test.ts`：用独立固定字面量期望更新 `win32/bell` 与 `win32/chime`。
  - `packages/dsh-notifier/test/unit/channels/system-send.test.ts`：拆出 `registerWindowsToneFallbackCases()`，用替身验证首选与通用音并存取首选、仅通用音时 `chime` 回退、`bell` 缺失不伪报播放（`skipped / reasonSkipEnvironment`）、弹且响不双响（toast `silent: true`）、静音无播放动作。
- **修后证据**：
  - 定向测试（[patch-a-after-pass.log](evidence/patch-a-after-pass.log) & [targeted-tests-final.log](evidence/targeted-tests-final.log)）：`2/2` 文件通过，`61 passed | 1 skipped`，`exit 0`。
  - 本机只读素材核验（[win32-tone-resolution-after.json](evidence/win32-tone-resolution-after.json)）：5 档音色首选文件均存在（`default`→`Windows Notify System Generic.wav`、`ding`→`Windows Ding.wav`、`bell`→`chimes.wav`、`chime`→`chord.wav`、`pop`→`Windows Balloon.wav`）。
- **未测边界**：未播放真实扬声器声音（Layer E），未执行真实 `toast.ps1` / 写 HKCU（Layer D）。
- **回退方式**：相对 `AB_TREE` 在隔离索引执行 `git apply --cached -R patches/r9-to-a.patch` 可单独撤回 A 并精确得到 `B_TREE`（`7d629ec1…`），重新构建即可。

---

### 补丁 B：`NTF-BUG-01` / `F-R4-NOTIFIER-01` / `#20`（全局发送测试后历史自动刷新）

- **修前证据**：
  - 修复前确定性测试（[patch-b-before-fail.log](evidence/patch-b-before-fail.log)）：`7 failed | 9 passed (16)`，`exit 1`。
  - R9 原包 (`a6cffc97…`) Windows rc.4 隔离 UI 同条件对照（[slot-old/history-refresh-4cases.json](evidence/slot-old/history-refresh-4cases.json)）：4/4 例均只发 1 次即时 `GET /history` 取回 `0` 条，不刷新 DOM 始终显示 `0` 条（「暂无通知记录」）。
- **改动位置**（2 文件，0 新增跨模块 import，0 改服务端 API/SSE/存储，保留 `status-poll.ts` 原样）：
  - `packages/dsh-notifier/src/client/index.tsx`：
    - 新增内部 `fetchHistoryRecords(signal?)` 读取服务端完整写入顺序记录（删去未用 `fetchHistory` 包装满足 lint）。
    - 新增内容键与 `countNewTestEntries(before, after)`（前缀对齐 → 200 条滚动窗口最大后缀重叠 → 多重集差），**不**以列表非空、长度增加、任意新事件、客户端时钟或首行 `ts` 单独判断成功。
    - 全局 `sendTest()` 在 `POST /test` 返回 200 后**不重发 POST**，启动有界、串行、可取消的只读 `GET /history` 刷新：退避表 `[150,250,400,600,900,1200,1500×7]ms`（共 14 轮、总预算 `14.5s` 覆盖默认 `10s` 超时并留余量、单次请求超时 `3s` `AbortController` 中止）。
    - 生命周期与并发安全：单调序号防晚到旧响应覆盖新列表；重叠点击取消旧轮询并累加待确认新 `test` 数避免并行暴涨；`GET` 暂时失败保留已显示列表；确认清空成功后推进已应用序号、中止在飞请求并取消轮询；组件卸载设置 `mountedRef=false` 并调用 `cancelHistoryPoll()` 清理定时器与 `AbortController`。
    - 单频道 `channelId` 测试仍走草稿 dry-run，完全不进入全局轮询。
  - `packages/dsh-notifier/test/client-dom/apply-lifecycle.test.ts`：新增 10 条基于真实 `SettingsCard`、假时钟与可控 `fetch` 队列的确定性行为测试（全部压入 600 有效行内，0 lint 报错）。
- **修后证据**：
  - 确定性客户端行为测试（[patch-b-after-pass.log](evidence/patch-b-after-pass.log) & [targeted-tests-final.log](evidence/targeted-tests-final.log)）：`16 passed (16)`，`exit 0`（含首读空后归档、首读已有结果、满 10 条旧 test + 插入 `done` + 更小 `ts` 慢归档、POST 失败不轮询、GET 暂败保留列表并恢复、~10s 延迟覆盖、预算耗尽与卸载中止、重叠点击、手动刷新乱序、确认清空取消旧请求、单频道草稿隔离）。
  - **Windows `0.3.0-rc.4` 隔离 UI 同条件新旧对照**（见下节第 3 节）。
- **剩余限制**：服务端 HTTP 协议无本次测试请求的唯一 ID，故不承诺多客户端并发场景下的精确请求关联；超过 `14.5s` 预算的慢投递保留手动刷新按钮且不伪报成功或失败。
- **回退方式**：相对 `AB_TREE` 在隔离索引执行 `git apply --cached -R patches/a-to-ab.patch` 可单独撤回 B 并精确得到 `A_TREE`（`a19b390f…`），重新构建即可。

---

## 3. Windows rc.4 隔离 UI 对照实测（四例历史刷新）

新旧包均在独占临时 `DSH_HOME`/profile、离线禁用生命周期脚本、首次启动前预置 `system` 禁用、浏览器静音且拦截 `Notification`/`AudioContext` 下运行，仅在隔离 profile 副本的 `dsh.profile.bundles` 插入同版 `@deepseek-ai/dsh-web-app`。`api()` 使用 `window.__r12nOrigFetch`（零污染页面 fetch 计数）。

| 场景 | 旧包 R9 (`a6cffc97…`) | 新包 R12 (`3dd16e53…`) | 正向断言结论 |
| --- | --- | --- | --- |
| `fast-browser-only` | `POST=1`, `GET=1` (`49ms`=0), 服务端 `165ms` 归档, **DOM=0（暂无记录）**, 手动刷新=1 | `POST=1`, `GET=2` (`41ms`=0, `205ms`=1), 服务端 `166ms` 归档, **`284ms` 自动显示 1 条**（`browser 已投递`）, 静置 3s 无额外 GET, 手动刷新=1 | **PASS** |
| `slow-webhook-2000ms` | `POST=1`, `GET=1` (`52ms`=0), 服务端 `2076ms` 归档, **DOM=0**, 手动刷新=1 | `POST=1`, `GET=6` (`43/207/469/881/1496ms`=0, `2402ms`=1), 服务端 `2101ms` 归档, **`2435ms` 自动显示 1 条**（`browser 已投递` + `webhook:wh-slow 已投递`）, 静置 3s 无额外 GET, 手动刷新=1 | **PASS** |
| `fail-webhook-500` | `POST=1`, `GET=1` (`51ms`=0), 服务端 `168ms` 归档, **DOM=0**, 手动刷新=1 | `POST=1`, `GET=2` (`49ms`=0, `208ms`=1), 服务端 `170ms` 归档, **`288ms` 自动显示 1 条**（`browser 已投递` + `webhook:wh-fail 投递失败 HTTP 500`）, 静置 3s 无额外 GET, 手动刷新=1 | **PASS** |
| `timeout-webhook-1s` | `POST=1`, `GET=1` (`112ms`=0), 服务端 `1235ms` 归档, **DOM=0**, 手动刷新=1 | `POST=1`, `GET=5` (`41/208/469/884ms`=0, `1499ms`=1), 服务端 `1167ms` 归档, **`1609ms` 自动显示 1 条**（`browser 已投递` + `webhook:wh-to 投递失败 网络或超时`）, 静置 3s 无额外 GET, 手动刷新=1 | **PASS** |

证据：[slot-old/history-refresh-4cases.json](evidence/slot-old/history-refresh-4cases.json) · [slot-new/history-refresh-4cases.json](evidence/slot-new/history-refresh-4cases.json) · 截图：[旧慢](screenshots/old-slow-webhook-2000ms-auto.png) · [新慢](screenshots/new-slow-webhook-2000ms-auto.png) · [新 500](screenshots/new-fail-webhook-500-auto.png) · [新超时](screenshots/new-timeout-webhook-1s-auto.png)

---

## 4. `P3-03` 整数 `expectedRevision` 409 冲突补测

在新包隔离槽完成（未改任何配置产品代码），证据：[p3-03-revision-conflict.json](evidence/slot-new/p3-03-revision-conflict.json)：

- 初始读回：`R0 = 912931137`（`Number.isInteger === true`），`historyMaxAgeDays = 0`
- 首笔写入（`expectedRevision: 912931137`, `historyMaxAgeDays: 5`）：**`200 OK`**，`R1 = 1330934639`（整数，`R1 !== R0`），回读确认 `1330934639` / `5`
- 重启前旧 `R0` 写 `6`：**`409 SETTINGS_CONFLICT`**，回读仍为 `1330934639` / `5`
- 字符串负例（`"stale-rev-0000"`）：**`400`**（`expectedRevision 必须为非负整数或省略`）
- **重启宿主后**回读：仍为 `1330934639` / `5`；旧 `R0` 写 `7` 仍 **`409 SETTINGS_CONFLICT`**，回读仍为 `1330934639` / `5`
- 结论：**PASS**（无需修改配置产品代码；`docs/architecture/dsh-notifier.md` 旧表述留作独立文档观察）。

---

## 5. 新制品来源核验与成员差异

| 对比项 | R9 原包 | R12 新包 |
| --- | --- | --- |
| 路径 | `round-9/r9-20261221-0519/candidate/wingsky-1-dsh-notifier-0.2.13.tgz` | [artifacts/wingsky-1-dsh-notifier-0.2.13.tgz](artifacts/wingsky-1-dsh-notifier-0.2.13.tgz) |
| 字节 / SHA-256 | `411,607 B` / `a6cffc973eb96fcfff686737d97dfaf544a64041f23c7492facde696cbd25f55` | `413,238 B` / `3dd16e539da02cf9e7a71e1e9ebde054a44eb9ecb09fcb1b5895170e04d37518` |
| 成员总数 / 差异 | `172` | `172`（仅 **4** 项变化：[new-contents.json](evidence/new-contents.json)） |
| 变化成员 | — | `README.md`, `README.en.md`, `lib/index.js` (`9853b58b…`→`39ebc3b8…`), `lib/client.js` (`4fe13039…`→`e2d8fb61…`) |
| 隔离安装核验 | [slot-old/install-audit.json](evidence/slot-old/install-audit.json) `172/172` PASS | [slot-new/install-audit.json](evidence/slot-new/install-audit.json) `172/172` PASS、锁含 `file:` 与 SHA-512 SRI、仅加载 `dsh-notifier`、`toast.ps1` 含 UTF-8 BOM |

---

## 6. 构建、测试与门禁结果汇总

| 命令 | 退出码 | 分类与说明 |
| --- | ---: | --- |
| `pnpm --filter @wingsky-1/dsh-notifier build` | `0` | 最终构建通过（[notifier-build-final.log](evidence/notifier-build-final.log)） |
| `pnpm --filter @wingsky-1/dsh-notifier typecheck` | `0` | 通过（[notifier-typecheck-final.log](evidence/notifier-typecheck-final.log)） |
| 定向测试（`system.test.ts` + `system-send.test.ts` + `apply-lifecycle.test.ts`） | `0` | `3/3` 文件，`77 passed | 1 skipped`（[targeted-tests-final.log](evidence/targeted-tests-final.log)） |
| `pnpm --filter @wingsky-1/dsh-notifier test`（终跑，105 文件） | `1` | `101 passed | 4 failed`（`1716 passed | 11 failed | 11 skipped`）：9 条 Windows 环境限制（`capabilities-real-port` 6、`system-temp` 2、`legacy-shape-service` 1）+ 2 条既有 R5 时序轮换（`api/stream` 2；首跑时为 `real-context-events` 1 而终跑通过）。**本轮改动相关测试 0 回归**（[notifier-test-final.log](evidence/notifier-test-final.log)） |
| `node scripts/gate/verify-dir-imports.mjs --package dsh-notifier` | `0` | 叶子 10、值边 13、环 0、无新增/降级（[gate-verify-dir-imports-final.log](evidence/gate-verify-dir-imports-final.log)） |
| `node scripts/gate/export-surface-snapshot.mjs --package dsh-notifier` | `0` | 导出面零 diff（[gate-export-surface-final.log](evidence/gate-export-surface-final.log)） |
| `pnpm contract`（全仓） | `0` | 全部通过（[gate-contract-final.log](evidence/gate-contract-final.log)） |
| `pnpm pack:check`（全仓） | `0` | 全部通过（[gate-pack-check-final.log](evidence/gate-pack-check-final.log)） |
| `pnpm verify:npmlayout` | `0` | 全部通过（[gate-verify-npmlayout.log](evidence/gate-verify-npmlayout.log)） |
| `pnpm gate:homedir` / `pnpm gate:module-state` / `pnpm docs:check` | `0` / `0` / `0` | 全部通过 |
| `node scripts/gate/plugin-locale.ts` / `verify-host-seams.mjs` | `0` / `0` | 全部通过 |
| `pnpm lint`（终跑，1022 文件） | `1` | **Notifier 0 errors / 0 warnings**；全仓仅剩 1 条 R9 既有 `dsh-verify-isolated/test/e2e/smoke-core.ts:16:8`（[gate-lint-after.log](evidence/gate-lint-after.log)） |
| `pnpm format:check` | `1` | 本轮 Notifier 文件全过；仅 R9 既有 `dsh-mcp-manager/test/unit/mcp-ownership-boundary.test.ts`（[gate-format-check.log](evidence/gate-format-check.log)） |
| `pnpm gate:changed` / `pnpm gate:pr` | `1` / `1` | 因相对 `origin/main` 累积含 R9 93 文件升级为 `pr`，五包 build `exit 0` 后在既有 `dsh-mcp-manager` 旧红 fail-fast（39 步 skipped，非 `exit 2`） |

---

## 7. 环境、安全、清场与交接结论

- `main` 干净（`952447f9…`）；`r9-min` 未变（87 项，tree `058cb058…`）；`r12-notifier` 保留供主控复核，真实索引 `staged=0`。
- 两个运行槽临时目录已全部删除（`runtimeRemoved=true`），进程 `aliveAfter=false`，端口 `5693–5695` / `5310–5312` 均 `listeningAfter=false`；收尾复查 `leftover_temp_count=0`、`leftover_proc_count=0`。
- `HKCU\SOFTWARE\Classes\AppUserModelId\DSH.dsh-notifier` 只读检查保持原样（`DisplayName=DSH`）；批次全目录脱敏扫描 `sensitive_hits=0`。
- **未测边界与剩余风险**：真实桌面 toast 弹窗（Layer D）、扬声器实听（Layer E）、并发会话 B 回答闭环（留第十三轮独立复验）、公网 Bark/Webhook、服务端无请求 ID 限制、R5 时序测试稳定化、既有 `dsh-mcp-manager` 门禁旧红与 `dsh-verify-isolated` lint。
- **是否具备进入第十三轮独立复验条件**：**是**。两组补丁均已最小化实现、正交可独立回退、修复前后证据完整、新单包与 R9 原包可清晰区分且 Windows rc.4 定向对照与 `P3-03` 整数 `409` 补测均通过。本轮仅交付本地候选，不自行关单、不替换 R9 正式基准、不宣布第三阶段完成或发行放行。
