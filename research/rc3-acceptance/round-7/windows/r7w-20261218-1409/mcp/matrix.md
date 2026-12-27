# 第七轮 Windows MCP 三夹具 2x2 因果对照

正式结果目录：WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409\mcp
日期：2026-12-18（UTC 06:28:26–06:31:50；本地约 14:28–14:31）。工作树：WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-mcp，detached HEAD 952447f9eda5ad6f388d12484fc1238dfe413d06；开始/结束均为 44 个 status 项，statusSha256 与 diffSha256 一致。只在本工作树安装/构建并运行 Vitest，未改产品/测试源码，未切分支、提交、推送、合并。

## 0. 正式结论与 2x2 摘要

正式样本只计两个完整、预先分开的干净块（每块每组 3 次，polling 关闭，n=6/组）：第 1 块 A-1..D-3 存在 data/results.json，独立复本块 A-4..D-6 存在 data-rep2/results.json；两份合并为 data/combined-summary.json 与顶层 results.json。每个复本都是全新 runRoot，24 次逐个执行（没有跨 run 同时运行）；同一批三个测试文件、同样 20 个用例、同样命令形态。

| 组 | 因子 | 第1块 3 次运行失败 | 复本块 3 次运行失败 | 合计运行失败/次 | exit code | 测试通过/失败 | EPERM | DSH_HOME 数/run | worker 寿命峰 | 套件跨度峰 |
|---|---|---:|---:|---:|---|---|---|---:|---:|---|
| A | 共享 + 并行 | 1/3（A-3） | 1/3（A-5） | 2/6（33.3%） | 0,0,1,0,1,0 | 118/2（总120） | 2 | 1 | 3,3,3,3,3,3 | 2,2,2,2,2,2 |
| B | 共享 + 串行 | 0/3 | 0/3 | 0/6 | 全 0 | 120/0 | 0 | 1 | 1,1,1,1,1,1 | 1,1,1,1,1,1 |
| C | 每文件独立 + 并行 | 0/3 | 0/3 | 0/6 | 全 0 | 120/0 | 0 | 3 | 3,3,3,3,3,3 | 2,2,2,2,3,3 |
| D | 每文件独立 + 串行 | 0/3 | 0/3 | 0/6 | 全 0 | 120/0 | 0 | 3 | 1,1,1,1,1,1 | 1,1,1,1,1,1 |

合计 24 run、480 个测试实例，478 通过、2 失败；2 个失败都恰好在 A（共享 + 并行）。B/C/D 各 6/6 run、120/120 测试实例通过。两个失败都是同一机制：某个 worker 在升级链中间步骤回写 DSH_HOME 下的 version 文件，rename(tmp, version) 在 Windows 返 errno -4048 / EPERM。

判断（限于本轮证据）：支持“测试夹具把跨文件可写的 DSH_HOME 共用，又让多个 Vitest worker 进程并行，产生 Windows 目标文件 rename 争用”的夹具隔离缺陷；不支持直接把它上升为普遍产品缺陷。去掉共享（C）或去掉文件并行（B/D）在本样本中均为 0/6；仅在共享 + 并行（A）出现 2/6。代码层面 writeFileAtomic 的写链是进程内 Map，没有跨进程锁，两个进程各自生成 tmp 后改同一个 version，符合此机制。若产品需要支持多个进程同时写同一 DSH_HOME，可另立产品侧跨进程容错问题；本轮不推断到该范围之外。

样本限制：n=6/组、A 仅 2 次失败，频率估计很不确定，不能从 0/6 说风险为零；本次样本对最低任务要求（每组先 3 次）已齐。没有 C/D 失败，因此不存在“独立环境仍失败”的本轮最小复现。

## 1. 任务材料、构建与方法

