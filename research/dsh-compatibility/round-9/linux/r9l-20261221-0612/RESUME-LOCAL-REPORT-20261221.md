# 第九轮 Linux 续接：本地草案修正与离线自检报告

日期：2026-12-21  
批次草案：`research/dsh-compatibility/round-9/linux/r9l-20261221-0612/`  
状态：**本地草案已修正并通过静态及合成自检；尚未冻结、未同步、未连接 lab-host、未启动容器、未产生 Linux 实测证据。**

## 1. 现场与唯一输入核对

- `main/`：`952447f9eda5ad6f388d12484fc1238dfe413d06`，工作区干净，未写入。
- `worktrees/r9-min/`：detached `952447f9`，累计 `75 M + 12 未跟踪`；用临时 `GIT_INDEX_FILE` 只读 `write-tree` 复核完整源码树为 `058cb058f0258bce7c1da715727a9d668501283b`，未触碰原索引或文件。
- 草案占用核查：无其他执行者接管痕迹；原稿完整备份至 [audit/original-draft/](audit/original-draft/)，与修正后差异保存于 [audit/draft-changes.diff](audit/draft-changes.diff)（`80,095 B` / `1,706` 行）。
- 唯一五包输入：`W/candidate/`、`W/round9-five.zip`、`R/input/candidate/` 三处逐包同字节，`R/input/SHA256SUMS`、`packages.json`、`contents.json` 与 `W/` 一致；`SHA256SUMS` 自身 SHA-256 为 `fbc87c8533b6fb548ca659b093131593ed85a0a3ea074a3f125edb5023697285`。五个归档共 `494` 个成员文件（`141 + 172 + 8 + 138 + 35`），Python `tarfile` 逐项复核零软链、零越界、零差异。

| 包 | bytes | 成员数 | SHA-256 | SHA-512 SRI |
|---|---:|---:|---|---|
| `@wingsky-1/dsh-mcp-manager` | 332628 | 141 | `1887b447c49e0930a2c2903de68ddd27bd7f37ef3cd60622710c4cf1cf235281` | `sha512-dnzqLl9iJIkFruP7DhGDvxIQSyuGTxybtcSEmJ61lra+oF+kbA8WboLnjbea0nHEzfpxDLWZ+6k5Rh9h4hImjQ==` |
| `@wingsky-1/dsh-notifier` | 411607 | 172 | `a6cffc973eb96fcfff686737d97dfaf544a64041f23c7492facde696cbd25f55` | `sha512-4Ev0eNu+Jsf6W5DxJos5XjAB3uyA8011YvhNVfsFfBUIi4XJkK5rE/eoDFH9mTmFot520vaGI5qqXEAfh4JphQ==` |
| `@wingsky-1/dsh-plugins-all` | 7007 | 8 | `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d` | `sha512-zbBwqoduKNBxFXXsTO6ADl77WAqr/CkXKmBLAxBKxNdlhc2+cjvFk1V5pqUSkrpEZgDigD61cq9r2GJKOsRPeg==` |
| `@wingsky-1/dsh-provider-usage` | 426615 | 138 | `7ae5770aa04d2d7074e7902901726abdd2574d272412f9739056dd1b5bb3a906` | `sha512-jBA1xrRfPTHlHgMIl0rOhMX4auin7DFJcnCHs/CEOyP3+N/VjedgGgogyJH3Ve7jKiVhFAEv6T/q2nT155hgTQ==` |
| `@wingsky-1/dsh-verify-isolated` | 101439 | 35 | `11db55dca6260f5f7b36e8971e798636997544f7520055e9bda7109f56c65005` | `sha512-bduk4T1iK9Ot2zVcNZU0g4BnQplqn/RAifJkckfDWj6Rkbpc37p6DTl+2X+1SFDkNF5ORd0hv4laH65UEHolXA==` |

## 2. 本阶段五项核心修正

