# 第八轮 Linux L3-C 首轮执行状态（STATUS）

- 批次号：`r8l-20261220-0229`
- 归档目录：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L3-C-20261221-032100/`
- 记录时间：2026-12-21 03:22（Asia/Shanghai）
- **当前状态：`L3-C_PARTIAL_STOPPED_HARNESS_CLI_ARG` — 离线容器安全隔离、双 RC 单包安装、双 RC 聚合安装（`030` 安装阶段）及 `060` Verify Isolated 双 RC（含 `rc.4` `exit 2` 拒绝负例）全部通过；`030` 随后在启动 `dsh` 时因测试脚本误传 `web --profile <name>` 触发官方 CLI 报错 `select a profile only once`（exit 1），`050` 与 `070` 按串行停止规则未投递。**

## 作业矩阵

| 作业 | 退出码 | 耗时 | 核心结论 |
|---|---:|---:|---|
| `010-env-isolation-audit` | **`0`** | `1s` | `1000:1001`、`/input` RO、0 默认路由、`Node v24.22.3`、`pnpm 11.28.5`、`tree=a62a2539…`、双宿主 `rc.3`/`rc.4`、`cordis@4.2.1` |
| `020-rc3-single-install` | **`0`** | `3s` | `rc.3` 单包 `dsh-mcp-manager` 离线安装（`786ms`），锁零公网来源、`lib/index.js = 491ff949…` |
| `030-rc3-all-lifecycle-and-contracts` | **`1`** | `4s` | 聚合安装**成功**（`981ms`，`+5`，锁 `0b7a521b…`，`lib/index.js = 491ff949…`，`SKILL.md = 5ac43bd5…`）；启动 `dsh` 阶段因脚本误写 `web --profile` 退出 `1`（**harness 缺陷，非产品缺陷**） |
| `040-rc4-single-install` | **`0`** | `3s` | `rc.4` 单包 `dsh-mcp-manager` 离线安装（`800ms`），锁零公网来源、`lib/index.js = 491ff949…` |
| `050-rc4-all-lifecycle-and-contracts` | 未执行 | — | 同 `030` 存在 `web --profile` 参数顺序缺陷，待授权修复 harness 后重跑 |
| `060-verify-isolated-dual-rc` | **`0`** | `6s` | 实跑 `verify-isolated.mjs`（`277807f7…`）：`01-help=0`、`02-rc3-probe=0`（`leftover=0`）、`03-rc3-fail=1`（`leftover=0`）、**`04-rc4-reject=2`（同时提及 `0.3.0-rc.4` 与 `0.3.0-rc.3`，`leftover=0`）**，哨兵不变 |
| `070-summary` | 未执行 | — | 待 `030`/`050` 补跑后汇总 |

## 实测新发现（Linux 原生）

1. **`verify-isolated.mjs` 内测声明提取警告在原生 Linux `0.3.0-rc.3` 同样复现**（`未能从 dsh 产物提取内测声明版本与命名空间`），不再限于 Windows `.cmd` shim。
2. **npm v11 跳过 4 包 `allowScripts` 未阻断 `060` 的 `dsh web` 启动**：`060-02-rc3-probe` 成功在 `127.0.0.1:3456` 拉起 `rc.3` `dsh web`、通过就绪断言、完成无凭据探针并清理（但 `030`/`050` 聚合 API 契约仍待修复 CLI 参数后实测确认）。
3. **本批 `runner` 容器当前保持空闲离线运行**（未发送 `STOP`），未修改 `/input`、未绕过 `runner.sh` 哈希校验。
