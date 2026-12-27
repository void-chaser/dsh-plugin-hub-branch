# DSH Plugin Hub 第四轮独立验收最终报告

- 验收日期：2026-12-17（Asia/Shanghai）
- 验收负责人：lead（独立主控）；四个业务 slot：mcp-accept、usage-accept、verify-accept、notifier-accept
- Run 目录：`research/rc3-acceptance/round-4/r4-20261217-221006`（下文证据默认相对此处）
- 被测代码：main `952447f9eda5ad6f388d12484fc1238dfe413d06` + 独立 detached worktree `worktrees/rc3-acceptance-r4` 中未提交的 `stabilization/rc3-stabilization.patch`，34 个修改文件，+253/-73。
- 宿主：DeepSeek Harness 0.3.0-rc.3，Windows，Node v26.15.0，pnpm 11.25.0，真实 Edge headless + CDP。

## 1. 最终结论

**公开 Beta：NO-GO。稳定版：NO-GO。建议作为 RC 候选留在修复/复审阶段，不发布。**

这一轮确实修掉或改善了一批明确问题：MCP 快速接入不再覆盖 cwd，#22 mainView 告警每 episode 归一去重；Provider Usage 添加适配器后胶囊即时更新、报告与推送、多模型、失败降级均有真宿主证据；Verify 的 Edge 1 秒死亡、audit 误报、runtime-tmp 污染通过；Notifier 的并发/草稿/SSE/webhook 在多数场景成立。但仍有 3 个 HIGH（安全边界/状态持久损坏/Windows 权限全写面）、5 个 P2/medium、1 个 P3，并且 `pnpm test` 与 `test:scripts` 均未全绿。

- 四子代理 82 个业务场景：**PASS 60 / FAIL 9 / BLOCKED 2 / NOT TESTED 11**；9 个 FAIL 各映射 1 个缺陷。
- 本轮缺陷：**HIGH 3、P2/medium 5、P3 1**；所有 HIGH 都经主控复核，详见第 6 节与 `issues.md`。
- 第三轮 45 项历史矩阵重测口径：**PASS 27 / FAIL 5 / BLOCKED 2 / NOT TESTED 11 / N/A 0**（不能把第三轮的 PASS 沿用成第四轮 PASS；#27 因 Notifier 设置未做宿主重启持久化改记 NOT TESTED）。
- 自动化门禁：build、typecheck、typecheck:scripts、lint、test:contract、pack:check exit 0；`pnpm test`、递归全量 `--no-bail` 和 `test:scripts` 均 exit 1。没有以旧版本或假全绿替代。
- 真实主链成立：A 单包和 B 纯聚合都跑通了真实 DSH 会话 → `ws_mcp_list`/`ws_mcp_call` 真实 stdio MCP → Provider Usage 入账 → Notifier 历史记录。C 只装 Notifier 时只有通知，无 MCP/Usage 路由。模型是本地 OpenAI 兼容 mock，经真实 DSH agent loop；没有使用真实远端模型。

### 分五包判断

| 包 | 本轮评价 | 主要依据 |
|---|---|---|
| `@wingsky-1/dsh-mcp-manager` | 不建议进公开 Beta | #17 cwd 与 #22 去重通过；但 HIGH BUG-MCP-01 直呼泄漏有子代理真实证据、主控未复现；另有浮窗被遮挡与 mcpServers 导入 400 两个 medium。 |
| `@wingsky-1/dsh-provider-usage` | 不建议进公开 Beta | #21 即时刷新/多模型/超时降级/报告推送很多成功；但 `__proto__` 保留键 STATE 损坏与 Windows 非 atomicWrite ACL 残留两个 HIGH 都经主控复核。 |
| `@wingsky-1/dsh-verify-isolated` | 不建议直接作稳定验收工具，保留内部试用需人工读 warning | #16 的 Edge 稳定、#18 audit 真回归通过；两个 P2 都会错报/漏报 onboarding 阻塞，可能让调用方误判。 |
| `@wingsky-1/dsh-notifier` | 四业务包中风险最低，但本轮 #20 的修复仍无效 | 18 场景 13 PASS / 1 FAIL / 4 NOT TESTED、无 BLOCKED；并发/草稿/SSE/webhook 安全路径成立。P3 可考虑作为已知问题受控发布，但维护者若要求关闭 R3-03，则不应按完成放行。 |
| `@wingsky-1/dsh-plugins-all` | 不建议发布为可独立安装的公开聚合包 | tgz 与第三轮相同（SHA 未变）；默认 registry 下官方 add 装到旧同名传递依赖（peer 要求 0.2.2-rc.5）被 DSH 回滚；只有本地 registry 受控来源能证明本次四个依赖并成功。B 默认空白页还受两插件浮窗遮挡影响。 |

