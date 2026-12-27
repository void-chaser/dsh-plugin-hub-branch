# 分层结果与退出码

说明：`not_run` 是未测，不是通过或失败。Install 是官方 `dsh plugin ... add/install` 命令的真实退出码；rc.4 A Notifier/All 为可信拒绝 exit 1 并回滚。Install=0 只证明安装/解析成功，不替代 profile、启动、注册或加载断言。证据路径相对本 RUN；宿主/端口/profile 路径详见各 evidence JSON 与 `hosts/<slot>`。

## 安装与启用矩阵

| slot | 宿主 | 场景 | 官方判断 | install exit | 实际解析源与启用 |
| --- | --- | --- | --- | ---: | --- |
| rc3-A-notifier | 0.3.0-rc.3 | A Notifier | 无未满足 | 0 | A Notifier；deps 有 Notifier，bundles 含 base、Notifier；仅安装/启用，本轮未重跑加载 |
| rc3-A-all-control | 0.3.0-rc.3 | A All 对照 | All 自身无未满足；闭包不由此判断 | 0 | A 五包依赖闭包；deps 有 All，bundles 含 base、web-app、All |
| rc4-A-notifier | 0.3.0-rc.4 | A Notifier | 10 个 peer 未满足 | 1 | 回滚；deps 空，bundles 仅 base |
| rc4-A-all-control | 0.3.0-rc.4 | A All 对照 | All 自身无未满足；实际安装因闭包中不满意依赖被拒 | 1 | 回滚；deps 空，bundles 仅 base |
| rc3-B-notifier | 0.3.0-rc.3 | B Notifier | 无未满足 | 0 | W2-A 独立隔离槽完成完整加载/专属 UI；本目录同哈希证据可追溯，本 RUN 此槽不合格的空 profile 不计为安装 |
| rc3-B-mcp | 0.3.0-rc.3 | B MCP | 无未满足 | 0 | B MCP；deps 有该包，bundles 含 base、web-app、MCP |
| rc3-B-provider | 0.3.0-rc.3 | B Provider | 无未满足 | 0 | B Provider；已安装并启用，实际加载见下 |
| rc3-B-verify | 0.3.0-rc.3 | B Verify | 无未满足 | 0 | B Verify；已安装并启用，实际加载见下 |
| rc3-B-all | 0.3.0-rc.3 | B All | 五包实际 manifest 均可接受 | 0 | All A/B 相同 bytes；解析四个 B 子包，bundle 含 All |
| rc4-B-notifier | 0.3.0-rc.4 | B Notifier | 无未满足 | 0 | W2-A 完整专属加载；本 RUN 为 rc.4 重启/追加使用同哈希 B |
| rc4-B-mcp | 0.3.0-rc.4 | B MCP | 无未满足 | 0 | B MCP；deps 有该包，bundles 含 base、web-app、MCP |
| rc4-B-provider | 0.3.0-rc.4 | B Provider | 无未满足 | 0 | B Provider；重启后继续加载 |
| rc4-B-verify | 0.3.0-rc.4 | B Verify | 无未满足 | 0 | B Verify；重启后继续加载 |
| rc4-B-all | 0.3.0-rc.4 | B All | 五包实际 manifest 均可接受 | 0 | All 解析到本 RUN B 四子包；bundle 含 All |

rc.4 A 的 MCP、Provider、Verify 只做官方 manifest 判断，没有单独安装断言；rc.3 A 的这三个也没有独立安装/加载。rc.3 A All 可启动不代表这些独立 A 单包通过。逐槽锁锁定本 RUN A/B tgz、tgz 的 integrity、安装解包字节与归档一致，详见 `audit/install-integrity-audit.json`、`logs/install-integrity-audit.json`。证据入口命名不完全等于 slot 名，查原始 JSON 的 `hostVersion`、`profileDir`、`hostRunning` 与退出码。

## 启动、注册、客户端执行

| slot/宿主 | 可复核实测 | 判词 |
| --- | --- | --- |
| rc3/rc4 B Notifier | `../w8w2a-20261220-132335/README.md` 与对应 evidence：两版安装 exit 0；注册状态条、可交互设置面、同源 API/SSE 返回、无 console errors/exceptions/failures；资源 68/73 | 专属加载面通过；仅验证加载，不做真实通知体验或投递 |
| rc4 B MCP | `mcp-02.json`、`mcp-03.json`、`mcp-05-reenable.json`（及 rc4-B-mcp 事件日志）；宿主 running，页面出现 MCP 管理入口；console 有快照无 mainView 的运行警告 | 到达官方插件注册和客户端执行层，有共有运行警告，不算干净通过；真实 MCP 调用未测 |
| rc3 B MCP | `rc3-mcp-01.json`、`rc3-mcp-01b-state.json`；同版本 warning 与可操作宿主 | 同上，非 rc4 回归 |
| rc3/rc4 B Provider Usage | `provider-01b-state.json`、`rc3-provider-01b-state.json` 及截图；浮动胶囊可见，标题为无凭据业务提示：`用量获取失败：no-api-key · 提供商未识别`；无 console exception/failure | 注册和客户端界面加载有证据；业务数据错误来自隔离环境无凭据，不是兼容阻断，不宣称业务通过 |
| rc3/rc4 B Verify | `verify-01e-skills.json`、`rc3-verify-01e-skills.json`；authenticated 官方技能列表解析成功且 `containsVerifyIsolated=true` | skill 注册通过；未运行其浏览器隔离脚本/业务 |
| rc3/rc4 B All | `all-02-resumed-state.json`、`rc3-all-02-resumed-state.json`；宿主启动，Notifier 健康/配置 API 200，MCP console 警告，exceptions/netfailures 0；技能列表 parsed=true 但 Verify false | All 集成部分通过，Verify 子包未激活；不能以 exit 0 覆盖 |
| rc3 A All 对照 | `rc3-A-all-01-skills-control.json`；宿主启动、Notifier 健康/配置可读、MCP warning、Verify false | 对照证实聚合缺 skill 非 B 清单引入；未逐个证明其他 A 单包 |