- 按任务先读 WORKSPACE/dsh-plugin-hub\AGENTS.md、WORKSPACE/dsh-plugin-hub\main\AGENTS.md、WORKSPACE/dsh-plugin-hub\handoff\README.md 与 handoff\06-windows.md 第 3 节，以及包级 AGENTS。
- 在 dot-source 脚本 env.ps1 -Slot mcp 后，于工作树执行 pnpm install --frozen-lockfile；logs/install.log 末尾 [harness] INSTALL_EXIT_CODE=0（pnpm install 实际 exit 0）。随后包构建（scope 2 个 workspace projects）退出 0，logs/build-mcp-manager.log 末尾 BUILD_EXIT_CODE=0；否则 e2e 导入的 lib/index.js 不反映已应用补丁。
- Vitest 为 v4.1.11。测试命令由每 run 的 harness 直接调用：pnpm --filter @wingsky-1/dsh-mcp-manager exec vitest run --root ../.. --config <RUN>\mcp\harness\vitest.harness.config.mjs <三个相对文件路径>，再追加 --maxWorkers=3（并行）或 --maxWorkers=1 --no-file-parallelism（串行）及 --reporter=verbose --reporter=json --outputFile.json=<dataset>\reports\<ID>.json。逐次完整命令见 commands.md / data*/results.json 的 runs[].command。
- 正式 24 次没有实时轮询热文件。各测试 setup/teardown 只在 mcp\harness 的记录文件中写 start/end 环境证据；Vitest JSON report 另给 testResults[].startTime/endTime。硬证据与时间均来自运行后落盘文件，非从进度条猜测。
- 运行级别隔离：TB1=WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409\temp\mcp-2x2-clean（第 1 块），TB2=...\temp\mcp-2x2-clean-rep2（复本块）。每次 runRoot = TB\<ID>；每次新的 DSH_HOME、DSH_AGENTS_HOME=<runRoot>\agents、TEMP=TMP=TMPDIR=<runRoot>\tmp。所有 run 的环境记录、runRoot 祖先 marker 检查为空，pathContainmentOk=true，expected home 逐文件匹配。
- DSH_HOME 实际值：A/B 三个文件均 <runRoot>\home；C/D 在 setupFiles 于测试模块 import 前逐文件指定 <runRoot>\homes\<S|C|L>，非测试子进程初始值为未分配哨兵目录（unassigned），unassignedEntries=0。每文件实测 DSH_HOME/DSH_AGENTS_HOME/TEMP 见 data/evidence/<ID>/files/<fileId>.{start,end}.json。
- 祖先不含 .git/.dsh/.mcp.json：对 TB1/TB2 及其 runRoot 的祖先 markerHits 均为空。GH_TOKEN 和 GITHUB_TOKEN 子进程均显式置空，每个 file env 记录长度均为 0。真实用户 profile 探针 size/mtime 前后相同，realProfileChangedDuringRun=false；没有覆盖 HOME/USERPROFILE，但 dshHome() 优先读取非空 DSH_HOME，且实际写入与 gateFiles 均包含在 runRoot 内。
- 测试源码只看三个文件：无外网请求；只有合成 http://localhost:3080 origin、https://mcp.example.test host/origin 等 fake 输入，存储用 os.tmpdir()/mkdtempSync，无真实凭据。未额外做断网隔离，不能对第三方运行库保证绝对零网络；但无源码路径要求真实 token 或访问生产。
- 无其他 worktree 进程被使用或清理；仅本 harness 启动的 vitest 子进程。

## 2. 三个测试的完整名称、worker 方式与最终写入路径

### 2.1 文件、用例数与执行方式

| 短名 | 工作树文件 | 用例数 | 报告/证据 |
|---|---|---:|---|
| S | packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts | 3 | S/C 为 e2e；L 为 integration |
| C | packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts | 1 | 同上 |
| L | packages/dsh-mcp-manager/test/integration/apply-listeners-shape.test.ts | 16 | 动态 import ../../src/index.ts |

完整测试名（报告/verbose 日志中的题目）：
- S1: packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts > enabled:false 不注册路由/提示词
- S2: packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts > 默认配置注册路由与提示词（空存储不连接）
- S3: packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts > #767 S1-5b：apply 恒注册中间层工具（与配置键无关）
- C1: packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts > config POST 经 apply 注入 settings：update 保留 this 不再 400（回归 #125）
- L（嵌套 describe > it）：
  - apply 的 agent/pre-step 监听（announceCatalog=true） > agent/pre-step 监听已注册
  - apply 的 agent/pre-step 监听（announceCatalog=true） > signal 取消 → handler 抛 aborted
  - apply 的 agent/pre-step 监听（announceCatalog=true） > pre-step 返回 decision
  - apply 的 agent/pre-step 监听（announceCatalog=true） > reject 原样透传
  - apply 的 SSE broadcast 与 route disposer > events SSE 路由已注册（apply 广播面装配）
  - apply 的 SSE broadcast 与 route disposer > 未 dispose 前连接不被销毁
  - apply 的 SSE broadcast 与 route disposer > effect disposer 已注册
  - apply 的 SSE broadcast 与 route disposer > disposer 重复触发幂等（不抛）
  - apply raw route 官方 admission 接线 > 普通路由每次现取 connection.requestRejection，不缓存 service
  - apply raw route 官方 admission 接线 > SSE 组合根接官方 admit，Peer cleanup 关闭响应
  - apply 的 agent/pre-step 监听（announceCatalog=false） > announceCatalog=false 不注册 pre-step 监听
  - apply 的 route disposer（SSE 连接清理） > events 路由已注册
  - apply 的 route disposer（SSE 连接清理） > disposer 触发前无销毁记录
  - apply 的 route disposer（SSE 连接清理） > 卸载 disposer 执行不抛
  - apply 的 agent/pre-step 在 announceCatalog=true 时注册 > pre-step handler 通过 apply 注册
  - apply 的 agent/pre-step 在 announceCatalog=true 时注册 > pre-step reject 透传
