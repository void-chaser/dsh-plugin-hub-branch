# W2-D Windows 聚合完整性修复交付报告

- 批次：`w8w2d-20261220-151500`，仅 Windows 原生、单 Agent 串行。
- 任务：修复 `W2-AGG-01`，使 Plugins All 聚合安装保留 Verify Isolated 所需的激活配置并真实注册 Skill。
- 状态：授权范围内执行和归档完成，交回主控审查后立即停止。未提交、未推送、未合并、未发布、未改线上 Issue，未进入 W3、Notifier 专项或任何其他平台。
- 边界：下面所有通过结论都是**修复后受控实验 B 聚合候选**在 Windows rc.3 / rc.4 已测范围内的结论，不是正式支持范围扩大、正式发行放行或全套业务验收。

## 1. 根因、修复与交付摘要

`W2-AGG-01` 已修复。修复前，正式生成器只把每个独立包的 `insert` 行投影为 `id + name`，连 Verify Isolated 唯一的 `dsh-skill-filesystem` provider 行所必需的 `config` 也丢弃；同时旧 `pack-check` 对所有聚合 `config` 一刀切拒绝，形成“运行需要但生成和打包规则禁止”的矛盾。Verify 单独安装时使用自己包内的完整 patch，所以不触发聚合投影缺口。

修复后，正式生成器只为经过严格身份核验的 Verify provider 行投影三个白名单字段：`providerName: dsh-verify-isolated`、`includeDefaultRoots: false`、原始 `!!js` `bundledSkillDir` 表达式；普通三行仍只有 `id + name`。`pack-check` 不再无条件拒绝配置，而是验收同一份精确契约，并继续拒绝普通插件配置、身份冒充、字段漂移、缺失、重复、未知字段和畸形 YAML。未求值、未扩写或猜测路径。

两个 RC 都从全新隔离目录官方安装聚合包。宿主启动、真实 Skill 列表、退出再启动后，均看到 `dsh-verify-isolated` **恰好一次**，路径位于聚合安装的实际 profile `node_modules`。其余三个插件在已测激活面保持：Notifier 原生 health/config 正常，MCP 管理入口可见，Provider Usage 入口可见；保留既有 `no-api-key` 业务提示和已有 MCP `mainView` 快照 warning，没有把它们伪报为全业务通过。

最小源码增量：8 个文件、`+646/-38`、补丁 36,469 字节，SHA-256 `8cb6c3460e55894a6aac75d3409f0e4c3cd91a94e35f387a73734488679b3766`。只替换了聚合实验制品；W2-B/C 四个功能包逐字节保持。未改官方 DSH、其他插件业务实现、`shared`、正式版本、catalog、peerDependencies、锁文件、CI 或发行配置。

## 2. 候选隔离和职责边界

