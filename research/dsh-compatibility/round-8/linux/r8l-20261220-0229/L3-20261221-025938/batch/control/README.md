# r8l-20261220-0229 控制层（L3-A 定稿 · 未启动）

- 固定运行栈：`Node v24.22.3`（Linux x64）+ `pnpm 11.28.5`（对齐 Windows 实验环境）
- 基础镜像唯一获批来源：`docker.m.daocloud.io/library/ubuntu@sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18`（**无自动换源、无代理、无自动重试**）
- 首批不含 Chromium / Playwright；仅走官方 CLI、API 及回环 mock。浏览器点击项在作业 JSON 中显式标为 `untestedNoBrowser`。
- 隔离边界：非 root `1000:1001`、只读根与 `/input:ro`、仅 `work`/`reports` 可写、`cap_drop: ALL`、`no-new-privileges`、无 Docker socket、无宿主端口、每容器 ≤ 2 CPU / 3 GiB / 512 PID、`memswap_limit = mem_limit`、`runner` `network_mode: none`。
- 注意：Compose 资源上限**不限制 `docker build` 阶段**，L3-B 前须确认 lab-host 可用内存与 Docker Root Dir 空间。
- 作业防篡改：`runner.sh` 在执行队列中任意 `.sh` 前强制对照只读 `/input/jobs-manifest.sha256` 核验 SHA-256。
- 退出码：`64` 参数/清单无效；`65` 非空目录未带 `--resume` 或资源已存；`66` 路径/符号链接异常；`67` 哈希/集合/SRI 不符；`77` 非授权 uid；`78` 缺工具。
- 清理：仅限获准后运行 `sudo bash control/cleanup.sh`，队列非空拒绝，永不 `prune`，保留 `work/`、`reports/`、`attempts/`、`r6l`。
