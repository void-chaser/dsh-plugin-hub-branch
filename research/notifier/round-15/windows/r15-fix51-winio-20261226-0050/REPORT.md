# 任务 51｜Notifier Windows 并发写修复与冻结：BLOCKED

2026-12-26，本地验证。定向判据通过，但原样全包测试 exit 1，未满足全部 exit 0；以下是冻结供复核的字节，不是门禁通过或实机验收通过的声明。没有启动 Windows Sandbox。无提交、合并、远端操作或发布。#20 保持打开，发行 NO-GO。

## 基线和受控改动

- `WORKSPACE/dsh-plugin-hub\main` 干净，HEAD 与本地 origin/main 均为 `952447f9eda5ad6f388d12484fc1238dfe413d06`。`worktrees/r14-notifier-b3` 原树 83 M + 12 未跟踪、暂存 0，R14 账本 87/87 校验一致，原包 SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`。
- `git worktree add --detach WORKSPACE/dsh-plugin-hub/worktrees/r15-notifier-winio origin/main` exit 0；`git diff --binary --full-index HEAD 9da97e682fd1dace8d1806e495689bcb2cbaf188 | git apply -` exit 0。临时 GIT_INDEX_FILE 执行 `git read-tree HEAD`、`git add -A -- .`、`git write-tree` 各 0，修前新旧树完全相同，见[修前证据](evidence/red-before-fix.json)。新树最终 87 M + 12 未跟踪、暂存 0，额外 4 个文件全部在 `packages/dsh-notifier/`。未在原树、主检出或旧归档写入；基线自带的其他包差异保持原样。
- `src/server/shared/file-io.ts:95`：只对 win32 的异步 rename 且错误对象的 code 严格为 EPERM、EBUSY、EACCES 才重试。8 次退避 5/10/20/40/60/75/85/85 ms，计划等待总和 380 ms（非 I/O 和调度的墙钟承诺）。只写一次临时文件，保留 FIFO 及显式 mode；持续锁耗尽返首次错误，其他失败即时走原清理和 FileWrite.reason。同步写仅服务装配升级独占路径，不给宿主主线程加阻塞等待，保持原语义。
- `src/server/stores/impl/history/index.ts:101,180`：读列表和追加共用 currentLines；仅 ENOENT 可按缺失开始，三类 Windows 锁同样有界重试。其余读失败抛出，追加在旧行读取失败时直接走原告警出口、不进入写盘；列表读失败保留 cause，但 message 固定，避免由原路由外送绝对路径。真实空文件、保留期及坏行规则不变。没有修改 clear、HTTP/SSE 契约、客户端、公共导出或 MCP Manager。两个内部模块各自保持私有参数，避免新增跨域导入或改第三个产品文件。
- `test/unit/shared/file-io-concurrency.test.ts:331`：复用原故障闸门，覆盖写阶段 EACCES、ENOENT/EXDEV、短锁复用、耗尽清理/首错/旧内容和 500 次真盘并发；原有普通 Error、FIFO、mode 等保留。
- `test/unit/stores/history.test.ts:532`：限临时历史路径注入 EIO 与三类锁，finally 恢复读函数。真实旧文件内容逐字核验、短锁恢复及 50 条追加下每个快照均须为非空完整前缀。没有新增 skip、放宽断言或改门禁。未跑变异、覆盖率或全仓跨包门禁。

## 先红后绿与全包验证

[隔离运行器](run.py)为每项生成独立临时 HOME、DSH_HOME、TMP 和缓存，并在退出时清除。Node v24.22.3、pnpm 11.21.0。原始执行参数、cwd、耗时、退出码、日志摘要及两个全量测试共有的九条失败逐项匹配见 [gates.json](evidence/gates.json)。每条有同名 `.command.json` 和 `.log`，最终以 `checked-` 前缀为准。所有数据仅为离线合成夹具。

[同一压力脚本](stress.mjs)在包目录用 `node <本批次>/stress.mjs` 直接加载被测源码，不注入错误。真实读写交错，原子写每轮并发 5 次顺序读；历史预置 1 行，排入 50 行，连续分组读直到内部队列排空，并检查精确行序及磁盘文本。快照数随队列用时变化，不作固定轮数断言。

| 判据 | [未修 ABB3](evidence/red-before-fix.log) exit 1 | [最终新树](evidence/checked-stress.log) exit 0 |
|---|---:|---:|
| 500 次写 / 2500 次读，EPERM:rename | 50 | 0 |
| 历史追加 50，EPERM:rename / 缺行 | 15 / 15 | 0 / 0 |
| 最终行数（含 1 条种子） | 36 | 51 |
| 历史读次数 / 空快照 / 非完整前缀 | 288 / 0 / 274 | 732 / 0 / 0 |
| 临时名残留 | 0 | 0 |

[修前](evidence/red-before-fix.json)、[修后](evidence/green-after-fix.json)同时记录脚本和四文件摘要。初版 495 ms 名义预算观察到 Windows 计时粒度开销，定稿下调至 380 ms。初次 lint exit 1（两处复杂度、一个文件行数），修正后全包 274 文件零错误零警告。此前中间件 `green-after-fix.log`、`final-stress.log` 非定稿，定稿 JSON 绑定 `checked-stress.log`。首次绿灯归档检查误把新树计数也要求为 83 M，脚本 exit 1；查明四个原本未修改文件后，改为精确要求 87 M 且相对 ABB3 仅指定四路径，复算 exit 0。

| 执行命令（pnpm 为运行器指定的本地版本） | exit | 证据 |
|---|---:|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts --store-dir D:\.pnpm-store\v11` | 0 | [472 复用，0 下载](evidence/install.log) |
| `pnpm --filter @wingsky-1/dsh-notifier build` 修前 / 修后 | 0 / 0 | [前](evidence/before-build.log) / [后](evidence/checked-build.log) |
| `pnpm --filter @wingsky-1/dsh-notifier test` 修前 / 修后 | 1 / 1 | [前 1733 过](evidence/before-test.log) / [后 1744 过](evidence/checked-test.log)，均 105 文件、9 失败、11 既有跳过 |
| `pnpm exec vitest run` 两个变更测试文件连续 10 次 | 每次 0 | [第 1 次](evidence/target-01.log)至[第 10 次](evidence/target-10.log)，每次 46 过、6 既有跳过 |
| `pnpm exec vitest run` integration、bundle、e2e | 0 | [13 文件，133 过、3 既有跳过](evidence/integration.log) |
| `pnpm --filter @wingsky-1/dsh-notifier typecheck` / `pnpm lint packages/dsh-notifier` / `pnpm exec prettier --check` 四文件 | 0 / 0 / 0 | [类型](evidence/checked-typecheck.log)、[lint](evidence/checked-lint.log)、[格式](evidence/checked-prettier.log) |
| `export-surface-snapshot` / `verify-dir-imports` / `plugin-locale` 各 `--package dsh-notifier` | 0 / 0 / 0 | [导出](evidence/checked-export.log)、[导入](evidence/checked-dir-imports.log)、[语言](evidence/checked-locale.log) |
| `pnpm contract` / `pack:check` / `verify:npmlayout` 各 `--packages dsh-notifier` | 0 / 0 / 0 | [契约含既有文档提示](evidence/checked-contract.log)、[完整性](evidence/checked-pack-check.log)、[布局](evidence/checked-verify-npmlayout.log) |
| `pnpm --filter @wingsky-1/dsh-notifier pack --pack-destination <批次>/artifacts` | 0 | [打包](evidence/checked-tgz.log) |

