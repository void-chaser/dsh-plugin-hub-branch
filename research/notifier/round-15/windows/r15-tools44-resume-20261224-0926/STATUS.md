# 任务 44 正式续接｜真实状态与断点

- 批次：`r15-tools44-resume-20261224-0926`
- 状态时间：2026-12-24 10:42 +08:00（最终真实断点）
- 当前结论：A 最终同版离线回归通过；B-1 新版基础补测通过；B-2 首次失败后完成最后一轮补修与唯一一次额外重测。重测的真实 rc.5 双启、两启设置真实交互、正常释放与安全清场均发生并有原始证据，但外层最终仍因新增菜单阶段 PNG 未同步至输出允许名单而 `passed=false`、退出 3。B-2 不能判通过，C 未启动，真实 Notifier 业务 0/16 未测。补修 4/4、额外实例 2/2 均已用满，停止并交回主控裁决。
- 工作目录：`WORKSPACE/dsh-plugin-hub`。仅在本续接新副本修改验收工具；未改产品、冻结 R14 或历史证据；未进行 GitHub 写操作。

## 一、历史证据与授权边界

上一批 `r15-tools44-20261224-005957` 的启动器 exit 0、外层执行 exit 3、归档复判 exit 1 及失败原件保留，不覆盖、不改写为成功。其报告的 A 全部 PASS 未被主控全部接纳，本批从新增任务书正式续接。

原 24 个有效自动续跑回合、总 4 轮补修、原 2 次额外真实实例的账均未重置。本续接集中修复计第 3 轮；B-2 首次运行暴露的 rc.5 真实入口不匹配，计第 4 轮也是最后一轮。B-1 消耗额外额度 1；B-2 首次为原计划内运行；剩余 1 次额外额度已用于 B-2 唯一一次必要重测，现已用满 2/2，不再启动实例或改工具。本次运行的目标工具读回为 `roundsStarted=0, maxGoalRounds=256, active/armed`，只能证明该目标记录尚未启动自动续跑回合，不能据此把任务累计已用回合清零；此前累计的精确读数未在本次现场证据中重新建立，不臆造数字，按原限制保留。

## 二、原沙盒保全与清理

