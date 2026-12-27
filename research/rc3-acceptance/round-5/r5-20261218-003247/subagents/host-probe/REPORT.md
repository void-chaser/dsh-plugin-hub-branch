# 第五轮 host-probe：MCP 可见性 / ACL #13 独立验收

- 范围（仅 m00002 第二轮两项）：A. BUG-MCP-01 可见性；B. USG-BUG-02（#13）ACL。未扩展到其他 UI/业务。
- 日期：2026-12-18 00:35–00:48 +08:00（UTC 2026-12-17 16:35–16:48）。作者：host-probe（子代理）。
- 运行根：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-5/r5-20261218-003247/subagents/host-probe`（下文 HP）。主控 RUN：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-5/r5-20261218-003247`。
- 对象：cand-wt（main 952447f9 + rc3-stabilization.patch），只读引用，未改产品源码/门禁/原证据/主控 w-t；所有新文件只在 HP 下。
- 环境标记：本轮实测 / 历史证据（round-4）/ 假设 / 未测。置信度：高=直接实测且可复核；中=单次实测；低=推断。

## 0. 隔离、版本与复跑

- 隔离尺寸（logs/preflight-isolation.json，passed=true）：空 cwd HP/temp/cwd；DSH_HOME=HP/temp/home；DSH_AGENTS_HOME=HP/temp/agents；profile=verify_rc5_hostprobe；TEMP/TMP/TMPDIR=HP/temp/tmp；端口仅回环：mock 10400 / host 10401 / browser CDP 10402；浏览器用户目录 HP/temp/browser-profile（state/ports.json、browser.json）。祖先无 .git/.dsh/.mcp.json。
- 版本：Node v26.15.0（D:/Apps/NodeJS/node.exe）；DSH 绝对入口 WORKSPACE/dsh-plugin-hub/research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js，0.3.0-rc.3；Cordis 4.2.1（沿用主控基线事实，本轮未另测）。profile 由 --from-default-profile web 生成后装 4 个本地 tgz（mcp-manager/notifier/provider-usage/verify-isolated；已安装、非默认日常 home）。未读取日常凭据/会话，未用 PATH 的日常 dsh.cmd。
- 夹具：scripts/echo-mcp.mjs（本地 stdio echo/where/sleep/crash/hang，只写 HP/logs/echo-main.jsonl）；scripts/mock-llm-mcp.mjs（127.0.0.1:10400 本地 mock，记录请求 toolNames 与 toolcall-attempt）。两者无网络外连。
- 复跑（均 cwd=HP，`& 'D:\\Apps\\NodeJS\\node.exe' HP/scripts/<x>.mjs`）：prep.mjs；init-env.mjs（打包安装，exit 0）；start-stack.mjs（起 mock/host/browser）；02-dismiss-onboarding.mjs；10-baseline.mjs；11-add-server.mjs；12-restart.mjs；13-states.mjs；acl13-probe.mjs；99-stop.mjs（停服务）。注意：13 依赖 12 后的活栈；脚本为一次性状态机，不用来重复跑同一状态前提。
- **实际 exit code（本轮新执行）**：preflight-isolation 0；10-baseline 0；11-add-server 0；12-restart 0；13-states 0；acl13-probe 0；99-stop 0。**init-env 0**。**未记录**的早期步骤（prep / start-stack / 02-dismiss-onboarding）不报 exit（不编造）；其产物存在并被后续步骤使用。
- 过程缺口（已修）：api() GET 带 body 的夹具 bug；init-env.json 的 provenance 字段 plugins-all 取错 tgz 名/哈希（仅记录字段错，4 个实际安装包正确；未修，报告为已知记录瑕疵）。
- 证据脱敏：host 状态 JSON 只有 pid/port/origin；host raw log 含带令牌 URL，未引用内容；所有引用日志均无凭据。未访问 GitHub/线上 issue。

## A. MCP 可见性（BUG-MCP-01）

### A1. 实测设置（本轮实测，置信度高）

