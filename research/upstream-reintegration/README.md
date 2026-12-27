# 上游回迁审计

本目录记录 `void-chaser/dsh-plugin-hub` 当前自有仓库与作者上游
`wingsky-1/dsh-plugin-hub` 的只读对比、CI 分层建议和回迁矩阵。

## 本轮边界

- 审计基线是本地 `main/` 中的两个远端引用，不执行 push、merge、release、Issue/PR 修改或远端发布。
- 不修改产品代码、测试代码、发布配置或 lockfile。本轮只新增研究文档并更新项目交接档。
- `origin/main` 代表自有仓库当前主线，`upstream/main` 代表作者上游当前抓取到的主线。
- 任务 56B 的 P1 修补仍是进入任务 57 之前的阻断条件。

## 导航

- [audit-report.md](audit-report.md) 记录差异规模、版本与关键提交、R16 阻断项和总体判断。
- [ci-mapping.md](ci-mapping.md) 将上游 CI 架构映射到当前维护阶段和业务安全判据。
- [reintegration-matrix.md](reintegration-matrix.md) 按包、层和主题列出吸收、适配、保留、阻断和暂缓决策。

## 当前结论

作者上游已经重新活跃，且包含大规模 CI、测试债务、质量棘轮、RC5 兼容和多个插件改进。双方差异不能按一次性分支合并处理。推荐以 `upstream/main` 为新的集成基线，先吸收可验证的基础设施改进，再逐主题重放自有业务修复和安全测试。

自有仓库中最需要保留的是 Notifier 和相关共享层的 Windows 文件 I/O 保护、真盘证据、配置归属和导入矩阵。上游的 CI 重建值得吸收，但必须保留配置迁移、原对象删除、会话身份和 Windows 真盘等业务安全门禁。

## 当前状态

| 项目 | 状态 |
| --- | --- |
| 自有 `origin/main` | `374f90dc0a09f9680cc767501ac53ccc7acfb74f` |
| 作者 `upstream/main` | `d2107796f65fff4b039f3ef68f508aeaad3ccddc` |
| merge-base | `fb6383ad310d1ec9caa44abb7f72ab9ea80226a8` |
| 差异规模 | 654 files changed, 17,188 insertions, 89,826 deletions |
| PR #27 | Draft，保持不变 |
| 任务 57 | 暂停 |
| 发行 | NO-GO |
| 下一阻断步骤 | 任务 56B，修复跨工作区误删并补齐验收缺口 |