（L 的每个名称前缀均是 packages/dsh-mcp-manager/test/integration/apply-listeners-shape.test.ts > 对应 describe > 上述名称；完整列表也可由 data/reports/A-1.json 的 testResults[].assertionResults 重建。）

worker 机制证据：工作树 vitest.config.ts 的 projects 启用 isolate:true（89–120 行附近），未覆盖 pool；实际是独立 OS 子进程 worker，不由 worker_threads 共享 PID。证据环境 JSON 每个文件记 pid/workerId/poolId（A-1：smoke-apply pid38044 workerId0 poolId1；smoke-config pid47776 workerId1 poolId2；apply-listeners pid23280 workerId2 poolId3）。A/C 每次三个不同 PID 的 worker 寿命区间重叠，B/D 每次也有三个不同 PID 但同一 worker 池依次复用、区间互不重叠。
文件内是串行 await：smoke-apply 的 3 个 it 在 22/28/52 行依序 await apply(ctx…)；smoke-config 单个 it 在 85 行 await apply 后调用路由；apply-listeners 16 个 it 各自 await apply（源码可见约 38/120/166/229/266/322/380 行），没有 Promise.all 并发测试。因此“并行”只能来自 Vitest 多 worker 跨文件；“串行”由 --maxWorkers=1 --no-file-parallelism 确保。

### 2.2 实际最终目标路径

代码链：shared/dsh-home.ts 48–50 行 dshHome() 读取 DSH_HOME（非空优先）；packages/dsh-mcp-manager/src/server/shared/paths.ts 47–53、91–94 行 mcpManagerHome(pluginHome(dshHome(), PACKAGE_DIR)) → versionFile(); packages/dsh-mcp-manager/src/server/upgrade/impl/version/index.ts 25–27 行 writeStoredVersion → writeFileAtomic(versionFile(), version+'\n')；packages/dsh-mcp-manager/src/server/shared/file-io.ts 34–50 行 writeOnce 生成临时名、writeFile、rename；54–64 行 writeFileAtomic 仅用进程内 Map writeChains 串行化，没有跨进程锁。

因此每个 worker 最终的目标是 <它的 DSH_HOME>\@wingsky-1\dsh-mcp-manager\version。A/B 的三个 worker 是同一个 <runRoot>\home\...\version；C/D 则分别是 <runRoot>\homes\<S|C|L>\...\version。成功完成后 gate 文件内容为 0.2.13 + 换行；A-3/A-5 失败时中途版本不同，最终 gate 仍为 0.2.13。

### 2.3 第六轮对照

只读查第六轮日志 WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105\logs\A-47-local-gate-changed.log：第 86–88 行对 ./packages/dsh-mcp-manager 整包测试，实际在包目录执行 pnpm --filter ./packages/dsh-mcp-manager --if-present test，再 node ../../scripts/test/run-vitest.mjs --min 121（不代入本轮 worker 数推断）。该 run 的 gate-home 为 ...\round-6\windows\r6w-20261218-1105\temp\gate-home。
同一日志可定位到第六轮这三个失败：smoke-apply-shape 的 enabled:false 不注册路由/提示词 在 0.2.9 回写 EPERM；smoke-config-post-shape 的 config POST 经 apply 注入 settings：update 保留 this 不再 400（回归 #125）在 0.2.6 EPERM；apply-listeners-shape 的 agent/pre-step 监听（announceCatalog=true） > agent/pre-step 监听已注册在 0.2.5 EPERM。三次都是 errno -4048、syscall rename，dest 都是 ...\temp\gate-home\@wingsky-1\dsh-mcp-manager\version。第六轮另有整包其它失败；不在本轮目标，不据其做归因。本轮把这三次作为线索，正式结论只用本轮 24 次干净样本。

## 3. 正式逐次结果（全部 polling=false，n=6/组）

表格：开始为 2026-12-18 UTC 的 HH:MM:SS.mmm；用时=orchestrator 的 wall duration（ms）；过/败为 Vitest 用例数；PID 按 S,C,L 顺序；DSH_HOME 数=actualDistinctDshHomes；worker峰=从 setup 记录开始至 teardown 结束区间内最多同时活跃 worker 文件数；套件峰=Vitest JSON report 的三个 testResults startTime/endTime 区间的实际最多同时活跃数。

