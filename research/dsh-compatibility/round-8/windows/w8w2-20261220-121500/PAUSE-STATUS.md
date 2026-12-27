# W2 暂停交接状态（Windows-only）

日期：2026-12-20（Asia/Shanghai）。有效 W2 RUN：`w8w2-20261220-121500`。此前 `w8w2-20261220-112731` 为初次重打包试验，B四功能包压缩归档权限错误；其B tgz仅在 `failed-attempts/b-permission-mismatch` 留存，不作为有效实验输入。中间 `w8w2-20261220-115145-clean` 因profile/tool runner尝试造成路径/命令误差，不作为最终矩阵。W1越界 engines probe从未复用。该暂停报告不代表W2全部完成。

## 有效RUN的制品和manifest差异

- A：W1五包原样tgz，来自W1 `artifacts/candidate`，新RUN中再次复制并核验各SHA。
- B：四功能包以manifest-only修改重新打包：原Node engine和peer保持，恰加 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`；Plugins All A/B字节完全相同。
- 每个tgz使用Python archive解析比较文件路径、大小、内容SHA、Unix mode和mtime：MCP 141、Notifier 172、Usage 138、Verify 35、All 8个归档成员均同。四功能包每个唯一的文件字节变化为`package.json`；无增删文件，无其他内容或mode/mtime差异。实际A/B摘要及独立逐包diff在`artifacts/AB-summary.json`、`differences-summary.json`、`diffs/*-recheck.json`。B SHA依次：MCP `C77EDBEFDA52B81CE474EE02DE64E1BB45F189F3025AA4441B5A367EC34B134D`；Notifier `D78701B47B1B85EE9E88C568F281F27864707D5D4B4A12668C87341FE2211FFE`；Usage `83E4D3D8DFEF7B49CB4ABE15D8EB398027F47E8F0489F5FC0DB349D64DE2A160`；Verify `839A210098A5EDF65850AE0A3E9C0AEF644993572FD8B8F58A7842A242613AD5`；All与A相同 `E59629DC343B01C1BDE6D2C9CB2C89C3A4A5B632C6B63C5EDE32FEC72C5DE1D5`。

## Notifier 最小A/B安装对照（全新场景profile）

每个fresh profile安装前 direct dependency 0、lock不存在、node_modules不存在、无 `compatibility.json`。A/B相同宿主工具链：rc.3 Node26.15/pnpm11.25；rc.4 packaged host Electron 44.11.5/Node24.22.3、manager pnpm11.28.5。

| 场景 | DSH官方 package manager exit | post-state | 解释 |
|---|---:|---|---|
| rc.3 A | 0 | Notifier 0.2.13安装；Peer agent rc.3；无engines.dsh/exemption | rc.3原清单接受 |
| rc.3 B | 0 | Notifier 0.2.13安装；Peer agent仍rc.3；engines双RC；无exemption | B未破坏rc.3安装 |
| rc.4 A | 1 | 恢复fresh空 package/lock/node_modules | 正常拒绝10个rc.3 DSH peers，exact exemption inactive |
| rc.4 B | 0 | Notifier 0.2.13、B tarball lock integrity、peer仍rc.3、engines双RC；无exemption | B越过官方安装兼容检查 |

安装日志在`hosts/<case>/official-add.log`、post states在`hosts/<case>/add-result.json`。rc.4 B已按B tgz正确写profile+lock；W2正式运行后的post state以目标profile为准。没有profile/pnpm缓存污染来源：各case初始目录各自空，cache路径每case专用；当packaged pnpm发现系统 pnpm store硬链接不兼容时，明确转为D:\\.pnpm-store官方默认 store，这不是profile依赖源替换或旧npm package解析。A/B实际制品均锁到本地tarball路径，未从公共registry替换同名插件包。

## 加载/阶段边界

- rc.3 A/B各自隔离profile host 监听端口44301/44302，HTML GET返回200且Boot graph包含Notifier client引用；测试结果分别位于`hosts/rc3-{A,B}-notifier/web-compose-result.json`。没有成功的browser-client module请求或执行记录，未观察Notifier Host row active/实际插件业务调用。HTML或boot graph只能证明profile组装/页面载入，不能宣称客户端实际加载。W2运行前HMR次级证据不足，故加载状态标未验证。
- rc.4 A add拒绝并回滚。rc.4 B add经干净W2 profile exit 0，profile manifest/lock中的直接Spec与已安装包、B engines和Peer正确。但启动尝试用packaged Desktop Electron runner显示端口listener；无token/cookie的`GET /`返回401，且renderer stdout/Loader诊断没有返回。不能按401推断Notifer active/inactive，也不能按listener证明B组件已加载；rc.4 Host启用/Host row active/Client JS真实加载均标未验证。不要将“启动失败”写成产品故障。
- W2中最早简易rc.4测试脚本错误把 `process.argv` 设为pnpm subcommand；Commander抛`TypeError reading null.length`，`TARGET`为空。它仅是runner harness失败日志，不是插件拒绝/兼容结论，后续采用独立profile/direct args有效测试。日志保留在旧中间RUN。
- 无效初版B权限差异已发现，所有后来使用的B tgz来自本RUN `artifacts/B`且与A逐文件metadata mode一致。

## 已停止/未做

W2提示要求最小Notifier A/B有效后才扩大。本RUN A/B安装gate对照有效，但rc.3只到host composition/web HTML，rc.4 B没有可核对启动后插件激活或client bundle执行记录。W2要求分别把安装、启用、Host启动、实际加载、重启、升级回退及负例记账；目前还不满足W2完成标准。因此按W2规定：停止扩展MCP/Usage/Verify单包、Plugins All、追加安装、依赖冲突/重复宿主、重启、升级rc.3→rc.4及回退、合成数据完整性、unversioned负例；不进入W3。

在得到有效browser-loaded的Notifier B之前，这些下游结果全部未测，结果不是通过。未来如果授权续行，仍属于W2：先补Notifier rc.4 B plugin active / Client bundle executed的有效证据，再按handoff/08-windows-w2.md顺序扩展；不得复用旧engine probe/profile，不得豁免、换第二方案或改Peer/catalog/产品源码。

本批启动的测试进程已停止，隔离端口核验无监听。main clean；r7 worktree与W1输入只读；无提交、推送、合并、issue或发布。Linux/WSL/lab-host/Docker均未接触。
