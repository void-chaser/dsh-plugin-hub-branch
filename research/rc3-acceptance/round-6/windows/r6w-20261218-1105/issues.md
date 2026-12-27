# 剩余问题、边界与下一步

日期：2026-12-18。记录时点：A/B 增量、验证与补丁已完成，尚未提交或合并。本文件只记本轮确认的剩余项，不代表已获准扩大范围。

## 剩余项

| ID | 状态 | 证据 / 根因 | 处置建议（需另立范围） |
|---|---|---|---|
| WIN6-R-01 A.1 gh 隔离 | **BLOCKED** | [A-01-gh-isolation.md](logs/A-01-gh-isolation.md)、[A-02 自测](logs/A-02-gh-guard-selftest.jsonl)、[A-03 探针](logs/A-03-orphan-guard-probe.log)。`observe-workflow-exec.test.ts` 依赖 bash/WSL bash 桩；`orphan-baseline.test.ts` 的 gh 桩无扩展名、PATH 用冒号拼接，Windows 会落到真实 `gh.exe`。guard 已证明裸跑会发起真实首次 `gh api …/pulls`。本轮没有改夹具、没有跑这两组依赖 gh 的用例。 | 另开 Windows 夹具专项：用可执行的 .cmd/node 桩或依赖注入隔离 gh，仍保留“失败必须 fail-loud”的原始断言；不要增加跳过。修前不要运行这些测试，更不要跑全量 test:scripts。 |
| WIN6-R-02 A.4 local-gate 真实红灯 | **exit 1；未通过** | [A-47-local-gate-changed.log](logs/A-47-local-gate-changed.log)、[A-40-build.log](logs/A-40-build.log)。pnpm 启动问题已修（不再是 exit 2）；第 1 步 build 0，第 2 步 `test ./packages/dsh-mcp-manager` 1；Vitest 7 failed files / 114 passed（121），15 failed tests / 1975 passed（1990）；fail-fast 后余 **39 步 skip**。 | 这些是在未改的 manager 测试中的 Windows 真实红灯：e2e smoke-apply-shape（enabled:false）、smoke-config-post-shape（#125）、integration apply-listeners-shape；catalog 写回清理 1；file-io 5（mode 0600/0644/0700、rename 目录、写链清理）；unit-shape-store-save 4（tmp 清理、EPERM/EBUSY 重试、显式路径 mode）；upgrade/storage-layout 2（搬移/空形态 mode）。本轮未改、未 skip、未放宽。需要单独立项分清 Windows ACL/mode 语义、rename EPERM 与测试夹具后修复；在复跑整条 gate:changed、待首次红灯解除前，不宣称逐层门禁通过。 |
| WIN6-R-03 gate-wiring 相关既有失败 | **未修，范围外** | [A-38-related-guard-tests.log](logs/A-38-related-guard-tests.log)；94 tests / 91 pass / 3 fail。`gate-wiring-lib.test.ts:204` importedGateTargets 返回 []（期望 b.mjs）；`gate-wiring.test.ts:1824` A8 报 6 个 gate/*.mjs 无可达执行点；`:1904` A8b indirect via 不成立。静态定位 [gate-wiring-lib.ts:371](../../../../../worktrees/r6-windows-gate/scripts/lib/gate-wiring-lib.ts#L371)：`stripExt(normalize(join(dirname(file), edge.source)))` 在 Windows 产出反斜杠，而其他键用 `/`。 | 若要做 Windows 门禁专项，统一路径分隔符归一并用相同三份测试验证；本轮不改分析器、不改测试期望，不把这三个失败藏进“其他既有失败”。 |
| WIN6-R-04 发布脚本仍裸 pnpm | **仅静态，未执行** | [A-report.md](logs/A-report.md) 第 6 节：`scripts/release/collect-tgz-evidence.mjs:161-164` 的 packAll 仍 `execFileSync("pnpm", …)`，未接本轮 pnpm-cli 解析；缺 `npm_execpath` 的 Windows 发布环境可能 ENOENT。 | 属发布边界，本轮没有改、没有执行发布脚本。后续如触达发布链，另按发布规则验证两入口、两条命令、产物与哈希；本轮不推 tag/不改版本。 |
| WIN6-R-05 notifier 报告性 stale | **仅报告，不判红** | [A-45-verify-dir-imports-hard.log](logs/A-45-verify-dir-imports-hard.log)：notifier crossModuleRefs 基线 132，实测 131；脚本只提示，不判红。 | 没有执行 `--write-baseline`、没有改基线。是否收敛属后续基线治理，本轮不动。 |
| WIN6-R-06 B 全包仍有 7 个未改测试红 | **exit 1；未通过** | [B-unit-full-1.log](logs/B-unit-full-1.log)：75 files（5 failed / 70 passed），Tests 7 failed / 3791 passed / 8 skipped。失败：history/composition-root 0600、upgrade-chain 0600、hotreload 同 mtime 等长重写、registry-pure 2（备份轮转与路径穿越判定）、report-executor 2（0600 权限）。修复前基线 [B-baseline-unit-red.log](logs/B-baseline-unit-red.log) exit 1 中 history/upgrade/pure/report 对应已红；[B-clean-baseline-hotreload.log](logs/B-clean-baseline-hotreload.log) 干净候选单文件同红（1 failed / 11 passed，expected v2 to be v1）。 | 属既有 Windows 平台用例，本轮未修未跳过。全量干净基线对照未跑成：[B-clean-baseline-test.log](logs/B-clean-baseline-test.log) 因 junction 给出 `ERR_P[redacted]`，不能宣称全包与干净基线一致。后续需要独立的 Windows 文件权限/时间戳测试治理。 |
| WIN6-R-07 根 contract/test:contract 被其他未改包制品阻塞 | **exit 1；范围外** | [B-contract-1.log](logs/B-contract-1.log)、[B-test-contract-1.log](logs/B-test-contract-1.log)：其他未改包缺 `lib/client.js`。仅 [B-lead-contract-provider.log](logs/B-lead-contract-provider.log) 的 `--packages dsh-provider-usage` scope 通过。 | 本轮没有重建/改其他包来绕过。根全量契约未过，不把 provider scope 的 exit 0 泛化。后续按完整构建顺序复核；未见本轮改动导致。 |
| WIN6-R-08 验证覆盖未满 | **未跑** | 全量 test:scripts、全量 gate、hash 之外的完整 test:contract、干净基线全包、Linux/WSL/Docker 均未跑。A 的 44 个定向 tests 中 1 个 skip；B 全包 8 skip。 | 本轮只做 Windows；其他平台及工作环境未介入。未跑的不能算通过；下一步见下方顺序。 |
| WIN6-R-09 B UI 证据的一处截图超时 | **证据限制，不是已证实产品缺陷** | B-report 第 5.2 节：真实 Headless Edge 的配置大 DOM 一次 `Page.captureScreenshot` 20 秒 timeout，该张截图未生成；DOM 数据已落盘，`window` reload marker 为 undefined，刷新前后 enabled 映射相同。主控复核了宿主 API/日志，未另起 UI。 | 如后续需像素级 UI 附件，在独立 Windows UI 任务复测；不把 timeout 写成产品失败，也不把未生成的截图算证据。 |

## 本轮明确未改

- 未修 A.1 的 gh 夹具；未运行依赖真实/假 gh 的不安全测试。
- 未修 mcp-manager 的 15 个失败、gate-wiring 三个失败、B 全包 7 个失败；未增加 skip、豁免或放宽断言。
- 未改 MCP 直呼、ACL、Notifier、浮窗、导入格式、Verify 首启、npm 身份、发布配置；未改 DSH 源码或目录外环境。
- 未改正式 main，未提交、推送、发布或合并；未改旧验收树、旧候选补丁或第三到第五轮证据。
- 未改其他平台交接；handoff 仅补 Windows 第六轮状态与阶段记录（见 workspace 的 [handoff/README.md](../../../../../handoff/README.md)）。

## 清理与收尾自检

- [WIN-FINAL-01-checks.log](logs/WIN-FINAL-01-checks.log)（脚本 [final-checks.ps1](scripts/final-checks.ps1)，采样 `2026-12-18T11:41:29+08:00`）：main 仍在 `952447f9`、branch=main、status 0 行；gate/provider HEAD 同为候选 HEAD，index tree 都为 `3694560e4ca6b7852d0c4ee5fe388d487d532f92`，cached 34 文件 `+253/-73`；gate 为 6 tracked 修改 + 4 untracked，provider 为 6 tracked 修改 + 2 untracked；两者 `git diff --check` exit 0，各自补丁 `git apply --reverse --check` exit 0；patch SHA-256 与 SHA256SUMS 一致，原候选补丁 hash 未变。
- 同日志：CommandLine 匹配本轮标记的 node.exe/msedge.exe = 0，11787/4140/9333 监听 = 0。临时目录/隔离证据保留在 RUN/temp；没有清理其他对话、系统进程或工作树。[WIN-FINAL-02-doc-jobs.log](logs/WIN-FINAL-02-doc-jobs.log)：三份报告本地链接全存在、0 坏链，无 running/stopping job（只有更早一条已完成的旧 job）。handoff 已先重读后仅更新 Windows 状态与阶段记录并回读确认。

## 建议的后续顺序与停止条件

1. 若继续，优先单独修复 [WIN6-R-02](#剩余项) 的 manager Windows 真实红灯，使 `local-gate --tier changed` 能越过第 2 步；再复跑整套并保留 exit 码。不要本轮直接改大范围 mcp-manager。
2. 单独解决 A.1 的 gh 隔离夹具。修好前禁止跑依赖它们的全量脚本测试。
3. 如只做低风险清理，再做 gate-wiring 路径归一和发布脚本 pnpm 解析；发布脚本只验证，不触发发布。
4. B 的旧权限/时间戳测试作为单独的 Windows 兼容任务处理，不与 USG-BUG-01 再捆绑。
5. 停止条件：出现权限、账号、网络、发布或跨平台需要时停下回报；不得为了绿灯改期望值、跳测或写基线。以上建议均需用户/下一轮任务授权，不会自动执行。
