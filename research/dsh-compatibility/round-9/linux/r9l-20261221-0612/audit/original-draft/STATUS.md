# r9l-20261221-0612 状态

阶段：本机准备／lab-host SSH 认证阻塞。  
批次性质：仅本地草案目录；尚未冻结、未同步，不是远端批次。

## 身份与边界

- 唯一候选 tree：`058cb058f0258bce7c1da715727a9d668501283b`。
- 产品输入只允许 `research/dsh-compatibility/round-9/r9-20261221-0519/candidate/` 中五个原始 0.2.13 tgz，哈希以同目录 `SHA256SUMS` 为准。
- 不构建、不联网 prepare、不使用旧包/同名 npm 包/Windows node_modules。
- r9-min、main、所有旧 Linux 批次只读。
- 新执行器必须复用既有严格队列哈希 runner，不能 docker exec 绕过。原 runner 的旧 rc.4 Verify exit 2 预期只在新 job 中显式 unset；旧 runner 源不修改。
- Linux CLI 参数固定为 `--profile <profile> --host 127.0.0.1 --port <port> --no-open`。新 profile 首次启动前确认并仅装配宿主自带同版 web-app；bundles 顺序 base、web-app、candidate All。

## 本阶段实际结果

- 本机五包 SHA-256 均已与清单核对一致。
- 工作树 r9-min 状态为 75 M + 12 未跟踪；未触碰。
- 严格 SSH（BatchMode、StrictHostKeyChecking）对 `user@192.0.2.1` 返回 `Permission denied (publickey,password).` / exit 1；无远端命令执行，无 sudo、创建、同步或容器操作。
- 因 SSH 未通过，未能检查旧 runner 停机、镜像、宿主、web-app、资源容量、Docker 资源冲突或运行中进程；所有 Linux 验收均未执行。
- 已建立本机 `control/compose.yml` 草案，隔离项目/容器名为 r9l，配置复用既有 image tag 且 `pull_policy: never`、`network_mode: none`、1000:1001、只读 rootfs/inputs、无 capabilities、no-new-privileges、资源限额及只读旧宿主/prepare 挂载。PowerShell 无 `docker` 命令；经 WSL 的 Docker CLI 6.0.3 本机静态渲染 `docker compose config --quiet` 返回 exit 0，核对了 2 CPU、3 GiB（mem_limit=memswap_limit=3221225472）、512 PID、restart=no、只读挂载和唯一容器名。此结果仅证明 YAML 可渲染；lab-host 实际 image 完整 ID、路径、停机与资源尚未复核，故不可冻结或运行。
- 已在独立草案目录建立 `jobs/010,030,050,060,070` 及图片环境计划等本地文本，未同步、未执行。五份 shell 在 WSL `bash -n` 均为 exit 0；16 个内嵌 JS/MJS 块（12 个 Node 块、4 个适配器夹具）语法检查通过；未执行候选或官方宿主代码。030/050 显式读取并严格匹配对应宿主 `--version`，取消旧 rc.4 exit 2 预期；新增安装后五包实际 manifest 的版本与 engines.dsh 断言并输出独立证据文件。060 对照原始 Verify 源码补强正常路径 ready/ok/版本/退出 0/cleanup/端口与进程回收/临时目录与外部哨兵/无凭据 SKIP，以及受控失败 exit 1 和清理。上述仅是脚本准备，不是 Linux 通过证据。

## 冻结门槛

等待用户恢复现有受信 SSH key/agent 或提供已授权且严格校验主机密钥的入口。成功连接后先只读复核旧批次与环境；任一运行中任务、路径/哈希/镜像/宿主漂移、空间不足或隔离条件不足都必须停。通过门槛前不得分配远端目录、改用其他凭据、创建/启动容器或伪造 prepare.ok。

## 退出码

- 本机五包哈希复核：0（一致）。
- lab-host SSH：1（公钥认证拒绝，远端命令未执行）。
- Linux 作业：未运行（无退出码）。
- runner：未启动。
