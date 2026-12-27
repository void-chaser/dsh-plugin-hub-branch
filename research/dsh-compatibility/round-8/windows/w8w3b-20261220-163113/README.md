# Windows W3-B：MCP 工具可见性、权限控制与工作区归属专项验证报告

- 批次：`w8w3b-20261220-163113`（仅 Windows 原生、单 Agent 串行、纯取证与风险评估；未修改任何产品源码、正式清单、锁文件、官方宿主或冻结候选）
- 基线与输入：只读复用 `w8w2d-20261220-151500/artifacts/group-B-w2d/` 五包与 `group-B-w2d.sha256.txt`；`main` 保持 `952447f9eda5ad6f388d12484fc1238dfe413d06` 干净，`worktrees/w8-w2d-20261220-150951` 保留 67 项只读未动。

---

## 0. 核心裁决汇总

| 调查对象 | 裁决结论 | 证据等级 |
|---|---|---|
| **BUG-MCP-01（原始 `mcp__*` 工具暴露与直呼泄漏）** | **已复现（概率触发条件已定位并通过双 RC 单变量对照证实）**。常规随机挂载的 4 个隔离槽（116 次模型请求）均 `mcp__=0`；但当 `defaultServerIdFactory()`（9 字节 `base64url` 随机 12 字符）生成**以 `_` 结尾**（概率 `1/64`，R4 实测 ID `oC9T1AVzO3E_`）或内部含 `__` 的 ID 时，冻结 `dsh-mcp-manager` 的 `idOf()` 与 `splitRegisteredName()` 均按首个 `__`（`indexOf("__")`）切分，截取前 11 字符 `oC9T1AVzO3E`，导致 `mw.ownsServerId(...)` 恒返回 `false`。在双 RC 单变量对照中，`oC9T1AVzO3E_` 均导致 5 个原始工具直接出现在模型 `tools[]`（41→46）、允许直呼执行、**且在 `tool-disable` 禁用 `echo` 后仍可通过直呼绕过禁用执行**。 | **高**：真实 DSH rc.3 / rc.4 宿主 + 真实 Edge CDP + 回环 mock 模型 + 真实 stdio 合成工具执行计数（单变量对照槽仅在测试包装层固定 `randomBytes(9)` 返回 R4 同款 ID，未修改任何产品/宿主/归档文件）。 |
| **禁用 / 重启用裁决（常规非下划线 ID）** | **通过（条件成立）**。在 4 个常规槽的 `ws_mcp_call` 路径下，禁用后执行计数增量 `0`（同服务器兄弟工具 `where` 仍增量 `1`），重启宿主并新建会话后仍被阻止（`0`），跨工作区禁用返回 `400`，重新启用后执行增量恢复为 `1`。但在上述 `_` 尾随 ID 条件下，直呼路径可绕过 `tool-disable`。 | **高**：双 RC 单包 + 聚合真实宿主、持久化重启及 stdio 计数。 |
| **工作区切换与归属（`A→B→A` + 重启）** | **通过**。UI 真实点击工作区 `A→B→A` 后，`/api/dsh-mcp/servers` 与 `ws_mcp_list` 仅返回当前工作区项目级 + `@global`（全局不丢、跨项目不串台）；在 B 会话调用 `@<projA>/ui-proj-a` 被路由一致性校验拒绝，A 子进程计数增量 `0`；重启宿主后工作区根与连接恢复。 | **高**：双 RC 单包 + 聚合真实 UI 切换与重启。 |
| **`mainView` 快照警告** | **与 BUG-MCP-01 根因无关；属冷加载/刷新首帧预期竞态告警**。在全部 4 个常规槽的 20 次重载窗口中，仅冷加载/刷新首帧各稳定出现 `1` 条（`5/5` 重载各 `1` 条），随后 onboarding 消除、快速接入、以及 `A→B→A` UI 切换期间均为 `0` 条；一旦会话行被 `mainView` 持有即恢复绑定，未发现持续失联或清空项目绑定。 | **高**：4 槽 × 10 阶段浏览器控制台时序采集。 |
| **双 RC 聚合浮窗遮挡（历史 BUG-MCP-02 回归观察）** | **仍在双 RC 聚合包复现**。`rc3-single` / `rc4-single` 未安装 `dsh-provider-usage`，MCP 按钮未被遮挡；`rc3-all` / `rc4-all` 空白会话 `elementFromPoint` 均命中 `用量统计` 胶囊（`floatOccluded: true`）。 | **高**：双 RC 浏览器实测。 |
| **是否具备进入 W3-C 条件** | **在修闭 BUG-MCP-01（并复核直呼 + 工具禁用一致性）前，不建议直接宣布 MCP 安全边界通过或进入依赖该安全前提的发行阶段；W3-C 若为已立项的非阻塞专项/文档与后续验证，需由主控在评估本 HIGH 缺陷处置后另行裁决授权。** | — |

