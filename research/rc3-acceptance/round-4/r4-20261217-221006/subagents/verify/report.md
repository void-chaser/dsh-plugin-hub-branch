# DSH Plugin Hub 第四轮独立验收 — Verify Isolated（slot=verify）

- 任务范围：#15 / #16 / #18 / #19；R4_NS=verify，端口 9290–9330。
- 状态计数：共 21 个场景行，**PASS 14 / FAIL 2 / BLOCKED 1 / NOT TESTED 4**。
- 高严重度：**未发现 P1/高严重度新增失败**。R3-01（Edge 约 1s 死亡）与 R3-04（合法 sessions 被审计误报）在本轮连续 3 次 browser run 与 4 次审计观察中均未复现。两项 P2 失败见下文 V4-BUG-01 / V4-BUG-02。
- 报告生成：2026-12-17T23:16:00+08:00；运行目录：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006

## 环境与制品
- **E0**：Windows win32，Node v26.15.0，DSH **0.3.0-rc.3**（通过本轮 shim），pnpm 11.25.0（仅有 PATH 时可见）；独立 Edge **Edg/159.0.4402.55**（candidate browser-driver 启动），页面 1280×900；cwd=WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/cwd-verify；临时根 WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/verify-tmp。未使用外网、真实凭据或用户 DSH_HOME。
- **A0**：`artifacts/wingsky-1-dsh-verify-isolated-0.2.13.tgz`，100688 bytes，SHA-256 `144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1`。preflight 的 5 个 tgz 哈希均与 manifest 一致。
- 代码一致性：installed / WT / 解包目录的 **11 个 scripts 文件 mismatch=[]**，`lib/index.js` 及关键脚本哈希相同：verify-isolated.mjs `277807f7253084a35767fe529d4ea5d276b9ccd2cbd3a4f96692f2891944d94c`；browser-driver.mjs `f903ced39873116f44c510643abbdee0827546f33c37451c919b4486d5df0e4e`；lib/audit.mjs `1f160af1684960e87afd9e745f961166fe561243f0bdcf3581b73d8a593c6419`；lib/index.js `79f333b7e488d41d3b5134a5ded8610f6827d293c4d730d3bd0ee388f6a32f0d`。
- 唯一包差异：package.json 的 devDependencies `@wingsky-1/dsh-shared` 从 workspace:* 打包改写为 0.0.0（非运行时脚本；preflight.packageJsonSemanticallyEqual=false 不代表代码漂移）。证据：logs/subagents/verify/preflight.json。
- 测试脚本在 subagents/verify/scripts/；证据原始输出在 logs/subagents/verify/；截图在 screenshots/verify/。

## 状态总览

| 场景 | Issue | 状态 | 标题 | 频率 |
|---|---|---|---|---|
| S01 | #15 | PASS | 官方 DSH 安装器：目录包 + web 模板 + pnpm | 1/1 |
| S02 | #15 | PASS | 官方 DSH 安装器：本地 .tgz + web 模板 + pnpm | 1/1 |
| S03 | #15 | PASS | 官方安装器：目录包 + 无 web 模板 + pnpm（仅安装面） | 1/1 |
| S04 | #15 | PASS | 官方安装器：tgz + 无 web 模板 + pnpm（仅安装面） | 1/1 |
| S05 | #15 | BLOCKED | 官方安装器：tgz + web 模板，但 PATH 无 pnpm | 1/1（失败为环境前提缺失） |
| S06 | #15 | NOT TESTED | 官方安装产物 i1/i2 的真实 DSH rc.3 web + 独立 Edge 加载 | 0/0 |
| S07 | #16 | PASS | 候选脚本/入口与第四轮制品一致性 | 1/1 |
| S08 | #16 | PASS | 无浏览器隔离启动：目录包 | 1/1 |
| S09 | #16 | PASS | 无浏览器隔离启动：本地 tgz | 1/1 |
| S10 | #16 | PASS | 连续 3 次 --browser 运行：PID/CDP/snapshot 稳定（1s/5s/30s） | 3/3 runs（9/9 检查点） |
| S11 | #16 | FAIL | Preview Notice 自动点击后立即误报 no-skip-button / onboardingBlocked | 3/3 |
| S12 | #19 | FAIL | DSH rc.3 “开始使用”弹窗仍不被 driver 探测/报告 | 2/3 suite（含 B1 共 3/4） |
| S13 | #19 | PASS | 提取失败提示（#19 改进）可见且建议手动检查首启弹窗 | no-browser 2/2 + browser 3/3 verdict 均 source=unavailable；警告原文见 audit-synth stderr |
| S14 | #16/#19 | PASS | 真实 UI 恢复：关闭弹窗后插件页出现“隔离验证” | 3/3 |
| S15 | #18 | PASS | 审计 v5：合法 sessions v4 与运行期文件不误报 | 4/4（b2–b4 + audit-synth） |
| S16 | #18 | PASS | 审计 --audit：未知顶层文件、session 内额外文件、逃逸 junction 仍报警 | 1/1（合成注入，非真实用户数据） |
| S17 | #18 | PASS | 隔离实例内 session v4/运行期临时目录收口 | b2–b4 3/3（session）；audit-synth + B1 观察 runtime-tmp |
| S18 | #16/#18 | PASS | 非预期中断后清理与退出码（kill dsh） | 6/6（强制中断） |
| S19 | #16 | NOT TESTED | 正常 Ctrl+C 退出（130 透传）与清理 | 0/0 |
| S20 | #16 | NOT TESTED | 端口冲突启动失败及清理 | 0/0 |
| S21 | #16 | NOT TESTED | 启动阶段失败（如 DSH_VERIFY_CHROME 无效 / PATH 无 dsh）及清理 | 0/0 |

