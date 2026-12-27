# Windows W3-A：官方聚合安装布局与 Verify 实际激活复核

## 1. 结论与建议

**布局与已测激活前置条件通过，建议主控将布局判断记为通过；可进入 W3-B 的决策条件已满足，但本轮不启动 W3-B。** 这里只针对 Windows 原生、隔离环境、官方宿主默认生成布局的已测范围，不表示正式支持 rc.4、完整业务回归、门禁全绿、合并或发布放行。

- rc.4 官方 Desktop 内捆的 rc.4 与工作区独立安装的 rc.3，均由各自官方 `dsh plugin --profile compat add` 真实安装 W2-D 唯一聚合归档，exit 0。
- 两版官方 `initProfile` 自己写出 `nodeLinker: hoisted`、`autoInstallPeers: false`。本轮安装器没有写入或覆盖这两个值；实际 `pnpm config get` 与安装后 `.modules.yaml` 也分别读回 `"hoisted"` 与 `false`。
- 五个 `@wingsky-1/*` 真实目录直接位于隔离 profile 的 `node_modules` 顶层；没有聚合嵌套目录或 `.pnpm` 虚拟 store 转发。五个安装目录与 W2-D 归档逐成员逐字节一致，pnpm lock 的 SHA-512 integrity 与归档重算值一致。
- 按实际 profile 的 `baseUrl`、profile manifest、聚合包位置三路解析，均命中本槽顶层安装；`bundledSkillDir` 表达式命中安装内 `skills/dsh-verify-isolated/SKILL.md`。该文件既存在，也与归档成员同哈希。
- 两版均通过官方 `runCli()` 启动真实隔离宿主，并完成初次启动与重启后取证。四次真实认证 `/api/skills/list` 均 HTTP 200：共 6 个 Skill，`dsh-verify-isolated` 恰一次，返回路径、包内实际路径与归档哈希一致。这不再依赖 W2-D 脚本显式强制 hoisted。

本轮没有修改产品源码、正式清单、版本、catalog、peer、锁、官方宿主、旧候选或历史证据，也没有重打包。W2-D 的修复原因、补丁与受控验收仍请见 [W2-D 报告](../w8w2d-20261220-151500/README.md)。

## 2. 隔离边界、运行时与输入来源

| 版本 | 实际官方安装与入口 | 运行该版本官方 CLI 的运行时 | 验收槽 |
|---|---|---|---|
| rc.3 | 工作区独立官方安装 `research/rc3/node_modules/@deepseek-ai/dsh`；版本 `0.3.0-rc.3`，入口 `lib/bin.js` | DSH 自带的 Node `24.22.3` 直接执行；同套自带 pnpm `11.28.5` | `hosts/rc3-official-default-01` |
| rc.4 | 本机 Desktop 的 `DeepSeek Harness.exe` 内 `resources/app.asar/dsh/node_modules/@deepseek-ai/dsh`；版本 `0.3.0-rc.4`，入口同为 `lib/bin.js` | Official Desktop，Electron `44.11.5`，Node `24.22.3`，`ELECTRON_RUN_AS_NODE` 运行同一官方 CLI；同套自带 pnpm `11.28.5` | `hosts/rc4-official-default-02` |

路径、清单摘要、入口摘要及工具链摘要见 [rc.3 运行时](audit/runtime-rc3.json)、[rc.4 运行时](audit/runtime-rc4.json) 和 [输入审计](audit/inputs.json)。两者入口 `lib/bin.js` 均为 1182 字节，SHA-256 `d35e3bd512c438ff509e4b0d0a39fc63d07076d340ea9d6a2a848c3a7c7e74ce`；但包清单版本与摘要不同，分别取用各自官方运行时。

**安装包输入只来自 W2-D 的 `w8w2d-20261220-151500/artifacts/group-B-w2d`：**

