# lab-host lab-host Docker 故障只读诊断与 Linux 验证环境部署评估

日期：2026-12-18（Asia/Shanghai）。采样先于 11:12；最后状态复核 11:11:19。
范围：lab-host，192.0.2.1；经 private-network + SSH 以 admin 登录。只读采集，未使用 sudo。远端服务、容器、网络、权限、软件与数据均未改动；项目目录 `/vol1/1000/Projects/dsh-plugin-hub/` 保持空置。本文只写本地报告与交接档。

> **结论先行**：现有故障不是一次已证实的 OOM、磁盘写满或挂载丢失。强证据指向：**一次未完成的 Docker 生态包升级以及随后启动后的包修复/降级流程，在容器运行期间切换了 containerd（2.4.3 → 1.7.29）**；旧 containerd-shim 和 `/run` 下的任务目录残留，新实例无法为旧容器创建 task，四个旧容器统一报 `mkdir ...: file exists`、ExitCode 128。发起升级的是 `admin` 身份的 `apt-get upgrade`；降级/回退是谁触发、谁请求了 21:03 关机，尚缺 root 日志确认。另建的 openspeedtest 容器能启动，随后由管理端 stop，ExitCode 137 与 OOM 无关。
>
> **处置建议**：先冻结修改、补齐 root 只读取证与备份，再做一次仅清 Docker 易失运行时状态的受控修复；不要直接删除 `/vol2/docker`、不要反复重启或再次 `apt-get upgrade`。长期 Linux 验证优先评估 **PVE 上的独立 Ubuntu VM**，但先核实 PVE 宿主可分配资源；在恢复且资源不足时，才退而采用同一 Docker 下的受限 Ubuntu 容器。

## 0. 判定口径与权限边界

- **已确认（实）**：本次只读命令、配置、日志、状态输出直接可见。
- **推断（推）**：有两个以上独立时间/状态证据相互吻合，但缺发起者日志或进程内因果解释。
- **未验证（未）**：受 admin 权限、采集范围或未执行测试限制。

`admin` 的 `CapEff=0`，不在 `docker` / `adm` / `systemd-journal` 组。`docker info` 访问 `/var/run/docker.sock` 被拒（660 root:docker）；`journalctl` 报 `No journal files were opened due to insufficient permissions`；`dmesg` 拒绝；`/var/log/syslog`、`auth.log`、`kern.log`、`/var/log/apt/term.log` 为 640 root:adm 不可读；`/var/lib/dpkg/info`、`/var/log/updatemgr/*` 不可读。`dpkg --audit` 因 `/var/lib/dpkg/info/format` 被拒，`apt-get check` 因 dpkg 前端锁被拒——这不能当作包数据库健康或不健康的结论。未提升权限、未绕过权限，也未读取用户 shell 历史。

原始输出都在 [`logs/`](logs/)；容器元数据摘录仅保留安全字段，未读取环境变量、密钥或证书内容。

## 1. 服务器与 Docker 的真实架构拓扑

```mermaid
flowchart TB
    U1["浏览器"] -->|"HTTPS :5667 /apps/docker"| NGX["lab-host nginx 5667<br/>docker_web.conf：静态前端"]
    U1 -. "管理请求（未抓包）" .-> DM
    U2["admin SSH :22<br/>经 private-network"] --> HOST["lab-host（Debian 12 客机）"]
    subgraph HOSTBOX["lab-host（PVE 中的 lab-host VM，i3-lab-host）"]
      NGX
      DM["dockermgr.service（PID 6271）<br/>lab-host Docker 管理后端 0.9.30"]
      SD["docker.service<br/>Type=notify；Restart=on-failure"]
      CT["containerd.service（PID 39818）<br/>当前进程 2026-12-17 21:08:57 起"]
      DD["dockerd 28.5.2（PID 383516）<br/>10:37:32 起；data-root=/vol2/docker"]
      SH["5 个旧 containerd-shim-runc-v2<br/>PPID=1，21:05:13–15 起；90cbb… 对应已被删的旧容器"]
      RUN["任务目录 /run/containerd/.../moby/<id><br/>5 个旧 ID 残留 → EEXIST"]
      NGX --- DM
      DM -->|"systemctl stop/start/restart docker"| SD
      DM -->|"Docker CLI / docker compose"| DD
      SD --> DD
      DD --> CT
      CT -. "当前实例未能接管" .-> SH
      SH --- RUN
    end
    CLI["admin 的 Docker CLI 28.5.2"] -. "/var/run/docker.sock（权限不足）" .-> DD
    VOL["/vol2 ← md0 linear + LVM ← sda3<br/>Btrfs；Docker data-root=/vol2/docker"] --- DD
    V1["/vol1 ← md1 RAID5 + LVM ← sdb..sdf<br/>Btrfs；项目预留空目录在 /vol1/1000"] --- DM
```

**职责边界（已确认）**：

