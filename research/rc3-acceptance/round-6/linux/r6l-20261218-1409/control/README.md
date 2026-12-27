# DSH Plugin Hub — 第六轮 Linux 验证批次 r6l-20261218-1409

状态：**READY TO BOOTSTRAP — 启动前专项修订已同步 lab-host，无需提权的校验完成；尚未启动 Docker 构建或容器。**
阶段一成果保留：冻结基线、候选补丁、作业脚本与原始报告不重做。本次只修订本批次的
部署/控制层（Dockerfile、compose、bootstrap、README、manifest）。未改产品源码、候选补丁、
测试断言或发布配置，未改宿主网络、Docker daemon、既有业务容器、权限、防火墙或 sudoers。
下一步等待独立网络专项调查结论及用户本人 sudo 认证。

## 范围、路径与固定身份

- 远端批次根：`/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409`（BATCH）。
- 本地证据根：`WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\linux\r6l-20261218-1409`。
- Compose project：`dshhub-linux-ci-r6l-20261218-1409`；镜像：`dshhub-linux-ci:r6l-20261218-1409`；
  网络：`dshhub-linux-ci-r6l-20261218-1409-net`；容器：`dshhub-linux-ci-r6l-20261218-1409-{prepare,runner}`。
- 容器以 `1000:1001` 非 root 运行；`read_only`、`cap_drop: ALL`、`no-new-privileges`、2 CPU、3 GiB、
  512 PIDs、不发布端口、不挂 Docker socket。prepare 仅接本批次 bridge，runner 为 `network_mode: none`
  且在入口清空代理环境变量。挂载仅 `input:/input:ro`、`work:/work`、`reports:/reports`。
- `input/` 为冻结的 3 文件；`work/`、`reports/` 为 1000:1001 可写。root 执行前会校验固定目录、
  无符号链接、精确文件集合及冻结哈希；校验失败不继续。
- 固定 Ubuntu 24.04 基础镜像索引摘要：
  `sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18`。

## 本次修复的启动风险

1. **去掉额外的 Dockerfile 前端拉取**：删除 `# syntax=docker/dockerfile:1`，使用 BuildKit 内置前端，
   仍显式 `DOCKER_BUILDKIT=1`，保留固定基础镜像摘要、Node v24.24.0 的 SHA-256 和 pnpm 11.21.0。
2. **兼容基础镜像里已有的 UID 1000**：GID 1001 或 passwd UID 1000 已存在时不重复创建，缺哪个补哪个；
   不删除、不重命名既有用户，不改宿主账户。镜像仍以 `USER 1000:1001` 收尾，构建时用 `setpriv` 断言
   非 root 身份为 uid=1000、gid=1001。
3. **失败后可保留证据地重试**：原样保留失败批次的 `work/` 与 `reports/`；`--resume` 将其移动到
   `attempts/<UTC-时间>[-N]/{work,reports}` 后新建空的同批目录。旧日志、退出码、TSV 格式结果和清理日志
   不删除、不覆盖；`reports/previous-attempt.txt` 指向该归档。详见“失败与重试”。
4. **可选、仅本批次、仅指定步骤的 HTTP 代理**：默认不使用任何代理；只有本批次的 build 步骤或一次性
   prepare 容器可按命令参数接收宿主 Clash，绝不传给离线 runner，不写入 compose/Dockerfile，
   不改 daemon 全局配置、Clash 配置或宿主网络规则。代理 URL 只允许 `http://host:port`，拒绝凭据、路径、
   查询；参数错误以 64 退出。