| 包 | 字节 | SHA-256 |
|---|---:|---|
| `@wingsky-1/dsh-mcp-manager@0.2.13` | 326132 | `c77edbefda52b81ce474ee02de64e1bb45f189f3025aa4441b5a367ec34b134d` |
| `@wingsky-1/dsh-notifier@0.2.13` | 405743 | `d78701b47b1b85ee9e88c568f281f27864707d5d4b4a12668c87341fe2211ffe` |
| `@wingsky-1/dsh-provider-usage@0.2.13` | 419465 | `83e4d3d8dfef7b49cb4abe15d8eb398027f47e8f0489f5fc0db349d64de2a160` |
| `@wingsky-1/dsh-verify-isolated@0.2.13` | 98996 | `839a210098a5edf65850ae0a3e9c0aef644993572fd8b8f58a7842a242613ad5` |
| `@wingsky-1/dsh-plugins-all@0.2.13` | 7007 | `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d` |

四个功能包哈希与 W2-B/C 实验 B 的角色记录匹配；聚合包仅此唯一主哈希。旧聚合包及 W2-D 仅用于证明可重打包的次要控制件（哈希不同源于 pnpm manifest 依赖键序）均未安装，`repackControlUsed=false`。W2-D 补丁仍为 36469 字节，SHA-256 `8cb6c3460e55894a6aac75d3409f0e4c3cd91a94e35f387a73734488679b3766`。这些是本地受控实验归档，不是从公共 registry 下载的发行物。

## 3. 官方默认布局：源码证据与本轮注入边界

两版官方 `dsh-app-boot/lib/index.js` 均为 251546 字节，SHA-256 `97f6fdd5beb6eaa9765ed113c090ce3385f23e0891748ea167237cd9799efbfe`，其 `PROFILE_PNPM_WORKSPACE` 明确包含：

```yaml
nodeLinker: hoisted
autoInstallPeers: false
```

`initProfile` 在 `pnpm-workspace.yaml` 不存在时写出该文本，已有文件不覆盖。两版官方 `dsh-plugin-manager/lib/types/operations.js` 均为 38382 字节，SHA-256 `323d4425…6b545`；`runProfilePnpm` 合并父环境与 `options.env`，不覆写布局，`runPluginCommand` 首次调用先走 `initProfile`。原始只读摘录见 [rc.3 证据](audit/rc3-source-evidence.json) 与 [rc.4 证据](audit/rc4-source-evidence.json)。

因此 [安装脚本](scripts/w3a-install.cjs) 只做三件事：隔离全部用户目录与缓存；调用官方 `runCli()`；在官方生成的 workspace 文件后追加五条指向上述归档的 pnpm `overrides`。它不设置 `nodeLinker` 或 `autoInstallPeers`，清除了继承的布局/DSH/npm/pnpm 配置环境变量。生成的 `pnpm-workspace.yaml` 在追加 overrides 前两版同为 `ae7c5b68…98aba`，追加后同为 `391694e4…1e957`；实际 `pnpm config get overrides` 列回五条本地归档，`hoistPattern` 与 `shamefullyHoist` 为空。日志保留两版各自的 `initExit=0`、`installExit=0`、`signal=null`、`error=null`。

这一步刻意不同于 W2-D 的显式 hoisted 控制：本轮的 hoisted 来源是官方宿主模板，本地 overrides 只为离线绑定实验归档。

## 4. 两版安装、依赖布局与完整性

| 版本 | 官方初始化 / 安装 | 用时 | 生效布局 | 锁文件 SHA-256 |
|---|---|---:|---|---|
| rc.4 | exit 0 / 0 | 1324 ms | `nodeLinker=hoisted`，`autoInstallPeers="false"`，pnpm `11.28.5` | `2c0c1755293eb6724537258635d341f86231a9e1b820296b36b1e42f27b87526` |
| rc.3 | exit 0 / 0 | 1828 ms | `nodeLinker=hoisted`，`autoInstallPeers="false"`，pnpm `11.28.5` | 同上 |

原始安装结果：[rc.4](hosts/rc4-official-default-02/install-result.json)、[rc.3](hosts/rc3-official-default-01/install-result.json)。两版均生成 lockfileVersion 9.0 的锁文件；`.modules.yaml` 记录相同布局。两版均无 `node_modules/.pnpm` 下虚拟包目录，只有锁元数据文件，实际安装位置是 profile 顶层：

