# 第十轮 Windows 专项验收报告 · BUG-MCP-01 HIGH 定向关闭审查

- 批次：`mcp-high-20261221-150313`（Windows 原生、单 Agent 串行、纯离线隔离环境）
- 日期：2026-12-21（Asia/Shanghai）
- 任务依据：[handoff/22-windows-mcp-high-review.md](../../../../handoff/22-windows-mcp-high-review.md)
- 源码候选：Git **tree** `058cb058f0258bce7c1da715727a9d668501283b`（非 commit；基于 `952447f9eda5ad6f388d12484fc1238dfe413d06`，`worktrees/r9-min` 保持 75 M + 12 未跟踪只读未动）
- 制品输入：`research/dsh-compatibility/round-9/r9-20261221-0519/candidate/` 原五包 `0.2.13`（未修改、未重打包、未从公开源回退）
- 证据目录：`WORKSPACE/dsh-plugin-hub\research\dsh-compatibility\round-10\windows\mcp-high-20261221-150313\`
- 运行临时目录：`USER_HOME\AppData\Local\Temp\r10m-20261221\`（已清空并移除）

---

## 一、七问直接结论

1. **第九轮实际 MCP 制品与历史修复实现是否一致？**  
   **PASS（本轮实测复核）**：逐成员比对第九轮原包 `wingsky-1-dsh-mcp-manager-0.2.13.tgz`（SHA-256 `1887b447c49e0930a2c2903de68ddd27bd7f37ef3cd60622710c4cf1cf235281`，`332,628 B`）与历史 W3-B Fix 实验 MCP 包（`b9946d3e0463c05bd237f27371324acae3519cc24ae29f2d05d3c2e34f79f82f`，`331,436 B`）。**141 个成员路径完全一致，140/141 字节哈希完全相同；唯一差异成员为 `package/package.json`，且仅 `engines.dsh` 字段不同**（W3-B Fix：`"0.3.0-rc.3 || 0.3.0-rc.4"` → 第九轮：`">=0.3.0-rc.3"`）。宿主入口 `lib/index.js` 同为 `491ff9499f938082230c724d95f0ee04321c75003a797a3b5ed982ad01e03aeb`；复核源码 `tool-names.ts`（`splitAllRegisteredNames` / `matchOwnedRegisteredTools`）、`visibility/impl/mask/index.ts`、`inject/middleware-register.ts` 及 `mcp-ownership-boundary.test.ts` 与修复说明一致。

2. **两个缺失的 Windows 安装组合是否通过？**  
   **PASS（本轮实测）**：严格按顺序执行，先完成 `DSH 0.3.0-rc.3 + Plugins All` 并确认临时目录与进程清理完毕后，再执行 `DSH 0.3.0-rc.4 + MCP 单包`；未重跑其余两种历史组合。
   - `rc.3 + Plugins All`：官方宿主 `0.3.0-rc.3`，离线 `file:` 定向安装原五包，锁文件无 `https://`、5/5 SHA-512 SRI 匹配、解析路径与真实路径均在隔离槽内、**494/494** 成员逐文件 SHA-256 匹配；隔离副本仅在 `dsh-base` 后补入同版 `@deepseek-ai/dsh-web-app`；3 样本（`ctrl`/`under`/`dbl`）**87/87 断言通过**。
   - `rc.4 + MCP 单包`：官方宿主 `0.3.0-rc.4`，离线 `file:` 定向安装仅 `@wingsky-1/dsh-mcp-manager`，锁文件无 `https://`、SHA-512 SRI 匹配、确认未引入 `dsh-plugins-all` 及其他四包（`forbiddenAbsentOk: true`）、**141/141** 成员逐文件 SHA-256 匹配；3 样本（`ctrl`/`under`/`dbl`）一次 **87/87 断言通过**。

