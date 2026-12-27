# 第六轮 Linux 验证 — 启动前专项修订报告

- 批次：`r6l-20261218-1409`（沿用阶段一，不是新批次、未重新初始化）。
- 记录时间（UTC）：2026-12-18T07:06:59Z。
- 状态：**READY TO BOOTSTRAP — 修订已同步 lab-host，无需提权的校验完成；尚未运行 bootstrap，尚未启动 Docker 构建、拉取或容器。**
- 同级证据：[远端同步与校验记录](startup-hardening-remote-verify.txt)、[manifest 与 SHA-256 校验记录](startup-hardening-manifest-verification.txt)。运行手册见 [control/README.md](control/README.md)。

## 1. 授权边界与阶段一保留情况

本次只修订本批次部署/控制层：`control/image/Dockerfile`、`control/compose.yml`、`control/bootstrap.sh`、`control/README.md`、`control/manifest.json`。本次复核与远端同步只 `scp` 覆盖这五个既有控制文件；`input/` 三个冻结文件、`jobs/` 五个作业脚本、`cleanup.sh`、`prepare.sh`、`runner.sh` 均未改。产品源码、候选补丁、测试断言、发布配置未改。

阶段一输入哈希未变：基线 bundle `c66eaf85…8d4c`、候选补丁 `e8e33e8e…850f`、`input/SHA256SUMS` `1dbc0665…a12d`。覆盖前已从远端取回旧五文件到本地 `stage1-control-snapshot/`；旧阶段一报告和校验记录全部保留。最终 manifest 固定 15 个文件（3 输入 + 8 控制/镜像/作业脚本），远端逐项复核为 15/15；manifest 自身 2762 字节、SHA-256 `cdb21b48f8fe779cb6e59a4e30db4de73e8c78436aa5a1f40d1228b0495ef7fd`。

本分支未执行：`sudo`、bootstrap、cleanup、`docker build/pull/run/info`；未创建镜像、容器或网络，未实测任何代理/网络可达性，未动 lab-host/Clash/Docker daemon/systemd/防火墙/sudoers/用户组/既有业务容器，未读取订阅、代理凭据或管理认证。lab-host 的 Clash、Docker daemon、BuildKit、容器网络由主控另派的独立 Agent 调查；本分支没有重复调查。

## 2. 实际修复的启动风险

### 2.1 Dockerfile 不再依赖外部前端镜像

删除首行 `# syntax=docker/dockerfile:1`。`Dockerfile` 不再用任何会在构建前单独解析/拉取的 `syntax=` 前端指令，而由 `DOCKER_BUILDKIT=1 docker build` 使用 Docker/BuildKit 自带的内置 Dockerfile 前端。这样消除了为 `docker/dockerfile` 前端再访问 Docker Hub 的一条路径；是否还访问其他镜像源只取决于基础镜像和后续安装命令。

没有放松供应链校验：`BASE_IMAGE` 仍绑定 Ubuntu 24.04 索引摘要 `sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18`，Node.js 仍固定 `v24.24.0` 并校验其 tarball SHA-256，pnpm 仍固定 `11.21.0`。Compose 仍对 `prepare` 使用只读 `pull_policy: never` 的专用镜像。

未实际构建，因此只确认语法/配置层去除了外部前端；实际 BuildKit 是否可用及构建出网仍待阶段二与外网专项结论。

### 2.2 兼容已有 UID 1000，仍固定以 1000:1001 运行

`Dockerfile` 的建用户步骤改为幂等：`getent group 1001` 缺失才 `groupadd --gid 1001 ci`；`getent passwd 1000` 缺失才 `useradd --uid 1000 --gid 1001 --home-dir /work/home --no-create-home --shell /bin/bash ci`。因此 Ubuntu 24.04 若已自带 UID 1000 用户（或已有 GID 1001），不会因 `useradd` 冲突失败；既有 passwd 项不删除、不重命名、不改登录 shell 或宿主账户。

