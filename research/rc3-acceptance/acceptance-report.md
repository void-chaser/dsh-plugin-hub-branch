# DSH 0.3.0-rc.3 独立兼容性验收报告

日期：2026-12-17（Asia/Shanghai）  
验收提交：`952447f9eda5ad6f388d12484fc1238dfe413d06`  
结论状态：**BLOCKED**

## 总结

这次验收确认了目标提交、DSH `0.3.0-rc.3`、Cordis `4.2.1`、Node `24.22.3` 和本地构建制品来源。全仓构建、类型检查、客户端/宿主契约检查通过；五个 tarball 均由本次隔离工作树成功生成并留存。

但真实 DSH profile 安装过程无法满足隔离边界：`dsh plugin add` 将 profile 写到日常 `USER_HOME\.dsh`，而不是临时 `DSH_HOME`。本次停止了后续安装与宿主启动，并移除了由验收创建的 profile。没有在真实 DSH 上验证插件加载、设置页、浏览器交互、事件流和跨插件业务操作；这些均不能判为通过。未生成 UI 截图。

因此，不能出具“当前项目已在真实 DSH rc.3 环境兼容”的通过结论。**不建议发布首个公开测试版本，亦不建议发布正式稳定版本**，直至获得可证明隔离的宿主验收，并复核 Windows 失败项。

## 独立事实核验

- `main` HEAD、`origin/main` 和测试工作树均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`。只读 GitHub 查询的最新提交 SHA 也一致；PR #7 已合并。远端仓库为 `void-chaser/dsh-plugin-hub`，原上游为 `wingsky-1/dsh-plugin-hub`。
- 直接读取已安装 DSH 应用 `app.asar` 中包元数据并运行 CLI：DSH `0.3.0-rc.3`、Cordis `4.2.1`、嵌入 Node `24.22.3`、嵌入 pnpm `11.28.5`。PATH 的系统 Node 为 `24.22.1`，未升级或修改。仓库声明 `pnpm@11.21.0`；本次 PATH pnpm 为 `11.25.0`，均为 pnpm 11。
- `research/rc3` 目录存在；只读取 `@deepseek-ai/dsh` 和 `@deepseek-ai/cordis` 的包版本，未运行历史环境，因为其含私有会话数据。
- 当前正式包名仍为 `@wingsky-1/*`。五个 tarball 都是 `0.2.13`。聚合包 tarball 声明四个子包依赖版本 `0.2.13`，但本次未验证这些依赖在 DSH profile 中解析到本地 tarball，不能声称聚合包依赖已由本地构建满足。
- PR #7 的记录提及单包/聚合包安装、HTTP 检查和若干用例；这些只作为背景。本报告的结论来自本次独立执行，不继承 PR 的通过结论。Issue #3 为“复核 Notifier 设置并发保存和超时恢复”，本次未能执行其真实 UI 验收。

## 分层结果

### L1 静态、构建与类型检查

- `pnpm install --frozen-lockfile`：PASS，472 个包，锁文件无需更新。
- `pnpm build`：PASS，四个功能包、聚合包和 shared 构建完成。
- `pnpm typecheck`、`pnpm typecheck:scripts`：PASS。
- `pnpm lint`、`pnpm docs:check`、`pnpm format:check`：PASS。
- `pnpm contract`：PASS；输出包含 provider-usage 与 MCP README 配置样例缺少运行时配置键的警告，见 AC-003。
- `pnpm pack:check`：FAIL，五个包检查均报 `spawnSync pnpm ENOENT`。这是 Windows 上脚本以 `spawnSync("pnpm")` 调用 `.cmd` 入口的执行器问题；没有放宽判据。
- 实际 `pnpm pack --pack-destination ...`：五个包均 PASS；tarball 位于 `artifacts/`，含聚合包。

### L2 单元、集成和脚本测试

- `pnpm test`：FAIL，19 个文件中 17 个通过、2 个失败；753 项中 747 PASS、2 FAIL、4 SKIP。失败分别是 Notifier toast 脚本路径断言对 Windows 分隔符敏感，以及 provider-usage 对 POSIX `0600` mode 位的断言。产品在 Windows 的 ACL 实际保护情况没有通过真实文件权限检查确认，不能把该项直接判为产品通过或产品缺陷。
- `pnpm test:scripts`：FAIL，1512 项中 1341 PASS、169 FAIL、2 SKIP。证据显示至少有 Windows/沙箱测试夹具问题（例如 `spawnSync bash EACCES`、`pnpm` 无法作为 `.cmd` 被 `spawnSync` 找到、临时 Windows 路径被当作相对路径，以及测试夹具路径 ENOENT）。169 项未逐一证明均为夹具问题；未区分完成的失败仍待跨平台复核。
- 详细失败和退出码见 `logs/test.log`、`logs/scripts-test.log`、`logs/pack-check.log`。

## L3/L4/L5 真实环境结果

`dsh plugin add` 的 profile/home 路径与隔离变量不一致。命令将测试 profile 初始化到用户日常 `USER_HOME\.dsh\profiles\verify_rc3_a`，并实际安装了本次构建的四个本地 tarball。发现后立即停止，使用相同临时 store 卸载四包并删除该 profile；单包探针 profile 也已删除。最后检查两个测试路径均不存在，`main` Git 状态干净。

因为无法证明 DSH 插件管理命令写入的是隔离 home，本次没有启动 DSH Web 或浏览器，也没有继续执行插件加载、认证、页面操作、重启、通知、MCP 调用、Provider 请求和事件归属测试。未触发真实付费模型或外部授权。状态详见矩阵和 AC-001。

## 发布建议

- 公开测试版本：**暂不建议**。目前没有真实 DSH 安装/加载与用户 UI 流程证据，而且真实 profile 写入路径未能隔离。
- 稳定版本：**不建议**。Notifer 设置冲突/超时、MCP 调用身份和 ToolStep/ToolCallParent/ToolsService、用量归属、事件回放及聚合包依赖解析均没有完成 L3/L4/L5 验收。
- 当前没有确认到已加载插件后的产品运行缺陷；这不等同于插件兼容。Windows 脚本测试中的 169 项失败未全部定因。

## 证据与清理

- 构建/类型/契约/测试日志均在 `logs/`；五个本地制品与 SHA-256 清单在 `artifacts/`。
- `screenshots/` 无截图：因未启动隔离 DSH，避免再触碰日常 profile。
- 未启动临时服务或 DSH Web；测试命令已结束。
- 清理并核验本次误创建的两个日常路径 profile：`verify_rc3_a`、`verify_rc3_probe` 均不存在。
- 最终 `git -C main status --short --branch` 为 `## main...origin/main`，正式源码与锁文件未改。测试工作树仍在 `worktrees/rc3-acceptance`，HEAD 与验收提交相同；测试产物与依赖为被忽略的隔离工作树内容。