说明：FAIL=2 都属候选 driver 的首启弹窗契约；BLOCKED=1 是 test env PATH 无 pnpm 导致 DSH 官方 add 无法完成（已 fail-closed，不是候选缺陷）；NOT TESTED=4（S06、S19、S20、S21）不计通过。

## 场景明细（每项含环境/制品/操作/预期/实际/频率/证据）

### S01 — PASS — 官方 DSH 安装器：目录包 + web 模板 + pnpm
- **Issue**：#15
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：DSH_HOME=temp/verify-install-home；dsh plugin --profile verify_rc4_verify_i1 --from-default-profile web 初始化后，dsh plugin --profile verify_rc4_verify_i1 add <解包目录>，再 dump-config。
- **预期**：add 退出 0；依赖 link 到目录；bundles 含 base/web-app/verify-isolated；dump 中可见插件；安装后的 lib/index.js 哈希与候选一致。
- **实际**：初始化 exit0 (255ms)；add exit0 (3284ms)；deps=link:<fixture>；bundles=[base,web-app,verify-isolated]；node_modules 为指向 fixture 的链接；lib/index.js 79f333b7…；dumpHasVerifyIsolated=true。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-matrix.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-i1-02-add.out.txt`

### S02 — PASS — 官方 DSH 安装器：本地 .tgz + web 模板 + pnpm
- **Issue**：#15
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：同上 i2，但 add 目标为 artifacts/wingsky-1-dsh-verify-isolated-0.2.13.tgz。
- **预期**：同 S01；tgz 应被解包为 node_modules 目录。
- **实际**：初始化 exit0；add exit0 (756ms)；deps=file:<tgz>；bundles=[base,web-app,verify-isolated]；node_modules 为真实目录；lib/index.js 79f333b7…；dumpHasVerifyIsolated=true。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-matrix.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-i2-02-add.out.txt`

### S03 — PASS — 官方安装器：目录包 + 无 web 模板 + pnpm（仅安装面）
- **Issue**：#15
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：i3 用 dsh plugin --profile … list 初始化非 web profile，然后 add <解包目录>。
- **预期**：add 退出 0；依赖与 verify-isolated bundle 被写入；不应误报 web-app。
- **实际**：初始化 exit0；add exit0 (625ms)；deps=link:<fixture>；bundles=[base,verify-isolated]，无 web-app；dumpHasVerifyIsolated=true。未运行 web UI（模板前提缺失）。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-matrix.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-i3-02-add.out.txt`

### S04 — PASS — 官方安装器：tgz + 无 web 模板 + pnpm（仅安装面）
- **Issue**：#15
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：同上 i4，add 目标为本地 .tgz。
- **预期**：同 S03（tgz 形式）。
- **实际**：add exit0 (766ms)；deps=file:<tgz>；bundles=[base,verify-isolated]，无 web-app；dumpHasVerifyIsolated=true。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-matrix.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-i4-02-add.out.txt`

