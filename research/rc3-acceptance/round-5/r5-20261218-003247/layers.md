# L0–L7 分层核验（第五轮）

本轮只读验收：主线 `952447f9eda5ad6f388d12484fc1238dfe413d06` + `research/rc3-acceptance/stabilization/rc3-stabilization.patch`（SHA-256 `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F`，34 文件，+253/-73）。在一次性 worktree 中 `git apply --check` 与实际应用均为 exit 0；`git patch-id --stable` 为 `cd48850d7f76a14edd6c5a739b6c8732c4613853`，与 R4 候选一致。下面把代码层次与执行路径分开记：通过编译不代表真实宿主闭环，沿用 R4 的问题也不因本轮门禁变绿而消失。

## 总表

| 层 | 实际对象/调用路径 | 本轮证据 | 结论与阻塞 |
|---|---|---|---|
| L0 运行时 | Node → pnpm shim → workspace scripts → 绝对路径 DSH 0.3.0-rc.3 / Cordis 4.2.1 | `logs/preflight-isolation.json`、`logs/install-*.log`、`logs/gates-results.txt` | 隔离前提成立。Node 26.15.0 与 CI Node 24 不同；Linux 仅代表脚本的 Node24 WSL 部分对照，未跑全量 CI。 |
| L1 宿主接口与装配 | profile → `cordis.patch.yml` → 包根 `lib/index.js`（导出 `apply`）；UI 经 `./client` | `pnpm build/typecheck/contract` exit 0；`verify-host-seams` exit 0（388 文件、46 组）；R4 实机证据仍适用 | 未见新的公共宿主接缝缺陷；未重跑完整客户端业务矩阵。 |
| L2 shared | 五个包的宿主与客户端共享代码；esbuild 内联，类型 d.ts 复制入包 | `verify-shared-fanin` exit 0（值面 10 模块/26 包引用，类型面 0）；与 upstream `fb6383ad` 无 diff | 消费者真实，未发现 shared 自身的共性故障；保持原样。 |
| L3 构建与制品 | shared tsc → 每包 esbuild 内联 → tarball → aggregate tgz | build/typecheck/pack:check/aggregate:check exit 0；`artifacts/aggregate-audit.json` | 四个子包与聚合 bytes 与当前候选构建一致；Windows `verify:npmlayout` exit 1 是启动器缺口，不是制品坏。 |
| L4 契约、测试与 CI | vitest 分包、`test:contract`、本地 `local-gate`、Ubuntu Node 24 CI 定义 | `logs/gates-results.txt`、`logs/gates-extra-results.txt`、`failures.md` | 构建/类型/契约等快线通过；分包测试不绿（Windows 36 fail/8593 pass/23 skip），另有 3 个平台门禁故障和 `local-gate` exit 2；Linux/Node24 只完成代表脚本部分对照，不能由 Windows 直接推断。 |
| L5 插件业务 | Notifier、MCP Manager、Provider Usage、Verify Isolated 的源码与实机路径 | 本轮仅定向取 MCP 可见性、ACL；其余沿用 R4 证据 | 公共基础修好不代表业务 bug 消失；R4 的 HIGH/Medium 未随补丁关闭。 |
| L6 聚合集成 | `@wingsky-1/dsh-plugins-all` 依赖四个精确 `0.2.13` 传递包 | `artifacts/aggregate-audit.json`；R4 默认源/本地 registry 记录（历史证据） | 包内容正确但默认源同名旧包仍使官方 add 回滚；浮窗层叠等 UI 问题归 L6，本轮不扩展。 |
| L7 独立发行 | `.github/workflows/release.yml`，tag/dispatch，`publish-if-missing.ts`，npm 分发 | workflow 静态读取；R4 安装证据 | 发布阻塞=未关闭 HIGH + 版本/来源策略；不能只上传未变 aggregate。 |

## L0 运行时与隔离

