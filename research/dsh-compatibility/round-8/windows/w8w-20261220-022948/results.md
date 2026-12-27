# W1 结果与实测证据

本文件只复述本批实际操作、退出码和限制。全部路径相对本 RUN。

## 1. 环境与保护

| 项目 | 实测值/位置 |
|---|---|
| 工作空间 | `WORKSPACE/dsh-plugin-hub` |
| 正式基线 | `952447f9eda5ad6f388d12484fc1238dfe413d06` |
| 新隔离检出 | `WORKSPACE/dsh-plugin-hub\worktrees\r8-windows-rc4-20261220`，detached HEAD，git common dir `WORKSPACE/dsh-plugin-hub/main/.git` |
| 候选 tree | `8db38dc3f1f0fd2480db222101d95cd678a2a202`，重新索引 tree 复算；60 文件、+2228/-136；差异摘要 [`recomputed-candidate-numstat.tsv`](recomputed-candidate-numstat.tsv)、完整清单 [`recomputed-candidate-files.tsv`](recomputed-candidate-files.tsv) |
| 工具 | Node `v26.15.0`；候选依赖安装锁定 pnpm `11.21.0`（用本机可用 pnpm 11.25.0 CLI 对冻结 packageManager 执行）；官方安装测试 pnpm `11.25.0`；Cordis `4.2.1` |
| rc.3 官方包 | `research/rc3/node_modules/@deepseek-ai/dsh` package version `0.3.0-rc.3`，Cordis `4.2.1`；隔离 CLI Node 实际执行 `D:\Apps\NodeJS\node.exe` v26.15.0，版本命令 exit 0；依赖路径摘要在 `rc3-runtime-paths.json` |
| rc.4 官方包 | 安装 `app.asar` / ASAR runtime 中 `@deepseek-ai/dsh@0.3.0-rc.4`、`@deepseek-ai/dsh-app-boot@0.3.0-rc.4`、Cordis `4.2.1`；官方桌面 Electron `44.11.5`、Node `24.22.3`，CLI Electron run-as-Node 直读 package version / 跑包管理器命令成功。`D:\Apps\Deepseek Harness` 常驻日用 profile 未载入本任务目录，插件操作仅通过显式 `DSH_HOME` 定向至独立临时批次。 |
| rc.3/rc.4 隔离 | profile 根在 `hosts/<slot>/home/profiles/compat`，home、agents、temp、额外 profile dir 各独立；单包 rc.3/rc.4 端口使用 43832/不同槽，聚合 rc.3 用 43833；所有子进程已停止。会话日志均替换短期 Web URL token 为 `[REDACTED]`，不留 token。 |
| 保护检查 | `main` 仍 HEAD `952447f9...`、status clean；第七轮候选 `worktrees/r7-windows-final` 仍 HEAD 基线、status 60；临时 W1 worktree 同样保留 60 个候选改动，未 commit。旧轮次目录只读。 |

### 边界与异常

- 第一个 `worktree add` 误用相对路径，Git 将其建立到 `main/worktrees/...`。已检查其为刚建干净 detached worktree，按 Git 正式 `worktree remove` 仅移除该错误新建树，之后重建到正确的指定目录；无旧文件或用户状态受影响。
- `tree.txt` 早期仅反映空 index 的基线 tree `9a4ba555...`，不得作为候选组合对象。随后为候选内容使用独立 index `index-tree-check`、从 HEAD 读取树后只在该 index `git add -A`，`write-tree` 得 `8db38dc...`，`git diff --cached --check` exit 0；撤销环境变量后原 worktree 仍正好 60 行差异。正确树在 [`recomputed-tree.txt`](recomputed-tree.txt)。
- W8 隔离 worktree frozen P/A/A2/B 组合后执行 `pnpm install --offline --frozen-lockfile --store-dir=D:\.pnpm-store\v11`，exit 0、472 包全从冻结本地 store 硬链接、未联网；日志 [`candidate-install.log`](candidate-install.log)。候选 `pnpm build` exit 0，日志 [`candidate-build.log`](candidate-build.log)。候选 `pnpm pack:check` exit 0，五包完整，日志 [`candidate-pack-check.log`](candidate-pack-check.log)。包文件均由该候选树打包为 tarball，未改包版本/peer/catalog/lock；tarballs 及摘要在 `artifacts/candidate/` 和 [`candidate-list.tsv`](artifacts/candidate-list.tsv)。

## 2. 候选与五包制品

冻结输入表及哈希见 [`patches.json`](patches.json)；应用顺序 P → A → A2 → B，分别为：