### S05 — BLOCKED — 官方安装器：tgz + web 模板，但 PATH 无 pnpm
- **Issue**：#15
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：i5：PATH 中无 pnpm 时执行 dsh plugin add <.tgz>。
- **预期**：若缺少前置 pnpm，不应静默成功或破坏已有 profile；给出可诊断错误。
- **实际**：add exit1 (290ms)：'pnpm' is not recognized …；dsh: plugin command failed；diagnostics=profiles/verify_rc4_verify_i5/.plugin-manager/logs/operation-zi5eWY/pnpm.log。deps={}，bundles 仍 [base,web-app]，无 node_modules；dumpHasVerifyIsolated=false。安装未完成，属环境前置缺失。
- **频率**：1/1（失败为环境前提缺失）
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-matrix.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-i5-02-add.err.txt`

### S06 — NOT TESTED — 官方安装产物 i1/i2 的真实 DSH rc.3 web + 独立 Edge 加载
- **Issue**：#15
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：计划用官方 profile verify_rc4_verify_i1/i2 启动 dsh web 并打开独立 Edge 查看插件页；未执行。
- **预期**：真实宿主加载候选插件，插件页出现 隔离验证。
- **实际**：未测试。仅有 dump-config 显示 verify-isolated bundle 已装配；官方安装的 profile 未启动真实 web/Edge。
- **频率**：0/0
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/installer-matrix.json`

### S07 — PASS — 候选脚本/入口与第四轮制品一致性
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：preflight 比较 installed vs WT vs 解包目录：lib/index.js、scripts 树、package.json；并核 5 个 tgz 的 SHA-256。
- **预期**：运行时脚本一致；tgz 哈希吻合；非运行时 package.json 的打包改写需可解释。
- **实际**：11 个 scripts 文件 mismatch=0；lib/index.js 与 4 个关键文件哈希 installed=WT=extracted；包差异仅 package.json devDependencies @wingsky-1/dsh-shared: workspace:* → 0.0.0（打包重写）。5 个 tgz SHA 全部与 manifest 一致。verify-isolated.mjs=277807f7…、browser-driver.mjs=f903ced…、lib/audit.mjs=1f160af…。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/preflight.json`

### S08 — PASS — 无浏览器隔离启动：目录包
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：verify-isolated.mjs --port 9290 --no-build --json --evidence-dir … --audit -- <解包目录>，到 ready 后记录 HTTP；随后强制中断 dsh 触发清理。
- **预期**：就绪；根页面带鉴权（401 可证绑定回环）；audit 0 可疑；清理删除 home、释放端口。
- **实际**：ready (4215ms)，profile verify_848aa2de，dsh pid 40104；root 无 token 请求 HTTP 401，12921 bytes；deps=link；bundles=[base,web-app,verify-isolated]；onboarding source=unavailable；kill 后 launcher exit1、cleanup=done、audit count0/pass；home 删除，端口关闭，无新 temp。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/nobrowser-n1-dir.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/nobrowser-results.json`

### S09 — PASS — 无浏览器隔离启动：本地 tgz
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：同 S08，参数终点为 .tgz。
- **预期**：同 S08（tgz 形式）。
- **实际**：ready (4107ms)，profile verify_c585ced1，dsh pid 17960；HTTP root 401；deps=file:<tgz>；bundles 三个正常；kill 后 exit1 cleanup=done audit pass count0；home 删除、端口关闭、无新 temp。
- **频率**：1/1
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/nobrowser-n2-tgz.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/nobrowser-results.json`

### S10 — PASS — 连续 3 次 --browser 运行：PID/CDP/snapshot 稳定（1s/5s/30s）
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：b2(tgz) → b3(dir) → b4(tgz) 连续运行，每个 --port 9290 --browser --audit；ready 后 1s/5s/30s 核对 dsh/browser PID、CDP /json/version、snapshot --state … --url state --json --overlay-wait 1500；30s 后真实鼠标关闭弹窗并点“插件”。
- **预期**：9 个检查点 dsh/browser/CDP 存活且 snapshot 成功返回状态；真实插件页可达。
- **实际**：3 个 run 于 1s/5s/30s 全部 dshAlive=true, browserAlive=true, cdp.ok=true, driver exit0/json.ok=true；ready 7759/7117/5302ms，profiles verify_27fc09a5/verify_77109b33/verify_79428f7b，pids dsh 48248/39712/48556。1s 有短暂 onboardingBlocked 误报（见 S11）；5s 弹窗均消失 root 可交互；30s b2/b3 出现“开始使用”弹窗（见 S12），b4 无弹窗。三次用真实鼠标点“插件”均到插件页且显示“隔离验证”（pluginListedInUI=true）。
- **频率**：3/3 runs（9/9 检查点）
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/browser-suite-summary.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/verify/`

