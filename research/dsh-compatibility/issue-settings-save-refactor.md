**这是范围提案，尚未开始实现；请维护者先确认是否作为 #769 的子项推进。**

## 背景与问题

`@wingsky-1/dsh-notifier` 的设置页仍是客户端最大的结构耦合点：`packages/dsh-notifier/src/client/index.tsx` 共 2007 行（`main` 的 `fb6383ad`），`SettingsCard` 从第 743 行开始，同时持有草稿、基线、revision、在途保存、冲突、超时、重试和全部渲染。`test/client-unit/settings-ui-v3.test.ts:232` 明确说明 `SettingsCard` 是 `apply()` 内部的闭包，node 侧引不到，因此若干设置页测试只能扫描源码字符串。

保存流程目前散在组件内：

- 状态与 refs：`index.tsx:825-858`（`baselineRef`、`settingsRef`、`metaRef`、`createSaveGuard`、`saving`、`conflict`、`dryRun`）；
- `diffPayload`：`index.tsx:1004-1008`；
- 冲突处理：`handleConflict` 在 `index.tsx:1011-1033`，`applyLatestQuiet` 在 `index.tsx:1037-1051`；
- 在途保存：`putAndCommit` 在 `index.tsx:1059-1142`（15s `AbortController` 在 `1064-1070`，基线并入 payload 键在 `1102-1104`，409 判断在 `1122-1126`，超时提示在 `1128-1133`）；
- 串行与尾随保存：`saveFor` 在 `index.tsx:1159-1184`；
- 冲突动作：`resolveConflictLoadLatest` 在 `index.tsx:1188-1193`，`resolveConflictOverwrite` 在 `index.tsx:1199-1221`，`discardChanges` 在 `index.tsx:1227-1237`。

已有可复用的纯逻辑：`src/client/settings/save-guard.ts`（单飞与 pending 入口）、`src/client/settings/diff.ts`（`diffSettingsPayload`、`rebaseSettings`、`domainPayload` 等），以及 `test/client-unit/save-guard.test.ts`、`test/client-unit/settings-compare-912.test.ts` 中的部分纯逻辑判据（包括保存完成后只并入 payload 键的键级语义）。但针对 `SettingsCard` 的保存交互没有组件/状态机测试：现有 `409`、`AbortError`、`saveTimeout` 等在客户端测试中缺少完整交互覆盖，设置页测试仍以源码扫描为主。

结果不是“代码行数多”本身，而是修改保存规则时必须进入渲染组件，并同时理解 React state、refs、异步闭包和 UI 分支。宿主领域层（config、channels、pipeline、stores、api）的边界是清楚的，因此本 issue 只处理客户端设置保存这一块，不主张重写整个插件，也不把 #769 的其他客户端项一并打包。

当前行为由 #405 引入（域保存、串行写、revision 乐观并发、409 双动作、15s 超时）；本重构只搬结构，不重新设计这套行为。

## 必须保留的行为（回归护栏）

1. **保存中继续编辑不丢**：在途 PUT 完成时，基线只并入本次 payload 的键（`index.tsx:1102-1104`）；`saveFor` 同一时刻只允许一个在途请求，并把最后被拒的保存入口记为 pending，结束后同入口补发一次（`save-guard.ts`）。补发要使用最新草稿和最新 revision，不能用发起保存时的旧闭包；
   - 典型场景：保存请求 A 在途时用户修改了 B；A 成功后发出 B 的保存，最终草稿与状态一致，不会把用户刚改的 B 重置回旧值。
   - 域保存入口语义不能被合并掉：在途期间被拒的是 `channels` 时只能补发 `channels`，不能补发全量 `all`，否则会把事件 tab 的半成品草稿一并提交。
2. **409 可恢复**：冲突时先拉取最新配置（`handleConflict`，`1011-1033`）；
   - 本地没有修改：静默应用最新配置（`applyLatestQuiet`，`1037-1051`），不打扰用户；
   - 本地有修改：显示非模态冲突横幅，用户仍可继续编辑；点“加载最新”用服务端最新覆盖本地；点“保留我的修改并覆盖”时，按触发时刻的本地 diff 实时 rebase 到最新 `effective` 和 revision 上重新提交（`resolveConflictOverwrite`，`1199-1221`），不能使用 409 发生时的旧快照；若再次 409，横幅重新出现，不自动循环重试。