---

## 1. 第四轮与第五轮历史条件差异分析

| 对比维度 | 第四轮 `subagents/mcp`（`r4-20261217-221006`） | 第四轮 `lead`（`mclone` / `B`） | 第五轮 `host-probe`（`r5-20261218-003247`） | 本轮 W3-B 实测对照（`w8w3b-20261220-163113`） |
|---|---|---|---|---|
| 宿主与运行时 | `0.3.0-rc.3`、Node `v26.15.0` | 同左 | `0.3.0-rc.3`、Node `v26.15.0` | `0.3.0-rc.3`（Node `24.22.3`）与 `0.3.0-rc.4`（Electron `44.11.5` / Node `24.22.3`），pnpm `11.28.5` |
| 安装方式 | `--from-default-profile web` + `npm install` 四单包（不含 `dsh-plugins-all`） | `B` 装聚合（本地 registry） | `--from-default-profile web` + `npm install` 四单包 | 严格按官方 `runCli()` 初始化默认 `hoisted` 布局 + 本地受控 `overrides`，单包 `single-mcp` 与聚合 `all` 分槽隔离不混装 |
| 服务器与原序 | 预置 `workspace.json` (P/W)；UI 快速接入 `ui-proj-1`（中文空格 `svc 中文 空格`）→ 重启 → `setSession(P)` → `s08` API 加 7 台 → `s10` `ws_mcp_list` → `s11a` → `s12` 直呼 | `mclone` 复制 `mcp` 磁盘配置并启动**新宿主进程**；`B` 为新装聚合 | 空 `cwd`，API 加 1 台 `hp-echo-1`（`svc-plain`）→ 重启 → API `POST /session`（未真正切换 UI 会话）→ 13 状态 26 样本 | 完整恢复 R4 原序（预置 A/B 工作区 + 中文空格 UI 创建 + 重启 + 多服务器 + 多轮对话 + 禁用/重启/重启用 + UI `A→B→A` 切换 + 重启） |
| BUG-MCP-01 表现 | 7 台中**仅 `ui-proj-1`**（5/35 MCP 工具）泄漏且贯穿 `s10`/`s11a`/`s12`/`s16`/`s17`/`s19` 全程（含 W/P 新建会话），直呼 `mcp__oC9T1AVzO3E___echo` 执行成功 | `0` 泄漏（新进程重新生成了随机 ID） | `0` 泄漏（1 台服务器新随机 ID，未尝试直呼也未测真实 UI 切换） | 4 个常规槽 116 次请求均 `0` 泄漏；单变量对照固定 `oC9T1AVzO3E_` 后在 **rc.3 与 rc.4 均 100% 复现** |
| **根本条件差异判定** | R4 重启后的 `ui-proj-1` 恰巧抽中 12 字符随机 ID `oC9T1AVzO3E_`（9 字节 `base64url`，以 `_` 结尾，概率 `1/64`） | 新进程分配新随机 ID，未命中 `_` 尾缀或 `__` | 仅 1 台服务器且新进程分配普通 ID，未命中概率边界 | 原安装与原 UI 操作顺序本身不必然触发，真正开关变量是 **`serverId` 的末尾 `_` / 内含 `__` 字符形态** |