| run | 组 | 开始 UTC | 用时ms | exit | 过/败 | 工作 worker PID（S,C,L） | DSH_HOME数 | worker峰 | 套件峰 | 错误 |
|---|---|---:|---:|---:|---|---|---:|---:|---:|---|
| A-1 | A | 06:28:26.244 | 4129 | 0 | 20/0 | 38044, 47776, 23280 | 1 | 3 | 2 | - |
| A-2 | A | 06:29:02.512 | 5000 | 0 | 20/0 | 32732, 44256, 8328 | 1 | 3 | 2 | - |
| A-3 | A | 06:29:18.326 | 4905 | 1 | 19/1 | 45144, 50512, 29060 | 1 | 3 | 2 | EPERM / rename |
| A-4 | A | 06:30:47.058 | 4071 | 0 | 20/0 | 50616, 39288, 42928 | 1 | 3 | 2 | - |
| A-5 | A | 06:31:22.841 | 5566 | 1 | 19/1 | 28796, 42572, 9676 | 1 | 3 | 2 | EPERM / rename |
| A-6 | A | 06:31:39.931 | 4245 | 0 | 20/0 | 25452, 46520, 43516 | 1 | 3 | 2 | - |
| B-1 | B | 06:28:30.390 | 5278 | 0 | 20/0 | 9676, 47412, 3496 | 1 | 1 | 1 | - |
| B-2 | B | 06:28:45.033 | 6129 | 0 | 20/0 | 21932, 40212, 6256 | 1 | 1 | 1 | - |
| B-3 | B | 06:29:23.247 | 6366 | 0 | 20/0 | 9308, 36048, 47564 | 1 | 1 | 1 | - |
| B-4 | B | 06:30:51.150 | 5280 | 0 | 20/0 | 18656, 48896, 50248 | 1 | 1 | 1 | - |
| B-5 | B | 06:31:06.209 | 6084 | 0 | 20/0 | 45704, 38184, 26840 | 1 | 1 | 1 | - |
| B-6 | B | 06:31:44.191 | 5784 | 0 | 20/0 | 8544, 47920, 3024 | 1 | 1 | 1 | - |
| C-1 | C | 06:28:35.683 | 4055 | 0 | 20/0 | 32836, 48964, 6444 | 3 | 3 | 2 | - |
| C-2 | C | 06:28:51.179 | 5391 | 0 | 20/0 | 33400, 8328, 43456 | 3 | 3 | 2 | - |
| C-3 | C | 06:29:07.527 | 4473 | 0 | 20/0 | 30396, 37736, 33656 | 3 | 3 | 2 | - |
| C-4 | C | 06:30:56.449 | 4019 | 0 | 20/0 | 8520, 43468, 12376 | 3 | 3 | 2 | - |
| C-5 | C | 06:31:12.314 | 4551 | 0 | 20/0 | 9008, 32952, 51108 | 3 | 3 | 3 | - |
| C-6 | C | 06:31:28.434 | 5639 | 0 | 20/0 | 12056, 10464, 37952 | 3 | 3 | 3 | - |
| D-1 | D | 06:28:39.756 | 5260 | 0 | 20/0 | 39540, 39292, 23152 | 3 | 1 | 1 | - |
| D-2 | D | 06:28:56.586 | 5909 | 0 | 20/0 | 17676, 14348, 41728 | 3 | 1 | 1 | - |
| D-3 | D | 06:29:12.018 | 6282 | 0 | 20/0 | 42236, 3696, 13432 | 3 | 1 | 1 | - |
| D-4 | D | 06:31:00.493 | 5698 | 0 | 20/0 | 12948, 19000, 36008 | 3 | 1 | 1 | - |
| D-5 | D | 06:31:16.885 | 5934 | 0 | 20/0 | 17060, 25520, 21012 | 3 | 1 | 1 | - |
| D-6 | D | 06:31:34.094 | 5816 | 0 | 20/0 | 19076, 27632, 41164 | 3 | 1 | 1 | - |

注：B/D 的 worker峰=1 与三个不同 PID 不矛盾：同一 worker 池回收后按文件顺序各起一次子进程（所以 distinct PID=3），但 setup 记录时间区间显示两两无重叠。A/C 的 worker 寿命三个子进程均同时存活；这是“3 个 worker 进程同时在场”的证据；“测试执行体某一瞬间有三文件同时活跃”只有 C-5、C-6 成立（A 的套件峰均为 2）。

### 3.1 每次实际重叠证据（ms；负值=间隔，不是重叠）

S=smoke-apply-shape，C=smoke-config-post-shape，L=apply-listeners-shape。worker 寿命对间重叠 = max(0,min(endA,endB)-max(startA,startB)) 按 setup/teardown JSON 计算；套件对间重叠同理按 Vitest JSON 的每个 testResult startTime/endTime 计算。

