# 第八轮 W1 · 候选复原与制品构建记录

## 1. 冻结输入

工作目录 `WORKSPACE/dsh-plugin-hub`。正式基线提交 `952447f9eda5ad6f388d12484fc1238dfe413d06`。新的隔离 worktree `WORKSPACE/dsh-plugin-hub\worktrees\r8-windows-rc4-20261220`，detached HEAD 于基线；Git common dir `WORKSPACE/dsh-plugin-hub/main/.git`。

操作前检查 main clean、主 worktree 与旧第七轮最终 worktree均只读；旧 final worktree仍有既有的 60 项未提交候选差异。重新复原只使用新隔离检出，补丁顺序 P → A → A2 → B，未在旧树叠加。

| 顺序 | 路径 | 预期 SHA-256 | 实测 SHA-256 | `--check` / apply |
|---:|---|---|---|---|
| P | `research/rc3-acceptance/stabilization/rc3-stabilization.patch` | `E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F` | 同 | 0 / 0 |
| A | `research/rc3-acceptance/round-6/windows/r6w-20261218-1105/patches/A-windows-gate.patch` | `187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF` | 同 | 0 / 0 |
| A2 | `research/rc3-acceptance/round-7/windows/r7w-20261218-1409/patches/A2-windows-posix-fixture-and-mcp-isolation.patch` | `6B2D764DDD4B71A39F4F3135DE6678D29A94D23560371EC163842FA651460FCE` | 同 | 0 / 0 |
| B | `research/rc3-acceptance/round-6/windows/r6w-20261218-1105/patches/B-provider-usage-usg-bug-01.patch` | `41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791` | 同 | 0 / 0 |

补丁哈希也保存于 [`patches.json`](patches.json)。复原中 `git diff --check` exit 0。最初错误尝试空索引计算得到基线 tree `9a4ba...`，不是候选对象；纠正后，以临时独立 index 读取 HEAD 后暂存 worktree 变更，仅该临时 index 计算 tree；正确对象复算为 `8db38dc3f1f0fd2480db222101d95cd678a2a202`。临时 index 留于 RUN `index-tree-check`，原 worktree 未暂存、仍保持60项未提交候选。见 [`recomputed-tree.txt`](recomputed-tree.txt)、[`recomputed-candidate-files.tsv`](recomputed-candidate-files.tsv)、[`recomputed-candidate-numstat.tsv`](recomputed-candidate-numstat.tsv)。未执行 commit、push、merge。

初次新建 worktree 时存在短暂路径误置到 `main/worktrees/`；核实为刚建空净树后使用 Git 官方 remove 仅删除那一处本轮误建树，并按指定 worktree 路径重新建立。没有触及其它工作树、文件或分支。

## 2. 隔离依赖与构建

从新隔离树按原 lockfile `pnpm install --offline --frozen-lockfile --store-dir=D:\.pnpm-store\v11`，exit 0：Scope all 8 workspace，472 包、从该本机 store 复用 472，未新增网络请求，安装 pnpm 11.21.0（CLI wrapper pnpm 11.25.0）。安装日志 [`candidate-install.log`](candidate-install.log)。

随后在此重建树运行：

- `pnpm build` exit 0，四个单包 + 聚合包 build 完成：[`candidate-build.log`](candidate-build.log)。
- `pnpm pack:check` exit 0：[`candidate-pack-check.log`](candidate-pack-check.log)。
- 对五个包运行 `pnpm pack --pack-destination <RUN>/artifacts/candidate`，每包 exit 0。

这些 tarball 是本批从重建的第七轮候选内容 build+pack 得到的制品，而不是较早 `research/rc3-acceptance/artifacts` 中的同名 tgz。五个 SHA-256、size、package name/version、Peer 数及依赖来源见 [`artifacts/candidate-list.tsv`](artifacts/candidate-list.tsv)。四个功能包 peers锁定 `0.3.0-rc.3`，没有 engines.dsh；`dsh-plugins-all` peer 数为0，聚合 dependencies 仍为精确 `0.2.13`。

## 3. 候选锁定与输入可复核性

RC3 聚合隔离 profile 的 `pnpm-workspace.yaml` 使用 `overrides` 将 `@wingsky-1/dsh-plugins-all@0.2.13` 下四个具体 dependency解析至 `artifacts/candidate/` 对应文件 spec；pnpm-lock 记录 5 个候选 tarball 的 integrity (`sha512`)。以每个候选完整 tgz字节重新计算 SHA512 并转 Base64与 lock entry 对照，五项均一致。`@deepseek-ai` DSH runtime peer 不从 registry 解出新版，直接由 rc.3 官方 install anchor 解析 `research/rc3/node_modules/@deepseek-ai/*`；Cordis 4.2.1。rc.4 通过 Desktop app.asar 官方同捆树解析，全部 peer 路径为 `D:\Apps\Deepseek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\...`。

候选 tgz摘要由包本身而非文字名确认。初期 `package-manifest-audit.json` 的 `candidateTgzAvailable=false` / oldTarPath 是 pack 之前产出的，保留为历史快照但已过时。旧 tgz与候选 hash 详见 [`old-vs-candidate.tsv`](old-vs-candidate.tsv)。

## 4. 工作树及宿主停止检查

- 原 `main` 保持 HEAD `952447f9...`、`git status --short --branch` clean。
- 原第七轮 final worktree 保持 HEAD 基线、`git status --porcelain` 60 行。
- W8 隔离重建 worktree detached HEAD `952447f9...`，恰有 60 个候选修改，未提交；其对照 tree 对象 `8db38dc...` 精确匹配第七轮组合。
- 本轮所有启动的隔离 rc.3 进程在每次观察后停止；主机 0.3.0-rc.4 桌面宿主未由本轮启动/关闭。复核范围内 3080、43831、43832、43833 无 listener；未碰日常 profile，不改官方 DSH 桌面安装。
