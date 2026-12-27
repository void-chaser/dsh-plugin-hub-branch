# rc.3 专项修复候选与验收交接

本地开发树 USER_HOME/.codex/worktrees/hub-r3-fixes/dsh-plugin-hub，分支 task/rc3-stabilize，未提交、未推送。正式 main 保持原样。候选是 952447f9eda5ad6f388d12484fc1238dfe413d06 加本目录 rc3-stabilization.patch。34 个文件，已验证 git apply --check 及工作树 diff 哈希一致。不要在开发树二次应用。

## 交付状态

- #8 下新建 #16–#22，#3 和 #9–#15 已追加证据。关联的上游单仅作历史背景。所有任务留待复核。
- #9–#12 改进 Windows pnpm 与 tar 调用、跨平台路径、目录链接夹具、缺入口测试。原始 pack:check 已绿。尚未覆盖整个脚本体系。未改红线门禁、CI 或版本。
- #13 在 Provider 的 atomicWrite 使用空临时文件、写入前限制 Windows DACL、同一文件句柄写入、失败清理；用实际 DACL 验证。依赖系统 whoami 与 icacls，额外开销、共享目录、迁移、其他写入路径和其他插件仍须审查。不能据此推断全部文件已受保护。
- #16 浏览器启动与短命令解耦，排除 Edge 自身提示页。真实 npm DSH rc.3 隔离启动并挂载本地 Notifier，等待 4 秒后 snapshot --url state 成功读取回环宿主页面，强制中断后隔离 home 删除。外层临时目录仍有 Edge 缓存和日志，已手动清理。单独本地页面标记验证和 quit 通过。正常宿主退出、连续多次和 .tgz 仍需独立验收。
- #17 新客户端 POST 用 cwd 传会话、serverCwd 传服务目录，旧请求保留原逻辑；PATCH 沿用 query 定位。客户端与路由测试覆盖显式、空值和作用域。需验证真实进程 cwd、编辑与迁移。
- #18 限定 session v4 写面，宿主子进程临时目录归入隔离实例，保留额外文件告警用例。#19 只改善提取失败提示，尚未恢复 rc.3 自动识别。#20 全局测试通知后触发历史刷新。#21 新增适配器后触发取数，lastSuccessAt 既有失败帧语义保留。#22 已有未知状态告警去重，需实测多工作空间。以上 UI 结论待第四轮。

## 验证

构建、typecheck、typecheck:scripts、lint、pack:check、契约 385 项均通过。专项 90 项、脚本选集 79 项均通过。不同套件覆盖重叠，不累加到下表。

分包执行 pnpm -r --no-bail --filter "!dsh-plugin-hub" run test，使用独立 TEMP/TMP/TMPDIR。初次默认临时目录的祖先含 .dsh，MCP 出现 306 项失败，隔离后 21 项，路径和目录链接修正后 12 项。各次用例数不同。

| 测试层 | 通过 | 失败 | 跳过 |
| --- | ---: | ---: | ---: |
| shared | 749 | 0 | 4 |
| Notifier | 1699 | 16 | 11 |
| MCP Manager | 1978 | 12 | 0 |
| Provider Usage | 3780 | 7 | 8 |
| Verify Isolated | 388 | 0 | 0 |

合计 8594 通过、35 失败、23 跳过。聚合包以打包检查和第四轮集成验收为准。第三轮 747/2/4 仅为先中止的共享层，不能直接比较。

test:scripts 在施工中完整运行一次，1371 通过、139 失败、2 跳过。之后修改了部分脚本，已重跑相关 79 项，全量需重跑。主要失败组包括观察工作流、红线审批、基线查询和构建顺序。results.txt 提供摘录，原始本地日志在开发树 *-local.log，不要公开上传。

Windows 权限、D-Bus 假程序、目录/文件链接、mtime 和时序等问题尚待分类。无 Linux 与 Node 24 全量对照。未执行正式发布、未提交工作流。现阶段供独立验收，暂缓公开发布。
