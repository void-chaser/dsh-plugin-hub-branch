Refs #23 #24 #17 #22 #8

## 说明

基于最新 `origin/main`（`374f90dc`）一次合包完成 `dsh-mcp-manager` 阶段 A 收口：承接既有已验证修复（BUG-MCP-01、`#17`、9 份 Windows 测试隔离），按维护者已批准的 `#23` A/B/C 范围实现单层 `mcpServers` JSON 包装导入兼容，并按 `#24` 同构加固 Windows 并发 `rename`/`read` 退避重试。本 PR 保持 Draft 态，待官方 Linux CI 验证及任务 57 补齐禁网沙盒实机 UI 截图后再由维护者裁决转 Ready 与合并。

## 改动

- **BUG-MCP-01 归属识别与歧义 fail-closed**：`packages/dsh-mcp-manager/src/server/shared/{tool-names.ts,interface.ts}`、`src/server/inject/middleware-register.ts`、`src/server/visibility/impl/mask/index.ts`、`README.md`；测试并入 `test/unit/{middleware,visibility}.test.ts`（不新增 `*.test.ts`）。
- **#17 快速接入 `serverCwd` 与项目 `cwd` 分离**：`src/client/float/quick-add.ts`、`src/server/api/routes-controllers.ts`、`test/client-dom/float-quick-add-save.test.ts`。
- **9 份 Windows 测试隔离与形状修复**：`test/e2e/smoke-{apply-shape,config-post-shape,routes-session-shape}.test.ts`、`test/e2e/smoke-routes-shape-support.ts`、`test/integration/{apply-listeners-shape,dynamic-directory-concurrency}.test.ts`、`test/unit/{manager-shape-workspace,workspace,workspace/root-discovery}.test.ts`。
- **#23（BUG-MCP-03）单层 `mcpServers` 包装导入兼容（A/B/C）**：`src/server/config/import.ts`（拆分私有辅助满足复杂度门禁）、`src/client/locales.ts`、`src/client/float/quick-add.ts`、`README.md`、`README.en.md`；测试并入 `test/unit/{store,unit-shape-routes-config}.test.ts`、`test/client-dom/float-quick-add-save.test.ts`、`test/client-unit/locales.test.ts`。
- **#24 Windows 并发 `rename`/`read` 退避重试**：`src/server/shared/file-io.ts`（仅 `win32` 下对 `EPERM`/`EBUSY`/`EACCES` 执行 8 次有界退避重试：`5/10/20/40/60/75/85/85 ms`；写路径复用同一临时文件、耗尽后清理并上抛首次锁错误；读路径 `ENOENT` 立即返 `null`、锁错有界重读后回落 `null`）；双平台 `win32`/`linux` mock 单测并入 `test/unit/file-io-queue.test.ts`。
- **目录门面结构基线**：`scripts/data/dir-imports-baseline.json` 仅更新 `dsh-mcp-manager` 因 BUG-MCP-01 新增 `mask -> shared` 边的 3 项结构计数（`leafValueEdges 19->20`、`fileValueEdges 158->159`、`crossModuleRefs 194->195`；0 质量违规、0 环、0 未覆盖）。未夹带 `dsh-notifier` 既有陈旧计数变动（`132 -> 131` 源于历史提交 `62d5343c` 移除 `route/index.ts` 对 `shared/host-utils.js` 的引用，本次保持基线 `132` 不动）。
- **边界保持**：0 新增 `*.test.ts` 文件，`--min 121` 与红线审批面（`.github/**`、`mutation-topology.json`、`threshold-registry.json`、`dsh-mcp-manager-export-surface.json` 等）零修改；版本号保持 `0.2.13`。

## 验证

- **68/68 目标对照**（`R16-M2.1` 冻结夹具，针对最终构建产物 `lib/index.js` SHA-256 `143a1e093fd26583cf2e3219f997a4d20f8179dfb1a8d402cc396dbbf154217a`）：`68/68` 通过（`failed: 0`）。
- **#24 Windows 真盘并发锁压测（16 轮 PowerShell 只读共享锁 + 并发读）**：
  - 直接调用 `origin/main`（`374f90dc`）原版 `file-io.ts`：`renameEPERM: 16/16`、`successfulWrites: 0`、`finalFile.seq: 0`、`emptyReads: 0`、`malformedReads: 0`、`leftoverTemps: 0`。
  - 既有手写单次 `rename` 红组对照：`renameEPERM: 16/16`、`successfulWrites: 0`、`finalFile.seq: 0`。
  - 加固后 `file-io.ts`：`renameEPERM: 0`、`successfulWrites: 16/16`、`finalFile.seq: 16`、`emptyReads: 0`、`malformedReads: 0`、`leftoverTemps: 0`。
- **定向回归（Windows 隔离 `C:\Windows\Temp`）**：15 份改动/新增覆盖文件连跑 3 轮，每轮 `280/280` 通过（`exit 0`）；补充 Linux 读路径不重试用例后 `file-io-queue.test.ts` `8/8` 通过（`exit 0`）。
- **全包测试（Windows 差异说明）**：`dsh-mcp-manager` 全包在 Windows 含既有 4 文件 12 项历史 POSIX/权限断言失败（与 `origin/main` 基线及 R7 记录一致；另有 `manager-shape-ui-cache.test.ts` 偶发清理竞争 1 次，单跑 3 轮 `14/14` 通过）；完整全绿结果以本 PR 的官方 Ubuntu Linux CI 为准。
- **本机门禁（全部 `exit 0`）**：`mcp-build`、`mcp-typecheck`、`tsc -p packages/dsh-mcp-manager/test/tsconfig.json --noEmit`、`all-build`、`all-typecheck`、`contract-check`、`pack-check`、`verify-npm-layout`、`export-surface-snapshot`（零 diff）、`verify-dir-imports`（`dsh-mcp-manager` + `dsh-notifier`）、`threshold-monotonic`、`stryker:check`（`--min 121`）、`docs:check`、`format:check`、`lint`（0 error / 0 warning）、`verify:scripts-index`、`red-line-approval`（提交前后均 `OK`，`changedFiles=28`）。
- **候选单包留档（供任务 57 复用）**：`wingsky-1-dsh-mcp-manager-0.2.13.tgz`（SHA-256 `7afdf24013b704ba1736e1bb3c97c71824cf142c184aa870178c916266a16bd6`）、`lib/index.js`（`143a1e093fd26583cf2e3219f997a4d20f8179dfb1a8d402cc396dbbf154217a`）、`lib/client.js`（`0c49f2f025f8b1cfff6a37dd36c8819800d0ea36f9c8afc5d60bc6b6b9ab1c9f`）。

## 客户端改动截图证据

- [ ] 无客户端改动（未改 `src/client/**` / `lib/client.js`）
- [x] **涉及客户端改动**，已在隔离环境实测并归档截图（Draft 阶段待任务 57 禁网沙盒实机补齐 UI 截图后再转 Ready）
  - 包内路径：`packages/dsh-mcp-manager/docs/archive/<issue号>-<行为>.png`
  - 覆盖场景：双主题 / 窄屏 / 关键交互
  - 仅插件 UI 截图，不含整窗 / 本机环境 / 凭据
  - issue 评论与 PR 双向引用
