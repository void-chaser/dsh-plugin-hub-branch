# Linux 依赖锁定与获取清单（四类严格区分）

> 依据：`metadata/official-metadata-full.json`（只读查询于 `2026-12-20T11:07Z`，零归档下载、零安装脚本执行、零 NAS 出网探测）及上一轮 `L2-20261220-185412/manifest-r8l-l2.json`。

## 1. 当前已经锁定的输入（本地已有文件 + 实测哈希）

| 类别 | 项目 | 字节 | SHA-256 / SRI |
|---|---|---:|---|
| 源码基线 | `baseline.bundle`（commit `952447f9…`） | 59,028,532 | `c66eaf8524fb7b1f6e6c62ded8de76e143c4b0b7960cbc585c48365ade0e8d4c` |
| 补丁链（6 份） | P / A / A2 / B / W2-D / W3-B Fix → tree `a62a2539…`（74 项） | 见 `manifest.draft.json` | 6/6 已在上一轮 L2 核验匹配 |
| 实验五包 | `group-B-w3bfix` 全部 5 个 `.tgz` | 331436 / 405743 / 7007 / 419465 / 98996 | SHA-256 与 SHA-512 SRI 全部已核验（见上一轮 L2 与 `manifest.draft.json`） |
| 基础镜像摘要 | Ubuntu 24.04 index digest | — | `sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18` |

## 2. 能够通过官方元数据确认的输入（HTTP 200 + 官方完整性锚）

| 包 / 运行时 | 版本 | 官方来源 URL | 官方完整性（SRI / SHA-256） | 关键说明 |
|---|---|---|---|---|
| `@deepseek-ai/dsh` | `0.3.0-rc.3` | `registry.npmjs.org` | `sha512-ASBp5S7iLwPiXq4F2ieQm7dxuXJllid2BcKgxkI2kkOUBIZBXbXblhIBP44Oes+Uq/j5189J6/nIPgcXTNPxUA==` | `98` 直接依赖，`engines.node: ^24.22.3 \|\| >=26.13.1`，`cordis: ~4.2.1` |
| `@deepseek-ai/dsh` | `0.3.0-rc.4` | `registry.npmjs.org`（`latest`/`next`） | `sha512-oFCpk2UMNSwwVECCq7HIbOD7zwg7z9CXkaDKXhUd00AdsE7fG6WFd4P32AN+qmO+uwvloK5QqHMReu1823p37Q==` | `98` 直接依赖，与 rc.3 **0 增删 / 0 非 RC 版本变更** |
| `@deepseek-ai/dsh-app-boot` | `0.3.0-rc.3` / `rc.4` | `registry.npmjs.org` | `sha512-qfnc45Tu…` / `sha512-omNGDt9A…` | 均 `10` 依赖（完整值见 JSON） |
| `@deepseek-ai/dsh-web-app` | `0.3.0-rc.3` / `rc.4` | `registry.npmjs.org` | `sha512-Gkiiux8j…` / `sha512-DGgUSlrx…` | 均 `175` 依赖，两版间 **0 增删 / 0 非 RC 版本变更** |
| `@deepseek-ai/dsh-skill-filesystem` | `0.3.0-rc.3` / `rc.4` | `registry.npmjs.org` | `sha512-hu272N2E…` / `sha512-qFBK8Spz…` | 均 `6` 依赖 |
| `@deepseek-ai/dsh-subprocess-local` | `0.3.0-rc.3` / `rc.4` | `registry.npmjs.org` | `sha512-G//HSt7a…` / `sha512-4LT7Hgx4…` | 均 `4` 依赖（含 install script） |
| `@deepseek-ai/cordis` | `4.2.1` | `registry.npmjs.org` | `sha512-Rjk4v00CUpqyKhH9jdvK+Y8nPLQs249EiCz363d+rApBuGsPGTreV6zP3UAsS+7D2MAmwhT4S6kk20S2Pv8Irw==` | 双 RC 均锁定 `~4.2.1` |
| `cordis-plugin-include` / `loader` / `timer` / `cosmokit` | `1.2.1` / `1.2.1` / `1.3.1` / `1.10.1` | `registry.npmjs.org` | 全部 HTTP 200 已记录 SRI | 见 JSON |
| `Node.js` Linux x64 | `v24.22.3`（Windows 同版） | `https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz` | SHA-256 `4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb` | 候选 A（与 Windows 对齐） |
| `Node.js` Linux x64 | `v24.24.0`（r6l 同版） | `https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz` | SHA-256 `e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17` | 候选 B（与 r6l 一致） |
| `pnpm` | `11.21.0`（r6l 同版） | `https://registry.npmjs.org/pnpm/-/pnpm-11.21.0.tgz` | `sha512-UhcFvOaJkk6scvWjWHEi82JonvZXHlW6gAdv1jfBETLs/62ib61Op5xIW/3b/T1aKlsFgFp36JPeceyKbMo7sQ==` | 候选 A |
| `pnpm` | `11.28.5`（Windows 同版） | `https://registry.npmjs.org/pnpm/-/pnpm-11.28.5.tgz` | `sha512-SEVj0wtMKtJ8tIqpT/KzAtvOvI/2vyiBbCWJiG4UbOf3bzVPO8GkOOb16XaMMCqgpvet2CMpA81M+BQmy8FNng==` | 候选 B |
| 11 个 Linux x64 平台/脚本依赖 | 各固定版本（`libreoffice-kit-linux-x64-glibc@0.2.4`、`node-addon-system-linux-x64@0.1.2`、`sharp-linux-x64@0.35.5`、`sharp-libvips-linux-x64@1.3.4`、`koffi@3.1.1`、`@koromix/koffi-linux-x64@3.1.1`、`ripgrep-linux-x64@1.18.0`、`node-addon-require-builtin-linux-x64-gnu@0.1.10`、`sherpa-onnx-linux-x64@1.13.8`、`node-pty@1.2.0-beta.15`、`protobufjs@7.6.6`） | `registry.npmjs.org` | 全部 HTTP 200 已记录 SRI | 见 JSON；`koffi`/`node-pty`/`protobufjs` 有 install script |

