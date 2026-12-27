# R7 Windows MCP 2x2：顶层摘要、结论与局限

正式结果（2026-12-18）来自 WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-mcp，HEAD 952447f9eda5ad6f388d12484fc1238dfe413d06（44 个改动项），只跑 MCP 三个 shape 测试，共 20 用例。只写 RUN\mcp 与 RUN\temp\mcp-*，未改源码、未提交。

## 结论

- 共享 DSH_HOME + 多文件并行（A）两次失败/6 次；共享+串行（B）、每文件独立 DSH_HOME+并行（C）、独立+串行（D）各 0/6。总 24 run（每块 3 次/组 × 2 块），480 测试实例中 478 通过、2 失败，均为 A。
- A-3：smoke-config-post-shape.test.ts > config POST 经 apply 注入 settings：update 保留 this 不再 400（回归 #125），0.2.8，EPERM rename，tmpPid 50512，经 ...\temp\mcp-2x2-clean\A-3\home\@wingsky-1\dsh-mcp-manager\version...tmp -> ...\version。
- A-5：smoke-apply-shape.test.ts > enabled:false 不注册路由/提示词，0.2.5，EPERM rename，tmpPid 28796，目标 ...\temp\mcp-2x2-clean-rep2\A-5\home\@wingsky-1\dsh-mcp-manager\version。
- 两个失败都是 errno -4048、syscall rename。两次都是多个 worker 进程同时活着且对应两个测试套件实际重叠（A-3 51.009ms，A-5 52.955ms）；A 的三个 worker 寿命每 run 都三重叠加，但实际三测试套件同时活跃只见于 C-5/C-6（均通过）。A 的套件峰为 2，不应夸大为三个测试体全程并跑。
- 归因：更支持夹具把跨文件可写的 DSH_HOME 共用同时又文件并行造成的 Windows 目录/目标文件争用；不能仅据此断言普遍产品缺陷。writeFileAtomic 仅进程内 Map 串行化，无跨进程锁；本轮独立 DSH_HOME 的 12 run 零失败。若产品承诺多进程同写同一 DSH_HOME，再另立产品侧问题。

## 摘要数字

| 组 | 因子 | 失败 run/6 | 测试通过/失败 | exit codes | DSH_HOME 数/run | worker 寿命峰 | 套件峰 |
|---|---|---:|---|---|---|---|---|
| A | 共享+并行 | 2/6 | 118/2 | 0,0,1,0,1,0 | 1 | 3 | 2 |
| B | 共享+串行 | 0/6 | 120/0 | 全0 | 1 | 1 | 1 |
| C | 每文件独立+并行 | 0/6 | 120/0 | 全0 | 3 | 3 | 2,2,2,2,3,3 |
| D | 每文件独立+串行 | 0/6 | 120/0 | 全0 | 3 | 1 | 1 |

每组最低要求（先做3次）已由第1块满足（A 1/3 失败，B/C/D 0/3），复本块再各3次（A 1/3，其余0/3）；没有缺必需样本。样本量仍小，不能由 0/6 推出零风险；C/D 未失败，故本轮没有独立环境仍失败的最小复现。

## 局限和必须排除的试验

- 只依据 polling=false 的两个干净正式块（data/results.json 与 data-rep2/results.json，合并为顶层 results.json）。正式 run 不使用实时轮询热目录，只在 setup/teardown 记录、运行结束后读 Vitest JSON 报告；时间峰值来自这些区间，非测试体精确逐毫秒。
- attempt1 用了每约8ms 的 fs 读取轮询，结果 A 3/3、B 2/3、C 0/3、D 2/3 失败（7 run）。这些真实失败只保存在 data-attempt1-polled 与 logs/attempt1-polled，是观测污染/方法学教训，不计入 n=6，更不能当产品缺陷证据。polling 关闭的 n=1 trial B-1、D-1 均 20/20，通过后才有两个正式块；trial 也不计入 n。
- probe-1..4 是 n=1 辅助 pilot，不计正式样本；probe-4 追踪预载只是辅助，显示两 OS PID 对同一 version 的 rename 交叉，但追踪有开销。详见 matrix.md。
- 仅单机 Windows、相同补丁与三文件，不外推其它平台/整套 UI/其它 MCP 失败；未修改断言或跳过测试；未覆盖 HOME/USERPROFILE，但 DSH_HOME/TEMP/TMP/TMPDIR/DSH_AGENTS_HOME 均按 run 实测隔离、祖先无 .git/.dsh/.mcp.json，GH_TOKEN/GITHUB_TOKEN 长度均0，用户 profile mtime 前后不变，git 前后一致。

## 建议

最小测试隔离修法：在测试夹具/setup 中按测试文件（或按测试）创建独立临时 DSH_HOME，并在 import 产品模块前设置、afterAll 清理。临时缓解可在包测试里关闭文件并行（--maxWorkers=1 或 fileParallelism=false），但不如隔离根治；不要削弱断言或加 retry 掩盖。主控整合源码；本子代理未改。详见 matrix.md 第6节。

## 文件

- matrix.md：四格、24 run 的 exit/PID/重叠/耗时、失败原文、归因、局限、修法。
- commands.md：环境、安装构建、两个正式块编排命令、24 条实际 Vitest 命令及 exit。
- results.json：data/combined-summary.json 的顶层副本（正式合并数据，含每 run 套件跨度和重叠）。
- data/results.json（第1块 A-1..D-3）；data-rep2/results.json（复本 A-4..D-6）；data/evidence；data/reports；data-rep2/reports；logs；data/aux-probes。
logs/install.log 与 logs/build-mcp-manager.log 记 exit 0；首次安装/构建均成功。