1. **飞牛 Web 管理界面不是 Docker Engine**。`/usr/trim/nginx/conf/conf.d/docker_web.conf` 只把 `/apps/docker` 指向 `/usr/trim/www/apps/docker/index.html` 的静态前端。真正后端是 `dockermgr.service`：其日志直接记录 `docker compose -p ... up --no-start --no-build --force-recreate ...`，二进制字符串含 `/var/run/docker.sock`、`systemctl restart/start docker`、`docker compose.yaml` 等。
2. **管理面与 CLI 最终调用同一个 Docker 守护进程，不存在一套飞牛专属引擎和一套 Debian 引擎**。链路是：界面 → nginx/后端 → `systemctl` 管服务 + Docker CLI/Unix socket → `dockerd`。admin 的 Docker CLI 也默认连 `/var/run/docker.sock`，因 Unix socket 权限被拒。UI 能显示/操作是因为 dockermgr 的权限与 API，不在于 `docker` 组。
3. **dockerd 依赖 containerd**。`docker.service` 有 `Requires=containerd.service`、`After=containerd.service ... trim_init.service trim_main.service`；`ExecStartPre=/usr/trim/bin/dockermgr --prepare-docker-config`；`ExecStart=/usr/bin/dockerd --log-level=error --tls=false -H unix:///var/run/docker.sock`。containerd 启动每个任务的 `containerd-shim-runc-v2`，shim 调用 runc。`docker.socket` 为 disabled；docker、containerd、dockermgr 均为 enabled。
4. **数据目录不是默认 `/var/lib/docker`**。`/etc/docker/daemon.json` 指定 `data-root: /vol2/docker`、`live-restore: true`、`json-file`（5 × 100 MB）与镜像加速源。`/var/lib/docker` 仍存在但未使用。Docker 元数据、镜像及卷在 `/vol2/docker`；业务 bind 卷既在 `/vol1` 也有 `/vol2`。
5. **当前三个引擎相关进程不是同一次启动的世代**：dockerd 于 12-18 10:37:32 起，containerd 于 12-17 21:08:57 起，而 5 个 shim 于 12-17 21:05:13–15 起且 PPID 均为 1。这个世代差是故障的现场核心。

**开机顺序与存储（已确认）**：

- `sda2` ext4 承载 `/`（63G，余 44G）；`/vol1` 由 `sdb..sdf` 的 md1 RAID5（3.7T）经 LVM 挂载（3.8T，用约 348G、余约 3.4T）；`/vol2` 由 `sda3` 的 md0 linear 经 LVM 挂载（36G，用约 14G、余约 23G）。两卷 Btrfs 均 `rw,relatime,ssd,discard=async,trimacl,space_cache=v2,subvolid=5`，无 fstab 条目（triminit 生成）。
- 两卷于 21:04:29 已 ActiveEnter 并挂载；dockermgr `docker-config-prepare.log` 首批在 21:04:31.593。此次开机顺序没有“Docker 先于卷”问题。
- 但 `docker.service` 没有 `RequiresMountsFor=/vol2` 或 `After=vol2.mount`，而 data-root 放在 `/vol2`。这是下次启动的隐患：若 /vol2 未挂载，dockerd 可能在根文件系统的空挂载点初始化一套空白数据。**它不是本次 21:08 故障的原因**。
- 当前没有容器启动顺序依赖 `vol2.mount`；当前应用 compose 亦无 `depends_on` 配置。应用程序的启动与 Docker 自身启动并非同一概念，`unless-stopped` 只影响 Docker/宿主恢复后是否自动拉起。

## 2. Docker 服务异常的根因与证据

### 2.1 关键时间线（全部为 2026-12-17/18，CST）

