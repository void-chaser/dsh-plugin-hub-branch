# 失败簇、平台对照与未决项（第五轮）

以下全部区分「本轮实测」「历史证据」「结构推断」「未测」。退出码均来自命令真实结果；错误路径的工具报错（如 vitest 在错误 cwd 报找不到文件）不是产品判据。

## 1. 总览

| 编号 | 现象 | 首见/归属 | 本轮状态 | 是否发行阻塞 |
|---|---|---|---|---|
| R5-GATE-01 | Windows 子进程直接启 `pnpm` / `pnpm.cmd`：`local-gate` 首步 EINVAL 整体 exit 2；`verify:npmlayout` 四包 ENOENT exit 1 | 工程脚本，候选未改该面，upstream 同文件 | 新实测定位 | 不据此断言 Ubuntu CI/release 红；阻断 Windows 本地正式放行 |
| R5-GATE-02 | `verify-dir-imports` 在 Windows 把全部 `src/client/**` 判为新增未登记证据，硬/软两闸 exit 1 | 工程脚本路径分隔归一，upstream 同文件 | 新实测定位，已用最小表达式复核 | 不据此断言 CI 红；门禁在 Windows 假红 |
| R5-TEST-01 | 分包测试 candidate 36F/8593P/23S，baseline 64F/8550P/33S；主要 33 个反复失败集中在 Windows 文件权限/mode/rename 与缺 Linux 命令 | L4 测试，多为测试前提 | 本轮两次候选/一次基线，Notifier 复跑轮换 | 不把这些直接当产品回归；Ubuntu 分包结果仍未实测（WSL 只旁证脚本） |
| R5-TEST-02 | Notifier 时序失败在 18、16 间轮换；目标两例单跑 39/39 通过 | 测试并发时序，L4 | 新复跑，根因未定 | 未证产品 bug；测试可信度/防 flake 需处理 |
| R5-DOC-01 | 未 build shared 时 `verify-shared-fanin` exit 2 | 依赖生成物的前置 | 环境/调用顺序，不是缺陷 | 否；须先 build，fail-closed 合理 |
| R4-* | R4 九个业务缺陷与观察项仍对同一候选有效（候选 patch-id 未变） | L5/L6/Verify | 本轮只定向 MCP/ACL，见第 4 节 | 高优先级业务项继续阻塞发布 |
| R5-SCRIPTS | `test:scripts` R4 的 113 个失败已聚类；三组 73 项本轮 base=cand 复现，Linux 代表脚本部分转绿 | L4 工程脚本自测 | 子代理 REPORT §2–§7、`logs/cand-full-test-scripts.log`、`logs/linux-results-captured.txt` | Windows 夹具与本地门禁缺陷分栏；完整 Linux/Node24 CI 仍未验证 |

## 2. 新定位的工程门禁平台故障

### R5-GATE-01 Windows pnpm 启动方式

**本轮实测**：真实执行 `node scripts/gate/local-gate.mjs --tier changed`（`logs/localgate-changed.log`）。因 34 文件触及全局面，changed 升为 pr，计划 41 步；第 1 步 build 用 `spawnSync pnpm.cmd` 返回 EINVAL，摘要 `门禁故障（结论不可信 ⇒ 禁止合并）`，后续 40 步 skip，捕获退出 **2**。这不是绿，也不是业务断言红。

`logs/windows-gate-probes.log` 的最小 Node 26.15 子进程探测：`execFileSync/spawnSync('pnpm')` 报 ENOENT（PATH 里只有 `.cmd` shim，无 `pnpm` 可执行），指定 `pnpm.cmd` 报 EINVAL（Node 26 不能直接 spawn 批处理）。`logs/extra-npmLayout.log`：`pnpm verify:npmlayout` 的四个 `FAIL ... spawnSync pnpm ENOENT`。

