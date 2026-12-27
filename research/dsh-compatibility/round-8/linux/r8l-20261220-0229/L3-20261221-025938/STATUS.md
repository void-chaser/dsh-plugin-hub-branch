# 第八轮 Linux L3-A 执行状态（STATUS）

- 批次号：`r8l-20261220-0229`
- 本地目录：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L3-20261221-025938/`
- 远端目录：`/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/`
- 冻结清单：`control/manifest.json`（`9,980 B`，`30` 个受管文件 + `manifest.json`/`manifest.sha256` = 远端总计 `32` 文件）
- 清单外部信任锚 SHA-256：`6386150f5d5c3604182fe0df3176b159c96e6e5f7e87b63f5d53af488c7c1f46`
- 记录时间：2026-12-21 03:04（Asia/Shanghai）
- **当前状态：`READY FOR L3-B`（未启动 L3-B） — L3-A 全部本地定稿、负例、32 文件定向同步、远端全量复核以及用户本人执行的 lab-host Docker daemon 只读 `sudo` 核查均已通过；待用户另行明确授权 L3-B 后，方可运行 `bootstrap.sh`。**

## 分项进度

| 项目 | 状态 | 证据 / 退出码 |
|---|---|---|
| 本地 `r8l` 控制定稿与 10 项审查修正 | 已完成 | `batch/control/`（无自动换源、无代理、无 `readarray`、锁审计先于脚本、离线 `pnpm-store` 实证、`jobs-manifest.sha256` 校验） |
| 实际双 RC 串行作业（7 个脚本） | 已完成 | `batch/jobs/010`–`070`（含独立 `HOME`/`DSH_HOME`、五包 `overrides`、Verify `rc.4` `exit 2` 强制负例、UI 点击显式 `untestedNoBrowser`） |
| 本地冻结与负例检查 | 已完成 | `manifest_ok=OK`（30 文件）；10/10 负例拦截；WSL `bash -n` 11/11、Compose 契约、CLI 负例均 `exit 0` |
| lab-host 身份、容量与冲突核验 | 已完成 | `PRE_SYNC_EXIT=0`（`lab-host`、6 CPU、`4.6 GiB` 可用 RAM、`/vol1` `3.4T` 可用、`r6l` 完好、`r8l` 原不存在） |
| 定向 allowlist 上传（32 文件） | 已完成 | `60,661,760 B`、`4.228 s`、**`13.68 MiB/s`（`114.78 Mbps`）**、`exit 0` |
| 远端全量哈希、语法与 Compose 契约复核 | 已完成 | `REMOTE_VERIFY_EXIT=0`（`32` 文件、`work=0`、`reports=0`、Debian bash `5.2.15` 11/11、Compose `v2.40.3` 契约 OK、`r6l` 未动） |
| lab-host Docker daemon 只读核查 | **已完成（用户本人 `sudo`）** | `active`、`overlay2`、cgroup v2、6 CPU、`7.759GiB` RAM、Docker Root Dir `/vol2/docker`（btrfs **`23G` 可用** / 37%）；`r8l` 容器/网络/测试镜像无冲突；固定摘要基础镜像不在本地（L3-B 将从唯一获批 `docker.m.daocloud.io` 拉取）。详见 `audit/ssh/sudo-docker-readonly-check.txt` |
| L3-B（`pull` / `build` / `prepare`） | 未授权 / 未执行 | 本轮止于 L3-A |
| L3-C（离线串行 `runner`） | 未授权 / 未执行 | 本轮止于 L3-A |