| 时间 | 观察（证据） | 含义 |
|---|---|---|
| 12-17 20:59:06–20:59:53 | `/var/log/apt/history.log`：`Commandline: apt-get upgrade`、`Requested-By: admin (1000)`；`Error: Sub-process /usr/bin/dpkg returned an error code (1)`。清单含 containerd.io 2.4.2-3 → 2.4.3、buildx 0.38.1 → 0.39.1、rootless-extras 29.9.3 → 29.10.2、compose-plugin 5.7.0 → 5.8.1，以及 libc、samba 等大量包 | **已确认**：一次由 admin 身份/可能是人工发起的系统级升级半途失败；不能据此断言所有清单包都已完成解包 |
| 21:03 → 21:04:15 | `last -x`：shutdown 21:03，boot 21:04:15（上一轮 boot 为 12-04） | 在失败升级之后发生重启；谁发起未证 |
| 21:04:29 / 21:04:31.593 | vol1、vol2 已挂载；首次 `dockermgr --prepare-docker-config` | 数据卷已先就绪 |
| 21:05:13–21:05:15 | 5 个 shim 创建：msedge、pansou、quark-auto-save、旧 openspeedtest（90cbb…）、fn-wireguard。21:05:23 dockermgr 起 | 旧 containerd 世代曾成功运行 5 个旧任务 |
| 21:05:44–21:06:32 | `dpkg.log`/`dpkg.error.log`：启动包安装/配置；liveupdate 1.0.22 安装；docker-buildx-plugin 0.39.1、containerd.io 2.4.3 配置完成（21:06:32）。21:06:32.091 再次执行 Docker config-prepare | **已确认**：开机后有 lab-host 包维护动作，正好在 Docker 服务重启窗口 |
| 21:08:37–21:09:07 | `dpkg.log`：wireless-regdb、buildx 降至 0.29.1、**containerd.io 从 2.4.3 降到 1.7.29**、rootless-extras 29.10.2 → 28.5.2、compose-plugin 5.8.1 → 2.40.3。`dpkg.error.log` 有明确 `dpkg: warning: downgrading containerd.io ... to 1.7.29...` 等行 | **已确认**：该窗口是实际的版本回退；注意回退终点并不是升级前清单中的版本（如 containerd 升级前为 2.4.2，回退后为 1.7.29） |
| 21:08:57–21:08:58 | `systemctl show containerd.service`：ExecMainStart=21:08:57、ActiveEnter=21:08:58；InvocationID=a67ed852…；dockermgr config-prepare 21:08:58.545 | **强关联**：containerd 当前进程就在降级配置那一秒被启动 |
| 21:08:59.114–.118 | 四个旧业务容器（msedge、pansou、quark-auto-save、fn-wireguard）的 `FinishedAt` 同为 21:08:59；旧 openspeedtest 记录已随重建删除 | 与 containerd 换代同一秒；这四容器此后再未正常跑起来 |
| 12-18 10:33:41–10:35:22 | dockermgr.log：发现 Docker 28.5.2；`Start f8f14 failed: ... failed to start shim: mkdir /run/containerd/io.containerd.runtime.v2.task/moby/f8f14…: file exists`；10:35:01 对 176b 报同样错；升级镜像并拉取成功 | 后续管理操作暴露了旧任务残留，而非故障的首个触发点 |
| 12-18 10:34:49–10:34:55 | compose 项目 openspeedtest 以 `--force-recreate --no-deps` 重建；新容器 ID baea1c… 创建并启动成功 | 新 ID 绕开旧 ID 的目录冲突；**说明引擎本身可以创建新任务** |
| 12-18 10:35:24.8–10:35:41.514 | dockermgr 开始 `systemStop`，其完成日志为 `systemStop(cost16673ms)`；openspeedtest FinishedAt 10:35:34.972，ExitCode 137，OOMKilled=false | 这是管理端停止流程，时间晚于 21:08 故障；137 不等于 OOM |
| 12-18 10:37:32–10:37:34 / 11:11 | dockerd 再次起（PID 383516），随后 `systemStart`；11:11 状态未变，仍 active，业务端口无监听 | 管理与 Docker 进程在跑，但旧任务仍未恢复；无授权不处理 |

依据：`/var/log/apt/history.log`、`/var/log/dpkg.log`、`/var/log/dpkg.error.log`、`/usr/trim/logs/docker-config-prepare.log`、`.log`/`.1.log`、systemd show 与 `/proc`/元数据。原始摘录见 [16](logs/16-pkg-boot-context.txt)、[17](logs/17-package-change-chain.txt)、[18](logs/18-apt-policy-sources-logs.txt)、[19](logs/19-dpkg-init-updatemgr.txt)、[20](logs/20-dpkg-errors-repair-window.txt)、[21](logs/21-dpkg-trim-context.txt)、[22](logs/22-final-state-refresh.txt)。

### 2.2 因果链（区分证据与推断）

**已确认的链条**：

1. 12-17 20:59 的 `apt-get upgrade` 失败（dpkg exit 1），涉及 containerd.io 与多项 Docker 配套包。
2. 重启后的 21:06–21:08，包维护先configure到 containerd.io 2.4.3，随即在 21:08:48 开始降到 1.7.29。准确记录为 **`upgrade containerd.io 2.4.3 → 1.7.29`**，同时有 “downgrading” 警告；这是版本回退。
3. 从 21:05:13–15 开始运行的五个 shim 一直存活到 12-18 11:11（PPID=1），而当前 containerd 的 ExecMainStart 是 21:08:57，晚于这些 shim 3 分 44 秒。新 containerd 不是启动这些 shim 的那个实例。
4. 四个现存旧容器的 `Error` 字段都是 `failed to create task for container: failed to start shim: mkdir /run/containerd/io.containerd.runtime.v2.task/moby/<容器的旧ID>…: file exists`，ExitCode=128、OOMKilled=false。
5. 被 force-recreate 后已不在 `/vol2/docker/containers` 的旧 openspeedtest ID 90cbb… 仍有一个存活 shim（PID 5468），直接证明现有运行时留下了不再属于任何正常容器的孤儿 shim。

**高置信度推断（推）**：新增 task 时，当前 containerd 的注册表/状态没有接管 21:05 的那些 task，但该路径上仍存在旧任务目录（残留 mtime 21:09:01 左右），于是 `mkdir` 返回 EEXIST；任务不能起、状态留在 failed/exit128。旧 shim 未随服务切换而退出，和 `containerd.service` 的 `KillMode=process`（停止时只向主进程发 kill，不整组杀）是一致的；新 containerd 未接管旧 shim 的精确内部原因，root journal 与维护者脚本没有读到，不能写得更细。

**不是什么的根因**：

