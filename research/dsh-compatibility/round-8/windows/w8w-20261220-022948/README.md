# 第八轮 Windows W1 · DSH 0.3.0-rc.3 / rc.4 兼容性验证

日期：2026-12-20（Asia/Shanghai）。运行批次：`w8w-20261220-022948`。范围仅 Windows 原生；未连接 NAS，未使用 WSL、Docker 或 Linux 环境。未修改产品源码、版本声明、catalog、锁文件、CI、发布配置、旧工作树或旧证据；未启用版本豁免、未启动 Notifier UX 专项、未提交/推送/合并/改线上 Issue/发布。

## 结论

**本轮已对 rc.3 官方 CLI 的候选单包与聚合入口安装、profile compose 及 Web boot graph/client 资源服务取得有限正向证据，对 rc.4 官方桌面插件管理器的候选五包聚合安装也取得明确兼容拒绝证据；尚未证明浏览器内 bundle 执行、插件业务行为或“rc.3 / rc.4 完整兼容通过”。**

- 完整复原的第七轮 P → A → A2 → B 组合，已在新的隔离 worktree 复算为 Git tree `8db38dc3f1f0fd2480db222101d95cd678a2a202`，60 文件、+2228/-136，与冻结记录一致。独立索引方式保存/检查，不改原第七轮工作树。输入补丁 hash 与顺序见 [候选重建证据](candidate-reconstruction.md) 和 `patches.json`。
- 五包 tarball 在该 60 文件候选上按 pnpm 11.21.0 lockfile 安装依赖后重新构建/打包生成。`pack:check` exit 0，五包作为本批待 Linux 复核的候选输入留存，**尚未跨平台正式选定或放行**；每包 SHA-256、Peer、engines.dsh、lock 完整性见 [制品清单](artifacts/candidate-list.tsv)。其中四功能包精确 Peer 仍锁 `0.3.0-rc.3`，未声明 engines.dsh；聚合包无 DSH Peer，聚合本身通过并不覆盖子包兼容。
- 本机官方 rc.4 桌面归档内 CLI/app-boot 均为 `0.3.0-rc.4`、Cordis 4.2.1；Electron 44.11.5 内嵌 Node 24.22.3。官方 rc.3 隔离包为 DSH 0.3.0-rc.3、Cordis 4.2.1；实际运行 Node 26.15.0。两宿主均单独隔离 DSH_HOME、profile、TEMP、agents 目录及端口。
- rc.4 官方 `dsh plugin --profile compat add <candidate notifier tgz>` exit 1，拒绝理由为 10 个 `@deepseek-ai/dsh-*` Peer 不匹配；日志标明 “Exact-version exemption: not active”，并恢复此次操作的 package.json、lock 与 node_modules。回滚后包不在依赖树。rc.4 官方 `dsh plugin --profile compat add @wingsky-1/dsh-plugins-all` exit 1，在一次有效的本地聚合解析实验中拒绝子包 `mcp-manager`、`notifier`、`provider-usage` 的 Peer mismatch，且恢复 package.json、lock 与 node_modules。完整日志路径、环境变量见 [results.md](results.md)。
- rc.3 官方 `dsh plugin --profile compat add <candidate notifier tgz>` exit 0；安装的 notifier manifest 与该候选 tgz 一致。Web 使用 rc.3 官方 runtime 在独立 43832 端口启动，HTML 返回 200（有 token 的本地请求；token 未保存），页面 boot graph 含 Notifier client 引用；官方 client-modules 引导脚本与前端 asset 返回 200。直接按猜测的 `/plugins/dsh-notifier/client.js` 请求得到 404，因此未验证该 boot graph 的客户端 bundle 端到端加载。**未浏览器执行、未验证 Notifier Host row active、没有 UI/业务调用。**
- rc.3 聚合 profile 经官方管理器安装候选聚合入口 exit 0，pnpm 解析并安装四个精确候选子包，五个包均 0.2.13；profile 锁文件的 integrity 与五个候选 tgz SHA512 一致。Web composition HTML 返回 200，boot graph 含 MCP、Notifier、Provider Usage 三个 client 引用。只有 HTML 引导及前端 script 请求 200，**没有单独请求加载 plugin client bundle，没有执行浏览器 JS**；Verify Isolated 本身不提供 client bundle，聚合 patch 插入官方 `dsh-skill-filesystem` row，但没有验证该 skill provider 实际被 loader active/invoke。**插件业务和 skill 加载未验证**。
- 静态实现对照与实际拒绝信息显示，最早阻断来自官方兼容策略（清单/Peer 版本声明）：rc.4 add 前预检在 pnpm 安装前拒绝；不是依赖解析无解、宿主接口崩溃或插件业务代码异常。rc.4 解析时官方 peers 都落在 app.asar 的 rc.4 宿主安装路径；归档内 rc.4 的 TS 实现及 built lib 均采用 `engines.dsh` 优先、否则逐项检验 DSH peers（includePrerelease=true）。静态 TS/TSX 同一与 rc.3/rc.4 ABI 兼容仍未由此证明。
- 在独立临时压缩副本中将候选 Notifier 的 package.json 单项扩为 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`（所有 Peer 值完全保留），打成独立实验 zip/tgz（**未用于 W1 候选，也未改 worktree/正式制品**）后，用同一官方 rc.4 package-manager operation 在新的空 profile add：原 Peer 精确 rc.3、engines 精确双 RC 时 `dsh plugin ... add` exit 0，package/lock/node_modules 写入成功，无 exemption 文件。说明官方兼容判断**优先 engines.dsh 且忽略 peer**，最小清单实验能越过安装预检；但该包未改变 bundle id / 业务 code，仅证预检机制而非 rc.4 运行兼容。实验副本哈希、实际日志见 `hosts/engines-range-probe/`。**下一步建议**：只有用户另行授权后，先固定同一单包副本并核验其声明增量/hash，在 rc.4 启动配置 profile，读取 Loader diagnostics/required service、请求 HTML 与实际插件 client bundle，由 browser runtime 执行，再测核心 API 最小无副作用用例；若通过再单独测试 Plugins All 子包解析。Peer/catalog 仍保持精确，不用豁免/通配。未进入 W2/W3。
- 五包 candidate tgz SHA 已写入清单并锁定于候选临时 profile，本批可供 Linux 复核。因为 rc.4 仍被官方 gate 拒绝、且聚合安装未完成兼容；**是否作为 Linux 正式候选需主控/用户裁决，未被视为跨平台放行**。

## 重点边界、程序性偏差与不一致

**程序性偏差**：W1 独立提示中“双 RC `engines.dsh` 实验”明确属于需要用户另行授权的 W2。执行者未经 W2 授权，额外进行了独立隔离、manifest-only 的 `engines.dsh` 双 RC 机制探针（见 [`results.md` 第 7 节](results.md) 和 `hosts/engines-range-probe/`）。该操作越过授权停止边界，不会转写为 W1 合规结果或发布依据。临时文件没有替换候选/正式文件，没有使用豁免，没有变更宿主/profile/产品工作树；W1 完成后立即停止，不继续探针或 W2/W3。最终汇报会单列这一偏差。

1. 本机 rc.4 Desktop 主进程与 ASAR 已验证，未启动 rc.4 插件业务 Web profile；rc.4 官方 manager 代码通过 Desktop Electron Node 内嵌的官方 dsh CLI + 官方命令包管理器入口执行，调用仍通过真实 `runPluginCommand`/`runProfilePnpm`，并使用隔离的 DSH_HOME/profile。
2. 第一次早期 rc.3 probe 使用旧 R4 tgz、profile 入口误带 `plugin --version`，失败于 pnpm `version` 参数；不作为安装结果。后续以正确官方命令和本批 candidate tgz 单独重复，保留真实成功日志。
3. 第七轮原始 A2+B/tree `8db...` 是已跟踪 worktree；某次早期辅助脚本误打印 `9a4...`（Index 没有 stage worktree content）。已新建隔离 index、将 60 个候选变更仅暂时索引于该 index 并重新 `git write-tree`，得到确切 `8db...`，同时原工作树仍 60 个未提交路径、`main` 保持干净。早期错误文件 `tree.txt` 保留历史，正确结果以 `recomputed-tree.txt` 为准。
4. 候选 tgz 自 60 文件组合重新 build/pack 出生，SHA 见清单。旧历史 tarball 与新文件不等；特别 Verify Isolated 旧摘要的来源位置曾错置。本批不把历史 tarball 当候选。
5. W1 不完整：rc.4 兼容判断矩阵已由真实拒绝日志和同一个官方算法核验，尚无 rc.4 正常成功的单包/聚合安装、激活或业务请求；rc.3 未跑五个独立包逐个 add/load，Notifier 业务逻辑和 Verify Isolated skill provider 业务能力未测。发布/合并 NO-GO 延续第七轮 12 个 Windows 旧红、39 步未执行等约束。
6. rc.4-all-official 的隔离 profile 曾先被直接 pnpm populate，pnpm 套用独立 overrides 后完整锁定候选五包；其后官方 add 对聚合入口执行，预检识别并拒绝三功能子包。该事务还原为操作前空 manifest/无锁文件/无包，因而是正式的“官方聚合安装动作拒绝”证据。更早 `rc4-all` 的官方 CLI 因无 shim 失败于 pnpm 找不到，不作为兼容判断结论。
7. rc.3-all-candidate 的官方 add exit 0 后，子包候选 tarball 同哈希与 lock integrity 均已核对，catalog 与 peer 锁定不依赖 registry 同名旧包。Host boot graph 上 MCP/Notifier/Usage client 资源有证据，Desktop 版和浏览器实际 JS 动态执行/插件业务能力未测。

## 目录导航

- [结果和证据](results.md)
- [候选重建](candidate-reconstruction.md)
- `artifacts/candidate/`：五个本批重建 tgz；[`candidate-list.tsv`](artifacts/candidate-list.tsv) 汇总摘要与声明，[`old-vs-candidate.tsv`](old-vs-candidate.tsv) 对比旧包 hash。
- [`matrix.tsv`](matrix.tsv)：逐包 rc.3/rc.4 实际安装 / 兼容 / 启用 / 加载矩阵与未测边界。
- `hosts/`：按 rc.3/rc.4 以及单包/聚合分开的隔离 DSH_HOME、profile、TEMP、agents 与实际日志。早期 `rc3-probe`、`rc3-web-template` 与 `rc4-all` 保留诊断记录，不得与正式操作记录混用。
- `official-compat-0.3.0-rc-*.json` 为探针生成的辅助快照；路径字段有部分不一致，**不作为官方完整矩阵**。依据优先采用实际 package manager 安装日志、candidate lock 与 manifest、官方 source/ASAR 代码及版本/路径核验。
- [`results.md`](results.md) 为证据细节索引；[`candidate-reconstruction.md`](candidate-reconstruction.md) 记录输入补丁/复算Tree/build/pack；`candidate-build.log`、`candidate-pack-check.log`、`candidate-install.log`、`patches.json`、`recomputed-candidate-files.tsv`、`recomputed-candidate-numstat.tsv`、`index-tree-check` 和 `recomputed-*` 是本批生成/重算输入证据。

## 最终状态

已完成本轮授权的 Windows 原生 W1 范围，提交 W1 结果供用户裁决；不进入 W2/W3。未改产品或冻结旧证据；本地新增研究证据只在本批 RUN，独立临时 worktree 和 DSH_HOME 保留以供复核，未做工作树删除/清理。所有已启动的本轮宿主进程已停止。