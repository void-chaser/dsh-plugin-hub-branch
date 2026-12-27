# DSH Plugin Hub 第十四轮：Windows Notifier B3 定向补修报告

> **批次**: `r14n-20261221-2303` · **执行日期**: 2026-12-21 · **角色**: Windows 离线修复执行者
> **工作树**: `WORKSPACE/dsh-plugin-hub\worktrees\r14-notifier-b3`（detached HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，完整恢复 R9 → ABB2 后实施最小补修 ABB3）
> **范围**: 仅本地离线复现、B3 三组问题最小修复、测试、构建、打包、补丁导出与门禁对照。未启动真实 DSH Web 宿主、未联网、未写 HKCU、未触发系统通知或播放声音。
> **状态**: 本地候选已冻结并停止，交回主控独立复核。未提交、推送、合并、发布或关闭 #20。

---

## 1. 核心结论

1. **四个反例是否逐项修好**：**是**。`overlap-9s-each`（B3-1）、`H-16-15-17`（B3-2）、`prefetch-failed-fast`（B3-3）、`prefetch-and-first-read-failed`（B3-3）均在未改 ABB2 上先红，修后于 `SettingsCard` 源码测试（`4/4`）与实际打包提取的 `lib/client.js` 只读对照（`9/9`）上逐项转绿。
2. **原五个通过对照是否保持**：**是**。`H-16-17-19`、`S-ok-failed`、`S-failed-ok`、`window-200`、`fast-control` 全部通过且行为未退化（`H-16-17-19` 仍在 `19,300ms` 立即收敛停读）。
3. **是否引入影响真实用户的新回归**：**已测范围内未发现**。`10×` 稳定性（`10/10 exit 0`）、`smoke/bundle`（`5/5 exit 0`）、全包 `notifier test`（`102/105`，仅 9 项既有 Windows 环境限制，无时序波动）及 `export-surface`、`verify-dir-imports`、`contract`、`pack:check`、`verify:npmlayout` 全 `exit 0`。
4. **是否建议交独立业务验收**：**是（仅作为候选提交主控复核后转交独立真实业务验收）**。不建议继续追加离线边界修复轮。合并、双 RC 正式支持与发行仍 NO-GO；待主控复核且证实仅回环出站隔离后，由独立验收者使用 Windows rc.4 与本批冻结单包 `d4a0357c…` 执行真实业务验收。

---

## 2. 冻结输入、新树 ABB3 与独立回退证明

| 项目 | 值 |
| --- | --- |
| 基线 commit / `origin/main` | `952447f9eda5ad6f388d12484fc1238dfe413d06`（`main` 全程干净） |
| R9 tree | `058cb058f0258bce7c1da715727a9d668501283b`（`r9-min` 87 项，`staged=0`） |
| ABB2 tree（本轮起点） | `da096e2fe0e60ef16dc9f7e50efaf80f63679f49`（`r13-notifier-b2` 95 项，`staged=0`） |
| **ABB3 tree（本轮新树）** | `9da97e682fd1dace8d1806e495689bcb2cbaf188`（`r14-notifier-b3` 95 项，`staged=0`） |
| R13 `SHA256SUMS.txt` 复算 | `15672a4afdd3985feb1da41ee045019c53e5f9070719f94431858b905960aa84`（129/129 通过，越界 0） |
| 相对 ABB2 改动（3 文件） | `packages/dsh-notifier/src/client/index.tsx`、`packages/dsh-notifier/test/client-dom/status.test.ts`、`packages/dsh-notifier/test/client-helpers.ts` |
| 相对 R9 改动（9 文件） | 同 R13 集合（补丁 A 与 B2 已通过文件未扩大） |

### 补丁与隔离索引验证

证据：[patch-independence-proof.json](evidence/patch-independence-proof.json)（`allPassed=true`、`diffCheckAbb2Exit=0`、`diffCheckR9Exit=0`、`realIndexStaged=0`）。

| 补丁文件 | 方向 | 字节 | SHA-256 |
| --- | --- | ---: | --- |
| [abb2-to-abb3.patch](patches/abb2-to-abb3.patch) | ABB2 → ABB3 | `15,137` | `f00d25247735d2ec55837b493681973f8eda7bf3ffc6b495b229233ebd7dc13f` |
| [r9-to-abb3.patch](patches/r9-to-abb3.patch) | R9 → ABB3 | `77,147` | `9d068e4cc8a035a4b84f3d2c18494a643b2c8de45e0c428608766454d89f32b0` |

