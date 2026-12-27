# 第八轮 Linux 专项 · L1 本地准备方案

- 批次方案编号：`r8l-20261220-0229`（仅本地规划标识；不是已创建或已同步的 NAS 批次）
- 记录日期：2026-12-20，Asia/Shanghai
- 授权阶段：L1 本地审查与方案准备
- 结论：**准备方案已归档；Windows 有部分暂存材料但 W1 选定制品未正式交接，不能冻结 r8l 输入；没有实际 Linux 验证。到此停止。**

## 1. 范围与实际执行

本轮按 [Linux 第八轮任务](../../../../../handoff/07-linux-rc4.md) 仅作本地审查。未连接 lab-host/NAS、未探网、未同步远端、未提权、未启动 bootstrap、未拉取镜像、未构建容器、未运行 runner/门禁，也未清理资源。没有修改 main、产品源码、发行配置、原始候选、历史证据或 Windows 验收工作树；未提交、推送、合并、改 Issue 或发布。

本地状态检查（工作空间 `WORKSPACE/dsh-plugin-hub`）：

- `main/` HEAD 与 `origin/main` 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`；`git status --short --branch` 为 `## main...origin/main`，无工作区差异。
- `git worktree list --porcelain` 显示 Windows 第七轮 `worktrees/r7-windows-final` 仍登记在独立 detached 工作树中。未进入、未修改、未重建该树；其 60 文件证据仅作为已归档输入事实。
- 随后本地出现 Windows 暂存目录 `research/dsh-compatibility/round-8/windows/w8w-20261220-022948/`；L1 末次只读核验发现部分补丁应用、包清单审计、组合文件列表及五个 `.tgz`，另有 rc.3/rc.4 Notifier 专用 profile 日志。但它没有完整 W1 README/results、最终 SHA256SUMS、官方宿主制品/锁定依赖来源、选定制品确认或全部包的对照矩阵；日志还显示 Notifier pending 等待 `webServer`。该目录因此仅是部分执行材料，不算 Windows 的最终交接/被选候选；详见第 5 节。未据此选择或替换候选，也不推断另一执行对话实时状态。
- 只读复核了第六轮 Linux 阶段一、启动加固报告、Compose、bootstrap、Dockerfile、prepare、runner、cleanup、010/020/021/030/031 作业，以及网络检查、主机兼容对照与 Windows 第七轮报告。

## 2. 恢复的历史边界及候选核验

### 原始 34 文件批次：冻结、不复用

`r6l-20261218-1409` 是基线 `952447f9...` + P 的旧 rc.3 批次，P 为 34 文件、`+253/-73`，sha256 `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F`。它保有独立输入、控制脚本、作业队列、manifest 和 READY TO BOOTSTRAP 历史状态；截至既有记录从未实际 bootstrap、pull、build、run 或执行门禁。其本地 manifest SHA-256 为 `CDB21B48F8FE779CB6E59A4E30DB4DE73E8C78436AA5A1F40D1228B0495EF7FD`。

原批的内容、命名、目录、脚本与证据均冻结。不得把它当作第七轮组合候选，不覆盖或迁移其中任何内容。L1 没有验证其远端当前占用或现状；那必须在另行授权后检查。

### 第七轮 60 文件候选：设计新批次，不能凭树对象重建

第七轮组合树 `8db38dc3f1f0fd2480db222101d95cd678a2a202` 是 tree object，不是 commit；最终组合差异 60 项、`+2228/-136`，含 8 个新增未跟踪文件。其冻结组成顺序为 `952447f9... → P → A → A2 → B`。本地复核到 [P](../../../../rc3-acceptance/stabilization/rc3-stabilization.patch)、[A](../../../../rc3-acceptance/round-6/windows/r6w-20261218-1105/patches/A-windows-gate.patch)、[A2](../../../../rc3-acceptance/round-7/windows/r7w-20261218-1409/patches/A2-windows-posix-fixture-and-mcp-isolation.patch)、[B](../../../../rc3-acceptance/round-6/windows/r6w-20261218-1105/patches/B-provider-usage-usg-bug-01.patch) 四个 patch 的实际 sha256 均与归档一致：

