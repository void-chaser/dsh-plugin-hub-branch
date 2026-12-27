# Windows W3-C：集中业务验证、有限修复判定与第八轮总结

- RUN：`w8w3c-20261220-175530`
- 日期：2026-12-20（Asia/Shanghai）
- 模式：含有限修复（单 Agent 串行执行；当前会话禁用原生子 Agent 工具，未另开 W3-D / W3-E）
- 平台：仅 Windows 原生隔离环境（Linux、WSL、Docker、lab-host、NAS 继续暂停）
- 结论：**已测范围内未发现需要本轮修改源码的新增产品缺陷（产品修复数 = 0），源码候选树与 `group-B-w3bfix` 五包维持原样。** 存在明确未测项与环境限制（`pwsh` Windows 沙箱 ACL 阻断在线审批点击 0→1、`verify-isolated.mjs` 硬编码拒绝 rc.4、桌面弹窗/声音/真实凭据/跨平台未测），因此**不宣称正式支持 rc.4、不关闭 HIGH 跟踪、不放行合并与公开发行**。

## 1. 输入核验与候选保护

| 项目 | 核验结果 |
|---|---|
| `main/`（只读） | `952447f9eda5ad6f388d12484fc1238dfe413d06`，0 项变更 |
| 候选工作树 `worktrees/w8-w3b-fix-20261220-165400` | detached `952447f9`，74 项未提交变更未动 |
| 候选树链 | `952447f9` → `PAAB 8db38dc3` → `W2-D 94eec288` → `W3-B Fix a62a25398248f554a7e2ac4c03d10fac79745216` |
| W3-B Fix 增量补丁 | `w3bfix-bug-mcp-01-increment.patch`，38,284 B，SHA-256 `23D3018C9BFFB82D244C7C789D428C787B5A5E067474C4994C8A0EDCEF99877B`（复算一致） |
| 历史工作树 `worktrees/w8-w2d-20261220-150951` | 67 项未提交变更未动 |
| 冻结实验五包（`w8w3bfix-20261220-165400/artifacts/group-B-w3bfix/`） | 逐包复算全部一致（下表） |

| 归档 | 字节 | SHA-256 |
|---|---:|---|
| `wingsky-1-dsh-mcp-manager-0.2.13.tgz` | 331436 | `B9946D3E0463C05BD237F27371324ACAE3519CC24AE29F2D05D3C2E34F79F82F` |
| `wingsky-1-dsh-notifier-0.2.13.tgz` | 405743 | `D78701B47B1B85EE9E88C568F281F27864707D5D4B4A12668C87341FE2211FFE` |
| `wingsky-1-dsh-plugins-all-0.2.13.tgz` | 7007 | `AF6F56241448BF419F4A6C3BB22FA90EC9D81F5D5BA422DE1BC3473C245E1E1D` |
| `wingsky-1-dsh-provider-usage-0.2.13.tgz` | 419465 | `83E4D3D8DFEF7B49CB4ABE15D8EB398027F47E8F0489F5FC0DB349D64DE2A160` |
| `wingsky-1-dsh-verify-isolated-0.2.13.tgz` | 98996 | `839A210098A5EDF65850AE0A3E9C0AEF644993572FD8B8F58A7842A242613AD5` |

顺带只读核验 W3-B Fix 审查注记的 `scripts/data/dir-imports-baseline.json` 差异：`dsh-mcp-manager` 为 `leafValueEdges 19->20`、`fileValueEdges 158->159`、`crossModuleRefs 194->195`；`dsh-notifier` 出现 `crossModuleRefs 132->131`（无 Notifier 源码差异）。本轮未修改该基线，留待后续合并前核对。

## 2. 定向契约单测与集成测试（隔离 TMP，只读候选工作树）

