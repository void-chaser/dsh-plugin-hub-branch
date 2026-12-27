# 第八轮 Linux L3-C 首轮执行报告（离线串行 · 部分完成并诚实停点）

- **批次号**：`r8l-20261220-0229`
- **归档目录**：[L3-C-20261221-032100](.)
- **状态档案**：[STATUS.md](STATUS.md) · [results.tsv](reports/results.tsv) · [runner-env.txt](reports/runner-env.txt)
- **执行环境**：`dshhub-linux-ci-r8l-20261220-0229-runner`（`uid=1000 gid=1001`、`CapEff=0`、`NoNewPrivs=1`、`Seccomp=2`、`/proc/net/route` **0 路由**、`Node v24.22.3`、`pnpm 11.28.5`）

> **总结论**：**`010`、`020`、`040`、`060` 全部 `exit 0`；`030` 聚合安装成功，但在启动 `dsh` API 探测阶段因测试脚本误传 `web --profile <name>` 触发官方 CLI 报错 `select a profile only once`（exit 1）。** 本轮未绕过 `runner.sh` 哈希校验、未修改 `/input` 或产品源码，如实停点并提交最小修复方案供授权重跑 `030`/`050`/`070`。

---

## 1. 已通过的 Linux 实测结论（同套 `group-B-w3bfix` 五包）

1. **离线容器与安全边界（`010`, `exit 0`）**：
   - `1000:1001`、`/input` 只读、0 条默认路由（真 `network_mode: none`）、`CapEff=0`、`NoNewPrivs=1`、`Seccomp=2`、`tree=a62a2539…`、双宿主 `rc.3`/`rc.4`、`cordis@4.2.1` 全核验一致。
2. **双 RC 官方单包安装（`020` `rc.3` & `040` `rc.4`, 均 `exit 0`）**：
   - 均走官方 `dsh plugin --profile ... add` + 本地 Linux `pnpm.overrides`，全程离线（`786ms` / `800ms`），锁中零公网 `@wingsky-1`，解包 `dsh-mcp-manager/lib/index.js` = `491ff949…`（修复版）。
3. **`rc.3` 聚合包安装（`030` 前半段已通过）**：
   - `dsh-plugins-all` 离线安装 `+5`（`981ms`，锁 SHA `0b7a521b6c02d983f4d3a14f1e35f52811eb63ae38739dcd20e61d5b41b16e99`，见 [030-rc3-all-pnpm-lock.sha256](reports/030-rc3-all-pnpm-lock.sha256)），`lib/index.js = 491ff949…`、`SKILL.md = 5ac43bd5…` 校验通过。
4. **Verify Isolated 双 RC 脚本实跑（`060`, `exit 0`）**：
   - 实跑包内原样 `verify-isolated.mjs`（SHA `277807f7…`）：
     - `01-help`：`exit 0`
     - `02-rc3-probe-clean`：**`exit 0`**（成功在 Linux `127.0.0.1:3456` 拉起 `rc.3` `dsh web`、通过就绪断言、无凭据 skip 且 `leftover=0`；已脱敏本地日志中的临时令牌）
     - `03-rc3-controlled-fail`：**`exit 1`**（不存在插件诚实失败且 `leftover=0`）
     - `04-rc4-version-check`：**`exit 2`**（stderr 明确报 `实际版本: 0.3.0-rc.4；期望版本: 0.3.0-rc.3`，`leftover=0`）
   - 外部哨兵文件未改动。
   - **重要跨平台新发现**：`060-02-rc3-probe.err` 在原生 Linux 上同样打印 `未能从 dsh 产物提取内测声明版本与命名空间`——证明该警告并非仅由 Windows `.cmd` shim 引起。

---

## 2. 失败归因：`030`（及同类 `050`）

- **真实报错**（[030-rc3-all-h1.stderr.log](reports/030-rc3-all-h1.stderr.log)）：
  ```
  error: option '--profile <name>' argument 'r8l_rc3_all' is invalid. select a profile only once
  ```
- **根因（测试 harness 缺陷，非产品缺陷）**：`030` / `050` 错误地传了 `["web", "--profile", profile, "--host", "127.0.0.1", "--port", String(port)]`。对照 `verify-isolated.mjs:625` 与 Windows `w3c-official.cjs:25`，官方正确参数是：
  ```js
  ["--profile", profile, "--host", "127.0.0.1", "--port", String(port), "--no-open"]
  ```
  （不加前置 `web` 位置参数）。
- **未测项**：`030`/`050` 的启动/重启激活与 4 插件 HTTP API 契约、`070` 汇总、以及浏览器点击交互（`untestedNoBrowser`）。

---

## 3. 最小补跑建议（待用户授权，不绕过安全约束）

- **方案（推荐）**：授权我仅修改 `030` 与 `050` 的这一行启动参数（同时检查是否需按 W3-A/W3-C 给自定义隔离 profile 补 `dsh-web-app` bundle），在**保持 `runner` 离线与 `network_mode: none` 的前提下**，生成独立 `L3-C2` 补充脚本（经你本人 `sudo docker exec -u 1000:1001 dshhub-linux-ci-r8l-20261220-0229-runner` 执行，或更新独立批次 `jobs-manifest.sha256` 后再通过队列执行），绝不篡改已冻结的 `L3-A` `/input/` 或绕过 `runner.sh` 哈希校验。
- 完成后发送 `STOP` 退出 `runner`，并由主控汇总最终 Windows vs Linux 双 RC 对照结论。

---

## 4. 校验

本目录所有文件校验和见 [SHA256SUMS.txt](SHA256SUMS.txt)（`060-02-rc3-probe.out` 中的一次性回环令牌已在本地副本脱敏）。