**回退方式**：隔离索引 `git apply --cached -R patches/abb2-to-abb3.patch` 精确回到 `ABB2 = da096e2f…`（注：索引撤回不等于磁盘或产物回退；如需回退实际构建物，应从独立工作树恢复 ABB2 后重建）。

---

## 3. 三组根因与最小修复说明

改动均位于 `packages/dsh-notifier/src/client/index.tsx`（无协议/服务端/请求 ID 变更，保留 14.5s 预算与 3s 单读超时）：

- **B3-1（`overlap-9s-each` 新增回归）**：原逻辑在同周期已有活跃轮询时仅更新 `activePoll.needed`，未续期最后一次受理的时间与重试次数预算。修复为在 `historyPollRef` 中保存可变 `deadline` 和 `attempt`，每次同周期再次受理时仅在原单路串行轮询内更新 `needed`、`deadline = Date.now() + HISTORY_POLL_BUDGET_MS`、`attempt = 0`，不启动第二条轮询、不中止在飞 GET、不重发 POST。
- **B3-2（`H-16-15-17` 跨周期晚归档）**：原逻辑在轮询耗尽时未记录“仍有未决测试条目”，导致下一周期把迟到的前笔误认作本次完成并提前停读。修复为增加 `unresolvedTestRef`（记录未决基线与缺少条数）：新周期预取若尚未观察到足够新增条目，则标记 `poll.ambiguous = true`；歧义期间不提前停读，有界读满末笔预算并在新测试条目到达时刷新 `/status`；预取已观察到（如对照 `B2-H`）或周期明确收敛/确认清空/卸载时立即清零，保证正常路径与 `B2-H` 仍即时停读。
- **B3-3（`prefetch-failed-fast` / `prefetch-and-first-read-failed` 预取失败降级）**：原逻辑在 `poll.baseline === null` 时把首次成功读到的快照直接设为基线并返回 `false`，未考虑该快照可能已包含本次刚归档的测试记录，导致 `/status` 永未刷新。修复为采用回退基线时保持 `return false`（不把旧记录误认本次完成），标记 `baselineFromFallback = true`，且当该快照含 `kind === "test"` 条目时立即调用 `loadStatus` 从服务端状态接口同步真实终态（不以历史伪造状态）。

此外在 `packages/dsh-notifier/test/client-helpers.ts` 仅最小补齐 `ThisSensitiveLocale` 的 `{name}` 参数插值，以精确断言 `HTTP 500`。在 `packages/dsh-notifier/test/client-dom/status.test.ts` 新增真实 `SettingsCard` 参数化 4 例（并保持文件 `<600` 代码行以符合 ESLint `max-lines`）。

---

## 4. 九例对照总表（实际打包提取 `lib/client.js`，只读断网）

脚本：[scripts/r14-b3-dom.cjs](scripts/r14-b3-dom.cjs)（基于主控 `r13-lead-dom.cjs` 独立复制适配，原档未改）；执行：`node --permission --allow-fs-read=...`（禁用 `net` 与 `fs.write`），直接读取两个 `.tgz` 解包出的 `package/lib/client.js`；日志：[b3-packaged-dom-9cases.log](evidence/b3-packaged-dom-9cases.log)（`exit=0`，退出码仅由 R14 全部 9 例决定）。

- R13 打包客户端：`20072b43…`（**5/9 通过**）
- R14 打包客户端：`c7f0e845…`（**9/9 通过**）

