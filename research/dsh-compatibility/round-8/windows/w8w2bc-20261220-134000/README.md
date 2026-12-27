# Windows W2-B/C：双 RC 的 engines.dsh 清单实验

日期：2026-12-20（Asia/Shanghai）。范围：仅 Windows 原生隔离环境。本目录是 W2 实验扩展证据，不是产品变更、正式支持声明、发布或 W3 业务验证。

## 结论

- 原始 A 组的四个功能包只声明精确 `@deepseek-ai/dsh-*` peer `0.3.0-rc.3`，没有 `engines.dsh`。官方 `evaluatePluginCompatibility` 在 rc.3 对五包均为无未满足；在 rc.4 对四个功能包分别报告 12、10、8、1 个未满足 peer，且无豁免。rc.4 A 组 Notifier 与实际 Plugins All 安装均为 exit 1，安装未落盘、profile 回滚。
- B 组只对四个功能包把自有 `engines.dsh` 加入为 `0.3.0-rc.3 || 0.3.0-rc.4`，catalog、peer、版本、依赖、锁与源码均未改。官方函数对两版宿主上的五个 B 包均不再报告未满足；rc.4 B 组四个单包及 Plugins All 的真实安装均为 exit 0。B 组两版都到达宿主启动和插件注册/客户端执行层。
- 兼容阻断首先来自自有版本声明（官方检查优先级），不是 npm/pnpm 依赖解析失败，也不是 Notifier 业务实现。B 组 rc.4 Notifier 在 W2-A 已实际注册、加载专属客户端并呈现可交互的设置界面；本轮 rc.3/rc.4 的 MCP、Provider Usage、Verify Isolated 单包也有各自的实际加载证据。然而 MCP 有两版共有的运行警告，Provider Usage 无凭据时显示业务提示，不能据此称业务功能全通过。
- Plugins All 在两版均能安装和启动，但两版都缺 `dsh-verify-isolated` skill；单包 Verify Isolated 在同两版均注册成功。已定位为聚合 patch 缺少独立 Verify 包的 provider config，属历史聚合集成缺口，不是 rc.4 回归。故 B 组是“解除已测声明门槛、单包可达真实加载”的受控实验候选，不是五包完整通过或发布放行。
- 官方对完全无 DSH 声明的合成包返回无约束（不拒绝）；空 peer range 和 `engines.dsh: 0.3.0-rc.2` 被拒。因此不能把“无声明”表述为官方会拒绝。B 组仍保留精确 rc.3 peer 作为编译/依赖基线，并显式限定运行版本为 rc.3 或 rc.4；这不是对其他版本或平台的承诺。

## 制品与来源

制品清单见 [candidate-list.tsv](candidate-list.tsv)，摘要见 [SHA256SUMS](SHA256SUMS)。A、B 两组均来自本轮同一制品血统，复制前后 SHA-256 一致；没有把历史 `rc3/packs`、第六轮或第七轮同名 tgz 混入安装。实际安装解析已逐槽核对到本目录 A 或 B 的 tgz，锁的 integrity 与对应 tgz 的 SHA-512 一致。

| 包（0.2.13） | A 字节 | B 字节 | 唯一制品变化 |
| --- | ---: | ---: | --- |
| `@wingsky-1/dsh-mcp-manager` | 331181 | 326132 | `package.json` 增加 `engines.dsh` |
| `@wingsky-1/dsh-notifier` | 411597 | 405743 | 同上 |
| `@wingsky-1/dsh-provider-usage` | 426604 | 419465 | 同上 |
| `@wingsky-1/dsh-verify-isolated` | 100688 | 98996 | 同上 |
| `@wingsky-1/dsh-plugins-all` | 6838 | 6838 | 无；归档字节完全相同 |

逐成员审计：四个功能包的 A/B 成员文件集合相同，只有根 `package/package.json` 字节不同，语义上只有 `engines.dsh` 从缺失变为上述并集；其余文件逐字节相同；All 归档整体相同。包内条目模式未变。详见 `logs/artifact-diff-summary.json`、`logs/artifact-mode-audit.json`；这两个日志是压缩包内容审计，不是发布或安装验证的替代。