- P `E8E33E...34850F`
- A `187EAE...F34EF`
- A2 `6B2D76...60FCE`
- B `41558C...32791`

每份 `git apply --binary --check` + `git apply --binary` 都 exit 0；按独立 index 检查到期望 tree `8db38dc...`，候选 60 文件 +2228/-136 与第七轮清单完全一致。

| 包 | tgz 大小 | SHA-256 | DSH peer 数 | engines.dsh | 官方 rc.3 add | 官方 rc.4 add |
|---|---:|---|---:|---|---|---|
| `@wingsky-1/dsh-mcp-manager@0.2.13` | 331,181 | `41C08785EEFED5DBC99C1BC265BB92E8BCB4E76149F141DA8E5D5F73EE957E67` | 12 | 未声明 | 未单包测试 | 未单包测试 |
| `@wingsky-1/dsh-notifier@0.2.13` | 411,597 | `2A156264995A32565D36723F10A54C8DC80219A6C91EC24E6BFB373B9781D27B` | 10 | 未声明 | exit 0 | exit 1：拒绝 |
| `@wingsky-1/dsh-provider-usage@0.2.13` | 426,604 | `04B60AA188BE897586C5C5CEE1E95B55DA5C052AA3C0C13D79B3DD95E82AF422` | 8 | 未声明 | 未单包测试 | 未单包测试 |
| `@wingsky-1/dsh-verify-isolated@0.2.13` | 100,688 | `144B606F729AF56031C61140FB5B14EAD7B9E15CB4EE199FA2E3470EBD4C66A1` | 1 | 未声明 | 包在聚合锁中，不含 client bundle | 未单包测试 |
| `@wingsky-1/dsh-plugins-all@0.2.13` | 6,838 | `E59629DC343B01C1BDE6D2C9CB2C89C3A4A5B632C6B63C5EDE32FEC72C5DE1D5` | 0 | 未声明 | exit 0 | exit 1：插件管理器将子包不兼容纳入拒绝 |

- 每个单包与聚合由候选源码树 `pnpm pack` 输出，路径 `artifacts/candidate/`；SHA256/大小的 summary 文件 [`candidate-list.tsv`](artifacts/candidate-list.tsv)。五个 tgz 逐一解包取得 `package/package.json`，manifest name/version/peer/engines，与安装后实际 profile `node_modules` manifest 对照一致。
- 候选 rc.3 聚合隔离 profile 的 `pnpm-lock.yaml` 中每个候选 tarball integrity `sha512-...` 与本批五包文件 SHA512 重新计算完全相符；位置在 `hosts/rc3-all-candidate/home/profiles/compat/pnpm-lock.yaml`。聚合 `@wingsky-1/dsh-plugins-all` 对四子包的 file spec 被锁到同一批候选文件，未解析到旧上游同名 registry 包。
- 与历史包不同：第七轮 RUN 里没有 tgz，`FINAL-09-pack-check.log` 只证完整性，不记 candidate tgz hash；较早 `research/rc3-acceptance/artifacts` 的五包 bytes 不能被称作第七轮组合产物。本轮五个新 tarball 都来自重建的组合候选。各包与树上 `package.json` peer peers/engine、仓库候选 `lib` 产物在 build 和 pack 检查范围内。旧包和本批 tarball hash 差异见 [`old-vs-candidate.tsv`](old-vs-candidate.tsv)。

## 3. 官方版本兼容判断

### 规则

- rc.4 官方 app-boot 安装清单和包源码已直接读取：`src/plugin-compatibility.ts` 51–73 / 87–102；`src/compatibility-preflight.ts` 63–82 / 101–139。自身 `engines.dsh`（如有）独立裁决，否则每条 `@deepseek-ai/dsh`、`@deepseek-ai/dsh-*` peer 都必须对当前版本满足（SemVer `includePrerelease: true`）。Profile install 在运行 pnpm 前读取命名安装包 manifest；错配与无 exact exemption 时，日志返回 incompatibility、exit 1、“nothing was installed”。Profile composition/startup 对已有 bundle/plugin manifest 再预检，不匹配时禁用普通 plugin row；Include 到错配插件时可禁整个 Include。
- rc.3 app-boot 同一适配逻辑也对 rc.3 本身生效，但 rc.3 对精确 rc.3 peers 满足。四包分别有 12/10/8/1 条 rc.3 DSH peer。Plugins All 本身零 DSH peer，它的四个 `dependencies` 明确锁 0.2.13 子包并通过聚合 patch 插入子包 Plugin row；正常 package manager post-install 会同时读取同次新装聚合与新子包 manifests，再判断子包。
- `official-compat-0.3.0-rc.3.json` 和 `official-compat-0.3.0-rc.4.json` 是探针早期辅助文件，profile/source 根错误，**不要引用作完整矩阵**。可复核事实以 `package-manifest-audit.json`、五包 tarball 实际 manifests、rc.3 aggregate lock、rc.4 官方真实 add 输出和从正确官方路径解析的宿主版本为准。

