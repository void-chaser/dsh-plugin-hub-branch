# 第八轮 Linux L3-A 执行报告：定稿、负例校验、远端定向同步与复核

- **批次号**：`r8l-20261220-0229`（独立于 `r6l-20261218-1409`）
- **本地 L3 目录**：[L3-20261221-025938](.)（`batch/` 为冻结上传内容，`audit/` 仅本地留证、未上传）
- **远端批次目录**：`/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/`
- **冻结清单外部信任锚**：`control/manifest.json`（`9,980 B`，SHA-256 **`6386150f5d5c3604182fe0df3176b159c96e6e5f7e87b63f5d53af488c7c1f46`**）
- **状态档案**：[STATUS.md](STATUS.md) · [manifest.json](batch/control/manifest.json) · [manifest.sha256](audit/manifest.sha256)
- **执行日期**：2026-12-21（Asia/Shanghai）

> **总结论**：**`READY FOR L3-B`（未启动 L3-B）。** L3-A 全部本地定稿、10 项清单/失败负例测试、lab-host 身份与容量复核、32 文件 allowlist 定向同步、远端全量哈希/语法/Compose 契约复核（`exit 0`）以及用户本人执行的只读 `sudo` Docker 核查（`active`、`/vol2/docker` **`23G` 可用**、`r8l` 零冲突、固定基础镜像不在本地）均已完成。**本轮未执行任何 `docker pull`/`build`/`run`/`compose up`/`bootstrap`/`prepare`/`runner`，须待明确授权后方可启动 L3-B。**

---

## 1. 主控技术决策与 10 项草案修正对照

技术基线已固定：`Node v24.22.3`（Linux x64，`4f2b175a…fcfb`）、`pnpm 11.28.5`（`sha512-SEVj0wtM…`）、Ubuntu 24.04 digest `sha256:b70dd3c4…18`、**首批不装 Chromium / Playwright**、无代理、不自动换源、非 root `1000:1001`、2 CPU / 3 GiB / 512 PID、`runner` `network_mode: none`。

| # | 审查要求 | 本轮定稿落点 |
|---:|---|---|
| 1 | 删除自动切换镜像源逻辑 | `batch/control/bootstrap.sh` 移除 `BASE_B`/`1ms` 与所有 `--proxy` 参数；仅允许单一 `BASE_IMAGE_REF`（`docker.m.daocloud.io/library/ubuntu@sha256:b70dd3c4…`），无 fallback/重试 |
| 2 | `manifest.files` 禁止为空 | `batch/control/check-contract.py` 强制非空列表；负例 `empty_files` 返回 `exit 67` |
| 3 | 核查缺失/多余/重复/越界/符号链接 | `check-contract.py --manifest` 执行 `control/`/`input/`/`jobs/` 全集比对与路径规范化校验；10/10 负例通过 |
| 4 | 清单解析失败传播退出码 | `bootstrap.sh` 禁用 `readarray < <(...)`，改为 `if ! RUNTIME_RAW="$(python3 ...)"` 显式捕获退出码 |
| 5 | 安装脚本前核实宿主来源与 SRI | `prepare.sh` 先 `npm install --package-lock-only --ignore-scripts`，Python 全量核验 `https://registry.npmjs.org/` + `sha512-` + 6 个官方核心包锚 SRI 后，才执行 `npm ci` |
| 6 | 离线依赖缓存实际填充与验证 | `prepare.sh` 用 `pnpm store add` 预装 5 个 `/input/artifacts/*.tgz`，并用 `--offline --prefer-offline` 在临时目录验证零网络安装；不装整仓开发依赖 |
| 7 | `pnpm.overrides` 实际生效 | `jobs/020`–`050` 写入独立 `pnpm-workspace.yaml` 的 5 包 `file:/input/artifacts/*.tgz` 覆盖，断言锁中零公网 `@wingsky-1` 且解包 `lib/index.js` = `491ff949…` |
| 8 | 完整 `jobs/` 串行作业与防篡改 | 编写 `010`–`070` 共 7 个脚本并生成只读 `input/jobs-manifest.sha256`；`runner.sh` 执行前强制校验每个入队 `.sh` 的 SHA-256 |
| 9 | 双 RC 独立 `HOME`/`DSH_HOME` | `020`/`030`/`040`/`050` 各用独占 `/work/slots/<slot>/`，`realpath -m` 断言无逃逸；`060` 强制验证 Verify `rc.4` **`exit 2`** 且 stderr 含 `0.3.0-rc.4` 与 `0.3.0-rc.3` |
| 10 | 完整静态与负例检查 | 见第 3 节（含 WSL 与远端 lab-host 双方 `bash -n` 与 Compose 客户端契约校验） |

