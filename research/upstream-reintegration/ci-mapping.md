# CI 分层与迁移映射

## 1. 目标

当前问题不是单纯减少测试数量，而是让 CI 在不同成本层级上守住不同风险。上游已经提供了新的计划器、运行器、静态检查、质量棘轮和发布工作流。本文件把这些能力映射到当前 Hub 的维护阶段，并保留用户数据安全相关判据。

## 2. 上游现有结构

上游当前包含以下主要入口：

- `.github/workflows/ci.yml`
- `.github/workflows/quality.yml`
- `.github/workflows/release.yml`
- `ci/manifest.mjs`
- `ci/plan.mjs`
- `ci/runner.mjs`
- `ci/checks/*`
- `ci/test/*`
- `ci/policy.json`
- `ci/quality.mjs`

工作流大致分为 `plan`、`package`、`static`、`gate`、`quality` 和 `release`。计划器按受影响包、共享依赖和文件分类选择任务，并区分 `PASS`、`FAIL` 和 `GATE-FAULT`。

## 3. 推荐四层门禁

| 层级 | 触发 | 任务 | 目标 |
| --- | --- | --- | --- |
| PR 快速层 | 每个 PR、草稿 PR 可手动 | format、lint、typecheck、manifest/plan 自测、受影响包最小单测、静态导出面、文档检查 | 快速反馈接线和明显回归 |
| 受影响包行为层 | PR 文件命中包或共享层 | changed package unit、integration、client-dom、contract、pack check、共享依赖传播 | 证明本次变更对应的行为和制品边界 |
| 主干全仓层 | main push、合并前 | 五包构建、全量行为测试、aggregate contract、目录导入、制品布局、全仓脚本检查 | 防止局部绿而全仓不兼容 |
| 夜间质量和安全层 | schedule、候选验收 | coverage、Stryker、threshold ratchet、Windows 真盘、配置归属、迁移、真实导入矩阵 | 发现低频、跨环境和用户数据风险 |

发布候选还要增加固定版本和 lockfile、`npm pack`、双入口安装、五包聚合、制品 hash、升级/回退、release dry-run 和最小权限检查。

## 4. 业务安全判据的位置

配置归属、原对象删除、会话身份、迁移目标和 Windows 真盘不能只放在夜间层。建议把最小版本放进受影响包行为层，完整隔离矩阵放进主干或候选层。

| 判据 | PR 快速层 | 受影响包行为层 | 主干全仓层 | 夜间/候选 |
| --- | --- | --- | --- | --- |
| A/B 同名 MCP 服务隔离 | 最小单测 | 真实服务迁移回归 | 全包聚合回归 | 多轮真盘和失败注入 |
| 原对象删除和目标对象新增 | 断言核心返回值 | 断言真实存储 | 检查跨包契约 | 归档落盘和 hash |
| 会话失效 fail-closed | 单一错误身份 | 首次错误和不同错误对象 | 宿主集成 | 失效时序压力 |
| Windows 文件 I/O | mock 级快速检查 | 受影响包回归 | Windows runner | 真盘竞争、权限和重试边界 |
| 导入矩阵和双 lib | 计划器自测 | pack check | 全包目录导入 | 真实安装闭包 |

## 5. 旧门禁到上游结构的映射

| 当前自有门禁或证据 | 上游对应能力 | 迁移动作 | 备注 |
| --- | --- | --- | --- |
| Windows 门禁工具链 | `ci/manifest.mjs`、`ci/plan.mjs`、`ci/runner.mjs`、`ci/checks/*` | 适配入口和报告格式 | 不能因为计划器存在就删除 Windows 业务夹具 |
| 聚合 Verify 激活 | `aggregate` check、workflow `gate` | 重映射 job 依赖 | 保留五包共存和 Verify 激活断言 |
| `verify-dir-imports` | `export-surface`、`package-artifacts`、目录导入脚本 | 合并为可选择任务 | 仍需验证实际包布局和双入口 |
| `pack:check`、npm layout | `package-artifacts` | 直接吸收后补自有包矩阵 | 不能只检查 tarball 存在 |
| 文档、脚本索引检查 | `docs`、`source-rules` | 直接吸收并补当前文档索引 | 当前交接链接需保留 |
| Stryker 和覆盖率 | `ci/quality.mjs`、`ci/policy.json` | 吸收质量棘轮 | 业务安全回归不由分数替代 |
| release 权限守卫 | `release-workflow.test.mjs`、release workflow | 直接吸收并核对发布目标 | 不在本轮恢复发布 |
| Notifier Windows 真盘 | 上游没有等价证据 | 保留为独立安全任务 | 不能降为普通 POSIX 单测 |
| MCP 迁移和归属矩阵 | 上游契约/集成测试 | 新增到行为层和候选层 | 任务 56B 完成前为阻断项 |

## 6. 迁移顺序

1. 先把 `manifest`、`plan`、`runner` 和检查器作为 CI 基础设施候选审查，不改变业务代码。
2. 为每个旧门禁建立一条“旧命令、上游入口、输出判据、缺口”的映射，确认不是只改了 job 名称。
3. 把配置归属、迁移删除、会话身份和 Windows 真盘加入受影响包行为层的最小集合。
4. 在 main 全仓层重跑五包聚合和制品布局。
5. 在夜间和候选层运行 Stryker、导入矩阵、真盘压力和升级/回退。
6. 发布工作流只在第四阶段且所有包进入 `main` 后再启用实际发布。

## 7. 不能接受的瘦身方式

- 用测试总数减少证明 CI 改善。
- 用变异分数达到阈值替代原对象删除、配置归属和会话身份断言。
- 把 Windows 真盘问题改成只跑 Linux 或 mock。
- 把 `GATE-FAULT` 当作业务 `PASS`。
- 因为上游已有同名测试就删除自有回归，除非逐项核对输入、存储、失败行为和输出判据。

