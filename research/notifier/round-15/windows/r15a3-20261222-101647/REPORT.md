# 第十五轮续接 R15A.3｜Windows Notifier 离线验收链修复与贯通报告

- **批次路径**：`research/notifier/round-15/windows/r15a3-20261222-101647/`
- **任务书**：`handoff/31-windows-notifier-acceptance-chain.txt`（SHA-256 `28abfeac6153540e4092e0d3c19e64195875c01d413ba8a6d611f4caca3dcbb2`）
- **基准与固定输入**：基线 commit `952447f9eda5ad6f388d12484fc1238dfe413d06`，R14 候选树 `ABB3 = 9da97e682fd1dace8d1806e495689bcb2cbaf188`（非 commit），冻结单包 `wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`，172 成员，SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，`lib/client.js` `c7f0e845…`，`lib/index.js` `39ebc3b8…`）。固定输入核验结果全通（`exit 0`，见 `evidence/input-identity-audit.json`）。

---

## 1. 主控可直接重放的受限离线命令（工作空间根、PowerShell）

以下命令均在 `node --permission` 下禁写盘、禁网络、禁子进程、禁 worker/addons 执行，不触碰真实宿主、浏览器或工作树：

```powershell
# (1) 原样重放主控旧脚本（仍保持原件不变，预期 37/37 匹配、12 组偏差、exit 1）
$env:NODE_OPTIONS=''; $n='research/qa-tools/r16q1-20261222-085346/notifier'; $h='research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json'; node --permission --allow-fs-read="$n/kit" --allow-fs-read="$n/tests" --allow-fs-read="$n/evidence/independent-tests-r2/summary.json" --allow-fs-read="$h" research/qa-tools/r15a2-lead.cjs

# (2) 新套件默认只读静态核验（零子进程，核对 23 项清单与冻结原包 172 成员双 lib；预期 exit 0）
$env:NODE_OPTIONS=''; $b='research/notifier/round-15/windows/r15a3-20261222-101647'; node --permission --allow-fs-read="$b/kit" "$b/kit/run-r15.cjs" check

# (3) 检查点 1：HIST-03 R12 真实 HTTP 500 校准 + 一正三负虚拟目录贯通（预期 exit 0）
$env:NODE_OPTIONS=''; $b='research/notifier/round-15/windows/r15a3-20261222-101647'; $h='research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json'; node --permission --allow-fs-read="$b/kit" --allow-fs-read="$b/evidence/checkpoint-hist03-runner.cjs" --allow-fs-read="$h" "$b/evidence/checkpoint-hist03-runner.cjs"

# (4) 主控 18 组业务事实前后对照（6 对照 + 8 原误绿拒收 + 4 原拒收兼容正控；预期 mismatches=0、exit 0）
$env:NODE_OPTIONS=''; $b='research/notifier/round-15/windows/r15a3-20261222-101647'; $h='research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json'; node --permission --allow-fs-read="$b/kit" --allow-fs-read="$b/evidence/lead-18-comparison-runner.cjs" --allow-fs-read="$h" "$b/evidence/lead-18-comparison-runner.cjs"

# (5) 全量离线自检 + 统一编排 16 项正向贯通与 9 项停机保护 + verify-results 9 组篡改（预期 14/14 PASS、exit 0）
$env:NODE_OPTIONS=''; $b='research/notifier/round-15/windows/r15a3-20261222-101647'; $h='research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json'; node --permission --allow-fs-read="$b/kit" --allow-fs-read="$h" "$b/kit/selftest/run-selftest.cjs" --r12-history "$h"
```

---

## 2. 相对 R15A.1 与 R15A.2 的核心修订（不新建庞大框架、不保留永久拒绝）

