# 第九轮 Linux 阶段报告（认证阻塞）

日期：2026-12-21  
范围：本机输入复核、旧 runner 只读审查、严格 SSH 前置连接尝试。  
结论：未进入 lab-host 远端核验或执行；不得视为 Linux 验收通过或失败。

## 已完成的本机检查

- 唯一候选源码树：`058cb058f0258bce7c1da715727a9d668501283b`。
- 五个原始 0.2.13 tgz 的 SHA-256 与候选 `SHA256SUMS` 一致：
  - MCP Manager：`1887b447c49e0930a2c2903de68ddd27bd7f37ef3cd60622710c4cf1cf235281`
  - Notifier：`a6cffc973eb96fcfff686737d97dfaf544a64041f23c7492facde696cbd25f55`
  - Plugins All：`af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d`
  - Provider Usage：`7ae5770aa04d2d7074e7902901726abdd2574d272412f9739056dd1b5bb3a906`
  - Verify Isolated：`11db55dca6260f5f7b36e8971e798636997544f7520055e9bda7109f56c65005`
- r9-min 状态仍为 75 项修改、12 项未跟踪；本轮未触碰该树。
- 已创建独立本机草案目录 `research/dsh-compatibility/round-9/linux/r9l-20261221-0612/` 和 Compose 草案。PowerShell 无 `docker`，但经 WSL 的 CLI 6.0.3 静态渲染 `docker compose config --quiet` 返回 exit 0；渲染结果确认 2 CPU、3 GiB、512 PID、UID:GID 1000:1001、network_mode none、pull_policy never、只读根与输入、cap_drop ALL、no-new-privileges、restart no、唯一容器名。该结果不替代 lab-host 镜像完整 ID、宿主或停机复核；草案未同步、未冻结，容器未启动。
- 草案已含五个非 root 作业及环境计划：010 只读隔离与输入审计；030/050 分别对 rc.3/rc.4 做官方离线聚合安装、安装后五包 manifest/engines 断言、初次启动与同 profile 重启、契约和释放检查；060 两版分别调用本槽已安装的 Verify；070 汇总。已在 WSL 对五份 shell 做 `bash -n`（均 exit 0），对 16 个内嵌脚本块（12 个 Node JS 块、4 个 MJS 夹具）做语法解析（通过）。均为本机静态准备，未运行候选或官方宿主，不构成 Linux 实测结果。
- 第八轮冻结 runner 会导出过时的 `R8L_REQUIRE_RC4_VERIFY_EXIT2=1`。只允许新批次只读复用；新作业入口应显式 `unset R8L_REQUIRE_RC4_VERIFY_EXIT2` 并断言 rc.4 Verify 正常成功。历史 runner 未修改。
- 已确认第八轮 L3-C 的 CLI 修正为 `--profile <profile> --host 127.0.0.1 --port <port> --no-open`（不加 `web` 前置参数），Usage inspect/select 分别需传 `file` 和 `adapterName`。这些脚本仍使用旧制品路径、旧 Verify/SKILL 摘要，不可原样投递。
- 第九轮 Linux 清单要求在每个新隔离 profile 首次启动前验证并装配宿主自带 `@deepseek-ai/dsh-web-app`，bundles 顺序为 base、web-app、候选五包聚合。

## 阻塞证据

严格连接使用 `BatchMode=yes` 和 `StrictHostKeyChecking=yes`，目标 `user@192.0.2.1`。两次均在认证阶段返回：

```text
user@192.0.2.1: Permission denied (publickey,password).
[exit code: 1]
```

SSH 未执行远端命令；本轮没有 sudo、远端读写、新批次目录创建、制品同步、容器启动或验收作业。未尝试索要密码、放宽主机密钥校验或改用其他凭据路径。

## 尚未验证

lab-host 旧 runner 停机、队列和进程状态、镜像完整 ID、磁盘/内存、Node/pnpm/Cordis/rc.3/rc.4 版本、自带 web-app、作业挂载与隔离参数均未在本轮复核。rc.3/rc.4 Linux 安装、初启、重启、API、Verify 正常/受控失败、清理和停机均未执行。

## 续接条件

用户需恢复既有受信 SSH 密钥/agent 可用性，或提供经授权且保留严格主机密钥校验的 SSH 入口。连通后先重新执行只读 lab-host 核验；任何旧批在运行、镜像/宿主/容量漂移、清单不符或隔离条件不足，立即停止且不投递。只有通过只读门槛后，才可按原授权创建独立 `r9l-时间戳` 批次、同步原始五包并串行运行。所有 sudo 仍由用户本人执行。

本阶段未确认或排除 Linux 特有产品兼容缺陷，不能回答四组合共用、Linux rc.4 Verify 是否已真实清理、技术验证是否结束或发行阻断是否清零。Windows 证据仅作为既有对照，不替代 Linux 实测。未提交、推送、合并、发布或修改线上 Issue。
