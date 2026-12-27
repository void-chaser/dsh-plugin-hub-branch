# r9l-20261221-0612 状态

阶段：**第九轮 Linux 定向验收全部完成并优雅停机，已生成双平台最终报告，交回主控审查。**  
批次性质：已冻结、已同步至 `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r9l-20261221-0612/` 并完成实测（锚点 `manifest.json` SHA-256 `f8d48b9f0a6668f12f776f38e9910a4e6524ffe740940e604bbdd33ad0b5cdfd`）。

## 身份与边界

- 唯一候选 Git tree：`058cb058f0258bce7c1da715727a9d668501283b`（`r9-min` `75 M + 12 未跟踪` 只读未触碰；`main` `952447f9` 干净）。
- 产品输入：原始五包 `0.2.13`（`SHA256SUMS` `fbc87c8533b6fb548ca659b093131593ed85a0a3ea074a3f125edb5023697285`，`494` 成员文件，零重打包）。
- 最终报告：[FINAL-DUAL-PLATFORM-REPORT-20261221.md](FINAL-DUAL-PLATFORM-REPORT-20261221.md)。
- 本地修正留证：[RESUME-LOCAL-REPORT-20261221.md](RESUME-LOCAL-REPORT-20261221.md)、[draft-changes.diff](audit/draft-changes.diff)、[original-draft](audit/original-draft/)。
- 远端/同步/停机留证：[lab-host-readonly-preflight-20261221.txt](audit/ssh/lab-host-readonly-preflight-20261221.txt)、[sudo-docker-readonly-check-20261221.txt](audit/ssh/sudo-docker-readonly-check-20261221.txt)、[remote-verify-20261221.txt](audit/sync/remote-verify-20261221.txt)、[sudo-docker-start-20261221.txt](audit/ssh/sudo-docker-start-20261221.txt)、[remote-reports.sha256](audit/sync/remote-reports.sha256)。
- 全部 70 份脱敏报告已回读至 [reports/](reports/)（SHA-256 逐项一致、远端与本地敏感信息正则扫描 `0` 命中）。

## 实测退出码汇总

- 本机静态与合成自检：LF/语法/`30/30` 合成/`4/4` 门禁/WSL 检查全过。
- lab-host 非 `sudo` 预检：`0`；远端 18 文件复算：`0`；容器启动与隔离检查：通过（`1000:1001`、`network_mode: none`、`read_only: true`、`capDrop=[ALL]`、`CapEff=0`、`NoNewPrivs=1`、`Seccomp=2`、无默认路由、无旧遮挡）。
- 串行队列（`reports/results.tsv`）：
  - `010-env-isolation-audit`：**`exit 0`**（`2s`）
  - `030-rc3-all-lifecycle-and-contracts`：**`exit 0`**（`19s`，锁 `d3815963…`、`494` 成员、初启/重启真实 `skills/list` `ok`、Verify 正常 `0`/受控 `1`/低版 `2`/非法 `2`）
  - `050-rc4-all-lifecycle-and-contracts`：**`exit 0`**（`20s`，锁 `d3815963…`、`494` 成员、初启/重启真实 `skills/list` `ok`、Verify 正常 `0`/受控 `1`/低版 `2`/非法 `2`）
  - `070-round9-linux-summary`：**`exit 0`**（`0s`，`passed=true`、`errors=[]`）
- 停机：`STOP` 哨兵优雅停机，`runner.stopped` 记录 `2026-12-21T05:19:09Z` / `reason=STOP`，`runner.ready` 已移除，`queue` `pending=0`/`running=0`/`failed=0`/`done=4`，`ps` 无 CI 残留，旧批 `r8l`/`r8l-resume`/`r6l` 清单未动。用户只读 `sudo docker ps -a` 复核（[sudo-docker-post-stop-20261221.txt](audit/ssh/sudo-docker-post-stop-20261221.txt)）：`r9l` 容器 **`Exited (0)`**，两旧 `r8l` 容器保持 `Exited (143)` / `Exited (255)`。

## 未测项与待确认

- 浏览器交互 `UNTESTED_NO_BROWSER`、真实凭据取数 `SKIP`（`no-api-key`）、双宿主内测声明 warning 保留（非阻塞）。
- HIGH 保留，合并、双 RC 正式支持及正式发行仍为 **NO-GO**。未提交、推送、合并、发布或修改线上 Issue。
