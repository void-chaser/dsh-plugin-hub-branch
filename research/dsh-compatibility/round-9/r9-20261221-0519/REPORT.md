# 第九轮完整执行报告 · 最低版本兼容策略与统一五包候选

日期：2026-12-21（Asia/Shanghai）  
基线：第八轮完整源码 tree `a62a25398248f554a7e2ac4c03d10fac79745216`，原始 main `952447f9eda5ad6f388d12484fc1238dfe413d06` 只读。  
新源码 tree：`058cb058f0258bce7c1da715727a9d668501283b`（临时索引写树，不是 commit）。  
范围：Windows 本地定向验收已执行；Linux 未连接，见 [Linux 最小清单](Linux.md)。没有提交、推送、合并、发布或改线上 Issue。

## 结论与五问

1. **未来 DSH 继续升级是否仍需修改插件版本声明？** 仅因版本号升级不需要。四个功能包声明的是最低版本 `>=0.3.0-rc.3`，官方宿主按 SemVer 和 `includePrerelease: true` 判断；只有出现真实契约破坏、宿主能力缺失或安全问题，才重新检查相关代码并可能提高下限。
2. **四功能包是否统一最低版本策略？** 是。`dsh-mcp-manager`、`dsh-notifier`、`dsh-provider-usage`、`dsh-verify-isolated` 的实际 manifest 都是 `engines.dsh: ">=0.3.0-rc.3"`；聚合包保留现有 dependencies 与聚合关系，没有凭空增加声明。
3. **Verify 是否能真实运行 rc.4？** 能。Windows 官方 rc.4 隔离 profile 中，Verify 实包检查通过、dsh web ready、`ok:true`、`cleanup:"done"`、端口/进程/临时目录均释放；初启和重启的页面也各完成唯一 skill 注册。provider-usage 因隔离无凭据为 `skip`，不是取数通过。
4. **是否发现必须针对宿主变化修改的业务代码？** 没有。只发现并修正 Verify 的版本判断；Notifier、MCP、Usage 的业务代码不需跟宿主版本变化改动。内测声明常量在双宿主产物中均无法提取，已记录为非阻塞 warning，未借机重写探针。
5. **是否增加不必要的长期维护成本？** 没有增加逐 RC 分支、上限、白名单或运行时依赖。新增一处随 skill 分发的轻量 SemVer 下限解析（无 npm 依赖），用表驱动测试防止漂移；四包声明保持同一常量语义，peer/catalog/lock 和正式包版本不变。

## 实际修改

相对第八轮 tree 共 16 个修改文件，148 行新增、65 行删除；未引入新产品包、依赖或版本号：

- 根 [README.md](../../../../worktrees/r9-min/README.md)、[README.en.md](../../../../worktrees/r9-min/README.en.md)：把编译基线、最低运行版本、实测范围和“允许尝试不等于验证”写清。
- 四包 [package.json](../../../../worktrees/r9-min/packages/dsh-mcp-manager/package.json)、[package.json](../../../../worktrees/r9-min/packages/dsh-notifier/package.json)、[package.json](../../../../worktrees/r9-min/packages/dsh-provider-usage/package.json)、[package.json](../../../../worktrees/r9-min/packages/dsh-verify-isolated/package.json)：只增加 `engines.dsh`，保留 Node、peer、catalog、锁和版本 `0.2.13`。
- Verify [dsh-entry.mjs](../../../../worktrees/r9-min/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/lib/dsh-entry.mjs)：加入 `MIN_DSH_VERSION` 和 SemVer 比较，拒绝非法/低版本，支持 `rc.10`、正式版、预发布与 build metadata；不对整个版本作字符串比较或 parseFloat。核心数字分段比较，正式版高于同核心预发布版，数字标识符按 BigInt，非数字标识符按 ASCII，元数据仅校验不计优先级。现有 skill 没有可独立分发的 SemVer 实现，不能依赖宿主内部模块或全局安装。
- Verify [verify-isolated.mjs](../../../../worktrees/r9-min/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs)、[cli.mjs](../../../../worktrees/r9-min/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/lib/cli.mjs)：错误信息和 `--help` 改为最低版本语义，保留回环、安全、清理和失败退出码。
- Verify [smoke-core.ts](../../../../worktrees/r9-min/packages/dsh-verify-isolated/test/e2e/smoke-core.ts)、[smoke-onboarding-runtime.ts](../../../../worktrees/r9-min/packages/dsh-verify-isolated/test/e2e/smoke-onboarding-runtime.ts)、[smoke-support.ts](../../../../worktrees/r9-min/packages/dsh-verify-isolated/test/e2e/smoke-support.ts)：包内 20 行表验证 Verify，另测四包声明与帮助下限一致；纠正原来把低版本 0.2.3-rc.1 称为“过新”的测试名称，保留其拒绝和无写入断言。另由批次 [matrix.cjs](matrix.cjs) 直接调用两个官方宿主的 evaluatePluginCompatibility 对照同一组输入（每版 20 × 4，空豁免）。
- Verify [SKILL.md](../../../../worktrees/r9-min/packages/dsh-verify-isolated/skills/dsh-verify-isolated/SKILL.md)、[script-contracts.md](../../../../worktrees/r9-min/packages/dsh-verify-isolated/skills/dsh-verify-isolated/references/script-contracts.md)、[README.md](../../../../worktrees/r9-min/packages/dsh-verify-isolated/README.md)、[README.en.md](../../../../worktrees/r9-min/packages/dsh-verify-isolated/README.en.md)：同步最低版本、实测边界和错误语义。