| 包 / 专项 | 范围 | 结果 | 退出码 | 日志 |
|---|---|---|---:|---|
| Notifier | 6 文件（`notify-session`、`redact`、`events/session`、`real-context-events`、`real-context-assembly`、`real-context-lifecycle`） | 114 passed / 0 failed | 0 | [notifier/unit-tests.log](notifier/unit-tests.log) |
| Provider Usage（USG-BUG-01） | 3 文件（unit + integration `provider-name-safety`、`trend-shard-row`） | 36 passed / 0 failed | 0 | [usage/reserved-key-tests.log](usage/reserved-key-tests.log) |
| Verify Isolated | 1 文件（`provider-usage-probe.test.ts`） | 34 passed / 0 failed | 0 | [verify/unit-tests.log](verify/unit-tests.log) |

注：早期一次误传空过滤参数的 vitest 触发了全仓 306 文件跑测（17 failed / 289 passed，[usage/unit-tests.log](usage/unit-tests.log)，exit 1），已归档为调试记录，不作本轮定向通过依据，已由上述 3 文件 36/36 定向日志替代。

## 3. 双 RC 逐插件业务契约矩阵（正式采纳槽 `-03`）

两槽均经各自官方 `runCli()` 默认生成 `nodeLinker: hoisted`、`autoInstallPeers: false` 安装 `group-B-w3bfix` 五包（安装锁 SHA-256 同为 `cfdc8493393ffcad7f9cf125a9fb0787889d33c03d52cccd1a10c3236c47b337`）；仅为启动隔离自定义 Web profile，在隔离副本增补宿主预装 `dsh-web-app`。机器汇总见 [audit/matrix-summary.json](audit/matrix-summary.json)，退出码见 [audit/exit-codes.json](audit/exit-codes.json)。

| 契约维度 | `rc.4`（`rc4-all-w3c-03`） | `rc.3`（`rc3-all-w3c-03`） | 证据 / 备注 |
|---|---|---|---|
| 官方默认布局安装 | init `0` / install `0`（1558 ms） | init `0` / install `0`（1579 ms） | [rc4 install](hosts/rc4-all-w3c-03/install-result.json) / [rc3 install](hosts/rc3-all-w3c-03/install-result.json) |
| MCP 实验制品身份复用 | `lib/index.js` = `491ff949…e03aeb` | `lib/index.js` = `491ff949…e03aeb` | 与 W3-B Fix 一致；边界安全证据复用 W3-B Fix |
| Plugins All 初始激活 | `skills/list` 200（6 项），`dsh-verify-isolated` = 1、`modelInvocable=true`、路径落本槽；4 插件 health/config/servers/stats 均 200 | 同左（全 200，`verifyCount=1`） | [rc4 result](hosts/rc4-all-w3c-03/evidence/w3c-slot-result.json) / [rc3 result](hosts/rc3-all-w3c-03/evidence/w3c-slot-result.json) |
| Plugins All 重启后保持 | `skills/list` 200，`verifyCount=1`；4 插件接口均 200；`consoleExceptions: []` | 同左；`consoleExceptions: []` | 同上 |
| Notifier 配置关闭外发 | `PUT /api/dsh-notifier/config` 200；实读 `config.json` 中 `system.enabled=false`、`popup=false`、`sound=false`；`history.jsonl` 中 `systemInvoked=false`、`browserSkippedByConfig=true` | 同左 | 见下方注记 1 |
| Notifier 核心事件与持久化 | `history` `0→2→3→5`（`turn-end`, `done`, `question`, `turn-end`, `done`），重启后保持 `5` | 同左（`0→2→3→5`，重启保持 `5`） | [rc4 history](hosts/rc4-all-w3c-03/home/dsh/@wingsky-1/dsh-notifier/history.jsonl) / [rc3 history](hosts/rc3-all-w3c-03/home/dsh/@wingsky-1/dsh-notifier/history.jsonl) |
| Notifier 会话归属（A→B） | `questionVisibleOnA=true`，`questionLeakedToB=false` | `questionVisibleOnA=true`，`questionLeakedToB=false` | 隔离回环会话实测 |
| Notifier SSE 重连去重 | `-03` 记录 `hello` 且 `replayedAfterReconnect=0`；参考 `-02`（browser 开启）记录 `["hello","done","question"]`、`maxSeqH1=3`、`replayedAfterReconnect=0` | 同左（`-03` `replayed=0`；`-02` `maxSeqH1=3`、`replayed=0`） | 两槽均无重放 |
| Notifier 在线审批点击（0→1） | **未实测（环境限制）**：`pwsh` 报 `sandbox-local: windows-acl workspace grant failed: Win32Error: SetNamedSecurityInfoW failed (Win32 5)` | **未实测（环境限制）**：同左 Win32 ACL 错误 | 非插件缺陷，见第 5 节 |
| Usage 保留键拒收（USG-BUG-01） | `inspect`/`add` `__proto__` **422**（`对象原型保留名`）；`add` `constructor` **422**；`select` `__proto__`/`constructor` **400** | 同左（422 / 422 / 400 / 400） | `host-h*.stderr.log` 同步打印拒收诊断 |
| Usage 合法 `prototype` 键 | `add`/`select` **200/200**，`/stats?provider=prototype` **200** | 同左（200 / 200 / 200） | — |
| Usage 既有 own `__proto__` 保留与重启持久化 | 重启后实读 `$DSH_HOME/dsh-provider-usage/adapter-state.json`：含 own `"__proto__":"legacy-own-proto-adapter"`、`"synthetic-keep":"keep-adapter"`、`"prototype":"valid-prototype-adapter"` 及 3 内置键 | 同左（逐字一致） | [rc4 adapter-state](hosts/rc4-all-w3c-03/home/dsh/dsh-provider-usage/adapter-state.json) / [rc3 adapter-state](hosts/rc3-all-w3c-03/home/dsh/dsh-provider-usage/adapter-state.json) |
| Usage 假凭据环境变量脱敏 | 唯一标记 `W3C_USAGE_FAKE_KEY_9X7K2M` 在 API、UI、宿主日志及 `2026-12-20.jsonl` 中计数均为 **0** | 同左（均为 **0**） | 注：`-02` 中合成适配器自行在 `fetchData().note` 原样回显假密钥并落盘，属“适配器即全权限”预期边界 |
| Verify Isolated `SKILL.md` 注册 | 唯一（1 项），SHA `5ac43bd5…4578ab1` | 唯一（1 项），SHA `5ac43bd5…4578ab1` | — |

