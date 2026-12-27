Refs #20

## 说明

全局测试通知返回后，实际投递可能还在进行。设置页现在会自动跟进历史和渠道状态，无需切换页面或手动刷新。修复 Windows NTFS 上读写竞争导致临时文件 `rename` 遇到 `EPERM` 而丢失历史的问题，避免把非 `ENOENT` 的读取故障当作空历史而截断旧记录。同步修正 Windows 提示音文件名回退，声明最低宿主版本 `engines.dsh >=0.3.0-rc.3`。

## 改动

仅修改 `packages/dsh-notifier/**` 下的 17 个文件，不改 `scripts/**`、工作流、变异配置或其他包。MCP Manager 同构的 `file-io.ts` 风险由 #24 单独跟踪，Windows 本地既有测试差异见 #14。

- `src/client/index.tsx`：自动刷新、请求恢复和生命周期管理。
- `src/server/shared/file-io.ts`、`src/server/stores/impl/history/index.ts`：仅对 Windows 特定临时锁错误做有界重试，区分历史文件缺失与读取故障。
- `src/shared/tones.ts`、`package.json`、`README.md`、`README.en.md`：提示音回退、宿主要求和中英文说明。
- `test/bundle/capabilities.test.ts`、`test/client-dom/apply-lifecycle.test.ts`、`test/client-dom/status.test.ts`、`test/client-helpers.ts`：能力、状态和生命周期回归。
- `test/unit/channels/system-send.test.ts`、`test/unit/channels/system-test-support.ts`、`test/unit/channels/system.test.ts`、`test/unit/shared/paths.test.ts`：系统通知与路径回归。
- `test/unit/shared/file-io-concurrency.test.ts`、`test/unit/stores/history.test.ts`：真盘并发、跨平台错误分支、退避边界及防截断。

## 验证

- 禁网 Windows Sandbox，DSH `0.3.0-rc.5` + Edge，同一冻结包 `R15WINIO`（SHA-256 `192efbba19b592aa5d541060eae1228de83b6a5299c322f91d9f98679bb48c2d`）通过 16/16 业务验收：52a 非 MULTI 11/11，52b MULTI 5/5。真实桌面弹窗、实听、真实公网外投 `EXCL-01..03` 为人工项，另见 #8。分支与冻结候选的 154 份源码、两份说明、包声明和两端构建产物逐字节一致，另补强两份平台模拟单测。
- 本地 Windows：构建、类型检查、lint、格式、客户端契约、打包和布局检查通过。全包 1769 通过、9 项既有 POSIX 假设相关失败、11 跳过；目录门禁有 15 项 Windows 路径差异。并发真盘快照曾有一次缺行，最终定向连续 10 轮未复现，保留风险跟踪。未宣称本地全仓 `pnpm gate:pr` 通过。
- 本 Draft PR 用于运行官方 GitHub Actions `ubuntu-latest` 的 Notifier 全量单测、类型与静态检查、产物闸、红线审批及 10 段 Stryker 变异。`stryker.conf.d/dsh-notifier-client.json` 沿用既有 `*.ts` 范围，不覆盖 `index.tsx`。待 CI 与维护者复核后再决定合并和关单。

### 客户端改动截图证据（勾选式）

- [ ] 不涉及客户端改动。
- [ ] 涉及客户端改动，按模板将截图入库并与 Issue 双向引用。

本次涉及客户端改动。隔离实测截图仅归档在本地维护工作区 `r15-winio-52a` / `r15-winio-52b`，未入包、未上传，未声明模板所列双主题和窄屏覆盖。