- **不是内存不足或 cgroup OOM**：docker 当前 `memory.current` 约 38.6 MB、存活期峰值约 42.0 MB；containerd `memory.current` 约 71 MB、峰值约 134 MB；两者及 dockermgr 的 `memory.events` 中 low/high/max/oom/oom_kill 全为 0。admin 可见内存总 7.8 GiB、可用约 4.7 GiB，swap 4 GiB 仅用 166 MiB，load 0.07–0.16。五容器 OOMKilled 均 false。限制：dmesg 不可读、无 root journal，不能排除宿主层别的内核事件，但现有证据不支持 OOM 为主因。
- **不是磁盘写满或卷未挂**：根 / 剩余约 44G，/vol1 余约 3.4T，/vol2 余约 23G；vol1/vol2 已于 21:04:29 挂载。5 个容器全部 bind/volume 源路径均存在，没有缺卷或挂载失败证据（未验证内容一致性与应用数据库完整性）。
- **不是四套业务同时改坏了配置**：四个不同项目/镜像的旧容器都报同一 `mkdir ... file exists`、exit128，同秒 FinishedAt，并共享 containerd 世代差。
- **不是 Docker 守护进程自行崩溃**：docker 当前 `NRestarts=0`、containerd 当前 `NRestarts=0`；但 `systemctl restart` 或包脚本手动操作会重启而不累计该计数，因此 NRestarts=0 不能证明没人重启，真正的重启触发者仍是待证项。
- **不是 openspeedtest 自身 Exit137/OOM**：新的 baea1c… 在 10:34:55 成功启动；10:35:24 左右管理端 systemStop，执行 `docker stop` 的宽限后被 SIGKILL 才得 137，`OOMKilled=false`。它是独立的管理停止，与四个 exit128 不是同一故障。

### 2.3 尚未验证 / 不能过度断言

- **已确认** 20:59 的 apt 由 `Requested-By: admin (1000)` 发起；不能确认是交互式人工输入、维护任务还是别的以 admin 运行的程序。21:08 的版本回退与旧内核包删除同属一段 dpkg 维护流程，但没有读到直接命令/发起者；21:05–21:08 的 `trim`、`liveupdate` 更新维护输出及 `/var/log/updatemgr`（不可读）只是线索。
- 未证实谁请求了 21:03 的关机/21:04 的重启；未证实究竟是哪条 postinst/维护脚本调用 `systemctl restart containerd`（`/var/lib/dpkg/info/containerd.io.postinst` 和 `term.log` 被拒）。
- **未验证** 当前 dpkg/apt 依赖树是否完全自洽（见第 0 节权限；`dpkg-query` 仅显示最终版本）。
- **未验证** iptables/nft 规则：命令不安装、无权限；仅确认所有 Docker 网桥 linkdown、无 veth，业务端口无监听。
- **未验证** 应用数据逻辑完整性、数据库迁移状态、Btrfs RAID 底层健康（非 root 无法读 per-device chunk；未做 scrub）。
- **未验证** 网络抓包级别的浏览器→dockermgr API；管理链路由 nginx 配置、dockermgr 日志命令、二进制引用和 systemd 单元共同证明。

### 2.4 额外发现的配置风险（不是此次直接原因）

1. **版本治理不完整**：`docker-ce` 与 `docker-ce-cli` 被 hold，但 `containerd.io`、`docker-buildx-plugin`、`docker-compose-plugin`、`docker-ce-rootless-extras` 未被 hold。`apt-cache policy` 显示候选仍是 containerd.io 2.4.3，而当前安装 1.7.29。只要再运行同样的系统升级，仍可能再次发生混合版本切换。
2. **live-restore=true 不是升级护栏**：它不能防止 containerd/运行时版本切换及残留 task 状态，不能作为复现同故障的豁免。
3. **无资源上限**：五个容器均未设 Memory/NanoCpus/PidsLimit，limits 为 0/null；任一业务可挤占 lab-host 有限资源。
4. **msedge 反常占位路径/权限组合**：compose 和 HostConfig 写的是 `/path/to/config:/config`，这个“占位”路径实际已存在、含真正的 msedge 数据/证书目录；并且 `security_opt: seccomp:unconfined`，端口 3400/3401 绑定所有地址。配置可维护性/安全风险，不是 21:08 根因。
5. **fn-wireguard 权限高**：`network_mode: host`、`CAP_NET_ADMIN`、映射 `/dev/net/tun`、挂 `/lib/modules:ro`。这是 VPN 需要，但启动/排障可能改动宿主路由/防火墙，风险高于 bridge 容器。
6. **数据目录挂载依赖缺失**：见第 1 节；/vol2 无 `RequiresMountsFor` 防护。
7. 另有三个无关开机失败单元：`console-setup.service`、`nut-server.service`、`cron_for_fix.service`。最后者的 ExecStart `/usr/trim/bin/cron_for_fix.sh` 确实不存在（exit203/EXEC），但无证据与 Docker 有关，不要顺手改。其具体 stderr 因 journal 权限未能确认。

## 3. 影响范围与恢复优先级

采样时（11:11）容器状态：