| 已装包 | 真实顶层目录 | 归档成员数 | 安装目录摘要（规范/权限归一后） |
|---|---|---:|---|
| mcp-manager | `node_modules/@wingsky-1/dsh-mcp-manager` | 141 | `d664089c00248a0e956a2e7eb87dd17e4927fff2d4715a635af3e74c2527bed6` |
| notifier | `node_modules/@wingsky-1/dsh-notifier` | 172 | `7474df1f1917966b11ffc8decf1a59c1f93bdaec65371731171ae9e4080baf78` |
| provider-usage | `node_modules/@wingsky-1/dsh-provider-usage` | 138 | `4a284e8a9a853a14bf5685c5d4b7973806804e778c059951b719ac9b45d97860` |
| verify-isolated | `node_modules/@wingsky-1/dsh-verify-isolated` | 35 | `e5402adb58da4a81224168751f7c01b7ab1fe61df7830356d5fc3cf65cfaf4f6` |
| plugins-all | `node_modules/@wingsky-1/dsh-plugins-all` | 8 | `5acb225c712da20bdcf3a5155fd1b077ec5c699b287f604f3b5c16e0b1608ab4` |

完整性审计不是只看目录名：[rc.4 审计记录](audit/layout-integrity-rc4-official-default-02.json)、[rc.3 审计记录](audit/layout-integrity-rc3-official-default-01.json) 均 `assertions: passed`，脚本 exit 0。对每版每包核对了：顶层位置真实存在且非符号链接；tarball 归档摘要和全部成员与锁文件的 `resolution.integrity`、安装目录逐项比较；没有缺失、额外或内容不同的成员。安装来源全部落回唯一 W2-D 归档，不存在旧包、工作树或历史槽的交叉命中。notifier 与 verify 的完整 `sha512-…` integrity 也存在审计记录中并与归档重算完全相等，不是仅信任锁文件字段。

## 5. 实际 `baseUrl`、包解析与 Skill 路径

[rc.4 解析记录](audit/resolution-rc4-official-default-02.json) 与 [rc.3 解析记录](audit/resolution-rc3-official-default-01.json) 均 `assertions: passed`，探针 exit 0。两版读取到的根分别为：

- rc.4：`file:///WORKSPACE/dsh-plugin-hub/research/dsh-compatibility/round-8/windows/w8w3a-20261220-154949/hosts/rc4-official-default-02/home/dsh/profiles/compat/`
- rc.3：`file:///WORKSPACE/dsh-plugin-hub/research/dsh-compatibility/round-8/windows/w8w3a-20261220-154949/hosts/rc3-official-default-01/home/dsh/profiles/compat/`

从实际 `baseUrl` 的 `createRequire`、profile manifest、聚合包 `package.json` 位置分别解析五个子包，三路在两版均落到对应槽的顶层真实 `node_modules/@wingsky-1/.../package.json`。按 `baseUrl` 解析 Verify 后读取其 `cordis.patch.yml` 并求值，得到指向本槽的 `skills/dsh-verify-isolated/SKILL.md`；该文件 SHA-256 为 `5ac43bd51f84a1e1f522c0d015cea29dc2dcb972cb6e26b656c423c3c4578ab1`，与归档内成员相同，目录内仅此一个 Skill 项。

实测还有一条重要边界：Verify 仍声明 peer `@deepseek-ai/dsh-skill-filesystem`，但本轮默认安装没有安装该 peer；从 Verify 自己位置解析它得到 `MODULE_NOT_FOUND`，profile 顶层与 `.pnpm/node_modules` 也没有它。与此同时，以 profile `baseUrl` 解析 Verify 成功，官方宿主仍把 Skill 唯一注册出来。因此本轮通过的是“官方默认安装的已解析路径与激活行为”，不是“Verify 自己向上解析 peer 成功”，也不代表所有 peer 缺失场景都安全。

## 6. 真实宿主初次启动与重启激活

两版分别由官方 `runCli()` 在全新隔离 home 启动真实宿主，探针仅新建自己的隔离 Edge 会话并经官方页面认证；关闭由探针向自己启动的宿主和 Edge 发 SIGTERM，不作为产品退出码。初次和重启使用相同已安装目录，重启前只终止进程，不重装、不改依赖。