最终身份不随基础镜像已有用户名而漂移：`USER 1000:1001` 保持；构建时用 `setpriv --reuid=1000 --regid=1001 --clear-groups id` 并分别断言 `id -u=1000`、`id -g=1001`。`/work/home` 以 1000:1001 0755 创建，`/opt/ci` 两入口脚本仍为 root 所有 0555。

### 2.3 首次失败后的证据可恢复重试

- **fresh 模式遇非空 `work/` 或 `reports/` 直接退出 65，先于任何归档、chown 或日志写入**，不再留下“想重跑只能先删日志”的死路；并打印 `--resume` 提示。
- **`--resume` 不删失败证据**。它先只读确认 Docker CLI 可达（否则原样退出 1）并检查本批次镜像 tag、专用网络、两个固定容器名、本批 project label 任一是否存在；存在则退出 65、提示先 `sudo bash control/cleanup.sh`，此时尚未归档或改目录。这样不会在上一轮容器仍引用旧 reports 时移走证据。
- 确认无残留资源后，才以 UTC 时间创建 `attempts/<yyyymmddTHHMMSSZ>[-N]/`（碰撞时加 `-1`、`-2`…），并用 `mv` 把原 `work/`、`reports/` 整体放入该 attempt 目录；旧文件、退出码、TSV、日志字节均不改，再新建空的同批 `work/`、`reports/` 继续同一冻结输入。新 `reports/previous-attempt.txt` 指向归档；`attempts/` 与新 `bootstrap-options.txt` 留痕。
- 新一轮失败/完成由 EXIT trap 写 `reports/bootstrap-result.txt`（`FAILED` 带 exit，成功才 `READY`），并尽量把 reports 交还 1000:1001 以便用户/容器读取。归档前的 `cleanup.sh` 日志也随旧 reports 一起保存。
- `cleanup.sh` 自身仍拒绝在 `queue/pending` 或 `queue/running` 非空时执行，仍只去本批容器、网络、专用镜像；不把强制清理当常规重试，不 prune。若 Docker 不可达，resume 不归档也不改任何东西。

退出码口径：64 参数非法；65 非空未带 `--resume` 或本批 Docker 资源仍在；66 路径/目录结构异常；67 冻结哈希不符（不得绕过，应重新核验来源）；77 非 root；78 缺少 Docker/Compose/Python。详细命令见 [control/README.md](control/README.md) 的“失败与重试”。

### 2.4 最小可选代理，仅作用于明确指名的步骤

- 默认不带任何代理参数，不设置新全局代理，不改 Clash 订阅/节点/TUN/管理接口。代理 URL 只接受 `http://host:port`：先验证逐项参数和端口 1–65535，拒绝凭据、路径、查询；未知参数、缺值、与 scope 参数混用返回 64。选项文件只记 `build_proxy_enabled`/`prepare_proxy_enabled` 布尔值；启用 `set -x` 后无凭据的代理 URL 可能随命令出现在 `bootstrap.log`，因此 URL 验证禁止任何凭据，绝不记录管理凭据或订阅。
- `--proxy URL` 或分别 `--build-proxy URL`、`--prepare-proxy URL` 只影响这一次命令：build 用一次性 `--build-arg`（大小写 http(s)_proxy，`no_proxy`/`NO_PROXY` 仅回环）并在该次 build 加 `host.docker.internal:host-gateway`；prepare 用一次性 `compose run --env`。这些值不声明为镜像 ENV，不写入 Dockerfile 或 compose 文件，不传给 runner。两者不得混用 `--proxy` 与 scope 选项。
- **`docker pull` 不受这些参数控制**：它由 Docker daemon 执行。bootstrap 先对 `docker.m.daocloud.io/library/ubuntu@<digest>`、`docker.1ms.run/library/ubuntu@<digest>` 检查本地是否已有同 digest 的镜像，有则直接复用；没有才按序 `docker pull` 并校验 RepoDigests 精确含固定摘要。若本地没有基础镜像而 daemon 默认拉不动，本次 CLI 代理无法救，需待独立网络专项提出不改 daemon/全局网络的办法。
- runner 最终仍 `network_mode: none`，未加任何代理环境；prepare 才是本批次唯一可按参数接代理的一次性联网步骤。compose 中 prepare 的 `extra_hosts` 只是名称映射，不等于代理启用，更不等于实测可达。

