# 第三轮问题与观察清单（issues）

严重度：P1=阻断该包主要使用路径，发布/公开测试声明前须修或明确降级说明；P2=明显影响正确性/可用性；P3=轻微或观察项。
状态：所有条目均为本轮在隔离环境的真实宿主/真实 Edge 中实际观察；未发 Issue、未改仓库、未改产品代码。确定性（证据可信度）与根因置信度分列。

## R3-01（P1，限 dsh-verify-isolated）`--browser` 启动的独立 Edge 在隔离实例就绪后约 1 秒内死亡，浏览器驱动全线失败

- 现象（两次完整复现）：`verify-isolated.mjs --port 0 --browser --no-build --audit --json -- <worktree>/packages/dsh-notifier` 就绪约 11 秒；`browser.state` 里 pid=49704（第二次运行同类）；1.5 秒后 `Get-Process` 查无此 pid；`node browser-driver.mjs snapshot --state <home>/browser.state --url state --json` 返回 `{"ok":false,"error":"浏览器实例未运行（pid=20028 不在），请先 launch"}`（第一次试跑同型错误），CDP 端口 `fetch failed`。
- 证据：`logs/vi-run2-summary.json`（browserAfterReady.alive=false, cdpOk='ERR fetch failed'）；`logs/vi-run2.stderr.log`；进程/端口读数见本报告对话采集。
- 对照实验：
  - 在同一 run_code/子进程环境改由我们自己 `spawn` Edge（`--headless=new --remote-debugging-port`；分别 stdio=ignore、stdio 带 pipe）→ 进程持续存活、`/json/version` 200。
  - 在 PTC 内直接 spawn `browser-driver.mjs launch --state ...`（stdout/stderr 重定向）→ exit 0 但 stdout 为空且未写 state；stderr 有 Edge 日志 `Unable to move the cache: 拒绝访问 (0x5)`、`Unable to create cache`、`Gpu Cache Creation failed: -2`（`--user-data-dir` 指向本轮 temp）。
  - 由 pwsh 工具前台直接跑 `browser-driver launch` 时能建 state，但命令结束进程即消失（该工具会结束其进程树，本对照不足以定性）。
- 影响：`--browser` 路径在本机不可用；配套的 browser-driver 截图/证据自动化不可用，只能人工用另一个浏览器打开带令牌 URL；该路径也不能作为公开测试版的稳定承诺。基础隔离实例本身正常（见 R3-04 及报告）。
- 根因置信度：低。症状确定性高。候选方向（待修时验证）：Windows 上 `spawn(...,{shell:true})` 的 Edge 子进程没有从 Node 的 job object 脱离（`unref()` 不等于 `detached`）；或 `browser-driver.mjs` 成功路径 `process.exit(0)` 导致子进程被带走。建议：`detached:true` + `windowsHide`、等 CDP 可达后再返回，并补 Windows 生命周期用例。
- 最短复现：`node research/rc3-acceptance/round-3/scripts/vi-lifecycle.mjs`（日志 `logs/vi-run2-*.json`）。

## R3-02（P2）MCP Manager「快速接入」填写的 cwd 被当前会话目录静默覆盖

- 步骤：MCP 管理器浮窗 → 快速接入 → 名 `r3-echo`、作用域 `global`、传输 `stdio`、命令 `D:/Apps/NodeJS/node.exe`、参数 `…/scripts/mock-mcp-echo.mjs`、`cwd` 填 `…/round-3/temp/cwd-a`、env 两行 → 保存成功，状态 connected、tools=[echo,marker]。
- 实际：落盘 `temp/home-a/@wingsky-1/dsh-mcp-manager/mcp.json` 的 `cwd` 是 `USER_HOME\文档\deepseek-harness\default-workspace`，不是表单填入值。证据 `logs/mcp-01-add.json`、上述 mcp.json。
- 源码归因（高）：`worktrees/rc3-acceptance/packages/dsh-mcp-manager/src/client/float/quick-add.ts:234-238`：`payload = {...server(含 cwd), scope, ...currentCwdBody(state)}`，后者带 `{cwd: state.currentCwd}` 且排在最后，覆盖用户输入。
- 影响：stdio MCP 服务无法通过表单指定工作目录；依赖相对路径/工作目录的工具会跑在默认工作区。服务仍可启动（本例只依赖绝对路径，功能通过）。
- 建议：仅当表单 cwd 为空时才回退 currentCwd，去掉该 spread 或调换顺序；补“cwd 明确设置不被覆盖”的 UI/单测。