注记 1：`-03` 的 `w3c-slot-result.json` 中 `systemDisabledVerified` / `notifierSystemStillDisabled` 字段记录 `false` 仅因测试脚本误读 `cfgAfter.json.config.channels` 而非 `effective.channels`；直接审计落盘 `config.json` 与 `history.jsonl` 确认 `system.enabled=false`、`systemInvoked=false`、`browserSkippedByConfig=true`（见 [audit/matrix-summary.json](audit/matrix-summary.json) 的 `rawHistoryAudit`）。

## 4. Verify Isolated 实机脚本执行证据

脚本 `verify-isolated.mjs`（SHA-256 `277807f7253084a35767fe529d4ea5d276b9ccd2cbd3a4f96692f2891944d94c`）经隔离 `dsh.cmd` + `pnpm.cmd` shim 实跑，外部哨兵文件 [verify/sentinel-outside.txt](verify/sentinel-outside.txt) 前后 SHA-256 同为 `2de5e791fa9b1773db6e05fa2847c0e05fedc894a44d4f5a242210f1b82101e7`（未改动）。汇总见 [verify/verify-exec-summary.json](verify/verify-exec-summary.json)。

| 用例 | 退出码 | 耗时 | 临时目录残留 | 关键观测 |
|---|---:|---:|---|---|
| `01-help` | 0 | 132 ms | `[]` | 帮助文本明确写明目标版本 `0.3.0-rc.3` |
| `02-rc3-probe-clean` | 0 | 7470 ms | `[]` | 创建隔离 `dsh-verify-di4l5g` / `verify_5e498521` / 端口 `1369`，就绪断言通过；`--probe-provider-usage` 如实输出 `未验证（无凭据）` skip exit 0 并完整清理 |
| `03-rc3-controlled-fail` | 1 | 2538 ms | `[]` | 不存在插件诚实失败并完整清理 |
| `04-rc4-version-check` | 2 | 410 ms | `[]` | 诚实拒绝：`实际版本: 0.3.0-rc.4；期望版本: 0.3.0-rc.3` |

