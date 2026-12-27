# 第三轮独立验收 — 运行目录说明（round-3）

日期：2026-12-17（Asia/Shanghai）。对象：DeepSeek Harness 0.3.0-rc.3 + DSH Plugin Hub 基线 `952447f9eda5ad6f388d12484fc1238dfe413d06`。
所有本轮的运行状态、临时 home、日志、截图仅写在 `research/rc3-acceptance/round-3/`（`research/` 本地研究区不入库）；未改 main，未改 DSH 源码，未 push/tag/改 Issue，未使用日常 `~/.dsh` 的凭据、会话与配置。

## 目录

| 路径 | 内容 |
|---|---|
| `README.md` | 本文件：环境、复跑方法、证据约定 |
| `test-matrix.md` | 第二轮 45 项逐项更新 + 第三轮新增场景矩阵 |
| `acceptance-report.md` | 中文完整验收报告（结论、阶段一、业务场景、#3/#9–#15、发布建议） |
| `issues.md` | 本轮发现的问题、观测与判定（含最短复现、归因置信度） |
| `artifacts/` | 本轮用 `pnpm pack` 重打的五包 tarball（SHA-256 与第二轮一致） |
| `logs/` | 脱敏后的 JSON 证据、测试原始日志、配置采集；不含带令牌的 URL |
| `screenshots/` | 1280×900（另有 520×760 窄屏）真实 Edge/DSH Web GUI 截图 |
| `scripts/` | 本轮全部可复跑脚本、mock 服务与 pnpm/dsh shim |
| `temp/` | 隔离 home/profile、mock 服务日志、凭证类临时文件（`*.secret.json`、browser state）只在此处；清理状态见文末 |

## 环境（实测）