**阻塞**：原样包测中 `capabilities-real-port` 六个无扩展名 `#!/bin/sh` D-Bus 桩返回 probe-failed；`system-temp` 两个分别为目录 mode 438 ≠ 448、symlink EPERM；`legacy-shape-service` 一个为 chmod 0555 未按 POSIX 方式阻止写入。修前后相同，不能当成通过。WSL 当前无可直接使用的 Node 和匹配 Linux 原生依赖离线仓，未下载、未模拟权限、未改测试平台。先由主控安排合适的离线 POSIX 环境补跑原样包测并裁决 Windows 旧红，不能据此自动放行。

## 冻结身份（仅本地阻塞候选）

[完整证明](evidence/identity.json) · [逐成员清单](evidence/members.tsv) · [增量补丁](patches/abb3-to-r15winio.patch) · [单包](artifacts/wingsky-1-dsh-notifier-0.2.13.tgz) · [账本](SHA256SUMS.txt)

- ABB3 `9da97e682fd1dace8d1806e495689bcb2cbaf188` → R15WINIO_TREE `8e2274459d1e37ee5a39d16e766f850a5156239b`，临时索引正向及反向回放各 exit 0，`git diff --check` exit 0，实际暂存 0。补丁 15,452 字节，SHA-256 `a3051d42a0e9a93094adedd46e37a8e665a2ae0f20db9fe57a542ee6c98560fa`。
- tgz 414,312 字节，172 件，SHA-256 `192efbba19b592aa5d541060eae1228de83b6a5299c322f91d9f98679bb48c2d`；SRI `sha512-LJUArvf0qsG6VXKj6LjrNGwuRFY9mWmONeiDL5Ct+0V3DClmIHxISjFYpYvSsd65PvYGEXYaXP58It/63AZlbw==`。
- `package/lib/index.js` SHA-256 `0a02544cfc5aea180769599f957d72b852e761cc5cbf45b6c590e25e749be1e7`；`package/lib/client.js` SHA-256 `c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f`，与 R14 逐字节相同。二者均与新树构建产物相同。另一个变化成员 `package/lib/server/stores/impl/history/index.d.ts` 仅移除 `private currentLines` 已不正确的旧注释。其余 170 件逐字节一致。
- 原包真实矩阵 15/16 只属于 R14。新包 Windows Sandbox **0/16 已测**，含 B3-01 在内全待任务 52 同包实测，须另行授权。若需撤回，停止使用新候选并保留对照证据，不回写 R14；旧包仍有已知丢行缺陷，不是可发布回退版。