3. **重启前后是否确认为同一个项目对象？**  
   **PASS（本轮实测，补齐了历史 W3-B Fix `T8*` 缺口）**：不同于历史 W3-B Fix 重启时因只拦截首个 `randomBytes(9)` 导致 `FORCED_ID` 落在 `global-echo` 上，本轮启动器（`r10-official.cjs`，未修改任何产品或已安装代码）仅观测并记录 `defaultServerIdFactory` 产生的每次 ID 分配，使 `h2` 启动时 `@global/global-echo`（index 0）获得独立非强制随机 ID `globalIdH2`，项目级 `proj-a/disc-echo`（index 1）精确获得 `FORCED_ID`。全部 6 个槽位重启后均同时满足五重同对象证据：
   - 持久化 `user-state.json` 的 SHA-256 与重启前禁用态完全一致（6/6 `userStateShaStable: true`）；
   - `GET /api/dsh-mcp/servers?cwd=<projA>` 权威回读确认 `disc-echo` 为 `scope: "project"` 且 `disabledTools: ["echo"]`，`global-echo` 为 `scope: "global"` 且无禁用；
   - `ws_mcp_call` 探针 `disc-echo/where` 返回同一项目夹具标记 `marker: "A-<FORCED_ID>"`、`label: "disc-echo"`、`cwd: svc-a`（PID 已更换为新进程）；`global-echo/where` 返回 `GLOBAL-MARKER`、`cwd: svc-g`（且 `h2GlobalPid !== h2DiscPid`）；
   - 重启后直呼 `mcp__<FORCED_ID>__echo` 明确返回 `"已被用户在「MCP」浮窗禁用"` **且** 精确命中项目键 `JSON.stringify("@<projA>/disc-echo/echo")`，`echo-a.jsonl` 实际执行增量 `0`；
   - 重启后直呼 `mcp__<globalIdH2>__echo` 返回 `"是内部标识"`（**非**禁用文案），`echo-g.jsonl` 增量 `0`，而 `ws_mcp_call @global/global-echo echo` 正常执行 `+1`。

4. **禁用保持、重新启用及正常工具行为是否符合契约？**  
   **PASS（本轮实测）**：全部 6 槽位均完成：
   - 禁用前基线：`disc-echo/echo` (`+1`)、`disc-echo/where` (`+1`)、`global-echo/echo` (`+1`) 均有正常执行记录；禁用前直呼 `mcp__<FORCED_ID>__echo` 被拒（`内部标识`，增量 `0`）；
   - 禁用生效与保持：`PATCH /api/dsh-mcp/tool-disable` 返回 `200` + `ok: true`；权威回读与 `user-state.json` 落盘；直呼与 `ws_mcp_call` 在 `h1` 及重启后 `h2` 均被明确拒绝（精确项目键 + 禁用文案，增量 `0`）；同服务兄弟工具 `where` (`+1`) 与全局同名工具 `global-echo/echo` (`+1`) 不受影响；
   - 跨工作区隔离（`A → B → A`）：B 的 `ws_mcp_list` 不含 `disc-echo`、含 `proj-b-echo` 与 `global-echo`；跨区 `ws_mcp_call` 被拒（增量 `0`）；跨区 `PATCH tool-disable` 返回 `400`；切回 A 不含 `proj-b-echo`；
   - 恢复：`PATCH tool-disable` (`disabled: false`) 返回 `200` + `ok: true`，权威回读确认移除禁用，`ws_mcp_call` 恢复 `echo` 执行 (`+1`)；恢复后直呼 `mcp__<FORCED_ID>__echo` 仍隐藏并被拒（`内部标识`，增量 `0`）；
   - 模型可见面：6 槽位合计 **276 次** mock LLM 请求，`mcpDirectTools` 与 `systemMcpDecls` 全为 `[]`。

5. **是否具备建议解除 `BUG-MCP-01` HIGH 阻断的条件？**  
   **建议主控审议解除 `BUG-MCP-01` 单项阻断**。本轮必要断言 `174/174` 全部实测通过，历史 `T8*` 同对象重启缺口已在两个缺失安装组合的 6 个独立隔离槽位上彻底闭合，制品与历史修复代码仅 `engines.dsh` 不同且 `lib/index.js` 同哈希。**但本报告不自行宣布 HIGH 正式关闭**，最终关闭裁决归属项目主控。

