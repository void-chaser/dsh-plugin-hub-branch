# 第六轮 Linux 验证 · 阶段一（复核、目录初始化、候选与基线输入准备）

状态：**阶段一完成；阶段二尚未开始，等待用户本人 sudo 认证执行 bootstrap。** 未启动任何新容器，未运行门禁或 R5 测试，也没有任何通过/失败判定。

## 授权范围与基线

- 授权远端根：`/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409/`。本批之前该路径不存在；未修改其他目录、已有容器、网络、Docker 服务或业务数据。
- 基线提交：`952447f9eda5ad6f388d12484fc1238dfe413d06`（main + origin/main 指向同一提交）。
- 候选：main 加第 5 轮 34 文件候选补丁（未合并）；候选 patch 45104 字节，SHA-256 `e8e33e8e9b4400c14dade7aaffd31c0c83edaef5dd1bc50f46c3f0966a34850f`，数值与本地 stabilization patch 一致。未叠加或混入第 6 轮 Windows A/B 修复。
- 基线 bundle：`input/baseline.bundle`，59028532 字节，SHA-256 `c66eaf8524fb7b1f6e6c62ded8de76e143c4b0b7960cbc585c48365ade0e8d4c`；含 main、origin/main 和 36 个 tag（bundle verify 通过）。未改产品源码、断言、工作流、版本号。

## 远端复核与目录初始化

- lab-host lab-host Docker 已由用户恢复，SSH 专用密钥只读验证成功；admin 为 uid 1000/gid 1001，仍不在 docker 组，`sudo -n true` 失败，`docker info` 非 root 失败。
- 在固定批次根新建 `input/`、`control/`（含 `image/`）、`jobs/`、`work/`、`reports/`。创建后 `work/`、`reports/` 为空。
- 已上传 16 个文件（含 manifest 本身）。对照 [control/manifest.json](control/manifest.json)：15/15 项 SHA-256 一致，manifest 本身本地/远端一致（`526ed92d…`）。上传后全部 9 个 bash 脚本 `bash -n` 通过。
- admin 运行 `docker compose -p dshhub-linux-ci-r6l-20261218-1409 -f …/control/compose.yml config` exit 0；提交 sudo 前已用 here-string 复核 `config --services`（exit 0，仅 `prepare`/`runner`），并核对 [prepare.sh](control/image/prepare.sh) 的 TSV 第 2 列为 exit（bootstrap 的零失败检查依据）。`docker info` 仍 exit 1（无 Docker socket 权限），因此没有绕过提权。

## 已准备的可复跑输入

- [control/bootstrap.sh](control/bootstrap.sh)：root 一次性 bootstrap；校验固定目录/无符号链接/精确输入/空 work、reports；核对资源门槛与既有容器快照；固定 Ubuntu 24.04 digest 镜像构建；先运行无网 prepare（还原基线、克隆候选、重放补丁、两次 frozen install），成功后启动无网 runner。失败不会启动 runner。
- [control/image/prepare.sh](control/image/prepare.sh)、[control/image/runner.sh](control/image/runner.sh)、[control/compose.yml](control/compose.yml)、[control/image/Dockerfile](control/image/Dockerfile)：Ubuntu 24.04、Node v24.24.0、pnpm 11.21.0；容器用户 1000:1001；只读 rootfs；cap_drop ALL；no-new-privileges；2 CPU、3 GiB、512 PID、tmpfs /tmp；prepare 仅临时联网，runner `network_mode: none`；只挂 input:ro、work、reports；无 Docker socket、无宿主目录或端口发布。
- [jobs/010-smoke.sh](jobs/010-smoke.sh)：冒烟（身份、只读/可写挂载、无网络、能力、cgroup 限额、输入/源码状态校验）；在任何重型用例前执行。
- [jobs/020-r5-baseline.sh](jobs/020-r5-baseline.sh)、[jobs/021-r5-candidate.sh](jobs/021-r5-candidate.sh)：按序对四组 R5 目标逐文件运行 `node --test --test-reporter=tap` 并留完整 TAP（observe-workflow-exec、red-line-approval、orphan-baseline、ci-artifact-order）。
- [jobs/030-gate-baseline.sh](jobs/030-gate-baseline.sh)、[jobs/031-gate-candidate.sh](jobs/031-gate-candidate.sh)：分别在干净基线与候选跑一次原命令 `pnpm gate:full`；保存退出码、dry-run 计划、前后树状态与 diff 哈希；按 `[local-gate] ▶ label` 拆分逐步日志，并另行保留摘要/未知状态，不以拆分结果替代原 exit。
- [control/cleanup.sh](control/cleanup.sh)：仅清本批次 compose project 的容器/网络/镜像；有运行中/待跑 job 时默认拒绝；前后比较既有容器/网络快照，不全局 prune。
- [control/README.md](control/README.md)：固定路径、严格顺序与人工 sudo 边界。

## 校验记录

- [remote-upload-verify.txt](remote-upload-verify.txt)：远端文件清单（权限/大小/路径）、SHA-256、空 work/reports、全部 bash -n。
- [stage1-upload-verification.txt](stage1-upload-verification.txt)：manifest 逐项比对结果。
- gate 日志拆分器已用 WSL Python 3.14 提取后 `py_compile`，并用合成 local-gate 日志验证 2 个 marker、1 个 exit=0、1 个 skip、标签对齐；尚未对真实 gate 日志运行。
- 阶段二及之后的容器冒烟、R5、gate 结果均尚未生成；目前不能声称 Linux 门禁通过或发行可用。

## 需要用户本人认证的下一步

用户在本机 PowerShell 中执行下面一条即进入远端交互 sudo（会按系统提示认证；不需要提供密码给 Agent）：
```powershell
ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 "sudo bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r6l-20261218-1409/control/bootstrap.sh"
```
成功后看 `reports/bootstrap-result.txt`（`result=READY`）、`reports/bootstrap.log` 与 `work/runner.ready`；之后才按 010 → 020 → 021 → 030 → 031 的顺序逐个投退。收尾仍需用户本人认证执行 cleanup。