来源说明：W2BC 的 A/B tgz 从 `../w8w2-20261220-121500/artifacts` 原样复制；W2-A 的 Notifier B 与这里字节相同。W2-A 正式记录保存在 `../w8w2a-20261220-132335/README.md`，本轮只复用同哈希制品与结论，不改写其证据。W2-A 的详细安装/UI日志不复制到本目录，链接用于追溯。

## 宿主和隔离

- rc.3：`research/rc3/node_modules/@deepseek-ai/dsh`，版本 `0.3.0-rc.3`；Cordis `4.2.1`，随附 Node `24.22.3`。只调用包内 CLI `lib/bin.js`，不写旧 `research/rc3/test-home` 等目录。
- rc.4：桌面安装 `D:\Apps\Deepseek Harness\resources\app.asar` 内 DSH `0.3.0-rc.4`、app-boot `0.3.0-rc.4`、Cordis `4.2.1`。仅以官方 Electron `ELECTRON_RUN_AS_NODE=1` 从 ASAR 运行宿主 CLI/API，没有解包安装或替换桌面程序。
- 两版实际宿主 Node `24.22.3`；独立包管理器为官方随附 pnpm `11.28.5`。外源 shell 的 `pnpm` 不在 PATH 导致少数 helper 的 list/remove 失败，已用显式 node/pnpm 修正或列为未测，不当作产品结果。
- 每宿主/场景一个临时 `DSH_HOME`、profile、TEMP、独立端口；所有状态均在 `hosts/<slot>` 与 RUN 证据内。未调用日常桌面入口，未使用真实账户、凭据、付费模型或出站通知。Profile 目录名为 `compat`（隔离 home 内）。

## 分层结果

精确到命令、退出码、宿主就绪、profile bundle、加载证据的矩阵见 [results.md](results.md)（[matrix.tsv](matrix.tsv) 是紧凑机读表）。摘要：

| 宿主 | A 组 | B 组 |
| --- | --- | --- |
| rc.3 | Notifier 安装 exit 0、profile 启用但本轮未重新启动加载；All 对照安装 exit 0、可启动、Notifier/客户端有加载证据、Verify skill 缺；其余 A 单包未测 | 四个单包与 All 均安装 exit 0、宿主启动；Notifier 全设置面（W2-A/cross）、MCP 管理面与客户端警告、Provider 浮动入口、Verify skill 注册均有正证据；All 仅部分集成，Verify skill 缺 |
| rc.4 | 四功能包官方判断不满足；Notifier/All 实际安装 exit 1 并回滚；其余 A 单包未单独安装 | 四个单包与 All 均安装 exit 0、宿主启动；Notifier 全设置面（W2-A）、MCP 管理面与客户端警告、Provider 浮动入口、Verify skill 注册均有正证据；All 仅部分集成，Verify skill 缺 |

安装、profile 启用、宿主启动、实际插件注册和客户端执行分别记账，未把安装成功当作加载成功。A 组 rc.3 也没有用聚合对照推断每个 A 单包已单独验证。MCP 的警告为 `读不到当前会话（官方 sessions.list 快照无 mainView 行）：项目级 MCP 暂不绑定`，两版同样出现，不能算干净通过。Provider 的无凭据胶囊是预期业务降级，不是兼容错误，也不能证明真实用量业务。

## 持久化、追加与回退

- Notifier B 在 rc.4 单包安装后可重启恢复注册/设置面；W2-A 与追加实验形成独立证据，未仅凭同一进程截图判持久化。
- 同一隔离已安装状态以 rc.3 → rc.4 → rc.3 宿主可执行文件依次启动。三次均可启动、Notifier 健康/配置可读；合成设置归一值一致（包含错误/轮次通知开关、静默时段、历史保留与浏览器/系统通道开关），profile、锁与配置摘要未变。详见 `cross-01*` 至 `cross-03*`、`fixtures/notifier-synthetic-config.json`。这是宿主切换回退验证，不等同于运行了 `dsh plugin update/upgrade` 包版本升级，更不是业务通知投递测试。
- rc.4 已装 Notifier B 后真实追加安装 Provider Usage B 成功，锁、profile 与 bundle 加入该包；重启后 Notifier 仍工作，宿主无异常。证明已测追加不破坏 Notifier；未测与真实第三方/同名不同来源包的冲突。