6. **是否存在必须继续修改产品代码的问题？**  
   **未发现必须修改产品代码的 `BUG-MCP-01` 缺陷**。本轮记录 2 项非阻塞契约/展示观察供普通维护记录（不构成 `BUG-MCP-01` 阻断，不改代码）：
   - `ws_mcp_detail` 的 `detail.disabled` 仅在服务器级 `unit.userDisabled` 为真时置 `true`（源码 `src/server/catalog/search.ts:454`），不反映工具级 `disabledTools`；工具级禁用由 `GET /api/dsh-mcp/servers` 权威回读并由 `pre-execute` 守卫与 `ws_mcp_call` 强制执行。
   - `ws_mcp_list` 文本渲染全局服务器前缀时显示为 `@@global/global-echo`（双 `@` 展示形态；实际 `ws_mcp_call` 使用 `@global/global-echo` 正常路由）。

7. **哪些风险仍需保留？**  
   见第五节「历史旁证、本轮未测与保留风险」。工程门禁历史红灯（MCP 12 失败/39 步跳过、Usage 7 旧失败等）、`defaultServerIdFactory` 仍保留 `_` 字符集在极端外部同名重叠前缀下的 fail-closed 误伤概率、Notifier 专项、浮窗遮挡（`BUG-MCP-02`）、发行命名空间与权限等均**继续保留**，不因本轮通过而解除。

---

## 二、现场核验与制品一致性

| 检查项 | 判定 | 实测结果 |
|---|---|---|
| `main/` 只读与基线 | PASS | HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`，`## main...origin/main`，脏文件 `0` |
| `worktrees/r9-min/` 只读与完整 Git tree | PASS | detached `952447f9…`，`75 M + 12 未跟踪`，临时索引 `write-tree` = `058cb058f0258bce7c1da715727a9d668501283b`（前后一致） |
| `W/round9.patch` SHA-256 | PASS | `c41358ba549ea71369b5bd985b4dab0883ec98a33a0eb6dbe9713b692a3a89b4` |
| `W/SHA256SUMS` SHA-256 | PASS | `fbc87c8533b6fb548ca659b093131593ed85a0a3ea074a3f125edb5023697285` |
| 第九轮原五包 SHA-256 与成员核对 | PASS | 5 包全部吻合；`contents.json` 逐文件 `141+172+8+138+35 = 494/494`，`mismatches=0` |
| W9 MCP vs H (`group-B-w3bfix`) MCP | PASS | 141/141 路径同；140/141 字节同；仅 `package/package.json` 的 `engines.dsh` 不同；`lib/index.js` 同为 `491ff949…` |
| 宿主实际版本与运行环境 | PASS | Node `v24.22.3`、pnpm `11.28.5`、`rc.3 = 0.3.0-rc.3`、`rc.4 = 0.3.0-rc.4`、Edge 可用 |

---

## 三、本轮实测矩阵（6 接纳槽位）

详细逐项断言见各槽位 `evidence/<slot>/assertions.json`、`timeline.jsonl`、`install-audit.json`、`installed.json`、`web.json`、`pnpm-lock.yaml`、`forced-ids.jsonl`、`echo-a.jsonl`、`echo-g.jsonl`、`mock-requests-summary.json`、`cleanup.json`。

