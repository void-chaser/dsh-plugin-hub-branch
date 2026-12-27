# 任务 53｜纯 Notifier 已本地提交，lab-host 预检阻塞，NO-GO

2026-12-26，批次 `r15-pr53-20261226-0306`。只获 A+B 授权。**不建议推送或开关联 Fixes #20 的 PR**。Linux 和变异未跑；Windows 另有一次真盘缺行，后续未复现不等于已排除。无远端写入，无 push、PR、合并、线上 Issue 操作或发布。

## 阶段 B 停点与恢复前提

用户修复 SSH 配置后，严格主机密钥且非交互核验成功。阶段 B 的[只读脚本](preflight.sh)在 `user@192.0.2.1` 上[返回 46](preflight.log)，是本批预检脚本的缺件码，不是仓库 gate exit 2。`lab-host`，UID/GID `1000/1001`，6 CPU，内存可用 5.9 GiB，卷可用 3.4 T，Git 2.39.5，GNU tar 1.34。父目录可写，目标名不存在；`r8l-20261220-0229`、`r9l-20261221-0612` 只核对目录元数据，不进入旧批次或操作容器、镜像、卷。非交互 `command -v node` 与 `command -v pnpm` 均未找到，不能据此推断整机未安装。立即停止，没有检查外网或尝试别的登录方式。

没有创建或传输 bundle、远端工作目录、进程作业或持久数据，无远端清理对象。未 sudo、未改 SSH 或环境配置。Linux 冻结安装、Notifier build/test/typecheck、9 项 POSIX 用例、全仓静态与产物闸、gate:pr、Stryker 均 **NOT RUN**。不能据此判断 Linux 通过。下次需用户确认可用于非交互会话的 Node ≥24（建议与本批 24.22.3 对齐）和 pnpm 11.21.0 入口，明确继续后只读复核再同步同一 HEAD。只读复核示例：

```sh
ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o IdentitiesOnly=yes -o ForwardAgent=no -o ClearAllForwardings=yes -o HostName=192.0.2.1 admin@lab-host 'test "$(hostname)" = lab-host && id && command -v node && node -v && command -v pnpm && COREPACK_ENABLE_NETWORK=0 [redacted]=true pnpm -v'
```

## 阶段 A 身份

- [HEAD](commit-sha.log) `db6f9384a5a9a811a6db96b22d3f24c6c917a137`，`fix/notifier-history-refresh-winio`，独立 `worktrees/r15-notifier-pr`。父提交为 [origin/main](commit-parent.log) `952447f9eda5ad6f388d12484fc1238dfe413d06`。[文件清单](file-list.log) / [diffstat](diffstat.log)：仅 Notifier 17 M，+1924 / -184。未带入公共脚本、基线或其他包。
- [冻结核验](frozen.json)：51 账本 102/102、原树 99/99、补丁 `a3051d42a0e9a93094adedd46e37a8e665a2ae0f20db9fe57a542ee6c98560fa`；树 `8e2274459d1e37ee5a39d16e766f850a5156239b`。已验收单包 `192efbba19b592aa5d541060eae1228de83b6a5299c322f91d9f98679bb48c2d`，172/172。引用既有 52a/52b 验收，不是重测。
- [导入](import.tsv)逐字节一致；[提交后全表](committed.tsv)与末次提交前全表相同。154 个 `src/**` 文件 + 包声明 + 两份说明均与冻结候选逐字节一致，Git 对冻结树的路径差异 exit 0 且为空；仍为 `engines.dsh >=0.3.0-rc.3`。本地构建 `lib/index.js` SHA-256 `0a02544cfc5aea180769599f957d72b852e761cc5cbf45b6c590e25e749be1e7`，`lib/client.js` 为 `c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f`，均与归档包内容完全一致。未声称重新打的 tgz 整包比特一致。
- 相比冻结树只修改 `test/unit/shared/file-io-concurrency.test.ts`、`test/unit/stores/history.test.ts`。Node 数据属性先置为可监听的 getter，用 `vi.spyOn(process, "platform", "get")` 成对模拟，afterEach 恢复描述符。仅模拟用例加速计时；Windows 三类锁复用临时名、8 次退避共 380 ms、第 9 次调用成功或耗尽返首错，Linux 同错仅一次调用。历史读取对 ENOENT 以外故障拒绝并保留旧行，校验失败与恢复后追加。普通 Error、EXDEV、EIO、写临时文件 EACCES 等保留即时失败判据。未删除判据、增加 skip 或修改产品与阈值。