| 业务/容器 | 角色与端口（配置） | 状态、退出码、原因 | 建议优先级 |
|---|---|---|---|
| fn-wireguard（2a42b98f150e…） | host 网络；VPN 可能承载其他设备的远程入口；data bind `/vol1/@appcenter/fn-wireguard/docker/data` | 旧容器 exit128，shim 冲突；无运行容器 | 若它是实际远程入口：业务优先级高；但 host 网络变更风险，需 PVE 控制台/private-network 备用通道。是否实际承载当前访问待用户确认 |
| quark-auto-save（44688ba0d94f…） | 发布 15005→5005；配置/媒体在 `/vol1/@appdata/quark-auto-save/` | 旧容器 exit128，同一 shim 冲突 | 数据/自动化业务，建议在基础恢复后优先核对 |
| pansou（176b367222cf…） | `pansou-network` 内网；缓存挂载 `/vol1/@appdata/pansou/cache` | 旧容器 exit128，同一 shim 冲突 | 与 quark-auto-save 成组验证（同一 compose 项目） |
| msedge（f8f14cbbcb6b…） | 发布 3400/3401→3000/3001；`seccomp:unconfined` | 旧容器 exit128，同一 shim 冲突 | 功能不可用，但在依赖与网络风险上低于 VPN；可按使用重要性调整 |
| openspeedtest（baea1c0a79a7…） | 发布 3000→3000；新容器已替换旧 90cbb… | 10:35 被管理端停止，exit137；不是旧任务冲突 | 最低；待 engine 稳定后单独 `start` 验证即可，不必重建 |

- **已观察到的业务影响**：3000、15005、3400、3401 均未监听；四个 compose 网络 bridge（192.0.2.1/16、192.0.2.1/16、192.0.2.1/16 及 lab-host 默认 192.0.2.1/16）均 linkdown，无 veth。五个业务暂时都不可用。
- **仍正常或未受影响**：SSH（经 private-network 的现有路径）与系统管理端口在听；NAS 卷已挂载；未观察到卷丢失。未逐项测试 SMB/NFS/Web 应用，不可扩大表述。
- **没有证据表明数据卷/镜像被删除**。4 个旧容器元数据及 mounts 仍在，openspeedtest 新容器卷也存在；但“目录在”不等于“数据内容/数据库完全健康”，恢复后要应用层验证。
- **恢复优先级建议**：P0 先防再变更（冻结、备份、补 root 证据、校验包状态）；P1 引擎基础与四个旧容器；P2 视业务重要性的 fn-wireguard/quark/pansou/msedge；P3 openspeedtest。不要靠重复 UI 点击“启动”或全量重建来试错。

## 4. 最小风险修复方案与回退

> 以下是**待授权方案，未执行**。要求维护者授权 root/维护窗口与 PVE 快照；不修改业务数据。若只能继续用 admin，就停在只读证据补充这一步。

### 4.1 禁止先行事项

- 不要再次 `apt-get upgrade`、`apt-get -f install`、盲降/盲升 Docker 包或重装 Docker。当前 apt 候选仍旧，极易重演。
- 不要 `docker compose down -v`、`docker system prune --volumes`、手工删除 `/vol2/docker` 或 `/var/lib/containerd`。
- 不要只执行 `systemctl restart docker` 当作修复（旧 shim/task 仍在）；也先不要 `compose up --force-recreate` 四个旧容器——它会重建可写层，属于扩大改动，不是最小修复。
- 在确认包数据库和快照前，不要在 lab-host 界面点批量更新、重建或重启（管理后端会调用 update/compose/systemctl）。

### 4.2 授权后先做的只读补证与快照

1. 取得一次性、可审计的维护权限（不建议把 admin 永久加入 docker 组——等同 root 级权限）。最小范围：`adm`/systemd-journal 或等价的临时 sudo 读日志；`docker` API 只在维护窗口使用。
2. root 只读导出：`journalctl -u containerd -u docker -u dockermgr -k --since 2026-12-17 20:50`；`/var/log/apt/term.log`；`/var/lib/dpkg/info/containerd.io.postinst`、docker-ce/docker-ce-cli 等 postinst；`/var/log/updatemgr/*`；`dpkg --audit`；`apt-get check`（只读检查）；`docker info`、`docker ps -a --no-trunc`、`docker inspect` 的 State/LogPath；`iptables-save`/`nft list ruleset`。同时向用户确认是否在 20:59 左右运行过 `apt-get upgrade`、12-18 10:33–10:37 是否点过更新/重启。
3. 确认 **PVE 级的 VM 快照/冷备份覆盖 lab-host 的系统盘与业务虚拟盘**（存储是否支持快照需在 PVE 核实）；至少备份 Docker 元数据、4 个 compose 配置和业务 data 的独立副本。若数据库仍在，快照应转为冷备或用应用一致性手段，不能凭空认为在线快照一致。记下当前已安装包版本、容器 ID/镜像 digest、mount、端口。
4. 仅当 `dpkg --audit` / `apt-get check` 报告问题时，另立精确修复单：先让 lab-host 更新管理或使用同一版本组的本地 `.deb`，不要直接用当前候选版本升级。若包状态自洽，**这一步保持包不动**。后续治理是将整个 Docker 组件组作为同一版本批次 pin/hold（目前仅 hold 两个包，不够），并由维护者确认合适版本，而不是本次自动执行。

### 4.3 候选的最小改动：只清易失运行时状态

目标：清除 12-17 21:05 世代遗留的 shim/task，使新 containerd 可以为原容器重新创建任务；不删除容器配置、不删镜像/卷、不改 compose/网络规则。

