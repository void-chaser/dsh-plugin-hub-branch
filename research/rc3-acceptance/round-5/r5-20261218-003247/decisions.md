# 第五轮裁决与下一批最小任务

- 日期：2026-12-18（Asia/Shanghai）。对象同 README：main `952447f9eda5ad6f388d12484fc1238dfe413d06` + 同一 34 文件 rc3-stabilization 补丁（SHA-256 `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F`）。
- 证据边界：本轮实测见 `layers.md`、`failures.md` 与两个子代理报告；R4 业务问题只有 MCP 可见性与 ACL 两项定向复核，其余是未撤销的历史证据，不是本轮 PASS。

## 0. 一句话裁决

**公共运行基础健康，不建议改 shared、构建内联、宿主接缝或做全仓重构；但存在真实的 Windows 本地工程门禁缺陷，且候选不满足发布条件，维持 NO-GO。** 可以让彼此独立的下一批工作按优先级开始，不需要先停下来重写公共基础，也不得把「公共层多数绿灯」当作发行放行。

## 1. 四个问题的明确回答

### Q1 公共基础是否真的需要改？

- **L1–L3 运行/构建基础不需要功能修改**：shared 值面确实被 4 个功能包的 26 次引用使用（10 模块，类型面 0），相对 upstream `fb6383ad` 无 diff；build/typecheck/contract/pack:check/aggregate:check 实测 exit 0；五个 tgz 的 lib 与当前构建一致、依赖清单正确。没有证据表明 0600 断言失败是 shared/runtime 写错，或需要改 DSH 宿主。保持。
- **需要改的是仓库工程门禁在 Windows 的实现**：R5-GATE-01（子进程启 `pnpm`/`pnpm.cmd` 失败，local-gate exit 2、verify:npmlayout exit 1）与 R5-GATE-02（`verify-dir-imports` 的 `rel` 输出 `/` 却与 `client\` 比较，硬/软闸 exit 1）。`test:scripts` D 簇另有 43 个同类的 Windows 路径归一 / 门禁消息问题。它们是真缺陷，只影响 Windows 本地维护工具链；补丁未改该面，upstream 同源，不是运行时用户回归。若维护者支持 Windows 本地 gate，这些应另开工具链修复；不能用改断言、跳过或写入基线豁免处理。
- **Linux 只完成代表脚本对照**：WSL Ubuntu + 公开 Node24.11.0 的独立副本中，observe 34/34、red-line 48/48 通过，支持这两组 Windows 假红归因；orphan 30/31（副本无 `.git`）、ci-artifact-order 0/8（缺 jq）是副本限制，不作产品判红/判绿。原始 Linux 日志未带回；没有跑完整 Linux scripts/vitest/npmlayout/gate，不能宣称 Ubuntu CI 已绿。完整 Linux 取证命令已交付。

### Q2 哪些失败会阻塞用户、CI 或发行？

- **阻塞用户的安全/数据正确性**：USG-BUG-01（HIGH）经正常 UI 可把 `__proto__` 当 provider 名接受，enabled 丢键、状态损坏且刷新不恢复（R4 实测；候选未改源码，本轮未重跑）。USG-BUG-02（HIGH）本轮再证：12 个实际文件中 9 个仍 inherited 宽松 DACL；MCP 配置、通知历史/状态、用量明细等有敏感类别，影响本机其他账户成员。BUG-MCP-01（HIGH）本轮 26 样本未复现，但 R4 的真实直呼泄漏证据保留、根因未定，风险未关闭。
- **不阻塞 Linux CI 的证据**：本轮 36 分包失败与三组 73 脚本失败主要来自 Windows 权限/符号链接/缺 D-Bus、POSIX shell/无 jq、裸 Windows ESM 路径和本机脚本分隔符；Linux 代表脚本 observe/red-line 已通过，支持本机假红。没有完整 Ubuntu/CI 实测或产物损坏证据；工作流定义在 ubuntu-latest Node24，不能据本机红判 CI 必红；本轮直接 node 全量的额外 5 fail 也仅高度疑似副本/调用差异，未证实回归。
- **阻塞发行的实际闸门/策略**：三个 HIGH 未闭合；release 的 verify:npmlayout 与目录导入闸在本机未能完成（Linux 需实测）；聚合五个 tgz 字节/哈希与 R4 完全一致但版本仍 0.2.13，R4 默认源已存在同名旧包导致官方 add 回滚 exit1（历史证据）。若公开源版本占用，需要维护者决定升版（联动四个子包 peer/锁/聚合）或明确受控 registry；仅重新上传未变 aggregate 不足以放行。Windows 本地 gate exit 2 阻碍本机正式放行，但不是 Linux CI 判红。
- **用户可见但不列为当前最高阻塞**：R4 的 MCP-02 默认浮窗遮挡 MCP 按钮、MCP-03 标准 mcpServers 包裹导入 400、USG-BUG-03 零 import 契约未执行、V4-01/02 验证弹窗误判、Notifier 发送后历史不自动刷新（P3）均未在本轮关闭，仍是后继修复项。

### Q3 下一批最小任务是什么，先后顺序如何？

1. **先关闭已确证的数据/状态破坏 USG-BUG-01（独立小修复）**。在 `packages/dsh-provider-usage/src/server/registry/registry.ts:294-295` 的状态构建入口显式拒绝保留键（至少 `__proto__`，用自有属性/无原型映射而不是普通对象赋值），并保留正常 provider 的行为。最小回归：带 `__proto__`/constructor 等名称的 inspect/add 被拒且不写坏 enabled；已存在状态加载、写入、重启后仍自洽；正常 adapter enabled/stats 不变。
2. **并行修 Windows 本地门禁，先 R5-GATE-01 再 R5-GATE-02（独立工具链分支）**。先统一 Node 直接执行 pnpm JS 入口或受控 shell 解决 `local-gate.mjs:49,316`、`verify-npm-layout.ts:201`、`collect-tgz-evidence.mjs:161` 的启动；再用 POSIX 归一修 `verify-dir-imports.mjs:975` 及 D 簇路径比较（`red-line-approval.mjs:344-345`、`verify-scripts-index.mjs:66`、`changed-test-packages.mjs:239`、`verify-docs.ts:209`、`gate-wiring-lib.ts:371`）。最小回归：Windows/Linux 对同一输入单测、硬闸两包 0 条、usage soft 不再误报 client、布局检查四包可运行；保持原断言语义，不用权限/路径失败做弱化。它们不能混入产品 runtime 改动。
3. **ACL #13 先裁决范围，再按裁决做唯一最小实现**。若 Windows 也承诺仅 owner：优先在插件自有的 Home 子目录首次创建时收紧 DACL，使后续 appendFile/rename 默认继承 owner-only；或逐个敏感写点复用 `restrictWindowsFile` 并接受约 +30ms/写。若只承诺 POSIX：README 明确 Windows 不保证，关闭错误前提。最小回归：在 mkdtemp 合成私有/宽松父上对每条真实写路径验证最终 protected/仅当前 SID、父目录不变、无 tmp；补缺失 config/user-adapters 样本。不得撤现有 atomicWrite 保护或对真实 ~/.dsh 推广。
4. **BUG-MCP-01 先原序复现，再决定是否动遮罩代码**。按 R4 s06→s12：经 UI 加含中文空格的 project server → 重启出现 servers=[] → 恢复 P 再加 server → ws_mcp_list；抓 `agent/created`、tools 注册名/scope 与 restrict/deny phase，并补真正 UI 工作区切换与插件启停。若复现，修可见面生命周期并回归 server/tool 禁启、重启、项目归属；未复现前不宣称已修，不根据 rc.3 inherited 语义猜根因。
5. **之后再做小型用户可见修复与防 flake**：MCP-02 默认偏移/z-index 冲突、MCP-03 去 mcpServers 外壳、USG-BUG-03 契约校验、V4 弹窗探测、Notifier 归档后刷新；每项最小回归见 R4。Notifier 失败集合 18→16 的轮换、2 个 2000ms 级时序和 happy-dom localStorage 问题另立稳定性任务，先取重复样本/真实等待条件，不能靠简单加 timeout。Windows 的 A/B/C/E 测试夹具问题与 D 工程脚本缺陷分栏处理。

### Q4 哪些应保留原样或延期？

- **保留原样**：shared 与 host 公共接缝、esbuild 内联/许可归集、pack:check 与 package 清单、manifest 的 rc 版本锁、现有 atomicWrite icacls 局部保护、已经为绿的门禁、R4 未复测的观察项（不擅自关闭）。健康基础不因本机平台红而重构。
- **未获裁决前保留状态**：ACL 的整体策略、公开源 0.2.13 版本/受控 registry 路径、MCP-01 是否某特定状态必现；都不能用推测变成代码或发布操作。
- **延期到后继批次**：R4 的 MEDIUM/P3 中未列入本批最小集的 UI/文档/刷新项；Windows 测试夹具 70 个（A/B/C/E）与 EPERM 两点、跨机 ACL/并发性能；它们不是「通过」，只是不抢在 HIGH 与公共发行闸之前。

## 2. 四类建议与最小回归范围

| 类别 | 建议事项 | 最小回归范围 |
|---|---|---|
| **现在修** | USG-BUG-01 保留键；独立分支修 R5-GATE-01/02 与 D 簇 43 个 Windows 工程路径问题 | 保留键契约 + enabled/重启；pnpm 启动跨平台纯函数/子进程、dir-imports 两包硬闸与 usage soft、受影响 scripts/test 与 npmlayout。每种修复先在可丢弃检出绿色再进候选，不在本轮动代码。 |
| **待确认** | ACL #13 范围；BUG-MCP-01 原序复现；0.2.13 同名来源的升版/受控 registry 裁决 | ACL 合成父 × 每条写路径 × 最终 DACL/父不变/无 tmp；MCP 原序最小状态矩阵与 deny 快照；聚合隔离装四子包 + aggregate，对照默认源和本地受控源。未决时维持 NO-GO。 |
| **保留** | L1–L3 shared/host/build/inlined license/package manifest；已有通过的门禁证据和 atomicWrite 保护 | 仅在改动触及的层跑相应 build/typecheck/contract/pack/aggregate/release check；健康层不额外重构，不为取绿改断言/基线。 |
| **延期** | R4 MEDIUM/P3 小修逐项排后；Windows-only A/B/C/E 测试夹具、Notifier 时序轮换、E 簇 EPERM、跨机/并发 ACL 性能 | 后继按问题各取最小回归：对应业务路径；测试在 Windows + Ubuntu Node24 同命令多次样本；先复现再修，不用弱断言替代。 |

## 3. 停止条件与交接

- 公共基础：完成本轮共享/制品/门禁的有限取证后停止，不开启全仓重构或重跑 R4 82 场景。
- 下一批：USG-BUG-01 小修的最小回归全绿；工具链分支在 Windows 与 Ubuntu 的真实退出码分别记录，独立；ACL/MCP/发行未取得维护者裁决或复现前不得宣称关闭。
- 发行停止线：任一 HIGH 未裁决、Linux 发行门禁未真实通过、来源下仍解析到旧 0.2.13，则保持 NO-GO；不得提交、推送 tag、改版本、改真实用户目录或线上 issue。
- 本轮证据链接与读法见 [README.md](README.md)，分层 [layers.md](layers.md)，失败 [failures.md](failures.md)，专项 [host-probe REPORT](subagents/host-probe/REPORT.md) 与 [scripts-audit REPORT](subagents/scripts-audit/REPORT.md)。
