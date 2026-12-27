# DSH Plugin Hub 第十五轮续接 R15A.1：Windows Notifier 离线验收套件修正交付报告

> **批次**: `r15a1-20261222-005518` · **执行日期**: 2026-12-22 · **角色**: 验收工具执行者
> **结论**: **离线套件修正版已静态与合成贯通核验通过（`R15A.1 PASS`）/ 真实宿主 16 项验收（R15B）仍 `BLOCKED-ISOLATION`**
> **产品边界**: 未修改 Notifier 产品源码与测试，未重新构建或替换 R14 冻结单包（`d4a0357c…`）；未改动 `main`、`r14-notifier-b3`、`r15-notifier-qa` 或任何历史批次。

---

## 1. 新交付物与完整性指纹

| 项目 | 路径 / 值 |
|---|---|
| 可移交新 ZIP | `deliverables/r15a1-notifier-offline-qa-kit.zip`（`497,568 B`，`22` 文件，顶层单根 `kit/`） |
| **新 ZIP SHA-256** | `5c84c913c8c1bab684491d652881e06f956287fe5a1440e8f6ae74aa4127fe12` |
| 内部清单 `kit/MANIFEST.sha256` | `21/21`（`allowExtra: false`），自身 SHA-256 `fde962b2c27a7f3f766ceccd384bd870447777db0b6ede3bf0a984d1556d90de` |
| 随包冻结原包副本 | `kit/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`，SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，`172` 成员） |
| 冻结双 lib SHA-256 | `package/lib/client.js` = `c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f`；`package/lib/index.js` = `39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4` |
| 保留历史输入 | 旧 R15A（`r15a-20261222-003354`，旧 ZIP `2180cee6…`）只读保留、不移交、不运行 |

---

## 2. 先红复现与主控七大类缺陷逐项修正对照

先在禁写、禁网络、禁子进程的 `node --permission` 沙盒复现全部旧版缺陷（`evidence/red-repro-old-r15a.json`，`exit 1`），再于同条件运行新旧对照（`evidence/before-vs-after-comparison.json`，`exit 0`）：

