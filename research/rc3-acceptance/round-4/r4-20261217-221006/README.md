# DSH Plugin Hub 第四轮独立验收 · r4-20261217-221006

- 验收日期：2026-12-17（Asia/Shanghai）
- 宿主：DeepSeek Harness 0.3.0-rc.3，经 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`（Windows；Node v26.15.0、pnpm 11.25.0）
- 基线：`WORKSPACE/dsh-plugin-hub\main` clean，HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`
- 被测候选：独立 detached worktree `WORKSPACE/dsh-plugin-hub\worktrees\rc3-acceptance-r4`，在基线之上应用 `stabilization/rc3-stabilization.patch`（34 个修改文件，+253/-73）；**未提交、未改 main、未推送、未发布**
- 全部真实 DSH Web host、Edge 浏览器、profile、TEMP、session、mock LLM、MCP stdio 子进程均使用本目录内隔离资源；没有使用或修改 `USER_HOME\.dsh` 的 profile 内容

## 结论（发布闸门）

**本轮候选不建议对外发布：公开 Beta 与稳定版均为 NO-GO。** 核心链路可运行且有真实宿主与真实浏览器证据，但仍存在未修复的 HIGH 缺陷、产品断言冲突与安装来源风险。建议维护者先修复 `issues.md` 中 HIGH 项并复审；不要只按“构建与多数场景通过”放行。

- 四个子代理共 82 个业务场景：**PASS 60 / FAIL 9 / BLOCKED 2 / NOT TESTED 11**；每条 FAIL 对应一个缺陷记录。
- 记录缺陷 9 个：**HIGH 3 / P2或medium 5 / P3 1**。其中 `USG-BUG-01`（保留键 `__proto__` 破坏状态）与 `USG-BUG-02`（Windows 全写面 ACL 残留）主控已独立确证可复现；`BUG-MCP-01`（`mcp__*` 直呼泄漏）子代理有完整请求与成功直调证据，但主控在 A/B、新会话及克隆环境多轮未复现，**保留为 HIGH 待复核，不能当作已证全环境必现，也不能按已修复放过**。
- 第三轮 45 项历史矩阵按本轮证据重排：PASS 27 / FAIL 5 / BLOCKED 2 / NOT TESTED 11 / N/A 0。该表是历史追踪口径，与上面的 82 个新增业务场景不是同一组计数。#27 因 Notifier 设置未做宿主重启持久化，本轮不沿用第三轮 PASS。
- 链路结论：A 四单包与 B 纯聚合根依赖都走通“真实 DSH 会话 → `ws_mcp_list` / `ws_mcp_call` 真实 stdio MCP 工具 → Provider Usage 入账 → Notifier 入历史（browser/system 管线 ok）”；C 只装 Notifier 时同样有会话结束通知记录，但没有 MCP/Usage 路由。**未使用真实远端模型**；模型是本地 OpenAI 兼容 mock，经真实 DSH provider 与 agent 循环。实际浏览器弹窗/Windows toast/声音未亲自观察，不能把 history 的 `ok` 说成用户已看到/听到。
- 自动化门禁：build、typecheck、typecheck:scripts、lint、test:contract、pack:check 全部 exit 0；`pnpm test`/递归全量 exit 1（8594 pass / 35 fail / 23 skip），`test:scripts` exit 1（1397 pass / 113 fail / 2 skip）。不是全绿；候选相对 baseline 的失败数由 64 降至 35，但仍有 Windows 权限/平台/时序失败，逐项归因见报告。
- 制品：全部 0.2.13 tgz 的 SHA-256 见 `artifacts/SHA256SUMS.txt`；安装后的五个 `lib/index.js` 与本次 tarball 逐一匹配。聚合包只声明自身根依赖；其四个传递依赖是本次候选包而不是默认 registry 中同名的旧 0.2.13，这一点用本地 registry 安装与已安装哈希证明。

## 首先读什么

| 文件 | 内容 |
|---|---|
| `acceptance-report.md` | 验收负责人最终报告：基线/环境/门禁/来源、A/B/C 闭环与启停/卸载重装/重复注册/迁移/中英文/窄屏、子代理复核、限制与发布判断 |
| `test-matrix.md` | 第三轮 45 项历史矩阵的第四轮列 + 82 个新增场景逐项状态 + 汇总 + 严重度 |
| `issues.md` | 9 个本轮缺陷的根因、影响、复现、证据与建议，以及 R3-01..R3-11 去向、主控补充观察 |
| `artifacts/SHA256SUMS.txt` | 五个本地 tarball 的 SHA-256（sha256sum 格式） |
| `subagents/<slot>/report.md`、`findings.json` | 四个子代理原始报告与机器可读证据索引；`scripts/` 下有各自复跑脚本 |
| `logs/`、`screenshots/`、`scripts/` | 主控和子代理的真实日志、截图与脚本；子代理证据在 `logs/subagents/<slot>/`、`screenshots/<slot>/` |