| 场景 | 真实宿主版本 / 监听端口 | `/api/skills/list` | Verify 注册计数 | 非预期异常 / 网络失败 |
|---|---|---|---|---:|
| rc.4 初次 | `0.3.0-rc.4` / 13242 | HTTP 200，已解析，6 项 | 1 | 0 / 0 |
| rc.4 重启 | `0.3.0-rc.4` / 10373 | HTTP 200，已解析，6 项 | 1 | 0 / 0 |
| rc.3 初次 | `0.3.0-rc.3` / 1825 | HTTP 200，已解析，6 项 | 1 | 0 / 0 |
| rc.3 重启 | `0.3.0-rc.3` / 2156 | HTTP 200，已解析，6 项 | 1 | 0 / 0 |

四次均实际捕获认证请求，返回的是官方 `POST /api/skills/list` 结果（HTTP 200、JSON、2836 字节），不是直接读文件或合成响应。列表共六项：`computer-use`、`diagnose-windows-sandbox-acl`、`dsh-doc`、`dsh-upgrade-plugin`、`dsh-verify-isolated`、`office`；Verify 项 `modelInvocable=true`，路径在对应槽的实际安装目录，文件哈希与上述归档成员相同。返回路径、独立表达式求值、realpath 和归档成员四路一致。

证据原件（每次均含页面、控制台、网络、认证 health/config，以及脱敏宿主输出）：

- rc.4：[初次](hosts/rc4-official-default-02/evidence/01-initial.json) / [重启](hosts/rc4-official-default-02/evidence/02-restart.json)；[初次截图](hosts/rc4-official-default-02/evidence/01-initial.png) / [重启截图](hosts/rc4-official-default-02/evidence/02-restart.png)。
- rc.3：[初次](hosts/rc3-official-default-01/evidence/01-initial.json) / [重启](hosts/rc3-official-default-01/evidence/02-restart.json)；[初次截图](hosts/rc3-official-default-01/evidence/01-initial.png) / [重启截图](hosts/rc3-official-default-01/evidence/02-restart.png)。

**隔离 Web 前提须披露：** 官方 `plugin add` 生成的自定义隔离 profile 只列 `dsh-base` 与聚合候选，直接启动时没有 Web 服务 bundle。沿用 W2-D 既有验收方式，准备脚本只在隔离 profile 的 `dsh.profile.bundles` 中增加宿主安装内已有的官方 `@deepseek-ai/dsh-web-app`，不改依赖、锁、任何归档或真实用户 profile；原始快照保留。变更前后摘要分别为 `281f6271…fc4471f7`、`ea41021d…ff22a8`，详见 [rc.4 变更](hosts/rc4-official-default-02/evidence/profile-webapp-bundle-change.json) 与 [rc.3 变更](hosts/rc3-official-default-01/evidence/profile-webapp-bundle-change.json)。这证明的是宿主加官方 Web bundle 后的已测链，不是普通用户既有 profile 的原样测量。

### 其余三个插件的已有激活信号

| 插件 | 四次取证中实际观察到 | 未外推 |
|---|---|---|
| Notifier | 认证 `/health` HTTP 200、`ok=true`、`plugin=dsh-notifier`、`verdict=ok`；`/config` HTTP 200、`ok=true`；`/events` 有 200 请求 | 未发真实通知、审批、系统 toast/声音、模型调用或保存设置 |
| MCP Manager | 页面 DOM/可访问性均出现唯一 `MCP 管理器` 控件；`/api/dsh-mcp/{config,events,session,servers}` 有 200 请求 | 只有既有 `mainView` 缺失 warning，未点开或执行 MCP 管理/导入操作 |
| Provider Usage | 页面出现唯一 `用量统计` 控件，文字 `无数据`，title 为预期无凭据提示 `no-api-key · 提供商未识别`；`/api/dsh-usage/{stats,ui-config}` 有 200 请求 | 未配置凭据，未验证真实统计、模型切换或完整 UI 交互 |