### 2.5 bootstrap 的 root 写入边界、完整性与挂载检查

1. **先验证来源**：root 在第一次文件改动前校验硬编码批次绝对路径解析结果、关键路径非符号链接、所需常规文件、`input/` 精确三文件、build context 精确 `Dockerfile/prepare.sh/runner.sh`；内嵌 pin 校验 8 个输入/控制文件的常规非符号链接与 SHA-256，失败退出 67、未改动。bootstrap 本身不能内嵌自身哈希；`manifest.json` 覆盖本脚本和全部 15 个部署文件，manifest 的 SHA-256 是外部信任锚（已写在上文及校验记录，人工 sudo 前应从受信任的本地副本/记录核对）。
2. **只触碰本批次路径与专用 Docker 对象**：之后 chown/chmod 仅批次根、控制目录、input、work、reports；work/reports 留给 1000:1001，input 收紧为 root 只读（目录 0555、文件 0444）。attempts 与原样归档都在批次根内；`DOCKER_CONFIG=$BATCH/.root-state/docker-config`、`TMPDIR=$BATCH/.root-state/tmp`，root 0700，避免默认写 `/root/.docker` 或共享 `/tmp`。子目录所有权/符号链接等检查失败会退出，不回退。
3. **专用资源有固定名字**：project `dshhub-linux-ci-r6l-20261218-1409`，tag `dshhub-linux-ci:r6l-20261218-1409`，网络 `…-net`，容器仅 `…-prepare`/`…-runner`，镜像带本批 label。启动前检查并记录宿主容器/网络状态；不存在本批资源后才建。cleanup 同样按 project、固定名、tag 精准处理，无全局 prune、不删其他容器镜像。
4. **容器不获得宿主 root 写能力**：服务 user `1000:1001`、`read_only: true`、`cap_drop: ALL`、`no-new-privileges`、512 PIDs、2 CPU、3 GiB、不发布端口、不挂 Docker socket 或额外宿主路径。卷精确为 `../input:/input:ro`、`../work:/work`、`../reports:/reports`；runner 仅 `network_mode: none`；prepare 仅接专用 bridge。bootstrap 生成 Compose 生效配置后运行 Python 契约，检查服务、用户、只读、权限、卷三元组、网络、extra_hosts 及无 proxy 烘焙。
5. **边界不是内核级沙箱**：脚本以 root 运行，仍依赖 Bash/Python/Docker CLI 等可信系统组件和 root-owned 脚本本身；不是不可篡改的证明。root 执行后的 chown 把 control 归 root，admin 之后不带 sudo 不能覆盖控制脚本。若需要再修部署脚本，仍需用户本人 sudo 并重新生成/核验 manifest。

## 3. 已执行的无需提权校验

| 检查 | 结果 |
| --- | --- |
| 本地/远端 manifest 15 个文件 bytes+SHA-256 | 两边均 15/15；远端 Python 校验 `MANIFEST_OK files=15 bytes=2762 …`；manifest 未列自身 |
| 本地 WSL Bash 5.3.9 `bash -n` | bootstrap、cleanup、prepare、runner、5 个 jobs 共 9 个脚本 exit 0 |
| 远端 admin Bash 5.2.15 `bash -n` | 同 9 个脚本 exit 0 |
| 本地内嵌 pin | 8/8 等于最终文件哈希 |
| 远端 Docker Compose v2.40.3 `config --format json` | exit 0、stderr 空；保存客户端渲染 JSON，未启动构建 |
| 本地 WSL Docker Compose v5.8.1 同命令 | exit 0；同样通过规则 |
| Compose 生效配置契约 | 本地 v5.8.1 与远端 v2.40.3 均 `compose_contract=OK services=prepare,runner user=1000:1001 caps=ALL=drop network=runner:none,prepare:ci-net`；挂载 `input:/input:ro,work:/work:rw,reports:/reports:rw; no docker socket or extra host paths` |
| 参数 CLI smoke（未构建） | `--help` 0；未知参数、缺值、凭据 URL、端口 70000、scope 混用均 64；合法 resume+两个 scope proxy 解析通过并在 root 门槛 77 退出 |
| sudo/bootstrap/build/pull/run/网络探测 | **未执行**，无门禁通过结论 |

