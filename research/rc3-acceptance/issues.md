# 问题与待确认事项

## AC-001 — P1 — DSH 插件安装没有服从本次隔离 home，阻塞真实验收

- **影响**：A/B 两种安装；dsh-notifier、dsh-mcp-manager、dsh-provider-usage、dsh-verify-isolated、dsh-plugins-all；后续启动与 UI 验收。
- **环境**：Windows 11；已安装 DSH `0.3.0-rc.3`，Node `24.22.3`；本地 tarball 来自验收工作树。
- **复现**：设置临时 `DSH_HOME`、`USERPROFILE`、`HOME` 后运行 `dsh plugin --profile verify_rc3_a add <本地tgz...>`。
- **预期**：CLI 输出并写入 `research/rc3-acceptance/temp/...` 下的独立 profile/home。
- **实际**：输出 `dsh: initialized profile verify_rc3_a at USER_HOME\.dsh\profiles\verify_rc3_a`；该 profile 的 package.json 显示加入了本次本地 tarball。单包探针 `verify_rc3_probe` 同样进入日常 home。
- **频率**：两次安装路径尝试均落入日常 home；临时 `DSH_HOME` 的只读配置查询表现不同，说明 resolver 行为需进一步定位。
- **证据**：`logs/install-a-four-tgzs.log`、`logs/install-probe.log`、`logs/cleanup-user-profile-a.log`、`logs/cleanup-user-profile-probe.log`。
- **初步根因**：`dsh plugin add` 的 profile resolver 看起来使用了 DSH 应用保存的 home 路径，优先级高于本进程的环境变量；尚未从宿主源码或配置读取确认根因。
- **建议方向**：在隔离安装前提供不写入的有效 home/profile 预检；确认 DSH CLI 的显式 home 配置机制，或使用由测试运行器创建并核验的隔离 DSH 实例。不要绕过版本、安全或身份机制。
- **发布阻塞**：是。所有真实宿主功能结论均缺失，不能以静态或 HTTP 测试代替。
- **清理**：本次创建的 `verify_rc3_a` 与 `verify_rc3_probe` 已经卸载并删除；再次检查均不存在。未保留或读取原有用户 profile 内容。

## AC-002 — P2 — Windows 测试执行器/夹具存在失败，整体差异尚未全部归因

- **影响**：Notifier、provider-usage、仓库脚本/打包检查。
- **环境**：Windows；Node `24.22.3`，pnpm 工作树 `11.25.0`。
- **复现**：在隔离工作树依次执行 `pnpm test`、`pnpm test:scripts`、`pnpm pack:check`。
- **预期**：平台测试夹具可在 Windows 执行并给出与判据一致的结论。
- **实际**：`pnpm test` 2 FAIL/747 PASS/4 SKIP；`test:scripts` 169 FAIL/1341 PASS/2 SKIP；`pack:check` 5 个包报 `spawnSync pnpm ENOENT`。
- **已确认的环境/夹具特征**：Notifier 路径测试对 glob 返回的 Windows 反斜杠未归一化；provider-usage 断言 POSIX `0600` mode（Windows 实际 ACL 未核验）；脚本测试有 `spawnSync bash EACCES`、`spawnSync pnpm` 对 `.cmd` 不可执行、Windows 临时绝对路径被拼为相对路径及路径 ENOENT。
- **未确认**：169 个脚本失败并非逐项均已证明为夹具假红；需要与 Linux 基线和 Windows 上游基线逐项比对，不能统称为测试夹具问题。
- **证据**：`logs/test.log`、`logs/scripts-test.log`、`logs/pack-check.log`、`logs/typecheck-scripts.log`。
- **初步根因**：测试/门禁调用了 POSIX 工具名或对 Windows 路径和权限位作了假设；其余失败根因待逐项分类。
- **建议方向**：修正跨平台 fixture/进程调用契约；权限验证按 Windows ACL 语义独立核验，不能只删断言或弱化校验。
- **发布阻塞**：作为质量信号需复核；尚不能据此确认插件运行时缺陷。

## AC-003 — P3 — 配置示例缺少部分运行时键

- **影响**：dsh-provider-usage、dsh-mcp-manager 文档。
- **环境**：工作树 `952447f9`；`pnpm contract`。
- **复现**：在独立工作树执行 `pnpm contract`。
- **预期**：包 README 配置示例完整体现配置面，或明确示例为最小配置。
- **实际**：命令 PASS 但输出警告：provider-usage README JSON 样例缺少 `adapter`、`staticPath`、`provider`、`apiEndpoint`、`apiKey`、`historyDir`、`warmupIntervalMs`、`cacheDurationMs`、`fetchTimeoutMs`、`autoReload`、`maxAgeDays`、`maxSizeMB`、`trendRetentionDays`；MCP Manager 示例缺少 `enabled`、`announceToAgent`、`announceCatalog`、`catalogMaxEntries`、`debug`、`ui`。
- **频率**：本次运行一次，稳定输出。
- **证据**：`logs/contract.log`。
- **初步根因**：README JSON 样例与配置 schema/文档键集未同步；contract checker 仅告警。
- **建议方向**：确认这些示例是刻意的最小配置还是遗漏，并同步 README/双语文档。
- **发布阻塞**：不单独阻塞稳定性，但影响配置上手准确性。

## 未确认/未测试事项

- Windows 下原子写敏感数据最终 ACL 是否仅授权当前用户：BLOCKED；不能仅凭 Node 的 `mode: 0600` 判定安全。
- 聚合包依赖是否从本次五个 tarball 中解析：BLOCKED；目前只检查到聚合 tarball 声明四个 semver `0.2.13` 依赖。
- 各插件 UI、实际注册、启动/重启、真实事件、MCP 工具调用和 provider 数据归属：NOT TESTED。
- 截图：未采集；不得以空截图目录描述成界面通过。