| run | worker 寿命两两重叠 ms（S-C; S-L; C-L） | report 套件跨度两两重叠 ms（S-C; S-L; C-L） |
|---|---|---|
| A-1 | S-C 1146.000; S-L 1016.000; C-L 1006.000 | L-S -34.329; L-C -43.853; S-C 40.147 |
| A-2 | S-C 1498.000; S-L 1355.000; C-L 1346.000 | L-S -33.358; L-C -42.714; S-C 57.286 |
| A-3 | S-C 1357.000; S-L 1196.000; C-L 1188.000 | L-S 5.195; L-C -1.991; S-C 51.009 |
| A-4 | S-C 1170.000; S-L 1043.000; C-L 1028.000 | L-S -36.626; L-C -50.731; S-C 45.269 |
| A-5 | S-C 2018.000; S-L 1885.000; C-L 1867.000 | L-S -195.590; L-C -214.045; S-C 52.955 |
| A-6 | S-C 1260.000; S-L 1206.000; C-L 1200.000 | L-S -24.405; L-C -30.796; S-C 43.204 |
| B-1 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1452.501; L-C -1087.658; S-C -355.501 |
| B-2 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1197.063; L-C -1671.078; S-C -456.078 |
| B-3 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1232.494; L-C -1656.015; S-C -409.015 |
| B-4 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1442.010; L-C -1004.916; S-C -425.010 |
| B-5 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1879.773; L-C -1474.767; S-C -393.773 |
| B-6 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1391.099; L-C -1066.405; S-C -316.099 |
| C-1 | S-C 1213.000; S-L 1170.000; C-L 1159.000 | L-S -46.528; L-C -57.851; S-C 37.149 |
| C-2 | S-C 1216.000; S-L 1073.000; C-L 1058.000 | L-S 5.716; L-C -8.577; S-C 56.423 |
| C-3 | S-C 1211.000; S-L 1168.000; C-L 1157.000 | L-S 6.690; L-C -3.292; S-C 45.708 |
| C-4 | S-C 1197.000; S-L 1068.000; C-L 1059.000 | L-S 0.557; L-C -8.445; S-C 35.555 |
| C-5 | S-C 1290.000; S-L 1256.000; C-L 1244.000 | L-S 24.419; L-C 13.244; S-C 52.244 |
| C-6 | S-C 1932.000; S-L 1892.000; C-L 1879.000 | L-S 34.266; L-C 21.011; S-C 40.011 |
| D-1 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1521.861; L-C -1073.709; S-C -402.861 |
| D-2 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1520.541; L-C -1132.556; S-C -354.541 |
| D-3 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1950.076; L-C -1421.246; S-C -469.076 |
| D-4 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1598.181; L-C -1163.488; S-C -398.181 |
| D-5 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1635.134; L-C -1198.912; S-C -393.134 |
| D-6 | S-C 0.000; S-L 0.000; C-L 0.000 | L-S -1524.942; L-C -1136.439; S-C -334.942 |

关键读法：
- 全部 A/C 的 worker 寿命都有 3 个不同 PID 同时重叠。B/D 全为 0 且套件峰 1。
- A-3（失败）：worker 寿命 S-C=1357ms、S-L=1196ms、C-L=1188ms；report 套件是 C 与 S 重叠约 51.009ms，L 的套件在二者结束后才开始（L-S 差 5.195ms 是相反方向，负间隔 -1.991ms 表 L 比 C 晚开始）。A-5（失败）：worker 寿命 2018/1885/1867ms，S 与 C 套件重叠 52.955ms，L 不重叠。因此 A 的两个失败发生时确实还有另一个 worker 的测试套件在跑；不能把 A 的 worker 峰 3 说成三套件全程并跑。
- C-5 与 C-6 才达到实际三套件重叠峰 3（对间数值见上表），且都通过；C-2/C-3/C-4 只出现短暂 L 与 S 的几毫秒重叠但仍然通过。
- 所有 A/C 都“有进程重叠、有并行”，但失败只有 2/6，说明是竞态概率事件而非每次必现的确定性错。