## R3-03（P3）Notifier「发送测试通知」成功后，通知记录列表不自动刷新

- 步骤：通知记录 tab 初始为空 → 点「发送测试通知」→ 弹测试通知成功（webhook 收到真实 POST，history API 已有 1 条），但列表仍显示「暂无通知记录」；点「刷新」或整页刷新才出现。
- 证据：`logs/notifier-08-real-test.json`、`logs/notifier-09-history.json`（autoRefreshedAfterSendTest:false 等）；截图 `n-23-after-send-test.png`、`n-24-notifier-history.png`、`n-32-history-after-send-no-refresh.png`、`n-33-history-after-manual-refresh.png`。
- 源码归因（高）：`packages/dsh-notifier/src/client/index.tsx:1283` 无参 `sendTest()` 只 `loadStatus()`，未 `loadHistory()`。
- 影响：小困惑，用户以为通知没发/历史丢了。建议测试成功后调用 loadHistory 或局部插入记录。

## R3-04（P3）Verify Isolated 的 `--audit` 在正常打开隔离实例 UI 后把 DSH 自己创建的 sessions 写入判为「可疑」

- 步骤：不带 `--browser` 启动（`logs/vi-run3-summary.json`），用我们的 Edge 打开隔离实例的带令牌 URL（新 origin 默认英文），点 Continue / 关掉 Get started，再点 Plugins 看到已安装 Notifier（`hasNotifier:true`，`screenshots/vi2-02-plugins.png`）。
- 实际：`verdict.audit.conclusion='suspicious'`，4 条新增：`sessions`、`sessions/--C-Users-local-user-...-default-workspace--`、其中 `session-b89ade60-…` 目录与其 `session.v4.jsonl.zstd`。stderr 末尾「审计:可疑项 4」「审计: 4项可疑」。我们未发任何消息，仅浏览 UI。
- 证据：`logs/vi-run3-verdict.json`、`logs/vi-run3.stderr.log`。前两次 `--browser` 运行没有进入 UI，suspicious=0（`logs/vi-run2-verdict.json`）。
- 影响：交互式使用时审计噪声/误报，削弱信号。根因置信度中：白名单 v4 未覆盖 DSH web 正常 bootstrap 的 session 写入。建议把 rc.3 会话持久化路径纳入白名单或单独归类；加入“打开页面不算可疑”的用例。

## R3-05（P2/P3）Verify Isolated 在 rc.3 上无法从产物提取内测声明版本/命名空间，首启弹窗不再预置跳过

- 现象：stderr 每次运行都有「警告: 未能从 dsh 产物提取内测声明版本与命名空间（布局或客户端常量变化？）——首启「内测声明」弹窗保留，由 browser-driver 导航后兜底跳过」；手工打开隔离实例确实先看到 Preview Notice，点 Continue 后又出现 Get started 登录弹窗（需 Close），跳过后主界面/插件页正常。
- 证据：`logs/vi-run3.stderr.log`、`screenshots/vi2-01-first-open.png`、`screenshots/vi2-02-plugins.png`、`logs/vi-run3-summary.json`（`onboardingDialogBefore:false` 是取值时序问题，以截图/正文为准：首次打开 English 版 Preview Notice）。
- 影响：与 rc.3 的兼容性缺口；正常路径本应由 browser-driver 兜底，但 R3-01 使兜底也失效。建议更新 rc.3 的客户端常量提取/预置 settings 逻辑，并在 rc.3 上补回归。