只读比对 `research/rc3` 与本机桌面 `app.asar`（`0.3.0-rc.4`）：`dsh-api-session-controller`（`types.ts`、`skill-catalog.ts`、`commands.ts`、`agent.ts`、`index.ts`、`typert.host.js`、`typert.remote-client.js`）、`dsh-api-gateway`（`index.ts`、`access.ts`）、`dsh-client-connection`（`http-bridge.ts`、`rpc-host.ts`、`authentication.ts`、`client/rpc.ts`、`api-request-trust.ts`）、`dsh-host-authentication-token`（`index.ts`、`browser-auth.ts`）和 `dsh-authorization/src/index.ts` **全部逐字节一致**。据此把共性校验收敛至单一只读辅助模块 [input/lib/r9l-lib.mjs](input/lib/r9l-lib.mjs) 与 [input/lib/r9l-run-version.mjs](input/lib/r9l-run-version.mjs)（零外部依赖，均在各作业入口校验固定 SHA-256）：

1. **修正官方认证、会话创建与 `skills/list` 契约**（同时纠正旧草案的两处隐藏协议错误）：
   - 官方 `host-authentication-token` **不接受 `Authorization: Bearer <token>`**；改为在内存中用 `GET /[redacted]<launchToken>` 交换 `303` 与 `dsh-auth-*` Cookie（不落盘、不打印），携带 `Host` + `Cookie` 请求 `/api/*`。
   - 官方 Connection Unary RPC 要求 `{ type: "client-request", rpcId, method, payload: { args: ... } }` 并校验响应 `{ type: "server-response", rpcId, result: { ok, value|error } }`；初启和同 profile 重启均先有界等待 `session/list`（`{ _request: {} }`）及三插件健康路由就绪。
   - 调用 `POST /api/session/create`（`{ request: { cwd: "<slotRoot>/session-cwd-<phase>" } }`，不发模型请求）获取真实 `sessionId`，再调用 `POST /api/skills/list`（`{ request: { sessionId } }`）。严格断言 `skills` 为数组、`dsh-verify-isolated` 恰好 1 条、`modelInvocable === true`、返回路径非软链且 `realpath` 精确等于本槽安装的 `SKILL.md`、文件 SHA-256 等于归档摘要。会话创建失败归类为 `session_create_blocked`，不判产品缺陷。
2. **补齐安装来源、锁文件 SRI、五包 `494` 成员与真实安装路径核验**：
   - `010` 使用 Python `tarfile` 核验真实归档与 `contents.json`（`494` 成员、零软链/越界/重复/差异）。
   - `030`/`050` 禁用 `|| true` 忽略 CLI init 失败，保留 `initial.yaml`、`local.yaml`、`init.log`、`add.log`、`installed.json`、`web.json`、`web-diff.json`、`pnpm-lock.yaml` 与锁哈希。
   - 严格解析 `pnpm-lock.yaml` v9（兼容 inline flow 与 block YAML）：拒绝任何 `http(s)://`/`registry.npmjs.org`/`git+` 非 `file:` 来源；校验 `overrides` 5 项、`importers` 仅 `.` 且指向本批聚合 tgz、`packages` 恰好 5 项且键名和 `resolution.tarball` 解析到精确 `/input/candidate/<filename>`、`resolution.integrity` 与原包 SHA-512 SRI 全等、`snapshots` 恰好 5 项且聚合包 4 依赖均指向本批 `file:`。
   - 核验 `node_modules/@wingsky-1` 恰好 5 包、无逃逸软链、`createRequire` 从 profile 与聚合包均解析到本槽 `node_modules/@wingsky-1/*/package.json`；逐文件校验全部 `494` 个成员 SHA-256（含缺失、多余、字节不符、软链/特殊文件检查），并核验 `verify-isolated.mjs` 与 `SKILL.md` 固定哈希。
   - 首次启动前核验宿主自带同版 `@deepseek-ai/dsh-web-app`，拒绝替安装补造缺失的 All，仅在隔离副本将 `bundles` 按 `base`、`web-app`、All 各一次装配并回读差异。
