# 第八轮 Linux L2 续接综合报告（三个独立方向完成）

- **批次规划**：`r8l-20261220-0229`
- **本轮续接目录**：[L2-20261220-190616](.)
- **前序本地核验目录**：[L2-20261220-185412](../L2-20261220-185412/README.md)（已接纳源码链与五包核验，本轮不重复）
- **独立控制草案目录**：[draft-batch/control](../draft-batch/control/README.md)（未部署、未冻结、未启动）
- **执行日期**：2026-12-20（Asia/Shanghai）
- **执行模式**：单 Agent 串行完成三方向（当前会话禁用原生子 Agent 工具）

> **总结论**：L2 三个独立方向（① lab-host 只读 SSH 预检、② 官方双 RC 宿主与工具只读元数据确认、③ `r8l` 独立控制层草案与静态检查）**已全部完成并留证**。未修改 `main/`、历史工作树、`r6l`、产品源码或 lab-host 配置；未上传文件、未下载安装包、未构建镜像、未启动容器。**尚未进入 L3，不宣称 Linux 已验证或双 RC 已正式支持。**

---

## 1. lab-host 只读 SSH 与资源预检（方向一 · 已完成）

原始日志：[ssh/lab-host-readonly-preflight.txt](ssh/lab-host-readonly-preflight.txt) · [ssh/lab-host-readonly-preflight-tail.txt](ssh/lab-host-readonly-preflight-tail.txt)。

| 检查项 | 实测结果 | 评价 |
|---|---|---|
| SSH 入口与路径 | `user@192.0.2.1:22`（`WLAN` 直连 `192.0.2.1 → 192.0.2.1`），`BatchMode=yes`、`IdentitiesOnly=yes`、`StrictHostKeyChecking=yes` | **通过** |
| 连接耗时与退出码 | 全量探测 `2116 ms`（尾段补采 `641 ms`，`exit 0`） | **良好**（首段尾行变量拼写瑕疵已由尾段补全） |
| 主机身份与系统 | `lab-host`、`uid=1000(admin) gid=1001(Users)`、`Debian GNU/Linux 12 (bookworm)`、`kernel 6.18.18.c1274-trim`、`x86_64` | **符合预期** |
| CPU / 内存 / Swap | **6 CPU**；RAM `7.8 GiB`（**`4.5 GiB` 可用**）；Swap `4.0 GiB`（`3.5 GiB` 可用） | **满足 ≥2 CPU / ≥4 GiB 基线** |
| 磁盘与挂载 | `/`（ext4）`63G` 总量 / `43G` 可用（29%）；`/vol1`（btrfs）`3.8T` 总量 / **`3.4T` 可用**（10%） | **充足** |
| 工具版本 | `bash 5.2.15`、`python3 3.11.2`、`jq 1.6`、`docker 28.5.2`、`compose v2.40.3`、`buildx v0.29.1` | **齐备** |
| 路径与属主 | `/vol1/1000/Projects/dsh-plugin-hub/linux-ci` 存在（`admin:Users 1000:1001 700`） | **正常** |
| `r6l` 旧批次状态 | `r6l-20261218-1409` 完好，manifest `cdb21b48…`（`2762 B`）**`15/15` 一致**，`work=0`、`reports=0`、`bootstrap-result=NONE` | **冻结未动** |
| `r8l` 新目录占用 | `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229` **不存在** | **无冲突** |
| Docker daemon / 资源占用 | `admin` 不在 `docker` 组，`unix:///var/run/docker.sock` 返回 `permission denied`（未使用 sudo） | **未核验项**（需 L3 前由本人 `sudo` 核查） |

---

## 2. 官方宿主与依赖来源元数据确认（方向二 · 已完成）

完整数据：[metadata/official-metadata-full.json](metadata/official-metadata-full.json) · 四类分级清单：[metadata/dependency-acquisition-manifest.md](metadata/dependency-acquisition-manifest.md)。