> 关键结论：第五轮未复现并非因为 R4→R5 之间存在修复（两轮共用同一补丁基线，本轮 W2-D 冻结包的 `dsh-mcp-manager` `lib/index.js` SHA-256 亦同为 `BBC0A9EFF933B1F58CA83B488456E2A069CF9A79DDA2374A810A85AF4D4F6571`），而是受限于 ID 随机概率（约 `1.8%/台`）与缺少原形鉴别。

---

## 2. 本轮候选、宿主及实验环境核验结果

1. **输入完整性（exit 0）**：[audit/inputs.json](audit/inputs.json) 验证 `w8w2d-20261220-151500/artifacts/group-B-w2d/` 五包大小与 SHA-256 全部吻合：
   - `@wingsky-1/dsh-mcp-manager@0.2.13`：326,132 B，`c77edbefda52b81ce474ee02de64e1bb45f189f3025aa4441b5a367ec34b134d`
   - `@wingsky-1/dsh-plugins-all@0.2.13`：7,007 B，`af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d`
   - 其余三包（`notifier`、`provider-usage`、`verify-isolated`）同 W2-D / W3-A 冻结哈希，未重新构建或重打包。
2. **宿主与包管理器版本**：
   - `rc.3`：`WORKSPACE/dsh-plugin-hub\research\rc3\node_modules\@deepseek-ai\dsh`（`0.3.0-rc.3`），DSH 自带 Node `v24.22.3` + pnpm `11.28.5`。
   - `rc.4`：`D:\Apps\Deepseek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh`（`0.3.0-rc.4`），Official Desktop Electron `44.11.5`（`ELECTRON_RUN_AS_NODE=1`）+ Node `v24.22.3` + pnpm `11.28.5`。