### 3.2 套件跨度时间原值（用于复核上表）
- A-1: 套件跨度相对基准（ms）：L:[310079..310181.66] S:[309995..310044.671] C:[309995..310035.147]；总时长=192 ms
- A-2: 套件跨度相对基准（ms）：L:[347161..347299.513] S:[347060..347127.642] C:[347061..347118.286]；总时长=263 ms
- A-3: 套件跨度相对基准（ms）：L:[362865..362981.988] S:[362812..362870.195] C:[362812..362863.009]；总时长=226 ms
- A-4: 套件跨度相对基准（ms）：L:[450799..450912.689] S:[450703..450762.374] C:[450703..450748.269]；总时长=218 ms
- A-5: 套件跨度相对基准（ms）：L:[487760..487907.862] S:[487493..487564.41] C:[487490..487545.955]；总时长=275 ms
- A-6: 套件跨度相对基准（ms）：L:[503915..503999.19] S:[503841..503890.595] C:[503838..503884.204]；总时长=180 ms
- B-1: 套件跨度相对基准（ms）：L:[315373..315472.013] S:[313877..313920.499] C:[314276..314285.342]；总时长=152 ms
- B-2: 套件跨度相对基准（ms）：L:[330843..330951.182] S:[329628..329645.937] C:[329138..329171.922]；总时长=160 ms
- B-3: 套件跨度相对基准（ms）：L:[369279..369408.685] S:[368032..368046.506] C:[367578..367622.985]；总时长=189 ms
- B-4: 套件跨度相对基准（ms）：L:[456115..456228.122] S:[454620..454672.99] C:[455098..455110.084]；总时长=178 ms
- B-5: 套件跨度相对基准（ms）：L:[471940..472078.204] S:[469998..470060.227] C:[470454..470465.233]；总时长=212 ms
- B-6: 套件跨度相对基准（ms）：L:[509690..509777.313] S:[508258..508298.901] C:[508615..508623.595]；总时长=137 ms
- C-1: 套件跨度相对基准（ms）：L:[319431..319555.478] S:[319336..319384.472] C:[319331..319373.149]；总时长=215 ms
- C-2: 套件跨度相对基准（ms）：L:[336163..336343.466] S:[336098..336168.716] C:[336097..336154.423]；总时长=309 ms
- C-3: 套件跨度相对基准（ms）：L:[351674..351813.038] S:[351623..351680.69] C:[351625..351670.708]；总时长=242 ms
- C-4: 套件跨度相对基准（ms）：L:[460127..460257.921] S:[460080..460127.557] C:[460083..460118.555]；总时长=214 ms
- C-5: 套件跨度相对基准（ms）：L:[476504..476668.507] S:[476465..476528.419] C:[476465..476517.244]；总时长=280 ms
- C-6: 套件跨度相对基准（ms）：L:[493691..493842.169] S:[493672..493725.266] C:[493669..493712.011]；总时长=247 ms
- D-1: 套件跨度相对基准（ms）：L:[324699..324827.451] S:[323135..323177.139] C:[323580..323625.291]；总时长=216 ms
- D-2: 套件跨度相对基准（ms）：L:[342100..342278.327] S:[340533..340579.459] C:[340934..340967.444]；总时长=258 ms
- D-3: 套件跨度相对基准（ms）：L:[357929..358056.03] S:[355913..355978.924] C:[356448..356507.754]；总时长=253 ms
- D-4: 套件跨度相对基准（ms）：L:[465868..465999.184] S:[464225..464269.819] C:[464668..464704.512]；总时长=213 ms
- D-5: 套件跨度相对基准（ms）：L:[482444..482590.497] S:[480749..480808.866] C:[481202..481245.088]；总时长=249 ms
- D-6: 套件跨度相对基准（ms）：L:[499552..499697.851] S:[497975..498027.058] C:[498362..498415.561]；总时长=251 ms

## 4. 两个失败原文、路径、PID、时间与因果检查

### 4.1 A-3（第 1 块，共享 + 并行，exit 1）
- 日志：logs\A-3.log，失败标题第 14 行、FAIL 原文第 38–59 行、stdout Serialized Error 第 63 行；报告：data\reports\A-3.json。
- 完整名：|e2e| packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts > config POST 经 apply 注入 settings：update 保留 this 不再 400（回归 #125）；该测试 assertion duration=51.0087ms；该 run 的 report 套件开始于 2026-12-18T06:29:22.812Z；worker 启动时间见 data/evidence/A-3/files 的 start 文件。
- 原文摘要：dsh-mcp-manager: 存储版本号回写失败（0.2.8）— EPERM: operation not permitted, rename '<temp>' -> '<version>'；Caused by: EPERM ...；Serialized Error: { errno: -4048, code: 'EPERM', syscall: 'rename', path: ..., dest: ... }。
- tmpPid=50512，等于 C 的 worker PID 50512；三 worker PID 为 S=45144、C=50512、L=29060（三个 worker 的 ppid=36368）。失败目标目录= A-3\home，目标文件=...\temp\mcp-2x2-clean\A-3\home\@wingsky-1\dsh-mcp-manager\version；tmp=...\version.50512.mxslyivg.2f5c79e96a3d.tmp。
- 调用栈：lib/index.js applyStep:9021 → runUpgradeChain:9004 → Object.install:9038 → apply:9997 → smoke-config-post-shape.test.ts:85；底层 writeOnce:1743 / Object.writeStoredVersion [as writeScale]:9162。说明是同作用域多个 worker 并发写升级版本链时的 rename 失败，不是 POST 断言返回 400 的问题。
- 同一时刻的状态：S 套件 [1797575362812, 1797575362870.195]（约58.19ms），C 套件 [1797575362812, 1797575362863.009]（51.01ms）；C 失败时 S 仍在测试窗内。S 该 run 的用例 3/3 最终通过；B/C/D 同次组别对照通过。完成后的唯一 gate 文件=0.2.13\n。