| 项 | 值 |
|---|---|
| 主 checkout | 工作空间 `WORKSPACE/dsh-plugin-hub`，其 Git 主检出为 `WORKSPACE/dsh-plugin-hub\main`，基线提交 `952447f9…`（main/status 干净；未写） |
| 工作树 | `worktrees/rc3-acceptance`，HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，本轮结束时无未提交改动 |
| Node | v26.15.0（主环境，`D:\Apps\NodeJS\node.exe`）；Node 24.22.3 仅存在，未跑对照 |
| npm CLI | 11.21.3（`node D:\Apps\NodeJS\node_modules\npm\bin\npm-cli.js`） |
| DSH | 0.3.0-rc.3，入口 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`（绝对路径，直接 node，不走 PATH 的桌面 dsh） |
| pnpm | 11.21.0，经 Codex runtime 自带 `pnpm.mjs` 直接 node 调；PATH 默认无 pnpm，需 `scripts/shim/pnpm.cmd` |
| 浏览器 | Edge（`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`），独立 headless 实例 + 专用 `temp/browser-profile` + CDP |

隔离方式：每个实例有独立 `DSH_HOME=temp/home-<slot>`、`DSH_AGENTS_HOME=temp/agents-<slot>`、空 `cwd=temp/cwd-<slot>`、独立 profile `verify_rc3_r3_<slot>`（`--from-default-profile web` 初始化模板）。进程只绑 `127.0.0.1`；端口用 `--port 0` 由宿主选，每个 host 的 origin 记在 `temp/state/host-<slot>.json`。带令牌的访问 URL 只写入 `temp/state/host-<slot>.secret.json`（及 host 原始 stdout 日志在 `temp/raw-logs/`），`logs/` 内已脱敏为 `token=***`。

实际实例：

| 槽 | 安装方式 | profile | 真实宿主 origin | 说明 |
|---|---|---|---|---|
| A | npm 装 4 个单独 tgz + `activate-bundles.mjs` 按官方同逻辑入 bundles | verify_rc3_r3_a | http://127.0.0.1:4961 | 主功能实例；后加本地 mock provider（`cordis.patch.yml` 新 id `r3-mock-provider`）+ 本地 mock LLM；本轮结束清理时被杀 |
| B | 仅聚合包根依赖（本地 loopback registry 安装，四项依赖解析本地 tgz）+ 入 bundles | verify_rc3_r3_b | http://127.0.0.1:11561 | 聚合包功能面验证 |
| C | 仅 notifier 单包 + 入 bundles | verify_rc3_r3_c | http://127.0.0.1:11834 | 单插件复核 |
| D | `dsh plugin add` 但 PATH 无 pnpm | verify_rc3_r3_d | 未启动 | exit 1（环境前置缺失） |
| E | 加 PATH shim 后 `dsh plugin add notifier` | verify_rc3_r3_e | 未启动 | exit 0；缺 web 模板导致 bundles 无 web-app，仅作探路 |
| F | `--from-default-profile web` 后 PATH shim 下官方 `dsh plugin add` 4 个 tgz | verify_rc3_r3_f | http://127.0.0.1:6163 | 官方安装器成功路径，4 插件页面可见 |

说明：A/B/C 的 `bundles` 是本轮用 `scripts/activate-bundles.mjs` 写入的（npm install 不自带官方 add 的 reconcile）；这与官方 add 在 F 的自动写入结果一致。第二轮 A/B/C 很可能只装了包未进 bundles（未激活），所以第二轮「DSH 启动 PASS」不能作为插件已加载的证据；本轮在 UI/日志中确认插件确已挂载。

## 证据约定

- `logs/*.json`：由脚本 `fs.writeFileSync` 的实测读数；同目录同名 `.mjs` 脚本为复现入口。
- 截图名为 `screenshots/*.png`；主流程截图用 1280×900 视口；窄屏为 520×760。
- 「真实宿主」＝真实 rc.3 `dsh web` 进程 + 真实 Edge；「模拟」仅限：模型侧由 `scripts/mock-llm-server.mjs`（本机 OpenAI 兼容 SSE）返回；MCP 工具服务端由 `scripts/mock-mcp-echo.mjs`（stdio JSON-RPC）提供；webhook 接收端由 `scripts/webhook-server.mjs`（loopback）。DSH 自身的会话、工具调用、用量入账、通知裁决管线都是真的。
- 真实证据与合成证据严格分列：`notifier-06-late-response.mjs` 的迟到响应是在页面内包装 `window.fetch` 合成（服务端已写、响应被扣 20s），报告已注明 synthetic。
- 所有发往外部（付费/公网）的请求：未发起。未读取/使用任何用户凭据。

## 关键复跑入口

```powershell
# 1) 重打包并核对哈希（与 round-2 artifacts 相同）
node research/rc3-acceptance/round-3/scripts/pack-local.mjs
# 2) A/C 的 npm 安装（4 个 / 仅 notifier）+ activate-bundles；B 的 loopback registry 安装
node research/rc3-acceptance/round-3/scripts/prep-ac.mjs
node research/rc3-acceptance/round-3/scripts/setup-b.mjs
node research/rc3-acceptance/round-3/scripts/activate-bundles.mjs
# 3) 启动/停止某个槽（内部用 detached spawn + state 文件）
node research/rc3-acceptance/round-3/scripts/ui-boot.mjs
# 4) 启动本地 mock 支撑服务（已启动则读 temp/state/*.json）
node research/rc3-acceptance/round-3/scripts/mock-llm-start.mjs
node research/rc3-acceptance/round-3/scripts/webhook-start.mjs
# 5) 业务场景脚本（每个脚本自带最终 JSON 断言，写 logs/）
node research/rc3-acceptance/round-3/scripts/notifier-01-save-reload.mjs
node research/rc3-acceptance/round-3/scripts/notifier-03-conflict.mjs
node research/rc3-acceptance/round-3/scripts/notifier-04-network.mjs
node research/rc3-acceptance/round-3/scripts/notifier-08-real-test.mjs
node research/rc3-acceptance/round-3/scripts/session-01-plain.mjs
node research/rc3-acceptance/round-3/scripts/session-03-mcp-call.mjs
node research/rc3-acceptance/round-3/scripts/mcp-01-add.mjs
node research/rc3-acceptance/round-3/scripts/mcp-02-controls.mjs
node research/rc3-acceptance/round-3/scripts/usage-01-probe.mjs
node research/rc3-acceptance/round-3/scripts/usage-09-errors.mjs
node research/rc3-acceptance/round-3/scripts/vi-lifecycle2.mjs
```

辅助库：`scripts/lib/ui.mjs`（CDP、起停宿主、Edge、点击/截图）、`scripts/lib/flows.mjs`（真实 UI 引导流）、`scripts/env.mjs`（路径常量与槽）。

重要复跑注意：
- `scripts/__pycache__` 等无关；`temp/` 里已有运行态，重跑前应先停相关进程或从全新槽开始，否则 state 会串。
- Edge headless 默认 viewport 只有 500×320；每次 CDP attach 后必须 `Emulation.setDeviceMetricsOverride`（`page.setViewport(1280,900)`），否则「继续」按钮在视口外点不到（第二轮曾因此只停在预览弹窗）。
- 一个浏览器里可能留下多个 about:blank 页签；附着应用页签请用 `attachByUrl(port, new URL(hostUrl('a')).origin)` 或重新 goto。
- PATH 中的 pnpm 用 `scripts/shim/pnpm.cmd`；dsh 用 `scripts/shim/dsh.cmd`；PowerShell 调 node 请用绝对路径。

## 本轮结束状态与清理

见 `acceptance-report.md` §8 与 `logs/r3-cleanup.json`。清理只针对本轮创建/记录的 PID（7532、44288、35620、40976 四棵进程树）；清理后复核无匹配 `rc3-acceptance/round-3` 的残留进程。日常 DSH 未受影响（`USER_HOME\.dsh` 目录 mtime 会话前后同为 2026-12-17T12:20:22Z）。

最终状态：`round-3/temp/`（约 2,048,940,457 字节，含隔离 home/profile、browser-profile、pnpm store、含令牌 state、原始日志）已删除；仅保留脱敏后的 `logs/`、`screenshots/`、`scripts/`、`artifacts/` 与四份文档。重跑任一脚本会按 `env.mjs` 重新创建所需 temp 目录；需先按脚本顺序准备槽位与 mock 服务（至少 `pack-local.mjs` → `prep-ac.mjs`/`setup-b.mjs` → `activate-bundles.mjs` → `mock-llm-start.mjs`/`webhook-start.mjs`）。`research/` 属本地研究区不入库。