5. **root 写入边界与内容固定**：bootstrap 在执行任何 root 写入前用内嵌的 SHA-256 校验 8 个输入/控制
   文件，并在日志中复核；manifest 另行固定全部 15 个文件（包括 bootstrap；脚本不能内嵌自己的哈希）。
   之后只改 BATCH 及其专用 Docker 资源：把批次根、`control/` 与 `input/` 收紧为 root 只读，
   `work/`/`reports/` 保留给容器用户；`DOCKER_CONFIG` 与 `TMPDIR` 限在本批次 `.root-state/`（root 0700）。
   正式启动后 `control/` 也归 root，admin 不再能覆盖控制脚本；需修订时必须由用户本人 sudo 操作并重新核验。
   compose 生效配置还经 Python 契约检查：两服务、用户、只读、能力、卷、网络、额外主机名与无代理烘焙。
   根进程并非内核级沙箱；边界来自经审阅的脚本和上述失败即停的检查。不运行 prune，不触碰既有业务容器。

## 基础镜像与代理边界

- bootstrap 先检查两个固定镜像站名称下的同一 digest 是否已在本地；已有则复用并记 `base_origin=local-*`。
  否则依次尝试 `docker pull`，日志为 `pull-daocloud.log` / `pull-1ms.log`，并验证 RepoDigests 精确含摘要。
  `reports/base-image-used.txt` 记录来源与预期摘要。
- **`docker pull` 由 Docker daemon 执行，`--proxy` 不能改变它的网络。** 如果本地没有该摘要基础镜像且 daemon
  默认不能拉取，bootstrap 会在拉取阶段失败，不会开始 build；在不改 daemon/全局网络的前提下，这一情形
  需要独立网络调查给出可用方案，不能把 `--proxy` 当作已解决拉取。
- 只有经专项调查确认可达后才选择代理。参数是单次调用的，可用 `--proxy http://host:port` 同时作用于
  build 与 prepare，也可分别用 `--build-proxy`、`--prepare-proxy`；两类不得同时指定。默认命令不带参数。
- `--build-proxy` 向 `docker build` 传大小写 http(s)_proxy 与 no_proxy build-arg，并加本次 build 的
  `host.docker.internal:host-gateway` 名称；`--prepare-proxy` 只给 `compose run` 的 prepare 容器加对应环境。
  compose 的 prepare 服务也有该名称映射（仅名称，不自动启用代理，也不证明可达）。普通容器里的
  `127.0.0.1:7890` 是容器自己，不能当作宿主 Clash；如网络调查同意，候选示例才是
  `http://host.docker.internal:7890`。**host-gateway 从 BuildKit 步骤/本批次 bridge 是否真的能连宿主 7890，
  本批次没有实测，不能先写成已通过。**
- 其他环境（如 Go 工具或额外下拉）是否遵循这些变量未实测；不安装代理软件、不改订阅/节点/TUN/管理接口、
  不读取或输出任何代理凭据、订阅密钥、认证信息。

## 启动与作业顺序（bootstrap 仍由用户本人 sudo）

1. 远端已有阶段一上传的 `input/`、`control/`、`jobs/`；本轮同步只更新控制层，`work/`、`reports/` 仍为空。
   不要把本地报告或旧批次文件先传进这两个目录。
2. 用户在本机 PowerShell 执行的默认启动命令（无代理、交互式 sudo）：

```powershell
ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 "sudo bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409/control/bootstrap.sh"
```

   只有网络专项确认需要并同意后，才在远端 sudo 的 `bootstrap.sh` 后加例如 `--proxy http://host.docker.internal:7890`；
   不要未经实测在命令里先写代理。
3. bootstrap 依次做路径/哈希/Compose 契约预检、资源门槛与已有容器快照、基础镜像解析、建立专用镜像、
   无网镜像 preflight、一次性 prepare（还原基线/候选、初次 frozen install），核对 TSV 每个 exit 为 0 后，
   才启动无网 runner。失败不会启动 runner，写 `reports/bootstrap-result.txt` 的 `result=FAILED` 与 exit，并尽量保留日志。