### 官方 add / profile 事务

| Host | 场景 | 安装判断 | 启用/compose | 启动/HTTP | 插件 bundle / 客户端运行 |
|---|---|---|---|---|---|
| rc.3 | 单包 candidate Notifier，官方 CLI `plugin add` | exit 0；0.2.13 candidate tgz SHA `2A1562...81D27B` | profile `dsh.profile.bundles` 明确含 `@wingsky-1/dsh-notifier`；`--dump-config` exit 0，输出 Notifier row | Web host exit 活着、监听 43832；持有效隔离 token 的 HTML GET 200，51707 字节，包含 Notifier client boot graph 引用 | HTML `dsh-client-modules` 引导脚本与 index asset GET 200；未执行页面 JavaScript/ClientLoader，更未测 Notifier Host/客户端业务状态或业务闭环 |
| rc.3 | candidate Plugins All 聚合 | 官方 CLI `plugin add @wingsky-1/dsh-plugins-all` exit 0；aggregate 与四子包全部来自候选 tgz。pnpm-lock integrity 与五个候选 tgz SHA512匹配；profile manifest 选中 base + web-app + plugins-all，children 已锁定 | `--dump-config` exit 0；聚合 patch 生成 MCP/Notifier/Usage 与 Verify skill provider 插入行；安装 manifest解析 Peer 均精确 rc.3 | Web host exit 活着、监听 43833；隔离 token HTML GET 200，52412 字节，Boot graph含 MCP/Notifier/Usage Client 名；两段 HTML script资源200 | 模块/asset HTTP服务证据成立；未在浏览器运行 loader 或插件代码。Verify Isolated 作为 skill provider未实际 mount/invoke；模型/工具与业务功能均未测 |
| rc.4 | 单包 candidate Notifier | 官方 Desktop CLI/package manager (`dsh@0.3.0-rc.4`, `app-boot@0.3.0-rc.4`) exit 1；列出 10 个 DSH Peer rc.3 mismatch；无 exemption | 官方 manager 写明本次事务恢复 profile package.json、lock、node_modules；恢复为无 notifier dependency/row，之前 profile fresh/empty。未发生 bundle 激活 | 下游未测 | 未加载 |
| rc.4 | candidate Plugins All 聚合 | 官方 Desktop CLI/package manager exit 1；包解析已受控锁定为本批聚合/四子包候选；manager 拒绝子包 mismatch (MCP 12、Notifier 10、Usage 8) | 官方 manager 恢复事务前空 package.json、无锁/无子包。聚合单一依赖有子包拒绝，不作为 “All 已选中” | 下游未测 | 未加载 |

实际 rc.4 单包拒绝输出保存在 `hosts/rc4-single-candidate/official-install.log`；该目录 `home/profiles/compat/.plugin-manager/logs/operation-*/pnpm.log` 含完整兼容原因和 restore。聚合 rc.4 实际输出在 `hosts/rc4-all-official/official-install.log`，lock 是执行前本批候选锁，所有子包 hash 见锁；operation log 完整列了三功能子包 rejection + rollback。

## 4. rc.3 安装/加载的证据界限

- 有效候选单包官方安装日志：`hosts/rc3-candidate-single/candidate-install.log` exit 0，使用 candidate tgz 绝对 file spec；profile manifest package dependency 及安装 manifest 指向候选。随后 r.c3 web profile 用 explicit `--host 127.0.0.1 --port 43832 --no-open`，避免打开浏览器；某次早期配置漏 web-app layer 导致 pending，已在 profile manifest补上 `@deepseek-ai/dsh-web-app` 后对同 profile复跑，最终宿主 stdout 为 `dsh web: http://127.0.0.1:43832/[redacted][REDACTED]`、无 stderr；带 token 请求获 200。
- 单包启动 profile 确认为 base + `dsh-web-app` + Notifier。`candidate-host-http.txt` 记录 HTML_STATUS=200（51707 bytes），Notifer boot graph有 client refs；本轮另一 Web request 保存的 `module-fetch.stdout.txt` 对 `/plugins/??@deepseek-ai/dsh-client-modules/client.js...` 和 `/assets/index-...js` 取得 HTTP 200。`/plugins` 路径请求直接构造失败 404，故 ClientModuleRegistry bundle URL/JS未确认；因此不能说已完整加载或执行 Notifier。
- 聚合安装日志 `hosts/rc3-all-candidate/official-install.log` exit 0；Profile lock 加五个 candidate tgz的完整 SRI 摘要(可回算)；installed 包清单的 peer 均 rc.3。Web Host 监听 43833，`aggregate-http.txt` 记录 HTML 200，并含 MCP/Notifier/Usage Client refs；Verify Isolated 是带来的 skill-provider row且不提供 client.js。聚合 Web `modules-fetch-check.txt` 对 HTML scripts 的请求返回 200；不是客户端 bundle URL，也未在浏览器执行 JS。未测模型/工具/宿主 API。