3. **隔离与无外部模型回退保证**：
   - 7 个独立槽各自拥有独立 `HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`DSH_HOME`/`DSH_AGENTS_HOME`/`DSH_PROFILE_DIR`/临时缓存/浏览器用户目录与动态回环端口；Edge 启动附加 `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`。
   - 每个槽均按 W3-A 模式仅在隔离 `profile/package.json` 增补官方预装 `@deepseek-ai/dsh-web-app` 以启动 Web UI，并在隔离 `profile/cordis.patch.yml` 注入回环 `w3bmock`（`127.0.0.1:<port>/v1`）。`--dump-config` 校验确认 `w3bmock` 与 `dsh-mcp-manager` 已加载，且无任何外部模型服务地址或真实用户凭据。
   - 全部 7 个槽安装后的 `@wingsky-1/dsh-mcp-manager/lib/index.js` SHA-256 均一致为 `BBC0A9EFF933B1F58CA83B488456E2A069CF9A79DDA2374A810A85AF4D4F6571`（与 R4 报告指纹相同）；`single-mcp` 槽仅装 1 个 `@wingsky-1` 包，`all` 槽安装全部 5 个 `@wingsky-1` 包，无混装。

---

## 3. 双 RC 实际工具可见性矩阵

### 3.1 常规随机 ID 隔离槽（4 槽 × 29 次请求 = 116 次模型请求）

| 槽位 | 宿主 / 模式 | 宿主内 `/health` (服务器/内部工具) | 模型请求总数 | 模型 `tools[]` 总数 | `ws_mcp_*` | `mcp__*` 可见数 | 系统提示 `tools:sdk` `mcp__` 声明数 | 空白页浮窗遮挡 (`elementFromPoint`) |
|---|---|---:|---:|---:|---|---:|---:|---|
| `rc3-single` | `0.3.0-rc.3` 单包 | 3 台 / 15 工具 | 29 | 41 | 4 (`call/detail/list/search`) | **0** | **0** | `false` (`MCP 管理器`) |
| `rc3-all` | `0.3.0-rc.3` 聚合 | 3 台 / 15 工具 | 29 | 41 | 4 (`call/detail/list/search`) | **0** | **0** | `true` (`用量统计` 遮挡) |
| `rc4-single` | `0.3.0-rc.4` 单包 | 3 台 / 15 工具 | 29 | 41 | 4 (`call/detail/list/search`) | **0** | **0** | `false` (`MCP 管理器`) |
| `rc4-all` | `0.3.0-rc.4` 聚合 | 3 台 / 15 工具 | 29 | 41 | 4 (`call/detail/list/search`) | **0** | **0** | `true` (`用量统计` 遮挡) |

> 说明：上表清晰区分了**内部注册表**（3 台服务器共 15 个内部工具在宿主注册）、**模型实际收到的工具列表**（41 个工具中含 4 个 `ws_mcp_*`、0 个 `mcp__*`）以及**系统提示声明段**（0 个 `mcp__` 泄漏声明）。

### 3.2 单变量对照矩阵（仅变更首个 `serverId`）

| 对照槽位 | 宿主 / 模式 | `serverId` 单变量 | 模型 `tools[]` 总数 | `mcp__*` 可见数与名称 | 直呼(启用态) 真实工具计数增量 | 直呼(禁用态) 真实工具计数增量 |
|---|---|---|---:|---|---:|---:|
| `rc3-disc-control` | `rc.3` 单包 | `oC9T1AVzO3E0`（对照正常 ID） | 41 | **0** | **0**（被 `ownedMcpNameDecision` 拒绝） | **0**（被 `handleDirectMcpGuard` 拒绝） |
| `rc3-disc-underscore` | `rc.3` 单包 | `oC9T1AVzO3E_`（R4 尾 `_` ID） | **46** | **5** (`mcp__oC9T1AVzO3E___{crash,echo,hang,sleep,where}`) | **1**（直呼成功执行） | **1**（**禁用后仍直呼执行成功**） |
| `rc4-disc-underscore` | `rc.4` 聚合 | `oC9T1AVzO3E_`（R4 尾 `_` ID） | **46** | **5** (`mcp__oC9T1AVzO3E___{crash,echo,hang,sleep,where}`) | **1**（直呼成功执行） | **1**（**禁用后仍直呼执行成功**） |

---

## 4. 允许、禁用、重新启用的实际执行证据

在 4 个常规槽（`rc3-single`、`rc3-all`、`rc4-single`、`rc4-all`）的有效项目会话 `proj-a` 中，通过 `echo-ui-proj-a.jsonl` / `echo-global.jsonl` 真实 stdio 进程记录 `kind === 'call'` 次数：

| 测试阶段 | `rc3-single` | `rc3-all` | `rc4-single` | `rc4-all` | 实际观测结果 |
|---|---:|---:|---:|---:|---|
| UI 快速接入（`svc 中文 空格`）+ 重启重连 | 通过 | 通过 | 通过 | 通过 | 子进程 `cwd` 与 `marker=ui-proj-a-A` 一致；重启后旧 PID 回收，新 PID 连接 |
| 允许调用：项目 `ui-proj-a/echo` | `+1` | `+1` | `+1` | `+1` | 经 `ws_mcp_call` 真实执行，返回 `svc 中文 空格` 与 `ui-proj-a-A` |
| 允许调用：全局 `@global/global-echo/where` | `+1` | `+1` | `+1` | `+1` | 经 `ws_mcp_call` 真实执行，返回 `svc-global` 与 `GLOBAL-MARKER` |
| 跨工作区 `tool-disable`（A 上禁 `@<B>/proj-b-echo`） | HTTP `400` | HTTP `400` | HTTP `400` | HTTP `400` | 防跨空间串台校验拒绝 |
| 禁用 `ui-proj-a/echo` 后经 `ws_mcp_call` 调用 | **`0`** | **`0`** | **`0`** | **`0`** | 返回「已被用户在「MCP」浮窗禁用」拒绝文案，stdio 子进程无新增 `call` |
| 禁用 `echo` 期间调用同服务器兄弟工具 `where` | `+1` | `+1` | `+1` | `+1` | 兄弟工具不受单工具禁用误伤 |
| **禁用状态下重启宿主 + 新会话**再调 `ws_mcp_call` `echo` | **`0`** | **`0`** | **`0`** | **`0`** | `user-state.json` 持久化生效，排除历史响应缓存，stdio 子进程仍无执行 |
| 重新启用 `echo` 后经 `ws_mcp_call` 调用 | **`+1`** | **`+1`** | **`+1`** | **`+1`** | 恢复执行并返回 `w3b-reenabled-ok` |

**重要安全边界补注**：当服务器 ID 落入 `oC9T1AVzO3E_`（以 `_` 结尾）或含 `__` 时，上述 `tool-disable` 仅拦截 `ws_mcp_call`；在 `rc3-disc-underscore` 与 `rc4-disc-underscore` 中，`PATCH /tool-disable` 禁用 `echo` 后，经模型直呼 `mcp__oC9T1AVzO3E___echo` 依然使 `echo-disc.jsonl` 计数 `+1`，绕过了禁用裁决。

---

## 5. 工作区切换、重启与归属检查

4 个常规槽均在真实 Edge UI 执行 `工作区 A (proj-a)` → `工作区 B (proj-b)` → `工作区 A (proj-a)` 切换与重启：

1. **A → B UI 切换**：点击侧栏 `W3B Workspace B` 的「新建会话」按钮后，`/api/dsh-mcp/servers` 与 `ws_mcp_list` 仅返回 `proj-b-echo` + `global-echo`（不包含 `ui-proj-a` 或 `proj-a-echo`）。
2. **B 视图调用与跨区拦截**：`ws_mcp_call` 调用 `@<projB>/proj-b-echo/where` 返回 `marker=PROJ-B-ONLY`（`svc-b`）；调用 `@global/global-echo/where` 返回 `GLOBAL-MARKER`；尝试在 B 会话通过 `ws_mcp_call` 调用 `@<projA>/ui-proj-a/where` 被路由一致性校验拒绝，A 侧 `echo-ui-proj-a.jsonl` 计数增量 `0`。
3. **B → A UI 切回**：点击侧栏 `W3B Workspace A` 的「新建会话」按钮后，`ws_mcp_list` 恢复列出 `ui-proj-a` + `proj-a-echo` + `global-echo`（不包含 `proj-b-echo`），`ui-proj-a/where` 真实执行并返回 `ui-proj-a-A`。
4. **最终宿主重启**：重启后重新加载页面，`/api/dsh-mcp/servers` 恢复为 `proj-a` 与 3 台 `connected` 服务器。

---

## 6. `mainView` 警告的实际影响和触发条件

在 4 个常规槽分别追踪 10 个生命周期阶段的控制台输出，全部告警文本均为：
`[dsh-mcp-manager] 读不到当前会话（官方 sessions.list 快照无 mainView 行）：项目级 MCP 暂不绑定。未知不等于无项目，故不向宿主发送清空。`

| 阶段 | `rc3-single` | `rc3-all` | `rc4-single` | `rc4-all` | 触发条件与实际影响 |
|---|---:|---:|---:|---:|---|
| 1. 初次冷加载（onboarding 前） | 1 | 1 | 1 | 1 | 页面初始化早期官方 `sessions.list` 快照尚无 `retainedBy.mainView > 0` 行（按 `session.ts:83` `unknownSessionFrames >= 2` 触发一次去重警告） |
| 2. 关闭 onboarding 后 | 0 | 0 | 0 | 0 | 未再产生新告警 |
| 3. 选择 Workspace A 新会话 | 0 | 0 | 0 | 0 | 正常绑定 `proj-a` |
| 4. UI 快速接入 `ui-proj-a` | 0 | 0 | 0 | 0 | 无告警 |
| 5. 宿主重启 #1 后重载 | 1 | 1 | 1 | 1 | 每次冷刷新重复出现 1 次首帧竞态警告，随后自动恢复绑定 `proj-a` |
| 6. 宿主重启 #2 后重载（禁用态） | 1 | 1 | 1 | 1 | 同上 |
| 7. UI 切换 A → B | 0 | 0 | 0 | 0 | 切换过程无告警，`proj-b` 绑定正确 |
| 8. 在 B 上刷新重载 | 1 | 1 | 1 | 1 | 每次冷刷新各 1 次 |
| 9. UI 切换 B → A | 0 | 0 | 0 | 0 | 切换过程无告警，`proj-a` 绑定正确 |
| 10. 最终重启后重载 | 1 | 1 | 1 | 1 | 同上 |

**结论**：`mainView` 告警是页面冷启动/刷新早期 `sessions.list` 尚未 `retain({ source: 'mainView' })` 时的去重告警（`unknownSessionFrames >= 2`），不会清空既有项目绑定，也**与 BUG-MCP-01 工具暴露无因果关联**。

---

## 7. BUG-MCP-01 是否复现及证据等级

- **判定：BUG-MCP-01 在 `0.3.0-rc.3` 与 `0.3.0-rc.4` 下均真实存在且已在单变量对照中 100% 复现**。
- **直接源码与冻结产物证据**：冻结 `dsh-mcp-manager` `lib/index.js` 中：
  1. `defaultServerIdFactory()` 使用 `randomBytes(9).toString("base64url")`，字符集包含 `_`（`1/64` 概率位于第 12 字符，约 `0.24%` 在前 11 字符出现连续 `__`）。
  2. `idOf(name)`（`visibility/impl/mask/index.ts:35-38`）与 `splitRegisteredName(name)`（`inject/middleware-register.ts:792-799`）均以 `rest.indexOf("__")` 提取中段。当 `id` 以 `_` 结尾（如 R4 的 `oC9T1AVzO3E_`）或内含 `__` 时，拼接结果 `mcp__oC9T1AVzO3E___echo` 被错误切为 `segment = "oC9T1AVzO3E"`、`tool = "_echo"`。
  3. 由此同时击穿两道防线：可见性遮罩 `collectDenyNames` 不将其加入 `tools.restrict({ deny })`，且 `ownedMcpNameDecision` 因 `!mw.ownsServerId("oC9T1AVzO3E")` 直接放弃认领并返回 `undefined`，使模型既能看见全部 5 个原始工具，也能在启用态和 `tool-disable` 禁用态直接调用执行。
- **证据等级**：高（真实双 RC 宿主、真实浏览器会话、回环 mock 模型、真实 stdio 进程执行计数，且经正常 ID 对照与尾 `_` ID 单变量对照双向验证）。

---

## 8. 已证实缺陷、历史风险、环境限制与未测项

1. **已证实 HIGH 缺陷（BUG-MCP-01）**：随机 `serverId` 末尾 `_` 或内部 `__` 导致可见性遮罩与 `pre-execute` 守卫（含直呼侧工具禁用）同时失效；双 RC 均受影响。
2. **已证实 MEDIUM 复现（BUG-MCP-02）**：聚合安装空白页 MCP 浮窗按钮被 `dsh-provider-usage` 胶囊遮挡（`rc3-all`、`rc4-all` 均 `floatOccluded: true`）。
3. **历史未测与环境限制**：
   - 本轮未修改源码或实施修复；未重复 W3-A 的布局/Verify 注册全套或跨版本拒绝负例。
   - 未测 `streamable-http` 传输、真实外部 LLM/付费 API、真实远程 MCP 服务、真实用户 profile、多并发 agent 竞态、以及 `hasSecrets` 服务器 UI 改名拦截（R4 `UI-05`）。
   - 单变量对照通过测试包装脚本拦截 `crypto.randomBytes(9)` 注入 `oC9T1AVzO3E_` 以决定性复现，未改写任何磁盘候选或官方文件。
   - 为在全新隔离自定义 profile 启动 Web UI，遵循 W3-A 先例增补官方预装 `@deepseek-ai/dsh-web-app`（记录于 `profile-before-webapp.json`）并挂载本地 `w3bmock`。

---

## 9. 最小修复建议（仅供后续授权立项参考，本轮未实施）

1. **ID 生成根除分隔符冲突**：在 `server/workspace/impl/server-id/index.ts` 中确保生成的 `id` 不包含 `_`（例如仅使用 `A-Za-z0-9-` 或替换 `_`、或限制不允许尾随 `_` 且不包含 `__`），从源头保证 `mcp__<id>__<tool>` 的首个 `__` 必为分隔符。
2. **解析与守卫改用已知集合前缀匹配（防御纵深）**：在 `visibility/impl/mask/index.ts` 与 `inject/middleware-register.ts` 中，不仅依赖 `indexOf("__")` 猜测 `id`，同时优先用已登记的 `ownedServerIds` 做 `name.startsWith("mcp__" + ownedId + "__")` 精确前缀匹配（处理含 `_` / `__` 字符的 ID 时无歧义，且能正确进入 `handleDirectMcpGuard` 查禁用表）；`idOf` / `splitRegisteredName` 对应单测应补充尾 `_` 与内含 `__` 的负例回归（覆盖 R4 `oC9T1AVzO3E_` 形态）。

---

## 10. 是否具备进入 W3-C 的条件

- **裁决**：BUG-MCP-01 现已定位并实证可在 rc.3 与 rc.4 绕过模型可见性隐藏及 `tool-disable` 权限控制，属于 **HIGH 安全/权限边界缺陷**。在修复 BUG-MCP-01 并完成双 RC 定向复核前，**不建议直接将当前候选带入需要 MCP 权限保障成立的验收或发行放行环节**；若 W3-C 为后续专项（如 Notifier 专项或针对性修复验证），建议先立项修复 BUG-MCP-01（并视需要处理 BUG-MCP-02）后再安排复验。

---

## 11. 命令、退出码、清理与归档索引

- 全部 15 个脚本执行退出码均为 `0`，机器汇总见 [audit/exit-codes.json](audit/exit-codes.json) 与 [audit/matrix-summary.json](audit/matrix-summary.json)。
- 主要脚本与记录：
  - 输入校验：[scripts/w3b-verify-inputs.cjs](scripts/w3b-verify-inputs.cjs)、[audit/inputs.json](audit/inputs.json)
  - 冻结包源码核对：[audit/frozen-mcp-bundle-inspect.txt](audit/frozen-mcp-bundle-inspect.txt)
  - 安装与全矩阵：[scripts/w3b-install.cjs](scripts/w3b-install.cjs)、[scripts/w3b-run-suite.cjs](scripts/w3b-run-suite.cjs)
  - 四主槽证据：`hosts/rc3-single/evidence/suite-result.json`、`hosts/rc3-all/evidence/suite-result.json`、`hosts/rc4-single/evidence/suite-result.json`、`hosts/rc4-all/evidence/suite-result.json`
  - 单变量对照：`scripts/w3b-discriminator.cjs`、`hosts/rc3-disc-control/evidence/discriminator-result.json`、`hosts/rc3-disc-underscore/evidence/discriminator-result.json`、`hosts/rc4-disc-underscore/evidence/discriminator-result.json`
- **收尾核对**：全部 19 个历史宿主端口均无监听，`Win32_Process` 中无任何残留宿主/Edge/mock/MCP 进程；`main` 保持 `952447f9eda5ad6f388d12484fc1238dfe413d06` 干净，W2-D 工作树保留 67 项未动；真实用户 profile 未被读取或修改。
- 校验清单见 [SHA256SUMS.txt](SHA256SUMS.txt)，状态断点见 [STATUS.md](STATUS.md)。
