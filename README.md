# DSH Plugin Hub 研究归档 · 2026-12-27

公开脱敏存档，供研究参考。共 1152 份资料，按原 research 路径保存。校验值对应脱敏后的归档文件。历史脚本可能依赖旧环境、包含清理操作，请先审查再在隔离环境中使用。部分本地引用目标未收录。

- [上游修复状态](research/upstream-audit/2026-12-27-upstream-fix-status-audit.md) · [回迁矩阵](research/upstream-reintegration/reintegration-matrix.md)
- [R16 复核结果](research/mcp-manager/round-16/windows/r16-pr27-review-3acfb7e7/result.json) · [复现脚本](research/mcp-manager/round-16/windows/r16-pr27-review-3acfb7e7/probe.mjs) · [冻结源码](https://github.com/void-chaser/dsh-plugin-hub/commit/3acfb7e73d8b6ded1afd1d7728e31eb9d11f94dc)
- [验收报告](research/rc3-acceptance/acceptance-report.md) · [Notifier](research/notifier) · [兼容性](research/dsh-compatibility)

R16 的 PR #27 复核发现迁移可能删除另一工作区同名配置。任务 57 暂停，冻结版本未放行。

## 目录

- [dsh-compatibility](research/dsh-compatibility) · 165 份
- [mcp-manager](research/mcp-manager) · 33 份
- [notifier](research/notifier) · 574 份
- [qa-tools](research/qa-tools) · 22 份
- [rc3](research/rc3) · 1 份
- [rc3-acceptance](research/rc3-acceptance) · 350 份
- [upstream-audit](research/upstream-audit) · 3 份
- [upstream-reintegration](research/upstream-reintegration) · 4 份

保留报告、选定的研究脚本及两份结果 JSON。已过滤疑似敏感内容，部分路径、地址、字段以占位符替换。未归档原始日志、截图、用户配置、工作树、二进制制品及整套运行依赖。校验方法为在仓库根目录执行 sha256sum -c SHA256SUMS。
