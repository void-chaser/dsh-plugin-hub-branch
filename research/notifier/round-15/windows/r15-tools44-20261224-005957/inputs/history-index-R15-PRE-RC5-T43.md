# 历史分界索引：`R15-PRE-RC5-T43`

记录日期：2026-12-24
用途：在将 DSH `0.3.0-rc.5` 暂按 `0.3.0-rc.4` 兼容并启动任务 44 前，对既有成果建立只读索引。本文件不追认任何旧证据为 rc.5 实测，不移动、不修改、不重新打标历史归档。

## 一、核心基线与冻结制品身份

- 仓库基线 commit：`952447f9eda5ad6f388d12484fc1238dfe413d06`（`main` 与 `origin/main` 干净且一致）
- R14 候选活树 `worktrees/r14-notifier-b3`：`83 M + 12 未跟踪`，零暂存，ABB3 Git tree `9da97e682fd1dace8d1806e495689bcb2cbaf188`（非提交）
- R14 清单：`research/notifier/round-14/windows/r14n-20261221-2303/SHA256SUMS.txt`（`685ecaed6aa565fc1624da1eab204d6cdfc9e44d311a786fca79638087587b0d`，87/87 校验 `bad=0`）
- R14 补丁：
  - `abb2-to-abb3.patch`：`f00d25247735d2ec55837b493681973f8eda7bf3ffc6b495b229233ebd7dc13f`
  - `r9-to-abb3.patch`：`9d068e4cc8a035a4b84f3d2c18494a643b2c8de45e0c428608766454d89f32b0`
- 唯一冻结单包：`wingsky-1-dsh-notifier-0.2.13.tgz`（413808 B，172 成员）
  - SHA-256：`d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`
  - `package/lib/client.js`：`c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f`
  - `package/lib/index.js`：`39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4`
- 双语兼容说明补丁：`handoff/44-rc5-compatibility.patch`（`39729dc2bac2ee1953de8038a57d66b4eab4f2883a28b56c8844070d7bf68336`，`git apply --check --whitespace=error-all` exit 0，未应用）
- 待发脱敏存档正文：`handoff/44-pre-rc5-archive.txt`（`188790628554af81bad20bda83e9fdcc0337f46308c90c6b132c61bb9762c32e`）

## 二、既有轮次与任务批次索引（切换至 rc.5 前）

| 批次/轮次 | 阶段 | 宿主/性质 | 关键摘要或锚点 | 既有结论 | 失败/未测/待办 |
|---|---|---|---|---|---|
| R9 (`r9-20261221-0519` / `r9l-20261221-0612`) | 五包兼容性基线 | Win/Linux × rc.3/rc.4 | Git tree `058cb058…`（非 commit） | 四功能包 `engines.dsh >=0.3.0-rc.3`，rc.3 编译基线不变，定向启动/重启通过 | 未涵盖全部功能；未测版本不承诺兼容 |
| R10–R13 (`r11n`–`r13n`) | Notifier 离线/定向修复 | rc.3/rc.4（含历史回放夹具） | 详见 `handoff/README.md` 对应章节 | R13 离线客户端 5/9；R12 存在外部模型列表 HTTP 401 历史证据 | R11/R12 脚本不得原样运行 |
| R14 (`r14n-20261221-2303`) | Notifier B3 补修冻结 | 离线合成 | `SHA256SUMS.txt` `685ecaed…`（87 项） | 离线客户端 9/9，主控限定接纳，制品冻结 | 未测真实桌面 toast/扬声器/外投及真实 16 项业务 |
| R15 `r15n-20261222-001255` | 业务验收矩阵定义 | 无实机运行 | `matrix.tsv`（26 行数据） | 定义 16 项业务（INST-01 至 RST-01），前置 ISO-01 `BLOCKED-ISOLATION` | 16/16 均未测 |
| R15 `r15a*` / `wsb*` / `r15-tools-20261223-161819` | 工具离线与早期沙盒尝试 | 离线 + rc.4 局部 smoke | 详见 `handoff/README.md` | 多次定位隔离/归档/复判缺口 | 不送测、不代替 B/C |
| R15 `r15-tools41-20261223-193850` | 工具离线联测 | 离线合成 | 外清单 `6b638c50…`（100/100） | 限定接纳离线修复；接口联测有 4 偏差 | 缺口交任务 42 |
| R15 `r15-tools42-20261223-204121` | 工具修复与 smoke | 离线 + rc.4 禁网 smoke | 25 命令离线 exit 0 | smoke 两次外层 exit 3，一次有人值守关闭清理 exit 0 | 缺正常释放观测 |
| R15 `r15-tools42b-20261223-205926` (T) | 工具续批与空载 runtime | 离线 + rc.4 禁网空载 | 五件组合 `05f2aae1…`；`wsb-env.py` `e92532f7…`；kit 27/27 `6b637c17…` | 主控限定接纳：`runtime-observer-20261223-02` 外层 exit 0/复判 exit 0，辅助释放与有人值守清场有证 | 载荷误含 `.log`；未点 DSH 设置；16 项 0/16；C 未启 |
| R15 `r15-tools43-20261224-001418` (S) | P0-1 白名单部分补修 | 离线合成 + 安装审计 | `SHA256SUMS.txt` `551c25a8…`（9/9）；`wsb-env.py` `e224596f…` | 主控判 `PARTIAL`：日志排除有效，v2 准入拒旧 v1；合成 26/26 | 3 假反例仍入包、关键件缺失未拒、台账漏洞、回放脚本缺失、v1 正控未换；P0-2/P1-1/P1-2/P1-3/P1-4 未做；16 项 0/16 |

## 三、历史回放脚本恢复锚点（来自 T/notifier/evidence）

- `r15a4-lead.r15-tools41.cjs`：`a7e35a36534bc2e233c6306a5a3b7472291f9badfe96a2f9557f057fe28da608`
- `lead-18-comparison-runner.r15-tools41.cjs`：`7ea5a96255ca1a68dc7d88f5f7e2e0a79e95b6db91231306b238f8cfb081dcd5`
- `r15a4-independent-replay.r15-tools41.cjs`：`ad1c5fa4679d259bd68290410876b27388f241d02acb5a21442bc753939d361c`

## 四、分界口径

- 此分界前，Windows Notifier 16 项真实业务执行数：**0/16**（非 16 项失败）。
- 所有 rc.3/rc.4/离线证据保持各自真实性质，不得改写为 rc.5 通过。
- GitHub 总单 #8 的存档状态以本批次 `evidence/gh-archive-result.json` 为准。