1. 在维护窗口临时停 `dockermgr.service`（防 UI 并发操作），再有序停 `docker.service`、`containerd.service`。观察停止日志。当前四容器已为 Exited，baea1c 也已被停，停止不会主动杀死正在运行的生产容器；仍需记录当时状态防止后续变化。
2. 以 PID、启动时间、argv 和 cgroup 多重核对，只处理 **21:05 世代的五个旧 shim**：f8f14…(PID 5135，msedge)、176b…(5343，pansou)、44688…(5392，quark-auto-save)、90cbb…(5468，旧 openspeedtest)、2a42…(5514，fn-wireguard)。采样显示它们 PPID=1、cgroup 属 containerd.service、从 21:05 一直存活。PID 可能变化，**不得在本报告后盲杀数字**。先尝试优雅 TERM，超时后再 KILL，确认已退出。
3. 仅在上述进程退出且 Docker/containerd 已停后，把这五个 ID 对应的 `/run/containerd/io.containerd.runtime.v2.task/moby/<完整ID>` 目录移到同一临时文件系统的隔离位置保留（或等价的先备份后移除）；**不要碰 `/vol2/docker/containers`、`/vol2/docker/image`、卷和任何业务数据**。90cbb… 的容器元数据已不在了，更可确认它的 task 是残骸；仍应保留其运行时目录作证据后再清。
4. 先启动 containerd（核对为 1.7.29 的预期版本），再启动 docker；确认无同名旧 shim。之后 **逐个**启动四个原容器（此时不是 recreate），每次检查 `docker inspect` 的 State、Error、ExitCode、logs 和应用可用性；msedge 与 wireguard 有端口/宿主网络影响，建议先确认 PVE 控制台可达。`fn-wireguard` 若会改宿主路由，private-network SSH 成功是备用通道但不能想当然。
5. 四个稳定后启动最后被停的 baea1c openspeedtest；不应重建，直接 start。验证端口、应用日志、数据读写，再恢复 dockermgr。保留修复前后输出并更新交接。

上述操作的预期效果：消除四个 exit128 的目录冲突，同时只触碰 `/run`（tmpfs）、易失进程与停启窗口。**前提**是包状态自洽且根因判断正确；若 root 证据显示还缺挂载/包损坏，则先处理对应项，不能机械清理。

**备选（更粗但更简单）**：授权并备份后，对整台 lab-host VM 做一次**受控冷重启**。它会自然清空 `/run`、杀掉所有旧 shim；在包状态已稳定后，`unless-stopped` 的旧容器应自动启动（已被手动 stop 的 openspeedtest 可能不会）。该方案影响 SSH、NAS、所有 lab-host 服务，窗口比清运行时状态大，因此作为 fallback/现场无法安全逐个清理时的方案，不是首选。重启前后都必须核对状态。

### 4.4 回退与止损

- **回退锚点**：改动前 PVE 快照/冷备（含 lab-host 系统与虚拟盘）、Docker/业务数据备份、配置文件副本与当前容器 ID 清单；记录原 `/run` 目录已隔离备份。
- 本次计划不删除数据、不改网络/权限/镜像/容器配置，也不需要应用回退迁移；若验证异常，立即停住并收集 `docker inspect`/journal，不要连续重试或升级。
- 若清理后仍报 EEXIST，说明根因还缺条件：停止操作、保留日志、核对 containerd 路径/版本与所有 shim 是否还有残留；必要时经授权恢复 VM 快照再分析，不升级为全量 prune/recreate。
- 若新的管理/重建操作产生了实际业务写入，而随后必须回退，只能恢复相应业务数据备份；因此在恢复服务前应优先完成备份并确认应用状态。已隔离的 `/run` 任务是易失且旧世代，正常重启也会清空，无法作为正常运行态长期回退点。
- 包修复若另案获准：修改前保存原版包清单/快照；不要用当前候选版本填补健康基线；失败即回到快照/原安装版本。

## 5. Ubuntu/Linux 验证环境部署建议

### 5.1 当前资源边界

| 项目 | lab-host 客机内实际观察 |
|---|---|
| CPU/内存 | 6 vCPU（i3-lab-host 虚拟 CPU）、7.8 GiB RAM（用约 3.0，可用约 4.7）、4 GiB swap（用约 166 MiB）；采样 load 0.07–0.16，PSI 低 |
| 系统盘 | `/` 63G，余约 44G |
| 数据盘 | /vol1 3.8T，用约 348G、余约 3.4T；/vol2 36G，用约 14G、余约 23G |
| 现状 | 所有 Docker 业务暂不可用；NAS/SSH 可达；Btrfs RAID 健康、PVE 宿主总内存/总 vCPU/存储余量未核实 |

**无法从客机可见的 6 vCPU、7.8 GiB 推算 PVE 宿主还有多少可分配资源**。在 PVE 宿主上只读取证 `lscpu`、`free -h`、`pvesh get /nodes/<node>/status`、`pvesm status`、VM 配置与备份容量之前，不能承诺“足够开一台 4 GiB VM”。lab-host 是单物理 CPU/单机电源/共享存储，所以任何方案都无法隔离硬件故障与资源竞争。

### 5.2 三种方案的关系、隔离程度与风险