## 5. 问题分类（历史缺陷 / 宿主门控 / 环境限制 / 新增回归 / 未测项）

| 分类 | 项目 | 说明与证据 |
|---|---|---|
| **新增回归** | 无（0 项） | 已测双 RC 范围未发现新增产品回归；无需修改源码或重打包 |
| **宿主版本硬编码门控** | `verify-isolated.mjs:168` 与 `provider-usage-probe.mjs:268-271` | 源码硬编码 `TARGET_DSH_VERSION = "0.3.0-rc.3"`，在 `rc.4` 运行时 exit 2 拒绝；`provider-usage-probe.mjs` 诊断文本亦锚定 `0.3.0-rc.3` |
| **历史缺陷（非本轮修复）** | `BUG-MCP-02`（聚合空白页浮窗遮挡）、`mainView` 冷加载首帧警告、12 个旧 Windows MCP unit 红灯 | 均已在前序轮次确认与 rc.3→rc.4 变更无关，按范围边界保留登记 |
| **已修复历史缺陷（保持）** | `W2-AGG-01`（W2-D）、`BUG-MCP-01`（W3-B Fix）、`USG-BUG-01`（R6 B） | W3-C 回归均维持有效 |
| **环境限制** | Windows `pwsh` 沙箱 ACL 报错 | 两版隔离宿主执行 `pwsh` 均触发 `Win32Error: SetNamedSecurityInfoW failed (Win32 5)`，阻断真实在线审批点击 0→1 |
| **环境限制 / 工具链** | Windows `.cmd` shim 弹窗预置提取警告 | `verify-isolated.mjs` 经 `.cmd` shim 启动时未能提取内测声明常量，诚实降级保留弹窗且未写同意记录 |
| **执行过程事故（已清理）** | 一次手动 `dsh.cmd` 调试误建 `USER_HOME\.dsh\profiles\verify_test_dbg` | 已立即删除并核实 `EXISTS=False`；另有早期 `-01`/`-02` 调试槽与空过滤 vitest 均明确标为 superseded |
| **未测项** | 真实在线审批点击 0→1、系统弹窗/声音/外部 webhook 投递、真实凭据探针、`rc.4` 下 Verify 脚本实跑、普通用户长期 profile、Linux/WSL/Docker/lab-host/NAS | 均不判定通过 |

## 6. 有限修复裁决

本轮授权“含有限修复”，但实际结果：**0 个插件触发修复条件，0 项源码修改，0 次重打包**。最终候选树仍为 `a62a25398248f554a7e2ac4c03d10fac79745216`，最终实验制品仍为 `group-B-w3bfix` 五包（SHA-256 见第 1 节）。

## 7. 第八轮 Windows 总结（四个核心问题）

### ① `rc.3` 与 `rc.4` 能否共用同一套插件制品？

**在已测的 Windows 原生隔离范围内，可以共用。** 同一套 `group-B-w3bfix` 五个 `.tgz`（逐字节同 SHA-256）在 `0.3.0-rc.3` 与 `0.3.0-rc.4` 均通过官方 `runCli()` 默认 `hoisted` 安装（同锁 SHA-256 `cfdc8493…`）、初次与重启激活、MCP `BUG-MCP-01` 边界复核（W3-B Fix）、Notifier 核心事件/会话归属/重连去重/持久化、Provider Usage `USG-BUG-01` 与环境变量假凭据脱敏、Verify Isolated 唯一 Skill 注册。但需保留边界：Verify 随包脚本 `verify-isolated.mjs` 运行时拒绝 `rc.4`（exit 2）；在线审批点击、桌面弹窗/声音、真实凭据与跨平台均未测。