1. **入口与编排解耦，消除顶层副作用**：基于 R15A.1 `kit/` 抽离 `kit/lib/orchestrator.cjs`，使未来实测 CLI（`kit/run-r15.cjs`）与离线自检调用**同一套 `executeRunCommand` / `runHostAndBrowserAcceptance`**；测试仅注入外部 I/O（虚拟 FS、事件驱动假时钟、动作记录器、CDP/进程替身），不替换前置分支、顺序或断言。CLI 仅在 `require.main === module` 执行，拒绝 `--skip-isolation` / `--allow-synthetic` 等绕过开关（`exit 4`）。
2. **结构化后端理由与本地化展示文案分离（`kit/lib/reason-parser.cjs`）**：严格对齐 R14 `server/shared/reason.ts`、`server/stores/impl/history/type.ts`、`client/locales.ts`、`client/settings/panes/history.tsx` 与 `parts/rows.tsx`。后端只认 `{code, params?, detail?}`（`reasonWebhookHttp` + `params.status=500`、`reasonWebhookRequestFailed`），前端按中/英文可见主原因精确校验，显式排除折叠 `details.dn-ch-reasonRaw`（`来自宿主原文`/`Raw host output`），避免折叠 detail、别行文本或后端正确替代可见页面；不硬编码 `wh-*` 频道 ID。
3. **补齐 12 组主控偏差与前两轮全部固定反例（`kit/lib/evaluator.cjs`）**：
   - 修复 B3-03a/b 缺页面 POST 误绿、B3-03b 首个恢复快照仍为旧记录误绿（严格检查 POST 后时间最早的 200 页面 `GET /history`）、末次受理 `+19s` 静默期读状态/读历史误绿、无关浏览器通知与 `silent=false` 误绿、接收器早于点击误绿、页面 500/超时原因互换误绿、第二笔 500 晚于最终历史快照误绿、B3-02 旁路冒充页面预取。
   - 修复 R12 结构化 channels 误拒、R12 中文超时展示文案误拒、200 条满窗滚动淘汰误拒。
   - 补齐 `POST /test` 禁带 `draft`/`channelId`（`browser-observer.js`）、`MULTI-02` 强制原始 `toolResultContent` 与防预置标记、`RST-01` 真实优雅关停机制校验与含 `suppressed` 和结构化 `reason` 的完整历史逐条比对。
4. **隔离门控与操作前置硬停机（`kit/lib/live-isolation-probe.cjs` / `env-and-gate.cjs` / `orchestrator.cjs`）**：
   - 删除按防火墙配置数推断隔离的逻辑；内侧探测对 `proxyEnabled` / `forwardingEnabled` 要求显式布尔且不吞 `sectionErrors`；不支持无法证明无例外的防火墙模式（仅支持可独立核验外侧无网卡原件的 `no-external-nic-vm`）。
   - `pnpm-lock.yaml` 精确绑定 `@wingsky-1/dsh-notifier` 的 `file:` 与 SRI。
   - 隔离失败、坏锁、仅 health 200、未静音、A 提前执行、重启前隔离失效、重启后配置漂移均当场停止，后续动作计数严格为 `0`。
5. **四层独立 `verify-results`（吸纳 R15A.2 完整 PNG 解码器 `kit/lib/png.cjs`）**：分开报告 `directoryIntegrity`、`internalConsistency`、`businessEvaluation`、`externalProvenance`。即使合成目录不能通过外部来源复核（仍返回 `exit 2`），也不会提前短路掩盖内部篡改，确保 `official-install.exitCode=1`、`procsStopped=[]`、`0 过 16 阻`、24 字节截断 PNG、纯色空白 PNG、跨批污染、仅 `samples.json` 与清场漏项全部精准命中对应错误码。

---

## 3. 主控 18 组前后对照摘要（完整表见 `before-vs-after-18cases.tsv`）

| 组别 | 数量 | R15A.2 旧版结果 | R15A.3 新版结果 | 结论 |
| --- | :---: | --- | --- | --- |
| 原 6 组对照（正控/非静音/第2行无关/伪失败DOM/缺接收耗时/正常静默窗） | 6 | 6/6 符合预期 | 6/6 符合预期 | 保持无退化 |
| 原 8 组误绿（03a/03b缺POST、03b首恢复仍旧、+19s读状态、无关通知、早于点击、页面原因错、第2笔晚于终快照） | 8 | 8/8 误判 PASS | **8/8 精准拒收（BLOCKED + 对应错误码）** | 全部修正 |
| 原 4 组误拒（R12 500/超时结构化 channels、中文超时文案、200 条满窗滚动） | 4 | 4/4 误判 FAIL/BLOCKED | **4/4 在正确层次 PASS** | 全部修正 |