| 顺序 | 补丁 | SHA-256 | 当前用途 |
|---:|---|---|---|
| 1 | `research/rc3-acceptance/stabilization/rc3-stabilization.patch`（P） | `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F` | 原 34 文件候选 |
| 2 | `research/rc3-acceptance/round-6/windows/r6w-20261218-1105/patches/A-windows-gate.patch` | `187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF` | Windows A 增量 |
| 3 | `research/rc3-acceptance/round-7/windows/r7w-20261218-1409/patches/A2-windows-posix-fixture-and-mcp-isolation.patch` | `6B2D764DDD4B71A39F4F3135DE6678D29A94D23560371EC163842FA651460FCE` | 第七轮唯一新增候选 |
| 4 | `research/rc3-acceptance/round-6/windows/r6w-20261218-1105/patches/B-provider-usage-usg-bug-01.patch` | `41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791` | Windows B 增量 |

Windows 暂存目录 `w8w-20261220-022948/patches.json` 记录 P/A/A2/B 的 check/apply 均为 exit 0，并列出 8 个新增文件；`tree.txt` 写入基线 tree `9a4ba555e0381bbfeca402e658212473bb5ad01d`，并非最终组合 tree。其 `package-manifest-audit.json` 记录五包版本为 `0.2.13`、四功能包 peer 锁 `0.3.0-rc.3`、`enginesDsh=null`，且 `candidateTgzAvailable=false`；实际 artifacts 中五个 0.2.13 tarball 哈希与旧 `research/rc3/packs` 对应。两个 Notifier profile 的 package.json/log 显示均指向旧 `research/rc3-acceptance/artifacts` 路径，宿主启动日志均为 pending 等待 `webServer`；未见此暂存包与完整第七轮树或最终 Windows 选择之间的证明。故这些是部分执行/旧包暂存证据，不是已选定的第八轮交付，Linux 不得直接采用。只读复算到暂存 tarball 为：MCP Manager 330,992 bytes / `FE2A7D6889DC39129C92735B410374AF48BAF2F574F886E7179C1B50310F1CA4`；Notifier 411,593 / `1C841B313318B20CE17BF4496FA6D2B5CD9C3E2ABC608DC5F8197C276B0EE558`；Plugins All 6,838 / `E59629DC343B01C1BDE6D2C9CB2C89C3A4A5B632C6B63C5EDE32FEC72C5DE1D5`；Provider Usage 425,528 / `6C6DA499BB4398FB38E9AD842E9A0E1E06524331CF05CD7B7A41CAF6888F9020`；Verify Isolated 100,302 / `120A09F8C41ECC8035B5C67D11F8DFC913A2FD1485DA16ADB6583D20B611D46E`。这些值只用于识别不应误收的暂存文件，绝非 r8l 目标清单或接受收据。

逐层哈希校验通过仅证明本地四份冻结补丁与归档一致，不代表第八轮 Windows 已选定它们对应的 Linux 输入或最终 tgz。Windows 完整树证据仍应以 [第七轮 artifacts/final-combined-files.tsv](../../../../rc3-acceptance/round-7/windows/r7w-20261218-1409/artifacts/final-combined-files.tsv) 等归档为准，不可用 `git diff` 单独代替；不在本阶段新建 checkout、重放补丁或重建 tarball。

## 3. 第六轮环境设计审查与适用边界

第六轮设计值得保留的安全原则：Compose 专用 project/image/network/container 名；Ubuntu 24.04 固定 digest；Node v24.24.0 与 pnpm 11.21.0 固定；非 root `1000:1001`；只读 rootfs、`cap_drop: ALL`、`no-new-privileges`、资源上限；只挂 `input:ro`、`work`、`reports`；不挂宿主 home、业务目录或 Docker socket、不发布宿主端口；prepare 只负责受控联网依赖准备；正式 runner `network_mode: none` 并串行处理重型作业；manifest、外部可信 SHA 锚、路径检查、失败保留证据和仅本批资源清理。