3. **改为按版串行与失败即停，移除独立 `060`**：
   - 队列收敛为 4 个严格串行作业：`010` → `030`（rc.3 安装、初启、重启、Verify 4 例）→ `050`（rc.4 同组，入口强制校验 `010` 与 `030` 完整字段而非仅 `passed`，缺或伪造即拒）→ `070`（严格复核 `010`/`030`/`050` 全部具体字段）。原 `060` 已移入 [audit/original-draft/jobs/060-verify-isolated-dual-rc.sh](audit/original-draft/jobs/060-verify-isolated-dual-rc.sh)。
   - `h1` 断言或清理失败即停，不运行 `h2-restart` 或 Verify；`h2` 或 `adapter-state` 失败即停，不运行 Verify；Verify 内部任一子用例失败即停。
   - 修正 `010` 原 `&&` 断言在 `set -e` 下可能漏判首项失败的 UID/GID 与两版 Cordis 检查，改为独立 `if ... exit 1`。
   - 修正插件契约中的保留键正则：从插件源码 [contracts.ts](../../../../../worktrees/r9-min/packages/dsh-provider-usage/src/shared/contracts.ts#L205) 确认 `registry.ts:96` 失败文案固定含“已保留旧条目”，原 `/保留/` 会误放行；已收紧为 `/对象原型保留名/`。同时按源码补全 Notifier `config`（`user`/`effective`/`revision`/`writable`）、MCP `servers`（`servers` 数组 + `counts` 对象）及 `health` 语义断言。
   - 每份作业入口均显式 `unset R8L_REQUIRE_RC4_VERIFY_EXIT2` 并断言已取消（记录 `legacyRc4Exit2Unset: true`）；rc.4 Verify 正常路径 `exit 2` 一律判红。
4. **独立环境、缓存隔离、持久化前脱敏与超时/失败清理**：
   - `030`/`050` 与 Verify 的 4 个子用例（`normal`/`controlled`/`low_version_reject`/`invalid_version_reject`）各自使用独立 `HOME`、`XDG_*`、`PNPM_HOME`、`PNPM_STORE_DIR`、`[redacted]`、`[redacted]`、`TMPDIR`/`TMP`/`TEMP`、`user.npmrc`（`offline=true` + `registry=http://127.0.0.1:1/`），记录并校验 `pnpm store path` 落在槽位内；Verify 不继承 `DSH_HOME`、`R9L_FAKE_USAGE_API_KEY` 或 `R8L_REQUIRE_RC4_VERIFY_EXIT2`。
   - **消除原始日志先落盘再替换**：宿主与 Verify 的 stdout/stderr 均在内存中限长缓冲（8 MiB），调用 `redactText`（脱敏 `[redacted]`/`[redacted]`/`launchToken`/`Set-Cookie`/`Cookie`/`dsh-auth-*`/`Authorization`/`Bearer`/`sk-` 及运行时秘密）后才写入 `/reports/`；同步拦截异常路径与 runner 日志回显。
   - 子进程采用独立进程组（POSIX `detached: true`），超时及父进程 `SIGTERM`/`SIGINT` 时统一清理进程组，核查 `portClosed`、`pidGone`、`dshHomeExists`、`tempLeft` 与 `sentinelUnchanged`。
5. **作业清单与草案控制清单**：
   - [input/jobs-manifest.sha256](input/jobs-manifest.sha256) 按旧 `runner.sh` 的 `jobs/<filename>` 格式绑定最终 4 份作业（纯 LF）。
   - [control/manifest.draft.json](control/manifest.draft.json) 明确标记为 `DRAFT_LOCAL_REVIEWED_PENDING_REMOTE_PRECHECK`（16 个受控文件），**不是冻结清单**。

## 3. 本机离线静态与合成自检结果

完整机器可读记录见 [audit/static-checks/local-resume-audit.json](audit/static-checks/local-resume-audit.json)。本机未启动 Docker 服务、未运行候选或官方宿主、未重做 Windows 验收、未连接 lab-host。

| 检查 | 退出码 | 结果 |
|---|---:|---|
| 8 份控制/作业/辅助文件 LF 检查 | `0` | 全部 `crlf=0` |
| `node --check`（`r9l-lib.mjs` / `r9l-run-version.mjs`） | `0` / `0` | 通过 |
| `node --input-type=module --check`（`010`/`070` 内嵌 ESM） | `0` / `0` | 通过 |
| [run-synthetic-tests.mjs](audit/tests/run-synthetic-tests.mjs) | `0` | **30/30 通过**（覆盖真实五包与 Windows 双锁解析、494 归档核对、inline/block YAML、错误 SRI/公开源/错 override/篡改非入口文件/多或少成员、Web 缺 All 拒绝与装配 diff、本地 mock RPC 的 Cookie 交换/缺 sessionId/`session_create_blocked`/RPC 错误/重复/不可调用/越界路径/错摘要/非数组/错 rpcId、“已保留旧条目”防误放行、own `__proto__` 与假密钥泄漏、Verify rc.4 `exit 2` 与清理失败、`passed:true` 伪造汇总拦截、全模式脱敏） |
| `r9l-run-version.mjs` 入口 fail-fast 4 项负例 | `0` | 4/4 拦截（未 unset 旧变量、缺 `010`、伪造 `010`、同名槽已存在均 exit 1 且不建槽/不覆盖） |
| WSL `bash -n`（4 份作业） | `0` | 4/4 通过 |
| WSL `python3` `ast.parse`（`010` 内嵌 Python） | `0` | 通过 |
| WSL `awk` 按 `runner.sh` 精确逻辑核验 `jobs-manifest.sha256` | `0` | `4/4` 匹配，无多无少 |
| WSL `docker compose -f control/compose.yml config --quiet` | `0` | 无 daemon 静态渲染通过，复核 `network_mode: none`、`1000:1001`、`read_only: true`、`pull_policy: never`、`cap_drop: [ALL]`、`no-new-privileges`、`2 CPU`/`3 GiB`/`512 PID`、无旧 `artifacts` 或 Docker socket 挂载 |
| WSL `unset` 与独立 `if` 卫语句测试 | `0` / `1` | `UNSET_OK`；错误 UID 确实触发 `exit 1` |

## 4. 五个问题的当前答案

1. **四组合能否共用同包？** 未验证。Windows rc.3/rc.4 已有既有定向实测；Linux 两版均未运行。
2. **Linux rc.4 Verify 是否实际启动且清理？** 未验证，尚未执行 Linux 实测。
3. **是否有 Linux 特有产品缺陷？** 未验证，不能确认或排除（本阶段修正的均为验收草案自身缺陷，非产品缺陷）。
4. **第九轮技术验证能否结束？** 不能，缺少 lab-host 上的 Linux 真实证据。
5. **哪些是真正的合并与发行阻断？** 除当前 Linux 未实测（前次 SSH 公钥认证受阻、本阶段未授权重连）外，既有合并与发行阻断仍包括：BUG-MCP-01 HIGH 保留跟踪、Windows 旧门禁 12 个 MCP unit 红灯及 39 步跳过、Usage/Notifier 历史问题、`provider-usage` 无真实凭据取数 SKIP、正式命名空间与发行顺序待维护者裁决。**SSH 问题既不等同于产品缺陷，也不是唯一发行阻断。**

## 5. 剩余阻塞与需要用户协助的具体事项

本阶段严格遵守 [21-round9-linux-resume.md](../../../../../handoff/21-round9-linux-resume.md) 授权边界：**未连接 lab-host、未同步、未冻结远端批次、未执行任何 sudo 或容器操作**。如需进入下一阶段，请用户提供/完成：

1. **恢复既有受信 SSH 入口**（不要发送密码、私钥或令牌；保持 `StrictHostKeyChecking=yes` 与 `BatchMode=yes`；可参考第八轮成功入口曾使用 `IdentitiesOnly=yes` 核对本地客户端与身份配置），并先由本人确认是否可执行只读自检。
2. **明确授权范围**（仅收到“已恢复”不等于授权执行）：
   - 仅授权 lab-host 只读预检（停机、空队列、镜像完整 ID `sha256:9447cd10…`、旧清单 `6386150f…`、宿主锁/版本/web-app、容量与无同名冲突），还是
   - 在只读预检通过后同时授权冻结并同步这 16 个受控文件到 `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r9l-20261221-0612/`，并由用户本人执行所需 sudo 启停容器、按 `010 → 030 → 050 → 070` 串行投递。
3. 禁止修改产品源码、官方 DSH、历史候选或旧批次；合并、双 RC 正式支持及发行继续 **NO-GO**。

本阶段完成，交回项目主控审查后停止。