- 根因行：`scripts/gate/local-gate.mjs:49` `const PNPM = process.platform === "win32" ? "pnpm.cmd" : "pnpm";`，以及 `:316` 的 `spawnSync(step.cmd ?? PNPM, step.args, ...)`；`scripts/gate/verify-npm-layout.ts:201` 直接 `execFileSync("pnpm", ...)`。同模式还在 `scripts/release/collect-tgz-evidence.mjs:161`。
- 影响：Windows 上不能靠正式本地 gate 得到可信 PASS，需要改用 Node 执行 pnpm.mjs 入口/npm_execpath 或受控 shell，并保留 exit 2 语义。**不应绕过门禁改断言**。
- 不推断：workflow 的 Ubuntu runner 有 PATH 的 `pnpm`，且都是 `shell: bash` 调用。本轮未在 Linux 真跑这两步，不能把 Windows 的 EINVAL 说成 CI/release 故障；同理，Windows 无法完成布局门禁，不能声称布局保证已通过。

### R5-GATE-02 `verify-dir-imports` 路径分隔符

**本轮实测**：`node scripts/gate/verify-dir-imports.mjs --package dsh-mcp-manager --package dsh-notifier` exit **1**，21 条；`--package dsh-provider-usage --soft` exit **1**，软面也有 19 条 `src/client/**` 新增未登记证据（`logs/extra-dirImportsHard.log`、`logs/extra-dirImportsSoft.log`）。其余规则（值边、环、域间引用、client→server 等）为 0；不是候选实现造成的新越界。