| 用例 | 分组 | 点击(ms) | 归档(ms) | 观察终点(ms) | R13 结果 | R14 首次自动可见(ms) | R14 最后自动 GET(ms) | R14 statusReads(ms) | R14 频道态/徽标 | R14 结果 |
| --- | --- | --- | --- | ---: | :---: | ---: | ---: | --- | --- | :---: |
| `overlap-9s-each` | B3-1 | 0, 8000 | 9000, 17000 | 26000 | FAIL (`lastGet=14000`, `auto=1`) | 17500 | 17500 | 0, 17500 | `err` / true | **PASS** |
| `H-16-15-17` | B3-2 | 0, 15000 | 16000, 17000 | 33000 | FAIL (`lastGet=16400`, `auto=1`) | 17300 | 29000 | 0, 16400, 17300 | `err` / true | **PASS** |
| `prefetch-failed-fast` | B3-3 | 0 | 0 | 18000 | FAIL (`status=ok`) | 0 | 14000 | 0, 0 | `err` / true | **PASS** |
| `prefetch-and-first-read-failed` | B3-3 | 0 | 100 | 18000 | FAIL (`status=ok`) | 150 | 14000 | 0, 150 | `err` / true | **PASS** |
| `H-16-17-19` | 对照 | 0, 17000 | 16000, 19000 | 35000 | PASS | 19300 | 19300 | 0, 19300 | `err` / true | **PASS** |
| `S-ok-failed` | 对照 | 0 | 100 | 18000 | PASS | 150 | 150 | 0, 150 | `err` / true | **PASS** |
| `S-failed-ok` | 对照 | 0 | 100 | 18000 | PASS | 150 | 150 | 0, 150 | `ok` / false | **PASS** |
| `window-200` | 对照 | 0 | 10000 | 18000 | PASS | 11000 | 11000 | 0, 11000 | `err` / true | **PASS** |
| `fast-control` | 对照 | 0 | 0 | 18000 | PASS | 0 | 0 | 0, 0 | `err` / true | **PASS** |

说明：全部 9 例在 R14 上均满足 `posts == clicks`、`auto == manual`、`stoppedOK == true`（`lastGet <= observeEnd`）、`historyOK == true`、`statusOK == true`；完整 `reads` 序列见 [b3-packaged-dom-9cases.log](evidence/b3-packaged-dom-9cases.log)。修前另已在未改 ABB2 上直跑主控原脚本（[b3-before-repro-lead-script.log](evidence/b3-before-repro-lead-script.log)，`exit=1`）与源码 `SettingsCard` 新测试（[b3-before-repro-status-test.log](evidence/b3-before-repro-status-test.log)，`exit=1`，`4 failed | 33 passed (37)`）双重确认先红。

---

## 5. 新单包制品与 R13 对照

证据：[tgz-diff-r13-vs-r14.json](evidence/tgz-diff-r13-vs-r14.json)

| 对比项 | R13 单包（ABB2） | R14 新单包（ABB3） |
| --- | --- | --- |
| 路径 | `round-13/windows/r13n-20261221-2029/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz` | [artifacts/wingsky-1-dsh-notifier-0.2.13.tgz](artifacts/wingsky-1-dsh-notifier-0.2.13.tgz) |
| 字节 / SHA-256 | `413,403 B` / `aa361057f0cf9e53b8069e452f8fa1e6f74e4d6e3306eb8b9e94777441c97a63` | `413,808 B` / `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87` |
| 成员总数 / 差异 | `172` | `172`（`added=0`, `removed=0`, **`onlyClientJsChanged=true`**） |
| 变化成员 | — | `package/lib/client.js`（`261,554 B / 20072b43…` → `263,178 B / c7f0e845…`） |
| 宿主端与一致性 | — | `lib/index.js` 逐字节不变（`39ebc3b8…`）；磁盘产物与包内成员哈希完全一致 |

---

## 6. 隔离环境、测试与门禁实际结果