若只能先解一个发布阻塞，优先处理两个可复现 HIGH（USG-BUG-01、USG-BUG-02）并定位/关闭 BUG-MCP-01 的触发状态；随后修 BUG-MCP-02/03、两个 Verify P2、R3-03，明确聚合包的同名依赖发布策略。

## 2. 基线、范围与真实性方法

- 先核验 main 与 worktree 同一 HEAD，porcelain 分别 0 与 34（候选修改），在 worktree 构建/测试；patch 重放与文件数在阶段一完成。正式 main 不含候选，所有读数都来自候选 worktree 或其制品。
- 始终使用 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`（0.3.0-rc.3）的绝对入口，不用桌面 App 的高版本；更无 DSH 源码修改。
- A = home-a/profile `verify_rc4_a`，4 个单包依赖；B = home-b/profile `verify_rc4_b`，只依赖聚合 tgz；C = home-c/profile `verify_rc4_c`，只装 Notifier。三者分别独立 DSH_HOME、TEMP、TMP/TMPDIR、cwd、session、端口、mock 和浏览器标签。
- 四个子代理各有独立 `R4_NS` 分片（state-<slot>/raw-logs-<slot>）、home/profile/TEMP/cwd、浏览器进程、mock、日志截图；端口约定 mcp 9210–9249、usage 9250–9289、verify 9290–9330、notifier 9331–9419；lead 用 8447(A)/9431(B)/9432(C)/9440(mclone)/6939(CDP)/9420–9422,9441。无可写资源共享。
- 主控与子代理的默认 `USER_HOME\.dsh` 未用于验收；运行前后只读元数据，最后 LastWriteTimeUtc 仍 2026-12-17T12:20:22.612Z，与第三轮基线一致。
- 证据真实性分级：① 真实宿主 + 真实浏览器 + 本地模拟模型；② 真实宿主/真实 HTTP API/真实文件系统与 DACL；③ 合成事件或故障注入；④ 纯单测门禁。只有①/②用于“业务链成立”，没有把④或历史第三轮当本轮 PASS。
- 未请求真实 DeepSeek 账号/付费端点/外网通知（BLOCKED 或 NOT TESTED）；本地 127.0.0.1 mock 返回脚本化工具调用（提示内 `[R4_CALL_B64]`），不能等同于真实模型自主决策或真实供应商。`runtime` history 的 `browser ok/system ok` 是管线裁决，不等于用户看到系统弹窗/听到声音。

## 3. 公共基础设施、门禁和制品来源

### 3.1 门禁（真实 exit code）

| 命令 | exit | 关键读数 |
|---|---:|---|
| `pnpm build` | 0 | gate-build.log；产物正常 |
| `pnpm typecheck` / `typecheck:scripts` | 0 / 0 | 无类型错误 |
| `pnpm lint` / `test:contract` | 0 / 0 | 契约门禁通过 |
| `pnpm pack:check` | 0 | 本轮第二轮 ENOENT 兼容问题未复现 |
| `pnpm test` | 1 | gate-test.log，28.1s，提前止于失败 |
| `pnpm -r --no-bail --filter !dsh-plugin-hub run test` | 1 | shared 749 pass/4 skip；notifier 1699/16 fail/11 skip；mcp 1978/12 fail；provider 3780/7 fail/8 skip；verify 388/0/0 → 合计 **8594 pass / 35 fail / 23 skip** |
| `pnpm test:scripts`（可丢弃副本） | 1 | **1512 tests：1397 pass / 113 fail / 2 skip**，486.2s |
| baseline worktree 同选测 | 1 | 64 fails（候选为 35；减少 29 不代表通过） |

归因边界：35 fail 中包含 Windows 对 POSIX mode 0600/0700 的断言、缺 D-Bus/gdbus 的 system 能力探测、symlink 权限、mtime/时序类断言；已有第三轮平台工作单。未逐条完成所有 35 条的根因归类，所以不宣称“纯环境、可忽略”。`test:scripts` 113 fail 也未逐条分类。第一次串行 `pnpm test` 曾出现一个 mcp E2E rename version.tmp→version 的 EPERM，后续同型未再复现，按 flaky/并发 TEMP 待查另记，不算固定失败。

### 3.2 制品 SHA-256 与安装指纹

`artifacts/SHA256SUMS.txt`：

| 包 | tgz SHA-256 |
|---|---|
| mcp-manager | `6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e` |
| notifier | `5ea1bc553acd6137a94906f901c352ea0aa33937019ee365d50cbda04af3f5c9` |
| plugins-all | `e59629dc343b01c1bde6d2c9cb2c89c3a4a5b632c6b63c5ede32fec72c5de1d5` |
| provider-usage | `bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980` |
| verify-isolated | `144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1` |

安装后五个 `lib/index.js` 与本地 tarball 逐项一致（详见 `logs/installed-packages-fingerprint.json` 及重装日志）：mcp `bbc0a9ef…6571`、notifier `9853b58b…7ca3`、usage `79f23645…136c`、verify `79f333b7…2f0d`、aggregate `b0ad1b6f…119f`。本轮四个单包 tgz 都与第三轮不同，聚合 tgz 与第三轮相同（SHA 未变）。

- A：`package.json` dependencies 全部 `file:.../artifacts/<pkg>-0.2.13.tgz`；四个都已安装并加载。
- B：dependencies 只有聚合 `file:.../wingsky-1-dsh-plugins-all-0.2.13.tgz`。四个传递依赖 resolved 是本轮本地 registry `127.0.0.1:10208/tarballs/...` 而不是公网同名；安装后四依赖 lib hash 逐一等于候选 — 这就是题面要求的“B 四个依赖都是本次制品”证明。
- **来源风险**：B 用默认 registry + 绝对聚合 tgz 执行官方 `dsh plugin add` 时，pnpm 安装成功但 DSH 兼容检查报 0.3.0-rc.3 与 mcp/notifier/provider 的 requirements `0.2.2-rc.5` 不兼容，随后恢复 package/lock/node_modules，exit 1。也就是说聚合的 0.2.13 传递依赖在默认源解析到旧同名包（旧 peer）；这是版本发布/registry 策略问题，不是本轮 aggregate 文件内四个候选代码。用本地 registry（五包均指向本轮 tgz）后官方 add exit 0、bundles 恢复、全部哈希正确。**不能把一次本地 registry 成功说成默认源安装成功。**

## 4. 主控跨插件链路与生命周期（A / B / C 对照）

### 4.1 同一条业务闭环

流程在真实 Edge 里输入中文请求；DSH 真实加载 provider r4mock 与 agent loop；提示里的 base64 指令让本地 mock 发出 `ws_mcp_list` / `ws_mcp_call` 的 tool call；真实 DSH 执行 ws_mcp_*，后者调用真实本地 stdio MCP 进程（echo/marker）；下一轮模型回复 tool result；Provider Usage 对每次模型调用入账；Notifier 在 turn-end/done 记录裁决历史。

| 阶段 | A 单包（4 tgz） | B 纯聚合 | C 只 Notifier |
|---|---|---|---|
| 初始真实会话（一轮） | 144 tok / calls 1 / turns 1 / toolCalls 0 | 同 | 会话成功；无 Usage 路由（计数 N/A），只看 Notifier 历史 |
| 加 global echo 后发 `ws_mcp_list` | 结果：cwd-a 1 servers/2 tools；累计 432 tok / 3 calls / 2 turns / 1 toolCall | cwd-b 1 servers/2 tools；同累计 | — |
| 发 `ws_mcp_call echo`（A: hello from dsh r4 A；B: hello from dsh r4 B） | 真实结果 `R4MCP[a] echo: … — done.`；720 tok / 5 calls / 3 turns / 2 toolCalls | `R4MCP[b]…`；同 720 / 5 / 3 / 2 | — |
| Notifier 历史 | 6 条 = 3 个 turn-end(kind-off suppressed) + 3 个 done(browser ok, system ok) | 6 条同构 | 1 个 turn-end + 1 个 done = 2 条 |
| host 停止→再启后再发一次 echo | 1008 tok / 7 calls / 4 turns / 3 toolCalls；history 8 | 1008 / 7 / 4 / 3；history 8 | — |

- A 证据 `logs/lead-a-mcp-e2e.json`、`lead-a-lifecycle-restart.json`（exit1 只因为等待串把 [a] 写成了 [b]）、`lead-a-restart-recheck.json`（exit0，exactSeen）、`lead-a-restart-recheck.json`；截图 r4-20、r4-21、r4-24。B 证据 `lead-b-e2e-summary.json`、`lead-b-state-after-toolcall.json`、`lead-b-lifecycle-restart.json`；截图 r4-b-05..09。C `lead-c-e2e.json`；r4-c-02。
- Notifier 送达实测：history 中 done 的 browser/system ok 是服务端裁决；真正的系统弹窗/Windows toast/声音本轮没亲自观察，列为 NOT TESTED，不当作已向用户送达。
- C 的 `/api/dsh-provider-usage/health`、`/api/dsh-mcp/servers` 均 404；`/api/dsh-notifier/{health,status,history}` 在 C 为 200 且有真实会话历史。确认不是“所有插件都在 C 里”。
- 明细自洽：Provider Usage 原始 detail 每次 input 104 + output 24 + cacheRead 16 = 144；B 5 条 detail/counter 累计 144→288→432→576→720，和 UI/趋势 summary 一致；重启后不丢不重。

### 4.2 启停、持久化、卸载/重装、重复注册

- **重启**：A/B 都验证停止宿主进程后端口释放、重新启动同一隔离 profile。旧 3 轮对话、720 tok、hist6、MCP server connected/cwd 全回读，未发新消息不重复入账；再发新 echo 后 1008/hist8 且真 echo 日志有新 pid。A/B UI 截图都保留了旧会话详情。说明 session、usage、notifier history、MCP store 均持久。这不是“插件 disable/enable 开关”的专项；本轮未测完整 UI 插件启停开关。
- **B 官方卸载**：stop host → 数据树 digest 前后一致（18 files，102784 bytes，sha256 `8a2d3594…0ffd9d`）→ `dsh plugin --profile verify_rc4_b remove @wingsky-1/dsh-plugins-all` exit 0（891ms）→ dependencies={}，bundles 只剩 base/web-app；但 node_modules/@wingsky-1 5 个目录还在（pnpm 行为）。重启基础 DSH 仍能读旧会话，四个 Hub 路由全 404，证明不再加载。
- **B 重装**：官方 `dsh plugin add` 默认 registry 路径 exit1 被 DSH 回滚（见 3.2 来源风险）。在临时本地 registry 受控位置再执行官方 add（输出请求日志证明命中五包；exit 0，1377ms），dependencies 回来、bundles 恢复、四依赖和聚合 hash 均候选。重启/刷新后旧会话、用量、历史、server 全在，随后发 `hello after reinstall B recheck` 真 echo 到 pid35920，1584→1872 tok / calls11→13 / turns6→7 / toolCalls5→6 / hist12→14。证明卸载重装不丢数据且新调用不是缓存旧响应。
- **重复注册/混装**（`OBS-REG-01`，不是 9 个缺陷之一）：在 disposable home-dup 复制 B profile，只在 dsh.profile.bundles 末尾追加独立 `@wingsky-1/dsh-notifier`。`--dump-config` 确实出现两次 dsh-notifier；按发布说明（聚合+独立混装报 duplicate entry）预期宿主应启动失败，但实际 host 6s 仍活、UI 及三个 Hub API 200。只测 bundles 追加，依赖仍只 aggregate，未设 direct dependency、未测双实例副作用。需维护者确认文档/检测逻辑；本轮历史项 #26 记 FAIL（仅重复注册子项）。
- **旧配置迁移**：在 disposable mclone（复制 mcp 槽状态）把 MCP `mcp.json`/`user-state.json` 与 Notifier `history.jsonl`/`status.json`/`seq.json` 移到 home 根旧位置，删除目标及两个 version 文件让升级链从旧版重走。重跑后 5 文件全部在新 `<DSH_HOME>/@wingsky-1/...`，sha 与迁移前备份完全一致，旧位置留 `.migrated.bak`，两 version 回 0.2.13。首次 smoke 失败是脚本只 unlink 有 legacy 的条目、忘删 version 文件导致升级链没跑；`lead-migration-smoke.json` 和 `lead-migration-retry.json` 都保留。
- **中英文与窄屏**：真实设置中 English→中文即时切换，页面 label 变中文；刷新、宿主重启后仍中文；语言持久化 PASS。B 在 760×900/600×760 时 document.scrollWidth=innerWidth，无横向溢出，但出现 280px 工作区抽屉；浮窗位置会靠近/可能重叠（600/760 量测 MCP 在用量上方的不同布局，未在该布局真实点测）。1280×900 两浮窗在 B 没出现子代理 1440 的完全遮挡；遮挡是真实几何与真实点击证据，不能用 1280 未遮反驳。深/浅主题本轮未复测（#43 为 NOT TESTED 部分）。

## 5. 四个子代理：覆盖面与至少一个成功结论

四个代理都在独立 slot 中运行真实 DSH + 真实 Edge（verify 的浏览器由它自己启），没有继续向下委派。详细原始操作、预期/实际、频率与证据在各 `subagents/<slot>/report.md` / `findings.json`，完整 82 行见 `test-matrix.md`。

| slot | 场景结果 | 典型成功证据（主控抽查/复核） | 失败/关注 |
|---|---|---|---|
| mcp | 19：15P/3F/0B/1NT | UI 快速接入 POST 同时带 cwd=project（含中文/空格）和 serverCwd；store 与真实 child cwd 一致；#22 3 次 reload 各 1 条 warning、P/W 切换 0；超时/崩溃/重连/重启真实验证 | BUG-MCP-01/02/03；UI-05 NOT TESTED |
| usage | 24：18P/3F/1B/2NT | 真实 UI 加适配器后立即涨胶囊无需 reload；多模型 714 tok/4 calls；失败/超时保留 stale；热 reload；报告生成/本地 webhook 3/3、manual 去重、真调度 tick 补发；ACL atomicWrite 12 次通过 | USG-BUG-01/02/03；U-S22 retry BLOCKED、U-S23/S24 NOT TESTED；U-S18 WARN |
| verify | 21：14P/2F/1B/4NT | --browser 连续 3 夹具×3 checkpoint 9/9 存活；snapshot --url state 成功；audit 合法 session 0 误报，3/3 合成注入告警；kill dsh 退出清理 | V4-BUG-01/02；S05 无 pnpm BLOCKED；S06/S19–21 NOT TESTED |
| notifier | 18：13P/1F/0B/4NT | 双页 409→加载最新、双击1PUT、离线重试、超时恢复、迟到响应；真实 loopback webhook 收到（3000ms 成功，500 失败，hang 超时无重试风暴）；SSE since 补拉不丢重、去重；GET 掩码 | F-R4-NOTIFIER-01 #20；N-15..18 真实弹窗/toast/声音/业务事件未测；N-05 子步骤 BLOCKED |

### 5.1 主控复核每个 HIGH 与边界

1. **BUG-MCP-01**（HIGH）：mcp 子代理原始请求（`s10`、`s11a`、`s12`）是真的 DSH 会话经 mock 记录到的 45 tools/5 个 mcp__* 与成功直调；这不是静态推断。但主控在 lead B（40 tools）、B 重启、B 新会话、mcp 槽克隆有 9 servers/45 tools 时、mclone 动态 10 servers/50 tools 时、mclone 新会话，共多组均只看到 40 tools、4 个 ws_mcp_*、无 mcp__*。所以只能记录“特定真实状态已确证 + 常规路径未复现 + 根因待证”，不能写全环境必现，也不能把它按误报关闭。如果直呼确实可达，绕过工具禁用/根校验是安全边界问题。
2. **USG-BUG-01**（HIGH）：主控在 mclone 用真实 host API 重做 `__proto__` 适配器：inspect/add 200、enabled 映射丢该键、stats?provider=__proto__ 504 4ms 超时、硬刷新坏状态，确证关键机制。mclone 本来没有手工选中 r4mock，故主控没有独立重演子代理的“旧选择被破坏”；子代理原始 `after-host-restart-probe.json` 与报告一句概括也有出入，`issues.md` 已明确只写原始日志支持部分。根因 `registry.ts:294-295` 普通对象 `enabled[provider]=name`。
3. **USG-BUG-02**（HIGH）：主控以真实 host 产物 Get-Acl 复核 7 个未保护文件：两个 Provider + 三个 Notifier + 两个 MCP，全是 inherited 4 ACE（Administrators Full、SYSTEM Full、Authenticated Users Modify、Users ReadAndExecute）。atomicWrite 受保护 4 件。根因是 appendFile/writeFile/rename 不在同一 ACL 收紧路径。README 只承诺 atomicWrite，属于 #13 范围澄清，但若安全目标是“本机其他用户不能读敏感状态”，则 residual 必须当 high 风险。
4. 其余重要 FAIL 如 Notifier #20（6/6 专用）、Verify P2（3/3 与 2/3 suite）都有重复证据；Notifier 子代理没有修代码，只读验证。

## 6. 根因归类（共享/模式）

- **边界校验只查形状、不查安全保留语义**：Provider registry 以普通对象存 enabled，`__proto__` 键不成为 own key；USG-BUG-01。适配器 zero-import 契约也只在文档不在校验；USG-BUG-03。导入 API 对 mcpServers 包装格式只按顶层 parse；BUG-MCP-03。共同点是单元 happy path 通过，真实用户输入打破隐含假设。
- **Windows 安全承诺分散在多个写原语**：只有 `atomicWrite` 做了 SID/icacls 限制，历史/details、状态、file-io 的 appendFile/writeOnce 未覆盖；USG-BUG-02 不是单个包问题，Provider/Notifier/MCP 三包都受影响。
- **对 DSH rc.3 工具继承/restrict 语义的假设失配**（待验证）：visibility mask 用 `tools.restrict`，子代理真实请求证明直呼工具可出现且可执行；主控未复现说明还有状态变量。需以 rc.3 契约+专项测试定位，不能只靠普通 smoke。
- **异步时序/固定短等待**：Notifier POST 立即 200 与 archive 异步之间的新 loadHistory 抢跑（F-R4-NOTIFIER-01）；Verify 关弹窗后 250ms 重探早于 DOM settle（V4-BUG-01）。都是“立即一次读”不满足最终一致性；复杂一点的 UI 要订阅完成或轮询到条件。
- **跨插件的像素/z-index 没有单一布局仲裁**：MCP floatTop 40+40 与 Usage offsetY48 同右对齐，后者 z40 盖住前者，默认空白页真点进不了 MCP。单包测试各自通过，组合默认场景失败（BUG-MCP-02）。
- **聚合包与同名版本的发布来源隔离**：aggregate tgz 没变，传递依赖用 semver 同名到默认 registry 会拿旧 0.2.13（旧 peer 0.2.2-rc.5），DSH fail-closed 回滚；本地 registry 才装到本轮四个候选。Beta 发布前必须升版本/发布四个新包或明确受控 registry，不可仅上传未变 aggregate。
- **平台兼容债务仍使全量门禁红**：Windows chmod 断言、D-Bus 缺失、symlink/timing 等使 35 failures；atomicWrite 真加 ACL 后测试断言与实现仍有平台差。虽不全是业务缺陷，但都是发布拒绝的客观 gate。

## 7. 结论理由与下一步

不能放行公开 Beta 的直接原因不是“还有些边角没测”，而是：
1. 一个 HIGH 直呼泄漏已有真实会话可执行证据，安全承诺（模型只能经 ws_mcp_call）尚未可信。即使主控多轮未复现，缺少可复现条件/修复前不能推出不存在。
2. Provider Usage 两个 HIGH 都可复现：普通用户输入就能让启用的 provider/UI 状态坏掉；真实敏感文件在 Windows 上仍继承宽 ACL。
3. 五包中 MCP、Provider Usage 明确有 HIGH，Verify 两类 onboarding 提示会错；Notifier 的 R3-03 候选修补实测仍无效；聚合还依赖 local registry 才能装到本轮四个依赖。
4. `pnpm test` 与 `test:scripts` 不是全绿，不能声称完成发布门禁。

建议维护者下一轮最小准入条件：① 修 USG-BUG-01（拒保留键/Map）并回归；② 统一 Windows ACL 写面或明确获准缩小 #13 审核范围并记录残余风险；③ 定位 BUG-MCP-01 的触发条件（对子代理快照 vs 主控环境差异做对照，用请求 tools 列表断言+直呼 pre-execute 拒绝做集成回归）；④ 修 BUG-MCP-02 布局、MCP-03 导入、Verify 两处 early-return/250ms、Notifier archive 后刷新；⑤ 修/重发四个依赖及 aggregate 的版本源并验证默认源安装；⑥ 复跑全量门禁或明确逐项平台豁免。

## 8. 交付物、清理与边界声明

- 本报告：`acceptance-report.md`；执行摘要：`README.md`；追溯矩阵：`test-matrix.md`；问题：`issues.md`；制品哈希：`artifacts/SHA256SUMS.txt`；各子代理 `subagents/<slot>/{report.md,findings.json,scripts}`；主控脚本 `scripts/lead-*.mjs` 及 helper；证据 `logs/`、`screenshots/`。
- 全部 lead host/mock/浏览器/mclone 在结束时已清理：`logs/lead-cleanup-final.json` ok=true，9 个 lead 端口全部 closed、PID aliveAfter=false；Get-NetTCPConnection 检查 9210–9441 无监听；Win32_Process 无含本 run 路径的 Node/Edge。四个子代理各自 `cleanup*.json` 都确认自有资源关闭（usage cleanup-usage、notify cleanup、mcp cleanup-final、verify cleanup-final）。
- 最终状态：main porcelain=0、HEAD 仍 952447f9…；候选 worktree porcelain 为 34 files（预期未提交候选）；未改 DSH 源码、未改版本号、未 push/tag/发布、未改 GitHub issue。没有动默认日常 profile 内容；验收只在隔离 temp/home-*、cwd-*、*-tmp。
- 未测/受限：真实远端模型与真实账号；真实系统通知/声音可见性；真实审批/提问/失败/子代理事件；Verify 官方安装后真实 web+Edge、正常退出/端口冲突/启动失败清理；MCP hasSecrets 改名/归属；Node 24 对照、离线安装复跑、完整逐条 35 单测失败归因。详见 `test-matrix.md` 与 `issues.md`。
- 验收过程已披露的误操作/夹具问题（不是产品缺陷）：usage 子代理早期误连 lead host-a 改 Notifier 报告配置，经回滚 matchesBefore=true、无投递/历史，主控复核 hist8/usage1008 未变，只有 config revision 残留；主控 workspace 正斜杠、后台 tab rAF、迁移脚本忘删 version、断言/变量笔误、外部超时后补采等均在 `issues.md` 第四节有记录。