3. **超时后可重试**：`putAndCommit` 使用 15s `AbortController`（`1064-1070`）；超时（`AbortError`）显示 `saveTimeout` 提示（`1128-1133`），随后 `saveFor` 的 `finally` 释放单飞 guard（`1179-1183`），用户之后仍能再次保存。若请求其实已在服务端提交，重试应按版本冲突进入 409 恢复路径，而不是静默覆盖。

其他必须保持的不变量：没有 diff 的保存不发请求；域保存（`all` 与 `channels`）的 payload 选择仍走 `domainPayload` / `diffSettingsPayload`；磁盘、掩码与凭据恢复语义不变；所有现有测试的断言不降低。

## 建议的拆分方式

1. **先补行为判据，再搬结构**：优先给 `save-guard.ts`、`diff.ts` 以及新抽出的保存逻辑补纯状态测试（`test/client-unit`，node 环境），再给用户可见的 409/超时/继续编辑路径补 DOM 交互测试（`test/client-dom`，现有 happy-dom 层；根 devDependencies 已有 `@testing-library/react`）。测试层和夹具沿用现有的 `vitest.config.ts` 分层，不新增测试依赖。
2. **抽出与框架无关的保存状态/控制器**：在 `src/client/settings/` 下新增内部模块（模块名由实现者决定），管理草稿、基线、revision、在途请求、冲突与超时状态，提供明确的动作与结果；复用现有的 `createSaveGuard` 和 `diff.ts`，不要复制一份 diff/guard 逻辑。HTTP 请求仍走现有客户端 API 层，不改请求/响应格式。
3. **React 组件只做渲染和派发**：`SettingsCard` 通过薄适配层订阅保存状态并触发动作；保存规则不再写在 JSX 附近。组件可以暂时仍留在 `index.tsx`，本 issue 的硬边界是保存状态/规则离开渲染函数；不必一次搬完所有 JSX 或设置子组件。
4. **保持对外行为不变**：不改服务端 PUT `/config`、revision/409 协议、15s 超时值、错误文案、布局、CSS 和公开导出；如果拆分中发现必须改协议，应先停下来另开评审，不夹带进本重构。

## 非目标

- 不做服务端 API、配置模型、投递管线、SSE 重放或存储改动；
- 不做设置页全部重构或 #769 的所有客户端项（UI 原语、覆盖率/变异配置等）；
- 不为了“好看”拆分其他设置子组件或移动 CSS；
- 不以减少行数作为通过标准，也不把 JSX 原样搬到新文件当作完成；
- 不引入新依赖或修改测试门禁的阈值。

## 验收标准

1. **结构解耦（主判据）**：修改保存/冲突/超时规则时，不需要改 `SettingsCard` 的渲染 JSX；新增一个纯展示设置项时，不需要碰保存状态/控制器。
2. **保存行为有直接测试**：
   - 纯状态测试覆盖：保存中继续编辑不丢、尾随保存同入口补发、空 diff 不发请求、409 无本地修改静默刷新、409 有本地修改进入冲突、加载最新、覆盖时实时 rebase 与再次 409、15s 超时后释放 guard 并可重试；
   - DOM 交互测试（happy-dom）至少覆盖三条用户路径：保存中编辑、409 选择加载最新/覆盖、超时后再次保存；不能继续只用源码字符串扫描来代表这些行为；
   - 现有 `settings-ui-v3` 等源码扫描测试可以保留，但不作为上述行为的唯一判据。
3. **回归**：`pnpm --filter @wingsky-1/dsh-notifier build` 与 `pnpm --filter @wingsky-1/dsh-notifier test` 通过（最终 PR 还需按仓库门禁矩阵跑对应 gate），现有测试不削弱、不跳过。
4. **变更边界**：不修改服务端/协议/文案/样式/依赖；PR 说明中列出新增测试文件与保存控制器位置，证明上述行为覆盖。

## 评审问题

- 是否同意把它作为 #769 的第一个独立子项，而不是继续在 `index.tsx` 内做局部条件重构？
- 这个范围是否触及仓库红线（如果只抽内部模块、不改公共导出/协议/依赖，我理解不需要 `approved`；若维护者认为需要，请按流程标注 `needs-proposal-review`）。
- 是否接受“先锁定三条行为，再以纯保存控制器 + 薄 React 适配层拆分”的方向；如有命名、落点或测试层的偏好，请在 issue 中说明，我再据此提交实现 PR。

相关：#769（客户端半区结构重构）、#405（当前保存模型的来源）、#1121（有限维护状态）。

与 #1218（DSH 0.3.0-rc.2 适配评估）相互独立：建议先评审版本适配，本重构不混入适配 PR，也不阻塞适配。