Compose 校验中实际发现并修复了一个会卡住首次启动的兼容问题：本地 v5.8.1 把 `extra_hosts` 渲染为 list（`["host.docker.internal=host-gateway"]`）而非旧字典形态。加入 `normalize_extra_hosts()` 后，兼容 dict 与 list，并对 result 精确断言；远端 v2.40.3 也实测同形态并通过。该检查只读取 Compose 客户端渲染结果，运行最终 bootstrap 中同一段 Python，不执行任何 daemon 改动。证据在 `startup-hardening-evidence/`（本地与远端 `local-compose-effective-v5.8.1.json`、`remote-compose-effective-v2.40.3.json`、`compose-contract-check.py`、两份输出）。

## 4. 什么情况下才使用 Clash

**默认不用。** 保持默认无代理命令，待独立网络专项得出必须使用且指定路径可达的结论。主控转述的默认可达项（Ubuntu noble 索引、Node.js v24.24.0 下载、pnpm registry）不是本分支实测，也不代表构建容器内实际成功，仍需第一次构建验证。

只有同时满足“默认直连确实阻塞了该步骤”与“独立调查实测从对应容器/构建环境能到达宿主 7890”，才针对失败步骤使用：

- `--build-proxy http://host.docker.internal:7890`：仅针对 `docker build` 的 apt、Node 下载、npm/pnpm 安装等构建阶段。`host.docker.internal` 只是本次 build 提供的 host-gateway 名称；到宿主 Clash 的路由和监听端口是否允许必须实测，**本批次未测**。
- `--prepare-proxy http://host.docker.internal:7890`：仅针对一次性 prepare 容器若其 git/pnpm 等确有外网需求。compose 中已存在名称映射（单独写），但未证明 host-gateway 从 bridge 可达宿主 `7890`，也未证明 Clash 会对该容器源地址放行。
- `--proxy http://host.docker.internal:7890`：两者用同一 URL 的快捷形式，不能和两个 scope 选项混用；只在网络专项确认 build 和 prepare 都需要且都可达时用。

普通容器里的 `http://127.0.0.1:7890` 是容器自己，不是宿主 Clash；不要用它代替 host-gateway。若网络专项否定 host-gateway，本分支不引入新网络/代理方案，保持 READY 并等待指示。`docker pull` 阶段不受 CLI 代理影响；本地镜像复用是优先路径，若没有同 digest 本地镜像而 daemon 默认拉取失败，先由专项给出不改 daemon 的办法，不将 `--proxy` 当作已解决。任何情况下不改 lab-host 全局代理/网络规则、Clash 配置、Docker daemon、systemd、防火墙/sudoers/组、既有业务容器，不读取/输出凭据或订阅。runner 始终离线。

## 5. 最新启动命令与失败重试

用户本人在本机 PowerShell 直接复制（默认、无代理）：

```powershell
ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 "sudo bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409/control/bootstrap.sh"
```

首次失败时不要删除 `work/`、`reports/`，不要再次用不带 `--resume` 的 fresh 命令，不要手工改日志或绕过哈希。先读 `reports/bootstrap-result.txt`、`bootstrap.log` 及 `pull-daocloud.log`/`pull-1ms.log`/`build.log`（若已生成）；保留终端输出（尤其在任何报告文件创建前的失败输出）。

