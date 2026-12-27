# 第八轮 Linux L3-B 执行报告：受控联网准备完成

- **批次号**：`r8l-20261220-0229`
- **归档目录**：[L3-B-20261221-031804](.)
- **状态档案**：[STATUS.md](STATUS.md) · [prepare-results.tsv](reports/prepare-results.tsv) · [prepare.ok](work/prepare.ok)
- **执行时间**：`2026-12-20T19:11:42Z` → `19:17:47Z`（约 6 分钟）
- **总体结果**：**`[bootstrap] RESULT exit=0`（`READY`）— 全程无代理、无自动换源、无重试，一次通过。**

> **边界声明**：本阶段仅完成镜像构建、源码树还原、双 RC 官方宿主审计与安装、以及离线 `pnpm-store` 验证。**尚未启动离线 `runner`（L3-C），不得表述为 Linux 兼容性或双 RC 运行验证已通过。**

---

## 1. 关键证据核验

- **`bootstrap-options.txt`**：`proxy_enabled=false`、`auto_mirror_switch=false`、`node=v24.22.3`、`pnpm=11.28.5`、唯一基础镜像 `docker.m.daocloud.io/library/ubuntu@sha256:b70dd3c4…18`。
- **源码树还原**：`baseline.bundle` → P → A → A2 → B → W2-D → W3-B Fix，Linux 内实际 `write-tree` = **`a62a25398248f554a7e2ac4c03d10fac79745216`**（`exit 0`，`3s`）。
- **双宿主安装与来源审计（先锁审计，后安装）**：
  - **`rc.3`**：`737` 锁条目、`6/6` 官方锚 SRI 匹配、`bad_sources=[]`、`missing_sri=[]`、`83` 平台/脚本项（Linux x64 glibc/脚本 `13` 项）、实装 `dsh=0.3.0-rc.3`、`@deepseek-ai/cordis@4.2.1`；锁 [host-rc3-package-lock.json](reports/host-rc3-package-lock.json)（`472,819 B`，SHA-256 `e797ab3ca0bbecb335ec8a0953697dfe1281f9a261bf7a6c8e6600664f7aae09`）。
  - **`rc.4`**：`737` 锁条目、`6/6` 官方锚 SRI 匹配、`bad_sources=[]`、`missing_sri=[]`、`83` 平台/脚本项（Linux x64 glibc/脚本 `13` 项）、实装 `dsh=0.3.0-rc.4`、`@deepseek-ai/cordis@4.2.1`；锁 [host-rc4-package-lock.json](reports/host-rc4-package-lock.json)（`472,819 B`，SHA-256 `80b3c4e49430e9cf33fd41793aab87282f050d1a012ad758c7221a52a9d6021a`）。
  - 两版各 `665` 个 Linux x64 实际安装包，`prepare.log` 与 `build.log` 完整落盘；系统 `apt` 包快照见 [prepare-apt-packages.txt](reports/prepare-apt-packages.txt)。
- **五包离线 `pnpm-store` 验证**：`pnpm store add` 后 `466` 文件落盘（实际路径 `/work/data/pnpm/store/v11`），离线校验 `pnpm install --offline --prefer-offline` 报 `resolved 5, reused 5, downloaded 0, added 5, done`（`963ms`）。

---

## 2. L3-B 新发现（带入 L3-C 重点观察）

1. **4 个包的 install script 被 npm v11 `allowScripts` 跳过未执行**（见 [prepare.log](reports/prepare.log)）：
   - `@deepseek-ai/dsh-subprocess-local`（`postinstall: node scripts/ensure-spawn-helper.mjs`）
   - `koffi@3.1.1`（`install: node ./cnoke.cjs ... --prebuild --release`）
   - `node-pty@1.2.0-beta.15`（`install: node scripts/prebuild.js || node-gyp rebuild`）
   - `protobufjs@7.6.6`（`postinstall: node scripts/postinstall`）
   - L3-C 启动真实 `dsh web` 时应重点观察上述脚本未执行是否影响进程/MCP stdio 子进程派生；**严禁私自改宿主或提前放开脚本**，先记录真实运行现象。
2. **`pnpm@11.28.5` 忽略了 `[redacted]` 环境变量**：实际内容寻址库落在 `$XDG_DATA_HOME/pnpm/store/v11`（`/work/data/pnpm/store/v11`）；因 `jobs/020`–`050` 使用 `file:/input/artifacts/*.tgz` 覆盖，仍可全离线安装，且会各自写入槽位隔离的 `$SLOT_ROOT/data/pnpm/store/v11`。

---

## 3. L3-C 最小建议启动步骤（**须另行明确授权，本轮未启动**）

1. 由用户本人启动离线串行 `runner` 容器（`network_mode: none`）：
   ```powershell
   ssh -t -i "$env:USERPROFILE\.ssh\id_ed25519_lab-host" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes user@192.0.2.1 'sudo docker compose -p dshhub-linux-ci-r8l-20261220-0229 -f /vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/control/compose.yml up -d runner'
   ```
2. 按 `jobs/README.md` 顺序（`010` → `020` → `030` → `040` → `050` → `060` → `070`）逐个拷入 `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/work/queue/pending/`，等待上一条 `done/` 且退出码 `0` 后再投下一条；完成后写入 `work/queue/STOP`。
3. 保留 `060` 中 Verify 对 `rc.4` 的 `exit 2` 拒绝负例；浏览器点击交互显式标为 `untestedNoBrowser`。

---

## 4. 校验

本目录所有文件校验和见 [SHA256SUMS.txt](SHA256SUMS.txt)。本轮到此停止，交回主控审查。
