# Windows W2-A：Notifier 加载补证

日期：2026-12-20。范围：仅 Windows 原生 W2-A，依据 [W2-A 续接提示词](../../../../../handoff/09-windows-w2a-resume.md)。RUN 为 `w8w2a-20261220-132335`。

## 结论

W2-A 的限定目标取得正向证据：双 RC 实验 Notifier 包 B（仅新增精确 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`）在一个全新的 rc.4 官方隔离环境和随后一个全新的 rc.3 官方隔离环境中，均完成官方安装、写入启用配置、宿主启动并注册 Notifier、插件客户端模块实际执行并呈现可交互设置界面。两个环境用同一 RUN 内同哈希本地 tgz，仅在宿主和必需的 rc.3 Web 启动配置上不同。

这证明的是 **B 的安装至可见 UI 链**，不是通知业务、声音、桌面 toast、真实审批、保存/重启/回退、其他四包、聚合入口或整个 W2 的验收。原样 A 与历史安装结果只读核对；本轮未复跑 A/B 拒绝矩阵。正式支持清单、产品源码和历史工作树均未改。

本报告 A/B 仅指 **Notifier 原样包与双 RC `engines.dsh` 实验包**，不指历史补丁 B 或 W1 的 A 组候选。

## 制品来源和最小差异

只读审计见 [readonly-verification.json](evidence/readonly-verification.json)。A 是旧运行 `w8w2-20261220-125325-notifier/artifacts/A` 的归档；B 从该运行原样复制到本 RUN 的 `artifacts/B`，复制后的归档 SHA-256 一致。新安装只指向本 RUN 的 B 归档，没有从旧可写 profile 或缓存继承 Notifier。

| 对象 | 字节 | SHA-256 |
|---|---:|---|
| [原样 A](../w8w2-20261220-125325-notifier/artifacts/A/wingsky-1-dsh-notifier-0.2.13.tgz) | 411597 | `2A156264995A32565D36723F10A54C8DC80219A6C91EC24E6BFB373B9781D27B` |
| [旧运行 B](../w8w2-20261220-125325-notifier/artifacts/B/wingsky-1-dsh-notifier-0.2.13.tgz) | 405743 | `D78701B47B1B85EE9E88C568F281F27864707D5D4B4A12668C87341FE2211FFE` |
| [本 RUN 安装所用 B](artifacts/B/wingsky-1-dsh-notifier-0.2.13.tgz) | 405743 | `D78701B47B1B85EE9E88C568F281F27864707D5D4B4A12668C87341FE2211FFE` |

A/B 各有 172 个归档成员；171 个成员的类型、权限、mtime、属主字段、大小和内容摘要均相同。唯一不同的条目是 `package/package.json`，条目 mode 均为 420（0644），mtime 均为 499162500。JSON 只差 `engines`：Node 条件仍为 `>=20.0.0`，B 多出上述精确 `engines.dsh`；`peerDependencies`、`dependencies` 相等。未发现其他文件、权限或其他清单字段变化。

两个新 profile 的 `dependencies['@wingsky-1/dsh-notifier']` 都明确指向 `file:WORKSPACE/dsh-plugin-hub/research/dsh-compatibility/round-8/windows/w8w2a-20261220-132335/artifacts/B/wingsky-1-dsh-notifier-0.2.13.tgz`。安装后两份 `package.json` 的 SHA-256 均为 `02f16c38715353929766019c6609535f6149cc410688d2314e7affef99688e07`，与 B 归档内清单相同；版本 `0.2.13`、声明的 `engines.dsh` 也相同。这些是实验副本，未纳入仓库或正式制品。

## 隔离环境与执行路径

| 项目 | rc.4 环境 | rc.3 环境 |
|---|---|---|
| RUN 槽位 | `hosts/rc4-B-start` | `hosts/rc3-B-start` |
| 官方宿主 | 桌面安装 `0.3.0-rc.4`；以 `ELECTRON_RUN_AS_NODE=1` 运行同一官方应用可执行文件，未解包 app.asar | `research/rc3` 官方安装 `0.3.0-rc.3`；用官方安装随附 Node 24.22.3 运行其 CLI |
| 已观测运行时 | Electron 44.11.5、Node 24.22.3、pnpm 11.28.5 | DSH 0.3.0-rc.3、Node 24.22.3、pnpm 11.28.5；该 pnpm 来自官方桌面随附运行时的 pnpm 11.28.5 包 |
| 安装与启用 | 官方 `plugin --profile compat add <B>` exit 0 | 新建隔离 home 后由官方 CLI 初始化并安装 B，exit 0 |
| profile | 新建独立 `DSH_HOME`、profile `compat`、`DSH_AGENTS_HOME`、TEMP、浏览器用户目录 | 同上；另为隔离 profile 启用官方宿主已带的 `@deepseek-ai/dsh-web-app` bundle，仅补足 Web 服务启动配置 |

rc.4 安装由 [official-add.log](hosts/rc4-B-start/logs/official-add.log) 记录 `EXIT=0`、目标路径、SHA-256、运行时版本及 pnpm 的 1 个包新增量。rc.3 安装记录见 [official-add.stdout.log](hosts/rc3-B-start/logs/official-add.stdout.log) 和 [official-add.stderr.log](hosts/rc3-B-start/logs/official-add.stderr.log)；官方 CLI 返回 exit 0，pnpm 报告新增 1 包，`compat` 由官方初始化。rc.3 的 `dsh.profile.bundles` 最初由 CLI 写入 base 与 Notifier，未写 web-app；为让隔离宿主提供 Web 页面，[prepare-rc3-profile.cjs](scripts/prepare-rc3-profile.cjs) 只把官方已安装的 web-app 加到该实验 profile。前后完整 profile 清单、哈希与唯一变更字段在 [profile-webapp-bundle-change.json](hosts/rc3-B-start/logs/profile-webapp-bundle-change.json) 和 [变更前副本](hosts/rc3-B-start/logs/profile-before-webapp-bundle.json)，准备步骤 exit 0。此隔离配置变更不进入产品、锁文件或真实用户 profile。

两份组合配置日志都只有一个 `@wingsky-1/dsh-notifier` 块，且仅含 `id: dsh-notifier` 与 `name: '@wingsky-1/dsh-notifier'`，没有 disabled 属性：[rc.4 dump-config:1430](hosts/rc4-B-start/logs/dump-config.stdout.txt#L1430)、[rc.3 dump-config:385](hosts/rc3-B-start/logs/dump-config.stdout.txt#L385)。因此“已启用”有独立于页面下载的配置证据。

浏览器是独立 Edge 无头进程、独立用户目录与临时 Loopback 端口，通过官方页面正常引导，使用宿主自身的会话认证流程。证据文件只保留页面 origin/path 与资源相对路径，不含令牌、Cookie、完整授权 URL 或真实用户数据；未登录外部账户、未调用模型或外部服务。每次捕获时 `hostRunningAtCapture=true`、认证后的 Notifier health 为 200；匿名 health 401 仅作为认证边界对照，不判为插件故障。完成后只终止本批宿主、Edge 及辅助进程，证据中的宿主退出为清理用 `SIGTERM`；核对四个实验端口均无监听，无本批残留进程。最后的进程匹配仅命中执行该查询的工具进程自身。

## 分层证据

| 层级 | rc.4 B | rc.3 B | 新证据与判定依据 |
|---|---|---|---|
| 制品来源/内容 | 通过 | 通过 | A/B 摘要、成员和 package.json 对照；两份新安装清单哈希同 B；见上节。 |
| 官方安装 | 通过，exit 0 | 通过，exit 0 | 各自全新 home 的官方 add 日志；未启用版本豁免。 |
| profile 启用 | 通过 | 通过（含隔离 Web bundle 准备） | 新 profile 只依赖本 RUN B；dump-config 的 Notifier 块无 disabled；rc.3 web-app 变更前后哈希留证。 |
| 宿主启动 | 通过 | 通过 | 官方隔离 CLI 启动至就绪；捕获时宿主仍运行；认证请求正常。 |
| 宿主实际注册 | 通过 | 通过 | 官方插件页显示通知器及其包含组件/运行状态；Notifier 专属接口由运行宿主以正常认证响应 200，health 返回 `verdict: ok`、`platform: win32`。 |
| 客户端模块实际执行 | 通过 | 通过 | 从官方插件页点击“配置 通知器”后，专属设置界面由客户端模块呈现；不只下载脚本或显示 README。 |
| 可见且可交互的 UI | 通过 | 通过 | 渲染通知事件等页签、事件路由、启停开关、参数上限、免打扰、保存/放弃按钮；见两张截图及控件记录。 |
| 业务行为 | 未测 | 未测 | 不触发通知/审批、不打开系统 toast、不播音、不切换开关或保存；不将 UI 可交互外推为通知行为。 |

### rc.4：从插件页到真实设置入口

1. [02-plugins.json](evidence/02-plugins.json) 与 [02-plugins.png](evidence/02-plugins.png)：官方页面正常认证，先后通过登录预览和插件页；页面显示已安装的通知器卡片及启用控件。此时只证明安装/宿主装配线索，不据此称客户端执行完成。
2. [03-notifier-view.json](evidence/03-notifier-view.json) 与 [03-notifier-view.png](evidence/03-notifier-view.png)：进入通知器详情，显示版本 `0.2.13`、“包含的组件 共1个·1运行中”和“配置 通知器”入口。连接和请求数记录在该 JSON。
3. [04-notifier-settings.json](evidence/04-notifier-settings.json) 与 [04-notifier-settings.png](evidence/04-notifier-settings.png)：点击“配置 通知器”打开专属设置。可见“通知事件 / 通知频道 / 通知记录”、事件级路由与开关、参数上限、免打扰、放弃更改和保存。共记录 52 个可见控件；页面资源 68；控制台错误、未捕获异常、失败网络请求均 0。真实请求 `/api/dsh-notifier/config`、`/status`、`/history`、`/kinds`、`/diagnostics`、`/health` 均 200，`/events` 为 `text/event-stream` 200；同源认证 health 响应 200。该路径只有宿主注册与客户端模块共同工作才能呈现。

### rc.3：仅补 B 的缺失同项

为与 rc.4 对照，只在新 rc.3 环境中从零初始化、安装同哈希 B、增补官方 web-app 启动 bundle，然后一次进入相同的专属设置入口。未重放旧环境，未重复 A/B 安装拒绝矩阵。

[rc3-04-notifier-settings.json](evidence/rc3-04-notifier-settings.json) 与 [rc3-04-notifier-settings.png](evidence/rc3-04-notifier-settings.png)：官方 rc.3 宿主正常认证，页面显示通知事件/频道/记录、事件路由、开关、参数上限、免打扰、放弃更改/保存等同一类设置内容。共 73 个资源；控制台错误、未捕获异常、失败网络请求均 0。同源认证请求 `/api/dsh-notifier/config`、`/status`、`/history`、`/kinds`、`/diagnostics`、`/health` 均 200，`/events` SSE 200；health 为 `verdict: ok`、`platform: win32`。匿名 health 401 同样只是未认证。由同一官方探针命令返回退出码 0。

## 边界、复用证据与停止点

- 可复用旧结论：A/B 归档与 hash、A/B 的既有安装对照记录、rc.4 直接安装结果，以及 W1 原样候选与阻断结论；本轮只读核对与本轮重装没有改写它们。旧初版归档权限异常和受干扰批次继续不采纳。
- 本轮新增事实：rc.4 B 与 rc.3 B 各自的隔离官方安装成功、配置中唯一 Notifier 启用、运行宿主实际注册、客户端模块执行与可交互设置 UI。此前“仅 HTML/静态资源/仅安装”的证据边界已由本批新证据向前推进。
- 未测且不宣称：A 在本轮的新安装/加载；其他功能包；Plugins All；真实通知业务、系统权限与 toast/声音、SSE 通知投递、配置保存/开关行为/重启持久化；升级、降级、回退、冲突、重复宿主、未声明版本拒绝；任何发布或跨平台结论。W2 仍**未完成**；W2-A 完成。不得自动进入 W2-B/C、W3、Linux、NAS、WSL、Docker 或其他专项。
- `main` 最终只读核对为 `## main...origin/main` 且无工作树变更；未新建或修改产品工作树，未写正式源码、版本、锁或发行配置，未提交、推送、合并、发布或改线上 Issue。所有新增写入仅在本 RUN（测试脚本、临时隔离宿主/profile/缓存、归档副本与证据）。下一轮需用户明确授权；本轮停止。