| 层 | 身份 | 本轮处理 |
| --- | --- | --- |
| 正式检出 | `main` HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06` | 只读；末检 `git status --short` 为空，未改正式产品。 |
| 修复前组合候选 | tree `8db38dc3f1f0fd2480db222101d95cd678a2a202`（第七轮冻结 P→A→A2→B） | 作为 W2-D 增量的源码和反向检查基线，保留原样。 |
| 施工工作树 | `worktrees/w8-w2d-20261220-150951`，HEAD 仍为 `952447f9...` | 在既有组合候选脏状态上只加 W2-D 8 文件；保留所有既有修改和未跟踪文件，不提交、不清理、不回退。 |
| W2-B/C 四个功能包 | RUN `w8w2bc-20261220-134000/artifacts/B` | 逐字节复制到本批 `artifacts/group-B-w2d`，sha256 与来源相同；未重打功能包、未改 peer/catalog/version/engines。 |
| 本轮聚合增量 | 新打包 `wingsky-1-dsh-plugins-all-0.2.13.tgz`，SHA-256 `af6f5624...e1e1d` | 唯一被两个 RC 验收安装替换的包。 |

所有运行时改动只发生在 `RUN/hosts/<slot>` 隔离 `DSH_HOME` 及其官方安装器生成的 profile/cache 中。`worktrees` 中现有其他候选变更属于第七轮组合基线，不是本报告声称的 W2-D 改动；W2-D 范围严格由下表 8 文件与补丁哈希界定。

## 3. 修复前失败证据与根因核对

1. **生成物缺配置**：修复前生成逻辑只输出了四个 `id/name` 行；Verify 独立包的 provider `config` 没有进入聚合行。这与此前 W2-B/C 单独 Verify 两版可见、聚合两版均缺的事实一致。
2. **语义红灯先于修复**：在旧聚合输出上运行新增语义测试，实际 exit `1`，断言聚合产物中 Verify 激活配置存在时得到 `undefined`（`ERR_ASSERTION`）；日志 [d1-red-semantic-test.log](logs/d1-red-semantic-test.log)，退出码 [d1-red-semantic-test.exit](logs/d1-red-semantic-test.exit)。这是预期失败复现，不是最终回归红灯。
3. **打包规则冲突**：旧 `pack-check` 对聚合行出现任何 `config` 即报告问题，因此不能只改生成器；必须把同一精确语义同时接入打包校验。
4. **为什么必须保留原始表达式**：Verify 必须从实际安装的聚合环境解析自己的 `skills` 目录，不能把独立包工作树路径写死。聚合后 profile 的依赖直铺在 `profile/node_modules/@wingsky-1/`，官方运行时以 profile 目录的 `baseUrl` 求值 `createRequire(baseUrl).resolve('@wingsky-1/dsh-verify-isolated/package.json')`，再取其目录下 `skills`。本轮以真实安装布局和真实宿主注册路径验证该语义。
5. **为什么不复制所有 config**：三行普通插件不需要也不允许携带配置；全局复制会改变既有默认加载、带来无关权限/路径语义并扩大攻击面。因此仅投影一份经过严格证明的 Verify 激活配置。

## 4. 最小修复方案

新增 `scripts/lib/aggregate-config-contract.ts` 作为生成器和打包检查的共同事实源：

- YAML 读取使用保留原始 source 的 `!!js` 自定义 tag `TaggedJsExpression`；生成和打包校验都不执行外部表达式，不调用 `eval`，不反解任意 JS。
- `VERIFY_ACTIVATION` 固定唯一激活目标：子包 `dsh-verify-isolated`，行 id `dsh-verify-isolated-skill-filesystem`，name `@deepseek-ai/dsh-skill-filesystem`，`providerName: dsh-verify-isolated`，显式 `includeDefaultRoots: false`，以及精确匹配的 `bundledSkillDir` 原始表达式。
- `aggregateConfigFor(child,row)` 只对真实 Verify provider 行返回白名单 `VerifiedAggregateConfig`；其他子包即使带 config 也不投影，冒充保留身份则 fail-loud；Verify 应有配置缺失/不完整也 fail-loud。
- `aggregate.ts` 投影普通行仅 `id/name`，Verify 行追加完整白名单 config，并断言 `retainedConfigs === 1`。生成物仍由正式 `node scripts/gate/aggregate.ts` 写出，无手改。
- `pack-check.ts` 调用 `validateAggregatePatch(text)`，撤掉“任何 config 即拒绝”的粗规则，改验：唯一 Verify 目标、三字段精确值、无额外/未知字段、原 `!!js` 表达式未漂移、普通行无 config、目标不缺失不重复、YAML 严格仅单个 `insert` 操作。它不是豁免，也没有删除原有打包检查项。
- `docs/architecture/dsh-plugins-all.md` 和生成文件注释同步描述该唯一例外。现有 `plugins-manifest.test.ts` 只更新与新契约直接相关的断言注释，不放宽断言。

正式生成器最终输出的核心行：

```yaml
    - id: dsh-verify-isolated-skill-filesystem
      name: '@deepseek-ai/dsh-skill-filesystem'
      config:
        providerName: dsh-verify-isolated
        includeDefaultRoots: false
        bundledSkillDir: !!js "process.getBuiltinModule('node:path').join(process.getBuiltinModule('node:path').dirname(process.getBuiltinModule('node:module').createRequire(baseUrl).resolve('@wingsky-1/dsh-verify-isolated/package.json')), 'skills')"