- 根因：`scripts/gate/verify-dir-imports.mjs:774` 的 `rel(base,p)` 返回以 `/` 归一化的相对路径（`.split(sep).join("/")`），但 `:975` 写的是 `rel(srcDir,file).startsWith("client" + sep)`。Windows `sep` 为 `\`，前缀恒 false，client 子树不再被覆盖，被列出为 `uncoveredSrcFiles`。最小表达式探针在 `logs/windows-gate-probes.log`：`oldCondition:false, pathPrefixCondition:true`。
- 为何是平台缺口：CI/release 的 Ubuntu `sep=/` 时该分支可行；候选相对 upstream 未改此文件，属继承；本轮没有改门禁也没有写基线豁免（不能将假红写进基线）。
- 建议最小验证：在 Windows 用 `path.win32`/实际相对路径覆盖，或统一用 `/` 比较；两包硬闸应 0，usage soft 至少不再批量误报 client 文件；在 Linux 复跑确保原规则不弱化。

## 3. 分包测试和基线（L4）

命令：候选 `pnpm -r --no-bail --filter !dsh-plugin-hub run test` exit **1**；基线同一命令 exit **1**。原始日志：`logs/gate-test-nobail.log`、`logs/base-test-nobail.log`；逐包 JSON：`artifacts/baseline-package-comparison.json`。**基线对照是可丢弃 base-wt（同 952447f9，自己独立 install/build），无补丁，不是用户主 checkout。**

| 包 | 基线 fail/pass/skip | 候选 fail/pass/skip | 失败文件（基→候） |
|---|---:|---:|---:|
| shared | 2/747/4 | 0/749/4 | 2→0 |
| notifier | 20/1695/11 | 18/1697/11 | 8→7 |
| mcp-manager | 21/1965/0 | 12/1978/0 | 8→4 |
| provider-usage | 8/3779/8 | 6/3781/8 | 6→4 |
| verify-isolated | 13/364/10 | 0/388/0 | 1→0 |
| 合计 | 64/8550/33 | 36/8593/23 | 25→15 |

注意：候选修改 21 个测试文件，所以 fail 少 28、pass 多 43 不等价于 28 个产品 bug 被修复；例如 verify 测试期望/覆盖有改动。只能说明「相比基线少」，不能从计数推出产品质量提升。

### 3.1 反复簇（candidate 首跑 36 中的 33：notifier 15 + mcp 12 + provider 6）

- **Notifier 15**：`client-dom/apply-lifecycle.test.ts` 6（卸载清理、出错降级清理、locale 绑定等）；`unit/channels/capabilities-real-port.test.ts` 6（探针真调 `gdbus`/`dbus-send`/`busctl`，Windows PATH 缺工具/输出契约不符）；`unit/channels/system-temp.test.ts` 2（期望文件 0o600、目录 0o700，Windows stat 读到 0o666/0o777；symlink EPERM）；`unit/upgrade/legacy-shape-service.test.ts` 1（用 chmod 撤写权限来制造写失败，Windows 无同语义）。
- **MCP 12**：`unit/file-io.test.ts` 5（mode 0o600/0o644/0o700、目录为 rename 目标失败模拟、写链恢复）；`unit/unit-shape-store-save.test.ts` 4（tmp 清理、EPERM/EBUSY 重试、显式路径 0o600）；`unit/catalog.test.ts` 1（写回失败清理）；`unit/upgrade/storage-layout.test.ts` 2（mode 和空形态）。属文件系统/权限夹具簇；其中 assert 的期望与本机 stat 不同，不能据此改安全 mode 断言来取绿。
- **Provider Usage 6**：`integration/history/composition-root.test.ts` 1（mode 0o600 读到 438=0o666）、`integration/upgrade/upgrade-chain.test.ts` 1（同）、`unit/report/report-executor.test.ts` 2（目录/文件私有位）、`unit/registry/registry-pure.test.ts` 2（POSIX `/a/b` 路径与大小写/分隔符；不是全部由权限）。Windows 上 `atomicWrite` 虽用 icacls 收紧，Node `stat.mode` 不能反映 Windows ACL，所以不能通过看 mode 断言证明 ACL 成功或失败（ACL 真探针另见 4.2）。
- 判断：33 个是「本轮首跑固定簇」。是否在所有 Windows 并发度上都 100% 确定未做全组合；r4 同簇已存在，倾向环境/夹具而非候选回归。不能将「Windows 失败」转写成「Ubuntu CI 失败」。

### 3.2 Notifier 时序轮换（R5-TEST-02）

- 首跑（`logs/gate-test-nobail.log`）在固定 15 之外多 3：`integration/real-context-lifecycle.test.ts`（期望 `['turn-end','done']` 实得 `['done']`）、`unit/stores/status.test.ts`（`pollUntil: 第二次落盘 在 2000ms 内未成立`）、`unit/api/stream.test.ts`（200 条上限首帧仍在，期望第 201 条挤出；轮换原因未定）。
- 根目录按两个文件精确重跑：`pnpm exec vitest run packages/dsh-notifier/test/integration/real-context-lifecycle.test.ts packages/dsh-notifier/test/unit/stores/status.test.ts` → exit **0**，39/39 pass，4.12s（`logs/retest-notifier-new-failures.log`）。
- 再跑完整 notifier：exit **1**，**16 fail / 1699 pass / 11 skip（105 files，5 failed）**（`logs/retest-notifier-full.log`）。固定 15 保持；首跑中两个文件转绿、api/stream 转绿，另见 `real-context-events` 的 1 个时序失败。故 notifier 的失败集合会随并发轮换；r4 是 16（15+api/stream），r5 首跑 18，重跑 16。不能把 35→36 或 16→18 当稳定产品回归信号。
- 修复归因尚未定，不因单跑绿就关闭；应把实际异步等待/超时/全局共享状态建为独立防 flake 任务，避免简单加大 timeout 掩盖。

### 3.3 其它调用事实

- 直接 `pnpm test` exit 1 较早停；要完整计数用 no-bail 命令。主控没有为「追绿灯」改任何 package test 或断言。
- 前置依赖：`pnpm install --offline --frozen-lockfile` 两个树均 exit 0，`pnpm build` 均 exit 0；所以分包失败不是未安装/未构建。
- R4 历史日志中有 35 个分包失败；本轮首跑 36，不凭单次净差归因；R4 的 113 个脚本失败另见第 5 节。

## 4. 定向跨模块证据（本轮的边界）

本轮按 02-deepseek.md 只允许追加 MCP 可见性与 ACL 两项定向调查；不重跑全部业务矩阵。下列以子代理报告和原始日志为准，主控只采信有证据的范围，未定者保留未定。

### 4.1 MCP 可见性（BUG-MCP-01）：本轮未复现，保留 R4 原证据

- 隔离与夹具：子代理在候选安装的独立 profile、本地 mock LLM（127.0.0.1:10400）、隔离 host（10401）和浏览器（10402）中，添加 project 级真实 stdio echo，本地 `hp-echo-1` 5 个工具。样本是空 server、加 server、host 重启恢复、server 启停、工具级启停前后的 26 次模型 tools 请求（13 个状态，每状态两次）。证据 `subagents/host-probe/REPORT.md` §A、`logs/13-states.json`、`logs/13-*-request.json`。
- 可见性与执行：空 server 模型 tools=37（含 ws_mcp_* 四件套，mcp__=0）；加 server 后 40 / 0；重启 host 后仍 40 / 0；26 个样本 `mcp__*` 全为 0，`ws_mcp_list` 均为 1 server / 5 tools。允许时 `ws_mcp_call` echo 返回真实 echo；`PATCH /api/dsh-mcp/servers` 禁用 server 或禁用 echo 后 ws_mcp_call 被拒绝且 where 仍可用，恢复后 echo 成功。重启后 project server 自动连接，项目归属正常。
- 证据边界：R4 的 45 项 tools 中 5 个 `mcp__ui-proj-1__*` 泄漏与直呼成功仍是历史事实，本轮无法复现不代表已修；补丁没有为此改源码。rc.3 `restrict` 只隐藏 inherited tools，但**没有证据证明 R4 泄漏是“自身 scope 注册”造成**，不能把该语义直接定为已证根因。
- 未测：真正经 UI 切换活动工作区（本轮只改插件 session 投影，ws_mcp_list 仍返回原项目）、R4 的 UI 添加含中文空格 serverCwd → 重启后 servers=[] → 再恢复的原序、插件启停、跨 agent 并发、直呼隐藏 mcp__ 名。最小后续是按 R4 原序取 1 次，同时抓 agent/created 时注册名、restrict/deny 快照与 phase；复现前不改实现。

### 4.2 Windows ACL #13（USG-BUG-02）：atomicWrite 有效，但多数实际文件仍继承宽松 DACL

- 本轮合成目录：只读引用候选 `atomicWrite`，在自建可丢弃的私有父和 Everyone 宽松继承父（含已有继承文件的覆盖）中测试；final 均 `AreAccessRulesProtected=true`，仅当前用户 SID FullControl；父目录 ACL 未被改，无 tmp 残留。复现 R4 U-S15/U-S16 的局部成功。
- 本轮隔离 host 实际 12 个存在的状态/数据文件中，**3 protected / 9 inherited**：protected 为 usage 的 reports/config.json、reports/last-run.json、.upgrade-version；inherited 为 mcp-manager 的 mcp.json、user-state.json、catalog-summary.json、catalog/<id>.json；notifier 的 status.json、history.jsonl、seq.json；usage 的 trend/details/2026-12-18.jsonl；另 storages/workspace.json 属宿主参考文件。包目录自身也 protected=false、8 条继承 ACE。证据 `logs/acl13-probe.json`（仅元数据）。
- R4 实测 4/11 protected、其余 7/11 inherited 是支持证据；本轮未覆盖未生成的 notifier/config.json、usage/user-adapters.json 等（历史已抽样）。Windows 的 Node mode 不等于 ACL。
- 耗时（同目录 warm、顺序、小文件、n=12）：候选 atomicWrite 均值 31.8 ms（29.4–35.4，中位 31.4）vs baseline 1.9 ms（1.2–2.8，中位 2.2），约 17 倍、+30 ms/写；R4 为 37.8 vs 1.5 ms。方向和量级一致，不能外推并发、网络盘或大文件，也不是单独缺陷。
- 裁决：是 **“atomicWrite 逐文件收紧、其他写路径继承 DACL、README 用 POSIX 0600/0700 口径无 Windows 限定”的混合范围问题**，不是目录已兜底。若 #13 仅承诺 POSIX，应修正文档前提；若 Windows 也要仅 owner，需由维护者决定在插件私有目录一次性设 owner-only 保护或逐敏感写点收紧。不得撤除现有 atomicWrite 保护、直接在真实 ~/.dsh 推广 icacls 或改用户目录。最小回归：合成私有/宽松父覆盖每条写入，断言最终 DACL owner-only、父不变、无 tmp，并记录耗时。

### 4.3 未重跑的 R4 缺陷（历史证据）

- R4 `issues.md` 的 9 个缺陷（HIGH 3：BUG-MCP-01、USG-BUG-01、USG-BUG-02；MEDIUM 5：BUG-MCP-02、BUG-MCP-03、USG-BUG-03、V4-BUG-01、V4-BUG-02；P3 1：F-R4-NOTIFIER-01）针对同一候选 patch（本轮 patch-id 与 R4 一致），没有源码修复可关闭它们。本轮 L5 只复核两项，其它是「未重跑，不撤销」，不把「没测」写成 PASS。
- R4 观察：重复注册未 fail-loud（OBS-REG-01）、Verify no-skip-button 重探、rc.3 开始使用弹窗 inert、Provider 零 import 文档契约、Notifier 发送测试后历史刷新（r4 6/6 失败），以及默认 registry 聚合安装风险。分别归业务/Verify/L6/发行，不是 shared 共用根因。

## 5. 工程脚本自测（`pnpm test:scripts`）

子代理独立核验全文与每个 file:line 证据：`subagents/scripts-audit/REPORT.md`（237 行），日志在其 `logs/`。这是对本轮 RUN 的证据引用，不改产品、门禁或旧证据。

- 对账（R4 `gate-test-scripts.log`）：`tests 1512 = pass 1397 + fail 113 + skip 2`。失败分布：observe-workflow-exec 32、red-line-approval 22、orphan-baseline 19、ci-artifact-order 7、verify-scripts-index 6、changed-test-packages 4、verify-dir-imports-criteria 3、mutation-ledger 3、dts-cordis-merge-lib 3、verify-docs-agent-docs 2、verify-dir-imports-s0 2、mutation-plan 2、gate-wiring 2、verify-docs-typecheck 1、threshold-monotonic 1、stryker-conf-layers 1、mutation-topology-coverage 1、gate-wiring-lib 1、forbid-src-tests 1，共 18 文件、113。
- 聚簇闭合：A 51 = observe 32 + orphan 19（Windows 无 POSIX sh/subprocess/PATH 夹具）；B 5 = ci-artifact-order 缺 `jq`；C 12 = 测试自身把 Windows 裸绝对路径当 ESM specifier/--import 或未归一比较（ESM 7 分布 mutation-ledger 3 / mutation-plan 2 / stryker-conf-layers 1 / forbid-src-tests 1；dts 3；docs-typecheck 1；topology-coverage 1）；D 43 = 门禁/维护脚本在 Windows 未归一化（red-line 22 + threshold-monotonic 1；verify-scripts-index 6；changed-test-packages 4；dir-imports criteria 3 + s0 2；verify-docs-agent-docs 2；gate-wiring 2 + lib 1）；E 2 = ci-artifact-order 的 t.after 清理 EPERM，未定。
- **同环境同命令 base=cand，不是新回归**：候选与基线 `node --test` 三组都 exit 1：observe 34 tests 2P/32F，red-line 48 tests 26P/22F，orphan 31 tests 12P/19F，与 R4 同计数。补丁没有改这些测试或代码。原 R4 的 113 是历史读数，不能把它等同于本轮全量同口径。
- **本轮候选全量另读数（仅 cand-wt，直接 node，不是 pnpm）**：`node --test scripts/test/*.test.ts` 1512 tests、1392P/118F/2S、exit 1。比 R4 多 5 fail：ci-artifact-order 同受缺 jq harness 影响且多 1（8 vs 7，未细归因）；新增 4 文件各 1：pack-check-scope、pack-check-exports-types（`spawnSync pnpm ENOENT`，高度疑似直接 node 调用无 `npm_execpath`，round-4/主控按 pnpm 会带上）；service-contract-wiring（tsc 找不到 dsh-notifier，副本未 build，lib/index.js 不存在）、bundle-host-x1（可能同因未 build）。未完成 pnpm wrapper 同口径复跑，以上是未证实回归的候选读数，报告 §3.1 明列。
- A 根因示例：`scripts/test/observe-workflow-exec.test.ts:40` spawn bash；`:24-34` 写无扩展名 bash/gh stub；`:44-49` 用冒号拼 PATH，Windows 下 node 找不到或 gh stub 未命中。`scripts/test/orphan-baseline.test.ts:97-108,112-124` 写无扩展名 sh/gh stub 并 exec sh，PATH 多处冒号；Windows 落回真实 gh 报 401/404，见 `spawnSync sh ENOENT`。不是观察到 workflow 或 orphan 的业务逻辑错误。
- B：`scripts/test/ci-artifact-order.test.ts:68-75` 用 bash 跑 workflow 的 jq 步骤；本机 Git Bash PATH 无 jq，5 个断言报 `jq: command not found`；另外 2 个 EPERM 在清理 after，未定因。
- C：ESM 例 `scripts/test/mutation-ledger.test.ts:405,409`、`mutation-plan.test.ts:188,192`、`stryker-conf-layers.test.ts:437-445`、`forbid-src-tests.test.ts:21-25`；dts-cordis-merge-lib 3 在 `:177/:196/:215` 用反斜杠路径对 POSIX 字面；verify-docs-typecheck `:74` 用 `SCRIPTS + sep` 比 tsc 正斜杠；mutation-topology-coverage `:771` globSync 返回反斜杠。均应归一、不改严格断言。
- D（真实 Windows 本地门禁缺陷，仅本地脚本面）：`scripts/gate/red-line-approval.mjs:344-345` normalizePath 保留反斜杠，22 失败；`verify-scripts-index.mjs:66` INDEX_REL 用 join 反斜杠，6；`scripts/ci/changed-test-packages.mjs:239` slice 得反斜杠不与 POSIX testFiles 匹配，选包扩大，4；`verify-dir-imports.mjs:975` 用 `rel(...).startsWith("client" + sep)` 但 rel 已 `/`，client 子面恒不覆盖，3+2；`verify-docs.ts:209` relative 未归一，2；`scripts/lib/gate-wiring-lib.ts:371` normalize key 反斜杠，3。主控已独立实测 dir-imports 硬闸两包 21 条、usage soft 19 条为同一根因，见 §2。
- 影响：A/C/D/E 只证明 Windows 本地 `test:scripts`/工具链失败，不是运行时产品回归；CI 的 `ci.yml`（Ubuntu+Node24）会跑 `test:scripts`，`release.yml` 本身不直接跑 test:scripts（承 CI 把关）。不能据 Windows 失败断言 Ubuntu 必红，也不能因 Linux 配置跳过归因；A/B/C/E 的 70 个测试/环境失败与 D 的 43 个 Windows 工程门禁缺陷应分开另开平台支持事项，不是候选优先修项。
- **Linux 部分对照（报告 §7）**：WSL Ubuntu-26.04，用户级 `/tmp` 的复制 cand-wt（仅 install，无 build；刻意不带 `.git`），公开 Node v24.11.0（宿主下载、WSL 解压），PATH 前置 node/bin 后直接 `node --test`：observe **34/34、exit 0**；red-line **48/48、exit 0**（Windows 的 32/22 失败消失，支持 A 与门禁 Windows 归一化归因）；orphan **30/31、exit 1**，唯一失败是副本无 `.git` 报 `fatal: not a git repository`，属复制限制；ci-artifact-order **0/8、exit 1**，WSL 无 jq，无法验证。WSL 无 pnpm/vitest/网络，未跑 Linux 全量 scripts、35 个 vitest 失败、npmlayout 或 gate:changed；不能宣称 Linux 全绿。**留存缺口**：WSL 原始日志被清理，未能拷回，只有 `subagents/scripts-audit/logs/linux-results-captured.txt` 的计数/错误摘录；报告说明不能提供原始全量日志。补测最小命令：Ubuntu Node 24 + pnpm 11.21.0 + jq 的完整检出（保留 .git）→ install → build → `pnpm test:scripts`，另跑 `pnpm verify:npmlayout`、`pnpm gate:changed` 并留存日志和 exit。

## 6. 已清除或非缺陷的观察

- 在没 build 的 base-wt 跑 `verify-shared-fanin` exit 2（枚举不到 shared 的生成物）属于 fail-closed 的调用前提，不是消费者缺失；build 后同命令 exit 0。报告 `layers.md` 记前置。
- Windows `pnpm` shim 的 `where` 只找到 `.cmd`；命令 shell 中可用是 shim 生效，不代表 `child_process` 能直接执行。`logs/windows-gate-probes.log`。
- 命令拼错 cwd 造成 vitest `No test files found` exit 1 的探测作废，已重跑有效命令；未把错误调用记产品结果。
- 在未构建的 base 上 `git apply --check`、构建、测试全部只在一次性 worktree；无用户 profile 写入，无真实外部发送。
