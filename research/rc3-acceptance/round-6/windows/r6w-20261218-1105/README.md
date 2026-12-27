# 第六轮 Windows 专项修复与定向回归

- 日期：2026-12-18（Asia/Shanghai）
- RUN：`WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105`
- 任务：[handoff/05-windows.md](../../../../../handoff/05-windows.md)
- 范围：仅 Windows。未进入 lab-host、Linux、WSL 或 Docker 的工作环境，也未改动其他对话的 handoff 记录。

## 结论

本轮在独立工作树中产出 A（工程门禁与公共工具链）和 B（Provider Usage 特殊键）两个**相对原 34 文件候选**的增量补丁。两个补丁均未提交、未推送、未发布、未合并，正式 main 与候选基线均未改动。

| 任务 | 结果 | 证据摘要 |
|---|---|---|
| A.1 Windows mock 隔离 | **BLOCKED** | `observe-workflow-exec.test.ts` 与 `orphan-baseline.test.ts` 的 gh 桩依赖 `D:/...:...` 路径与 sh/bash，Windows 上不能保证隔离；加了 gh guard 探针证明会发生真实 gh 首次调用，本轮未修夹具、未跑这两类测试（[隔离记录](logs/A-01-gh-isolation.md)）。 |
| A.2 Windows pnpm 启动 | **已修** | 新增共享 pnpm CLI 解析供 local-gate 和 verify:npmlayout 复用；参数数组、无 shell 拼接、保留 cwd/env/输出/子进程退出码与 exit 2 语义。定向单测与实机跑通。 |
| A.3 目录导入路径判据 | **已修** | 相对路径先归一为 `/`，client 仅认精确 `client/` 子树；硬/软判据与基线未放宽。 |
| A.4 构建后实跑 | **部分通过，有真实阻塞** | pack:check、verify:npmlayout（pnpm run 与直接 node）、dir-imports 硬两包和 provider-usage 软判均 exit 0；local-gate --tier changed 从 exit 2 推进到真实执行，但第 2 步 dsh-mcp-manager 的既有 Windows 测试 15 项失败，最终 exit 1，后续 39 步 fail-fast 未跑，不能称整套门禁通过。 |
| B. USG-BUG-01 | **已修并定向验证** | 入口拒收 Object.prototype 自有键 provider，snapshot/状态字典改用无原型对象，旧状态中的自有 `__proto__` 安全保留不删。unit 8/8、integration 3/3，包 typecheck/build、provider scope contract、真实 rc.3 隔离宿主的新增/拒绝/刷新/重启回读通过；全包仍有 7 个未改测试的 Windows 失败。 |

## 工作树与候选基线

- 原候选：正式 main `952447f9eda5ad6f388d12484fc1238dfe413d06` + [rc3-stabilization.patch](../../../stabilization/rc3-stabilization.patch) 的 34 个文件（`+253/-73`，SHA-256 `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F`）。两工作树的 staged index 都保持这个候选，未改动。
- 槽 A：`WORKSPACE/dsh-plugin-hub\worktrees\r6-windows-gate`，分支 `fix/windows-gate-r6`，HEAD `952447f9`；相对候选增量 10 文件 `+694/-14`（6 个修改、4 个新增）。
- 槽 B：`WORKSPACE/dsh-plugin-hub\worktrees\r6-windows-provider`，分支 `fix/provider-usage-reserved-r6`，HEAD `952447f9`；相对候选增量 8 文件 `+717/-12`（6 个修改、2 个新增测试）。
- 两槽的增量在 index 之外（main+候选为 staged；本轮增量是 unstaged/untracked），没有做提交、分支切换、发布或对 main 的写操作。

## 增量补丁

| 补丁 | 相对候选 | 字节 / 换行 | SHA-256 |
|---|---|---:|---|
| [A-windows-gate.patch](patches/A-windows-gate.patch) | 10 文件 +694/-14 | 39763；LF 857，CRLF 0 | `187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF` |
| [B-provider-usage-usg-bug-01.patch](patches/B-provider-usage-usg-bug-01.patch) | 8 文件 +717/-12 | 39644；LF 853，CRLF 0 | `41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791` |