已有加固证据仅为静态/客户端检查：15 个旧批次文件的历史 manifest 记录、各 9 个脚本的历史 `bash -n` 记录，以及本地 Compose v5.8.1、远端 Compose v2.40.3 的历史 `config` 与契约检查。它们不是本轮运行，也不证明当前 NAS 状态、Docker daemon/BuildKit 可用、容器可出网、镜像本地存在或当前制品完整。

这些脚本不能原样用于 r8l：

1. `bootstrap.sh` 将 `BATCH_ID`、远端绝对目录、固定 Docker 名称、8 个 pin 和 P 的 hash 写死；输入目录精确限定为旧三文件；fresh/resume 逻辑也按旧批次语义校验。不得用参数覆盖或直接改旧批控制文件来迁就新候选。
2. 旧 manifest 只包含 baseline bundle + 单一 `candidate.patch`，不含 A/A2/B 或五个 Windows 选定 tarball。新 manifest 必须覆盖所有控制文件、基线/增量输入、五个原样 tarball、宿主版本包及锁定依赖清单；先收到材料并核对来源后，才生成实际字节数与 SHA-256。
3. `prepare.sh` 复原 main 和单个 P 候选，再对两个源码树执行 frozen install；它没有按 P→A→A2→B 重建/核对 60 文件树，也没有双 DSH 宿主离线安装所需的独立依赖闭包。
4. 旧 `runner.sh` 虽离线、串行，但作业仅针对源码仓库的 R5 目标及 `gate:full`，不包含 rc.3/rc.4 官方兼容预检、相同五个 tgz 的隔离安装/启用/加载，也没有双版本结果矩阵。
5. 旧清理脚本以旧 project、镜像、网络及容器名为目标。r8l 必须使用新批唯一命名，只允许触碰该批容器、网络及专用镜像；不准借 `down`、prune 或 volume 操作触及旧批次/业务资源。Docker base layers 和 BuildKit cache 落入共享 daemon data-root，无法按批次完全隔离，需作为资源风险明确告知。
6. `docker pull` 由 daemon 执行，不受 bootstrap 的 build/prepare 命令级代理影响。历史网络证据和 12 月 20 日 WLAN/SSH 成功只是历史主机探测；不证明当前可用，也不授权本轮探网或访问 7890。默认不得配置代理；若日后获准执行，任一网络失败先停并留证，不自动改网、换源、重试或清理。

## 4. r8l 新批次隔离蓝图（尚未实例化）

以下是收到正式输入后的设计，不是 NAS 路径存在证明、已部署 Compose 或启动授权。

| 项目 | 建议值/设计 | 冻结时机 |
|---|---|---|
| 本地档案 | `research/dsh-compatibility/round-8/linux/r8l-20261220-0229/` | 已创建文档目录；仅本地材料 |
| 远端批次 | `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/` | 需 L2 主机/路径/占用核验及用户明确授权后再创建 |
| Compose project | `dshhub-linux-ci-r8l-20261220-0229` | 新批 manifest 和资源冲突检查后 |
| 专用镜像/tag | `dshhub-linux-ci:r8l-20261220-0229` | 固定 Ubuntu digest、Node/pnpm 来源确认后 |
| 专用 bridge | `dshhub-linux-ci-r8l-20261220-0229-net` | 只供临时 prepare 使用；runner 不接网络 |
| 容器 | prepare + 单个 offline serial runner | 不要并行运行两个 DSH 宿主；在 runner 内按 rc.3、rc.4 顺序执行 |
| 输入 | `input/` 只读、逐文件 manifest/hash；不得接受软链或多余文件 | Windows 交付内容/来源/版本都核验后 |
| 可写目录 | 仅 `work/`、`reports/`，uid/gid 1000:1001 | L2 复核容量、权限后 |
| 临时状态 | 两版分别使用独立 `DSH_HOME`、profile、HOME/XDG、pnpm store/缓存隔离槽、TMP/TEMP/TMPDIR 与 loopback 端口 | 写入本轮 runner 脚本并静态验证后 |
| 资源上限 | 每容器初始不高于 2 CPU、3 GiB、512 PID；无 swap 扩张；重型作业严格串行。旧 bootstrap 的主机最低预检为 2 CPU、4 GiB RAM、Docker root 至少 4 GiB 可用 | 现场复核后可降低，不得无授权放宽；低于最低值/空间不够即停 |
| 宿主权限 | 无 privileged、capabilities 全丢弃、只读 rootfs、no-new-privileges、无 socket/device/额外 bind mount、无端口映射、无自动重启 | Compose 生效配置契约通过后，用户另行授权才可启动 |