## R3-06（P3，观察）Provider Usage 确认添加新适配器后，浮窗胶囊要 reload 才更新

- 现象：UI 确认添加 r3-usage-local 后，API 的 stats（provider=r3mock）已是 `ok:true, capsuleHtml:'<span>42 次</span>'`，但原页面浮窗仍显示 `r3mock`、title 仍「未配置适配器，点击查看接入引导」；刷新页面后变为 `42 次`、title「r3-usage-local · 缓存 · 更新于 刚刚」，点开面板有适配器 HTML 两行。
- 证据：`logs/usage-07-adapters.json.json`、`logs/usage-07-stats_provider_r3mock.json`、`logs/usage-07-health.json`；截图 `u-14-adapter-added.png`、`u-15-float-with-adapter.png`、`u-17-float-after-reload.png`。
- 影响：轻微，添加后无即时反馈；可能由 30s 轮询或需要重置缓存导致。建议添加成功后触发一次刷新。

## R3-07（P3，观察）Provider Usage stats 的 lastSuccessAt 一直为 null 而 fetchedAt 有值

- 证据：`logs/usage-07-stats_provider_r3mock.json` 与 `logs/usage-09-adapter-errors.json`（成功/失败周期）：`fetchedAt:1797511656882, lastSuccessAt:null, adapterVersion:0`（仅成功 adapter）；未在 UI 看到对应字段。未确认是否为契约预期（是否只在缓存轮换时填）。
- 建议：核实字段语义或填值；若为未实现字段可删除避免误解。

## R3-08（P3，观察）A/B 控制台反复出现 dsh-mcp-manager 的项目级绑定 warning

- 文本：`[dsh-mcp-manager] 读不到当前会话（官方 sessions.list 快照无 mainView 行）：项目级 MCP 暂不绑定。未知不等于无项目，故不向宿主发送清空。`
- 出现条件：A（已有一个真实会话）与 B 首次打开页面时均出现；无 JS exception。证据：`logs/a-plugins-snapshot.json` 等 ui 快照 events。
- 影响：控制台噪声；未观察到功能损坏。可能为“快照尚无 mainView”的正常保护分支。建议降级为 debug 或加去重。

## R3-09（设计观察，不计缺陷）Notifier 渠道卡片的「发送测试」恒走草稿 dry-run，回环 webhook 会被安全策略拒绝

- 渠道卡片上的「发送测试 / 用未保存配置测试」→ `sendTest(channelId)` 永远 dry-run，不写历史；dry-run 的 secure-fetch 拒绝 127.0.0.1 等（`回环地址（127.0.0.0/8）`）。所以测试本地 webhook 卡片显示「投递失败」属预期安全设计。
- 要走真实投递管线应使用「通知记录」tab 的「发送测试通知」（POST /api/dsh-notifier/test 无 body），此时回环 webhook 真实收到 1 个 POST。
- 建议：UI 上区分「草稿连通性测试（禁内网）」与「真实投递测试」的说明，避免用户把安全拒绝当故障。

## R3-10（环境/文档前提）`dsh plugin add` 需要 PATH 中有 pnpm

- 无 pnpm 的 PATH：`dsh plugin --profile verify_rc3_r3_d add <notifier tgz>` exit 1：`'pnpm' is not recognized as an internal or external command…`（`logs/official-add-d.log`）。
- 给 PATH 放 `scripts/shim/pnpm.cmd`（node + 本机 pnpm.mjs）后：先 `--from-default-profile web --dump-config` 初始化模板，再 `dsh plugin --profile verify_rc3_r3_f add` 四个 tgz exit 0（2.4s），bundles 自动写入四项；4 插件 UI 可见。
- 另外新 profile 若不是 web 模板（E 槽）时 `dsh plugin add` 的 bundles 只有 base+notifier，缺 `@deepseek-ai/dsh-web-app` → 无 Web UI；应先 `--from-default-profile web`。
- 结论：第二轮 AC-004 的 EPERM 安装失败本轮未复现（在 PATH 有 pnpm 的条件下成功）；这是环境前提问题，不算产品缺陷，但 README/验收文档应写明 Windows 需要 pnpm 可用与 web 模板。