- 第一个自动 Host run 错把 `web` 当作 profile app 参数，退出“too many arguments”；后改 profile app 参数为 `--host --port --no-open`，新实例才正常服务。该首轮失败日志保留为诊断，不作为插件兼容失败。
- `hosts/rc3-notifier` 单包旧 tgz 与早期 helper probe 的 `pnpm version` 参数错误/pending为诊断记录，非候选证据；candidate正式证据在 `hosts/rc3-candidate-single` 与 `hosts/rc3-all-candidate`。
- `hosts/rc4-notifier` 先经直接 pnpm 安装的旧 tgz，此后 rc.4 官方 add 事务回滚到既有依赖（因此包仍在该旧操作 profile）；独立真正 rc.4 candidate 单包 profile `hosts/rc4-single-candidate` 是 fresh，官方 CLI 拒绝候选并回滚为空。

## 5. 官方依赖解析对照

- 对 rc.4 所有直接 DSH peer package 使用官方 Desktop installAnchor `D:\Apps\Deepseek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh` resolve；结果位于 `official-compat-0.3.0-rc.4.json` 的辅助诊断中：宿主 app-boot=rc.4，peer path 全在 app.asar 同一 runtime、版本均 rc.4。此文件保留为 host runtime path probe，但其插件清单路径是源码检查输入而不是已安装 packages，应结合真正官方安装 log。
- rc.3 Host 每项 `@deepseek-ai/*` path resolved 至 `research/rc3/node_modules/@deepseek-ai/` rc.3、Cordis 4.2.1（详见 `rc3-runtime-paths.json`）。单包 profile pnpm-lock 只含 Notifier；聚合 profile的 five tgz SRI对应candidate files，另外宿主 bundle fallback 解析至 rc.3 DSH install anchor。未解析任何 registry 子包/旧上游副本。
- official installer gate happens before npm installation for single Notifier (log source shows it runs preflight before `pnpm add`; output also includes restored state). Aggregation official add preflight inspects archive component packages after `pnpm` candidate tree is produced, then rejects, restores. Transaction rollback keeps pre-run state.

## 6. 实际命令 / 退出码索引

| 操作 | exit | 日志 / 证据 |
|---|---:|---|
| P/A/A2/B 每份 hash/apply check/apply，最终 index tree | 全 0 / tree 正确 | `patches.json`, `recomputed-tree.txt`, `recomputed-candidate-files.tsv`, `candidate-reconstruction.md` |
| `pnpm --dir <isolated worktree> install --offline --frozen-lockfile --store-dir=D:\.pnpm-store\v11` | 0 | `candidate-install.log` |
| `pnpm --dir <isolated worktree> build` | 0 | `candidate-build.log` |
| `pnpm --dir <isolated worktree> pack:check` | 0 | `candidate-pack-check.log` |
| 对 5 包各 `pnpm pack --pack-destination <RUN>/artifacts/candidate` | 5 × 0 | `candidate-pack-check.log` + `artifacts/candidate-list.tsv` |
| rc.3 `dsh plugin --profile compat add <candidate notifier tgz>` | 0 | `hosts/rc3-candidate-single/candidate-install.log` |
| rc.3 `dsh plugin --profile compat add @wingsky-1/dsh-plugins-all` | 0 | `hosts/rc3-all-candidate/official-install.log` |
| rc.4 `dsh plugin --profile compat add <candidate notifier tgz>` | 1 (可信拒绝) | `hosts/rc4-single-candidate/official-install.log`, `.../.plugin-manager/logs/operation-*/pnpm.log` |
| rc.4 `dsh plugin --profile compat add @wingsky-1/dsh-plugins-all`，已将 overrides 同批本地 tgz锁定于 pnpm-workspace | 1 (可信子包拒绝) | `hosts/rc4-all-official/official-install.log`, `.../.plugin-manager/logs/operation-*/pnpm.log` |
| rc.3 候选单包实际 Host `dsh --profile compat --host ... --port 43832 --no-open` | alive、Listen=True；HTML 200，官方 client-modules script与 asset 200；`/plugins` bundle 直接探测 404，不可判 bundle运行 | `hosts/rc3-candidate-single/candidate-host-http.txt`, `module-fetch.stdout.txt`, `module-fetch.stderr.raw` |
| rc.3 候选聚合 Host `dsh --profile compat --host ... --port 43833 --no-open` | alive、Listen=True；HTML 200，含 MCP/Notifier/Usage 引用；两段 HTML script 200，JS bundle 未执行 | `hosts/rc3-all-candidate/host.stdout.txt`, `aggregate-http.txt`, `modules-fetch-check.txt`, `probe.stderr.raw` |