| 编号 | 主控复核缺陷（旧 R15A） | 先红复现证据 | R15A.1 修正实现 | 新版复核结果 |
|---|---|---|---|---|
| 1 | `README-OPERATOR.md` 将 `config.local.json`、`isolation-evidence.json` 和输出置于严格清单根内，与 `verifyKitIntegrity(allowExtra:false)` 冲突；普通 Node `existsSync` 无法穿透 `app.asar` | `extra:config.local.json`、`extra:isolation-evidence.json` | ZIP 顶层统一为只读 `kit/`，单页说明与 `assertOutsideKitDir` 强制同级放本地配置/外侧证据/全新输出目录（绝不放宽清单）；`classifyPathWithAsar` + `validateConfigPaths` 识别 Desktop `app.asar` 外层归档载体，B 端由已核实 Electron (`ELECTRON_RUN_AS_NODE=1`) 只读解析真实版本与内部 CLI 入口 | 同级布局 `check` `exit 0` (`extraCount=0`)；ASAR 正确识别；`kit/` 内增文件 `exit 2`；非空 `--out` `exit 2`（`T20`、`zip-extraction-verification.json`） |
| 2 | `lib/cdp.cjs` 外层模板字符串吞掉正则转义，导出 `INIT_SPY_SCRIPT` 无法编译 | `new vm.Script` 报 `generated-observer.js:61 SyntaxError: Unexpected token 'if'` | 抽离原生 JS 文件 `kit/lib/browser-observer.js`，`cdp.cjs` 直接读取并在加载前 `compileObserverScript` 强校验；用 `new URL(raw, location.href)` 区分相对/绝对 URL、GET/POST/PUT、SSE 与 `X-R15-Bypass` 旁路，不修改业务响应，每次导航后强查 `verifyAlive()` | `node --check` 17/17 + `new vm.Script` 编译通过；纯内存页面替身执行全过（`T18`、`T19`） |
| 3 | 默认 `check` 硬编码 `processesSpawned: 0` 却调用 3 次 `tar`；B 端辅助进程缺绝对路径/隔离 cwd | 旧 `run-r15.cjs:67-76,261` | 新增纯 Node `lib/tar-pure.cjs`（`node:zlib` + POSIX/USTAR tar 解析器），零子进程完成外包与内层 172 成员+双 lib 校验；清单或整包不符立即退出不继续解析；B 端全部子进程（含 `System32\taskkill.exe`）用绝对路径、参数数组、独占 `cwd`、预建目录与空基础最小环境 | `node --permission --allow-fs-read=<kit> run-r15.cjs check` 严格禁子进程 `exit 0`、`processesSpawned=0`、`outerVerified=true`、`innerVerified=true` |
| 4 | 6 个主控固定反例全被旧版误判 PASS | `ce1`–`ce6` 旧版全部 `overallPassed: true` (`16/16`) | 统一 `lib/evaluator.cjs`：① 前后端独立断言失败原因与伪成功拒收；② 严查 `serverHistoryDelta >= expectedClicks` 与 10 条满窗滚动；③ 所有时间字段先过 `isFiniteNum` 杜绝 `null`/`undefined` 强转；④ `MULTI-02` 跨项核对 `sessionIdB === MULTI-01.sessionIdB !== sessionIdA`；⑤ `HIST-01` 精确校验 `sseFramesForTest === 1` 与 `silentNotificationCalls === 1` | `before-vs-after-comparison.json` `exit 0` + `T21`：正控 PASS，重复 POST 与 6 个固定反例全部 `BLOCKED` |
| 5 | 仅含 `samples.json` + 清单即可通过旧 `verify-results`；清场失败不入总判 | 虚拟目录旧逻辑返回 `exit 0` | `verifyResultDirectory` 强制要求完整同批原始证据（`meta.json` 非合成、`isolation-pre-start/restart.json`、`install-audit.json`、`commands-and-exit-codes.json`、`observations.json`、`cleanup.json`、`blocked-non-loopback.json`、合法 PNG 截图、`samples.json`、`results-summary.json`、`matrix.tsv`、`STATUS.md`、`REPORT.md`），由同一纯函数从 `observations.json` 重算全部 16 项并核对一致性与清场零残留 | 仅 `samples.json`+清单 `exit 2`；合成正例冒充实测 `exit 2`；清场残留与矩阵篡改均非零拒收（`T28`、`cli-neg-verify-samples-only.json`） |
| 6 | Webhook 键裸用 `wh-b3`、历史取 `serverHist[0]` 且不兼容末 10 条逆序、B3-03 旁路误拦/旧失败混入、health 200 代替客户端加载、CFG-01 任意数字兜底与伪行为对照、mock-llm 子串匹配、RST-01 仅比长度 | 代码静态审查与合成负例 | 对齐 R14 `channels.ts:42-50`（`webhook:<id>`）、`history/index.ts:98-122`（尾部追加）与 `client/index.tsx:1035-1039`（末 10 条逆序）；B3-03 用 `X-R15-Bypass` 隔离旁路并要求首个成功恢复快照相对本次基线新增目标 500 失败；`INST-01` 核对非 API 客户端脚本 URL 与冻结 SHA-256；`CFG-01` 定位浏览器卡弹窗开关做真实 UI 保存+`popup=false/true` 正反行为对照；共用 `lib/question-answer.cjs` 严格 JSON 解析答案；`RST-01` 要求正常关停、重启前隔离复核与完整历史逐条内容顺序全等 | `T05`（含 10 条满窗滚动到 11 条）及 `T22`–`T27` 全部通过 |
| 7 | 隔离门控仅检填报布尔与字符串长度，接受过期/无实物引用，启动前不核实时内侧状态，重启前不复核 | `staleIso` 旧门控返回 `ok: true` | `evaluateIsolationGate`（schemaVersion 2）校验授权声明、时效窗口、`environmentId` 绑定、外侧证据原件存在（非符号链接）+ SHA-256 + 内容实质声明、内侧只读实时状态（`lib/live-isolation-probe.cjs` 覆盖网卡/IPv4/IPv6 路由/DNS/TUN/代理/转发/防火墙默认策略）及声明与实时交叉一致；启动前与重启前双次核验，缺证/陈旧/矛盾/策略不明均 `exit 3` | 过期与无实物证据拒收；缺实时状态启动计数 `0`；声明与实时矛盾/AllowOutbound/不可读均拒收（`T04`、`before-vs-after-comparison.json`） |