## 第二轮遗留的更新

| 编号 | 第二轮 | 第三轮状态 |
|---|---|---|
| AC-002 Windows 测试失败归因 | FAIL 未完全归因 | 第三轮复跑结果一致（`pnpm test` 747/2/4，`test:scripts` 1350/160/2），168→160 变化已给失败集合差；未逐项归因。见 `test-matrix.md` 与 `windows-ci-proposal.md` |
| AC-003 README 字段警告 | P3 | 未复测 |
| AC-004 官方 add EPERM | P1 FAIL | 本轮 PATH 有 pnpm shim 时 F 槽 exit 0，A/B/C UI 真加载；本轮不复现 EPERM（受控条件下 PASS） |
| AC-005 UI/业务未验收 | P1 | 本轮已大量覆盖（见报告），仍有 NOT TESTED 子项 |
| AC-006 verify-isolated 不接受 `.tgz` | P2 | 本轮用本地目录路径通过；未用 `.tgz` 重测，仍未关闭 |

## 本轮明确未测/未覆盖（不作为缺陷）

- 真实 DeepSeek 账号登录、付费模型调用、真实外部通知（Bark/公网 webhook）。
- 浏览器通知权限允许后真实 Notification 弹窗、Windows toast 的实际可见性与声音、审批等待事件、子代理事件、真正多会话并发归属（第三轮已补真实任务出错、向你提问事件；见报告 Notifier E2E）。
- MCP 编辑/删除（UI）、工具禁用后的真实调用拒绝、超时（15s+25s）、两工作空间同名服务隔离、`.mcp` 导入。
- Provider Usage 报告（日报/周报/月报）实际生成与推送（会发真实 LLM 请求，未做）。
- 插件级卸载/重装、重复注册、Node 24 对照测试、`pnpm pack:check` 兼容调用器复跑（第三轮重跑原始命令仍 ENOENT FAIL）。Windows ACL 已只读核验，结果见 R3-11。


## R3-11（P3，Windows 安全语义；#13 证据）原子写的 POSIX 0600 在 Windows 本环境未转化成受限 ACL，文件继承父目录的宽松权限

- 断言：`packages/dsh-provider-usage/test/unit/shared/atomic-write.test.ts:60` 在 Windows 期望 mode 0600 得到 0666（438 vs 384）。这只是测试与平台语义不一致的第一半。
- 独立只读审计（`logs/r3-windows-acl.txt`，icacls）：本轮 `temp/home-a` 下的 `dsh-provider-usage/trend/details/2026-12-17.jsonl`、`user-adapters.json`、`@wingsky-1/dsh-notifier/config.json`、`@wingsky-1/dsh-mcp-manager/mcp.json` 的 DACL 全是继承项：`BUILTIN\Administrators:(I)(F)`、`NT AUTHORITY\SYSTEM:(I)(F)`、`NT AUTHORITY\Authenticated Users:(I)(M)`、`BUILTIN\Users:(I)(RX)`；父目录同样。无仅限所有者的条目。
- 含义：产品（或测试）所声称的 0600 在 Windows 对这个自定义 DSH_HOME 没有生效；任何本机 Users 成员可读这些文件（含 MCP 的 env 原样透传内容与 notifier 的配置）。对默认用户家目录（继承通常仅限该用户/SYSTEM/Administrators）未测，因此不能断言所有 Windows 安装都同等暴露。
- 复现：`scripts` 运行后执行 `icacls <上述文件>`；或直接重跑 `atomic-write.test.ts`。证据文件已存。
- 建议：将 #13 的目标从“改断言”扩展为“Windows 上显式设置/验证 DACL（必要时 icacls 或原生 API）并文档化 0600 仅 POSIX 语义”；测试分平台：POSIX 断言 mode，Windows 断言 ACL 主体集合；不要把 438 当通过。