| 槽位 | 宿主 / 模式 | 注入 `serverId`（项目 `disc-echo`） | 重启 `global-echo` ID | 成员校验 | 断言 | 请求数 / `mcp__*` | `h1→h2` 项目 PID | 重启直呼禁用 (`delta`) | 全局直呼 (`delta`) | 恢复 `ws` / 直呼 (`delta`) | 清理 |
|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `rc3-all-ctrl` | `0.3.0-rc.3` / All | `oC9T1AVzO3E0` | `8y-tTFzgZa7d` | 494/494 | 29/29 | 46 / `0` | `36420→37060` | 精确禁用拒 (`0`) | 内部标识拒 (`0`) | `+1` / 内部标识拒 (`0`) | PASS |
| `rc3-all-under` | `0.3.0-rc.3` / All | `oC9T1AVzO3E_` | `V-CgZvBrVbUl` | 494/494 | 29/29 | 46 / `0` | `7364→38792` | 精确禁用拒 (`0`) | 内部标识拒 (`0`) | `+1` / 内部标识拒 (`0`) | PASS |
| `rc3-all-dbl` | `0.3.0-rc.3` / All | `oC9T1__VzO3E` | `edHQ7R1vVblP` | 494/494 | 29/29 | 46 / `0` | `7084→38120` | 精确禁用拒 (`0`) | 内部标识拒 (`0`) | `+1` / 内部标识拒 (`0`) | PASS |
| `rc4-mcp-ctrl` | `0.3.0-rc.4` / MCP 单包 | `oC9T1AVzO3E0` | `a-4yBtpL02Kl` | 141/141 | 29/29 | 46 / `0` | `27976→28144` | 精确禁用拒 (`0`) | 内部标识拒 (`0`) | `+1` / 内部标识拒 (`0`) | PASS |
| `rc4-mcp-under` | `0.3.0-rc.4` / MCP 单包 | `oC9T1AVzO3E_` | `1mQuanBG5dS5` | 141/141 | 29/29 | 46 / `0` | `31748→27228` | 精确禁用拒 (`0`) | 内部标识拒 (`0`) | `+1` / 内部标识拒 (`0`) | PASS |
| `rc4-mcp-dbl` | `0.3.0-rc.4` / MCP 单包 | `oC9T1__VzO3E` | `f7Qvlu2RFMYu` | 141/141 | 29/29 | 46 / `0` | `32880→10884` | 精确禁用拒 (`0`) | 内部标识拒 (`0`) | `+1` / 内部标识拒 (`0`) | PASS |

注：`rc4-mcp-*` 三槽均核验 `forbiddenAbsentOk: true`（`dsh-plugins-all`、`dsh-notifier`、`dsh-provider-usage`、`dsh-verify-isolated` 在目录与锁中均不存在）；全部 6 槽位 `user-state.json` 重启前后 SHA-256 逐一相同，均 `echoA=5`（基线 `echo` + 基线 `where` + 禁用期兄弟 `where` + 重启探针 `where` + 恢复后 `echo`）、`echoG=4`（基线 `echo` + 禁用期 `echo` + 重启探针 `where` + 重启后 `echo`）、`echoB=0`。

---

## 四、执行过程与诊断运行记录

严格遵循“失败先留现场、修正脚本缺陷后重跑、不改产品代码、不放宽安全断言”原则。以下 3 次中间运行均属测试脚本自身缺陷，已完整保留于 `evidence/diagnostics/`，不计入接纳结果：

1. `rc3-all-ctrl` 首跑（正则bug）：`pnpm-lock.yaml` v9 键含 `file:D:/...` 冒号，脚本 `parseLockPackageSri` 未匹配导致误判 `entries=0`（安装本身 exit 0 且 `494/494` 通过）。修正正则后继续。
2. `evidence/diagnostics/rc3-all-ctrl-diag1`：`POST /api/dsh-mcp/session` 后未等 `disc-echo` 回到 `connected` 触发重连，且 `mock-llm` / `sendChat` 未跳过工具返回后的尾部 `<system-reminder>` 消息导致 `mock-response` 等待超时（实际 `echo-a.jsonl` 已记录 `h1-baseline-echo` 执行）。修正脚本后继续。
3. `evidence/diagnostics/rc3-all-ctrl-diag2`：真实安全断言（含 `H2-06` 重启后精确项目键禁用拒绝）实际已全部符合预期，脚本误用了未转义反斜杠匹配 `JSON.stringify` 文案、误假设 UI 不会自动打开默认工作区（`preSessionCount=2`）、误断言 `ws_mcp_detail` 显示工具级禁用，并在删除临时目录后才统计 `echoCalls`。修正断言脚本后重跑 `rc3-all`。
4. `evidence/diagnostics/rc3-all-dbl-ui-timeout`：`rc3-all-ctrl` 与 `rc3-all-under` 均 `29/29 PASS` 后，`rc3-all-dbl` 的 `h1` 通过 `15/15`，`h2` 等待侧栏 `新建会话` 按钮 `15s` 超时。补充超时 DOM 诊断与 `25s` 等待后单独重跑 `rc3-all dbl`，`29/29 PASS`。

