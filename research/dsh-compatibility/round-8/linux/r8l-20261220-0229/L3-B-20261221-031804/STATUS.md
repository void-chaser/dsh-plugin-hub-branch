# 第八轮 Linux L3-B 执行状态（STATUS）

- 批次号：`r8l-20261220-0229`
- 归档目录：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L3-B-20261221-031804/`
- 记录时间：2026-12-21 03:18（Asia/Shanghai）
- **当前状态：`L3-B_COMPLETE_READY_FOR_L3-C_REVIEW` — 联网准备全部 `exit 0`（无代理、无自动换源、无重试）；`work/prepare.ok` 已落盘，双宿主锁与离线 store 证据已拉回本地归档。尚未启动 L3-C 离线 `runner`，待主控审查并另行明确授权 L3-C。**

## 准备阶段结果

| 步骤 | 退出码 | 耗时 | 关键结果 |
|---|---:|---:|---|
| `compose_contract` | `0` | — | `services=prepare,runner user=1000:1001 caps=ALL=drop network=runner:none,prepare:ci-net` |
| `docker pull`（单一来源） | `0` | — | `docker.m.daocloud.io/library/ubuntu@sha256:b70dd3c4…18` |
| `docker build` | `0` | — | `dshhub-linux-ci:r8l-20261220-0229`（`Node v24.22.3` SHA-256、`pnpm 11.28.5` SRI、`1000:1001`、`/opt/ci-apt-packages.txt`） |
| `restore_tree` | `0` | `3s` | `tree=a62a25398248f554a7e2ac4c03d10fac79745216` |
| `audit_lock_rc3` | `0` | `172s` | `total=737 anchors=6 bad_sources=[] missing_sri=[] native_or_script=83` |
| `install_host_rc3` | `0` | `195s` | `dsh=0.3.0-rc.3`、`@deepseek-ai/cordis@4.2.1`、锁 `e797ab3c…` |
| `audit_lock_rc4` | `0` | `37s` | `total=737 anchors=6 bad_sources=[] missing_sri=[] native_or_script=83` |
| `install_host_rc4` | `0` | `56s` | `dsh=0.3.0-rc.4`、`@deepseek-ai/cordis@4.2.1`、锁 `80b3c4e4…` |
| `prepare_p[redacted]` | `0` | `4s` | `466` 文件、`/work/data/pnpm/store/v11`、`reused 5, downloaded 0, added 5`（`963ms`） |

## 需带入 L3-C 观察的两项实测发现

1. **npm `allowScripts` 告警（4 包未运行 install scripts）**：`@deepseek-ai/dsh-subprocess-local`（`ensure-spawn-helper.mjs`）、`koffi@3.1.1`、`node-pty@1.2.0-beta.15`、`protobufjs@7.6.6`。需在 L3-C 实际启动 `dsh web` 与执行插件时确认是否影响运行（尤其 `dsh-subprocess-local`）。
2. **`pnpm@11.28.5` store 实际路径**：`[redacted]=/work/pnpm-store` 被忽略，实际 store 位于 `$XDG_DATA_HOME/pnpm/store/v11`（`/work/data/pnpm/store/v11`）。L3-C 各槽位通过 `file:/input/artifacts/*.tgz` 仍可完全离线安装。
