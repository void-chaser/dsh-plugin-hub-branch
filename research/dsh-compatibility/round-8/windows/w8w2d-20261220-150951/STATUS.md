# W2-D 执行状态

- RUN：`w8w2d-20261220-150951`（Windows 原生，单 Agent 串行）。
- 工作树：`WORKSPACE/dsh-plugin-hub\worktrees\w8-w2d-20261220-150951`，detached HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，本轮独占。
- 当前阶段：D1，复原源码对照并定位根因。
- 已完成：读本轮提示词、工作空间/仓库规则、W2-B/C issues/results/matrix/candidate-list；四份历史补丁 SHA-256 与冻结值一致；在新工作树依次应用 P→A→A2→B 均 exit 0；独立临时索引树 `8db38dc3f1f0fd2480db222101d95cd678a2a202`，60 文件 +2228/-136，含 8 个新增。
- 证据：`logs/reconstruct.log`、`audit/composite-numstat.txt`、`audit/composite-files.txt`。
- 修改：仅新建独立工作树与本运行目录；尚未修改源码或重新生成文件。
- 断点/下一步：审查 `aggregate.ts`、`pack-check.ts`、聚合清单与 Verify 独立清单；补充环境与初始失败证据。
- 停止条件：红线、证据冲突或需扩大授权时交回主控；W2-D 完成后立即停止，不提交、不推送、不发布。