隔离条件：最小环境白名单（`HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`DSH_HOME`/`DSH_AGENTS_HOME`/`TEMP`/`TMP`/`TMPDIR` 全指向批次独占无标记目录，[env-tmpdir-probe.json](evidence/env-tmpdir-probe.json) 与 [gate-tmpdir-check.log](evidence/gate-tmpdir-check.log) 均确认 `markerFree=true` / `OK=true`），Node `v24.22.3`（`r14-b3-dom.cjs` 用宿主默认 Node `v26.15.0` `--permission`）、pnpm `11.21.0` `--frozen-lockfile --offline --ignore-scripts --store-dir D:\.pnpm-store\v11`（复用本地 `lockfile-verified.jsonl` 与 store，0 下载、未装 lefthook）。

| 类别 | 命令 / 检查 | 退出码 | 结果摘要 |
| --- | --- | ---: | --- |
| 原样 ABB2 基线 | `notifier build` / `typecheck` | `0` / `0` | [baseline-abb2-build.log](evidence/baseline-abb2-build.log) / [typecheck](evidence/baseline-abb2-typecheck.log) |
| 原样 ABB2 基线 | `notifier test`（105 文件） | `1` | `100 passed \| 5 failed`（`1727 passed \| 11 failed \| 11 skipped`）：9 项既有 Windows 环境限制 + 2 项并发 2000ms 时序超时（`real-context-assembly.test.ts`、`history.test.ts`） |
| 修前复现 | 原 `r13-lead-dom.cjs` | `1` | 复现 4 红 5 过（[b3-before-repro-lead-script.log](evidence/b3-before-repro-lead-script.log)） |
| 修前复现 | `status.test.ts`（原样 `src/`） | `1` | `4 failed \| 33 passed (37)`（[b3-before-repro-status-test.log](evidence/b3-before-repro-status-test.log)） |
| 修后打包 DOM | `r14-b3-dom.cjs`（`node --permission`） | `0` | R13 `5/9`，**R14 `9/9`**（[b3-packaged-dom-9cases.log](evidence/b3-packaged-dom-9cases.log)） |
| 修后定向 | `system` + `system-send` + `apply-lifecycle` + `status` | `0` | `4/4` 文件，`121 passed \| 1 skipped (122)`（[targeted-tests-final.log](evidence/targeted-tests-final.log)） |
| 修后稳定性 | `apply-lifecycle` + `status` 连续 10 次 | `0` | **`10/10 exit 0`**，每次 `60 passed (60)`（[stability-10x.log](evidence/stability-10x.log)） |
| smoke 与契约 | 全部 `e2e/*` + `bundle/*` | `0` | `5/5` 文件，`26 passed \| 3 skipped (29)`（[smoke-and-bundle-all.log](evidence/smoke-and-bundle-all.log)） |
| 修后格式/lint | 改动 3 文件 `prettier --check` / `lint` | `0` / `0` | `0 error / 0 warning`（[prettier](evidence/b3-after-prettier-files.log) / [lint](evidence/b3-after-lint-files.log)） |
| 修后构建/类型 | `notifier build` / `typecheck` | `0` / `0` | [notifier-build-final.log](evidence/notifier-build-final.log) / [typecheck](evidence/notifier-typecheck-final.log) |
| 修后全包测试 | `notifier test`（105 文件） | `1` | **`102 passed \| 3 failed`**（`1733 passed \| 9 failed \| 11 skipped`）：仅 9 项既有 Windows 环境限制（`capabilities-real-port` 6、`system-temp` 2、`legacy-shape-service` 1），无时序波动（[notifier-test-final.log](evidence/notifier-test-final.log)） |
| 独立补充闸 | `export-surface` / `verify-dir-imports` / `docs:check` / `gate:homedir` / `gate:module-state` / `plugin-locale` / `verify-host-seams` | 全 `0` | 全部通过 |
| 五包构建后闸 | `all build` / `contract` / `pack:check` / `verify:npmlayout` | 全 `0` | 全部通过 |
| 门禁 | `pnpm gate:changed` / `pnpm gate:pr` | `1` / `1` | 非 `exit 2`；与 R13/R7 一致，失败集中在未改 `dsh-mcp-manager` 的 4 文件 12 条 POSIX/tmp 项（`catalog.test.ts` 1、`file-io.test.ts` 5、`unit-shape-store-save.test.ts` 4、`storage-layout.test.ts` 2），后续 39 步 fail-fast skip |

---

## 7. 清场、剩余风险与停点

- **清场与工作树**（[cleanup-and-worktree-check.json](evidence/cleanup-and-worktree-check.json)）：`batchRuntimeExists = false`（临时隔离目录与解包目录均已删除）；`main` 干净（`952447f9…`），`r9-min`（87 项/`staged=0`）、`r12-notifier`（93 项/`staged=0`）、`r13-notifier-b2`（95 项/`staged=0`）未动，`r14-notifier-b3` 保留供复核；R13 `SHA256SUMS.txt` 完整未改。
- **残余限制**：服务端协议仍无请求 ID，不承诺多客户端并发的精确逐笔归属；前笔未决时保守读满末笔 14.5s 预算；未启动真实 DSH Web 宿主、未验证真实桌面弹窗/扬声器/外投及并发会话回答与审批隔离；Windows 既有 9 项 Notifier 环境限制与 12 项 MCP 门禁红灯（39 步 skip）保持原状。
- **停点**：交回主控独立复核。未关闭 #20、未进入宿主验收、未宣布正式支持或发行放行。
