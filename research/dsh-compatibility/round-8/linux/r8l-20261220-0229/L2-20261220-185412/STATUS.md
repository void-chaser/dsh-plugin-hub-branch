# 第八轮 Linux L2 专项状态（STATUS）

- 批次规划：`r8l-20261220-0229`
- L2 运行目录：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L2-20261220-185412/`
- 记录时间：2026-12-20 18:57（Asia/Shanghai）
- 执行模式：单 Agent 串行（原生子 Agent 工具本会话禁用）
- **当前状态：`STOPPED_LOCAL_INPUT_GAP` — 本地候选源码链与五包实验制品已完整核验就绪；官方 Linux 双 RC 宿主材料及离线依赖锁定方案尚未就绪，按 L2 门控停在本地，未连接 lab-host SSH、未探网、未下载、未进入 L3。**

## 进度总览

| 步骤 | 状态 | 说明 |
|---|---|---|
| 本地工作树与源码候选链核验 | 已完成 | `main` 干净（`952447f9`）；4 个 tree 对象均在 `main/.git`；6 份补丁 SHA-256 全部匹配；`w8-w3b-fix` 工作树 74 项差异与 `a62a2539` 0 项失配 |
| 五包实验制品及来源证明 | 已完成 | `group-B-w3bfix` 5 个 `.tgz` 与清单、来源证明及 W3-C 锁 SRI 全部一致；全 `0o644`、0 原生二进制、4 功能包 0 运行时依赖 |
| Linux 官方双 RC 宿主材料与离线依赖 | 已完成（判定未就绪） | 本地无 Linux rc.3/rc.4 宿主 `.tgz` 或 `pnpm-lock.yaml`；`rc.4` 无任何 Linux 锁定/integrity；`r6l` 控制层仍为单 P 基线 |
| lab-host 只读 SSH 预检 | 未执行（按规则跳过） | 因宿主材料与依赖锁定方案未就绪，触发「输入无法确认时停在本地」条件 |
| L3（同步 / prepare / 离线执行） | 未授权 / 未执行 | 本轮仅授权 L2 |
| 本地归档与主交接更新 | 已完成 | 产出报告、manifest、差异表、本地验证 JSON、`SHA256SUMS.txt` 并更新 `handoff/README.md` |

## 已核实条件

1. 正式基线 commit `952447f9eda5ad6f388d12484fc1238dfe413d06`（tree `9a4ba555e0381bbfeca402e658212473bb5ad01d`）及 `baseline.bundle`（59,028,532 B，`c66eaf85…8d4c`）完整可用。
2. 补丁链 P → A → A2 → B → W2-D → W3-B Fix 全部 6 份 SHA-256 精确匹配；tree 链 `8db38dc3` → `94eec288` → `a62a25398248f554a7e2ac4c03d10fac79745216`（74 项 = 62 M + 12 A）均存在且与工作树 0 失配。
3. 唯一选定五包 `group-B-w3bfix` 字节、SHA-256、SHA-512 SRI、成员 mode（全 `0o644`）、uid/gid（`0:0`）、与 `sourceTree` 的 `package.json` 差异（仅 `catalog:`/`workspace:*` 展开、去 `prepublishOnly`、四功能包加实验 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`）全部核实；`dsh-mcp-manager` `lib/index.js` = `491ff949…`（修复版），其余四包逐字节复用 W2-D（其中三包复用 W2-B/C B）。
4. 已核验 `verify-isolated.mjs:168` 硬编码 `TARGET_DSH_VERSION = "0.3.0-rc.3"`，以及 `dir-imports-baseline.json` 中 `dsh-notifier.crossModuleRefs: 132→131` 既有差异。

## 真实缺口与停止原因

1. **缺失官方 Linux `0.3.0-rc.3` 宿主离线锁定闭包**：本地仅存 Windows 生成的 npm `research/rc3/package-lock.json`（737 包来自 `registry.npmjs.org`，含 13 个 Linux x64 平台/脚本依赖），无 Linux `pnpm-lock.yaml` 或宿主 `.tgz` 归档，不能替代 Linux 依赖证明。
2. **缺失官方 Linux `0.3.0-rc.4` 宿主来源与锁定闭包**：本地无任何 `0.3.0-rc.4` Linux 宿主 `.tgz`、lockfile 或 SRI（Windows Desktop `app.asar` 不可作为 Linux 宿主制品）。
3. **缺少独立 `r8l` 控制层与 manifest**：`r6l` 的 `bootstrap.sh` / `prepare.sh` / `runner.sh` / `cleanup.sh` / `Dockerfile` 仅针对单 P 基线，未适配 74 项树还原、双 RC 独立宿主槽、Linux `pnpm.overrides`、`pnpm` store 离线闭包。
4. **供应链锁定与版本差异**：`r6l` 使用 `Node v24.24.0` / `pnpm 11.21.0`（Windows 为 `v24.22.3` / `11.28.5`）；`pnpm` 安装无 tarball SRI，`apt-get` 无快照/deb 哈希锁定；若要在容器内复核 Notifier 审批/问题点击与 MCP UI，`r6l` 镜像缺少 Chromium/Playwright。
5. **停止原因**：严格遵守 L2 指令（「缺少可信宿主来源、候选身份、依赖锁定方案或哈希不符时停在本地，不下载、不探网」及「仅在输入满足条件时连接 lab-host」），本轮停在本地并一次性提交缺口清单与最小补齐方案。

## 未修改与保护范围

- 未连接 lab-host SSH、未探网、未下载、未同步远端、未提权、未启动 Docker 或容器。
- 未修改 `main/`、任何历史工作树、旧 `r6l` 批次、Windows 候选制品、产品源码、正式版本声明或线上 Issue。