## 官方兼容函数负例和边界

[audit/official-compat-rc3.json](audit/official-compat-rc3.json) 与 [audit/official-compat-rc4.json](audit/official-compat-rc4.json) 是实际加载两版官方 app-boot 后的调用结果，不是自行重写 semver 判定：

| 合成清单 | rc.3 | rc.4 | 说明 |
| --- | --- | --- | --- |
| 无 DSH peer/engine | 无未满足 | 无未满足 | 官方对此类无约束，不等于官方拒绝或推荐 |
| 只有无关 peer | 无未满足 | 无未满足 | 同上 |
| engines 并集且带不匹配 rc.3 peer | 无未满足 | 无未满足 | 有 `engines.dsh` 时单独判定，忽略 DSH peers |
| 只有 rc.3 peer | 无未满足 | 未满足 | 缺自有 engine 时的默认路径 |
| 空 dsh peer range | 未满足 | 未满足 | B/C 未放宽 |
| engines `0.3.0-rc.2` | 未满足 | 未满足 | 未声明的宿主版本被拒，见 `invalidEngine` |
| 实际安装的 rc.4 B All 五个 manifest | — | 全无未满足 | 函数不扫描依赖闭包，不能替代逐包判断 |

实验清单的可行性结论限于本证据：保留精确 peer/catalog 以固定编译基线、同时用 `engines.dsh` 显式列出两版运行范围，在官方检查层可行，且 rc.4 下实际可达加载层。风险是 `engines.dsh` 一旦存在会压过所有 DSH peer，未来扩充范围必须同时评估真实宿主接口/行为，不应把它当作解除精确编译锁或普遍 SemVer 兼容承诺。未授权修改正式清单，未发布 B 制品。

## 缺口、异常与后续建议

完整分类见 [issues.md](issues.md)。关键未测：rc.4 A 的 MCP/Provider/Verify 单独安装、rc.3 A 其他三个功能单包安装与加载、真正的包版本升级命令、卸载、npm/registry 同名冲突、重复宿主包、没有 `engines.dsh` 的“漏声明”安装负例、真实业务通知/用量/MCP 工具执行、其他 DSH rc/平台。raw helper 的 pnpm PATH 失败、rc.3 错误槽缺 profile、初次 MCP 探针超时、点击已启用 MCP 开关反而关闭及 `ERR_INCOMPLETE_CHUNKED_ENCODING` 均保留证据并排除出产品判词；不是隐藏失败。

最小下一步建议（均需另获授权）：先只把已定位的聚合 Verify config 缺失作为独立缺陷评审/定位，不应为让 All 看起来通过临时改 B 制品；若继续兼容性实验，应冻结当前 A/B 哈希，在隔离副本对精确 peer + `engines.dsh` 并集走正式评审，增加 B 组 rc.4 Notifier 重启/回退重复样本和真实接口层检查，再做发布前全部门禁及跨平台复核。默认 Windows 发布阻断、合并/公开 Beta/稳定版继续 NO-GO；不得把本报告当 W3 或发布批准。

## 证据索引

- [matrix.tsv](matrix.tsv)、[results.md](results.md)：宿主×组×包矩阵与命令/退出码。
- [logs/install-integrity-audit.json](logs/install-integrity-audit.json)：14 个安装槽的源路径、锁 integrity、解包字节核对。
- [audit/cleanup-check.json](audit/cleanup-check.json)：最终只读检查；已观测端口无监听，唯一命令行命中为承载检查命令的工具父进程，主检出干净、隔离 worktree 保持 52 项已跟踪修改与 8 项未跟踪。
- [audit/official-compat-packages-rc3.json](audit/official-compat-packages-rc3.json)、[rc4](audit/official-compat-packages-rc4.json)：真实 A/B tgz manifest 的官方判断。
- `logs/`：安装/API/artifacts 审计输出；`evidence/`：分阶段命令结果、截图、网络/console 摘要；`hosts/`：隔离 home、profile、日志与 bundle 清单；`scripts/`：只读探针和仅写 RUN 的隔离 helper。
- [STATUS.md](STATUS.md)：本轮完成、剩余与最终只读清点；`handoff/README.md` 由本阶段更新入口记录结果。