4. 只有当 `reports/bootstrap-result.txt` 含 `result=READY`、且 `work/runner.ready` 存在，才按顺序投递：
   - `jobs/010-smoke.sh` — 先确认身份、隔离、还原与源码；PASS 后再投后续；
   - `jobs/020-r5-baseline.sh` → `jobs/021-r5-candidate.sh` — R5 四个目标 TAP；
   - `jobs/030-gate-baseline.sh` → `jobs/031-gate-candidate.sh` — 各一次原命令 `pnpm gate:full`。
   把下一个文件复制到 `BATCH/work/queue/pending/`，等 `reports/jobs/<id>.exit` 再投下一个；runner 单实例 FIFO，
   不并发、不手写 `/reports` 判词。脚本和断言未改，出现失败如实按原 exit 归因，不将诊断混作原门禁结果。
5. 结束后确认队列无 pending/running，再由用户本人 sudo 运行 `BATCH/control/cleanup.sh`。它只停止/移除本 project
   容器、本批次网络与专用镜像，不用全局 prune，保留 `work/`、`reports/` 并比较清理前后宿主状态。

## 失败与重试（原始证据不删不覆盖）

- 先看 `reports/bootstrap-result.txt`、`reports/bootstrap.log` 及其中指向的 `pull-*.log` / `build.log` 等。
  失败后**不要删除 `work/`、`reports/`，不要再次用 fresh 模式硬跑，也不要手工改日志或绕过哈希。**
  非 `--resume` 遇到任一非空会 exit 65，且发生任何改动前就退出。
- 若失败前未留下本批次的 Docker 镜像/网络/容器，直接重跑 `bootstrap.sh --resume`；它先保留旧证据并归档，
  再新建空的 `work/`/`reports/` 从头尝试同一冻结批次。
- 若 `--resume` 报告上一轮仍占用本批次 Docker 资源（镜像 tag、网络、容器名或 project label），它会在归档前
  exit 65 并提示先清理；先让用户本人 sudo 运行 `BATCH/control/cleanup.sh`，成功后再 `bootstrap.sh --resume`。
  如 cleanup 因队列仍有 pending/running 作业而拒绝，不把强制清理当常规重试；等其结束/收集证据后另判。
  如 docker CLI 不可达，`--resume` 不归档、不改任何东西；先恢复/调查 Docker 可用性。
- 清理成功后旧 `reports/` 会先成为新批次 `attempts/<UTC>[-N]/reports`，随后才开新日志；清理证据也在里面。
  原始阶段一报告与校验文件保留在本地批次根；本轮修订与验证见本地 `stage-1-startup-hardening.md`、
  `startup-hardening-remote-verify.txt`、`startup-hardening-manifest-verification.txt`。
- 退出码提示：64 参数非法；65 非空未带 `--resume` 或上一轮资源仍在；66 路径/目录结构不符合约定；
  67 冻结哈希不符（重新核验来源，不绕过）；77 非 root；78 缺少 Docker/Compose/必要工具。

## 结果解读（延续阶段一口径）

- `reports/bootstrap-result.txt`、`reports/bootstrap.log`、`reports/compose-contract.txt`、`reports/pinned-sha256.txt`、
  `reports/prepare-results.tsv`、`reports/runner-env.txt`、`reports/runner-container-inspect.json`、`reports/runner-isolation.txt`。
- `reports/jobs/<id>.exit/.json/.log`；`reports/results.tsv` 为 runner 追加的作业级记录。
- R5：`reports/job-steps.tsv` 每个目标文件一行，`reports/jobs/<id>__<slug>.log` 保留完整 TAP。
- gate：`reports/gate-results.tsv`、`reports/jobs/<id>__gate-meta.txt`、`reports/jobs/<id>__steps/`；
  以原命令摘要与退出码为准，拆分结果仅供归因，不替代原始 exit。exit 0 本地 PASS 不等于 CI 全绿。
- runner exit 124 表示 7200s 超时，`timed_out=true`；可能没有结束后拆分的 manifest，如实标注。
- 无网络、权限、超时、缺依赖与历史缺陷不记为候选回归；未测不算通过。当前尚未运行 bootstrap/门禁，
  不能声称 Linux 门禁或发行可用。
