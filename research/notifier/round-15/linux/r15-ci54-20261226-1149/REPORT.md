# 任务 54｜Draft PR #25 已创建，GitHub 未登记对应 CI 运行

**BLOCKED，保留 Draft。不建议转 Ready、合并或关闭 #20。** [PR #25](https://github.com/void-chaser/dsh-plugin-hub/pull/25) 创建于 2026-12-26 11:54:48（UTC+8）。截至 12:19:25 的查询，GitHub 返回 [0 个匹配运行](run.json)、[0 个检查](checks.json)。这是缺少 CI 结果，不是测试判红、门禁 exit 2 或通过。无失败变异体可供补测，补测 0/1 轮；未新增提交。已停止等待，未保留常驻任务。

## 已交付内容

- [推送](push.log) exit 0；[创建草稿](create.log) exit 0。[远端复查](final-remote.log)与 [PR 终态](pr.json)均为 `fix/notifier-history-refresh-winio` @ `db6f9384a5a9a811a6db96b22d3f24c6c917a137`，父提交及基准 `main` 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`。自有仓库 `void-chaser/dsh-plugin-hub` 内部 PR，OPEN、isDraft=true、无自动合并、未合并。正文以 `Refs #20` 开头，自动关单引用为空，[#20](https://github.com/void-chaser/dsh-plugin-hub/issues/20) [仍为 OPEN](issue-final.json)。
- [远端文件](github-files.json)与[本地文件](final-files.log)均为 `packages/dsh-notifier/**` 下 17 M（+1924 / -184），17 个 [blob](changed-blobs.json) 逐一相符。未改源码、测试、工作流及任何仓库文件。仅执行了授权推送与草稿创建，未连接 SSH、未访问 upstream 仓库、未操作任何 Issue、标签或发布，仅只读确认 #20 状态。
- [冻结比对前](before-match.json) / [后](after-match.json)：154 个源码文件、双语说明和包声明与 R15WINIO 及 53 的冻结表相同，两个 lib 文件逐字节匹配归档单包 `192efbba19b592aa5d541060eae1228de83b6a5299c322f91d9f98679bb48c2d`。Windows 16/16 是 52a、52b 的既有实机验收，非本批 Linux 结果。
- [工作树前](before-trees.json) / [后](after-trees.json)：四树 HEAD 和状态一致；main 与 PR 树干净，R14 的 95 项及 R15WINIO 的 99 项原有变更路径、状态和逐文件 SHA-256 均未变。仅 PR 树增加授权的 [origin 跟踪关系](final-branch.log)。

## 为什么停在草稿

1. [GitHub 的 PR 事件](open-event.json)记录了 `opened`。[仓库](repo-state.json)未归档、非 fork，[Actions 已启用](actions-permissions.json)，[CI 工作流](workflow.json) 为 active；[线上 main 的工作流](main-workflow.json)与[本地两端](ci-blobs.log) blob 一致，[触发条件](trigger.log)包含 `pull_request.opened`。[提交信息](head-message.log)未包含跳过标记。[临时合并提交](merge-link.json)两父正确，树与 HEAD 相同，未实际合并，[临时 SHA](merge-runs.json) 也未见运行。
2. 首次 `gh run list` 于 11:55:10 返回 [空数组](runs.json)。按仓库、工作流、PR 事件及完整 SHA 做 [20 次有界查询](STATUS.md#L76-L117)，各次成功返回空集合；截止时再次用 [gh run list](runs-final.json)、[REST](run.json)、[check suites](final-suites.json)、[check runs](checks.json) 及 PR `statusCheckRollup` 互证，全部为空。距创建约 24 分 37 秒，未超过 25 分钟上限。无 run ID，因此无法执行 `gh run view --json jobs` 或下载日志、报告和制品。[该工作流可见 PR 历史](workflow-pr-history.json)为空，[旧的手动运行](recent-actions.json)不属于本次 PR。
3. `gh pr checks` 及 `--required` 均 exit 1，原文为 [no checks reported](checks-cli.json.err) / [required 查询](required-cli.json.err)，不是任何 job 的退出码。[main 分支保护](main-required.json)和[规则集查询](required-rules.json.try1)未返回必需检查。PR 的 CLEAN 只表示合并状态，旧式提交状态接口的 [pending](legacy-status.json) 对应 0 条状态，不代表已排队。
4. 证据不足以断定 GitHub 未登记运行的根因。建议主控先在同一 PR 上核对是否延迟出现对应 SHA 的运行；仍无运行则排查仓库 Actions 对 `pull_request` 事件的处理，再单独裁决是否授权重触发。未改标签、未关开 PR、未空推或手动 dispatch；`ci.yml:494` 要求 `github.event_name == 'pull_request'`，手动运行不能替代十段变异。

## 官方 CI 检查与 job 表

GitHub 实际登记的 job、check 数均为 0，下表是待验项目，不把未创建的 job 写成 skipped。无 job URL、起止时间、耗时或退出码。无可摘录的失败日志。

|待验项目|本批官方结果|耗时 / URL|
|---|---|---|
|changes：global=false、仅 dsh-notifier、hasMutations=true|未验证，不借用 53 本地预判|—|
|red-line-approval|未验证|—|
|build-test：构建、Notifier 全量测试、typecheck|未验证|—|
|Windows 原 9 项在 Ubuntu 的表现：D-Bus 6、临时音频 2、升级权限 1|[逐项未测](linux-unverified.json)，不能声称 0 失败|—|
|verify-dir-imports、contract、pack:check、verify:npmlayout、lint 及其余静态闸|未验证|—|
|mutation-gate、mutation-verdict、repo-gate|未验证|—|
|coverage、upstream-warn 等其余工作流项|无运行，连跳过状态也不存在|—|

## Stryker

[机读明细](mutation-summary.json)。0/10 段有结果。下表横线均为无数据（null），不是 0 分或 0 个存活体。covered 分母为 killed + timeout + survived，分子为 killed + timeout；聚合需按源码位置、变异算子及替换内容去重。没有报告，无法比较 PR 阈值 60%、历史锚点 92.27% 或 1 个百分点回落线 91.27%。client 既有范围仅匹配 `.ts`，不含 `index.tsx`。

|段|killed|timeout|survived|noCoverage|covered %|
|---|---:|---:|---:|---:|---:|
|api|—|—|—|—|—|
|channels|—|—|—|—|—|
|client|—|—|—|—|—|
|config|—|—|—|—|—|
|events|—|—|—|—|—|
|pipeline|—|—|—|—|—|
|sdk|—|—|—|—|—|
|shared|—|—|—|—|—|
|stores|—|—|—|—|—|
|upgrade|—|—|—|—|—|
|聚合|—|—|—|—|—|

## 执行记录

[逐步命令与退出码](STATUS.md)。本地采证器首次把两份 lib 列入非测试文件集合、未在预期集合列出，导致检查器 exit 1；拆分源码与单包产物后推送前和结束时均通过。Git 配置查询 exit 1 指无匹配覆盖项。三个只读调用出现[引用超时](existing-heads.json.err)、[PR 元数据超时](pull-state.json.err)及[规则 API EOF](required-rules.json.err)，复查分别得[空引用](head-check.json)、[草稿元数据](pull-live.json)、[空必需规则](required-rules.json.try1)，均非认证异常。采证器正常退出只证明记录完成，不代表官方 CI 通过。