| 维度 | A. 现有 Docker 中建 Ubuntu 容器 | B. 在 lab-host Debian 上另装一套 Docker | C. PVE 上独立 Ubuntu VM |
|---|---|---|---|
| 共用什么 | 同一 lab-host 内核、Docker Engine/containerd/runc、/vol2/docker 数据根、宿主网络与 iptables、存储 | 同一 lab-host 内核与系统网络/磁盘；包名、二进制、服务名、/var/run/docker.sock、端口和 iptables 竞争；若只是第二 data-root 并不形成强隔离 | 仅 lab-host 物理 CPU/内存/供电、PVE 宿主、物理存储/网络；客机内独立内核、systemd、Docker/containerd、文件系统 |
| 隔离强度 | 中低：依靠 namespace/cgroup/网络/seccomp/挂载白名单；共享引擎故障域与内核。容器内 root 若逃逸即宿主风险。直接与现有服务同故障域 | 低：安装/降级同一套系统包即可能重演此次事故；共享内核和网络，Docker 组/socket=root，治理成本高；且仍是 Debian 12 而非 Ubuntu 发行验证 | 最高：独立内核/发行版/引擎/数据磁盘/虚拟网卡；不能等同于独立硬件 |
| 现有业务风险 | 恢复后启动容器几乎不扰动现有网络，但任何 daemon/containerd 维护、存储故障同样影响它 | **最高且不值得**：改包、同 socket/网桥/端口冲突，影响 lab-host 原始 Docker 管理 | 若资源配额/网络设置不当可能占满 CPU/内存、IP 冲突；可隔离独立虚拟磁盘、防火墙与限额 |
| 对 Ubuntu 验证的适合度 | 可做普通非特权 Linux/Node 快速验证；不等同完整 Ubuntu | 无优势（宿主仍 Debian），不建议 | 适合较完整 Ubuntu LTS 开发验证与风险测试；需维护 OS/VM |

**共用关系一句话**：A 复用现有引擎，B 仍复用 lab-host 内核和系统栈（还增加冲突），C 只共享物理机器/PVE。A/B 不能保护你免于下一轮 Docker 包升级；C 能把“被升级打坏”的影响限制在验证 VM。

### 5.3 推荐路线（分阶段、均需授权）

1. **现在到恢复前：不部署**。保留 `/vol1/1000/Projects/dsh-plugin-hub/` 空目录，不上传项目、不装第二套 Docker。先让原业务按第 4 节策略恢复/验证。
2. **长期首选：PVE 独立 Ubuntu Server LTS VM**。请先在 PVE 宿主只读确认余量，再按“2 vCPU、2–4 GiB RAM（有余量优先 4 GiB）、32–64 GiB 独立虚拟盘、2 GiB swap”这类保守起点定配额；若宿主没有余量，就调小/延后，不能用 overcommit 挤占 lab-host。独立虚拟盘放在经确认的 PVE 存储（是否可放 `/vol1` 的底座需从宿主核实，不能从客机推断）；为它保留快照/备份。Ubuntu 版本选一个受支持的 LTS 并记录确切版本，安装最小系统 + 所需 Node/工具。Docker 在该 VM 内独立安装、独立 data-root，版本锁定与更新由验证环境自行管理，不影响 lab-host Docker。
3. **资源不足或只需快速冒烟测试时的次选**：先等 lab-host Docker 恢复并稳定，再用一个**专用 compose 项目 + 专用 bridge 网络 + 受限 Ubuntu 容器**。只把它当临时/低成本验证，不当成发布放行的高保证环境。
4. **不推荐 B**。若未来坚持要有独立 Docker，必须用独立 VM 或在独立主机；仅给现有 Debian 加一个 socket/data-root 不能解决版本管理、内核共享与网络冲突，且无 Ubuntu 验证价值。

### 5.4 隔离方案（若选 A 容器）

- 专用项目名与网络（不要并入已有 pansou-network / edge_default / host），不发布端口到 LAN；确需 UI 时只绑定 `127.0.0.1` 或用 SSH 隧道。
- 只 bind 挂载明确的项目目录（`/vol1/1000/Projects/dsh-plugin-hub/` 的授权子目录）；不挂 `/vol1`、`/`、`/var/run/docker.sock`、`/proc`、宿主 `/lib/modules`；不 privileged、`network_mode: host`、不添加设备/能力。
- `cap_drop: [ALL]`、`security_opt: [no-new-privileges:true]`、以匹配宿主目录所有者的非 root UID/GID 运行；只读根文件系统 + 必要的 tmpfs/命名卷；设 CPU/memory/pids 上限、日志大小上限。若需要写项目目录，先验证目录 UID/权限（目前 admin:Users、mode700；不要靠放宽全局权限解决）。
- 选官方基础镜像并锁 digest；只安装必要 Node/pnpm/系统包；不把客户端真实凭据/模型密钥、SSH 私钥、Docker socket 放入。验收后清理容器与专用卷；不要因容器故障动宿主网络或系统包。**即使这样，A 仍与本次 Docker 故障同生死**。

### 5.5 隔离方案（若选 C Ubuntu VM）

