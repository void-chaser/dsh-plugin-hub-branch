# 上游 dsh-plugin-hub 修复状态对比审计报告

- **审计日期**：2026-12-27
- **审计性质**：只读对比审计 + 临时隔离目录动态复现（无产品代码修改、无 push/PR/Issue/合并/发布操作、无真实用户配置访问）
- **对照仓库**：
  - 作者上游：`https://github.com/wingsky-1/dsh-plugin-hub`
  - 自有仓库：`https://github.com/void-chaser/dsh-plugin-hub`
- **关联证据**：
  - 上游 R16 隔离动态探针：[2026-12-27-upstream-r16-probe.mjs](file:///WORKSPACE/dsh-plugin-hub/research/upstream-audit/2026-12-27-upstream-r16-probe.mjs)
  - 探针实测 JSON 输出：[2026-12-27-upstream-r16-probe-result.json](file:///WORKSPACE/dsh-plugin-hub/research/upstream-audit/2026-12-27-upstream-r16-probe-result.json)
  - 我方 R16 主控复核原件：[probe.mjs](file:///WORKSPACE/dsh-plugin-hub/research/mcp-manager/round-16/windows/r16-pr27-review-3acfb7e7/probe.mjs) · [result.json](file:///WORKSPACE/dsh-plugin-hub/research/mcp-manager/round-16/windows/r16-pr27-review-3acfb7e7/result.json)
  - 历史回迁审计（冻结在 `d2107796`）：[research/upstream-reintegration/audit-report.md](file:///WORKSPACE/dsh-plugin-hub/research/upstream-reintegration/audit-report.md)

---

## A. 执行摘要

### 1. 仓库基线与分叉关系

| 对象 | 默认分支 / 引用 | 提交 SHA | 提交时间 | 备注 |
| --- | --- | --- | --- | --- |
| 作者上游远端最新 | `main` (`ls-remote` + 临时裸克隆) | `6e7a4280cf3a091ca8af81f79148988c7739f857` | `2026-12-27 13:10:09 +0800` | 含 `71ab1074`..`6e7a4280` 6 个比本地缓存更新的提交 |
| 作者上游本地缓存 | `remotes/upstream/main` | `149637616a6e0e59ef1d2788b373569c43615c42` | `2026-12-27 10:03:42 +0800` | 未改动 `main/.git` 跟踪引用 |
| 历史回迁报告基线 | 冻结快照 | `d2107796f65fff4b0393fef68f508aeaad3ccddc` | `2026-12-26 23:40:17 +0800` | 较远端最新落后 7 个提交 |
| 自有仓库远端主线 | `origin/main` (`ls-remote`) | `374f90dc0a09f9680cc767501ac53ccc7acfb74f` | `2026-12-26 21:01:45 +0800` | 已含 PR #25 (`8912d5a7`) 与 PR #26 (`374f90dc`) |
| 本地只读 `main/` 检出 | `main` | `952447f9eda5ad6f388d12484fc1238dfe413d06` | `2026-12-17 15:26:18 +0800` | 落后 `origin/main` 2 个提交；**存在未跟踪 `?? worktrees/`**（内含嵌套工作树 `main/worktrees/upstream-r16-verify` @ `d2107796`），已保护未清理 |
| R16 候选（未合入 `main`） | `fix/mcp-manager-r16-closure` (`worktrees/r16-mcp-closure`) | `3acfb7e73d8b6ded1afd1d7728e31eb9d11f94dc` | `2026-12-26 22:05:16 +0800` | Draft PR #27，工作树干净，未合入 `origin/main` |
| 上游 Notifier 移植草案（本地） | `fix/notifier-winio-upstream` (`worktrees/notifier-winio-upstream`) | `da95fed3313f2428713d78e01059b09309cc5b4d` | `2026-12-27 11:29:13 +0800` | 基于 `14963761` 超前 1 个提交，仅含 4 个 Notifier Windows I/O 文件 |

- **共同祖先（merge-base）**：`fb6383ad310d1ec9caa44abb7f72ab9ea80226a8`
- **分叉计数**：`origin/main` vs 上游 `6e7a4280` 为 **`4 / 37`**（我方独有 4 提交：`c9ab5b86`、`952447f9`、`8912d5a7`、`374f90dc`；上游独有 37 提交）
- **差异规模**：
  - `origin/main` (`374f90dc`) vs `6e7a4280`：**`698 files changed, 33,477 insertions(+), 90,126 deletions(-)`**
  - `fb6383ad` vs `6e7a4280`：**`673 files changed, 33,394 insertions(+), 85,955 deletions(-)`**
- **本地工作树现场提示**：与交接档早期“main/ 干净”的记录不符，本次实测 `main/` 存在未跟踪目录 `?? worktrees/`（`main/worktrees/upstream-r16-verify`，HEAD `d2107796`，处于 `[upstream/main: behind 1]`）。按规则未做任何移动、删除或重置。

### 2. R16 跨工作区迁移误删结论

- **结论**：**上游未解决**（且与我方 `3acfb7e7` 同源存在该缺陷）。
- **核心发现**：上游 `6e7a4280` 在 `quick-add.ts:283-303` 的迁移分支仍完全绕过 `assertActionSession` 校验，`DELETE` 请求仍**完全不携带 `&cwd=`**；服务端 `routes-controllers.ts:211-219` 在 `cwd` 缺席时仍经 `manager.rootForRequest(scope, undefined)` 回落宿主当前单例 `this.projectRoot`。
- **关键细微差异（为何旧探测看似“通过”）**：上游 `POST /servers` 仍将子进程 `formCwd` 与会话 `cwd` 混用为同一字段 `rec.cwd`（`#17` 语义混用未修）。因此在“项目 A 服务带 `cwd: A` 且 POST 后宿主未切换”的单一输入下，上游 `POST` 会偶然把宿主会话重绑回 A，掩盖误删；**但在隔离动态复现的其余 3 类场景（无 `formCwd` 的 stdio、`streamable-http`、或 POST 后宿主切回 B）中，上游直接复现“A 保留、B 同名配置被误删、全局新增 A、HTTP 201+200 零告警”**。

### 3. 有明确证据支持的“我们领先”事项

1. **R12–R15 Notifier 业务修复（已合入 `origin/main` `8912d5a7`，PR #25）**：
   - Windows `file-io.ts` 对 `EPERM/EBUSY/EACCES` 的有限退避重试（8 次 / 380ms，复用临时文件）与 `HistoryStore.currentLines()` 非 `ENOENT` 防截断。
   - Windows 系统音映射校正（`bell` → `Windows Chimes.wav`、`chime` → `Windows Chord.wav`）。
   - 全局测试通知后的有界历史/状态刷新及并发乱序竞态防护（经真实禁网 Windows Sandbox + DSH rc.5 16/16 实机验收 + 官方 Linux CI 16/16 全绿）。
2. **R10 `BUG-MCP-01`（R16 候选 `3acfb7e7`，Draft PR #27，未合入 `main`）**：
   - 替换 `idOf` / `splitRegisteredName` 的首个 `__` 截断漏洞为重叠候选匹配并歧义 fail-closed。上游 `6e7a4280` 仍在 `visibility/impl/mask/index.ts:35-38` 与 `middleware-register.ts:794-801, 916-917` 使用首个 `indexOf("__")` 且先查 `ownsServerId` 后查歧义，导致尾 `_` 或含 `__` 的 serverId 绕过可见性隐藏与 `pre-execute` 守卫。
3. **R9 `dsh-plugins-all` 聚合 Verify Isolated 激活（已合入 `origin/main` `374f90dc`，PR #26）**：
   - 我方 `cordis.patch.yml` 保留了 `dsh-verify-isolated-skill-filesystem` 的完整 `config`（含 `providerName`、`includeDefaultRoots`、`bundledSkillDir`）；上游 `6e7a4280` 仍只投影 `id` + `name` 无 `config`。
4. **R6 `USG-BUG-01`（仅本地未提交树 `worktrees/r15-notifier-winio`）**：
   - `isObjectPrototypeName` 拒绝 `__proto__`/`constructor` 等保留键，并使用 `Object.create(null)` 无原型字典保留旧 `adapter-state.json` 自有键；上游未实现该入口校验与无原型字典保护。
5. **R16 `#23`（`BUG-MCP-03` 单层 `mcpServers` 导入）与 `#24`（MCP `file-io.ts` Windows 并发重试）**：
   - 均位于 Draft PR #27 (`3acfb7e7`)，上游均未实现。

### 4. 有明确证据支持的“上游领先”事项

1. **DSH `0.3.0-rc.5` 正式基线、React 19.3.1 与 v0.2.14**：五包已发至 `0.2.14`，全包 `engines.dsh` 对齐 `>=0.3.0-rc.5 <0.4.0-0`（Notifier 兼保留 `>=0.2.2-rc.5 <0.2.3-0`），`dsh-verify-isolated` 已适配 `0.3.0-rc.5` 首启常量读取（`b29b5125`, `b65a8b0d`）。
2. **RC5 非回环认证注入（`595f0ed9`）与 `connection.admit` 回退（`ac5d363c`）**：修复 Cordis 4.2 下调用官方 `connection.admit()` 缺 `connection.authentication` 导致已认证 LAN 请求 403。
3. **MCP 项目根防泄漏（`55986cfe`）**：`findProjectRoot` 排除真实 `~/.dsh` 与用户 home 自身项目标记（`.git`/`.dsh`），避免隔离环境串读真实全局 MCP 配置。
4. **Notifier webhook 模板支持来源会话 ID（`5016130b`）**。
5. **CI 与质量体系重建（`e2e0ec03`, `23a1ac76`, `f9984b7d` 等）**：从零重建 `ci/` 体系、最小权限化 `release.yml`、ESLint 静态夹具生命周期护栏（`test-fixture-lifecycle.js`）、`shared/` 单测迁入 Vitest、`provider-usage` 与 `notifier` 大量测试补强（含最新 `6e7a4280` 补强 Notifier 设置组件 DOM 行为断言）。

### 5. 当前仍不能判断或缺乏证据的事项

- R1–R5 早期安装/启动/业务发现中部分零散现象缺乏上游 Windows 真机对照证据，且上游已彻底重构 `scripts/` → `ci/` 并将基线升至 `0.3.0-rc.5`，无法直接断言旧版工程脚本问题在新 `ci/` 中在 Windows 原生下的真实表现（**未在 Windows 实跑上游 `ci/`**）。
- `R16` 候选 `3acfb7e7` 中 `BUG-MCP-01` 的完整归属矩阵迁入与 `#23`/`#24` 的补充断言仍存在验收缺口（见主控复核 `#r16-m3-56-review`）。
- R14/R15 的部分 Windows/POSIX 边界在 `origin/main` 已过 Ubuntu CI 16/16，但上游 `6e7a4280` 的 Windows 原生实测与 `dsh-notifier` 全部 16 项真机矩阵未执行。

---

## B. 逐项对比表（R1–R16 + PR #25 / #26）

> 说明：结论分类严格使用任务规定的 8 个标签。

| 编号 / 轮次 | 问题与用户影响 | 我们的实现状态及提交 / 候选 | 上游实现状态及提交 (`6e7a4280`) | 上游相关测试及其实际断言 | 对比结论标签 | 证据链接 / 本地路径 | 风险、差异与置信度 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **R1–R5（宿主/业务/打包基线）** | 早期 rc.3 安装、启动、插件加载、Windows `scripts/` 旧红与打包校验诊断 | `main/` (`952447f9`) 保留 rc.3 适配（PR #7）；R1–R5 诊断留档于 `research/rc3-acceptance/`；Windows 门禁收紧后续在 PR #26 (`374f90dc`) 合入 `origin/main` | 上游经 `e2e0ec03` 从零重建 `scripts/` → `ci/`，并经 `b29b5125` 升至 `0.3.0-rc.5` / `v0.2.14` | `ci/test/*.test.mjs`、`ci/checks/*.mjs`（面向 Linux CI / rc.5，本轮未在 Windows 实跑上游 `ci/`） | 证据不足，暂不能判断 | [02-deepseek.md](file:///WORKSPACE/dsh-plugin-hub/handoff/02-deepseek.md) · [handoff/README.md](file:///WORKSPACE/dsh-plugin-hub/handoff/README.md) · `e2e0ec03` | 两边工具链与宿主版本已完全分叉；未实跑上游 `ci/` 在 Windows 上的行为。**置信度：中** |
| **R6 (`USG-BUG-01`)** | Provider Usage 中 `__proto__`/`constructor` 等保留对象键可污染字典或丢失旧 `adapter-state.json` 自有键 | 仅在本地未提交工作树 `worktrees/r15-notifier-winio` 留存（`isObjectPrototypeName`、`Object.create(null)`、`describeUsageStatsAdapterShape` 提示，**未合入 `origin/main`**） | 上游 `packages/dsh-provider-usage/src/shared/contracts.ts`、`ui-config.ts`、`registry/registry.ts`、`user-adapters.ts` 均无 `isObjectPrototypeName` 或 `Object.create(null)` 防护（仅 `trend.ts:413` 等少量 `Object.hasOwn` 局部防护） | 无 `__proto__` / `constructor` provider 键拒绝及旧 `adapter-state.json` 自有键保留测试 | 我们已解决、上游未解决 | [05-windows.md](file:///WORKSPACE/dsh-plugin-hub/handoff/05-windows.md#L19-L23) · `worktrees/r15-notifier-winio/packages/dsh-provider-usage/` | 我方补丁尚未合入 `origin/main`（本地工作树留存）；若直接采用上游需重放该补丁与单测。**置信度：高** |
| **R7（Windows `pnpm` 入口 / `sep` / `gh` 替身 / 隔离）** | Windows 下 `pnpm.cmd EINVAL`、`verify-dir-imports` 路径分隔符错判、`gh` 替身隔离、`gate-wiring` 路径比较 | **已合入 `origin/main` (`374f90dc`, PR #26)**：收紧 `scripts/lib/pnpm-cli.ts`、修复 `verify-dir-imports.mjs` + `dir-imports-path.ts`、补充 `windows-posix-tool-preload.cjs` 与 `local-gate-exit.test.ts` 等 | 上游在 `e2e0ec03` 中移除了 `scripts/gate/verify-dir-imports.mjs` 与 `local-gate.mjs`，改为 `ci/` 体系；`grep` 检出 `ci/` 下无 `win32`/`pnpm.cmd` 专用入口适配 | `ci/test/*.test.mjs` 未见 Windows `pnpm.cmd` / `sep` / `gh` 替身回归断言 | 两边方案不同，需人工判断 | [06-windows.md](file:///WORKSPACE/dsh-plugin-hub/handoff/06-windows.md) · `origin/main:374f90dc` · 上游 `e2e0ec03` | 上游重构掉了旧 `scripts/gate/*`，改用全新 `ci/`；若转上游基线，需人工评估 Windows 本地门禁需求。**置信度：高** |
| **R7（MCP 测试 `DSH_HOME` / 临时根隔离）** | 测试未隔离 `DSH_HOME` 可能污染真实 `~/.dsh` 或触发祖先 `.dsh` 冲突 | `origin/main` 含 6 处 `markerFreeTempParent`；Draft PR #27 (`3acfb7e7`) 另补 9 份 Windows 测试隔离 | 上游 `4c1913ef` 新增 `tempDshHome()` / 夹具自动临时 `DSH_HOME`（并在 `test/helpers.ts` 含 7 处 `markerFreeTempParent`） | `test/helpers.ts:54-70, 535-597` 自动打桩与清理 `DSH_HOME`；但未见针对 Windows 9 份跨测试目录争用的逐项说明 | 上游部分解决 | 上游 `4c1913ef` · `packages/dsh-mcp-manager/test/helpers.ts` · 我方 `3acfb7e7` | 上游隔离了 `DSH_HOME` 但未验证 Windows 并发争用与 9 份历史失败用例。**置信度：高** |
| **R8（DSH 版本兼容声明）** | 旧 `engines.dsh` 锁死 rc.3 导致 rc.4/rc.5 安装被拒 | `origin/main` (`374f90dc`, PR #26) + `8912d5a7` (PR #25)：四功能包统一为 **`>=0.3.0-rc.3`**（无上限），保留 rc.3 编译基线、`0.2.13`、React 18、Node `>=23.6` | 上游 (`b29b5125`, `ac5d363c`, `b65a8b0d`)：发版至 `0.2.14`，四包及 `dsh-plugins-all` 设为 **`>=0.3.0-rc.5 <0.4.0-0`**（Notifier 另有 `\|\| >=0.2.2-rc.5 <0.2.3-0`），Node `^24.22.3 \|\| >=26.13.1`，React `19.3.1` | `verify-isolated.mjs:169` 硬锁 `TARGET_DSH_VERSION = "0.3.0-rc.5"`；契约测试围绕 `rc.5` 运行 | 两边方案不同，需人工判断 | [handoff/README.md](file:///WORKSPACE/dsh-plugin-hub/handoff/README.md#L53-L55) · `origin/main:374f90dc` · 上游 `b29b5125` | 冲突极高：我方兼容 `rc.3/rc.4/rc.5`（低门槛无上限），上游主动收窄为 `rc.5`（有上限 `<0.4.0-0`）且升 React 19。**置信度：高** |
| **R9（聚合包 Verify Isolated 激活）** | `dsh-plugins-all` 安装后缺少 Verify 的 skill provider `config`，导致技能未注册 | **已合入 `origin/main` (`374f90dc`, PR #26)**：`packages/dsh-plugins-all/cordis.patch.yml` 保留 `dsh-verify-isolated-skill-filesystem` 的完整 `config`（含 `providerName`、`includeDefaultRoots`、`bundledSkillDir`），并由 `aggregate-config-contract.ts` 保护 | 上游 `packages/dsh-plugins-all/cordis.patch.yml`（由 `ci/checks/aggregate.mjs` 生成）**仍只有 `id` 与 `name`，无 `config` 字段** | 上游 `ci/test/aggregate.test.mjs` 按无 `config` 口径生成/校验 | 我们已解决、上游未解决 | [origin/main `cordis.patch.yml`](file:///WORKSPACE/dsh-plugin-hub/main) (`374f90dc`) · 上游 `packages/dsh-plugins-all/cordis.patch.yml` | 若吸收上游 `ci/checks/aggregate.mjs`，必须保留 Verify 完整激活 `config` 例外，否则聚合安装会回退。**置信度：高** |
| **R10 (`BUG-MCP-01` 归属识别与越权)** | 随机 serverId 尾 `_`（`1/64` 概率）或含 `__` 时，`indexOf("__")` 截断导致可见性隐藏和 `pre-execute` 禁用守卫双失效 | Draft PR #27 (`3acfb7e7`，**未合入 `main`**) 实现重叠候选匹配 `matchOwnedRegisteredTools` 及歧义 fail-closed（注：主控复核 `#r16-m3-56-review` 指出 `middleware.test.ts` 同名隔离用例存在验收缺口） | 上游 `visibility/impl/mask/index.ts:35-38, 62-68` 与 `middleware-register.ts:794-801, 916-917` **仍用 `rest.indexOf("__")`**；且 `ownedMcpNameDecision` 在检查 `tool.includes("__")` 歧义**之前**就用截断后的 `registered.segment` 调 `ownsServerId()`，尾 `_` 或含 `__` ID 会直接返回 `undefined` 放行 | 现有上游测试仅覆盖 `mcp__my__sv__t` 在 `segment="my"` 已登记时的歧义拒绝，未覆盖随机尾 `_`（如 `oC9T1AVzO3E_`）或含 `__` ID（如 `a__b`）绕过 `ownsServerId` 的越权场景 | 我们已解决、上游未解决 | 上游 `middleware-register.ts:794-801, 916-917` · 上游 `visibility/impl/mask/index.ts:35-38` · 我方 `3acfb7e7` | 安全风险 HIGH；须独立补齐我方 `3acfb7e7` 复核指出的同名隔离测试缺口（不与 R16 误删混淆）。**置信度：高** |
| **R11–R14（Notifier 历史刷新 / 状态竞态 / 测试轮询）** | 全局测试发送后历史不自动刷新、重叠请求竞态、旧 `/status` 覆盖新状态 | **已合入 `origin/main` (`8912d5a7`, PR #25)**：按测试轮次协调历史/状态刷新，防重叠与短暂断连过期覆盖；禁网 Windows Sandbox rc.5 16/16 + Ubuntu CI 16/16 通过 | 上游 `dsh-notifier/src/client/index.tsx:1291-1303`：`channelId === undefined`（全局测试）仅调 `loadStatus({ value: true })`，**未刷新历史**；单渠道测试才走 `pollChannelStatus`（`status-poll.ts` 自注“不看 history，skipped 必等满 10.5s”），且无测试轮次防旧 `/status` 回写 | 上游最新 `6e7a4280` 补强了 `settings-render-wiring.test.ts`（+432 行）提升 mutation 分数，但未修改 `src/client/index.tsx` 轮询竞态逻辑 | 我们已解决、上游未解决 | `origin/main:8912d5a7` · 上游 `src/client/index.tsx:1291-1303` · 上游 `status-poll.ts:32` · 上游 `6e7a4280` | 我方客户端 `index.tsx` 大幅领先；上游 `6e7a4280` 的 DOM 接线断言可择优吸收但须核对兼容性。**置信度：高** |
| **R12（Notifier Windows 音色映射）** | `bell` 映射不存在的 `Windows Chimes.wav`、`chime` 主候选 `Windows Chord.wav` 不存在导致跳过或静默回退 | **已合入 `origin/main` (`8912d5a7`, PR #25)**：修正 Windows 音色映射及单测 | 上游 `packages/dsh-notifier/src/shared/tones.ts:70, 80` 仍为 `["Windows Chimes.wav"]` 与 `["Windows Chord.wav", "Windows Notify System Generic.wav"]` | 上游无针对本机真实 Windows `.wav` 文件名存在性的回归检查 | 我们已解决、上游未解决 | `origin/main:8912d5a7` · 上游 `src/shared/tones.ts:70, 80` | 纯低风险小补丁，可直接独立提 PR 给上游。**置信度：高** |
| **R11（Notifier `P3-03` `expectedRevision` 409）** | 乐观并发版本冲突返回 `409 + SETTINGS_CONFLICT`，非负整数校验 | 与上游同源；R12 已实测整数 `409` / 字符串 `400` / 重启回读通过 | 上游 `src/server/api/impl/settings/index.ts:55-63, 94` 与 `src/server/config/impl/service/index.ts:122-171` 保留完整非负整数校验与 `409 + SETTINGS_CONFLICT` | `test/unit/api/`、`test/unit/config/`、`test/integration/status-roundtrip.test.ts` | 上游已解决且有测试证据 | 上游 `settings/index.ts:55-94` · [handoff/README.md](file:///WORKSPACE/dsh-plugin-hub/handoff/README.md#L804) | 两边实现一致，无需迁移。**置信度：高** |
| **R15（Notifier Windows 并发历史写 `EPERM` 丢行）** | Windows NTFS 下 `writeOnce()` 无重试 `rename` 与 `readFile()` 碰撞报 `EPERM`，永久丢历史行 | **已合入 `origin/main` (`8912d5a7`, PR #25)**（另在 `worktrees/notifier-winio-upstream` 有基于 `14963761` 的独立移植提交 `da95fed3`）；真机 16/16 + Ubuntu CI 16/16 通过 | 上游 `packages/dsh-notifier/src/server/shared/file-io.ts:96-108` 仍直接 `await rename(temporary, file)`，无 `EPERM/EBUSY/EACCES` 重试；`history/index.ts:184-190` `currentLines()` 仍 `catch { return []; }`（非 `ENOENT` 也吞掉变空列表导致截断旧历史） | 上游 `test/unit/stores/history.test.ts` 无并发 `EPERM` 退避及非 `ENOENT` 防截断测试 | 我们已解决、上游未解决 | `origin/main:8912d5a7` · `da95fed3` · 上游 `file-io.ts:96-108` · 上游 `history/index.ts:184-190` | 高数据丢失风险；我方 `da95fed3` 可作为独立 PR 候补（需 rebase 至最新 `6e7a4280` 并补核测试上限断言）。**置信度：高** |
| **PR #25（Notifier 合入状态）** | 汇总 R12–R15 Notifier 修复（17 文件） | **已于 2026-12-26 14:07 squash merge 合入 `origin/main` (`8912d5a7`)**，自动关闭 `#20`；本地 `main/` (`952447f9`) 落后未快进 | 上游无此提交 | 我方官方 Ubuntu CI run `51902336112` 16/16 全绿（1,788 单测 + 10 段 Stryker 87.7%） | 我们已解决、上游未解决 | `origin/main:8912d5a7` · [handoff/README.md](file:///WORKSPACE/dsh-plugin-hub/handoff/README.md#L203-L209) | 已入我方主线；与上游 `b29b5125`/`6e7a4280` 在 `client/index.tsx` 与测试上存在合并冲突面。**置信度：高** |
| **PR #26（层 2 公共底座合入状态）** | Windows 门禁工具链、聚合 Verify 激活、最低运行版本声明（36 文件） | **已于 2026-12-26 21:01 squash merge 合入 `origin/main` (`374f90dc`)**，关联 `Refs #8 #9 #10 #11 #12`；`baseline/mutation` 已补全 34 段缓存（`f357fbbf`） | 上游无此提交（且上游重构为 `ci/` + `rc.5`） | 我方官方 Ubuntu CI run `51941308879` 44/45（1 按设计跳过）全绿 | 两边方案不同，需人工判断 | `origin/main:374f90dc` · [handoff/README.md](file:///WORKSPACE/dsh-plugin-hub/handoff/README.md#L223-L225) | 与上游 `e2e0ec03`（`ci/` 重建）结构冲突大，不宜整分支合并。**置信度：高** |
| **R16 `#23`（`BUG-MCP-03` 单层 `mcpServers` 导入）** | 粘贴常见 `{ "mcpServers": { ... } }` 包装 JSON 导入失败 | Draft PR #27 (`3acfb7e7`，**未合入 `main`**) 实现无歧义单层 `mcpServers` 包装兼容（A/B/C）；注：`#r16-m3-56-review` 要求将 `sourceEnv` 等断言固化进既有测试并补双语指引 | 上游 `packages/dsh-mcp-manager/src/server/config/import.ts:66-76` 仍直接 `Object.entries(parsed)` 映射，**不支持 `mcpServers` 包装层** | 上游 `smoke-server-shape.test.ts:120` 仅测扁平 `{ serverName: config }` | 我们已解决、上游未解决 | 上游 `import.ts:66-76` · 我方 `3acfb7e7` | 低冲突风险，待我方 Draft PR #27 补齐断言并合入后可单独向上游提议。**置信度：高** |
| **R16 `#24`（MCP `file-io.ts` Windows 并发重试）** | 同构于 Notifier R15 的 Windows NTFS `rename`/`readFile` `EPERM` 风险 | Draft PR #27 (`3acfb7e7`，**未合入 `main`**) 实现 8 次退避重试（注：`#r16-m3-56-review` 指出需补不同错误对象与持续读锁耗尽判据，以杀掉移除读上限的变异体） | 上游 `packages/dsh-mcp-manager/src/server/shared/file-io.ts:45, 67-73` 仍直接 `await rename(temporary, file)` 与无重试 `readFile` | 上游无 Windows `EPERM/EBUSY/EACCES` 退避测试 | 我们已解决、上游未解决 | 上游 `packages/dsh-mcp-manager/src/server/shared/file-io.ts:45` · 我方 `3acfb7e7` | 与 Notifier R15 同构；修复前应先补齐持续读锁上限断言。**置信度：高** |
| **R16（A/B 同名服务跨工作区迁移误删，独立于 R10）** | 编辑 A 的项目服务改归属全局，会话失效且宿主绑 B 时保存，可误删 B 同名配置且返回成功 | **`3acfb7e7` 仍未修复**（且因拆出 `serverCwd` 后不再顺带重绑 A，在主控复核探针中稳定复现误删 B） | **上游 `6e7a4280` 仍未修复**（详见下方专题 C：仅在 `formCwd === A` 且 POST 后宿主未切换时靠 `#17` 混用 bug 偶然掩盖；其余 3 类场景直接复现误删 B） | 上游 `float-quick-add-save.test.ts:177-184` **反锁错误行为**（断言 `DELETE` 不带 `cwd`），无 A/B 同名迁移或失效会话断言 | 上游未解决 | 专题 C · [探针 JSON](file:///WORKSPACE/dsh-plugin-hub/research/upstream-audit/2026-12-27-upstream-r16-probe-result.json) · [我方复核 JSON](file:///WORKSPACE/dsh-plugin-hub/research/mcp-manager/round-16/windows/r16-pr27-review-3acfb7e7/result.json) | 最高优先级 P1 数据误删漏洞；两边均需修复。**置信度：高** |

---

## C. R16 A/B 同名服务跨工作区迁移专题

### 1. 检查过的上游代码路径（`6e7a4280`）

1. **客户端迁移分支**：`packages/dsh-mcp-manager/src/client/float/quick-add.ts:230-256, 278-303`
   - `saveForm`（L230-238）构造 `payload = { ...server, scope: formScopeValue(state), ...currentCwdBody(state) }`。当 `state.sessionResolved === false` 时，`currentCwdBody(state)`（L53-57）返回 `{}`，但 `...server` 仍带出用户表单里的子进程工作目录 `formCwd`（如 `server.cwd = A`）。
   - `performSaveRequest`（L283-303）进入 `isMigratedEdit` 分支：
     - **未调用 `assertActionSession`**（对比：仅 `PATCH` 分支 L305-309 调用了 `assertActionSession(state, formScopeValue(state), state.editingGeneration ?? state.sessionGeneration)`；迁移分支与新建分支均未检查）。
     - L297 发起 `POST /api/dsh-mcp/servers`。
     - L298-301 发起 **`DELETE /api/dsh-mcp/servers?name=${encodeURIComponent(state.editingName ?? "")}&scope=${state.editing?.scope}`**，**完全没有携带 `&cwd=...`**，也未在等待前固定原项目根。
2. **服务端身份与路由**：`packages/dsh-mcp-manager/src/server/api/routes-controllers.ts:174-199, 202-238`
   - `POST`（`createServer`, L189）：`if (typeof rec.cwd === "string" && rec.cwd !== "") await manager.setSession(rec.cwd);`——仍将子进程 `cwd` 与会话 `cwd` 混为一谈（`#17` 未拆）。
   - `DELETE`（`changeServer`, L212-218）：
     ```ts
     const scope = helpers.scopeParam(url);
     const cwd = queryParam(url, "cwd");
     const root = await manager.rootForRequest(scope, cwd);
     if (method === "DELETE") {
       await manager.remove(name, scope, scope === SCOPE_PROJECT ? root : cwd);
       writeJson(res, 200, { ok: true, summary: manager.summaryForRoot(root) });
       return;
     }
     ```
   - `manager.rootForRequest`（`packages/dsh-mcp-manager/src/server/connection/orchestrator/manager.ts:580-589`）：`cwd === undefined` 时直接返回当前宿主单例 **`this.projectRoot`**。
3. **上游现有测试断言**：
   - `packages/dsh-mcp-manager/test/client-dom/float-quick-add-save.test.ts:177-184`：
     断言 `DELETE` 的 URL **恰好等于** `"/api/dsh-mcp/servers?name=a&scope=project"`（**反而把省略 `cwd` 的漏洞行为锁死了**）。
   - `packages/dsh-mcp-manager/test/unit/unit-shape-routes-config.test.ts:597-606`：仅测 `DELETE` 单项目，无 A/B 同名双项目、无会话失效、无 `POST` 后宿主切换。

### 2. 隔离动态复现结果（上游 `6e7a4280`）

- **执行环境**：Windows + Node `v24.22.3`，临时 `mkdtemp` 目录与假禁用服务，无网络、无真实 `~/.dsh`、无真实配置。
- **执行方法与边界说明**：从临时裸克隆读取上游 `6e7a4280` 原版 `quick-add.ts` 与 `routes-controllers.ts`，经 `stripTypeScriptTypes` 去除类型后，连接忠实镜像上游 `manager.ts`（`setSession` / `rootForRequest` / `add` / `remove`）的内存管理器及真实临时盘 JSON 配置文件执行 5 组用例（**非完整上游编译产物 `lib/index.js`、非浏览器实测、未启动真实 DSH 宿主**）。

| 用例 | 初始配置 | 实际请求序列 | 宿主 `projectRoot` 变化 | 响应码 / 告警 | 盘上结果 A | 盘上结果 B | 盘上结果 C | 盘上结果 全局 | 判定 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `case-1-stdio-with-cwd-A` | A/B 同名 `stdio`，A 带 `cwd: A` | `POST {cwd: A}` → `DELETE` (无 `cwd`) | `B → A` → `A` | `201`, `200` / 无 | `null` | `"offline-b"` | `null` | `"offline-a"` | 看似正确，实靠 `#17` 混用 bug 偶然重绑 A 掩盖 |
| `case-2-stdio-no-cwd` | A/B 同名 `stdio`，均无 `cwd` | `POST {cwd: null}` → `DELETE` (无 `cwd`) | `B → B` → `B` | `201`, `200` / 无 | **`"offline-a"`** | **`null` (误删)** | `null` | `"offline-a"` | **复现误删 B** |
| `case-3-http-no-cwd` | A/B 同名 `streamable-http` | `POST {cwd: null}` → `DELETE` (无 `cwd`) | `B → B` → `B` | `201`, `200` / 无 | **`"https://a.example.test/mcp"`** | **`null` (误删)** | `null` | `"https://a.example.test/mcp"` | **复现误删 B** |
| `case-4-cwd-A-but-host-switches-to-B-after-POST` | A 带 `cwd: A`，POST 后宿主切回 B | `POST {cwd: A}` → 宿主切 B → `DELETE` (无 `cwd`) | `B → A` → `B → B` | `201`, `200` / 无 | **`"offline-a"`** | **`null` (误删)** | `null` | `"offline-a"` | **复现误删 B** |
| `case-5-stdio-with-cwd-C` | A 带子进程目录 `cwd: C` | `POST {cwd: C}` → `DELETE` (无 `cwd`) | `B → C` → `C` | `201`, `400` / 告警含 C 路径 | `"offline-a"` | `"offline-b"` | `null` | `"offline-a"` (半迁移孤儿) | 错误重绑至子进程目录 C，半迁移且泄露路径 |

- **对照我方 R16 候选 `3acfb7e7`**（引自 [result.json](file:///WORKSPACE/dsh-plugin-hub/research/mcp-manager/round-16/windows/r16-pr27-review-3acfb7e7/result.json)）：
  我方 `3acfb7e7` 在修复 `#17` 时拆开了 `serverCwd` 与 `cwd`，使得 `POST` 不再顺带重绑会话至 A，从而在 `case-1` 的同类输入下也立刻暴露出 `POST 201`、`DELETE 200`、`A: "offline-a"`、`B: null`、`global: "offline-a"` 的误删。

---

## D. 上游独有改动清单（`fb6383ad..6e7a4280`，共 37 个提交）

> 只列出经核验与我方 `origin/main` (`374f90dc`) 不同且有实际影响的改动。

### 1. 功能与兼容性改动

- `ac5d363c`（PR #1220）：`shared/host-utils.ts` 在 DSH 0.3 下回退 `connection.admit` 鉴权。
- `5016130b`（PR #1217）：`dsh-notifier` webhook 模板支持来源会话 ID。
- `b29b5125`（PR #1221，136 文件）：适配 DSH `0.3.0-rc.5`、React `19.3.1`、Node `^24.22.3 || >=26.13.1`，并同步四插件文档与 `export-surface.json`。
- `55986cfe`：`dsh-mcp-manager` `findProjectRoot` 排除真实 `~/.dsh` 与用户 home 自身项目标记（`.git`/`.dsh`），防隔离环境串读全局配置。
- `595f0ed9`：三个宿主插件 `inject` 增加 `connection.authentication`，修复 Cordis 4.2 下非回环 `connection.admit()` 导致已认证 LAN 请求 403。
- `b65a8b0d`：五包版本发布至 `0.2.14`（及 release notes）。
- `9074e9b1`（PR #1263）：`dsh-provider-usage` 共享层冗余守卫清理与边界对拍（`last-run.ts`、`time.ts`、`trend.ts`）。
- `145ae80e`（PR #1264）：跨包清理零引用内部死代码与废弃辅助（16 文件）。

### 2. 测试与 Lint 改动

- `4c1913ef`：`dsh-mcp-manager/test/helpers.ts` 默认隔离临时 `DSH_HOME` 防污染真实 `~/.dsh`。
- `2e0dddee`（PR #1238）：`shared/` 单测迁移至 Vitest 并补齐覆盖率测量。
- `b284acdd`（PR #1237）：`dsh-provider-usage` 纯客户端逻辑用例迁入 `client-unit`。
- `22d32053`、`a24c499b`、`a3013d4c`、`08c0f458`、`c5b37ef8`、`74b9dca1`、`2beb117c`：多包异步测试夹具收束至每测试生命周期，消除静态变异污染；`74b9dca1` 补外部配置 watcher 集成覆盖。
- `d2107796`（PR #1258）：去重共享契约并迁移脆弱接线断言到 DOM。
- `14963761`（PR #1259）：修复 `dsh-provider-usage` `schedule ready recovery` 轮询竞态。
- `71ab1074`（PR #1261）：`dsh-provider-usage` 补齐 `sanitize` 实体边界断言。
- `f9984b7d`（PR #1262）：固化 `tools/lint/rules/test-fixture-lifecycle.js` 静态夹具生命周期 ESLint 护栏并清存量（18 文件）。
- `a2b8b5b2`（PR #1265）：`dsh-provider-usage` 补齐 UI 零覆盖与高存活断言（26 文件，+14,875 行）。
- `6e7a4280`（PR #1266）：`dsh-notifier` 补强 `settings-render-wiring.test.ts` 行为断言（+432 行）。

### 3. CI / Workflow / 安全改动

- `e2e0ec03`（PR #1223，401 文件）：从零重建 `ci/` 工作流、任务规划器与质量棘轮（`ci.yml`、`quality.yml`）。
- `febc77d1`、`038a50fc`、`749ccfd2`、`d5a8af47`、`7f0a4bd1`、`d05f06d6`、`862948e2`、`839d235d`、`af1b64f2`：CI 分片调度、LPT 负载均衡、覆盖率/变异阈值校准。
- `23a1ac76`（PR #1235）：最小权限化 `release.yml` 并补 `ci/test/release-workflow.test.mjs`。

### 4. 文档改动

- `750183f8`、`43dacdd7`、`55986cfe`：`v0.2.14` 发布说明与 skill / CI 边界文档同步。

---

## E. 建议的后续拆分（仅建议，不实施）

### 1. 低风险、可独立成 Draft PR（向上游或自有主线）

- **Notifier Windows 音色映射修复**（`tones.ts` + 对应单测）：改动小、零接口冲突。依据：上游 `src/shared/tones.ts:70, 80` 仍指向不存在的 `.wav`。
- **Notifier Windows 历史文件并发重试 & 非 `ENOENT` 防截断**（基于已有 `worktrees/notifier-winio-upstream` 的 `da95fed3`，需 rebase 至最新 `6e7a4280` 并补强持续读锁上限断言）：依据：上游 `file-io.ts:96-108` 与 `history/index.ts:184-190` 仍裸 `rename` / 吞非 `ENOENT` 错误。
- **MCP `file-io.ts` Windows 并发重试（`#24`）**：先在我方补齐不同错误对象和持续读锁耗尽断言（杀掉变异日志存活项），再独立成 PR。
- **MCP 单层 `mcpServers` JSON 导入兼容（`#23` / `BUG-MCP-03`）**：补齐 `sourceEnv` 与双语提示断言后，低冲突独立提 PR。
- **Provider Usage `USG-BUG-01` 保留键防护**：从本地 `worktrees/r15-notifier-winio` 提取，补入我方主线或上游 PR。

### 2. 高优先阻塞修复（独立处理，勿混入其它 PR）

- **R16 跨工作区迁移误删修复（任务 56B）**：无论基于我方还是上游，必须在任何写入前校验 `editingGeneration` 与涉及的源/目标会话，在等待前固定原项目 `cwd`、名称及作用域，`DELETE` 显式携带原项目 `cwd`，并在无 `cwd` 时服务端 fail-closed；同步替换 `float-quick-add-save.test.ts:177-184` 的错误断言，新增 A/B 同名双项目、无 `cwd`、HTTP、POST 后切换的回归测试。
- **R10 `BUG-MCP-01` 归属匹配修复与完整同名隔离断言**：独立于 R16 迁移误删。先调整上游 `ownedMcpNameDecision` 与 `visibility/impl/mask/index.ts` 使用重叠匹配并歧义 fail-closed，补齐随机尾 `_` / 含 `__` ID 的测试。

### 3. 需要兼容设计或人工判断

- **DSH `rc.3/rc.4/rc.5` 兼容策略与 React 19 / Node 升级**：需维护者裁决是否放弃 `rc.3/rc.4` 对齐上游 `>=0.3.0-rc.5 <0.4.0-0`（+ React 19.3.1），还是保留我方 `>=0.3.0-rc.3` 基线并单独摘取 `595f0ed9`（LAN 403）、`ac5d363c`（`connection.admit`）与 `55986cfe`（`findProjectRoot`）。
- **上游 `ci/` 体系与我方 PR #26 Windows 门禁底座**：架构完全分叉，不宜整体 merge；建议人工决定以哪套为长期基线，并确保保留 `dsh-plugins-all/cordis.patch.yml` 中 Verify Isolated 的完整激活 `config` 例外。
- **上游 `6e7a4280` 等最新测试 debt / `test-fixture-lifecycle` 护栏吸收**：适合在决定长期集成基线后分批导入。

---

## F. 未完成和限制

1. **未动态运行上游编译产物或真实宿主**：本轮 R16 探针在隔离临时目录用 Node `v24.22.3` 对上游 `6e7a4280` 源码 `stripTypeScriptTypes` 后运行，并镜像 `McpManager` 的 `setSession`/`rootForRequest`/`add`/`remove`；未构建上游完整 `lib/index.js`，也未在 DSH `0.3.0-rc.5` 真实浏览器 UI 中复现。
2. **未在 Windows 实跑上游 `ci/` 与全包单测**：受只读审计范围及 `0.3.0-rc.5` / React 19 依赖差异限制，未在上游代码上安装依赖或执行 `ci/`、Vitest 或 Stryker。
3. **未核查远端 Issue/PR 评论详情**：本轮未调用 GitHub API 读取上游 PR #1220–#1266 的 CI 日志与评审讨论；全部上游行为均以仓库实际提交、源码及测试文件为准。
4. **未更新任何远端或现有工作树**：本地 `main/` 检出仍落后 `origin/main` 2 个提交，且未跟踪的 `main/worktrees/upstream-r16-verify`（`d2107796`）保持原样未动；`worktrees/r16-mcp-closure`（`3acfb7e7`）与 `worktrees/notifier-winio-upstream`（`da95fed3`）均保持原样未动。
5. **未重新执行 R1–R5 早期安装矩阵**，其结论仅依赖既有归档与当前静态源码比对。