四次 `notifier`/插件数据请求均为 HTTP 200 状态分布：rc.4 初次 67、重启 66；rc.3 初次 67、重启 65，`netFailures=0`。`exceptions=0`；控制台各只有一条既有 MCP warning：“读不到当前会话（官方 sessions.list 快照无 mainView 行）：项目级 MCP 暂不绑定。未知不等于无项目，故不向宿主发送清空。” 截图可见官方首次启动的“预览版说明”提示层；探针未点击或关闭它，也没有执行完整 UI 交互。因此本报告将三插件列为“已有激活信号保持”，不称视觉或业务全回归。

## 7. 命令与完整退出码

实际工具为 Windows PowerShell 调用上述自带 Node `24.22.3`；脚本和脱敏日志都在本 RUN。正式取证共 16 个成功步骤，观察到的退出码全为 0，逐条机器可读记录在 [退出码归档](audit/exit-codes.json)。其中 `a0`、`a1`、`b1-install` 的包装器另落了原始 `.exit` 文件；其余退出码来自实际工具返回并明确转录到归档，没有伪造成包装器输出。

| 步骤 | 命令（均在本 RUN 执行） | exit code | 证据 |
|---|---|---:|---|
| a0 | `node scripts/w3a-verify-inputs.cjs` | 0 | [输入审计](audit/inputs.json) |
| a1 | `node scripts/w3a-runtime-probe.cjs`（分别 rc.4、rc.3）；`node scripts/w3a-rc4-source-probe.cjs`（rc.3 源码） | 0、0、0 | [rc.4 运行时](audit/runtime-rc4.json)、[rc.3 运行时](audit/runtime-rc3.json)、[rc.3 源码](audit/rc3-source-evidence.json)；rc.4 源码只读记录另见 [rc.4 源码](audit/rc4-source-evidence.json) |
| b1 rc.4 | 设置 `$env:W3A_SLOT='rc4-official-default-02'`、`$env:W3A_HOST_KIND='rc4'`、`$env:W3A_LAYOUT='official-default'`，执行 `node scripts/w3a-install.cjs`；随后 `node scripts/w3a-integrity-audit.cjs` | 0、0 | [安装](hosts/rc4-official-default-02/install-result.json)、[完整性](audit/layout-integrity-rc4-official-default-02.json) |
| b2 rc.4 | 同槽，`node scripts/w3a-resolve-probe.cjs` | 0 | [解析](audit/resolution-rc4-official-default-02.json) |
| b3 rc.4 | 同槽，`node scripts/w3a-prepare-webapp.cjs` | 0 | [隔离 Web bundle 记录](hosts/rc4-official-default-02/evidence/profile-webapp-bundle-change.json) |
| b4/b5 rc.4 | 同槽，分别设置 `$env:W3A_LABEL='01-initial'` 后 `'02-restart'`，各执行 `node scripts/w3a-probe.cjs` | 0、0 | [初次](hosts/rc4-official-default-02/evidence/01-initial.json)、[重启](hosts/rc4-official-default-02/evidence/02-restart.json) |
| b6 rc.3 | 设置 `$env:W3A_SLOT='rc3-official-default-01'`、`$env:W3A_HOST_KIND='rc3'`、`$env:W3A_LAYOUT='official-default'`，执行 `node scripts/w3a-install.cjs`；随后 `node scripts/w3a-integrity-audit.cjs` | 0、0 | [安装](hosts/rc3-official-default-01/install-result.json)、[完整性](audit/layout-integrity-rc3-official-default-01.json) |
| b7–b9 rc.3 | 同槽依次 `node scripts/w3a-resolve-probe.cjs`、`node scripts/w3a-prepare-webapp.cjs` | 0、0 | [解析](audit/resolution-rc3-official-default-01.json)、[隔离 Web bundle 记录](hosts/rc3-official-default-01/evidence/profile-webapp-bundle-change.json) |
| b10/b11 rc.3 | 同槽，分别设置 `$env:W3A_LABEL='01-initial'` 后 `'02-restart'`，各执行 `node scripts/w3a-probe.cjs` | 0、0 | [初次](hosts/rc3-official-default-01/evidence/01-initial.json)、[重启](hosts/rc3-official-default-01/evidence/02-restart.json) |