- 独立虚拟磁盘 + 独立 VM；不直通 lab-host 的 `/vol1`/业务卷，不做 virtiofs/9p 共享，不挂 Docker socket；项目以一次性副本/快照进入 VM，避免验证代码误改真实数据。
- 独立虚拟网卡/网桥（可与 LAN 同段但用固定 IP），在 PVE firewall 限定进入 SSH/测试端口仅来自管理员地址/private-network ACL；不要加入 lab-host 的 Docker bridge。测试服务默认只听 VM 内或 `127.0.0.1`；对外访问按需白名单。
- 在 PVE 设内存/CPU 配额与磁盘配额，监控 lab-host 温度/负载/I/O；为 VM 单独快照与备份，不把待验证的 Docker 数据放在 lab-host 的 data-root。若验证需要更危险的内核/网络测试，只在该 VM 里做并保留一键快照回滚。
- 该方案仍共享 lab-host 物理硬件和 PVE 控制面：PVE 故障、物理盘坏、断电会同时影响两者；重要环境需异地备份/第二主机（超出本轮范围）。

## 6. 建议的下一步（等待用户裁决，不自动实施）

1. 请确认：12-17 20:59 左右是否你运行了 `apt-get upgrade`？12-17 21:03 是否有人重启/断电？12-18 10:33–10:37 是否为你在飞牛 UI 里点更新/启动/关闭？这些只影响“谁触发”的归因，不改变当前现场。
2. 授权一次只读补证（root/临时 sudo 读 journal、term.log、postinst、dpkg/apt 检查、PVE host 资源）并决定是否允许维护窗口做第 4.3 节的最小运行时清理 + VM 快照。
3. 业务恢复优先级由使用者确认，尤其 fn-wireguard 是否承载实际远程访问、需不需要 PVE 本地控制台；openspeedtest 最低。
4. PVE 宿主资源核实后再批准 C 方案配额；当前不部署、不写项目到该目录、不安装新软件。

## 附录 A：本次证据索引（本地）

| 文件 | 内容 |
|---|---|
| [01](logs/01-identity-systemd.txt)、[02](logs/02-unit-definitions.txt) | 身份、OS、systemd unit 全文 |
| [03](logs/03-mount-storage-resource.txt)、[04](logs/04-service-status-journal.txt)、[08](logs/08-process-timeline.txt) | 挂载/磁盘/内存、服务状态与 journal 权限、进程/世代时间线 |
| [05](logs/05-paths-permissions-context.txt)、[06](logs/06-trim-docker-config.txt)、[11](logs/11-datadir-access.txt) | 权限、CLI context、daemon.json、/vol2/docker |
| [07](logs/07-dockermgr-logs.txt)、[09](logs/09-dockermgr-1-log-signals.txt)、[10](logs/10-dockermgr-boot-window.txt)、[13](logs/13-trim-boot-logs.txt) | dockermgr/trim 启动日志窗口 |
| [12](logs/12-container-metadata-safe.txt)、[14](logs/14-hostconfig-compose-network-scripts.txt) | 5 容器安全元数据/HostConfig、compose、网络、nginx/管理脚本 |
| [15](logs/15-units-failures-map-paths.txt)、[16](logs/16-pkg-boot-context.txt) | 失败单元、网络映射、路径，apt/dpkg/journal/版本上下文 |
| [17](logs/17-package-change-chain.txt)、[18](logs/18-apt-policy-sources-logs.txt)、[19](logs/19-dpkg-init-updatemgr.txt)、[20](logs/20-dpkg-errors-repair-window.txt)、[21](logs/21-dpkg-trim-context.txt) | 包变更链、apt policy、dpkg 报错/维护窗口、trim 上下文 |
| [22](logs/22-final-state-refresh.txt) | 11:11 最终状态、完整容器 ID 与 shim 命令行 |

原始输出仅为本机留证；本地报告/交接属于未提交的工作区资料，不是已提交、已合并或已发布内容。

## 附录 B：完整容器 ID 与当时孤儿 shim（11:11 采样，操作前须重核）

| 名称/旧容器 | 完整容器 ID | 当时 shim PID |
|---|---|---|
| msedge | f8f14cbbcb6b1a173e079f63603a1945ab34720debbb67953ab5370d0e4b0af4 | 5135 |
| pansou | 176b367222cf1b64c9192e489812a0a4d4b5234cca2776167d34bc71223b468d | 5343 |
| quark-auto-save | 44688ba0d94fb2f608ed4be8f6b4c833c48e372c333a5105ded1e3b22f78325a | 5392 |
| 旧 openspeedtest（已从容器元数据删除） | 90cbb11a35b44c306c79e7e109d6bb683d2880771e0e331c15c3c43fbb407ac5 | 5468 |
| fn-wireguard | 2a42b98f150e6bc3d2cd12efaa2423bd59a059e59888e9e49bc25ee17f4c974a | 5514 |
| 新 openspeedtest（现存，已停） | baea1c0a79a7814f7cd374f43ca9a6fcd25f24007627f51c472bb1a1255bcd4a | 未见（已停） |

五个旧 shim 的 argv 共同形式：`/usr/bin/containerd-shim-runc-v2 -namespace moby -id <完整ID> -address /run/containerd/containerd.sock`，PPID=1。