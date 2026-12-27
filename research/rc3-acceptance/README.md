# DSH 0.3.0-rc.3 独立兼容性验收

本目录保存对提交 `952447f9eda5ad6f388d12484fc1238dfe413d06` 的独立 Windows 验收证据。结论是 **BLOCKED：L1/L2 有可复核结果，但真实 DSH 安装和 UI 测试未完成**。原因及各项结果见 [验收报告](acceptance-report.md)、[测试矩阵](test-matrix.md) 和 [问题清单](issues.md)。

## 测试环境

- 正式仓库：`WORKSPACE/dsh-plugin-hub\main`，验收时 HEAD 与本地 `origin/main` 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`；GitHub 仓库最新提交查询也返回此 SHA。
- 独立测试工作树：`WORKSPACE/dsh-plugin-hub\worktrees\rc3-acceptance`，detached HEAD，基于该 SHA。
- 工作树安装：`pnpm install --frozen-lockfile`，本机 PATH pnpm `11.25.0`；仓库 `packageManager` 声明 `pnpm@11.21.0`；运行安装/构建命令时将 Node 固定到 `24.22.3`。
- PATH 默认 Node 是 `24.22.1`。DSH 安装包内嵌 Node `24.22.3`、pnpm `11.28.5`；实际 `dsh --version` 为 `0.3.0-rc.3`，应用内实际 DSH 与 Cordis 包元数据分别为 `0.3.0-rc.3`、`4.2.1`。
- 历史 `research/rc3` 只核对了 DSH/Cordis 包版本元数据；该目录含私有会话数据，未启动、未读取其会话、凭据或历史日志，也未将其测试结论继承为本次结果。
- 未使用 API Key、Token、外部授权或真实付费模型。未启动 DSH Web，因此没有浏览器截图。

## 重现已完成的 L1/L2 检查

在独立测试工作树执行。以下命令不会在 `main` 检出内执行：

```cmd
set "PATH=C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1130-87-0_26.1130.87.0_x64__3k8sg7r9htsxt\dependencies\node\bin;%PATH%"
node --version
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm typecheck:scripts
pnpm contract
pnpm test
pnpm test:scripts
pnpm pack:check
```

完整命令输出在 `logs/`。全仓构建与类型检查通过；包测试和脚本测试在 Windows 有失败；`pack:check` 的 Windows 子进程调用失败。五个包仍已由本次工作树成功 `pnpm pack`，制品与 SHA-256 在 `artifacts/`。

## L3/L4 复测前置条件

本次确认 `dsh plugin --profile ... add` 会把 profile 初始化到 `USER_HOME\.dsh\profiles\...`，即使进程设置了临时 `DSH_HOME` 和 `USERPROFILE`。为遵守“不触碰日常 DSH”的边界，测试立即停止；本次创建的 `verify_rc3_a`、`verify_rc3_probe` profile 已移除并核验不存在。不要在当前 DSH home 配置下重复 `dsh plugin add`，除非先有可靠的只读 home 路径预检。

本报告不把包级测试、构建成功、tarball 成功或 HTTP 响应替代为真实宿主功能通过。DSH 安装/启动、认证、浏览器操作、插件事件、跨插件操作和业务场景仍为 BLOCKED/NOT TESTED。

## 文件布局

- `acceptance-report.md`：结论、环境、证据和发布建议。
- `test-matrix.md`：26 项汇总矩阵及状态统计。
- `issues.md`：缺陷、环境阻塞和未确认项。
- `artifacts/`：本次生成的五个 tarball 与校验和。
- `logs/`：构建、测试、打包和隔离诊断日志。
- `screenshots/`：本次未采集截图；原因是未能建立安全隔离的 DSH 实例。
- `scripts/`：验收制品校验脚本。
