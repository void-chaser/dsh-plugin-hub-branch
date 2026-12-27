# DSH Plugin Hub 第五轮独立验收报告

- 执行日期：2026-12-18（Asia/Shanghai），唯一运行号 `r5-20261218-003247`。
- 对象：main `952447f9eda5ad6f388d12484fc1238dfe413d06` + `research/rc3-acceptance/stabilization/rc3-stabilization.patch`；34 文件 +253/-73，SHA-256 `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F`，patch-id `cd48850d7f76a14edd6c5a739b6c8732c4613853`。
- 任务：[handoff/02-deepseek.md](../../../../handoff/02-deepseek.md) 第五轮公共基础核验与定向回归。本轮只验收、不改产品源码/断言/门禁/工作流/旧证据，未提交、推送、发布或动真实用户数据。

## 结论（先看这里）

**发布结论：NO-GO。** 公共运行基础健康，下一步不是重写 shared 或做全仓重构；两个 Windows 本地工程门禁缺陷是真实的新定位问题，独立修即可。R4 的安全 HIGH 未关闭，聚合的公开源版本/来源策略未决，完整 Linux/Node24 发行闸未在本轮实测，所以不能放行。

1. **L1–L3 健康**：shared 10 模块、26 次真实包引用，类型面 0，相对 upstream `fb6383ad` 无 diff；候选 build/typecheck/typecheck:scripts/lint/test:contract/pack:check 全部 exit 0；五包 tgz 与当前构建的 lib 哈希一致，manifest/依赖/版本/许可一致，聚合根与四子包一致。没有证据需要改公共运行时、宿主接缝、打包内联或驱动包版本。
2. **新增定位的是 Windows 工程工具链根因**：`local-gate --tier changed` 首步 `spawnSync pnpm.cmd EINVAL`，40 步 skip、exit 2；`verify:npmlayout` 四包 `execFileSync pnpm ENOENT`、exit 1；`verify-dir-imports` 因 `rel` 返回 `/` 却与 `"client"+sep`（`\`）比较，硬闸 21 条、usage soft 19 条批量把合法 client 面报 `uncoveredSrcFiles`，exit 1。这些是上游继承的 Windows 平台缺口，候选补丁未改相关代码，不是用户运行时故障，也不据此判 Ubuntu CI 红。
3. **分包测试不是干净绿**：候选首跑 36 fail / 8593 pass / 23 skip（15 文件失败），基线 64 / 8550 / 33（25 文件失败）。固定簇主要是 Windows mode/chmod/符号链接、缺 D-Bus 工具、时间戳/路径语义与 happy-dom。Notifier 首跑 18、单独重跑两例 39/39 pass、再完整跑 16（18→16 轮换，新增 real-context-events 1 个）；r4 的 35 也不是本轮稳定数。不能把少 28 个失败当成补了 28 个产品缺陷，也不能把轮换失败当已修。
4. **`test:scripts` 失败已归因，不是本轮新增回归**：R4 的 113 fail = 32 observe + 22 red-line + 19 orphan + 其余 40；子代理同环境同命令复跑前三组 73 项，base 与 candidate 逐项相同（32/22/19 fail，exit 1）。其根因为 Windows POSIX 夹具、缺 jq、测试路径/ESM URL，以及 43 个门禁脚本 Windows 路径归一化（与二层缺陷同类）。子代理另在未 build 的候选副本直接跑全量 `node --test scripts/test/*.test.ts`（非 pnpm wrapper），得 1392P/118F/2S、exit 1；比 R4 多 5 fail，报告把原因列为高度疑似的调用/前置差异而未证实回归。Linux/WSL Node24.11.0 只完成代表脚本：observe 34/34 exit 0、red-line 48/48 exit 0；orphan 30/31 exit 1（副本排除了 .git）、ci-artifact-order 0/8 因缺 jq 无效。未跑 Linux 全量，原始 Linux 日志未带回，仅有捕获摘录；不能由 Windows 外推 CI，也不宣称 Linux 全绿。
5. **阶段二仅两项**：ACL 本轮复证为混合范围问题：合成探针里 atomicWrite 三种前提都 protected 且仅当前用户，然而隔离 host 实际 12 个状态/数据文件中 3 protected、9 仍 inherited 宽松 DACL（R4 7/11 支持）。每写一次约 31.8ms vs baseline 1.9ms（同小文件 warm n=12，约 17x），不可外推全场景。MCP 本轮 26 个模型 tools 样本 `mcp__*` 均为 0，允许工具可经 `ws_mcp_call` 成功、禁用生效、重启恢复归属；但 R4 的直呼泄漏原证据有效、根因未定，本轮未复现不等于修复。
6. **发行风险仍在**：R4 的 USG-BUG-01（保留键 `__proto__` 破坏 enabled 状态）与 ACL/ MCP 高风险未关；包仍全为 0.2.13。本轮只核对 manifest/tarball/hash，没有重做安装；R4 记录默认源命中同名旧包（peer 0.2.2-rc.5）导致官方 add 回滚 exit 1，本地受控 registry 成功。若公开源已有旧 0.2.13，维护者须决定升版或明确受控来源，不能仅重传未变 aggregate。

明确回答四问、按「现在修 / 待确认 / 保留 / 延期」排的最小任务和回归范围：[decisions.md](decisions.md)。

## 1. 对象、隔离和实际执行

| 项 | 实际值 | 证据 |
|---|---|---|
| main | `952447f9eda5ad6f388d12484fc1238dfe413d06`；`git status --porcelain` 为空 | 本轮末检、handoff 第4节 |
| 候选 | main + 上述 patch，独立 cand-wt；`git apply --check` 0、apply 0、34 文件；与 R4 patch-id 相同 | `logs/install-cand.log`、`artifacts`、子代理报告 |
| 隔离 | Windows 11 x64，Node v26.15.0，DSH 0.3.0-rc.3（绝对入口 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`，未调日常 dsh.cmd），Cordis 4.2.1；每个 slot 独立空 cwd、DSH_HOME、DSH_AGENTS_HOME、profile、TEMP/TMP/TMPDIR | `logs/preflight-isolation.json`（exit 0）、`subagents/host-probe/REPORT.md` |
| pnpm | `packageManager: pnpm@11.21.0`；install 日志自报 11.21.0；shim wrapper --version 11.25.0，两入口事实已分栏 | `logs/install-cand.log`、`layers.md` |
| 安装 | base/cand 各 `pnpm install --offline --frozen-lockfile` exit 0；仅一次性 worktree，未复写用户开发树/旧 r4/r3 证据 | `logs/install-base.log`、`install-cand.log` |
| 证据位置 | 本 README、layers、failures、decisions；原始 logs/、artifacts/、scripts/、subagents/{scripts-audit,host-probe}/REPORT.md | 所有目录在本 RUN 下 |

隔离脚本：`scripts/env.ps1`、`scripts/env.mjs`；两份子代理各自在 `subagents/*/work` 或 `temp` 自建隔离目录/端口/profile/浏览器，只交证据给主控，未共享可写检出。本轮无残留服务（见末尾收尾）。

## 2. 真实门禁结果（候选临时工作树）

主控 build 槽 `logs/gates-results.txt`；原始 stdout/stderr 在 `logs/gate-*.log`。期望是仓库正常应通过；实际退出码原样记录：

| 命令（cwd=cand-wt） | 期望 | 实际 exit | 摘要 | 证据 / 置信度 |
|---|---:|---:|---|---|
| `pnpm build` | 0 | **0** | 5.1s | gate-build.log / 高 |
| `pnpm typecheck` | 0 | **0** | 3.1s | gate-typecheck.log / 高 |
| `pnpm typecheck:scripts` | 0 | **0** | 1.5s | gate-typecheckScripts.log / 高 |
| `pnpm lint` | 0 | **0** | 17.7s | gate-lint.log / 高 |
| `pnpm test:contract` | 0 | **0** | 2.8s | gate-testContract.log / 高 |
| `pnpm pack:check` | 0 | **0** | 4.5s | gate-packCheck.log / 高 |
| `pnpm test` | 0 | **1** | 早停；完整计数用 no-bail | gate-test.log / 高 |
| `pnpm -r --no-bail --filter '!dsh-plugin-hub' run test` | 0 | **1** | candidate 36F/8593P/23S，15 失败文件 | gate-test-nobail.log / 高 |
| baseline 同 no-bail 命令（base-wt） | 0 | **1** | 64F/8550P/33S，25 失败文件 | logs/base-test-nobail.log、artifacts/baseline-package-comparison.json / 高 |

额外 24 条 CI-like 命令（主控，`logs/gates-extra-results.txt`）：**21 exit 0，3 exit 1**。非零为目录导入 hard、目录导入 soft、npm layout；没有隐藏/跳过。其余覆盖 export-surface x3、shared-fanin、host-seams、usage-shape、contract、aggregate:check、stryker:check、format:check、forbid-*、docs:check、scripts index、coverage scope、prose counts、vendored binaries、ci-ism、plugin-locale。

### 2.1 Windows 本地门禁的两类根因

- **R5-GATE-01 pnpm 启动**：`node scripts/gate/local-gate.mjs --tier changed` 因改动面升为 pr，计划 41 步；首步 build 用 `spawnSync pnpm.cmd` 返回 EINVAL，GATE-FAULT，40 步 skip，最终 **exit 2**（本机正式 gate 不能完成，不是业务判红）。`scripts/gate/local-gate.mjs:49` Windows 选 `pnpm.cmd`、`:316` spawnSync；`scripts/gate/verify-npm-layout.ts:201` 与 `scripts/release/collect-tgz-evidence.mjs:161` 直接 `execFileSync("pnpm")`，Windows 仅 `.cmd` 导致 ENOENT。四包 `verify:npmlayout` **exit 1**；`logs/windows-gate-probes.log` 复现 `pnpm ERR ENOENT / pnpm.cmd ERR EINVAL`。
- **R5-GATE-02 dir-imports 分隔符**：`node scripts/gate/verify-dir-imports.mjs --package dsh-mcp-manager --package dsh-notifier` → **21 条、exit 1**；`--package dsh-provider-usage --soft` → **19 条、exit 1**；`logs/extra-dirImportsHard.log` / `extra-dirImportsSoft.log`。`scripts/gate/verify-dir-imports.mjs:774` 的 `rel` 把路径归一为 `/`，`:975` 却用 `startsWith("client" + sep)`（Windows sep=`\`）恒 false；探针 oldCondition=false、pathPrefixCondition=true。候选没有造成越界，也没有改此文件；这是 Windows 假红，保持门禁强度并修比较，不改基线。
- 最小修法建议在 decisions.md；本轮没有改脚本、没有收紧或放宽断言。

### 2.2 计数、轮换与历史读数（不要混为一个数）

- 本轮候选 no-bail：shared 0F、notifier 18F（首跑）、mcp-manager 12F、usage 6F、verify 0F。固定簇 33 主要是 Windows 模式/ACL stat、chmod no-op、symlink/rename 错误码、缺 `gdbus`/`dbus-send`/`busctl`、happy-dom `localStorage` undefined；详见 failures §3。
- 重跑 notifier 指定两例：从 repo root `pnpm exec vitest run packages/dsh-notifier/test/integration/real-context-lifecycle.test.ts packages/dsh-notifier/test/unit/stores/status.test.ts` → **exit 0，39/39 pass，4.12s**（`logs/retest-notifier-new-failures.log`）。之后完整 `pnpm --filter @wingsky-1/dsh-notifier test` → **exit 1，16F/1699P/11S，5 失败文件**（`logs/retest-notifier-full.log`）：fixed 15 保持，前两例转绿、`api/stream` 转绿，另见 `real-context-events` 1 个时序失败。首跑 18、重跑 16、R4 16；不能把单跑绿当修好。
- R4 历史 35 fail（notifier 16 / mcp 12 / provider 7）与 R4 113 scripts 已逐文件对账；本轮由子代理报告读取，不把它写成主控本轮重跑。候选改动了 21 个测试文件，因此 baseline→candidate 的 fail 差 28 不等于产品修复 28 项。
- `verify-shared-fanin` 在未 build 的 main 可 exit 2，是生成物前置缺失的 fail-closed，不是消费者缺失；build 后 exit 0（值面 10 模块/26 包引用/类型面 0）。

### 2.3 打包、来源与聚合

- `artifacts/aggregate-audit.json`：五包 tgz bytes 与 R4 对应文件一致，解包 lib 与当前候选重 build 哈希逐包一致，name/version 同源 manifest；mcp 331183B、notifier 411598B、usage 425985B、verify 100688B、aggregate 6838B，版本全部 0.2.13。aggregate 依赖四个 `@wingsky-1/dsh-*` 精确 0.2.13；无 aggregate peer；四子包无 runtime dependencies，第三方在 build 期内联并经 pack:check。
- 因此不是「构建 bytes 错」。R4 默认 registry 的安装回滚（旧同名 0.2.13、peer 0.2.2-rc.5）和本地受控 registry 成功仍是历史证据，本轮没重新安装/发布也未改版本。优先核对已有 manifest/锁/哈希后没有足够理由重复安装；来源/版本仍需维护者裁决，详见 decisions.md。

## 3. `test:scripts` 独立核验（R4 113 的归属）

子代理全文：[subagents/scripts-audit/REPORT.md](subagents/scripts-audit/REPORT.md)；主控已读并引用其证据，不是凭摘要猜。

- 对账 113 fail：observe 32 / red-line 22 / orphan 19 / ci-artifact-order 7 / verify-scripts-index 6 / changed-test-packages 4 / verify-dir-imports-criteria 3 / mutation-ledger 3 / dts-cordis-merge 3 / 余各 1–2（总和闭合，详见 failures §5 与报告）。
- 聚类：A 51 POSIX shell/stub/PATH 夹具；B 5 本机缺 jq；C 12 测试自身 Windows 裸路径/ESM URL 或分隔比较；D 43 门禁/维护脚本 Windows 未归一化；E 2 清理 EPERM 未定。A–E 合计 113。
- 同环境同命令 base=candidate：observe 34 tests 2P/32F、red-line 48 26P/22F、orphan 31 12P/19F，均 exit1；与 R4 同计数、补丁未改这些文件，非新回归。三组为 Windows 夹具假设，不代表 workflow/orphan 业务逻辑错。
- D 43 是真实的 Windows 本地门禁缺陷（例如 red-line normalizePath 反斜杠 22、verify-scripts-index 6、changed-test-packages 选包扩大 4、dir-imports 两 test 5、docs 2、gate-wiring 3 等）；只影响 Windows 开发工具链，CI Ubuntu 不一定复现。不要混在产品代码中修，更不要写基线豁免。
- 子代理对候选全量（仅候选）直接 `node --test scripts/test/*.test.ts`，不是 `pnpm test:scripts`：1512 tests、1392P/118F/2S、exit 1，日志 `subagents/scripts-audit/logs/cand-full-test-scripts.log`。原有 18 个失败文件全部再现且同 R4，唯 ci-artifact-order 本轮 8 而非 7（多一项未细归因）；另新增 4 文件各 1 fail：pack-check 两文件报 `spawnSync pnpm ENOENT`（直接 node 无 `npm_execpath` 的高度疑似）、service-contract-wiring 与 bundle-host-x1（审计副本只 install 未 build 的高度疑似）。未走 pnpm wrapper 同口径复跑，不能称候选回归，也不把 118 并入 R4 的 113 归因表。
- Linux 部分对照（WSL Ubuntu-26.04，公开 Node v24.11.0，独立复制副本，报告 §7）：修正 PATH 后 observe 34/34、exit 0；red-line 48/48、exit 0；orphan 30/31、exit 1，唯一失败是复制刻意排除 `.git` 导致 `fatal: not a git repository`（夹具限制，不算产品失败）；ci-artifact-order 0/8、exit 1 因 WSL 无 jq，不能用于判绿。WSL 无 pnpm/vitest/网络，未跑 Linux 全量。原始 Linux 日志未从 WSL 带回，只有 `logs/linux-results-captured.txt` 的计数/错误摘录；这是证据缺口，不能宣称 Ubuntu CI 已通。

## 4. 阶段二定向证据（仅 MCP 可见性与 ACL）

全文与命令/原始证据索引：[subagents/host-probe/REPORT.md](subagents/host-probe/REPORT.md)（111 行）。隔离 host 和 mock 均已由子代理停止。

- **MCP**：独立 profile/回环 mock 10400/host 10401/CDP 10402；空→添加 hp-echo-1（stdio，5 工具）→重启恢复→server 启停→工具级禁用/恢复，共 13 状态 26 个模型 tools 样本。tools 37（空）或 40（有 server），每次 mcp__=0，4 个 ws_mcp_* 在，ws_mcp_list 1/5 和项目归属正常；允许的 echo/where 真实执行，禁用后 ws_mcp_call 拒绝，恢复成功。重启自动重连原会话。**本轮未复现 BUG-MCP-01，不称修复**；R4 原证据保留、根因未定（rc.3 restrict 只限制 inherited，不能证明 R4 就是自身 scope 注册）。未测真正 UI 切换工作区、R4 原序（UI 加中文空格 cwd→重启 servers=[]→恢复 P）、插件启停、直呼隐藏内部名。
- **ACL**：自建 mkdtemp 合成父。候选 atomicWrite 在 owner-only、Everyone 宽松继承、已有继承文件覆盖三种情况 final all protected=true、仅当前 SID FullControl，父目录不改，无 tmp。隔离 host 实际 12 个文件 3 protected / 9 inherited：protected 3 个 usage 配置；inherited mcp-config/user-state/catalog、notifier status/history/seq、usage trend details 等，包目录 8 条继承 ACE。R4 的 7/11 inherited 同向。耗时 candidate mean31.8ms (29.4–35.4, median31.4) vs baseline1.9ms(1.2–2.8, median2.2) n12 warm，约17x/+30ms，R4 37.8 vs1.5ms；只适用于同小文件顺序写。裁决为**文档前提与逐文件实现不一致**，不是目录已兜底；范围/实现由维护者决定，不撤现有保护。
- R4 其余业务缺陷未重跑、不撤销；只记录下一批优先队列。

## 5. 范围边界、未验证与置信度

- **高置信**：对象/hash/patch-id、build/types/contract/pack/aggregate、Windows gate exit 2/1 与源码根因最小复现、25 个失败文件计数/复跑、ACL 合成与 host 文件元数据、MCP 本轮 26 样本无直呼名。
- **中置信**：ACL 单机 n12 耗时的绝对值；Notifier 并发轮换的表现（集合变化是实测，根因未定）；Linux 对照只跑代表文件，且 WSL 原始日志未保留，仅能引用子代理留存计数/错误摘录，不够证明全量 CI。
- **未验证/不能外推**：完整 Ubuntu Node24 CI/release（包括全量 `test:scripts`、全量分包、verify:npmlayout/gate:changed）；完整 82 场景重跑、全部插件 UI；真实 npm 默认源再安装/发布；R4 MCP-01 原序/触发条件；真正 UI 工作区切换；插件启停；ACL 跨机/非 NTFS/域/管理员/SYSTEM 读取、并发吞吐；未生成的 notifier config/user-adapters 等（R4 历史样本支持，不作为本轮实测）。
- 结果不是「全绿」也不是「全坏了」：运行基础多数绿灯且有真实制品证据；平台错误、测试基础设施与未关闭产品风险分开记录。

## 6. 可复跑命令（PowerShell；先改写到新的证据目录避免覆盖本轮原始日志）

以下辅助文件的参数/证据名写死在本 RUN：若复跑请新建 `round-5/<run2>` 并复制脚本改 RUN 常量，或者只读运行下列单条命令不重定向到旧日志。见 `scripts/env.ps1`、`run-gates.ps1`、`run-extra-gates.ps1`。环境为 Node v26.15.0、Windows x64。

```powershell
$RUN = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-5\r5-20261218-003247'
. "$RUN\scripts\env.ps1" -Slot reproduce
Set-Location "$RUN\temp\cand-wt"
pnpm install --offline --frozen-lockfile; $LASTEXITCODE
pnpm build; pnpm typecheck; pnpm typecheck:scripts; pnpm lint; pnpm test:contract; pnpm pack:check
pnpm -r --no-bail --filter '!dsh-plugin-hub' run test   # exit 1, 36F/8593P/23S
pnpm exec vitest run packages/dsh-notifier/test/integration/real-context-lifecycle.test.ts packages/dsh-notifier/test/unit/stores/status.test.ts
pnpm --filter @wingsky-1/dsh-notifier test
pnpm verify:npmlayout                              # exit 1, spawnSync pnpm ENOENT
node scripts/gate/verify-dir-imports.mjs --package dsh-mcp-manager --package dsh-notifier
node scripts/gate/verify-dir-imports.mjs --package dsh-provider-usage --soft
node scripts/gate/local-gate.mjs --tier changed   # exit 2, EINVAL -> 40 skip
```

基线对照：把槽切到 base-wt（它不是 main/用户树，无补丁）后 `pnpm install --offline --frozen-lockfile; pnpm build; pnpm -r --no-bail --filter '!dsh-plugin-hub' run test`，期望/实际 exit 0/1，64F/8550P/33S。主控结果文件是 `logs/base-test-nobail.log`，原始 JSON `artifacts/baseline-package-comparison.json`。

门禁 wrapper：`pwsh -NoProfile -File "$RUN\scripts\run-gates.ps1" -Slot <slot>` 与 `run-extra-gates.ps1 -Slot <slot>`；它们**会覆写**本 RUN 同名 results/log 文件，仅在新副本使用。完整结果表 `logs/gates-results.txt`、`logs/gates-extra-results.txt`。

子代理复跑：`subagents/scripts-audit/REPORT.md` 的 §3/§7（自建两树、`env.ps1 -Slot sa-*`、每文件的 node --test 命令；全量日志 `logs/cand-full-test-scripts.log`；Linux/WSL 结果和原始日志缺失限制见 §7，摘录在同目录 `logs/linux-results-captured.txt`）。`subagents/host-probe/REPORT.md` §0/§D（自建 `scripts/*.mjs`，注意一次性状态机/固定回环端口，按其顺序在隔离 home/profile 使用；`99-stop.mjs` 只停自己的 PID）。不要在原主控树重复运行其状态机。

## 7. 收尾

2026-12-18 00:51（Asia/Shanghai）实际末检，原始摘要 [logs/final-checks.txt](logs/final-checks.txt)：

- main HEAD 仍为 `952447f9eda5ad6f388d12484fc1238dfe413d06`，`git status --porcelain` 为空；补丁 SHA-256 仍为上述 `E8E3…4850F`。本轮未写 main、候选源码、断言、门禁或旧证据。
- 本轮隔离树：`temp/base-wt` 干净、`temp/cand-wt` 为 34 项候选补丁。开发树 `task/rc3-stabilize` 与第四轮 worktree 末检各 34 项未提交修改，保留未动；R5 一次性树和子代理树留作复跑证据，未清理。
- 子代理的 host、mock 与浏览器已停止（其 `99-stop.mjs` 记录 exit 0）。末检记录 PID 51060/2812/44104 均不存在；10400–10402 监听数为 0；按本轮 RUN 路径筛选的 node/msedge/chrome/dsh 进程数为 0。原有 GUI 的 4579 监听仍在，非本轮启动，未触碰。
- 本轮未启动需留驻的服务，无待清理的本轮后台任务。窗口/浏览器若复跑见 §6 子代理说明，只停自己的 PID，不触碰用户的 GUI。

## 8. 交付导航

- [README.md](README.md)：本报告、结论、真实门禁、命令、边界。
- [layers.md](layers.md)：L0–L7 每层证据/真实调用路径/消费者/是否阻塞。
- [failures.md](failures.md)：R5-GATE/TEST/DOC、R4 遗留、scripts 113 聚类、阶段二、未定项。
- [decisions.md](decisions.md)：四问、现在修/待确认/保留/延期、最小任务顺序与回归。
- [scripts-audit REPORT](subagents/scripts-audit/REPORT.md)、[host-probe REPORT](subagents/host-probe/REPORT.md)：子代理原始结论/命令/证据；主控引用并核过关键计数。