---

## 4. 16 项覆盖状态摘要（逐项映射见 `coverage-16-items.tsv`）

- **已实现（编排 + 归一化 + 独立复判）**：`16/16`（`INST-01`、`HIST-01..04`、`B3-01/02/03a/03b`、`CFG-01`、`MULTI-01..05`、`RST-01`）。
- **离线模拟贯通（纯数据 + 统一编排注入虚拟 I/O + 假时钟）**：`16/16 PASS`（`T11` 完整正控 + `T06–T10` 专项正反例 + `T12` 9 组停机保护）。
- **真实宿主业务实测（R15B）**：**`0/16`（全部 `BLOCKED-ISOLATION`，未执行）**。

## 5. 关键停机反例验证摘要（`T12` 统一编排动作记录器实测）

| 注入故障 | 退出码 | 最后允许动作 | 后续被禁止动作计数 |
| --- | :---: | --- | --- |
| 防火墙模式（`default-deny-outbound-policy`） | `3` | 隔离门控前拒绝 | `official-install=0`, `host-start=0` |
| 启动前内侧探测不可读 | `3` | 隔离门控前拒绝 | `official-install=0`, `host-start=0` |
| `pnpm-lock.yaml` 缺目标 `file:` / SRI | `2` | `official-install` 后预启审计失败 | `host-start=0`, `click-global-send-test=0` |
| 首启仅捕获 `/api/dsh-notifier/health` 200 | `2` | `inst-01-audit` 失败 | `cfg-toggle-ui=0`, `click-global-send-test=0` |
| 生效配置 `browser.sound=true`（未静音） | `2` | 触发前安全校验中止 | `click-global-send-test=0` |
| `MULTI-01` 会话 A 提前执行（`exec=1`） | `2` | A 状态检查中止 | `open-workspace-session(B)=0`, `multi-b-submit-answer=0` |
| 重启前实时隔离复核检测到外网网卡 | `3` | `isolation-pre-restart-check` 失败 | 第 2 次 `host-start=0`, `RST-01-post-restart=0` |
| 重启后配置漂移（审计失败） | `2` | 重启后审计中止 | `RST-01-post-restart=0` |
| 重启前强杀关停（`forcedKill=true`） | `1` | 完跑但 `RST-01` 判 `BLOCKED` | 命中 `shutdown-used-force-kill` |

---

## 6. 交付制品、ZIP 复核与尚缺条件

- **本地审查 ZIP**：`deliverables/r15a3-notifier-offline-qa-kit.zip`（`24` 文件，`526,017 B`，SHA-256 `bd7f569f102290d8b44cfdc78d7a5e4ae2141068fa5786cbdcc86a09519d1467`；内含 `kit/MANIFEST.sha256` 23 项，自身 SHA-256 `52d0f9edf99bd68d67eb6b468e19188234d2017679ca39be8f19a0d3121a515c`）。
- **独占临时目录解压复核**：`ZIP_EXTRACT_VERIFY_ALL_OK=True`（24/24 逐字节吻合，0 重复/越界/软链；独立 `check exit 0`、独立无仓库 `selftest 14/14 exit 0`、模板隔离 `exit 3`、配置入 `kit/` `exit 2`、额外文件入 `kit/` `exit 2`、临时目录已清零；见 `evidence/zip-extract-verification.json`）。
- **尚缺条件（解阻 R15B 所必需）**：
  1. 主控对本批 R15A.3 工具与 ZIP 的独立复核结论；
  2. 用户另行指定并明确授权一台**无外部网卡、无默认路由、无非回环 DNS、无代理/转发/隧道、无宿主机/LAN 互通**的独立 Windows 测试虚拟机（附外侧无网卡配置原件与 SHA-256），且预置 Windows 原生 DSH `0.3.0-rc.4`、Node `>=24.9`、离线 `pnpm` 与 Edge/Chromium。
- **停止声明**：本轮结束即停。未修改任何正式产品、正式测试、公共门禁、工作流、基线、版本或依赖；未启动 R15B；未提交、推送、合并或发布；`#20` 保持打开。
