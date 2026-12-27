# 第八轮 Linux L2 续接状态（STATUS）

- 批次规划：`r8l-20261220-0229`
- 续接目录：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L2-20261220-190616/`
- 控制草案：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/draft-batch/control/`
- 记录时间：2026-12-20 19:10（Asia/Shanghai）
- 执行模式：单 Agent 顺序完成三个独立方向（本会话禁用原生子 Agent 工具）
- **当前状态：`L2_COMPLETE_READY_FOR_REVIEW_NO_L3` — 三项独立工作全部完成并留证；未修改产品源码、`main/`、`r6l` 或 NAS 配置；未上传、未构建、未启动任何容器；交回主控审查，暂不进入 L3。**

## 三方向完成情况

| 方向 | 状态 | 核心结果 |
|---|---|---|
| 一、lab-host 只读 SSH 预检 | **已完成** | 直连 WLAN `192.0.2.1→192.0.2.1:22`，`exit 0`（`2116 ms` + `641 ms`）；Debian 12 x86_64、6 CPU、4.5 GiB 可用内存、`/vol1` 3.4 TiB 可用；`r6l` 完好（`15/15`、`work/reports=0`）；`r8l` 目录未创建（无冲突）。`admin` 无 Docker socket 权限（预计行为，容器/镜像/网络占用待 L3 前由本人 `sudo` 核查） |
| 二、官方宿主与依赖元数据 | **已完成** | 只读查询 `registry.npmjs.org` 与 `nodejs.org` 全部 `HTTP 200`；`dsh@0.3.0-rc.3`/`0.3.0-rc.4`（均 `cordis ~4.2.1`、`engines.node: ^24.22.3 \|\| >=26.13.1`、`98` 直接依赖、`dsh-web-app` `175` 依赖，两版间 0 增删/0 非 RC 变更）及 `Node v24.22.3`/`v24.24.0` SHA-256、`pnpm 11.21.0`/`11.28.5` SRI、11 个 Linux x64 平台/脚本依赖元数据全部确认 |
| 三、独立 `r8l` 控制文件草案 | **已完成（静态通过）** | 已在 `draft-batch/control/` 创建 9 个独立文件（零 `r6l` 引用）；Git Bash 与 WSL Bash `5.3.9` `bash -n` **4/4 exit 0**、`py_compile` exit 0、`manifest.draft.json` 结构 exit 0、WSL Docker Compose JSON 渲染与安全契约断言 **exit 0**、WSL CLI 负例（凭据代理/越界端口 `64`、非 root `77`）全部符合预期 |

## 仍需裁决 / 待授权（非本轮阻断）

1. 在 `draft-batch/control/manifest.draft.json` 中锁定 `Node`（`v24.22.3` 对齐 Windows vs `v24.24.0` 对齐 `r6l`）与 `pnpm`（`11.28.5` vs `11.21.0`）。
2. 决定是否向镜像追加 headless Chromium / Playwright（以决定容器内是否实测 Notifier 审批/问题点击与 MCP UI 切换）。
3. 编写 `jobs/` 串行作业脚本（含保留 `rc.4` Verify `exit 2` 负例），冻结 `manifest.json` 并补全 `files[]`。
4. L3 前由本人 `sudo` 核查 lab-host Docker daemon/容器/网络/镜像占用；随后分别授权 L3-A 同步、L3-B 联网 `prepare`、L3-C 离线 `runner`。