推荐的新批输入布局：`input/control`（不挂容器）、`input/source`（基线 bundle + P/A/A2/B 重建材料及最终树清单）、`input/artifacts`（Windows 选定的五个原样 tgz 与校验表）、`input/hosts`（rc.3/rc.4 官方宿主包、来源及锁定依赖/完整性记录）。如 Windows 提供可以复现同一 60 文件树的完整、经过校验快照，可作为来源补充，但不能把它当作 commit；须仍有逐文件清单和与树/制品关系的证明。上述布局须在 Windows 交接后进一步定稿，本轮没有创建空壳目录或 control 脚本。

双版本应在同一 runner 内顺序测试，但各自使用独立且可销毁的 `DSH_HOME`/profile、依赖安装根、配置/cache/temp/端口；两个测试轮次之间不复用用户目录或运行态数据。五个 tgz 始终只读，通过同一 SHA-256 清单定位；官方宿主依赖分别固定在 rc.3/rc.4 槽，不把一侧的 `node_modules`、插件状态、lock/cache 复制给另一侧。端口只在容器 loopback 上绑定，不映射到宿主。

## 5. Windows 制品交接要求（当前全部待交付）

权威交接格式和 Windows 侧验证步骤以 [第八轮 Windows 任务](../../../../../handoff/07-windows-rc4.md) 为准；逐项接收状态见本目录 [输入交接清单](input-handoff-checklist.md)。本地需要等 Windows 执行者给出其选定的那一套，不得从旧 `worktrees/r7-windows-final` 自行 `pnpm pack`、重打包、选择替代包或推断候选。至少需以下证据：

1. **选择声明**：明示 Linux 复核的候选/组合树是基线 `952447f9...` + P→A→A2→B（若 Windows 最终选择不同则列明）；树对象仍为 `8db38dc3...` 时，附 60 项完整路径/状态清单，并区分 52 个已跟踪修改与 8 个新增未跟踪文件。标出工作树与源目录仅作来源说明，不假称树对象是提交。
2. **五个原样 tgz**：四个功能包 + `dsh-plugins-all` 的完整包名、版本、文件名、字节数、SHA-256、Windows 产出路径、产生时间与产物关联证据。每个文件在交接前后复算 hash；Linux 仅复制字节且只读使用，禁止重建、解包后重包或替换。
3. **依赖与分发来源**：各 tgz 内的 manifest、catalog、精确 peer/`engines.dsh`、聚合子包依赖与预期解析结果；所有实际解析的五包版本/路径须指向同批 tgz，不得退回 registry 中同名旧包。列出外部依赖、registry/源、版本、lockfile/integrity/sha256 和下载方式；不传令牌、私有 `.npmrc`、凭据或个人配置。
4. **两版官方 DSH**：精确 `@deepseek-ai` 宿主 package 版本、官方发行文件/路径、registry tarball integrity 与 SHA-256、Node 目标及实际运行方式；Cordis 实际版本与来源；rc.3、rc.4 槽依赖闭包或能离线准备它们的可追溯 lock/清单。桌面 `app.asar` 静态代码样本不能当 Linux 官方宿主安装制品。
5. **结果对照**：Windows 每版的宿主官方兼容判定、四功能包与聚合的安装/启用/启动/子包激活阶段、命令/退出码/实际解析路径、阻断和未测原因。Linux 使用同一状态字段；Windows 的宿主/UI 结果不由 Linux 替代。

