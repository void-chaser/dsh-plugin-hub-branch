# DSH home/profile 隔离核验

## 入口实现核验

- 目标 npm 包：`@deepseek-ai/dsh@0.3.0-rc.3`，入口为 `lib/bin.js`。本轮所有 DSH 初始化、安装和启动均通过 Node 26 执行这个绝对 JS 路径。
- 路径 resolver：`@deepseek-ai/dsh-home-paths` 的 `resolveDshHome` 与 profile resolver 被直接定位并检查。传入的显式 home/profile 配置优先于环境变量，`DSH_HOME`/`DSH_AGENTS_HOME` 在没有更高优先级配置时优先于日常默认目录；profile 落在解析后的 `<DSH_HOME>/profiles/<profile>`。
- 第一轮问题来自 Electron/Desktop `dsh.cmd` 入口行为，不能套用于独立 npm CLI。本轮不调用该桌面入口。
- 安装或 profile 初始化前运行了只读 `preflight-isolation.mjs`。A/B/C 均检查：解析 home 等于临时环境变量、profile 路径位于独立 home、目标 profile 当时不存在、home 与 agents home 不等于默认目录、CWD 是空目录。JSON 结果 `passed: true`。

## 日常目录基线

只检查 `USER_HOME\.dsh\profiles` 的直接子目录名称、创建/修改时间和目标探针名称是否存在。基线条目为 `desktop` 和 `node_modules`；`verify_rc3_a`、`verify_rc3_probe` 等第一轮临时名称在第二轮开始时均不存在。没有打开这些目录的配置或会话正文，也未复制任何凭据。

## A 环境：四个独立功能包

- `DSH_HOME=.../round-2/temp/dsh-home-a`
- `DSH_AGENTS_HOME=.../round-2/temp/dsh-agents-a`
- profile：`verify_rc3_r2_a`
- package.json 根依赖分别指向本地 `dsh-notifier`、`dsh-mcp-manager`、`dsh-provider-usage`、`dsh-verify-isolated` tarball；bundles 为 DSH base 与 web app。
- 通过 npm 在该 profile 安装四个 tarball成功；独立 DSH CLI 在 Node 26 下启动，绑定 loopback 动态端口。Edge 页面加载并留存 [初始 UI 截图](screenshots/dsh-web-a.png)。页面上有预览说明弹窗；后续菜单/插件页面未操作。

## B 环境：聚合包及本地依赖

- `DSH_HOME=.../round-2/temp/dsh-home-b`
- `DSH_AGENTS_HOME=.../round-2/temp/dsh-agents-b`
- profile：`verify_rc3_r2_b`
- 根 package.json 仅加入 `@wingsky-1/dsh-plugins-all@0.2.13`。临时 registry 从本地 tarball 建立 0.2.13 元数据并提供 tarball；依赖解析日志列出四个功能包，全部源自本轮打包文件。npm 报 `added 5 packages`，`logs/aggregate-local-registry-install.json` 保存了请求路由和映射。
- npm DSH CLI 用 B profile 启动成功，监听 `127.0.0.1`，页面返回 303。此后没有 B 的浏览器截图或插件页面检查。

## C 环境：独立单插件补充

- 执行安装前单独运行只读 preflight；C home、agents home、profile 目录均不存在且路径位于 round-2/temp。
- 在独立 Web profile 中仅以 npm 安装本地 `dsh-notifier@0.2.13` tarball；未加入其他四个插件。
- npm DSH CLI 在 C profile 上启动，绑定 `127.0.0.1` 动态端口并返回 303。未做 Notifier UI 设置或事件操作。

## 独立安装器与边界

- 官方 `dsh plugin add` 在显式 `DSH_HOME` 下初始化到了隔离 profile，但 Windows 包管理器随后遇到 `EPERM symlink`。所以官方安装器端到端流程为 FAIL/BLOCKED；A/B 成功安装使用 npm 直接安装本地 tarball，不能冒充官方命令通过。
- `dsh-verify-isolated` 自带验证脚本尝试把 tgz 路径交给 `dsh plugin add`，脚本跳过本地 tarball目录判断后将其作为包规格传递，命令失败退出 1；验证宿主流程未完成。独立脚本所创建的 `DSH_HOME` 位于本轮 temp 下并保留日志。
- 测试宿主访问 URL 含一次性本地访问 token。日志对 URL 查询做脱敏，报告不记录 token 值；未使用外部账号或模型 API Key。
- 进程结束时关闭 DSH、Edge 和临时 registry。未发现持续运行的测试服务。临时数据保留供复现，不与日常 profile 共用。

## 结论

本轮隔离边界获得路径解析、安装清单、运行时环境和本机 UI 证据支持，A/B/C 均未向日常 profile 写入。但它不能证明所有 DSH 子系统都严格遵循 home 路径，尤其需要继续覆盖设置写入、会话持久化、agents 文件、插件卸载与异常退出清理。