保留历史证据：未修改 `L2-20261220-185412/`、`L2-20261220-190616/`、`draft-batch/`、`r6l-20261218-1409/`、`main/`、`worktrees/` 或任何插件源码。

---

## 2. 实际串行作业清单（`batch/jobs/`）

详见 [batch/jobs/README.md](batch/jobs/README.md)。全部 7 个脚本已录入只读 `input/jobs-manifest.sha256`：

1. `010-env-isolation-audit.sh`：验证 `1000:1001`、`/input` 只读、无非回环默认路由、`v24.22.3`/`11.28.5`、源码树 `a62a2539…`、双宿主及 Cordis 版本。
2. `020-rc3-single-install.sh`：`rc.3` 独占槽位单包安装 `@wingsky-1/dsh-mcp-manager`，核对锁来源与 `lib/index.js` = `491ff949…`。
3. `030-rc3-all-lifecycle-and-contracts.sh`：`rc.3` 独占槽位聚合安装 `dsh-plugins-all`，初启/重启 `skills/list` 200（Verify 唯一）、4 插件接口 200、Usage 保留键拒收/own `__proto__` 保留/假 env 密钥零泄漏（UI 点击标 `untestedNoBrowser`）。
4. `040-rc4-single-install.sh`：`rc.4` 独占槽位单包安装 `@wingsky-1/dsh-mcp-manager`。
5. `050-rc4-all-lifecycle-and-contracts.sh`：`rc.4` 独占槽位聚合安装与初启/重启 API 契约对照（UI 点击标 `untestedNoBrowser`）。
6. `060-verify-isolated-dual-rc.sh`：Linux `dsh` shim 实跑 `verify-isolated.mjs`（SHA `277807f7…`）：`01-help`=`0`、`02-rc3-probe`=`0`（skip 且清理）、`03-rc3-fail`=`1`（清理）、**`04-rc4-reject`=`2`（诚实拒绝 `0.3.0-rc.4`）**，外部哨兵不变。
7. `070-summary.sh`：汇总生成 `/reports/l3-summary.json` 并明确列出 `untested_no_browser`。

---

## 3. 本地静态检查与失败负例结果

证据：[audit/static-checks/manifest-and-negative-tests.json](audit/static-checks/manifest-and-negative-tests.json) · [audit/static-checks/shell-and-compose-checks.log](audit/static-checks/shell-and-compose-checks.log) · [audit/static-checks/compose-effective.json](audit/static-checks/compose-effective.json)。

- 正向冻结校验：`check-contract.py --manifest` **`exit 0`**（`30` 文件）；`--emit-runtime` 输出 `18` 个完整变量。
- **10/10 负例全部拦截**：`draft_status`、`empty_files`、`missing_file`、`extra_file`、`duplicate_path`、`path_traversal`、`absolute_path`、`tampered_sha256`、`missing_runtime_pin`（均 `exit 67`）及 `emit_runtime_rejects_draft`（非 0）。
- `bootstrap.sh` 源码断言（排除注释行）：无 `1ms`、无 `BASE_B`、无 `readarray`。
- WSL Bash `5.3.9`：`bash -n` **11/11 OK**；`py_compile` OK；`docker compose config` **`exit 0`**；`compose_contract=OK`（`1000:1001`、只读根与 `/input:ro`、`cap_drop: ALL`、`no-new-privileges`、2 CPU / 3 GiB / 512 PID、`memswap_limit = mem_limit`、无 socket/端口/代理、`runner: none`）。
- CLI 负例：`--help`=`0`、`--proxy`=`64`（已禁代理参数）、非 root `bootstrap`=`77`、非 `1000:1001` `prepare`/`runner`=`77`。
- `input/jobs-manifest.sha256` 7/7 OK；`input/SHA256SUMS` 12/12 OK。

---

## 4. lab-host 核验、局域网同步吞吐与远端复核

证据：[audit/ssh/pre-sync-check.txt](audit/ssh/pre-sync-check.txt) · [audit/sync/upload-telemetry.json](audit/sync/upload-telemetry.json) · [audit/sync/remote-verify.txt](audit/sync/remote-verify.txt)。