- 补丁的生成使用候选 index 的副本（`RUN/temp/a-patch-index`、`b-patch-index`）和临时 `git add -N`，没有改工作树 index；新增文件已包含在补丁中。
- 从候选树 `3694560e4ca6b7852d0c4ee5fe388d487d532f92` 导出的干净快照上：A 单独 `git apply --check`/apply 均 0，10 文件哈希逐一相同；B 单独同样 0，8 文件逐一相同；**先 A 后 B** 连续 check/apply 均 0，两批文件哈希对比 `DIFF_COUNT=0`。见 [A-61](logs/A-61-patch-clean-apply.log)、[B-61](logs/B-61-patch-clean-apply.log)、[AB-01](logs/AB-01-combined-apply.log)。
- 哈希清单见 [patches/SHA256SUMS.txt](patches/SHA256SUMS.txt)。注意：`A-60-patch-create.log` 末行是首次 CRLF 草稿的旧 Hash，已被最终 LF 产物替代；最终值以 [A-62](logs/A-62-final-hash.log) 与 A-61/AB-01 为准。
- 应用顺序（在候选工作树或干净候选副本；不要应用到正式 main）：

  ```sh
  git apply --check patches/A-windows-gate.patch && git apply patches/A-windows-gate.patch
  git apply --check patches/B-provider-usage-usg-bug-01.patch && git apply patches/B-provider-usage-usg-bug-01.patch
  # 回退：先 B 后 A（逆序）
  git apply -R patches/B-provider-usage-usg-bug-01.patch
  git apply -R patches/A-windows-gate.patch
  ```

  两个补丁修改的文件互不重叠，但按上面的顺序在干净候选上做了联合验证。

## 核心结果与证据入口

- 完整命令、exit code 与测试计数见 [results.md](results.md)；剩余事项与边界见 [issues.md](issues.md)。
- 子代理原始工作记录：[A-report.md](logs/A-report.md)（gate 槽）、[B-report.md](logs/B-report.md)（provider 槽）。主控复核的定向重跑以 `A-50` 至 `A-53`、`B-lead-*` 为准。
- A 关键验证：`A-50`（四份定向脚本测试，exit 0，44 tests / 43 pass / 1 skip）、`A-51`（typecheck:scripts 0）、`A-52`（lint 0，1014 文件）、`A-53`（verify:scripts-index 0）、`A-42`（pack:check 0）、`A-43`/`A-44`（verify:npmlayout 两入口 0）、`A-45`/`A-46`（dir-imports 硬两包/软 provider-usage 0）、`A-47`（local-gate exit 1，非 exit 2）。
- B 关键验证：`B-lead-rerun-unit.log`（8/8，exit 0）、`B-lead-rerun-integration.log`（3/3，exit 0）、`B-lead-typecheck.log`（0）、`B-lead-build.log`（0，`lib/index.js` SHA-256 `C5EB1A62D24FF601D2B498290824FC906AFB068829A1FD86A91F1FE86D8D7BF4`）、`B-lead-lint.log`（0，1012 文件）、`B-lead-contract-provider.log`（provider scope 0）。完整汇总在 `B-lead-rerun-summary.log`。
- B 真实宿主：`B-host-verify-1.log`（正常 add、坏 provider 422 且状态字节不变、select 400、stats 200、新映射落盘），`B-host-verify-2-seed.log` / `B-host-verify-2.log`（注入旧 own `__proto__` 后同 DSH_HOME 重启、回读保留、正常 clear/restore 往返）。使用 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js` 的 DSH 0.3.0-rc.3 隔离实例，未使用日常 dsh.cmd/profile，无网络和真实凭据；自建实例已停止并确认无残留进程/端口。
- 敏感资料：`B-host-dsh-run1.log`、`B-host-dsh-run2.log`、`B-host-probe-1.log` 中本轮隔离实例的临时 token/cookie 已在本地脱敏（[SANITIZE-01.log](logs/SANITIZE-01.log)），请勿从原始会话或外部转述中恢复。未写入任何真实凭据。
- 收尾自检：[WIN-FINAL-01-checks.log](logs/WIN-FINAL-01-checks.log)（脚本 [final-checks.ps1](scripts/final-checks.ps1)）记录 main 干净、两槽 HEAD/index tree 未变、diff 仅预期 A/B 文件、反向 apply check 均 0、补丁哈希一致、本轮 node/Edge 进程与 11787/4140/9333 监听均 0；[WIN-FINAL-02-doc-jobs.log](logs/WIN-FINAL-02-doc-jobs.log) 记录三份报告本地链接全存在、无运行中 job。

## 本轮未做 / 未验证

- 未修 A.1 的 gh 桩夹具，未运行 `observe-workflow-exec`、`orphan-baseline` 的依赖 gh 组测试；未跑全量 `test:scripts`。
- `local-gate --tier changed` 首实失败后的 39 步未跑；没有宣称整套 gate:changed 或全量 gate 通过。继续修复会让范围扩到 manager 既有 Windows 测试，需要另立任务决定。
- 未修 `gate-wiring` 3 个既有路径归一化失败、未动发布脚本 `collect-tgz-evidence.mjs` 的裸 pnpm 调用（只静态记录）。
- B 全包测试仍 exit 1（7 个未改测试的 Windows 失败）；没有完成干净基线全包对照（pnpm 拒绝对 junction 的 `ERR_P[redacted]`），只对 hotreload 做了干净候选单测同红对照。
- 未做任何提交、推送、发布、合并；未改 main、其他平台或旧证据树。下一步与优先级见 [issues.md](issues.md)。