### ② 正式兼容是否只需要调整版本声明？

**不是。** W2-B/C 证实补充 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"` 可越过官方安装器 peer 门槛，但后续轮次共暴露三项非清单问题：
1. 聚合生成补丁遗漏 Verify `dsh-skill-filesystem` provider 配置（`W2-AGG-01`，已在 W2-D 修复）；
2. 历史随机 ID 边界截断导致 MCP 可见性与执行守卫失配（`BUG-MCP-01`，已在 W3-B Fix 修复）；
3. `verify-isolated.mjs` 源码硬编码 `TARGET_DSH_VERSION = "0.3.0-rc.3"`（若未来正式支持 `rc.4`，必须显式适配脚本版本契约与 `SKILL.md`）。

### ③ 哪些业务代码确实需要针对宿主变化适配？

- **已确认的版本门控代码**：`packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs:168`（`TARGET_DSH_VERSION = "0.3.0-rc.3"`）及对应 `SKILL.md`、`lib/provider-usage-probe.mjs:268-271` 诊断文本。
- **未观察到 `rc.3 → rc.4` 宿主接口破坏**：Notifier、MCP Manager、Provider Usage 在已测范围内**零** `rc.4` 专属 API 破裂；`BUG-MCP-01`、`W2-AGG-01`、`BUG-MCP-02`、`mainView` 首帧警告、`USG-BUG-01` 均为跨 RC 一致的历史或集成问题，不是 `rc.4` 升级回归。

### ④ 未来 DSH 再次升级时，如何用最小必要成本完成兼容性判断？

1. **静态差异先行**：对比新版宿主的 `dsh-app-boot` 默认布局、`engines.dsh`/peer gate 策略，以及 `tools`、`session`、`user-approval`、`user-questions`、`skills` 契约与硬编码目标版本常量（如 `TARGET_DSH_VERSION`）。
2. **每目标 RC 单槽官方聚合安装 + 重启**：走官方 `runCli()` 默认布局，核对锁 integrity、解包 `lib/index.js` 哈希、Verify 唯一 Skill 注册与 4 插件 health/config 端点。
3. **只跑高风险安全与隔离回归**：MCP 归属边界（常规 + 尾 `_` + 内部 `__` + 禁用回读 + 跨工作区）、Notifier 事件/问题/审批与 SSE 重连去重、Provider Usage 保留键与 env 密钥脱敏、Verify `--help`/真启动/受控失败清理/版本门控。
4. **声明锁定与诚实边界**：清单与运行时双通过前保持正式 peer/catalog 锁定；不以单 RC 或纯清单结果外推正式跨版本支持。

## 8. 剩余风险、清理核验与停止说明

- **清理核验**：接受槽 `-03` 全部 4 个记录端口（`11881`, `12504`, `5394`, `11445`）无监听；无本批残留进程；误建 `verify_test_dbg` 已删除且 `EXISTS=False`；`main` 干净（`952447f9`）；`w8-w3b-fix`（74 项）与 `w8-w2d`（67 项）未动。
- **剩余风险与阻断**：12 个旧 Windows MCP unit 红灯与 39 步未跑、合并前需核对 `dir-imports-baseline.json` 中 Notifier `132→131`、W3-B Fix 留待核对的同对象重启/剩余单包-聚合组合、Verify 脚本 `rc.4` 版本门控、`pwsh` Windows ACL 环境下在线审批未实测、BUG-MCP-02 浮窗遮挡、Linux/NAS/WSL/Docker 未测。
- **归档与停止**：本批所有接受证据与调试记录的 SHA-256 见 [SHA256SUMS.txt](SHA256SUMS.txt)。本轮已完成并立即停止，交回主控审查；未提交、推送、合并、改线上 Issue、发布、关闭 HIGH 或启动任何下一阶段。