1. 如果 `--resume` 没提示本批次 Docker 资源仍在：直接重试（同一命令末尾追加 `--resume`）：

```powershell
ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 "sudo bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409/control/bootstrap.sh --resume"
```

它会把旧 `work/reports` 原样移入 `attempts/<UTC>[-N]/`，新尝试不覆盖旧证据；不要自己重命名/清空来“修”状态。

2. 若 `--resume` 退出 65 并说明上一轮仍占有本批镜像 tag/网络/容器：先阅读并收集旧报告，再由用户本人 sudo 运行清理，成功后才 `--resume`：

```powershell
ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 "sudo bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409/control/cleanup.sh"
```

若 cleanup 因队列仍有 pending/running 作业而拒绝，不要强制清理；保留现场、等待或把日志交回主控判断。若 `--resume` 在这里退出 1，表示 Docker CLI 不可达，它没有归档或改动证据，先调查 Docker；cleanup 的退出以其输出为准；若 66/67，不要删目录或绕过哈希，保留输出并按提示核验路径/来源。

3. 失败后若 `reports/bootstrap-result.txt` 不存在，是因为在日志接管前就被路径/参数/root/冻结哈希门槛挡住；把终端输出原样保留，修正前置条件后再运行同一命令（此时若 work/reports 仍空可直接 fresh；若已经创建日志，应按上述 `--resume`）。若已 `READY`，才按 control README 的作业顺序由用户继续阶段二至四；当前还未到那一步。

## 6. 当前不确定性 / 未验证项

- **没有做任何实际 Docker 构建、pull、run 或网络探针**：两次 Compose 校验只是客户端渲染；不能据此声称 Docker daemon 接受构建、BuildKit 内置前端可用或 Linux 门禁通过。
- **代理可达性未证实**：host-gateway 从 BuildKit RUN 步骤（额外 --add-host）和本批 bridge 的 prepare 容器到宿主 Clash `7890` 都尚未实测；宿主 Clash 监听 `*:7890` 也不等于容器可连。APT/Node/pnpm 的默认可达信息来自主控独立复核，并非本分支实测。需要等专项 Agent 结论，不要预填代理。
- **基础镜像本地可用性未知**：未 docker image inspect；若本地没有固定 digest 的 Ubuntu 镜像，而 daemon 默认对 DaoCloud/1ms 拉取失败，`--build-proxy`/`--prepare-proxy` 都不会改变拉取路径，需要在专项结论后再决定，不改 daemon。
- **共享 Docker 存储的固有边界**：批次目录、固定标签/容器/网络是专用的，但 Docker daemon 拉取的 pinned 基础镜像 blob、镜像层/BuildKit 缓存会落在既有共享 Docker data root，不能靠本批脚本按路径 namespace 隔离。cleanup 只去本批 TEST_IMAGE、网络、容器，不 prune 基础镜像/共享 build cache，也不触碰其他业务资源。这是维持 daemon 全局配置不变的代价，实际占用和 BuildKit 可用性要等第一次运行观察。
- **root 完整性依赖信任锚**：8 个 pin 由已审阅的 bootstrap 内嵌并在 root 写前检查，但 bootstrap 自身没有自哈希、manifest 也没有自签名；若 manager 在 sudo 前把 bootstrap/manifest 都替换了，脚本内部无法证明其来源。请用本地可信记录核对 manifest SHA-256 `cdb21b48f8fe779cb6e59a4e30db4de73e8c78436aa5a1f40d1228b0495ef7fd`；运行后 control 变 root 所有，admin 不能再静默改控制层。
- **少量后续检查发生在批次 chown 之后**：`.root-state`/`attempts` 额外结构检查若失败，会先已把批次根/control 收紧为 root 权限（仅本批内），不会碰其他宿主路径；不是原子事务。全部最终证据与状态以当前本地副本及远端同步记录为准。
- 独立网络专项可能修改后续选择，但本分支不自行改动网络；待用户本人 sudo 与专项结论后再进入原定阶段二至四。