- 在操作前复查旧实例进程、唯一目录 `WORKSPACE/R15WSB44-wjr1bn35` 权属、runId `de659afb2c7ed8e4314593f399d80927` 与归档证据一致性。
- 保留 `evidence\legacy-smoke-preservation\`；清理机械带 runId 防护，只针对该批目录。退出方式记录为事后发现进程已退出、方式未知，不补签为用户点击确认。
- 旧目录经清理后已不存在（`OLD_DIR=False`）；最终进程复查无本批残留。证据：`evidence\legacy-smoke-recheck-20261224-0959.json`、`evidence\legacy-smoke-cleanup-receipt.json`、`evidence\legacy-smoke-cleanup-verdict.json`。旧失败判定及原退出码不改。

## 三、A：集中补修与同版离线回归

六项修正在新工具副本完成：清场区分自动、有人值守确认、事后未知三种证据并由机械独立复判；移除 `-ExecutionPolicy Bypass`，所有最终回归使用正常本机策略且未改系统策略；运行时文件改为审定的实际成员/哈希差异准入并保留新增、缺失、变化及身份异常判据；桥接关联同批启动/退出/末次网络观测/host-meta-来宾挑战/模式/输入不变性；两启设置交互改为强阻断，首启不通过时二启实际调用须为 0；Notifier 专用入口补齐外侧绑定、预检、业务正常释放、外侧独立复判和受控回传。

最终统一版本完整离线入口为 `tools\offline\run-offline.ps1`，正常策略运行 exit 0：

- `commands=28`，其中 21 个 exit 0、7 个预期 exit 1 负控，`failures=0`。
- 退出码：总入口 0；最终 `run-summary.json` 结果 `allPassed=true`。保留此前有效判据并只增加本轮明确缺陷的必要反例；WSB 工具自检 `61/61`，桥接正例 1、负例 27、组合 28 全过。
- 最终原始摘要 `evidence\offline-regression\run-summary.json`，固化副本 `evidence\offline-regression-final-v3\run-summary.json`，命令记录控制台 `evidence\offline-regression-final-driver-console.txt`。
- 中间失败不删：`evidence\offline-regression-attempt1\`、`evidence\offline-regression-attempt2-console.txt`、`evidence\offline-regression-attempt3-fixture-schema-fail\`、`evidence\offline-regression-round3-console.txt`。attempt3 是离线合成 producer 未跟新设置 schema，修正夹具后同版本全量通过；未放宽实际断言。
- 最终工具 SHA-256 见 `evidence\final-tool-hashes.txt`。该版在 B-2 首次真实运行后已冻结，不再以旧 v2 哈希充当最终。

## 四、B-1：新版禁网基础补测

使用全新禁网实例，真实运行 rc.5 空载基础探针。归档 `runs\b1-smoke-20261224-1010`；结果 `evidence\b1-smoke-console.json`，独立复判 `evidence\b1-env-verify.json`。实例退出经有人值守确认并保全提示观察与截屏 `evidence\b1-exit-prompt-observation.json`、`evidence\b1-exit-prompt.png`，随后带本批 runId 清理并独立核账 `evidence\b1-cleanup-attended-independent.json`。

- B-1 判定必须保留原两段：自动外层 `wrapperExitCode=3, wrapperPassed=false, verify.ok=true`，等待确认时进程仍在；原始独立 verifier 对清理给出 exit 1 与三条清场未证理由。经授权值守退出、保全、独立 attended 核账 exit 0 后，`evidence\b1-outcome.json` 记录 `compositeAccepted=true`，仅据真实基础探针结果、原归档 verify.ok=true、真实退出与同 runId attended 独立回执组合接纳；没有把 wrapper 的自动失败改写为成功。边界：隔离判定为禁网配置与来宾探针组合，无物理机独立 NIC 抓包。
- B-1 是真实沙盒基础验证，不等同于 B-2 或真实 Notifier 业务通过。

## 五、B-2：真实 rc.5 空载双启首次失败、最后补修与唯一重测

- 首次真实空载运行归档 `runs\b2-runtime-20261224-1012`，输出 `evidence\b2-runtime-console.json`。runId `98c7a0d6d1b8d28988bb1b6011371172`，外层 `passed=false`，原因为 `missing-output:network-final.json`、`missing-output:settings-second-dom.json`；首启设置交互报告 `ok=false`，观察时 `triggerCount=0`，`initialPageReady=false`。第二次启动实际调用次数为 0。原失败保留，不把事后材料补成当时成功。
- 独立复核实际 rc.5 渲染源和首启真实页面：rc.5 的账号菜单入口由 `SettingsRoot` 在 `menu` slot 渲染，真实截图显示已挂载首页、左下账号菜单（可见短标签“更多”）与底部连接状态指示。首版驱动只认旧 direct 设置按钮，不认识 rc.5 的账号菜单分组；此外首次诊断脚本使用 Isolated 模式导致错误的 `window.dshBoot` 判断，不能把这个诊断脚本假阴性说成真实页面没有挂载。正式驱动使用正确模式，发现的是正式驱动 `triggerCount=0` 的旧选择器缺陷。
- 最后一轮修改仅在新副本 `tools\guest\runtime-driver.mjs`：保留 direct 设置按钮路径，同时支持真实 rc.5 `account-menu-button`；点击前验证入口归属、可见、视口内；真鼠标打开后要求恰好一个可见菜单、一个启用的设置 menuitem、文字与展开状态符合；再真点设置项，要求专属设置模态、标题、活动导航、可见选项控件与关闭按钮，再真点关闭并要求恢复先前页面、无设置模态；每一状态保存脱敏 DOM 与时序、阶段截图，任一失败阻断后续二启。外侧归档与来宾安全门同步收紧，要求真实报告的字段与强认证通过；不信任 `guest.ok`。
- 新驱动通过的 `selftest` 61/61 仅为合成验证，不能替代真实启动。最终相同工具版本再次完整离线回归 exit 0，见上节。
- 首次 B-2 实例已经有人值守确认退出、导出、带归属清理并独立核账：`evidence\b2-exit-prompt-observation.json`、`evidence\b2-exit-prompt.png`、`evidence\b2-cleanup-attended-independent.json`；旧实例、旧 scratch 不再存在，也未操作其他实例。该核账只说明清理事实，不使失败的运行变成通过。

### 唯一一次额外重测：真实交互通过来宾观测，外层归档判定失败

- 全新禁网实例，scratch `WORKSPACE/R15WSB45-a0f6q0gu`，owner runId `8fd053ff0ff7499c2e86b672518fba65`，冻结最终工具不变；归档 `runs\b2-runtime-retest-20261224-1036`，原始输出 `evidence\b2-runtime-retest-console.json`。这是 B-2 最后一次允许的额外实测，未重置或另增额度。
- 外层退出码 **3**，`passed=false`。唯一两条失败理由是 `unexpected-output-entry:settings-first-menu.png`、`unexpected-output-entry:settings-second-menu.png`；无缺件、无结果失败、无安全拒绝。它们是真实驱动为新增账号菜单步骤生成的阶段截图，原始结果中首启 12、二启 12 条操作时序均记录截图成功和 SHA-256；外层 `wsb-env.py` 的运行时允许名单、PNG 核验集合与归档复制集合仍只列旧六张 before/open/after，没有两张 menu PNG，故核验把真实新增证据当意外文件且未复制进归档。菜单图曾存在于来宾 outbox，但随本轮已确认清理的 scratch 删除，未伪造、补写或修改原归档；归档缺失保留为工具真实缺陷证据。
- 外层拒收不等于真实交互没发生：已读回真实 `runs\b2-runtime-retest-20261224-1036\settings-first-dom.json`、`settings-second-dom.json` 及 `runtime.json`。两启均为 rc.5、独立真实页面，`initialPageReady=true`、`launcherMenuOpened=true`、`opened=true`、`dedicatedVisibleControls=true`、`closedByRealClick=true`、`returnedToPreviousPage=true`、`screenshotsComplete=true`。每启均真实点击账号菜单（aria-label 账号菜单、aria-haspopup=menu）、确认展开并恰有一个启用的“设置”menuitem、再真点设置项、确认模态出现“通用设置”标题/活动导航/21 个可见选项控件/关闭按钮，再真点关闭并确认无设置模态且回到原首页。两次时序各有 12 条且带 Unix 毫秒；只读取和关闭，未操作任何设置值，未保存实际设置。归档中两启 `settings-*-open.png` 已独立读图确认（两张均为 57837 字节、SHA-256 `9a753b8499eab52ccb30d25272af0289930e6c6b043ba11fde64504ee60c4977`）。首启前后与二启前后均为真实首页截图；`settings-*-menu.png` 归档缺失，未声称重新读图。
- 同一原始 `runtime.json` 记录 rc.5 版本、1892 件/1,090,679,173 字节审定文件清单精确一致、pnpm 离线共享存储重装、纯回环 Edge 探测、首启及二启端口仅绑定回环；`launchInvocations=["first","second"]`，二启决策 `allowed=true, actualInvocations=1, reason=first-release-proven-and-isolation-ok`。两启 DSH 官方 runprofile `dispose` 等待真实返回，收据 `outcome=resolved, shutdownCode=0, forcedExit=false, disposeRejected=false`，进程退出码 0、观测已退出、监听端口释放。均为本批空载环境证据，未安装任何 Hub 插件、未进入业务。
- 本轮桌面观察真实退出提示并记录 `evidence\b2-retest-exit-prompt-observation.json`、`evidence\b2-retest-exit-prompt.png`；向唯一本批 Windows Sandbox 窗口的“关闭”按钮发一次窗口级调用返回 `0x8000FFFF`，未重放输入；后台任务随后报真实 RUN_EXIT=3，清理前进程已为 0，因此最终退出由该结果及进程状态佐证，不把不确定的调用回执冒充确认。
- 安全清理沿用既有带 runId 防护机制：`cleanup --mode attended --confirmed-normal-exit --run-id 8fd053ff0ff7499c2e86b672518fba65 --archive runs\b2-runtime-retest-20261224-1036` 退出 0，回执 `cleanup-attended-receipt.json` SHA-256 `cd655462a4b3fa5cc9efebb7ee5351e2474b662ec8c6932c9c5eb40ee308c250`。`cleanup_evidence.py --expect-mode attended` 独立核验退出 0、ok=true、同 runId 同哈希，见 `evidence\b2-retest-cleanup-attended.stdout.json`、`evidence\b2-retest-cleanup-attended-independent.json`。最终回查 `WORKSPACE/R15WSB45-a0f6q0gu` 不存在、WindowsSandbox 相关进程 0；未强杀物理机进程、未操作其他实例。清理成功不使外层失败变成通过。

## 六、最终断点与最小解阻条件

1. 已保全本轮真实失败证据；原始失败、退出码、历史证据均未修改。A 最终工具仍在原位，最终工具哈希见 `evidence\final-tool-hashes.txt`，不继续改版。
2. **工具补修 4/4 用满；额外实例 2/2 用满。** 剩余缺口是外层 `wsb-env.py` 对设置新增 `settings-first-menu.png`、`settings-second-menu.png` 的允许名单、PNG 校验和归档导出未同步。最小解阻：主控复核并另行裁决是否追加补修轮次及真实实例额度；只修这一集成缺口并在同版全量离线回归、独立复核后，才可用新实例重跑 B-2。若主控接受分离裁决，也不能把本次 `passed=false` 原样改绿；任何新运行必须新归档、真实证据、遵守串行与退出清理。
3. B-2 真实双启与两启设置交互的来宾证据有原始记录，但外层工具最终判据未通过，因此 **B-2 未判定通过，C 前置未满足**。没有绕过外层门禁进入 C，也没有提前生成业务成功观测。
4. **C 尚未执行：真实 Notifier 冻结 R14 产品业务执行 0/16、通过 0、未测 16。** 不能将 A 同版离线通过、B-1 真实基础通过或 B-2 来宾真实交互视为真实产品业务已验收。
5. 未进行新 GitHub 写操作，未提交、推送、合并、发布、打标签或关闭 #20；未进入第十六轮；未改正式产品、rc.3 基线、冻结 R14 或历史验收原件。no-go 状态保持。