### 4.2 A-5（独立复本块，共享 + 并行，exit 1）
- 日志：logs\A-5.log，失败标题第 15 行、FAIL 原文第 38–59 行、Serialized Error 第 62 行；报告：data-rep2\reports\A-5.json。
- 完整名：|e2e| packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts > enabled:false 不注册路由/提示词；assertion duration=53.3741ms。
- 原文：dsh-mcp-manager: 存储版本号回写失败（0.2.5）— EPERM: operation not permitted, rename ...；Serialized Error errno -4048, code EPERM, syscall rename。
- tmpPid=28796，等于 S 的 worker PID 28796；三 worker PID S=28796、C=42572、L=9676（三个 worker 的 ppid=26732）。目标文件=...\temp\mcp-2x2-clean-rep2\A-5\home\@wingsky-1\dsh-mcp-manager\version；tmp=...\version.28796.mxsm172o.ec4e12928bdf.tmp。
- 调用栈：lib/index.js applyStep:9021 → runUpgradeChain:9004 → install:9038 → apply:9997 → smoke-apply-shape.test.ts:24；writeOnce:1743 → writeStoredVersion:9162。S 第 1 个用例失败时 C 的测试（该文件唯一 it）也正在运行；L 晚约 200ms 开始。完成后的唯一 gate 文件也是 0.2.13。
- 套件：S [1797575487493, 1797575487564.41]（约71.41ms），C [1797575487490, 1797575487545.955]（约55.96ms），L [1797575487760, 1797575487907.862]；S-C 重叠 52.955ms，L 与二者无重叠。

### 4.3 正式样本的其它失败
正式 24 run 无其它失败。除 A-3、A-5 外，其余 22 run exit 0；每 run 20 个用例中 19 或20通过。没有 C/D 的失败样例。没有可列的其他 MCP 失败测试名；第 5 轮其它失败未纳入本轮只读对照范围。

## 5. 机制验证、观测扰动与证据强弱

### 5.1 直接竞态辅助证据（不属于正式 24 run，也不计入 n）
- 早期试探（仅合成数据、polling 相关开关均已确认/清理）：probe-1 单跑 S 3/3 通过；probe-2 共享+并行一次 19/20，S enabled:false 在 0.2.5 EPERM rename，tmpPid=44604；probe-3 每文件独立并行一次 20/20 通过；logs/probe-1..4.log 与 data/aux-probes。它们每组 n=1，只作方向性 pilot。
- probe-4 在共享+并行的独立 run 加 NODE_OPTIONS 追踪预载（仅监测 fs/promises.rename，不修改产品源码；不进正式样本），19/20，S 在回写 0.2.13 时 EPERM（pid384）。data\aux-probes\probe4-evidence\trace\384.jsonl 与 39668.jsonl 显示：06:23:59.685Z pid384 rename-start(tmp version.384... -> version)；06:23:59.686Z pid39668 rename-ok(自己 tmp -> 同一个 version，耗时3ms)；06:23:59.687Z pid384 rename-error EPERM，耗时2ms。两个 OS PID 对同一 version 的 rename 交叉；这是直接时序证据，但因追踪 preload 有额外开销和观察可能，只作辅助。
- 机制对照代码：file-io.ts writeFileAtomic 的 writeChains Map 只在单进程内串行；两个 worker 独立生成不同 tmp，Windows 下同一目标文件 rename 可能 EPERM。不是测试断言假阳性/放宽造成：失败是 apply 自身的异常，且同一次运行的其他文件/其他用例能通过。

### 5.2 必须区分的 attempt1 与 no-poll 试验（均不计正式 n）
- attempt1 是带“高频观测轮询 ON”的初版 runner：每约8ms fs.readdirSync(gateDir)+readFileSync(version) 试图观测临时文件。结果与正式相反地出现串行失败：A 3/3 失败（全 EPERM），B 2/3 失败（两次 enabled:false），C 0/3 失败，D 2/3 失败（L 首个 + C，EPERM），合计7个失败 run。原始记录完整保存在 data-attempt1-polled/results.json、data-attempt1-polled/reports、logs/attempt1-polled/ 下；它是明确标注的排除样本，不能混入 n=6。
- 因此我们怀疑高频读同一 Windows 热目录/文件自身会干扰替换（之前还跑过 nopoll-trial，见下）。这仅是观测者效应/方法学教训，不能当作产品缺陷的证据。其 EPERM 仍然是真实 test failure，但不用于主结论频率。
- 关闭 poll 的小 trial（logs-nopoll-trial、data-nopoll-trial，n=1/组，也不计正式 n）：B-1、D-1 均 exit0 20/20 通过（用时约7.2s/6.3s）。随后才运行两个完整干净块：第1块+复本块都 poll=false（run meta pollEnabled=false，poll.ticks=0）。正式结论只依据这两个干净块；trial/probe/attempt1 均未计入 480。
- 这也说明本轮最关键的方法修正：实时读取 version 的观测手段本身会诱发 EPERM，最终证据改用进程 setup/teardown 的区间记录与 Vitest 事后 JSON。