## 目录与环境约定

- `temp/`：隔离 home、profile、cwd、TEMP、浏览器 profile、mock 状态。**不是交付可移植物**，只是本轮原始环境；清理后进程与端口全部关闭。`temp/` 可能很大，勿当源码提交。
- `scripts/env.ps1`：PowerShell 隔离环境 helper；主控的新脚本多在 `scripts/`，每个槽有独立 `temp/home-<slot>`、`temp/agents-<slot>`、`temp/cwd-<slot>`、`temp/<slot>-tmp`。
- 共用 `scripts/lib/ui.mjs` 用 `R4_NS` 分片状态与截图；派子代理时用 `R4_NS=<slot>`、`R4_PORT_MIN/R4_PORT_MAX`，避免共享状态文件。**不要直接用 `env.ps1 -Slot` 去复跑子代理环境**：其 home 命名是 `<slot>-home`，而本轮预置的是 `home-<slot>`；请用 `slot(<slot>).env` 或新的隔离环境。
- 真实宿主用 rc.3 的绝对 `DSH_BIN`；不要用桌面 App 自带的高版本 DSH，不要用默认 `DSH_HOME`。`scripts/shim` 只为本轮包装本机 pnpm 到 Node。
- 端口：lead 8447(A)/9431(B)/9432(C)/9440(mclone)/6939(CDP)/9420-9422,9441(mock)；子代理 mcp 9210–9249、usage 9250–9289、verify 9290–9330、notifier 9331–9419。全部关闭，见 `logs/lead-cleanup-final.json`、`logs/subagents/*/cleanup*.json`。

## 证据真实性与分级

1. **真实宿主 + 真实浏览器 + 本地模拟模型**：主控和业务子代理绝大多数 UI 场景。真实 DSH 0.3.0-rc.3 agent loop，由本地 `127.0.0.1` OpenAI-compatible mock 提供流式回复/工具调用；工具调用由提示中的 `[R4_CALL_B64:…]` 驱动，不来自公网真实模型判断。
2. **真实宿主 + 直接 API**：真实同源 HTTP 路由、真实磁盘与系统 ACL（如 ACL 探针、导入 API、报告 API），不是纯单测。
3. **合成事件/故障注入**：用本地脚本模拟 500、挂起、超时、无效适配器、过期 lastRun、一个丢弃的 webhook 等；注明在矩阵中，不等同真实供应商或真实审批。
4. **纯单测**：门禁测试结果单独统计，只证明代码断言，不等于本轮业务验收。

**未验证**：真实 DeepSeek 账号/付费模型请求（未授权、未使用凭据）；Windows toast、浏览器系统通知是否可见、声音是否播放（仅确认投递管线状态与历史）；审批/提问等全部真实业务事件。详见限制章节。

## 复跑与清理

- 主控脚本按 `lead-` 前缀；关键入口：`lead-cleanup-final.mjs`（停全部 lead host/browser/mock 并验证端口关闭）、`lead-session-01.mjs`（A 首轮）、`lead-b-*`/`lead-a-*`（B 聚合、A 单包的 MCP/用量/通知闭环）、`lead-c-*`（C 仅 Notifier 对照）、`lead-migration-retry.mjs`（旧存储迁移）、`lead-usage-proto-recheck.mjs`（主控独立复核）。脚本是当时运行的真实脚本，既有实测成功也有诚实的失败尝试；失败断言更正保留在对应日志和报告中。
- 子代理复跑入口参考各 `subagents/<slot>/report.md` 的脚本索引；直接执行会写入同一个隔离槽并依赖该槽预置 profile，建议先在 `temp` 副本中操作。
- 运行结束：`logs/lead-cleanup-final.json` 的 `ok:true`，9 个 lead 端口（8447/9431/9432/9440/6939/9420/9421/9422/9441）全部 closed，相关 PID 全 dead；额外 `Get-NetTCPConnection` 与 `Get-CimInstance Win32_Process` 复核 9210–9441 无监听、无含本 run 路径的 Node/Edge 进程。四个子代理也各自清理（port ranges closed）。
- 最终仓库状态：main 的 porcelain 为空、HEAD 仍 `952447f9…`；worktree 的 porcelain 仍只有候选 patch 的 34 个修改文件，未提交。未改 DSH 源码、未改版本号、未推 tag/代码、未动 GitHub issue。

## 一句话结论

**核心链路和多数重构目标成立；候选未达到对外发布门槛。** 维护者应优先修复 `USG-BUG-01`、`USG-BUG-02`、定位 `BUG-MCP-01` 的触发条件，再处理 `BUG-MCP-02/03`、两个 Verify P2 与 Notifier #20 回归，并明确安装/聚合文档与同名依赖来源。