需逐项交接、逐项哈希核验并留 receipt 后才能冻结新批 manifest。如果仅有 tgz 而缺来源/integrity/安装所需依赖锁定材料，先登记为“不完整，不能启动”；绝不通过联网临时解析不确定依赖来填空。

## 6. 准备就绪后的步骤、成功判据与对照记录

下列内容是未来执行顺序，当前未授权：

### 实际启动前逐项清单（目前未执行）

- [ ] Windows W1 明确选择候选，提交五个原样 tgz、两个官方宿主完整性/来源记录、锁定依赖来源及 W1 结果；逐项接收并复算 SHA-256。缺任一项，不启动。
- [ ] 用户明确授权 L2。按授权检查主机身份、真实路径、卷/属主/空间/内存/CPU、已有容器/网络/镜像 tag 占用、Compose/daemon 能力；发现身份变化、路径冲突、容量不足或名称已占用即停止。不得探测 NAS 出网或重做 34 号审计。
- [ ] 本地冻结新批输入和控制 manifest，明确可信外部哈希锚；验证精确文件集合、大小、sha256、普通文件/无软链。离线 `bash -n`、Compose `config`、服务清单和有效配置契约全部核对；任何契约差异先停，不修远端现场。
- [ ] 核对 r8l 独立 Compose project/tag/network/container 名唯一，与 r6l 旧批名称严格不同；只读 input、只写 work/reports、非 root、capabilities 丢弃、只读 rootfs、无 socket/device/额外 bind/端口、prepare 专用 bridge、runner none、资源限额及 no-restart 均须在生效 JSON 上断言。
- [ ] 用户单独明确授权 L3 bootstrap/prepare。默认不带代理；先试已锁定基础镜像的规定来源。daemon pull、build 或 prepare 失败只保留终端与原始报告，不自动 fallback、换源、加代理、重试或清理。禁止在 runner 上放开网络。
- [ ] 只有 `bootstrap-result=READY`、准备阶段全部 exit 0、固定镜像与隔离 inspect 契约通过、输入/宿主/插件依赖来源复核无误，才允许后续获准的双版本 runner。每版 DSH_HOME/profile/cache/tmp/port 分开，rc.3 完成后再 rc.4；任一步失败则下游未测。
- [ ] 运行结束后先停止投递、等待队列无 pending/running，封存原始报告与哈希、比较主机容器/网络快照；需清理时也必须另有授权，只调用 r8l 精确清理入口，不删 work/reports/attempts，不 prune、不碰 base/cache/volume/r6l/业务容器。