## 版本规则矩阵

官方 `@deepseek-ai/dsh-app-boot` 与 Verify 实现均使用 SemVer。官方函数的 `engines.dsh` 优先于 peerDependencies，且 `includePrerelease: true`。

| 输入 | 官方安装判断 | Verify | 结论 |
|---|---:|---:|---|
| `0.2.2-rc.2` | 拒绝 | 拒绝 | 低于下限 |
| `0.3.0-rc.2` | 拒绝 | 拒绝 | 低于下限 |
| 空值 / 非法值 | 明确失败 | 明确失败 | 不产出验证证据 |
| `0.3.0-rc.3` | 允许 | 允许 | 最低版本、编译基线 |
| `0.3.0-rc.4` / `rc.5` / `rc.10` | 允许 | 允许 | 多位 RC 正确排序 |
| `0.3.0` | 允许 | 允许 | 正式版 |
| `0.3.1-rc.1` | 允许 | 允许 | 高于下限 |
| `0.4.0-alpha.1` | 允许尝试 | 允许尝试 | 不是实测承诺 |
| `1.0.0` | 允许尝试 | 允许尝试 | 不是实测承诺 |

取证文件：[rc3/matrix.json](rc3/matrix.json)、[rc4/matrix.json](rc4/matrix.json)。两宿主官方函数均检查 20 个输入并与 Verify 结果逐项相等；rc.3/rc.4 实际版本由各自 `app-boot` package.json 读取。

## 构建、打包与来源

依赖使用本机冻结 pnpm store 离线安装：`pnpm install --offline --frozen-lockfile --ignore-scripts --store-dir=D:\.pnpm-store\v11` exit 0（472 包，下载 0）。构建 `pnpm build` exit 0；Verify 测试 2 个文件、412 tests 全部通过；`pnpm pack:check` exit 0。实际五包由修改后源码打包，均为 `0.2.13`：

| 包 | bytes | SHA-256 |
|---|---:|---|
| `@wingsky-1/dsh-mcp-manager` | 332628 | `1887b447c49e0930a2c2903de68ddd27bd7f37ef3cd60622710c4cf1cf235281` |
| `@wingsky-1/dsh-notifier` | 411607 | `a6cffc973eb96fcfff686737d97dfaf544a64041f23c7492facde696cbd25f55` |
| `@wingsky-1/dsh-provider-usage` | 426615 | `7ae5770aa04d2d7074e7902901726abdd2574d272412f9739056dd1b5bb3a906` |
| `@wingsky-1/dsh-verify-isolated` | 101439 | `11db55dca6260f5f7b36e8971e798636997544f7520055e9bda7109f56c65005` |
| `@wingsky-1/dsh-plugins-all` | 7007 | `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d` |

完整清单：[SHA256SUMS](SHA256SUMS)，逐文件包内摘要：[contents.json](contents.json)，来源与 manifest：[packages.json](packages.json)。两 RC 隔离安装均 exit 0、`+5`、pnpm 11.28.5、下载 0；锁文件只引用本批五个 `file:` tarball，SRI 5/5 通过。

## Windows 实测

每版使用同一五包、全新隔离 DSH_HOME/profile。安装后在隔离 profile 中按 `dsh-base`、`dsh-web-app`、Plugins All 排列，复用官方自带 Web bundle；未修改用户 profile。rc.3 和 rc.4 各执行初启、停止、重启，均：页面渲染、skills/list HTTP 200、Verify 唯一 1 条且 modelInvocable、Skill 路径在隔离 profile 并与包内文件摘要一致；Notifier/MCP/Usage 三个健康接口均 200 + ok:true；端口和浏览器调试端口关闭。四次页面证据：[rc3/initial.json](rc3/initial.json)、[rc3/restart.json](rc3/restart.json)、[rc4/initial.json](rc4/initial.json)、[rc4/restart.json](rc4/restart.json)。

Verify 实跑证据：[rc3/verify.json](rc3/verify.json)、[rc4/verify.json](rc4/verify.json)：版本分别 `0.3.0-rc.3` / `0.3.0-rc.4`，ready=true、ok=true、cleanup=done、端口/进程/临时目录释放、外部哨兵未变、JSON 无令牌；受控失败：[rc3/controlled.json](rc3/controlled.json)、[rc4/controlled.json](rc4/controlled.json) 均 exit 1、无残留。provider-usage 两版均因无隔离存储凭据而 skip，未宣称真实取数通过。内测声明提取 warning 在两版出现，未阻塞启动，记录于 verify 日志。

## 增量、回退与风险