- OS 为 Windows 11；Node `v26.15.0`；DSH 是任务指定的 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`，包版本 `0.3.0-rc.3`；Cordis 解析为 `@deepseek-ai/cordis 4.2.1`。未调用桌面日常 `dsh.cmd`。
- 本轮实际用 `scripts/shim/pnpm.cmd`（用 Node 直接跑 pnpm 的 JS 入口）。`pnpm --version` 的 wrapper 报告 11.25.0，install 自报使用包内锁定的 pnpm `11.21.0`（根 `packageManager: pnpm@11.21.0`）。这是两把不同的入口事实。
- `scripts/preflight-isolation.mjs`（在空 cwd，独立 home/agents/profile 环境）exit 0：resolvedHome/resolvedAgents 等于注入的临时值；profile 在临时 home 下；两 home 都在本轮 `temp/`；均不同于用户默认 home/agents；cwd 空且祖先无 `.git`。只读取了日常 profiles 元数据（count=2），未读取内容、未发现 r5 profile 名。证据：`logs/preflight-isolation.json`。
- `pnpm install --offline --frozen-lockfile` 在 base/cand 两个一次性 worktree 各 exit 0（日志 `install-base.log`、`install-cand.log`；共享本机只读内容仓库 `D:\\.pnpm-store\\v11`）。prepare 的 `lefthook install` 写入的是 git 公共元数据中的 hook（不是 main 工作树文件）；未提交、未改 tracked 文件。最终 main `git status --porcelain` 为空。
- CI 实际锁定 Ubuntu + Node 24（`ci.yml:761/801`、`release.yml:75/136`），本机是 Windows + Node 26。故 Windows 的 ENOENT/EINVAL/权限位断言和 CI 结果必须分栏，不把本机失败说成 CI 必红。

## L1 宿主接口、装配与候选边界

- 包的发布字段：四个功能包 `main: lib/index.js`，根导出 `types: ./lib/index.d.ts, default: ./lib/index.js`；mcp/notifier/usage 另暴露 `./client`。verify-isolated 随包带 `skills/`，没有 client 导出。aggregate 只有根导出。运行时依赖为空（`dependencies` 未设），第三方代码由构建期内联；故真实路径是 DSH 读 `cordis.patch.yml`/profile 装配后加载包产物，而不是从 npm 再解析一批运行库。
- 候选 34 文件拆为：业务运行源码 6（MCP quick-add/routes-controllers，Notifier client，Usage client/settings/ui-config）；verify-isolated 工具脚本 4；仓内构建/静态检查 3（host-service-diff、pack-check、plugin-locale）；测试 21。`shared/`、`scripts/build`、`.github/workflows` 相对 upstream `fb6383ad` 没有改动；根 `package.json` 也没有改动。
- 真实装配前提有两层：`pnpm build` 生成五个包及 shared 声明；`pnpm typecheck`/`pnpm contract`/`verify-host-seams` 静态通过。后者扫 388 文件、46 组，动态 on 首参 15 处仅观察；R5 方法调用 29 处未命中 0，无类型服务 9 个仅观察。静态门禁不是实机调用。
- 本轮主控没有扩展重跑 82 场景；仅一个宿主子代理按任务许可取 MCP 可见性和 ACL，结果单独保存在 `subagents/host-probe/REPORT.md` 并由主控在 `failures.md`/`decisions.md` 引用。R4 的实机闭环仍是历史证据，不能宣称本轮全量重验。

## L2 shared：真实消费者与构建接缝

`verify-shared-fanin` 在候选 build 后 exit 0（`logs/extra-sharedFanin.log`）；消费者是派生值，不按目录猜：

| shared 模块 | 实际使用包 |
|---|---|
| client/ensure-style.js | mcp-manager, notifier, provider-usage |
| client/i18n.js | mcp-manager, provider-usage |
| client/ui/index.js | mcp-manager, notifier, provider-usage |
| dsh-home.js | mcp-manager, notifier, provider-usage |
| host-utils.js | mcp-manager, notifier, provider-usage |
| paths.js | mcp-manager, notifier |
| settings-namespace.js | mcp-manager, provider-usage |
| sse-hub.js | mcp-manager, notifier |
| upgrade-chain.js | mcp-manager, notifier, provider-usage |
| upgrade-tick.js | mcp-manager, notifier, provider-usage |

类型面为 0。`shared/tsconfig.json` 在源码树原地 emit `.js/.d.ts`（gitignore），`scripts/build/bundle-host.ts` 经 esbuild 把运行时相对引用内联进包，并复制声明、LICENSE、契约外壳；`collect-licenses.ts` 归集 esbuild 内联依赖。因此发布物不需要 `@wingsky-1/dsh-shared` 运行时包。

**复现前置**：在未 build 的 main 上直接跑 `verify-shared-fanin` 会 exit 2（`shared/ 下没有任何 .js/.d.ts 模块`，fail-closed），不是「没有消费者」，也不能据此判产品故障。必须先 build shared。本轮 build 后的 exit 0 才有效。`pack:check` 的 exit 0 与 `verify:npmlayout` 的 Windows exit 1 分开记。

相对 upstream 的文件面 diff 显示 `shared`、build/gate/release 脚本、workflows、根 package.json 均与 `fb6383ad` 一致（适配差异在 packages、锁文件、workspace catalog 等）。所以新增的 Windows 门禁故障是**继承上游工具的平台缺口**，不是本轮候选 patch 新引入；这既不免除修复，也不代表 Ubuntu CI 已红。

## L3 构建、包清单与聚合制品

- `pnpm build` exit 0（5.1s）、`pnpm typecheck` exit 0（3.1s）、`pnpm pack:check` exit 0（4.5s）、`pnpm aggregate:check` exit 0（1.6s）、`pnpm contract` exit 0。`pack:check` 报告五包 tarball 完整且 aggregate 与子包一致（`logs/gate-packCheck.log`、`logs/extra-contract.log`）。
- `artifacts/aggregate-audit.json` 独立性核对：五包 tgz 的 SHA-256/大小对 R4 归档和 r4 logs 完全一致；解包每个 `lib/index.js` 与当前候选重新 build 的哈希逐个一致；name/version 与源 manifest 一致。结论是「不是构建 bytes 错」。完整 SHA-256 见该 JSON；五个文件：mcp 331183B、notifier 411598B、usage 425985B、verify 100688B、aggregate 6838B，版本全部 0.2.13。
- aggregate `@wingsky-1/dsh-plugins-all` 的唯一 dependencies 是四个 `@wingsky-1/dsh-{notifier,provider-usage,mcp-manager,verify-isolated}` 精确 `0.2.13`，聚合自身无 peer；四个子包 `dependencies` 为空、只留 peer。mcp/notifier/usage 分别 14/12/10 个 peer（react ^18.2.0、cordis 4.2.1、dsh-* 0.3.0-rc.3 余项），verify 1 个 dsh rc peer。与 workspace catalog 的锁步版本一致，未发现包版本/依赖清单漂移。
- 发布物按 `package.json files` 收 `lib`、locale、`shared/**/*.d.ts`、`cordis.patch.yml` 等；shared 的 JS 被内联到 lib，声明才随包。mcp/usage/notifier 客户端由 `build-client.ts` 生成，host 由 `bundle-host.ts` 包；aggregate 由 `build.ts` 生成根 patch/bundle。`pack:check` 正是查发布断链，所以其 exit 0 是本轮可用的制品证据。
- **已知缺口**：`pnpm verify:npmlayout` 在 Windows exit 1，四包都报 `spawnSync pnpm ENOENT`（`logs/extra-npmLayout.log`）；根因 `scripts/gate/verify-npm-layout.ts:201` 直接 `execFileSync("pnpm", ...)`，Windows 只有 `pnpm.cmd`。同模式的 `scripts/release/collect-tgz-evidence.mjs:161` 也是平台脆弱点。该命令在 CI/release 的 ubuntu 上是另一个执行环境；本轮未得到 Linux 实测，因此只能说「Windows 无法完成布局放行」，不能说制品本身坏，也不能宣称 release 路径已验绿。

## L4 契约、测试与 CI 的实际路径

实测（cand-wt，build 槽 `logs/gates-results.txt`）：`pnpm build` **0**、`pnpm typecheck` **0**、`pnpm typecheck:scripts` **0**、`pnpm lint` **0**、`pnpm test:contract` **0**、`pnpm pack:check` **0**、`pnpm test` **1**、`pnpm -r --no-bail --filter !dsh-plugin-hub run test` **1**。另外 24 条 CI-like 门禁（`logs/gates-extra-results.txt`）21 条 exit 0，3 条 exit 1：dir-imports hard、dir-imports soft、verify:npmlayout。三条均在 `failures.md` R5-GATE-01/02 有最小复现；exit 1 不当作产品已通过，也不当作 CI 判红。

分包结果（`logs/gate-test-nobail.log`）为 candidate 36 fail / 8593 pass / 23 skip；baseline 64 fail / 8550 pass / 33 skip（`logs/base-test-nobail.log`）。但候选同时修改了测试源码（21 个测试文件），所以差 28 个失败不能概括成「补丁修复 28 个产品缺陷」。Notifier 重跑出现 16/18 两个计数（时序轮换），说明 35→36 的净差不能作稳定性指标。逐文件簇见 `failures.md`。

**本地 gate 的真实入口**：`pnpm gate:changed` 经 `local-gate.mjs` 的 `PNPM` 常量（`:49`：win32 选 `pnpm.cmd`）与 `spawnSync`（`:316`）启步。本机真实运行 exit **2**：首步 build `spawnSync pnpm.cmd EINVAL`，GATE-FAULT，其余 40 步 skip（`logs/localgate-changed.log`）。exit 2 是 fail-closed，不能当通过；它阻止 Windows 本地用正式 gate 完成放行，但不改变 Ubuntu CI 的定义。

**CI/release 调用面对照**（静态读 workflow，未触发远程）：
- `.github/workflows/ci.yml` 全部 `ubuntu-latest` + Node 24；repo-gate 依次跑 install，dir-imports、export-surface、shared-fanin、host-seams、usage-shape 等常驻闸；`:884-893` 先构建 test:scripts 前置包，`:936` pack:check，`:948` verify:npmlayout，`:954` aggregate:check，`:963` `pnpm test:scripts`，`:966` typecheck:scripts，`:969` lint，`:976` format:check，后面 forbid/docs/coverage/prose/vendored 等。分包 `test` 在 build-test matrix 中，不在 repo-gate 中。
- `release.yml`（Ubuntu+Node24）发布前有 install/build、`:154/157` dir-imports、`:178` test:contract、`:181` pack:check、`:185` verify:npmlayout、aggregate:check、docs:check 等；**没有** `test:scripts`。test:scripts 由 CI repo-gate 保证，可以说「release 任务本身不跑 script self-test，依赖它的 CI precheck 把关」，不能说全套 CI 不含它。
- `test:scripts` 的 Windows R4 113 失败与三组 73 项已在 `failures.md` 由子代理单列；本轮候选直接 node 全量得 1392P/118F/2S exit 1（多 5 fail 高度疑似副本未 build/无 npm_execpath，未证回归）。Linux Node24 WSL 仅完成代表脚本：observe 34/34 与 red-line 48/48 通过，orphan 30/31（副本无 .git）、ci-artifact-order 0/8（无 jq）非有效判绿；原始 Linux 日志未带回。不能用 CI 是 Linux 来跳过 Windows 归因，也不能以部分通过宣称全量 Linux/Node24 通过。

## L5 业务，L6 聚合，L7 发行的边界

- **L5**：R4 已确证的 USG-BUG-01（保留键/状态，HIGH）本轮未重跑，仍是未撤销的历史结论；本轮仅定向复核 MCP 可见性与 ACL（对应 USG-BUG-02 的 HIGH 范围），并取 ACL 性能样本（见 `subagents/host-probe/REPORT.md` 与 `failures.md`）。其他 R4 业务问题（USG-BUG-03 零 import 契约、MCP-02/03、V4-01/02、Notifier 历史刷新等）也未在本轮重跑；不因「本轮没测到」判为通过。R4 报告：[`../../round-4/r4-20261217-221006/issues.md`](../../round-4/r4-20261217-221006/issues.md)。
- **L6**：聚合包含四个候选子包，但 npm 会按依赖的精确版本从当前 registry 解析；R4 默认源安装命中旧的同名 0.2.13（peer 0.2.2-rc.5）→ DSH 兼容检查失败并回滚 exit 1；本地受控 registry 下五包字节与 hash 正确且 add exit 0（历史证据，本轮只复核 manifest/tarball/hash，没有重做安装）。因此聚合「正确发布顺序」的最低要求是先把四个新版本发布并可解析，再发引用它们的聚合；若旧 0.2.13 已在公开源占用，必须由维护者决定升版（会影响 peer/锁/聚合）或采用受控来源，不能只上传未变的 aggregate。浮窗遮挡/聚合 UI 属 L6，本轮不扩展。
- **L7**：本机未推送 tag、未发布、未调远程 CI。R5 的 `verify:npmlayout`、完整 `test:scripts` 及 `gate:changed` 未在 Linux 实测（仅两条代表脚本通过），不能外推到 release；`release.yml` 需要这些 gate 在 Ubuntu 上真实通过与制品核验。加上 L5 未关闭 HIGH 与来源策略，**维持 R4 的 NO-GO**，不以本轮公共层多数绿灯代替发行放行。

## 本轮证据索引

- 门禁原始汇总：`logs/gates-results.txt`、`logs/gates-extra-results.txt`、`logs/localgate-changed.log`。
- 隔离与安装：`logs/preflight-isolation.json`、`logs/install-base.log`、`logs/install-cand.log`。
- 对照：`artifacts/baseline-package-comparison.json`、`artifacts/aggregate-audit.json`。
- 子代理：`subagents/scripts-audit/REPORT.md`（§7 Linux，`logs/cand-full-test-scripts.log`、`logs/linux-results-captured.txt`）、`subagents/host-probe/REPORT.md`。所有路径相对本轮 RUN。