早期 `rc4-official-default-01` 槽的失败是探针包装漏传安装目标导致的 harness TypeError，不是产品或官方安装判红；该槽保留诊断，不纳入验收，正式 rc.4 证据取 `rc4-official-default-02`。本轮未运行或宣称通过全量门禁、lint、typecheck、build、pack:check、重打包、业务测试套件或官方兼容拒绝矩阵；W2-D 已通过的相应结果继续专属于 W2-D 证据，不能移作本轮通过项。

## 8. 未测事项、剩余风险与下一步

1. **范围外未测：** Linux/WSL/Docker/NAS、其他操作系统、真实公共 registry 分发、正式版本升级/卸载/部分安装/冲突依赖/离线重装、Node 或 pnpm 的其他版本、非 hoisted 用户自定义布局均未测。两版只证明当前精确版本和隔离受控输入。
2. **普通默认用户 profile：** 本轮按 W3-A 在新建隔离 home 测量；为启动 Web，隔离自定义 profile 还增补了官方预装 `dsh-web-app`。没有读取、写入或用本轮脚本验证普通用户长期使用、已有第三方插件、全局配置、凭据、代理或真实数据的 profile，因而不能保证所有默认用户均相同。后续若需该结论，须另行授权采用不接触真实数据的隔离复现或用户提供的脱敏布局证据。
3. **验证深度：** 证明了真实注册及三插件已有加载/接口信号，不证明 Verify 的隔离验证工作流实际可执行，也不证明 Notifier 投递/声音/审批、MCP 管理面交互、Usage 真实统计或三插件互相无 UI 冲突。预览提示层仍显示，本轮没有完整人工交互验收。
4. **依赖模型：** Verify 的 skill-filesystem peer 实际未安装时不满足其自身向上解析；本轮全靠官方宿主成功加载并注册。不能把该结果外推为任意缺 peer 安装安全，也不能据此建议在正式清单删除 peer。官方自身默认 hoisted 与缺 peer 的组合行为在宿主新 rc 可能改变，发布前仍需针对目标版本复验。
5. **证据边界与发布：** W3-A 未改源码/候选，故未新跑回归套件；已有 Windows 门禁红灯、原发布风险与 Linux 未验证保持。四功能包仍是 W2-B/C 受控实验 B，双 RC engines 声明不是正式支持；正式源码仍锁 rc.3，合并、Beta、稳定版仍 NO-GO。

**W3-B 建议：** 就本问题而言，官方默认布局下依赖可见性、`baseUrl`/Verify 路径及两版初启/重启唯一注册的前置疑问已经得到正向实测，不需要因不确定性重做受控 hoisted 对照。当前交接档未给出 W3-B 的具体范围或授权；建议主控先明确其验收边界，再决定是否及何时启动，Priority 可放在普通用户真实来源/布局与必要业务级复核，而不是重复已过的受控安装。本轮到此停止。

## 9. 保护、清理与归档

- 开始时与收尾时 `main` 均 `HEAD=952447f9eda5ad6f388d12484fc1238dfe413d06`、分支 `main`、工作区干净；W2-D 工作树 `worktrees/w8-w2d-20261220-150951` 保持同 HEAD、56 个已修改条目 + 11 个未跟踪条目，共 67 项，未清理、重置或提交。正式源码、所有旧树和旧证据未动。
- 本轮只新建本 RUN 下隔离脚本/槽/日志/审计/报告，并更新外部 `handoff/README.md` 的本地交接记录；未提交、推送、合并、改 Issue 或发布。`handoff/README.md` 为工作空间共享记录，不在任何候选提交内。
- 交付收尾核对记录的四组验收端口均无监听，四个记录的宿主/Edge PID 均不存在；没有本批长驻目标或子 Agent。各槽的 `home`、`browser`、下载缓存属于隔离运行材料，不与正式 profile 混用；归档校验清单覆盖报告、审计、日志、脚本及正式证据，不把可再生缓存当候选交付。
- 退出码机器记录见 [exit-codes.json](audit/exit-codes.json)。W3-A 报告与证据文件的 SHA-256 清单及最终保护核对见 [SHA256SUMS.txt](SHA256SUMS.txt)；本文件写入后再生成并回读该清单，以免把自摘要写入自身。摘要仅证明本次归档未被意外改动，不替代主控独立复核。