## 3. 应在 Linux 联网 `prepare` 阶段解析的依赖

- `@deepseek-ai/dsh@0.3.0-rc.3` 完整传递依赖闭包（含 Linux x64 可选原生二进制与安装脚本产物）→ 独立装入 `/work/hosts/rc3` 并归档 `package-lock.json` 与 SHA-256。
- `@deepseek-ai/dsh@0.3.0-rc.4` 完整传递依赖闭包 → 独立装入 `/work/hosts/rc4` 并归档 `package-lock.json` 与 SHA-256。
- Ubuntu 24.04 `apt` 运行/构建包（构建时落盘 `/opt/ci-apt-packages.txt` 固定实际版本快照）。
- 若 L3 决定在容器内跑 UI 审批/问题点击与 MCP `A→B→A` UI：headless Chromium / Playwright 及其系统依赖。

## 4. 仍然无法确认的真实阻塞 / 待决策项

1. **Docker 内部资源占用未核查**：`admin` 无 `/var/run/docker.sock` 权限，lab-host 当前实际运行容器、本地是否已有 Ubuntu `sha256:b70dd3…` 基础镜像及 BuildKit 可用性须在 L3 前由本人 `sudo` 核验。
2. **容器实际出网路径未实测**：本轮未在 lab-host 上探测出网或代理（如 `registry.npmjs.org`、`nodejs.org`、DaoCloud/1ms 镜源），须在获准 L3-B `prepare` 首次默认无代理试跑时取证。
3. **Node / pnpm 二选一待维护者裁决**（推荐对齐 Windows：`v24.22.3` + `11.28.5`，消除跨平台版本变量）。
4. **容器内 UI 自动化组件待裁决**（是否安装 Chromium/Playwright）。
5. **L3 `jobs/` 串行作业脚本尚未编写**（须在冻结 `manifest.json` 前补全并静态检查，保留 `rc.4` Verify `exit 2` 拒绝负例）。