rc.4 MCP 初次连接发生 helper 超时（`mcp-01*`），官方 Web UI 修复/启用后 `mcp-02` 起真实加载。该失败未计作产品失败。`mcp-04-enable.json` 是误点已启用开关而关闭：官方 profile 移除 bundle，网络出现 `ERR_INCOMPLETE_CHUNKED_ENCODING`；`mcp-05-reenable.json` 重新启用成功。保留原结果以证明不是隐藏故障，不当作 MCP 不支持或启用功能通过。

## 持久化、追加、回退与合成配置

| 检查 | 命令/证据 | 退出码或观测 | 结论 |
| --- | --- | --- | --- |
| rc.4 Notifier 重启 | `restart-01-state.json` 与 W2-A 持久化证据 | 官方插件状态/设置 API 继续可读，宿主 running，无 errors/failures | 持久注册面通过；未做真实投递 |
| rc.4 B 单包追加 Provider | `hosts/rc4-B-notifier/lifecycle/append-01-provider.json`、`audit/install-integrity-audit.json` | 官方 add/install exit 0；新锁/解包字节均匹配；Provider 加入 profile；`append-02` 重启后 Notifier 仍健康、无 console/fail/exceptions | 已测追加通过 |
| rc.3→rc.4→rc.3 同一 home 回退 | `cross-01-rc3.json`、`cross-01b-rc3-ui.json`、`cross-01c-rc3-config.json`、`cross-02-rc4-config.json`、`cross-03-rc3-return-config.json` | 三次宿主 running、Notifier health/config API 200、exceptions/netfailures 0；config/profile/lock 摘要未变 | 宿主切换回退下的已安装状态保持；不是包升级命令或业务验证 |
| 合成设置归一值 | `fixtures/notifier-synthetic-config.json` 与 cross 三次 GET 配置 | 三次观测一致：ask=false、question=true、task-done=false、subagent-done=true、task-error=true、turn-end=true；quietHours enabled=true、窗口 23:17–06:43；historyMaxAgeDays=17；browser enabled=true/popup=false/sound=true/whenVisible=true；system enabled=false/popup=false/sound=false | 合成数据在已测宿主切换中未丢失/改写；不是保存/重投递/真实提示音 UI 测试 |
| rc.3 All 重启 | `rc3-restart-01-all-state.json` | 同 slot 重启 running，健康/API 与技能结果符合已装状态，仍然 Verify false | 进程重启恢复 All 已装状态；不等于全子包通过 |

rc.3 首次错把空槽 `rc3-B-notifier` 当已装供体，失败 `profile compat does not exist`（`rc3-restart-01-state.json`）；确认实际可用为已安装的 `cross-notifier-B` / `rc3-B-all` 后重跑。该失败是证据槽选择错误，已保留并排除出产品判词。raw helper 的 pnpm list/remove/help 退出非 0 是未把官方 pnpm/node 传进子进程 PATH 或参数/平台不适用；移除/卸载没有成功证据，列未测。

## 官方兼容函数

见 README 边界表、[audit/official-compat-rc3.json](audit/official-compat-rc3.json)、[audit/official-compat-rc4.json](audit/official-compat-rc4.json)。两版直接调用官方 `evaluatePluginCompatibility`；无效 engine/空 range 是拒绝负例；完全无声明不拒绝；并集 engine 配不匹配 peer 被接受，但代码并未运行其他版本。

## 原始日志与复现定位

- 安装：`logs/*install*.log`、`logs/install-integrity-audit.json`、各 `hosts/<slot>/install*.json`。真实 CLI 入口及版本环境由探针记录，敏感环境变量未归档。
- 页面与网络：`evidence/*.json` 保留命令退出码、stdout/stderr、console exceptions/warnings、failed requests、截图绝对路径（若路径在 RUN 内）。截图是原生窗口像素，不是伪造 DOM。
- 摘要表 [matrix.tsv](matrix.tsv) 是人工从上述证据整理，若有冲突以原始证据为准。未执行真实网络、模型、凭据或通知。