- **`@deepseek-ai/dsh` dist-tags**：`alpha: 0.3.0-alpha.1`、`latest: 0.3.0-rc.4`、`next: 0.3.0-rc.4`。
- **双 RC 核心事实**：
  - `0.3.0-rc.3`（HTTP 200）：`sha512-ASBp5S7i…`、`engines.node: ^24.22.3 || >=26.13.1`、`cordis: ~4.2.1`、`98` 直接依赖、`dsh-web-app` `175` 依赖。
  - `0.3.0-rc.4`（HTTP 200）：`sha512-oFCpk2UM…`、`engines.node: ^24.22.3 || >=26.13.1`、`cordis: ~4.2.1`、`98` 直接依赖、`dsh-web-app` `175` 依赖。
  - **两版直接依赖差异**：`@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-web-app` 均为 **0 新增、0 移除、0 非 RC 版本变更**。
- **`@deepseek-ai/cordis@4.2.1` 及伴生包**（`include`/`loader`/`timer`/`cosmokit`）：全部 HTTP 200 并记录官方 SHA-512 SRI。
- **Node.js 官方 Linux x64 SHA-256**：
  - `v24.22.3`（对齐 Windows）：`4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb`
  - `v24.24.0`（对齐 `r6l`）：`e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17`
- **pnpm 官方 tarball SHA-512 SRI**：
  - `11.21.0`（对齐 `r6l`）：`sha512-UhcFvOaJ…`（`shasum: 596bef0a…`）
  - `11.28.5`（对齐 Windows）：`sha512-SEVj0wtM…`（`shasum: 8f636626…`）
- **11 个 Linux x64 平台/脚本依赖**（含 `libreoffice-kit-linux-x64-glibc`、`sharp-linux-x64`、`koffi`、`node-pty`、`protobufjs` 等）：全部 HTTP 200 并记录官方 SRI；完整传递闭包留到获准的 Linux 联网 `prepare` 阶段解析并锁存。
- **未执行声明**：本轮仅查只读元数据，未下载完整 `.tgz` / `tar.xz`，未执行安装脚本，未探测 lab-host 出网。

---

## 3. 第八轮独立控制文件草案与静态检查（方向三 · 已完成）

独立创建于 [draft-batch/control/](../draft-batch/control/)（共 9 个文件，未改动 `r6l`）：
- `compose.yml`（唯一命名 `r8l-20261220-0229`，非 root `1000:1001`、只读 rootfs、`cap_drop: ALL`、`no-new-privileges`、2 CPU / 3 GiB / 512 PIDs、无 Docker socket、无宿主端口、`prepare` bridge 与 `runner` `network_mode: none`）
- `image/Dockerfile`（无 `# syntax=` 外部前端，强制校验 `NODE_VERSION`/`NODE_SHA256`/`PNPM_VERSION`/`PNPM_TARBALL_URL`/`PNPM_SHA512_SRI` 非空与哈希/SRI，记录 `/opt/ci-apt-packages.txt`）
- `image/prepare.sh`（顺序还原 `baseline.bundle → P → A → A2 → B → W2-D → W3-B Fix` 并断言 tree = `a62a2539…`；独立安装 `/work/hosts/rc3` 与 `/work/hosts/rc4` 并校验官方 SRI、`dsh --version` 与 Cordis 版本）
- `image/runner.sh`（校验 `/input` 只读、路径不逃逸 `/work`、`/proc/net/route` 无非回环默认路由；生成 Linux `pnpm.overrides` 映射五包只读 `.tgz`；保留 `R8L_REQUIRE_RC4_VERIFY_EXIT2=1`）
- `bootstrap.sh`（拒绝草案或含 `null`/`TBD` 的 `manifest`、严格代理 URL 校验、`--resume` 原样归档至 `attempts/`、调用 Compose 契约校验）
- `cleanup.sh`（仅删本批容器/网络/专用 tag，队列非空拒绝，永不 `prune`，保留 `work/`/`reports/`/`attempts/`）
- `check-contract.py`、`manifest.draft.json`、`README.md`

