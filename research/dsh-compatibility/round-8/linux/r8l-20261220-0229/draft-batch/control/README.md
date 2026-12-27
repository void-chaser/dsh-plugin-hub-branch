# r8l-20261220-0229 控制层草案（DRAFT）

> **警告**：本目录仅为第八轮 L2 本地准备草案，**尚未同步至 lab-host、尚未冻结 `manifest.json`、尚未获 L3 启动授权**。`bootstrap.sh` 会明确拒绝以 `manifest.draft.json` 或缺少 `selected_runtime` 锁定字段的配置运行（exit 64）。

## 设计要点（继承 r6l 并适配第八轮）

- **唯一资源命名**：project / container / network / image tag 全部绑定 `r8l-20261220-0229`，绝不触碰 `r6l-20261218-1409` 或业务容器。
- **最小权限与隔离**：非 root `1000:1001`、`read_only: true`、`cap_drop: ALL`、`no-new-privileges:true`、2 CPU / 3 GiB / 512 PIDs、无 Docker socket、无宿主端口映射、无自动重启；仅 `input:ro`、`work`、`reports` 挂载。
- **源码与五包绑定**：`prepare.sh` 从 `baseline.bundle` 顺序应用 P→A→A2→B→W2-D→W3-B Fix 6 份补丁并断言树对象等于 `a62a25398248f554a7e2ac4c03d10fac79745216`；按 `SHA256SUMS` 校验全部只读输入。
- **双宿主隔离**：`prepare.sh` 分别在 `/work/hosts/rc3` 与 `/work/hosts/rc4` 独立安装 `@deepseek-ai/dsh@0.3.0-rc.3` 与 `0.3.0-rc.4` 并校验官方 SHA-512 SRI、`dsh --version` 与 Cordis 版本。
- **离线串行 runner**：`network_mode: none`，启动前校验 `/proc/net/route` 无非回环默认路由、全部路径不逃逸 `/work`；生成 Linux `pnpm.overrides` JSON 将 5 个 `@wingsky-1/dsh-*@0.2.13` 精确映射至 `/input/artifacts/*.tgz`；保留 `R8L_REQUIRE_RC4_VERIFY_EXIT2=1` 约束。
- **Fail-closed 与回退**：`Dockerfile` 无外部 `# syntax=` 前端，强制要求 `NODE_VERSION`/`NODE_SHA256`/`PNPM_VERSION`/`PNPM_TARBALL_URL`/`PNPM_SHA512_SRI` 非空并逐一校验；`cleanup.sh` 仅处理本批资源，队列非空时拒绝清理，永不 `prune`，保留 `work/`、`reports/`、`attempts/`。

## 冻结为 L3 可用前的待决事项

1. 在 `selected_runtime` 中二选一锁定 `Node`（`v24.22.3` 对齐 Windows vs `v24.24.0` 对齐 r6l）与 `pnpm`（`11.28.5` 对齐 Windows vs `11.21.0` 对齐 r6l），并写入官方哈希/SRI。
2. 决定是否向镜像追加 headless Chromium / Playwright（以决定 Notifier 在线审批/问题点击与 MCP UI 切换是否纳入容器内执行）。
3. 编写 `jobs/` 串行作业脚本（rc.3 安装与业务 → rc.4 安装与业务 → Verify `rc.4` `exit 2` 拒绝负例）。
4. 将 `manifest.draft.json` 冻结为 `manifest.json`（`status: "FROZEN_FOR_L3"`），填入完整 `files[]` 字节数与 SHA-256，并在本地/远端完成复算。
5. 由用户本人确认 L3-A 同步、L3-B 联网 prepare（含 sudo 检查 Docker 占用）和 L3-C 离线 runner 的分步授权。