## 本机结果与风险

[逐条命令、目录、退出码、原始日志](STATUS.md)。使用独立临时 DSH_HOME、TMP 等，不接入真实 profile；包测试剥离环境代理。Node 24.22.3 / pnpm 11.21.0，[离线冻结安装](install.log) exit 0，复用 472、下载 0。首次只读脚本解析缩进错误两次 exit 1，校正后按 Git 交叉核实 17 项。

| 检查 | 实际 exit | 结论 |
|---|---:|---|
| [红线](red-line.log) / [CI 矩阵](ci-matrix.log) | 0 / 0 | 对 17 路径无标签核验；[过滤结果](filters.json) global=false，只命中 dsh-notifier，10 段全部失效增量基线 |
| [build](build.log) / [typecheck](typecheck.log) / [contract](contract.log) | 0 / 0 / 0 | contract 有提示，保留日志 |
| [lint 初版](lint.log) / [最终](diag-lint.log) / [format:check](diag-format.log) | 1 → 0 / 0 | 631 行超 600，合并重复输入构造，274 文件 0 error / 0 warning |
| [pack:check](pack-gnu.log) / [verify:npmlayout](layout-native.log) | 1 → 1 → 0 / 1 → 0 | Windows execFileSync 无法执行 pnpm.cmd；仅临时编译[原生入口](pnpm.cs)直传同版 pnpm，系统 tar 不支持 --force-local，pack 用 GNU tar 1.35；仓库闸未改 |
| [verify-dir-imports](dir-imports.log) | 1 | 15 项 client 未登记。`crossModuleRefs` 132→131 只提示。基准脚本 775 行将路径转 `/`，975 行拿 `client + sep` 比较，Windows 不匹配。[旧候选已有的公共修正](readonly-gate.log)不属于本分支，未移植、未放宽基线 |
| [全包](full-final.log) | 1 | 105 文件，1769 过、11 既有跳过；[9 个失败名](full-compare.json)与任务 51 逐个相同：D-Bus 6、临时音频 2、升级权限 1；不豁免 |
| [定向初次连续复跑](repeat-09.log) | 前 8 次 0，第 9 次 1 | 真盘历史快照出现行 7 代替期望的行 6。非已登记的 9 项；该次断言先失败，不能证明最终磁盘结果或 errno |
| [原真盘单跑](disk-only.log) / [直接源码隔离探针](disk.log) | 0 / 0 | 无前序模拟；后者 10 轮、12060 次读取，均等队列排空后验证 51 条及文本，未复现 |
| [最终定向 01](diagnostic-01.log) 至 [10](diagnostic-10.log) | 10 次均 0 | 仅给快照断言附带写入告警，负载和判据不变；每轮 71 过、6 既有跳过，含真盘 500 写、50 追加。一次缺行原因未定，不宣称已修复或绝对稳定 |
| [commit](commit.log) / [pre-commit、commit-msg](hook-exits.json) | 0 / 0 / 0 | 真实钩子均执行；prepare 自动更新共享 Git 钩子备用路径，已恢复两处原路径并回读。未绕过钩子 |

[最终工作树](final-worktrees.log)；主检出与新树均干净，原 WINIO 状态输出与导入前一致，原 R14 为 83 M + 12 未跟踪、暂存 0。隔离运行临时目录已移除，本地工作树与证据留存。

## 变异口径（未实测）

[十段及汇总](mutation.json)：0/10 已运行，killed / timeout / survived / noCoverage / covered / 差值均为 null。`gauntlet.config.json` 的 fixedCovered 为 92.27%，`observe-check.mjs:169` 比较下降是否超过 1 个百分点（91.27%）；`mutation-gate.mjs:114` 的 PR 单包硬阈值为 60%，两者不是同一判据。`shared`、`stores` 分别含两处后端实现；**client 段实际仅含 `src/client/**/*.ts`，不含 `index.tsx`**。不得把该段得分表述为覆盖 TSX，也未改配置。当前不能预测 mutation-verdict 全绿。待主控复核 Windows 缺行及目录闸、用户恢复远端条件再议。
