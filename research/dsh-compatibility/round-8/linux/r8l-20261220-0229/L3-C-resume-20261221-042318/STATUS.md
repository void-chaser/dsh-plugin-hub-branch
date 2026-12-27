# 第八轮 Linux L3-C 补跑状态（STATUS）

- 批次号：`r8l-20261220-0229`
- 本地补跑目录：`research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L3-C-resume-20261221-042318/`
- 远端独立补跑目录：`/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/resume-20261221-042318/`
- 补跑清单 SHA-256：`c284f5096f5b3b390431486d266547ec16d2175495d14184e3f08d1661227a82`
- 更新时间：2026-12-21 04:53（Asia/Shanghai）
- **当前状态：`L3C_RESUME_CLOSED_STOPPED_AT_030_MISSING_WEB_APP_BUNDLE`**

## 最终结果

- `030-rc3-all-lifecycle-and-contracts`：`exit 1`（`48s`）。离线聚合安装 `+5` 成功（`1.1s`，锁 `0b7a521b…`），首轮 CLI 参数错误已消除；自定义 profile `dsh.profile.bundles` 缺宿主已安装的 `@deepseek-ai/dsh-web-app`，致 3 插件 `pending (waiting for service: webServer)` 超时。
- `050` / `070`：按失败即停规则未投递。
- `runner-resume`：**已按用户选择方案 B 正常停止**（`exited`、`ExitCode=143`、`signal_at=2026-12-20T20:52:32Z`），无残留进程，全部容器、镜像与证据保留。
- 原冻结清单 `6386150f…` 与首轮 6 项锚文件全部复算无误。
- **交回主控审查**；未提交、推送、合并、改线上 Issue 或发布。