```

其余三行仍为仅 `id/name`。修改位置参考：`scripts/lib/aggregate-config-contract.ts:9`、`:190`、`:268`；`scripts/gate/aggregate.ts:81-112`；`scripts/gate/pack-check.ts:552-553`。

## 5. 修复后测试和完整退出码

退出码取实际 PowerShell `$LASTEXITCODE` 写入的 `.exit` 或 JSON 子进程结果，不把预期红灯混入通过统计。

| 检查 | 实际退出码 | 结果与证据 |
| --- | --- | --- |
| 修复前语义复现 | 1（预期） | Verify 激活配置断言失败；[日志](logs/d1-red-semantic-test.log)。 |
| 正式生成器 | 0 | 生成四行，普通行无 config，保留且仅保留 1 份 Verify 配置；[生成日志](logs/d2-generate.log)。 |
| 修复后语义回归 | 0 | 1/1 pass；产物与磁盘一致且仅 Verify 官方 provider 保留完整激活配置；[d2-green-semantic-test.log](logs/d2-green-semantic-test.log)。 |
| 配置契约测试 | 0 | 10/10 pass；正例、生成器白名单和全部拒绝负例；[d2-contract-tests.log](logs/d2-contract-tests.log)。 |
| 定向相关测试集 | 0 | 28/28 pass，0 fail；[d2-targeted-tests.log](logs/d2-targeted-tests.log)。 |
| lint | 0 | 检查 1021 文件，0 error / 0 warning；[d2-lint.log](logs/d2-lint.log)。 |
| scripts TypeScript 检查 | 0 | exit 0；[d2-scripts-typecheck.log](logs/d2-scripts-typecheck.log)。 |
| aggregate:check | 0 | OK，4 子包行数一致；[d2-aggregate-check.log](logs/d2-aggregate-check.log)。 |
| 定向构建 | 0 | shared、四功能包和已改聚合构建完成；[d2-build.log](logs/d2-build.log)。 |
| pack:check | 0 | 四功能包与聚合全部 PASS；聚合 tarball 完整且与子包一致；[d2-pack-check.stdout.log](logs/d2-pack-check.stdout.log)、[退出码](logs/d2-pack-check.exit)。 |
| 聚合重打包对照 | 0 | 另行 `pnpm pack` 到控制目录成功；仅作可重现性对照，不用于安装，详见第 8 节；[d2-pack-aggregate-reverify.log](logs/d2-pack-aggregate-reverify.log)。 |

本轮聚焦生成/打包定向回归，没有重跑无关大规模套件、完整仓库 `gate:full`、夜间套件或 CI；不宣称整套门禁全绿。W2-B/C 的四个功能包字节未变，单装证据沿用上一批；本轮没有重复执行单装 Verify、其他业务全套测试或 Linux 检查。

### 5.1 配置拒绝负例（全部由真实测试通过）

`scripts/test/aggregate-config-contract.test.ts` 的 10 个用例及语义测试覆盖：

- **普通插件禁止配置**：任意非 Verify 子包夹带 config 不会复制，生成路径报错；聚合普通行若带 config 被 `validateAggregatePatch` 拒绝。
- **身份冒充与放置越界**：保留的 id 或 name 只能来自 `dsh-verify-isolated`；其他子包冒用 id/name 即使结构看似正确也被拒。
- **缺失**：修复前那种没有 config 的 Verify 行被拒；缺少 Verify provider 的聚合不行。
- **重复/替换**：Verify provider 重复或多目标、身份被替换被拒，生成器还要求保留数恰好为一。
- **字段漂移**：`providerName` 改值、`includeDefaultRoots` 不是显式 `false`、`bundledSkillDir` 不再是已核实的 `!!js` 表达式均被拒。
- **额外/未知内容**：激活配置多字段、未知 config 字段、未知 YAML tag、不可解析 YAML、夹带其他顶层 patch 操作均被拒。
- **生成器纯数据边界**：源 patch 注释/格式不进入数据；畸形源 fail-loud；`!!js` 只保留原始 source，生成阶段不反求值。

正例同时证明正式生成器输出恰好通过字段契约，普通三行保持无 config，且白名单只投影真实 Verify provider 一份。

## 6. 双 RC 聚合安装、技能注册和依赖布局

验收只安装本轮五包：四功能包是 W2-B/C 验证过的 B 原件，聚合是修复后的新件。rc.3、rc.4 分别使用独立 `DSH_HOME`、独立 profile、独立宿主进程与官方 rc 运行时；没有向真实用户 profile 安装，也没有手工追加 Verify、手动注册 Skill 或扩大技能搜索目录。

### 6.1 测试环境注记

官方 `plugin add` 新建的隔离自定义 profile 仅带 `dsh-base` 和聚合候选，不自动带官方 `dsh-web-app`；第一次直接启动因此等待 `webServer` 超时并 exit 1（原始失败保留在 `evidence/*-failure.json`）。随后仅在该隔离 profile 的 bundle 清单增补官方已安装 `dsh-web-app` 供 Web UI 启动，两个 RC 的宿主启动才进入验收。该准备不涉及任何官方 DSH 源码、项目正式配置或候选包内容，也不是产品修复；证据在 `scripts/w2d-prepare-rc3-web.cjs`、两个 `d3-*-prepare-webapp.*` 日志。

### 6.2 安装、启动及重启结果

| 场景 | 安装 | 初次启动 | 重启 | Skill 实际结果 |
| --- | --- | --- | --- | --- |
| rc.3 B 聚合 | 官方隔离 add exit 0 | `rc3-w2d-01-initial` exit 0 | `rc3-w2d-02-restart` exit 0 | 初次、重启均出现且仅出现 1 次 Verify。 |
| rc.4 B 聚合 | 官方隔离 add exit 0 | `rc4-w2d-01-initial` exit 0 | `rc4-w2d-02-restart` exit 0 | 初次、重启均出现且仅出现 1 次 Verify。 |

四个场景的宿主版本分别为 `0.3.0-rc.3` / `0.3.0-rc.4`；捕获时 `hostRunningAtCapture=true`、`exceptions=0`、`netFailures=0`。实际注册证据分别为 [rc.3 初次](evidence/rc3-w2d-01-initial.json)、[rc.3 重启](evidence/rc3-w2d-02-restart.json)、[rc.4 初次](evidence/rc4-w2d-01-initial.json)、[rc.4 重启](evidence/rc4-w2d-02-restart.json)，各附同名 PNG。安装日志 `logs/d3-rc3-install.*`、`logs/d3-rc4-install.*`；探针 console 与 `.exit` 见 `logs/d3-rc3-*`、`logs/d3-rc4-*`。

两个 RC 的四次捕获均通过真实认证后的 `/api/skills/list` POST，HTTP 200，解析出的结果为 6 个技能：`computer-use`、`diagnose-windows-sandbox-acl`、`dsh-doc`、`dsh-upgrade-plugin`、`dsh-verify-isolated`、`office`。其中 Verify 恰好一个条目，位于 `$.result.value.skills[4]`，`name=dsh-verify-isolated`、`modelInvocable=true`、描述长度 280，注册路径：

```text
RUN\hosts\<rc3 或 rc4 对应隔离槽>\home\profiles\compat\node_modules\@wingsky-1\dsh-verify-isolated\skills\dsh-verify-isolated\SKILL.md
```

这是宿主实际返回的注册路径，不是通过独立包或手工注册构造。rc.3/rc.4 与初次/重启结果一致，证明修复进入真实聚合安装与启动链且重启可重复。

### 6.3 实际 npm 布局与 baseUrl 路径解析

首次安装后的只读核对已写入 [audit/npm-layout.json](audit/npm-layout.json) 和 [audit/layout-resolution.json](audit/layout-resolution.json)；两个 RC 结果同构：

- profile 的 `node_modules/@wingsky-1` 下直接存在五个实际目录：`dsh-mcp-manager`、`dsh-notifier`、`dsh-plugins-all`、`dsh-provider-usage`、`dsh-verify-isolated`。
- Verify 目录属性为普通 Directory，不是符号链接；聚合包自己的嵌套 `node_modules` 不存在。即 npm 将聚合的四个精确 `0.2.13` 子依赖提升到 profile 顶层 `node_modules`，而不是放在 `dsh-plugins-all/node_modules`。
- 对 rc.3：`baseUrl = file:///WORKSPACE/dsh-plugin-hub/research/dsh-compatibility/round-8/windows/w8w2d-20261220-151500/hosts/rc3-B-w2d-all/home/profiles/compat/`；rc.4 同理替换槽名为 `rc4-B-w2d-all`。
- 用实际 profile 作为 base，`createRequire(baseUrl).resolve('@wingsky-1/dsh-verify-isolated/package.json')` 两版 exit 0，均解析到各自 profile 下顶层 `node_modules/@wingsky-1/dsh-verify-isolated/package.json`，realpath 就是该实际目录、版本 `0.2.13`；`resolve('@wingsky-1/dsh-plugins-all/package.json')` 同样指向聚合安装目录。布局探针不依赖工作树包的相对位置，并明确观察到不存在未 scoped 的旧式 `node_modules/dsh-verify-isolated`。
- 将实际解析到的 `package.json` 取目录并拼 `skills`，正好落入宿主注册结果中的 `.../skills/dsh-verify-isolated/SKILL.md`。因此原始表达式在聚合平铺布局中有效；不是把独立包路径直接假搬到聚合包。`includeDefaultRoots: false` 同时确保没有通过额外扫描其他目录来制造命中。

### 6.4 其余三个插件已有激活行为

- **Notifier**：四次捕获的认证 `/api/dsh-notifier/health` 均 HTTP 200、`ok=true`、`plugin=dsh-notifier`、`platform=win32`、`verdict=ok` 且 capabilities 存在；认证专属 config 路由 HTTP 200、`ok=true`。未重跑真实通知投递、系统 toast、声音或设置保存开关，不对这些业务下通过结论。
- **MCP Manager**：页面存在可见 MCP 管理入口，button `MCP 管理器` / title `MCP 管理器（点击展开）`，相关 API 响应正常。四次唯一 console warning 是既有业务边界：当前官方 `sessions.list` 快照无 `mainView` 行，项目级 MCP 暂不绑定，避免向宿主发送错误清空；与 W2-B/C 已见行为相同，非 W2-D 新回归。未深测 MCP 工具调用或保存业务。
- **Provider Usage**：页面存在可交互的用量统计入口；无真实凭据时显示预期业务提示 `用量获取失败：no-api-key · 提供商未识别`，相关 API 正常。未提供真实 key，不宣称用量数据业务通过。
- 两版初始/重启的插件 API 与客户端资源可正常响应；rc.3 初次状态请求 13 条、rc.4 初次 14 条均为 HTTP 200（数量差为 RC 自身 API 集差异），重启结果相同。这里只验证聚合激活无退化，不等价于三插件全业务回归。

## 7. 官方兼容判断与未声明宿主拒绝负例

使用官方 `evaluatePluginCompatibility` 对两版**真实安装副本的只读 manifest** 评估，并用官方 launcher 捕获子进程退出码；不修改 manifest、不加豁免、不靠手写正则替代官方判断。报告 [rc.3](audit/official-compat-rc3.json)、[rc.4](audit/official-compat-rc4.json) 均 `assertions=passed`。

- 运行器 [d4-compat-runner.json](logs/d4-compat-runner.json) exit 0：rc.3 由官方捆绑 Node 执行，子进程 `exitCode=0`、signal null、stderr 0；rc.4 由官方 Electron 可执行文件在 `ELECTRON_RUN_AS_NODE=1` 下执行，子进程 `exitCode=0`、signal null、stderr 0。权威退出码为 [d4-compat-runner.exit](logs/d4-compat-runner.exit)=0。原始 rc.4 GUI 直接启动产生的空 `d4-compat-rc4.exit` 只是 Windows GUI 子系统不等待的读数，不用于通过判断；运行器 JSON 与官方审计输出才作证据。
- 实际安装的四个 B 功能包版本均 `0.2.13`，`engines.dsh` 为精确 `0.3.0-rc.3 || 0.3.0-rc.4`，原 peerDependencies 保持精确 rc.3。两版原生评估均接受四个功能包，对已声明的另一 RC 也接受；`nativeRejected=0`、`otherDeclaredRejected=0`。
- **本次新增实际 B 的未声明宿主拒绝负例**：对每个 RC 的四个实际安装功能包分别以未声明 `0.3.0-rc.5`、`0.3.0-rc.2` 评估，共 8 项/RC、两 RC 共 16 项全部拒绝，`accepted=0`；每项 requirement 为实际 `engines.dsh` 范围、`exempted=false`、无豁免错误。没有把未声明版本误判兼容。
- 聚合包自身 manifest 无 `engines`、无 DSH peers，因此 manifest-only 原生评估接受；真正安装的四个子包各自携带声明，由 npm 实际安装成功、官方兼容审计及运行时证据共同覆盖。不能把聚合壳的 manifest-only 接受写成四个子包被放宽。
- 合成夹具另验证官方判断的边界：无 peer/engine 与仅无关 peer 接受；mismatching peer 加精确双 RC engines 时 engines 优先，接受原生与声明的另一 RC，拒 rc.5/rc.2；rc.3-only peer 在 rc.4 原生拒绝。这些是规则夹具证据，不计作真实 B 包数量。

## 8. 制品来源、完整哈希与重打包对照

主制品在 [artifacts/group-B-w2d](artifacts/group-B-w2d)，校验清单 [group-B-w2d.sha256.txt](artifacts/group-B-w2d.sha256.txt)。下表 SHA-256 为 tgz 原始字节；内容摘要是归档成员逐文件真实 SHA-256 按路径排序后的整体摘要，见 [audit/artifact-integrity.json](audit/artifact-integrity.json) `assertions=passed`。

| 包 | 来源/角色 | 字节 | tgz SHA-256 | 成员数 / 内容摘要 SHA-256 |
| --- | --- | ---: | --- | --- |
| dsh-mcp-manager@0.2.13 | W2-B/C 原验证包逐字节拷贝 | 326132 | `c77edbefda52b81ce474ee02de64e1bb45f189f3025aa4441b5a367ec34b134d` | 141 / `d664089c00248a0e956a2e7eb87dd17e4927fff2d4715a635af3e74c2527bed6` |
| dsh-notifier@0.2.13 | 同上 | 405743 | `d78701b47b1b85ee9e88c568f281f27864707d5d4b4a12668c87341fe2211ffe` | 172 / `7474df1f1917966b11ffc8decf1a59c1f93bdaec65371731171ae9e4080baf78` |
| dsh-provider-usage@0.2.13 | 同上 | 419465 | `83e4d3d8dfef7b49cb4abe15d8eb398027f47e8f0489f5fc0db349d64de2a160` | 138 / `4a284e8a9a853a14bf5685c5d4b7973806804e778c059951b719ac9b45d97860` |
| dsh-verify-isolated@0.2.13 | 同上 | 98996 | `839a210098a5edf65850ae0a3e9c0aef644993572fd8b8f58a7842a242613ad5` | 35 / `e5402adb58da4a81224168751f7c01b7ab1fe61df7830356d5fc3cf65cfaf4f6` |
| dsh-plugins-all@0.2.13 | W2-D 由正式生成器和 pnpm 新打包，唯一替换项 | 7007 | `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d` | 8 / `5acb225c712da20bdcf3a5155fd1b077ec5c699b287f604f3b5c16e0b1608ab4` |

- 四个功能包与 W2-B/C 的 `originalArchiveHash` 全部相等且 `originalUnchanged=true`。上一批旧聚合 `e59629dc343b01c1bde6d2c9cb2c89c3a4a5b632c6b63c5ede32fec72c5de1d5` 仅保留为历史对照，本轮验收未使用。
- 新的 All 归档仅 8 个成员：`cordis.patch.yml`、`lib/index.js`、`LICENSE`、`locale/en.json`、`locale/zh.json`、`package.json`、`README.en.md`、`README.md`。生成 patch 的 SHA-256 `287d4705cc72ef9da0e0a6f7876879bf03f2d3cb945e246caa9519d87306d912` 与工作树产物、补丁正向应用后的文件三方相等；tarball 内其他所有成员与该 tgz 对应摘要逐一匹配声明。
- `artifact-integrity.json` 对每个 RC 的真实安装副本与对应 tgz 做只读全量成员比较：缺文件、多文件、内容不同、特殊成员均 0；文件集合、逐文件 SHA-256、目录整体 digest 相等。两 RC 安装的五个包均来自本批 `artifacts/group-B-w2d`，不是工作树直连或旧实验缓存。
- 最小增量补丁 [artifacts/patches/w2d-aggregate-config-increment.patch](artifacts/patches/w2d-aggregate-config-increment.patch)：36,469 字节，SHA-256 `8cb6c3460e55894a6aac75d3409f0e4c3cd91a94e35f387a73734488679b3766`。

### 8.1 重打包对照不是第二个候选

为获得独立工件的真实退出码，本批在已安装验收完成之后把同一构建树另行 `pnpm pack` 到控制目录，exit 0。控制件 SHA-256 为 `46aa1908b5093fe96049e6d96483b7692cef69391521ba8e35979ab1ae58df9f`，同为 7007 字节、8 成员；7 个成员与主件逐字节相同，唯一差别是 `package.json` 中四个 `dependencies` 键的写出顺序不同，JSON 深度严格相等。即 pnpm 本次对 manifest 键序不是字节确定性的；这不是产品内容差异，也不是安装失败。控制件移到 `audit/repack-control`，只记录于 [audit/repack-control.json](audit/repack-control.json)；**主件 `af6f5624...e1e1d` 是唯一候选，两 RC 所有安装和运行证据均绑定它，禁止拿控制件伪装成主件或换装后沿用证据。**

## 9. 最小增量补丁、正向应用和回退反向检查

| 文件 | 变化 | 内容 |
| --- | ---: | --- |
| `docs/architecture/dsh-plugins-all.md` | +11/-4 | 同步唯一 Verify 配置例外与普通行规则。 |
| `packages/dsh-plugins-all/cordis.patch.yml` | +7/-2 | 正式生成器输出；只新增 Verify config，前三行不变。 |
| `scripts/gate/aggregate.ts` | +65/-29 | 接入白名单投影、保留计数与文档注释。 |
| `scripts/gate/pack-check.ts` | +5/-2 | 接入精确配置契约校验。 |
| `scripts/test/plugins-manifest.test.ts` | +1/-1 | 现有断言注释同步。 |
| `scripts/lib/aggregate-config-contract.ts` | +285/-0 | 新增共享严格契约。 |
| `scripts/test/aggregate-config-contract.test.ts` | +194/-0 | 新增正例、白名单和拒绝负例。 |
| `scripts/test/aggregate-verify-activation.test.ts` | +78/-0 | 新增产物一致性与真实激活语义测试。 |

补丁用临时 Git index 从 `8db38dc3` 树比较生成，未改变施工工作树真实 index，也未把基线原有未跟踪文件混入。检查证据 [audit/apply-reverse-proof.log](audit/apply-reverse-proof.log)，汇总 [audit/apply-reverse-proof.exit](audit/apply-reverse-proof.exit)：

1. 从 `git archive 8db38dc3...` 提取只含基线内容的独立临时树；`git apply --check` exit 0、实际正向 `git apply` exit 0。
2. 正向后与纯净基线比对恰为上述 8 文件、+646/-38；8 个文件的原始 SHA-256 逐一与实际施工工作树相等（修改五项一致，新三项从 ABSENT 到实际文件），证明补丁完整表达本轮增量且未夹带其他候选。
3. 在该已应用树 `git apply --reverse --check` exit 0、实际 `git apply --reverse` exit 0。
4. 反向卸载后与原始基线目录做 `git diff --no-index --exit-code` exit 0：逐字节恢复修复前内容，三个新文件移除、五个旧文件恢复，无残留。验证用临时提取树已清理，只保留日志和退出码。

回退方法：若主控决定不接纳，在已含本轮增量的施工树上反向应用该补丁即可只撤回 8 个 W2-D 文件；本轮**没有**在交付工作树上实际回退，以免销毁待审查成果。若回退已构建制品，应重跑生成/构建/打包并重新记录哈希，不能只手改 tgz。基线原有的 P→A→A2→B 和四个 W2-B/C 功能包不在此回退范围内，继续保留。

## 10. 未测事项、剩余风险与下一步建议

**未测或只沿用旧证据**

- 仅 Windows 原生 rc.3 / rc.4；未运行 Linux、WSL、Docker、lab-host、NAS，未连接 lab-host，未启动 W3、Notifier 用户体验或发布流程。
- 未重跑完整仓库测试、`gate:full`、CI 夜间班次、代码覆盖率、变异、正式打包发布链或跨设备网络安装；结论限于定向构建/测试/打包与两个隔离实例。
- 未重新单装 Verify 或三插件全套业务；单装注册沿用 W2-B/C 两版证据，功能包字节相等。三插件只覆盖上述激活/入口/API 面，不包含真实通知投递、真实凭据用量、完整 MCP 操作、设置保存/持久化或所有 UI 交互。
- 未测试除 rc.3/rc.4 外的宿主兼容；实际拒绝负例覆盖未声明 rc.5/rc.2，是声明门槛测试，不是运行兼容。
- 隔离 profile 增补官方 `dsh-web-app` 是验收工具前提，未改官方安装；真实用户由桌面宿主自动提供该 bundle 的完整路径未在本轮重验。

**剩余风险**

- 四个实验功能包仍保留 B 的精确双 RC `engines.dsh` 实验声明；正式版本、catalog 与 peer 未改。B 和本轮修复都是候选，是否进入正式方案、是否升版/调整分发顺序仍由主控/维护者另裁，当前发布 NO-GO。
- 普通 npm 顶层提升是本次两版官方安装器的真实布局；其他包管理器、workspace、pnpm 安装或不同 npm 版本可能有不同布局/链接。因此不能从本次受控实验外推所有安装器。表达式依据官方 `createRequire(baseUrl).resolve` 的 Node 解析语义，最终仍以真实安装运行证据为限。
- 生成器/打包契约拒绝变异体和畸形配置，但未对每个拒绝分支逐个打包成恶意 tgz 再做真实宿主攻击测试；拒绝证据来自实际通过的单元/语义测试。
- pnpm 重打包 manifest 键序不稳定会影响 tgz 字节可重现性；本批用固定主哈希和全量安装来源核对消除候选歧义，未改构建链去追求字节确定性。
- 未提交的任何候选都仍需主控审查补丁、差异范围、证据和发布策略；本地通过不等于已合并或可发布。

**建议下一步**

1. 主控按本报告链接审查最小补丁 SHA-256、8 文件差异、红/绿测试日志、双 RC 宿主及官方兼容证据；需要时可抽查 `evidence/*.json`、`audit/artifact-integrity.json` 和原始 PNG。
2. 若接受为工程修复候选，再另行决定是否纳入正式源码候选、如何处理四功能包实验声明和后续受控验收；本轮任务到交回审查为止，不自动开启下一阶段或做任何提交/发布。
3. 若要扩大放行，另获授权后在适当范围补完整门禁/更广业务和其他平台；当前不建议把本轮有限结论外推为全面兼容或稳定发布。

## 11. 证据索引与回读

- 交付主报告：本文件；断点进展：[STATUS.md](STATUS.md)。
- 源码增量：[w2d-aggregate-config-increment.patch](artifacts/patches/w2d-aggregate-config-increment.patch)；正向/反向日志：[apply-reverse-proof.log](audit/apply-reverse-proof.log)。
- 测试、生成、构建、安装日志与退出码：`logs/`；预期红灯 `d1-*`，修复后绿 `d2-*`，安装/启动/重启 `d3-*`，官方兼容与内容完整性 `d4-*`，布局复核 `d5-*`。
- 运行截图、技能原始列表、API、control、宿主退出：`evidence/`；工具记录与来源核对：[w2d-install.cjs](scripts/w2d-install.cjs)、[w2d-probe.cjs](scripts/w2d-probe.cjs)、[w2d-official-compat-audit.cjs](scripts/w2d-official-compat-audit.cjs)、[w2d-integrity-audit.cjs](scripts/w2d-integrity-audit.cjs)。
- 主制品：`artifacts/group-B-w2d/` 五个 tgz；校验清单：[group-B-w2d.sha256.txt](artifacts/group-B-w2d.sha256.txt)；重打包对照明确隔离于 `audit/repack-control/`。
- 项目级交接：[handoff/README.md](../../../../../handoff/README.md)，已按工作空间规则更新本次快照与阶段记录并回读。