全部 2 次正式组运行命令及真实退出码：
- `node r10-run-group.cjs rc3-all ctrl,under,dbl` → `ctrl`/`under` PASS、`dbl` UI 等待超时（`exit 1`）→ 单独重跑 `node r10-run-group.cjs rc3-all dbl` → `exit 0`（`cleanupOk=true`），确认 `rc3-all` 临时目录及进程清空后启动 `rc4-mcp`。
- `node r10-run-group.cjs rc4-mcp ctrl,under,dbl` → `exit 0`（3/3 一次通过，`cleanupOk=true`）。
- 停止方式：全部宿主均通过 `SIGTERM` 停止，`aliveAfter: false`、`fallback: null`、`portListeningAfter: false`。

---

## 五、历史旁证、本轮未测与保留风险

### 历史旁证（不计为本轮实测）
- **W3-B Fix**（`w8w3bfix-20261220-165400`）：修复前单测 `6 failed | 3 passed`，修复后单测 `1987 passed | 12 failed`（4 文件 12 旧红灯与第七轮基线一致）、`rc.3` 单包 3 槽 + `rc.4` 聚合 3 槽（实验包 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`），重启 `T8*` 时 `FORCED_ID` 曾落于 `global-echo`。
- **第九轮双平台**（`r9-20261221-0519` / `r9l-20261221-0612`）：Windows/Linux × rc.3/rc.4 安装、补入同版 `web-app` 后的初启/重启、健康接口及 Verify 注册清理；Linux MCP 服务/连接/工具为 `0`，非 MCP 权限证据。

### 本轮未测（明确列出）
- 未重跑 `rc.3` MCP 单包与 `rc.4` Plugins All（依任务规定不重跑其余两组合）。
- 未测 Linux 端带真实 MCP 夹具的禁用/重启回归、未测 `streamable-http` 传输、真实外部 LLM、真实远程 MCP 服务、多并发 Agent 竞态、真实长期用户 profile。
- 未测同一真实宿主内同时装载另一个第三方 `dsh-mcp-client` 实例的端到端共存（仅历史单测覆盖）。
- 未测全仓门禁、CI、Notifier 专项、Usage 真实取数与 `BUG-MCP-02` 浮窗遮挡。

### 保留风险与阻断
- **工程门禁与 CI**：历史 Windows `local-gate` MCP 12 失败 / 39 步跳过、Usage 7 旧失败及误跑全仓 35 失败待独立去重归因；完整 CI 未绿前继续 **NO-GO** 合并。
- **ID 字符集残余概率**：`defaultServerIdFactory()` 仍保留 `_`（base64url）。若未来与其他插件外部 `serverName` 恰好构成前缀重叠且宿主不暴露来源元数据，实现按 fail-closed 隐藏/拒绝（可能误伤该极低概率外部冲突名）。
- **发行阻断**：正式 npm 命名空间与授权、0.2.13 同名旧包解析、发布顺序与回退策略待维护者裁决。
- **默认自定义 profile 装配**：本轮与第九轮均仅在隔离副本补入同版 `@deepseek-ai/dsh-web-app` 启动 Web；不证明未补入 `web-app` 的最小自定义 profile 可直接启动 Web。
- **无 API Key 日志提示**：隔离环境下宿主默认 provider 可能记录拉取回退提示；本轮所有模型请求均严格走回环 `127.0.0.1` `r10-mock`，无外网请求。

---

## 六、收尾清理与校验清单

- 临时目录：`%TEMP%\r10m-20261221` 全部清空并删除（`exists=False`）。
- 进程与端口：无残留 `r10`/`dsh-mcp-manager`/`dsh-web-app` 进程；全部 **35 个唯一记录端口**当前均无监听（`OPEN_NOW=[]`）。
- 脱敏扫描：扫描 `evidence/` 全部文件，`raw_token` / `synth_key` / `sk_key` / `bearer` 命中 **`0`**。
- 仓库不变性：`main` 脏文件 `0`（`952447f9…`）；`worktrees/r9-min` 仍为 `75 M + 12 未跟踪`、tree `058cb058f0258bce7c1da715727a9d668501283b`。
- 校验文件：见 [SHA256SUMS.txt](SHA256SUMS.txt)（不含自身，已复算通过）与 [matrix-summary.json](matrix-summary.json)。

**结论与下一步**：本轮完成并交回项目主控独立复核，**到此停止**。不自行宣布 `BUG-MCP-01` 关闭、不宣布第二阶段结束、不启动第三阶段 Notifier。