1. 空 server 基线（10-baseline）：mock 收到 37 tools，含 ws_mcp_call/detail/list/search 4 个，`mcp__*` 0 个；ws_mcp_list = "Workspace ...proj-p: 0 servers / 0 tools in total"。
2. POST /api/dsh-mcp/servers（201）添加 project 级 `hp-echo-1`（stdio，command=node.exe，args=HP/scripts/echo-mcp.mjs，env HP_ECHO_LOG/HP_ECHO_MARKER=hp-p-1，cwd=P=HP/temp/projects/proj-p，serverCwd=HP/temp/projects/svc-plain，scope='project'）。summary connected、tools 5（echo/where/sleep/crash/hang）。下一轮 UI：40 tools，ws=4，**mcp__=0**；UI 提示 "工具已更新 新增 3 个"；ws_mcp_list 1 servers / 5 tools。
3. 同 DSH_HOME 重启 host（12-restart）：stopHost PID 44104→死；startHost 同 10401→新 PID 51060；page.goto 恢复旧会话、自动连回 hp-echo-1；再 POST /api/dsh-mcp/session {cwd:P} 200。新 UI 轮：40 tools，ws=4，**mcp__=0**；ws_mcp_list 正常 1/5。
4. 状态矩阵（13-states，一轮多状态，共 13 轮 × 2 次相同 tools 请求 = 26 个 toolNames 样本；**全部 mcp__ 计数 0**）。复核命令：统计 HP/logs/*-request.json。证据：logs/13-states.json（状态摘要）、logs/13-<label>-request.json（每轮 mock 原始请求，含最后一次 lastToolContent）、state/13-<label>-toolnames.json、screenshots/13-<label>.png。样本汇总：`10-baseline:37/0; 11-after-add:40/0; 12-after-restart:40/0; 13-*: 37或40/0`。

| 状态（本轮实测） | 面板 summary | 模型 tools 总数 / mcp__ 数 | ws_mcp_* 结论 |
|---|---|---|---|
| 无 server | 0 | 37 / 0 | list: 0 servers / 0 tools |
| 加 hp-echo-1 后 | cwd=P, connected=1, 5 tools | 40 / 0 | list 1 servers / 5 tools |
| 重启 host 恢复旧会话后 | connected=1（无需 resume） | 40 / 0 | list 正常 1/5 |
| PATCH enabled=false | disabled=1, connected=0, tools=0 | 37 / 0 | list: 0 servers / 0 tools；ws_mcp_call echo → Error: ...未连接或连接失败，请先 ws_mcp_search 或 ws_mcp_list 确认 server 已连接 |
| PATCH enabled=true | connected=1, 5 tools | 40 / 0 | list 1/5；ws_mcp_call echo 返回真实 echo（marker hp-p-1，cwd=svc-plain，pid 18384） |
| POST /api/dsh-mcp/session {cwd:W} | cwd=proj-w, 0 servers | 40 / 0 | **未测项**：虽 summary 显示 W 为空，但同轮 ws_mcp_list 实际返回 proj-p 的 1/5（UI 活动会话仍为 P，插件随后又回到 P 绑定）；故这不是真正 UI 切换工作区。见未定项 |
| POST session 回 P | cwd=P, connected=1 | 40 / 0 | list 1/5（proj-p 归属正确） |
| PATCH tool-disable?cwd=P {server:'@<P>/hp-echo-1',tool:'echo',disabled:true} | connected, disabledTools:[echo] | 40 / 0 | ws_mcp_call echo → Error: ws_mcp_call: 工具 ".../hp-echo-1/echo" 已被用户在「MCP」浮窗禁用；工具级禁用作用于 mcp-manager 管辖的全部 MCP 工具（mcp__ 前缀直呼与中间层 ws_mcp_* 一致生效）…；ws_mcp_call where 仍成功（真实 where 结果） |
| 恢复 tool disabled=false | disabledTools 无 | 40 / 0 | ws_mcp_call echo 再次成功（真实 echo，message=hp5-echo-restored） |

- 允许工具可执行：echo/where 均直达真实 stdio 夹具；服务端 logs/echo-main.jsonl 记录 call/reply（28 条入/reply 等，最后 echo message=hp5-echo-restored，cwd=svc-plain，marker hp-p-1）。项目归属：project server 只在 cwd=P 的 summary 中出现；禁用后 UI 拒绝、恢复后可调用；WS 变化下 summary 的 cwd 正确切到 proj-w。截图 11-after-add.png/12-after-restart.png/13-*.png。
- 内部名称可见性："mcp__*" 在 26 个模型 tools[] 请求中均为 0。插件 console 无 "读取工具注册面失败…降级 no-op" 或 "应用工具可见面限制失败" 警告；仅有 onboarding 后 "读不到当前会话（官方 sessions.list 快照无 mainView 行）：项目级 MCP 暂不绑定" 及重启时连接重试。

### A2. round-4 原证据（历史，未重做）

- issues.md:22-26：s10/s11a 两次 tools[] 各 45 项，含 5 个 `mcp__oC9T1AVzO3E___*`；s12 直呼 `mcp__oC9T1AVzO3E___echo`（toolcall-attempt present=true）得到真实 echo {server:'r4-echo-mcp', marker:'ui-proj-1-P', message:'r4-direct-probe'}。本轮 **未复现**（保留原证据，不推断越权、不声称修复）。
- 本轮与 R4 的可见差异（历史分析=假设）：R4 唯一泄漏的 5 个工具属于 `ui-proj-1`，该 server 是重启前经真实 UI 添加（server cwd 含中文空格 "svc 中文 空格"）；s07 重启后多次 GET（不带 cwd）servers=[]，s08 再 setSession(P) 并新增 7 台后 ui-proj-1 才 connected，同轮 6 台新 server 与其残留 5 个按 45=40+5 只有 ui-proj-1 泄露。本轮 server 用 POST API 添加、serverCwd 为 ASCII `svc-plain`，重启后自动 connected，未经过 "重启后 servers=[] 再恢复 UI 旧 server" 路径。以上差异未定因。
- R4 直呼成功说明当时工具确实在模型 tools 并被执行；本轮未尝试直呼隐藏名（内部 id 未取得；见未定）。

### A3. 根因/归层（未定）

- 源码核对（本轮静态，cand-wt）：plugins mcp-manager `src/server/visibility/impl/mask/index.ts` 用每个 live agent 的 `agent.ctx.tools.restrict({deny: [...mcp__<ownedId>__*]})` 隐藏官方 mcp-client 工具；`collectDenyNames` 只对 `isOwnedServerId(id)` 的注册名生效；挂载 deny list 失败仅对 unknown-name 逐名回退，遇降级会 warn "为 agent <id> 应用工具可见面限制失败" / "读取工具注册面失败…no-op"（本轮日志未见）。`src/index.ts:789-821` startAgentVisibility 先于 manager.startAll()，onToolsChange→reproject；ownServer(id) 在 lifecycle.mount 的 onMounted 同步注册，id 由 workspace idFor(root,name) 进程内稳定（12 字符随机）。
- rc.3 语义（`research/rc3/node_modules/@deepseek-ai/dsh-tools/lib/index.js:561-605`）：`restrict` 只限制 inherited tools；"the scope's own registrations and inclusions stay visible"。`visible(scope)` 对 inherited candidates 过各层 restrictions（deny），对 own candidates 直接加入 → **若 mcp__ 工具被注册进 agent 自身 scope，deny 不会隐藏它**。官方 mcp-client 的命名 `mcp__<serverName>__<rawName>`（dsh-mcp-client/lib/index.js:561,622）。本轮没有证据证明 R4 泄漏是 "自身 scope" 注册（官方 mcp-client 是插件上下文全局注册、mcp__ 属 agent inherited）；因此不能把 "自身 scope" 当作已证根因。
- 归层：尚未定因（不在产品源码/宿主间归责）。倾向层：插件可见性遮罩生命周期（agent/created→restrict 的快照/时序）或宿主 restrict 语义在特定时序的边界；需由 R4 原序复现。置信度低（假设）。

### A4. 未测 / 下一步（最小）

- 未测：真正通过 UI 切换活动工作区（本轮 API 只改插件 session 投影；随后 agent P 重新绑定，ws_mcp_list 仍返回 P）；R4 的 "重启后 UI 添加、中文/空格 serverCwd、空 servers 恢复" 原序；插件启停（本轮仅 server 启停与重启 host）；直呼隐藏 mcp__ 的内部名（本轮未取得 server id，不改代码无法记录注册名）；跨 agent 并发/多 agent 会话。
- 最小后续：按 R4 s06→s12 原序做一次（UI 添加 project server cwd 含中文空格 → 重启 host → 确认 GET servers 空 → s08 重设 P 并加 server → 发 ws_mcp_list 轮）；若复现，抓 `agent/created` 时 `tools.getAll()/names(scope)`、visibility phase、registered names 与 deny list（不先改产品）；同时测真正 UI 工作区切换。不要在没有复现前改源码或称已修。

## B. ACL（USG-BUG-02 / #13）

### B1. 本轮合成目录探针（本轮实测，exit 0；logs/acl13-probe.json）

- 脚本 scripts/acl13-probe.mjs（自建有副作用仅 HP/temp/acl-probe/run-<ts>/，不改任何真实用户目录权限）。直接只读 import 候选 `cand-wt/packages/dsh-provider-usage/src/shared/ui-config.ts`（sha256 记 json），调用真实 `atomicWrite`。Windows ACL 用 PowerShell `GetAccessControl`（AreAccessRulesProtected/GetAccessRules SID）+ `icacls` 原始输出双读。
- 私有父目录：icacls /inheritance:r /grant:r *<currentSID>:(OI)(CI)F → protected=true，仅当前 SID 1 条。宽松父目录：icacls /grant *S-1-1-0:(OI)(CI)F → 继承多次 ACE（Everyone、Administrators、SYSTEM、Authenticated Users、Users）。预置宽松子文件 (Node fs.writeFile) 初始含 5 个 SID（Everyone + 4），protected=false。
- 结果：atomicWrite 在 **私有父首次、宽松父首次、宽松父已有继承 Everyone 文件的覆盖** 三种情况均 final **protected=true，仅当前 SID FullControl，inherited=false 单条**（restricted=true）；父目录 ACL 未被改（loose 仍含 Everyone 等）；目录无 *.tmp 残留。内容正确（private 第一次/覆盖、loose 首次/覆盖替换）。
- 此结果复现 R4 U-S15/U-S16（历史 PASS）。当前节点/账户仅一台 Windows 主机；未测跨机、非 NTFS、域环境、管理员/SYSTEM 读取（DACL 仍有 SYSTEM/Administrators 可能不在规则内 —— 本轮 restricted 只验 owner-only 1 条）。

### B2. 本轮隔离 host 实际产生的状态文件（本轮实测，仅元数据，不复制内容）

隔离 host 的 DSH_HOME=HP/temp/home，实际运行后取 ACL（完整 rawIcacls 在 acl13-probe.json hostFiles[]）。共 12 个存在的文件：**3 protected（仅当前 SID）/ 9 inherited**（protected=false，每条 ACE 为 inherited；含 Authenticated Users Modify、Administrators/SYSTEM FullControl、Users ReadAndExecute）：
- protected：`dsh-provider-usage/reports/config.json`、`dsh-provider-usage/reports/last-run.json`、`dsh-provider-usage/.upgrade-version`（atomicWrite 路径）。
- inherited：`@wingsky-1/dsh-mcp-manager/{mcp.json,user-state.json,catalog-summary.json,catalog/db1325691ffabb53.json}`；`@wingsky-1/dsh-notifier/{status.json,history.jsonl,seq.json}`；`dsh-provider-usage/trend/details/2026-12-18.jsonl`；`storages/workspace.json`（宿主文件，参考）。
- 本轮不存在（MISSING，未能抽样）：`@wingsky-1/dsh-notifier/config.json`、`dsh-provider-usage/{user-adapters.json,adapter-state.json,trend/agg/*.jsonl}`。这些在 R4 已抽样（历史：notifier config/status/history、mcp mcp.json/user-state、provider trend/details+adapter-state 7/11 inherited；4/11 protected），本轮不重扩。
- 三个包目录本身（dsh-provider-usage / @wingsky-1/dsh-mcp-manager / @wingsky-1/dsh-notifier）访问规则均 protected=false、8 条继承 ACE → 不能指望 "目录默认已只允许 owner"。
- 敏感类别：mcp.json（MCP server 命令/环境引用）、user-state（状态）、notifier config（bark/webhook 凭据）、history/status（通知内容/回显凭据失败原因）、provider reports/trend（用量数据）、user-adapters（适配器配置）、workspace（会话工作区）。

### B3. 耗时（本轮实测，同机同目录、warm、顺序 await；N=12）

- 本轮：candidate atomicWrite 12 次 **mean 31.8 ms（29.4–35.4，median 31.4）**；baseline `fs.writeFile(tmp,{mode:0o600})+rename` **mean 1.9 ms（1.2–2.8，median 2.2）** → 约 17x，+30 ms/写。含 whoami 一次的首次 warm 约与首批同量级（逐次数组在 json）。
- 历史 R4：candidate mean 37.8 ms（30.2–47.9，median 37.6）vs baseline 1.5 ms（1.1–2.4，median 1.4），约 25x（U-S18）。
- 测量方式/局限：两者都是同一小文件（512B）同目录单线程顺序写，candidate 每次调用一次 icacls.exe（whoami.exe 每进程缓存一次 SID；本轮各次耗时已排除首次 whoami 缓存影响的 warm up），baseline 无 DACL 操作。**不代表**磁盘吞吐/并发/大文件/网络盘/低配机；样本仅 n=12 单次；含进程启动开销；本轮与 R4 的绝对值差受机器瞬时负载影响，但方向一致（约 +30ms）。不能据此说 "全场景 17x"，也不能证明可忽略；也**未测**在高频 append（若逐次 icacls）时的吞吐代价。置信度中（方向高、绝对值低）。

### B4. 裁决与最小修复方向（不实施）

- **裁决：当前实现是 "atomicWrite 逐文件收紧 + 其余写入路径沿用继承 DACL + README 用 POSIX 0600/0700 口径书写、无 Windows 例外说明" 的混合；不是已证实 "目录责任已兜底"。** README `dsh-provider-usage/README.md:430` 写历史数据 0600；`dsh-notifier/README.md:74` 写私有目录 0700、文件 0600、并明确 config/status 含 bark deviceKey/webhook 凭据。Windows 上 Node 的 mode 不改变继承 DACL，所以这两个 README 的声明在 Windows 的现实下落空（至少需文档限定），而 #13 "各写路径仅当前用户" 的期望未达。此裁决依据本轮实测 9/12 inherited + 本轮源码路径，R4 U-S21 为支持历史证据；**未验证**目录归属策略（DSH_HOME 由宿主创建，插件无权改宿主其他文件）。
- 最小修复方向（请主控/维护者裁决范围，不自行实施）：
  1. 范围选择：若 #13 只承诺 POSIX mode，则 README（用 provider-usage:430、notifier:74 及 mcp-manager:49,284 的 "0600"）明确 **Windows ACL 不提供同等级保证**（或限定 "仅 Windows atomicWrite 覆盖的落点"），并降级/关闭 Windows 的 #13 期望；不得宣称已仅当前用户。若要求 Windows 也仅 owner，则属插件逐文件/私有目录责任，需新增实现。
  2. 若扩范围：优先 "插件自建私有目录（0700 等价 DACL owner-only protected）一次收紧 + 文件默认继承 owner-only"（覆盖 appendFile 等所有写点，避免每次写起 icacls），至少要覆盖上述 9 个 inherited 写点；或逐个敏感的 write/append 调用点复用 restrictWindowsFile（已有，ui-config.ts:150-170；每次约 +30ms，需接受代价或合并批量）。
  3. **不得**撤除现有 atomicWrite 的 icacls 保护，也不得未经验证对真实 ~/.dsh 全面推广 icacls。不建议改真实用户目录权限。
- 最小回归（未实施，建议文本）：在自建 `mkdtemp` 合成父目录（(a) owner-only protected、(b) Everyone:(OI)(CI)F 继承）上，对新实现的每条写入路径断言最终 `AreAccessRulesProtected=true` 且仅当前 SID FullControl / inherited=false；父目录不被改；失败不留 tmp；不触碰 ~/.dsh。补 README Windows 限定断言（若选文档路线）。性能回归只记录不设硬阈值：N=12 warm atomicWrite vs writeFile+rename 对照（本轮脚本可复用）。补测缺失文件（notifier config、user-adapters、adapter-state、agg）在真实 UI 写入后的 ACL。

## C. 未定/未测清单（汇总）

- MCP：BUG-MCP-01 本轮未复现（4+13 状态、26 个 toolNames 请求 mcp__=0），R4 原证据保留；根因未定；真正 UI 切换工作区、插件启停、R4 原序恢复、直呼内部名未测；"自身 scope 豁免" 是 rc.3 既有语义但无证据用于 R4 泄漏。
- ACL：合成探针通过；实际 3/12 protected、9/12 inherited；R4 7/11 inherited 的支持证据；未测并发/吞吐/跨机/非 NTFS/真实用户目录（禁止）。是否撤除/扩展属维护者裁决，不实施。
- 本轮未访问外部系统、未提交/推送、未改 main/开发树/round-4/产品源码。

## D. 关键证据索引（均在 HP 下）

- 隔离/预检：logs/preflight-isolation.json；state/ports.json；logs/config-dump.txt。
- 版本/安装：state/init-env.json（provenance plugins-all 字段记录错已知）；logs/install-plugins.log。
- MCP 日志：logs/10-baseline-request.json；logs/11-after-add-request.json；logs/12-after-restart-request.json；logs/13-*-request.json；logs/13-states.json；state/after-*-toolnames.json；state/13-*-toolnames.json；logs/echo-main.jsonl；logs/12-restart-console-events*.json；screenshots/10-baseline.png、11-after-add.png、12-after-restart.png、13-*.png。
- ACL：logs/acl13-probe.json（全部 ACL 原始 icacls/PowerShell SID、timing 数组、hostFiles）；scripts/acl13-probe.mjs。
- 脚本：scripts/{env,ui,flows,preflight-isolation,prep,init-env,echo-mcp,mock-llm-mcp,start-stack,02-dismiss-onboarding,driver,10-baseline,11-add-server,12-restart,13-states,acl13-probe,99-stop}.mjs。
- 清理：scripts/99-stop.mjs → logs/99-stop.json；exit 0；host PID 51060、mock 2812、browser pid 停止；host/browser/mock 端口 portOpen 均 false；host taskkill 记录连子进程一并结束（echo 等）。无遗留服务。

## E. 结论一句话

- MCP BUG-MCP-01：本轮隔离实测 **未复现**（所有模型请求 mcp__ 可见数 0；允许工具可执行、禁用生效、项目归属正确）；R4 历史证据保留，根因未定、需 R4 原序最小复现，不声称修复。
- ACL #13：atomicWrite 逐文件收紧在私有/宽松父目录 **实测通过**；本轮 host 12 个实际文件中 9 个仍继承宽松 DACL（含 notifier 状态/history 与 mcp 配置）；耗时 31.8ms vs 1.9ms（R4 37.8 vs 1.5ms 支持历史）；裁决为 **文档前提与插件逐文件实现不一致**，若 Windows 需仅 owner 须插件对私有目录/敏感写点收权，未实施。