### S11 — FAIL — Preview Notice 自动点击后立即误报 no-skip-button / onboardingBlocked
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：默认 --overlay-wait 1500 的第一次 snapshot --url state（走 settleOverlays 自动点击“继续”）；等待 5s 后再 snapshot。
- **预期**：自动点掉 Preview Notice 后返回时页面不应仍被报 blocked；不应输出与实际 5s 结果相反的 blocked 警告。
- **实际**：3/3：约 1s 的 snapshot 返回 ok:true、dismissed:["继续"]，同时 onboardingBlocked:{reason:"no-skip-button",buttons:[]}，stderr 为“警告: 首启弹窗未跳过（no-skip-button）——应用根仍为 inert，随后点击不会生效”；此刻 diag rootInert=true，dialog 预览版说明 仍在，继续按钮已被点成 disabled。没有手动输入，5s 时 dialog 消失 rootInert=false、driver 无 blocked/stderr 空。
- **频率**：3/3
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto-checkpoint-1000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto-checkpoint-1000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto-checkpoint-1000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto-checkpoint-5000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto-checkpoint-5000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto-checkpoint-5000.json`

### S12 — FAIL — DSH rc.3 “开始使用”弹窗仍不被 driver 探测/报告
- **Issue**：#19
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：30s 时 snapshot --url state 及直接执行候选 buildOverlayProbeExpression({click:false})；诊断 DOM/root.inert。
- **预期**：可见的首启弹窗若无法用 skip 文案关闭，应返回 onboardingBlocked/authRequired 或实际关闭；不应 ok 且无提示。
- **实际**：suite 2/3（b2,b3）30s: 可见 dialog “开始使用”，buttons aria-label [关闭, 添加API Key, 登录]，rootInert=false；probe {authRequired:false,blocked:false}，默认 snapshot driver exit0/ok:true 无 onboardingBlocked/dismissed，stderr 空。b4 在 30s 未出现该弹窗。另 B1 手动 Continue 后 1/1 也出现且 driver 无提示（合计 3/4 browser runs）。用真实鼠标点 aria-label=关闭 后可继续。#19 只承诺改进提取失败提示，此为已知未恢复的自动识别缺口；root.inert 为 false 是其被忽略的直接原因。
- **频率**：2/3 suite（含 B1 共 3/4）
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b1-driver-auto-after-continue.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/verify/b2-tgz-auto-01-after-30s.png`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/verify/b3-dir-auto-01-after-30s.png`

### S13 — PASS — 提取失败提示（#19 改进）可见且建议手动检查首启弹窗
- **Issue**：#19
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：启动验证脚本，检查 stderr 与 verdict.onboarding。
- **预期**：提取 rc.3 内测声明失败时给出明确警告，不伪造写入同意；提示检查 Preview Notice/Get started。
- **实际**：stderr: “警告: 未能从 dsh 产物提取内测声明版本与命名空间（布局或客户端常量变化？）——首启「内测声明」弹窗保留，请在隔离页面确认 Preview Notice，再检查 Get started 弹窗；未写入同意记录”；verdict.onboarding={skip:true,source:"unavailable",version:null,namespace:null,settingsFile:<home>/settings.yaml}。未发现脚本写用户 profile。另观察：设置实际落到 <home>/profiles/<profile>/cordis.patch.yml 的 welcomeNoticeVersion 2026-09-28.1，顶层 settings.yaml 不存在；settingsFile 字段不要当实际持久化证明。
- **频率**：no-browser 2/2 + browser 3/3 verdict 均 source=unavailable；警告原文见 audit-synth stderr
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/audit-synth.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b1-driver-auto-after-continue.json`

