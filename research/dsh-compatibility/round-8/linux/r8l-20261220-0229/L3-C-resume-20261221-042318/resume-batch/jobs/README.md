# L3-C 补跑作业说明（`resume-20261221-042318`）

本目录仅包含第八轮 Linux L3-C 补跑的 3 个独立脚本副本，不修改任何 L3-A 冻结文件：

1. `030-rc3-all-lifecycle-and-contracts.sh`（独立槽 `rc3-all-resume`）：修正官方 CLI 启动参数（移除前置 `web` 位置参数、加 `--no-open`），移除 `rm -rf`，补全日志令牌/假密钥脱敏，修正 Usage 保留键探针（`adapters/inspect` 传合成适配器文件、`adapters/select` 用 `adapterName`），并覆盖 `h1` 与 `h2-restart` 全部字段与退出状态断言。
2. `050-rc4-all-lifecycle-and-contracts.sh`（独立槽 `rc4-all-resume`）：与 `030` 对称，面向 `rc.4` 宿主。
3. `070-summary.sh`：先对 `/input/first-round-reports/` 做 SHA-256 锚校验，再读取首轮接纳结果（`010`/`020`/`040`/`060`）、首轮失败证据（`030` `exit 1`）与本次补跑（`030`/`050`），独立复核全部字段后输出 `/reports/l3-resume-summary.json`。

执行规则：经原始 `/opt/ci/runner.sh` + 只读 `/input/jobs-manifest.sha256` 哈希校验后，严格串行投递：`030` 通过 → `050` 通过 → `070`。任何失败立即停止后续投递。