1. **L2 前置复核**：经另行明确授权，用户本人按需要处理 SSH/sudo；只核实主机身份、真实路径/挂载/属主、空间/内存/CPU、当前容器/网络/镜像占用、Compose/daemon 能力、候选输入及远端 manifest。已记录 34 号审计无需重跑；历史 WLAN/SSH 成功不构成当前状态证明。只在新批目录落获准文件，不触碰 r6l、业务容器、系统网络或 daemon 配置。若 NAS 预检无法访问或需要 root 权限，先交由用户本人按另行批准的逐项命令执行；本 Agent 不索取凭据。
2. **发布/冻结 manifest**：在本地 L1 控制副本上锁定 batch id、文件清单/大小/SHA-256、四补丁或完整组合树来源、五个 tgz 与宿主/依赖制品；验证文件全是常规文件、无软链、无多余项；对 control 逐个 `bash -n`、Compose config/服务列表和生效配置契约做本地静态检查。生成 manifest 摘要后再由人工从可信本地记录核验；不以 manifest 自身声明代替信任锚。
3. **受控 prepare**：只有另行授权启动时，先检查 pinned Ubuntu digest 的 daemon 本地可用性。pull/build/prepare 任一失败即保存原始终端输出与对应日志，不做自动 fallback；不得使用 r6 的 `--resume` 逻辑或旧资源名。联网范围只限一次 prepare 获取已列明的依赖/提取 Windows 交付文件；实际 DSH 启动/插件安装/检查 runner 保持网络断开。若官方安装/激活不可在这种离线模型中运行，记录阻塞，禁止给 runner 开网。
4. **只读输入和源码还原验收**：容器内对输入再次算 hash；从正式基线逐份 apply P→A→A2→B，逐份 check/校验对象及最终 60 项路径、内容/hash；验证该组合与 Windows 的树证据一致。tgz 无需再由 Linux 生成；逐包 tar 元数据、包内版本与声明应与 manifest 相符。
5. **受控双宿主检查**：一份 runner 顺序开两个隔离 case，各用同一 Node v24.24.0 和同一五个 tgz，分别安装官方 rc.3 与 rc.4。每版记录实际 `dsh`/Node/pnpm/Cordis/宿主与插件路径、registry/tarball/integrity、官方兼容预检结果、四功能包及聚合包判断、单包 Notifier 与聚合安装代表路径、安装→启用→启动→实际子包激活状态；下游被阻断一律未测，不强行加载。不调用真实账户、付费模型或外部凭据。仅 L3 后续授权覆盖的最小验证，L1 不执行。
6. **交叉对照与封存**：按 Windows 同样的列逐行比较同一包哈希和解析版本，区分 catalog/宿主版本差异、依赖来源、Linux 平台限制、历史失败与新回归。报告通过/失败/阻塞/未测、命令、exit、日志、版本与复现条件。任何真实 DSH UI、Windows 桌面体验或托管 CI 仍为另行证据，Ubuntu 结果不能替代。

### 建议最小成功判据

- 远端 manifest 全部字节/哈希匹配，基线与 60 文件树来源/文件清单一致；所有五个 tgz 在每版使用的 SHA-256 完全相同，来源和实际解析路径可追溯。
- Ubuntu 24.04 amd64、Node v24.24.0、pnpm 11.21.0、宿主与 Cordis 实际版本都记录齐全；各 case 的 `DSH_HOME`、profile、缓存、临时路径和端口互斥，runner 网络确认为 none，实际没有宿主端口映射/Socket。
- 对每一版本分别留下官方兼容判断；Notifer 代表单包和 Plugins All 安装路径可明确标示每一步状态；不允许把“已安装”推为“已启用/已启动/已激活”。任一版本阻断时，下游记未测，不以另一版通过推断兼容。
- Linux 输出与 Windows W1 输入哈希、选定包版本和结果矩阵逐项相同；只比较并解释平台差异，不静默把未测归为通过。
- 完整门禁仅为另行明确授权后对指定树执行；不得因本轮双宿主安装对照成功就宣称完整 Linux gate、CI 或发布通过。

旧 Dockerfile 通过固定 Node tarball hash 与固定 pnpm 版本保留了部分供应链校验，但 Ubuntu apt 包按当时可见索引解析、全局 pnpm 通过 npm 包名版本安装；不能把 Ubuntu image digest 等同于完整构建依赖闭包锁定。新批 manifest/报告须注明 apt 索引与包版本、Node tarball 校验值、pnpm 包来源/integrity、构建日期和 registry/源，记录每个实际解析的 DSH/Cordis/插件依赖版本。L1 不联网填补或重算这些锁。

第六轮 prepare 的成功前置隐含“宿主安装文件可通过 frozen lock/受控路径完整获取”，而 Linux 目标双版本要求把 rc.3/rc.4 宿主与同批插件放入离线 runner。若官方安装不提供可验证的 lock/integrity 或离线可装依赖闭包，不能假定 `node_modules` 目录现成即充分：先报告安装方法与供应链证据上的阻塞，不在 runner 开网，不接受 Windows 当前错误探针或 profile dump 代替。未来控制脚本应把“文件完整性/隔离可执行”与“官方兼容判定”分开报告，避免误把安装失败/探针异常解释成 peer 兼容结论。