---

## 3. 目标测试机仍需准备的离线前提

1. **合格的仅回环隔离环境（硬前置）**：无外部网卡、无默认路由、无宿主机/LAN 互通的独立 Windows VM（附外侧脱敏 JSON 证据原件与 SHA-256），或覆盖父进程及全部子进程、IPv4/IPv6 全封堵、无 TUN 绕过、三配置默认 `Block` 且仅放行回环的出站策略。仅断公网但可达局域网不合格。
2. **Windows 原生 DSH `0.3.0-rc.4`**（桌面 `app.asar` 路径直接写入 `config.local.json`，禁止解包或修改官方安装）。
3. **Node.js `>=24.9`（推荐 `24.22.3` 或 `26.x`，内置 `WebSocket` 与 `fetch`）** 与 **离线可用 pnpm `11.x`（`pnpm.mjs`）**。
4. **Microsoft Edge 或 Chromium**（支持 `--headless=new` 与 `--remote-debugging-port`）。

---

## 4. 操作者命令与结果带回方式（详见 `kit/README-OPERATOR.md`）

```powershell
# 1) 核对 ZIP 摘要并解压到独立工作目录，在 kit/ 同级放置配置与隔离证据（默认只读、零子进程）
Get-FileHash -Algorithm SHA256 .\r15a1-notifier-offline-qa-kit.zip
Expand-Archive -LiteralPath .\r15a1-notifier-offline-qa-kit.zip -DestinationPath .\r15a1-work
Set-Location .\r15a1-work
Copy-Item .\kit\config.example.json .\config.local.json
Copy-Item .\kit\isolation-evidence.template.json .\isolation-evidence.json
# 按实编辑 .\config.local.json、.\outer-isolation-evidence.json 与 .\isolation-evidence.json
node .\kit\run-r15.cjs check --config .\config.local.json --isolation-evidence .\isolation-evidence.json

# 2) 在已授权隔离测试机执行 16 项真实验收（新建全新空目录，不覆盖旧结果）
node .\kit\run-r15.cjs run --config .\config.local.json --isolation-evidence .\isolation-evidence.json --out .\r15b-out-01

# 3) 独立核验脱敏结果目录完整性、无泄漏与观测重算一致性
node .\kit\run-r15.cjs verify-results --dir .\r15b-out-01
```

**带回方式**：仅将 `r15b-out-01` 经离线介质带回开发机（严禁为取结果恢复网络），开发机另存 `research/notifier/round-15/windows/r15b-<日期时间>/`，先校验清单/无泄漏/观测重算，仅读数据不执行返回物。

---

## 5. 未测条件、边界与停止声明

- **未测条件（严禁混淆）**：本轮全部为离线开发机静态检查与纯内存/合成贯通测试，**未启动真实 DSH CLI、安装器、宿主、浏览器、模型/审批/Webhook 夹具**；**不能将合成自检 28/28 通过表述为真实 UI 或真实宿主已运行**。R15B 16 项业务验收（见 `coverage-16-items.tsv`）全部维持 `BLOCKED-ISOLATION`。
- **明确排除项**：Windows 真实桌面 toast 实见与 HKCU 写入、`bell`/`chime`/系统音扬声器实听、真实外部模型/凭据与公网 Bark/Webhook 外投，仍需另行授权与人工实见实听。
- **停点与红线**：`main`、`r14-notifier-b3`、`r15-notifier-qa` 及全部历史批次只读未改；未提交、不推送、不合并、不发布、不改线上 Issue/PR、不关闭 `#20`、不向下委派、不转下一插件。交回主控独立复核。