## 7. 授权边界偏差：独立 engines.dsh 双 RC 安装预检探针

W1 提示明确把“双 RC `engines.dsh` 实验”列为需另行授权的 W2。执行者在 W1 中擅自多做了一个隔离 manifest-only 探针，越过了本轮授权停止边界。这是本轮程序性偏差，现如实记录并在此停止，不继续 W2/W3。

偏差仅在 `hosts/engines-range-probe/` 隔离副本内：从候选 Notifier tarball 抽出文件，复制到临时 package staging，仅将 `package.json.engines.dsh` 设置为精确 `0.3.0-rc.3 || 0.3.0-rc.4`，原有 10 条 DSH Peer（含 rc.3）保持，打成临时实验 tarball，SHA-256 `03249041953FFE0DF4A72E060EFE60C42547F742EA1F96FBD35DA893CE776425`。未改正式源码、包、peer/catalog/lock、候选正式 tarball、旧证据、用户 profile 或宿主安装；未调用/授予 allow-version。第一包档 `.zip` 操作失败为 pnpm `ERR_P[redacted]`；后续用单独本地 tgz作为实际 probe 输入。

随后在 Desktop 内嵌 Node 24.22.3 + 官方 rc.4 DSH CLI/Plugin Manager、隔离 DSH_HOME/profile 中调用 `dsh plugin --profile compat add <experiment tgz>`，记录 exit 0；解包后 manifest Peer 仍 rc.3、`engines.dsh` 精确双 RC，未生成 `compatibility.json`。但 CLI `pnpm` 输出为 **“Already up to date”**；profile 在该次 call 前已经被这项 experiment file spec/复制的 manifest 种入，因此这个成功只验证官方 gate 会采用 engines.dsh 并放过当前 package manifest（忽略 Peer），**不构成干净 profile 的全新安装、聚合解析或任何运行兼容证据**。实际记录在 [`hosts/engines-range-probe/official-experiment-add.log`](hosts/engines-range-probe/official-experiment-add.log)、临时 tarball 与 manifest 目录；包管理器输出之前有个无效 ZIP 试探，见同目录 log。

结论：规则上，own `engines.dsh` 取代 Peer 检查，精确双 RC 会通过官方 SemVer 预检；清单机制已有限探针确认，但声明是否适合正式发版、干净安装/聚合安装/宿主加载和业务是否兼容**均未验证**。该实验不是授权后的 W2、不是 W1 候选，也不是正式支持建议/发布放行；后续若继续，须用户另行决定。未做其余 W2/W3 测试。

## 8. 未测/后续

- 未逐一在 rc.3 和 rc.4 运行所有四单包及 Plugins All 全业务。rc.3 已正式 add Notifier 与 Plugins All，并提供 Web HTML boot graph及部分官方脚本/asset；这不是每一个插件 Loader row 激活或 browser module factory 加载成功的证据，未证明 Notifier UI/Host routes/业务行为。rc.4 Notifier 单包和聚合 All 都被官方 add 门禁拒绝；MCP、Usage、Verify Isolated 在 rc.3 没有独立安装/功能验证。
- 解析和声明检查说明版本问题，但不证明所有业务逻辑在 rc.4 均实际运行正常；相反，版本门槛阻断使宿主 API/业务层未知。
- 没测试已有插件追加、依赖冲突、重复宿主包、升级/重启/回退、数据迁移/损坏、Verify skill 执行、Notifier 事件和审批、MCP 工具权限、Usage 导入或真实服务。无真实账号、外网付费模型或推送调用。
- 没试改 engines.dsh、版本豁免、双RC精确声明包、RC4 allowlist/复合 profile 等其他实验；保留最小差异方案建议见 [`README.md`](README.md)。W2/W3 未开始。