### S14 — PASS — 真实 UI 恢复：关闭弹窗后插件页出现“隔离验证”
- **Issue**：#16/#19
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：30s 后用 CDP 真实鼠标点“开始使用”的 aria-label=关闭（b2/b3）；b4 直接点侧栏“插件”；等插件页 loaded。
- **预期**：关闭后 dialog 消失，真实点击导航到插件页，看到隔离验证条目。
- **实际**：b2,b3 closeWaitGone=true；三者 pluginsPageReached=true、pluginListedInUI=true（body 含“已安装插件 / 隔离验证 / 隔离环境浏览器验证 skill…”）；截图 1280x900 已人工查看。
- **频率**：3/3
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/verify/b2-tgz-auto-05-plugins-page.png`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/verify/b4-tgz-auto-05-plugins-page.png`

### S15 — PASS — 审计 v5：合法 sessions v4 与运行期文件不误报
- **Issue**：#18
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：b2–b4 正常真实页面产生 sessions/…/session.v4.jsonl.zstd 后，在退出审计 --audit；audit-synth 还注入合法 session 路径。
- **预期**：audit.suspicious=[]，count=0，conclusion=pass；合法 session v4 结构被白名单接受。
- **实际**：b2–b4 均 audit count0/pass，suspicious=[]（各自有 default-workspace 的 session.v4.jsonl.zstd）。audit-synth 手工加入合法 session 路径后 falsePositivesOnLegalSession=[]，说明白名单正则接受该形态。
- **频率**：4/4（b2–b4 + audit-synth）
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/audit-synth.json`

### S16 — PASS — 审计 --audit：未知顶层文件、session 内额外文件、逃逸 junction 仍报警
- **Issue**：#18
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：audit-synth: --audit --keep 就绪后注入 injected-unknown.txt、sessions/--verify-audit-synthetic--/session-…/injected-inside.bin、escape-link junction→temp/verify-audit-outside；kill dsh 后读 verdict 和 <home>/audit/audit.json。
- **预期**：三项 suspicious 全检出；合法 session 文件不误报；--keep 保留 home 与 audit.json 供检查。
- **实际**：suspiciousCount=3：escape-link type=越界 symlink detail=…outside→…outside；injected-unknown.txt type=新增；…/injected-inside.bin type=新增；falsePositive=[]；auditConclusion=suspicious；whitelistV=v5；<home>/audit/audit.json 同步三案；--keep 保留 home（清理前 true），随后手动移除 home+outside 成功。
- **频率**：1/1（合成注入，非真实用户数据）
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/audit-synth.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/evidence-audit-synth`

### S17 — PASS — 隔离实例内 session v4/运行期临时目录收口
- **Issue**：#18
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：真实页面会话启动后查看 <home>/sessions 与 <home>/runtime-tmp；audit 白名单评估。
- **预期**：DSH 会话文件与子进程 temp 位于隔离 home 内部，退出后随 home 清理，不落入系统共享 temp 根。
- **实际**：b2–b4 sessionsBeforeKill 均在 <home>/sessions/--…default-workspace--/session-<uuid>/session.v4.jsonl.zstd；audit-synth 的 runtime-tmp 为 <home>/runtime-tmp/dsh-acl-skill-WF6w8g、dsh-spill-y8fVCG、node-compile-cache（B1 另观察到 runtime-tmp/dsh-subprocess-GAQ7By）。无这些实例目录写到 TMP 根；TMP 剩余只有 Edge 外部缓存。
- **频率**：b2–b4 3/3（session）；audit-synth + B1 观察 runtime-tmp
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/audit-synth.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b1-recovery.json`

### S18 — PASS — 非预期中断后清理与退出码（kill dsh）
- **Issue**：#16/#18
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：各 run 就绪后 H.killPid(dshPid)（taskkill /T /F）模拟异常中断，读 launcher 退出码/verdict，再核对 PID、端口、home、TMP。
- **预期**：launcher 非零退出；cleanup=done（无 --keep）；home 删除、端口关闭、浏览器/宿主无残留。
- **实际**：n1,n2,b2,b3,b4,audit-synth 六次：n1/n2/b2–b4 退出 code1 signal null（audit-synth 因 --keep exit1 cleanup=kept，手动清理后 home false）；verdict.ok=false、cleanup=done（audit 为 kept）且审计 pass（前三例）或 --keep 按预期保留；after launcherAlive/dshAlive/browserAlive=false，homeExists=false，web/cdp 端口关闭（audit-synth 端口关闭）；TMP 增量仅 Edge 外部缓存 1 次。
- **频率**：6/6（强制中断）
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/nobrowser-results.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/browser-suite-summary.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/audit-synth.json`