## 7. 停止条件、局部回退和待用户操作

**立刻停止受影响路径**：Windows 交接缺失/来源无法确认/哈希不符；无法证明 tgz 与所选 60 文件候选相对应；宿主版本、依赖解析或 registry 来源不明确；rc.3/rc.4 环境不能完全隔离；Compose 实际挂载/权限/资源契约不符；Docker 名称冲突；当前主机/目录/空间/身份与授权证据不符；需要改共享 Docker daemon、Clash、DNS、IPv6、防火墙、代理监听、业务容器或系统权限；需要 runner 联网/真实凭据；数据、权限或回退风险不可控；同一阻塞无新证据。保存终端输出和日志，不继续覆盖/重试。

若未来获准启动：只可通过本批固定路径的受审 `cleanup.sh` 清理本批 project 的 prepare/runner 容器、bridge 与专用 image tag；不得 prune、删除 base image、BuildKit cache、volume、旧 r6 资源或任何业务容器。清理前要求 runner 队列无 pending/running，封存报告并比较宿主容器/网络快照；清理失败保持现场并交回用户处理。`work/`、`reports/`、失败 attempts 和交接原件不清除。若误触或发现本批资源已存在，不覆盖、不 `down`、不 resume，停下并核实来源。

当前必须等待：Windows 选定的五个原始 tgz 和每项哈希；候选/树选择及 P/A/A2/B 关系确认；两个官方宿主安装材料与完整性；受控依赖清单/锁定材料；Windows W1 兼容矩阵和对比命令；用户对 L2 远端核验、L3 bootstrap/prepare、容器运行及后续 Linux 双版本验证的逐阶段明确授权。其间保持本地准备档案，不联系 NAS，不补网测，不改任何源。

## 8. 本轮证据索引

- 本任务与阶段界线：[07-linux-rc4.md](../../../../../handoff/07-linux-rc4.md)、[原 Linux 环境任务](../../../../../handoff/03-lab-host-ubuntu.md)。
- 历史启动设计与报告：[r6 启动加固](../../../../rc3-acceptance/round-6/linux/r6l-20261218-1409/stage-1-startup-hardening.md)、[r6 control README](../../../../rc3-acceptance/round-6/linux/r6l-20261218-1409/control/README.md)、[r6 manifest](../../../../rc3-acceptance/round-6/linux/r6l-20261218-1409/control/manifest.json)、[r6 Compose](../../../../rc3-acceptance/round-6/linux/r6l-20261218-1409/control/compose.yml)。本地哈希/路径静态核对不是远端再验证。
- 网络历史边界：[网络预检摘要](../../../../rc3-acceptance/round-6/linux/r6l-20261218-1409/network-review/README.md)、[12 月 20 日局域网检查](../../../../rc3-acceptance/2026-12-20-lab-host-lan.md)、[lab-host 基础设施交接](WORKSPACE/lab-host/handoff/README.md)。本轮不复查、不连接。
- 宿主版本静态证据：[rc.3/rc.4 对照](../../../2026-12-20-rc3-rc4.md)。代码归一化相同并不能推出安装/加载兼容；四个包的 peer 对 rc.4 风险仍待实测。
- Windows 候选归档：[第七轮结果](../../../../rc3-acceptance/round-7/windows/r7w-20261218-1409/README.md)、[逐文件最终组合清单](../../../../rc3-acceptance/round-7/windows/r7w-20261218-1409/artifacts/final-combined-files.tsv)、[Windows SHA256SUMS](../../../../rc3-acceptance/round-7/windows/r7w-20261218-1409/SHA256SUMS.txt)。这些是历史候选证据，不是第八轮制品交接。
