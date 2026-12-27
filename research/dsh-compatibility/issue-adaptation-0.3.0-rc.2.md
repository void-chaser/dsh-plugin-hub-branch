### 相关插件（包名，可选）

@wingsky-1/dsh-notifier

### 想解决什么问题

`@wingsky-1/dsh-notifier` 目前的发布清单把 10 个 `@deepseek-ai/dsh-*` peer 精确锁定在 `0.2.2-rc.5`，且没有 `engines.dsh`。DSH `0.3.0-rc.2`（当前 npm `latest`）的 app-boot 兼容判定会遍历所有 `@deepseek-ai/dsh*` peer（忽略 `peerDependenciesMeta.optional`），因此插件会在启动兼容检查阶段被判为 `incompatible-version`，无法在 0.3.0-rc.2 上加载。

用 DSH 0.3.0-rc.2 的 `@deepseek-ai/dsh-app-boot` 中 `evaluatePluginCompatibility` 对当前 `main`（`fb6383ad`）的 `packages/dsh-notifier/package.json` 做清单兼容检查（尚未实际挂载）：

- runtime `0.2.2-rc.5`：`COMPATIBLE=true`
- runtime `0.3.0-rc.2`：`COMPATIBLE=false`
- 返回 10 项未满足要求：`@deepseek-ai/dsh-agent`、`@deepseek-ai/dsh-host-webserver`、`@deepseek-ai/dsh-session`、`@deepseek-ai/dsh-session-title`、`@deepseek-ai/dsh-settings`、`@deepseek-ai/dsh-user-approval`、`@deepseek-ai/dsh-user-questions`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-locale`、`@deepseek-ai/dsh-client-ui-renderer`（要求的范围均为 `0.2.2-rc.5`）。

这些是发布清单上的兼容检查结果，不是真实 profile 挂载报错，也不是对已支持版本 0.2.2-rc.5 的回归报告。项目目前处于有限维护状态（#1121），是否继续跟进 0.3.0-rc.2 需要维护者决定。

### 期望的方案 / 行为

请维护者评估并决定是否将 `dsh-notifier` 的适配基线推进到 DSH `0.3.0-rc.2`。如果接受，建议先确认适配范围和回环访问策略，再按下面的清单拆分实现；以下只是评估范围，不是已经完成的适配方案。

1. 依赖与工具链锁步
   - `pnpm-workspace.yaml` 的 catalog 中有十余个 `@deepseek-ai/dsh-*` 条目锁在 `0.2.2-rc.5`，`@deepseek-ai/cordis` 锁在 `4.1.0`；0.3.0-rc.2 对应包为 `0.3.0-rc.2`，`cordis` 为 `4.2.0`。catalog 为全仓共享，需要维护者确认联动包范围和 `minimumReleaseAgeExclude` 同步范围。
   - 同步 `packages/dsh-notifier/package.json` 的 10 个 DSH peer 与 `cordis`。是否继续按 #1081 的约定精确锁定唯一目标版本，还是改范围，请维护者裁决；在没有 `engines.dsh` 时所有 DSH peer 都会参与宿主的兼容判定，不能只改其中几个。
   - 评估 React 18 到 19 的依赖与类型升级：0.3.0 客户端运行时为 React 19，当前 notifier 的 peer 和根 devDependencies 仍声明 React 18。
   - 验证环境使用满足宿主要求的 Node：DSH 0.2.3-alpha.1 起要求 Node 24.22.3/26.13.1。
2. 宿主认证与准入适配（需要先定安全策略）
   - 0.3.0-rc.2 的 `HostConnectionHandle` 已移除 `requestRejection`、`admitConnection`、`authorizeIndex`、`authenticatedUrl`，保留 `admit`、`connection.authentication` 等入口。`shared/host-utils.ts` 的 `liveConnectionAdmission` 目前通过动态探测读取 `connection.requestRejection`，升级后得到的是 undefined，非回环短请求会按现有逻辑 fail-closed 为 403；由于是鸭子类型探测，`tsc` 未必会在这一步报错。
   - 0.3.0 的 `WebServer.register` 支持 `auth?: WebAuthPolicy | selector`，默认 `required`；而 `packages/dsh-notifier/src/server/api/impl/route/index.ts` 当前注册路由时未设置 `auth`。因此需要维护者先确认「回环地址无凭据快路径」是否保留：
     - 方案 A：采用宿主统一认证（`auth: 'required'` 或等价配置），移除插件侧重复的短请求 admission；需要确认回环快路径、浏览器凭据行为、README 安全模型和相应测试的变化。
     - 方案 B：路由显式 `auth: 'anonymous'`，保留回环快路径，同时改用 0.3.0 的官方入口处理非回环请求与 `connection.admit` 长连接准入；需要确认 `requestRejection` 在 0.3.0 的官方替代方式。
   - `/events` 目前在 `packages/dsh-notifier/src/server/api/impl/stream/index.ts` 内调用 `remote.admitStream` 并绑定 PeerScope。若采用宿主统一认证，需要验证是否与宿主认证重复、非回环长连接是否仍能绑定 admitted Peer 并在断连/释放后停止广播和清理。
   - 任何涉及公共路由认证或安全语义的改动，按仓库流程需要在原 issue 评审并取得 `approved` 后再实现。
3. 客户端兼容检查
   - 确认 `settings.section` 的注册（`client/index.tsx` 中的 `injectSettingsTab`）在 0.3.0 插槽机制下仍正常渲染。
   - `LocaleNamespaceMap` 的 `import type` 与模块声明合并目前指向 `@deepseek-ai/dsh-client-ui-slots`；升级说明建议客户端使用 `/client` 入口，需按 0.3.0 实际 d.ts 验证并调整。
   - `src/client/style.css` 有 4 处直接子选择器（第 36、111、292、1094 行），0.2.3-alpha.2 起 Component Factory 的 DOM 包装可能影响匹配，需要视觉冒烟确认。
   - 在 React 19 下重新运行客户端类型检查和构建。
4. 验证与交付
   - 官方 `evaluatePluginCompatibility` 在 0.3.0-rc.2 下通过；
   - 用隔离 `DSH_HOME` 的临时 profile 加载本地构建产物（不修改用户 profile），验证启动加载、设置页渲染、通知投递、HTTP 路由与 `/events` SSE；
   - 按仓库 AGENTS 的安全测试要求覆盖：loopback 快路径、非回环 401/403/undefined fail-closed、方法错 405、非回环长流的 admitted Peer 生命周期；如认证策略变化，同步更新包 README 的「安全模型」和测试；
   - 在 issue 或 PR 中附上实际命令、DSH/Node 版本与结果。

### 补充说明 / 截图

**非目标**

- 不包含 #1143 的跨重启 SSE 回放、高水位状态对账，两者可以并行但不在本 issue 混做；
- 不包含设置页保存流程拆分（见 #1219）或 UI 原语重构；
- 不承诺支持 alpha 版本，也不承诺为多个 DSH 版本维护 peer 范围，除非维护者重新裁决；
- 不修改用户 profile，不代维护者发版。

**相关背景**

- #1202：上一轮适配 DSH 0.2.2-rc.5 的流程与验证步骤；
- #1081：peerDependencies 精确锁版策略的决定；
- #1121：项目转入有限维护；
- #1143：SSE 重启后回放缺口（与本适配独立）；
- #769：客户端半区结构重构；设置保存拆分见 #1219，与本适配独立评审。

**证据与环境**

- 清单检查输入：`main` 分支 `fb6383ad` 的 `packages/dsh-notifier/package.json`，使用 DSH `0.3.0-rc.2` 安装包内的 `@deepseek-ai/dsh-app-boot`；
- 版本锁：`pnpm-workspace.yaml` 的 catalog 与 `minimumReleaseAgeExclude` 当前均以 `0.2.2-rc.5` 为基线；
- 如果维护者确认适配方向，我可以按评审后的范围继续提交 PR；在获得确认前不改动仓库基线。