### S19 — NOT TESTED — 正常 Ctrl+C 退出（130 透传）与清理
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：未成功向候选进程发送真实 console Ctrl+C；早先 ctrlc-test 的 AttachConsole 返回 -1，属测试夹具发送失败，不能计入候选结果。
- **预期**：SIGINT → 清理 → 退出 130（或按 Windows 契约）。
- **实际**：未测试；无候选正常 Ctrl+C 证据。
- **频率**：0/0
- **证据**：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/ctrlc-test.log`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/verify/scripts/ctrlc-test.mjs`

### S20 — NOT TESTED — 端口冲突启动失败及清理
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：未执行：预占 9290 后启动候选 --browser --audit。
- **预期**：启动失败可诊断、非零退出，不遗留浏览器/临时目录占用的 home。
- **实际**：未测试。
- **频率**：0/0
- **证据**：（无）

### S21 — NOT TESTED — 启动阶段失败（如 DSH_VERIFY_CHROME 无效 / PATH 无 dsh）及清理
- **Issue**：#16
- **环境**：E0: Windows/wang? no — win32, Node v26.15.0, DSH 0.3.0-rc.3, pnpm 11.25.0, R4_NS=verify, 端口 9290-9330, 独立 Edge Edg/159.0.4402.55（candidate browser-driver）, viewport 1280x900
- **制品**：A0: wingsky-1-dsh-verify-isolated-0.2.13.tgz sha256 144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1；installed/WT/extracted 的 11 个脚本与 lib/index.js 字节一致
- **操作**：未执行：browser-driver 无效 chrome 与缺少 dsh 的快速失败路径。
- **预期**：非零退出、无残留、错误可诊断。
- **实际**：未测试。
- **频率**：0/0
- **证据**：（无）

## 缺陷（高严重度 0；P2 2）

### V4-BUG-01 — P2 — Preview Notice 自动点击后立即误报 no-skip-button/onboardingBlocked
- issue: #16；owner: candidate；status: CONFIRMED；frequency: 3/3 browser runs
- 摘要：默认 snapshot --overlay-wait 1500 对 Preview Notice 的“继续”编程点击已生效，但 settleOverlays 250ms 后再次探测时弹窗仍挂载且按钮短暂 disabled，被当成无合法 skip 按钮，提前返回 blocked 警告。5s 时无需任何额外输入弹窗已消失、rootInert=false。
- 根因：verify-isolated scripts/browser-driver.mjs:573-607 在 round>0 只等 250ms 就重探；scripts/lib/onboarding.mjs:152-168 对 dialog 内 enabled button 过滤后找不到 skip 文本就返回 reason:no-skip-button 并停止等待。
- 最小复现：启动隔离实例（--browser --json --port 9290 --no-build）后在 ready 约 1s 执行 browser-driver.mjs snapshot --state <home>/browser.state --url state --json --overlay-wait 1500；读取到 dismissed:["继续"] 同时 onboardingBlocked.reason=no-skip-button、buttons=[] 与 stderr 警告；再等 4s 同一命令 root 可交互。
- 影响：调用方可能误以为首启弹窗阻塞继续；stderr 警告与 5s 真实状态不符。非数据丢失/崩溃。
- 证据：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto-checkpoint-1000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto-checkpoint-1000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b4-tgz-auto-checkpoint-1000.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto-checkpoint-5000.json`

### V4-BUG-02 — P2 — DSH rc.3 “开始使用”弹窗不被自动探测/报告（#19 已知未恢复缺口）
- issue: #19；owner: candidate；status: CONFIRMED (known limitation)；frequency: suite 2/3；含 B1 共 3/4 browser runs；known limitation of #19
- 摘要：Preview Notice 关闭后，DSH 0.3.0-rc.3 显示“开始使用”（仅 X aria-label=关闭、添加 API Key、登录，无 skip 文案）且 root.inert=false。driver 的 probe 要求 root.inert===true 才识别，因而返回 blocked:false，snapshot ok 且无 onboardingBlocked/dismissed、无警告。真实鼠标关闭 X 后插件页可达。
- 根因：scripts/lib/onboarding.mjs:152-168 首行早退条件 `if (!root || root.inert !== true || !dialog) return { authRequired, blocked:false };`；该弹窗不设置 root.inert，SKIP_BUTTON_TEXTS 也无“关闭/稍后”命中（关闭按钮 textContent 为空、aria-label=关闭）。
- 最小复现：用默认 --overlay-wait 1500 的 snapshot 后等 30s（或手动真实点击 Continue 后立即 snapshot），诊断 root.inert=false 且 [role=dialog] 文本含“开始使用”；再真实点击 button[aria-label="关闭"]，dialog 消失且可点侧栏“插件”。
- 影响：新隔离 profile 的默认 snapshot 在“开始使用”弹窗存在时仍报成功且不提示；是否需要手动关闭会阻断全自动流程（#19 声明仅改善提示、不恢复自动识别）。
- 证据：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b2-tgz-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b3-dir-auto.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/b1-driver-auto-after-continue.json`；`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/verify/b2-tgz-auto-01-after-30s.png`

