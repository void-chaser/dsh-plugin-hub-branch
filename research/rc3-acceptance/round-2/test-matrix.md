# 第二轮测试矩阵

状态定义：PASS=本轮实际验证通过；FAIL=本轮实际验证失败；BLOCKED=受环境/权限限制无法完成；NOT TESTED=未执行；N/A=不适用。

## 环境、隔离与制品

| # | 层级 | 测试 | 状态 | 证据/限制 |
|---:|---|---|---|---|
| 1 | L1 | main、origin/main、测试提交核验 | PASS | 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06` |
| 2 | L1 | Node/npm/pnpm 实际版本 | PASS | Node 26.15.0、npm 12.2.1、pnpm 11.25.0；Node 24.22.3 对照 |
| 3 | L1 | DSH npm 版版本/入口/Cordis | PASS | rc.3；绝对 `bin.js`；Cordis 4.2.1 |
| 4 | L1 | home/profile resolver 只读检查 | PASS | 显式设置和 DSH_HOME/DSH_AGENTS_HOME 解析到 temp；默认 home 作为回退 |
| 5 | L1 | 日常 profile 元数据基线 | PASS | 仅读目录名/元数据；本轮无临时条目写入 |
| 6 | L1 | A/B 初始化前隔离预检 | PASS | home、agents home、profile、cwd 检查均通过 |
| 7 | L1 | `pnpm install --offline --frozen-lockfile` | PASS | 独立 worktree，无锁文件改变 |
| 8 | L1 | Node26 `pnpm build` | PASS | 日志/工作树输出，正式源码未修改 |
| 9 | L1 | 五个本地 tarball 生成及 SHA256 | PASS | `logs/pack-local.json` |
| 10 | L1 | 原始 `pnpm pack:check` | FAIL | 五包均 `spawnSync pnpm ENOENT` |
| 11 | L1 | pnpm spawn/tar Windows 兼容调用器 pack check | PASS | 五包过；原始命令状态仍 FAIL，见 Windows 分析 |
| 12 | L2 | `pnpm test` Node26 | FAIL | 747 PASS、2 FAIL、4 SKIP |
| 13 | L2 | `pnpm test` Node24.22.3 对照 | FAIL | 同样 747 PASS、2 FAIL、4 SKIP |
| 14 | L2 | `pnpm test:scripts` Node26 | FAIL | 1342 PASS、168 FAIL、2 SKIP；74 项未查明 |
| 15 | L2 | `pnpm test:scripts` Node24 对照 | NOT TESTED | 未执行完整脚本测试对照 |

## L3/L4/L5 宿主与插件

| # | 插件/层级 | 测试 | 状态 | 证据/限制 |
|---:|---|---|---|---|
| 16 | L3 | 官方 `dsh plugin add` 隔离安装 | FAIL | home 落入 temp，但 pnpm 操作因 Windows `EPERM symlink` 失败 |
| 17 | 四插件/L3 | A npm 安装四个本地 tgz | PASS | Profile package.json 逐项为 file tarball；此为 npm 安装，不代表官方安装器通过 |
| 18 | 聚合包/L3 | B 仅聚合包根安装 | PASS | 根依赖仅 aggregate；四项依赖经 loopback registry 来自本地 tarball |
| 19 | 聚合包/L3 | 验证依赖 tarball 来源 | PASS | registry 请求和本地 artifact 映射在 `aggregate-local-registry-install.json` |
| 20 | L3 | DSH A 真实启动 | PASS | 独立 npm CLI，Node26，127.0.0.1 动态端口；HTTP 303 |
| 21 | L3 | DSH B 真实启动 | PASS | 同上，B profile 与 A 隔离；HTTP 303 |
| 22 | L3 | C 单插件 Notifier 安装和 DSH 启动 | PASS | 单独新 home，npm 安装本地 notifier tarball，CLI 启动成功 |
| 23 | L3 | 外部 DeepSeek 账号认证 | BLOCKED | 未使用/获取用户凭据；无真实账户授权 |
| 24 | L4 | 浏览器实际进入 A Web GUI | PASS | Edge 页面实际渲染；脱敏截图 `screenshots/dsh-web-a.png` 显示预览弹窗 |
| 25 | L4 | B/C 浏览器 UI | NOT TESTED | B/C 只做宿主启动和 HTTP 响应 |
| 26 | L4 | 插件管理页面、启停、重复注册、宿主原生功能 | NOT TESTED | 未进入页面或做对照操作 |
| 27 | Notifier | 设置各项、保存/刷新/重启持久化 | NOT TESTED | UI 首页截图不覆盖设置页 |
| 28 | Notifier/Issue #3 | 并发保存、409、草稿保留、超时恢复 | NOT TESTED | Issue #3 场景未实际执行 |
| 29 | Notifier | 通知按钮、Windows toast、浏览器通知/提示音 | NOT TESTED | 未构造插件事件 |
| 30 | Notifier | 历史记录、筛选、清理、SSE 首连/重连/回放/去重 | NOT TESTED | 未构造插件事件或重启恢复 |
| 31 | Notifier | 任务、错误、审批、提问、多会话/子代理归属 | NOT TESTED | 未用模拟或真实业务事件验证 |
| 32 | Notifier | 本地无副作用 webhook 接收端 | NOT TESTED | 未启动接收端 |
| 33 | MCP Manager | 配置页添加/编辑/删除/启停 | NOT TESTED | 仅安装包文件 |
| 34 | MCP Manager | 本地 MCP server 工具发现和调用 | NOT TESTED | 未调用 |
| 35 | MCP Manager | ToolStep/ToolCallParent/ToolsService 身份、错误、超时 | NOT TESTED | 未调用 DSH 工具 |
| 36 | MCP Manager | workspace 隔离、同名服务、异常/重连/进程回收 | NOT TESTED | 未运行 MCP Server |
| 37 | Provider Usage | 页面、图表、悬浮组件、空/异常数据 | NOT TESTED | 未检查 UI |
| 38 | Provider Usage | 请求归属、用量更新、持久化/恢复 | NOT TESTED | 未使用测试 Provider 或会话 |
| 39 | Provider Usage | Windows 最终 ACL | BLOCKED | POSIX mode 测试失败；未进行 Windows ACL 独立只读审计 |
| 40 | Verify Isolated | 官方脚本隔离启动/版本/插件挂载 | FAIL | tarball 输入被作为包规格交给 `dsh plugin add`，退出 1；未到宿主验收 |
| 41 | Verify Isolated | 正常/异常退出及资源回收 | NOT TESTED | 隔离脚本未完成生命周期 |
| 42 | 聚合包 | 单包与聚合包功能等价、插件间干扰 | NOT TESTED | 无插件 UI/业务执行 |
| 43 | L4 | 中英文、深浅主题、宽度响应式与弹窗/菜单 | NOT TESTED | 只保留预览弹窗初始截图 |
| 44 | L5 | 真实付费模型或外部服务授权请求 | BLOCKED | 未获单独授权且不需要读取现有 Key |
| 45 | L3/L4 | 重启、卸载、重新安装恢复 | NOT TESTED | 测试到启动，未做插件级卸载/重装 |

## 汇总

矩阵 45 项：PASS 17、FAIL 6、BLOCKED 3、NOT TESTED 19、N/A 0。PASS/FAIL/BLOCKED 含 L1 与包管理流程；L4/L5 插件用户功能大多仍未测试。独立测试套件结果为 `pnpm test` 747/2/4（PASS/FAIL/SKIP），`pnpm test:scripts` 1342/168/2；不能将矩阵项数与断言总数相加。