### 离线静态检查结果（[static-checks.log](static-checks/static-checks.log) · [wsl-cli-smoke.log](static-checks/wsl-cli-smoke.log)）

| 检查项 | 环境 | 退出码 | 结果 |
|---|---|---:|---|
| 4 个 `.sh` 换行符 LF | PowerShell | — | **4/4 LF_OK** |
| `bash -n`（4 脚本） | Git Bash + WSL Bash `5.3.9` | **0** | **8/8 OK** |
| `py_compile check-contract.py` | Python | **0** | OK |
| `check-contract.py --manifest manifest.draft.json` | Python | **0** | `manifest_structure=OK` |
| `docker compose config --format json` | WSL Compose | **0** | `WSL_COMPOSE_OK` |
| `check-contract.py --compose-json` | Python | **0** | `compose_contract=OK`（隔离/挂载/网络/无 socket/无代理烘焙全过） |
| `NO_R6L_LEAK_IN_R8L_COMPOSE` | PowerShell | — | **True** |
| `bootstrap.sh` 负例（`--help` / 未知参数 / 混用代理 / 凭据 URL / 端口 70000） | Git Bash + WSL Python `3.14.4` | `0/64/64/64/64` | 全部精确拦截 |
| `bootstrap.sh` 合法代理 / `--resume`（非 root）& `prepare.sh`（非 1000:1001） | WSL | `77/77/77` | 全部正确止于身份门控 |

---

## 4. 真实阻断、待授权事项与 L3 最小启动清单

### 真实阻断与待决策项
1. **Docker daemon 实时占用未知**（`admin` 无 socket 权限）：须在 L3 前由本人 `sudo` 检查容器/网络/镜像及基础镜像 `sha256:b70dd3…` 本地是否存在。
2. **lab-host 容器出网路径未实测**：须在 L3-B 首次默认无代理 `prepare` 时验证（不提前改 DNS/Clash/Docker daemon）。
3. **工具链版本二选一未冻结**：建议在 `manifest.draft.json` 选定 `Node v24.22.3` + `pnpm 11.28.5`（对齐 Windows，减少平台外变量），或保留 `v24.24.0` + `11.21.0`。
4. **容器内浏览器组件未裁决**：是否追加 headless Chromium / Playwright（若不装，Notifier 在线审批/问题点击与 MCP UI 切换须标为环境限制/未测）。
5. **`jobs/` 串行作业脚本尚未编写**（含 rc.3/rc.4 官方安装、重启、业务抽查、Verify `rc.4` `exit 2` 拒绝负例）。

### L3 最小启动清单（须分步单独授权，本轮未执行）
1. **前置决策与冻结**：选定 Node/pnpm 与浏览器方案 → 补写 `jobs/` → 将 `manifest.draft.json` 冻结为 `manifest.json`（`status: "FROZEN_FOR_L3"`，填入完整 `files[]`）→ 本人 `sudo` 只读检查 lab-host Docker 占用。
2. **L3-A（新批同步）**：仅上传 `r8l-20261220-0229` 的 `input/`、`control/`、`jobs/` 到 `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/`，远端逐项校验 SHA-256。
3. **L3-B（联网 `prepare`）**：本人 `sudo` 默认无代理运行 `bootstrap.sh`（失败即停、留证，用 `--resume` 归档，不自动换源/加代理/清理）；封存两版 `package-lock.json` 与 Cordis/apt 版本记录。
4. **L3-C（离线串行 `runner`）**：`network_mode: none`，先 `rc.3` 后 `rc.4` 跑同一套 `group-B-w3bfix` 五包；保留 `rc.4` Verify `exit 2` 负例；结束后按需经单独授权运行 `cleanup.sh`（绝不 `prune`）。

---

## 5. 校验

本目录所有交付物校验和见 [SHA256SUMS.txt](SHA256SUMS.txt)。本轮到此停止，交回主控审查。