高严重度判定：本轮无 P1 崩溃/数据丢失/安全泄漏。V4-BUG-02 是 #19 说明的已知未恢复缺口，不是第四轮新增回归；V4-BUG-01 为第四轮自动点击路径上的短暂误报（5s 后自行恢复）。

## 未测 / 阻塞 / 不能声称的部分
- S06：官方 `dsh plugin add` 后的 i1/i2 真实 DSH web+Edge 加载未测；仅 dump-config 确认 bundle 已装配。
- S19：正常 Ctrl+C 退出未测；早先 ctrlc-test 的 AttachConsole 返回 -1，是夹具发送失败，不是候选结果。
- S20：端口冲突（预占 9290）未测。
- S21：启动阶段失败（DSH_VERIFY_CHROME 无效 / PATH 无 dsh）未测。
- S05：i5 的 add 在 PATH 无 pnpm 时 exit1（缺 pnpm，DSH diagnostics 指向 pnpm.log），不能验证安装成功；其 fail-closed 行为已记录。
- i3/i4 无 web-app bundle，仅验证安装面，不能验证 web UI。
- 两份早先 browser-suite 夹具尝试（等 host URL 才 snapshot 造成死锁）及 B1 初始脚本假设“稍后配置”按钮失败，均已归档/标注、不计入候选结果；b1 recovery 仅作辅助。

## 清理
- 结束时 GET Win32_Process 按本 run+verify 路径匹配为 0；9290–9330 无 LISTEN；所有启动的 dsh/browser/launcher 均已退出。未启动 mock/webhook。
- TMP 初始（本轮 browser 之前）有 cv_debug.log、Importer_0_4、4 个 msedgeedge_BITS_*、node-compile-cache；其中 Edge EXTERNAL 缓存已把 cv_debug.log 归档到 `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/edge-external-cv-debug.log`，其余目录与 cv_debug.log 已从 verify-tmp 删除（先验证绝对路径），现在仅余 baseline 的 node-compile-cache。
- audit-synth 的 --keep home 与 escape target 已手动删除（homeExistsAfterCleanup=false，outsideExistsAfterCleanup=false）；其他非 --keep home 皆由候选清理。
- 证据：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/verify/cleanup-final.json`。

## 说明 / 草稿排除
- B1 初次自动化因错误假设 API Key 弹窗有“稍后配置”按钮而中止，随后 recovery 手工点击了 Continue、X 与插件页；只作为辅助观察（如 runtime-tmp/dsh-subprocess）。
- audit-synth.json 的 stderrHasToken=true 是脚本粗糙 /token=/ 匹配到已脱敏的 [redacted]***；已读原始 stderr 确认无真 token（stdoutHasToken=false）。**报告/证据 JSON 不包含可用访问令牌**；raw stdout/stderr 只在 temp/raw-logs-verify 中未复制。
- 本轮没有执行代码修改；所有场景都是运行候选制品/官方安装器/合成审计与真实 UI 交互，不把纯单测当业务通过。