[round9.patch](round9.patch) 只相对第八轮 tree 增加本轮 16 个修改文件，临时索引正向应用后得到 `058cb058…`，反向应用后回到 `a62a25398248f554a7e2ac4c03d10fac79745216`；补丁 SHA-256 `c41358ba549ea71369b5bd985b4dab0883ec98a33a0eb6dbe9713b692a3a89b4`，37,197 bytes。原始 main 工作树仍 `952447f9…`，没有写操作。

## 审查与回退操作

- [基线证据](baseline.json)：核验原始 bundle、P → A → A2 → B → W2-D → W3-B Fix 六份补丁与旧五包摘要。用临时索引重放至第八轮 62 M + 12 A 后，在 [独立树](../../../../worktrees/r9-min/) 施工。相对原始 HEAD 累计 75 M + 12 A，未提交，正常索引无暂存。[差异及正反向记录](proof.json) 包含具体路径、命令、退出码；`git diff --check`、`git apply --cached --check`、正向应用、反向检查及反向应用均 0。未改 shared、宿主、CI 或发布配置。peer 生成器只更新 peer 字段，聚合包既有逻辑和 pack:check 无需改动。
- **回退源码**：先停本批隔离实例，保护其他改动，在新的独立副本及专用 `GIT_INDEX_FILE` 执行。按旧六补丁重建第八轮树，确认 `git write-tree` 等于基线后才对本补丁 `git apply --cached --check`、`git apply --cached`。确认新树完全匹配后，回退用 `git apply --cached -R --check` 再 `git apply --cached -R`，最后 `git write-tree` 必须精确等于第八轮树。实证见 [proof.py](proof.py)。这是索引级证明，不在现有脏树直接反打或 reset。树对象未被 commit 引用，异机重建请保留原始 bundle 与全部补丁。部署层未改用户环境，无线上回滚；若契约或安全复核失败，停用候选、保留证据，禁止以旧包或公开同名包冒充修复版。
- [构建命令](commands.jsonl) / [安装](install.log) / [构建](build.log) / [测试](test.log) / [打包检查](pack-check.log) / [打包](pack.log)。构建 pnpm 11.21.0，冻结安装禁用生命周期脚本，避免安装共享钩子。格式初查 1，按 Prettier 格式化两个脚本后复核 0。pack exit 0，但过滤器还命中了私有 shared 0.0.0，首查 1；核实并移除该临时包，原五包未改字节，复核 0。复现打包请精确选择上表五个包，不要使用全前缀过滤器。
- [Windows 隔离驱动](windows.cjs) 复用第八轮 W3-C 的官方 runCli 入口与 PATH shim，rc.3 为本地官方包，rc.4 为桌面 asar 内官方包。默认安装的 bundles 只有 base 和 All：[rc.3](rc3/installed.json) / [rc.4](rc4/installed.json)。仅在定制启动副本中插入同版 web-app：[rc.3](rc3/web.json) / [rc.4](rc4/web.json)，`--profile compat --host 127.0.0.1 --port <空闲端口> --no-open`，不前置 web。未对缺 Web bundle 的原状声称可启动。锁 [rc.3](rc3/lock.yaml) / [rc.4](rc4/lock.yaml) 各 5 条 SRI 匹配，包内 141 + 172 + 8 + 138 + 35 = 494 文件逐一 SHA-256 匹配；没有版本豁免。
- `node windows.cjs matrix`、`node windows.cjs install`（两版 init/add 各 0）、[node web.cjs 3 4](web.cjs)、[node verify.cjs](verify.cjs) 均 0。聚合宿主回环端口 rc.3 9835/10529、rc.4 4561/7856，试验驱动主动 SIGTERM 停止，不是自然退出；独立 Verify 回环端口分别 5438、7748，正常 exit 0。受控失败发生在不存在插件路径的 add 阶段，非启动后崩溃。Verify 原有 Windows shell:true 触发 DEP0190 警告，未扩大 shell 使用。批次外层清场首遇深层会话路径 WinError 3，改用 Windows 长路径后复核 0，两个本批临时槽已移除；与 Verify 自身清理分开判定。未见本批监听端口及残余宿主进程。[清理及完整性](audit.json)。
- **合并与发行 NO-GO**：BUG-MCP-01 HIGH 仍跟踪；历史 Windows 门禁 MCP 12 失败、39 步跳过、Usage 7 旧失败及 Notifier 时序问题不由本轮消除。未复跑整仓门禁、CI、非回环权限/审批、真实通知、Windows ACL 与外部数据链路。正式命名空间、0.2.13 同名旧包解析及发布顺序仍待维护者裁决。允许高版本尝试依赖当前宿主优先读取 engines.dsh；不保证第三方包管理器忽略精确 peer，也不保证未来宿主维持相同语义。

已知限制和发行阻断：Linux 本轮明确未执行，不能声明跨平台通过；provider-usage 无真实凭据取数；内测声明提取 warning 仍存在；旧轮 HIGH、历史测试/业务问题和发行门禁保留，未被最低版本变更关闭。第九轮只证明“最低版本判断与 Windows 定向启动契约”，不证明所有高版本、所有业务场景或正式发行。建议主控审查后再决定是否另行授权 Linux 最小清单，不能自动进入下一阶段。