### 5.3 局限
- 样本量小（2×2，每组 6 run=120 tests；A失败2次）。无法精确估计效应大小，也不能断言 B/C/D 绝无 flake；只能作因果方向的一致证据。
- worker 寿命重叠不等同于单个测试体精确并发的每一毫秒（setup/teardown 和模块导入也在 lifespan 中）；套件跨度也包含套件级前后的时间。已同时给出两种口径；A 并非三套件全时重叠，不能说过头。
- 只在单台 Windows 主机（win32 release 10.0.26300, Node v26.15.0, x64，pnpm 11.21.0/vitest 4.1.11），使用相同 worktree/补丁与同批文件；没有外推到其他 OS、其他目录或完整包测试。
- 不覆盖整套 UI，不调查其它 MCP 失败，不直呼 MCP 工具，不写产品设计结论。未改任何源码、断言或跳过用例。所有正式 run 工作树 git hash 与状态 hash 前后一致，真实 profile 探针不变。
- 没有断网沙箱；以源码审查、GH/GITHUB token 置空、临时目录包含和 profile mtime 证明未触真实凭据/用户 profile。

## 6. 最小隔离修法建议（交主控整合；本轮未改源码）

1. 首选测试隔离：在 dsh-mcp-manager 的测试夹具/setup 里按测试文件（或按每个测试）建立独立临时 DSH_HOME，并在 tests import 产品模块之前设置；afterAll 后恢复/清理。不要只让三个文件和某个固定共享 gate-home。本轮 C/D 的 harness setup 就是现成原型的证据：per-file home 后 12 个 run 120/120 均过，worker 寿命峰仍可达3。若按每个测试重置 home，可避免同文件内顺序升级把版本推进到0.2.13，但这只是更彻底隔离，不是本轮失败必需条件。
2. 最小缓解（如果不立即改夹具）：在同一 package 测试调用关闭跨文件并行（Vitest --fileParallelism=false 或 --maxWorkers=1；本轮 B 120/120）。它能减少本轮竞态，但不如每文件独立 DSH_HOME 根治，而且仍保留同文件共享；不建议以放宽断言/跳过/retry 代替。
3. 可选产品侧：如果多进程/多实例共享同一 DSH_HOME 是产品承诺，再评估跨进程锁或在 Windows 对 EPERM rename 短暂退避重试；当前证据不支持未经授权直接改 writeFileAtomic 或把它升级成通用缺陷。
4. 验证建议：主控可先在 verify 树对两个 e2e 文件单独分别独立 DSH_HOME 复跑；若仍想验证跨文件冲突，可用本轮 harness setup 保持其它 factor 不变。不要以减弱断言获取绿色。

## 7. 交付索引

- matrix.md：本文件（四格、逐次证据、失败原文、局限、修法建议）。
- commands.md：完整命令、exit code 映射与复现入口。
- results.json（顶层，等于 data/combined-summary.json）：正式两块合计+逐 run 精简/套件跨度；顶层 README.md：索引和结论摘要。
- data/results.json：第 1 块 A-1..D-3；data-rep2/results.json：复本块 A-4..D-6；各 run 的全字段命令/PID/环境/失败 test 详证见 runs。
- data/combined-summary.json：24 run 合并统计；data/reports/*.json 与 data-rep2/reports/*.json：Vitest 原始 JSON 报告；data/evidence/<ID>/files/*.json：逐文件 env/start/end（实测路径、pid、workerId、gh token 长度）；logs/A-1.log 等：verbose 输出（A-3.log/A-5.log 是失败原文）。
- logs/install.log、logs/build-mcp-manager.log：安装/构建 exit 0；logs/probe-1..4.log：pilot；logs/attempt1-polled/：明确排除的轮询污染样本；logs-nopoll-trial/、data-nopoll-trial/：n=1 trial。
- data/aux-probes/probe4-evidence/trace/：rename 交叉辅助证据（只辅助）。
- harness/vitest-setup.mjs 等只位于 RUN\mcp\harness，不属产品源码；所有新增写入均在 RUN\mcp 与 RUN\temp\mcp-*。