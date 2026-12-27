# 离线命令与退出码账本

工作根：`WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\r15-tools46-offline-20261224-1505`。没有启动真实宿主、Sandbox、Edge、安装器、服务或网络探针。

| 用途 | 命令 / 运行方式 | 实际结果 |
|---|---|---|
| 从任务45输入复制到新副本（排除本地配置） | `robocopy` source batch → task46 batch, recursive copy excluding `config.local.json` (retained notes do not include the full argument line; not reconstructed) | exit 1，robocopy 表示已复制文件；随后 24 项逐项核验均存在。 |
| WSB reader 单测 | `python3.12.exe -I -B tools\wsb-env.py selftest` | exit 0；69/69。 |
| B-2 archive roundtrip | `python3.12.exe -I -B tools\offline\b2_archive_roundtrip_test.py` | exit 0；9/9。 |
| port42离线控制 | `python3.12.exe -I -B tools\offline\port42.py` | exit 0；注意 bridge 正控仍是手工合成 fixture，不是生产路径证据。 |
| 固定完整离线套件（最终独立复跑） | `$pwshExe = (Get-Command pwsh -ErrorAction Stop).Source; & $pwshExe -NoLogo -NoProfile -NonInteractive -File 'WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\r15-tools46-offline-20261224-1505\tools\offline\run-offline.ps1'; $code = $LASTEXITCODE; "exit=$code"; exit $code` | exit 0；`commands=28; failures=0; scratchRemoved=True`。PowerShell 7.7.1；Node 26.15.0受限 `--permission`；Python 3.12.16 `-I -B`。 |
| 输入清单哈希核验 | PowerShell `Get-FileHash -Algorithm SHA256`，逐项比较 source 与 copy | 源 25/25；副本 24/24；恰有 5 项不同（见 `tool-diff-summary.json`）；无缺失。 |
| Notifier kit manifest | `Get-FileHash tools\notifier\kit\MANIFEST.sha256 -Algorithm SHA256`；按文件逐项核验 27 条 | 27/27；SHA-256 `751cde94382bebc22e074cab8c2784732a7b462151fe7ee6d627d4303b041248`。 |

## 保留的非零历史尝试

- Windows PowerShell 5.1 调用 full runner：exit 1，`Method invocation failed because [System.Security.Cryptography.SHA256] does not contain a method named 'HashData'.` 随后改用正常 `pwsh`（PowerShell 7），未使用 Bypass。
- 首次 clock selftest：exit 1，68/69；负例修改后没有恢复 initial DOM，修正夹具复位后 69/69。
- 首次完整套件：2 个 port42 case 失败，因合成 fixture 尚未带 `orderClockSource` / `orderMonotonicMs`。更新 fixture 后专项和整套均通过。

## 输出元数据复核

最初发现 runner 把 summary/commands 标为 `r15tools42`、scratch 命名为 `r15tools44`。只在 task46 副本修正为 `r15tools46`，没有改 test cases；修复后最后一次整套复跑 exit 0。该次 `run-summary.json` schema=`r15tools46-offline-run/1`，`commands.json` schema=`r15tools46-offline-commands/1`，实际 scratch 为 `WORKSPACE/r15tools46-offline-46c7c03a6374`，summary/commands 均记录 scratchRemoved=true。内部 guest-DNS 与 runprofile-fixture 子记录保留其生产者 schema 版本 `r15tools42*`，它们不代表本次 runner 批次身份。最终 hash核验为 24/24、0 mismatch，R14 tgz 与 manifest SHA 均符合冻结值。首次汇总复判误把 `scratchRemoved` 当作 summary 顶层字段，产生 exit 1；确认该字段位于嵌套命令记录后，按实际嵌套结构复核 exit 0，未更改任何证据或测试结果。