- **同步前核验**（`PRE_SYNC_EXIT=0`）：`lab-host`、`uid=1000(admin) gid=1001(Users)`、WLAN 直连 `192.0.2.1 → 192.0.2.1:22`、`6` CPU、RAM `7.8 GiB`（**`4.6 GiB` 可用**）、Swap `3.4 GiB` 可用、`/` `43G` 可用、`/vol1` btrfs **`3.4T` 可用**、`r6l` manifest `cdb21b48…` 完好、`r8l` 目录原不存在。
- **定向 allowlist 上传**（仅 `control/`、`input/`、`jobs/` 共 `32` 文件 + 空 `work/`/`reports/`；无删除式同步、未传 `audit/`）：
  - 净荷字节：`60,632,294 B`；tar 流字节：**`60,661,760 B`（`57.85 MiB`）**
  - 实际耗时：**`4,227 ms`（`4.228 s`）**
  - 平均吞吐：**`13.68 MiB/s`（`114.78 Mbps`）**，`exit 0`
- **远端全量复核**（`REMOTE_VERIFY_EXIT=0`）：
  - `control/manifest.json` 外部锚 SHA-256 = **`6386150f5d5c3604182fe0df3176b159c96e6e5f7e87b63f5d53af488c7c1f46`**（`9,980 B`）
  - 远端 `check-contract.py --manifest`：**`manifest_ok=OK`**（30 文件全集/长度/SHA-256/无多余/无符号链接）
  - `input/SHA256SUMS` 12/12 OK；`input/jobs-manifest.sha256` 7/7 OK
  - 远端 Debian 12 bash `5.2.15` `bash -n`：**11/11 OK**
  - 远端 Compose `v2.40.3` 渲染 + 契约：**`compose_contract=OK`**
  - `R8L_WORK_COUNT=0`、`R8L_REPORTS_COUNT=0`、`R8L_TOTAL_FILES=32`；`r6l` manifest `cdb21b48…` 未动。

---

## 5. 用户本人只读 `sudo` Docker 核查结果（已完成）

原始输出已归档：[audit/ssh/sudo-docker-readonly-check.txt](audit/ssh/sudo-docker-readonly-check.txt)（2026-12-21 03:10 CST）：

| 核查项 | 实测结果 | 评价 |
|---|---|---|
| Docker daemon | `active`（`overlay2`、cgroup v2） | **通过** |
| CPU / 总内存 | `6` CPU / `7.759GiB`（同步前实测 `4.6 GiB` 可用） | **满足 ≥2 CPU / ≥4 GiB** |
| Docker Root Dir | **`/vol2/docker`**（btrfs `36G` 总量 / `14G` 已用 / **`23G` 可用**，37%） | **满足 ≥4 GiB 基线** |
| 同名容器 / 网络占用 | `name=dshhub-linux-ci-r8l-20261220-0229` 均仅表头（无冲突） | **通过**（注：未单独按 compose label 过滤，`bootstrap.sh` 启动前会再查 label 与 name） |
| 测试镜像 `dshhub-linux-ci:r8l-20261220-0229` | 不存在 | **无冲突** |
| 基础镜像 `sha256:b70dd3c4…18` | **不在本地** | L3-B 将从唯一获批来源 `docker.m.daocloud.io` 拉取（无自动换源/无重试） |

---

## 6. L3-B 最小启动命令与回退范围（**仅在上面 Docker 核查通过且获单独授权后运行**）

- **L3-B 启动命令**（默认无代理、单一镜像源、固定 `manifest.json` 外部锚）：
  ```powershell
  ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 "sudo R8L_MANIFEST_SHA256=6386150f5d5c3604182fe0df3176b159c96e6e5f7e87b63f5d53af488c7c1f46 bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/control/bootstrap.sh"
  ```
- **注意**：Compose 的 2 CPU / 3 GiB 限制**不覆盖 `docker build`** 阶段；如首次失败，保留 `work/` 与 `reports/`，不自动换源、不重试、不改网，须先审阅日志后再决定是否 `--resume` 或回退。
- **回退范围**：仅限获准后运行 `sudo bash /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/control/cleanup.sh`（仅删除本批容器/网络/专用 image tag，永不 `prune`，保留 `work/`、`reports/`、`attempts/` 与 `r6l`）。

---

## 7. 最终判定与说明

- **正式判定**：**`READY FOR L3-B`**（仅指前置条件已全部核实满足，**不包含 L3-B 或 L3-C 启动授权**）。
- **需注意**：固定摘要基础镜像 `sha256:b70dd3c4…18` 不在本地，L3-B 首次联网将从 `docker.m.daocloud.io` 拉取；Compose 的 2 CPU / 3 GiB 限制不覆盖 `docker build` 阶段；失败保留证据、不自动换源或重试。
- **本目录校验清单**：[SHA256SUMS.txt](SHA256SUMS.txt)。本轮到此停止。
