# 第八轮 Windows W2 · 双 RC 清单实验（暂停交接）

日期：2026-12-20（Asia/Shanghai）。仅 Windows 原生；没有接触 Linux、lab-host、NAS、Docker 或 WSL。**W2 尚未完成，不能作双 RC 放行或 Linux 候选选定**。结果与中断状态详见 [PAUSE-STATUS.md](PAUSE-STATUS.md)、[`differences-summary.json`](differences-summary.json)、[`hosts/`](hosts/)。

## 已完成且有证据

- W1 A 组五个原样 tgz 在本轮新 RUN 内逐个复算了 SHA-256/包 identity。B 组从 A 的四个 feature tarball 解包，在 package.json 只加精确 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`，Node engines/DSH peers/其他字段保持；Plugins All 字节完全不变。逐文件 tarball 比较证实 A/B 路径数量相同、无增删、无权限/时间差异、四功能包仅 package.json 内容改变。摘要见 `artifacts/AB-summary.json`；逐件差异见 `diffs/`。
- 最小单包官方管理器 add：

| 宿主 | 组别 | 制品 | 安装器退出 | 实际状态 |
|---|---|---|---:|---|
| rc.3（Node 26.15.0 / pnpm 11.25.0 / Cordis 4.2.1） | A | W1 原始 Notifier | 0 | 0.2.13 已安装，Peer rc.3，无 engines.dsh |
| rc.3 | B | 精确双 RC Notifier | 0 | 0.2.13 已安装，Peer rc.3，engine 双 RC |
| rc.4 Desktop packaged runtime（Electron Node 24.22.3 / pnpm 11.28.5 / Cordis 4.2.1） | A | W1 原始 Notifier | 1 | 官方兼容 gate 拒绝 10 条 rc.3 Peer 并回滚 package.json / lock / node_modules；无 exemption |
| rc.4 | B | 精确双 RC Notifier | 0 | 0.2.13 已安装，Peer 仍 rc.3，engine 双 RC；无 exemption |

  每场景有独立的新 DSH_HOME/profile、agents/temp 和每场景空 package cache，并在调用前记录 direct dependency=0、lock 不存在、node_modules 不存在；场景日志及安装后状态均保留。
- rc.3 A/B 各自 profile 均能启动官方 Web host、监听各自回环端口，HTML 返回 200，Boot graph 含 Notifier client reference，无 startup stderr。作为 A/B 一致对照，不代表 client JS 已执行。未运行 Edge/Chromium；旧 rc.4 B 的 Web 启动由 packaged Electron runner观察到 listener/401，但 process output不可靠，仅为启动层线索，不算激活证据。
- 兼容规则解释：rc.4 app-boot 自己清单按 `engines.dsh` 优先；否则逐个检查 `@deepseek-ai/dsh*` peers。W2 B 的有效 rc.4 Notifier add exit 0，实际证明安装层认可精确双 RC；不证明 Loader 激活、API compatibility 或业务行为。

## 当前停止点与原因

W2 的单包 Notifier 最小安装 gate 对照成立：rc.4 A 被 gate 拒绝，B 被接受。**但启用/加载/重启后的插件状态证据尚不完整**：A/B rc.3 Web HTML 200 + boot graph 引用不等于浏览器 client bundle 的 JS 执行；rc.4 B host probe stdout等待中，HTTP 401 是未认证请求，不证明插件启动拒绝或成功。没有 Load diagnostics / plugin active snapshot / cookie token route验证，也没有浏览器模块运行 evidence。

所以只完成了 W2 §22 的最小 gate 对照和有限启动观察，未满足 §24 的实际加载证据；**按照用户“完整复测，最先 Notifier 最小链路，成立后再扩面”的要求，不进入其余三包、Plugins All、追加、冲突、升级回退、重启持久化、负例或 W3。** 若要再推进，需继续 W2 既定范围，对 Notifier 做正式 gate/activate/load/restart check；不是另立支持方案。当前阶段和范围交接给用户审阅，不冒充 W2 完成。

## 隔离输入与本轮偏差

- 有效报告 RUN：`w8w2-20261220-121500`。A/B 五包在 `artifacts/A` 与 `artifacts/B`；每包大小、SHA-256、身份见 `artifacts/AB-summary.json`；manifest-only diff摘要见 `differences-summary.json`。
- `w8w2-20261220-112731` 是第一次 W2 尝试，其中 B tarfile mode 错误（四个 B 包非 package.json 文件 permission mode变更）。存档于该 RUN `failed-attempts/b-permission-mismatch/`，不可作为 B 制品或安装结果。后续 clean run B重建时从原 tar member复制保留权限与时间，再做 W2有效A/B；该 clean B的四个 tgz SHA与初版 B不同，不可互换。
- `w8w2-20261220-115145-clean` 是中间尝试：有 W1历史误留 profile、工具调用路径错误/清洁性未完全满足；只保留为诊断，不作为正式矩阵结论。
- W2 提示要求出现 Windows permission/mode 风险立即停止受影响路径。当前识别到初版 B被拒，随后新的 clean B已重建并逐文件完整校验；report只在最新 clean W2 run的 B上采用证据。临时文件/工作区仅在批次中，不写产品或 W1/主目录。

## 明确未做

rc.3/rc.4四个 feature packages逐个 add仍未全做；Plugins All A/B的实际官方 add及真实子包解析/重复宿主冲突仍未完成；rc.4 B插件启动加载/浏览器运行未确认；升级 rc.3→rc.4及回退、既有插件 append、重启、合成配置完整性、未声明版本负例均未测。无 allow-version，无真实账号/模型/推送。L2/L3、W3、Linux及发布均未进行。

## 进程和保护状态

本轮启动的测试 host 已停止；没有本轮 listener 端口残留。main 保持干净；W1/W7 worktree与原证据未改；没有提交、推送、合并、Issue变更或发布。只在 [handoff/README.md](../../../../../../handoff/README.md) 更新暂停事实。
