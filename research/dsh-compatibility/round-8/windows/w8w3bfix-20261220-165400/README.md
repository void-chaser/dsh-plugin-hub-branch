# Windows W3-B Fix：BUG-MCP-01 防御性修复与双 RC 定向复核报告

- 批次：`w8w3bfix-20261220-165400`（仅 Windows 原生、单 Agent 串行；未提交、推送、合并或发布；未进入 W3-C）
- 工作树：`WORKSPACE/dsh-plugin-hub\worktrees\w8-w3b-fix-20261220-165400`（detached HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06`）
- 基线核验：顺序验证 P → A → A2 → B 五份历史补丁并复算 `PAAB_TREE=8db38dc3f1f0fd2480db222101d95cd678a2a202`（精确匹配），再叠加 W2-D 增量 `8cb6c3460e55894a6aac75d3409f0e4c3cd91a94e35f387a73734488679b3766` 得到修复前树 `PREFIX_TREE=94eec288447968e905c0e1b4d9f3d5d0758d66ab`（67 项变更）。修复后树 `POSTFIX_TREE=a62a25398248f554a7e2ac4c03d10fac79745216`（74 项变更 = 67 + 本轮 7 项）。

---

## 1. 根因确认与修复设计

- **根因**：官方 `@deepseek-ai/dsh-mcp-client` 以平铺字符串 `mcp__<id>__<rawName>` 注册工具，`ctx.tools.getAll()` 不附带服务器归属元数据。旧实现中，可见性遮罩（`visibility/impl/mask/index.ts` 的 `idOf()`）与执行前守卫（`inject/middleware-register.ts` 的 `splitRegisteredName()`）各自使用 `rest.indexOf("__")` 提取首个 `__` 之前的子串作为 `id`。当 `serverId` 以 `_` 结尾（如 R4/W3-B 实测 `oC9T1AVzO3E_`）、前导 `__` 或内含 `__`（如 `oC9T1__VzO3E`、`ab__cd`）时，首个 `__` 会错切为较短段，失配 `mw.ownsServerId(...)`，同时击穿可见性隐藏与 `pre-execute` 守卫（含 `tool-disable` 禁用裁决）。
- **最小统一防御性修复（单一事实源）**：
  1. 在共享层 [tool-names.ts](../../../../../worktrees/w8-w3b-fix-20261220-165400/packages/dsh-mcp-manager/src/server/shared/tool-names.ts) 新增 `MCP_TOOL_PREFIX`、`MCP_TOOL_SEPARATOR`、`splitAllRegisteredNames()` 与 `matchOwnedRegisteredTools()`（经 `server/shared/interface.ts` 转出，不改变包主导出面）。按重叠步进 `separator + 1` 枚举全部合法非空 `(segment, tool)` 切分点，返回所有命中 `isOwnedServerId` 的候选。
  2. `visibility/impl/mask/index.ts` 的 `collectDenyNames()` 与 `inject/middleware-register.ts` 的 `ownedMcpNameDecision()` 改为共用 `matchOwnedRegisteredTools()`，从结构上保证模型可见性与执行前守卫身份判断完全一致。
  3. 守卫层不再二次用 `indexOf("__")` 切分：单一命中时将已确认的 `(segment, tool)` 直接交给 `evaluateDirectMcpCandidate()`（精准命中禁用表、B11 双下划线保护或内部标识拒绝）；多候选命中（归属歧义，如同时拥有 `foo` 与 `foo_` 遇到 `mcp__foo___echo`）禁止任取首个前缀，先遍历全部候选核查禁用记录，否则 fail-closed 返回歧义拒绝文案（指路 `ws_mcp_call` 并提示不要重试）；零命中返回 `undefined`，不误拦官方/兄弟插件的合法工具。
  4. 保留 `defaultServerIdFactory()` 与 `SERVER_NAME_PATTERN` 原样：既不依赖改写随机字符集规避历史缺陷输入，也保证双 RC 复核可直接注入 `oC9T1AVzO3E_` 与 `oC9T1__VzO3E` 真实验证运行时修复有效，同时维持 72 bit 随机性与冲突重试语义。
  5. 同步更新 `packages/dsh-mcp-manager/README.md`「数据与安全」节，并按官方 `verify-dir-imports.mjs --write-baseline` 登记 `visibility → shared` 单一叶子共享值边引起的 3 个结构型计数增量（`leafValueEdges` 19→20、`fileValueEdges` 158→159、`crossModuleRefs` 194→195；全部 10 项质量违规集合保持为空 `[]`）。

---

## 2. 修复前失败测试与修复后回归

- **新增确定性单测**：`packages/dsh-mcp-manager/test/unit/mcp-ownership-boundary.test.ts`（9 个独立用例），覆盖普通 ID、尾 `_` ID（`oC9T1AVzO3E_`）可见性与守卫分离断言、内部 `__` 与前导 `_`/`__` ID、工具名含 `__`、多个相似/重叠自有身份、跨工作区禁用隔离与超长哈希名、合法转发 token 及重放拒绝、无关相似外部 ID 放行、以及 `makeServerIdTable` 兼容旧式合法 ID。
- **修复前真实失败**：`logs/02-prefix-ownership-test.log`（`exit 1`）— **6 failed | 3 passed (9)**，其中可见性返回 `[]` / 漏掉 `ab__cd` 与 `__dlead`，守卫直接返回 `allow` 放行尾 `_` 与内部 `__` 禁用工具，重叠身份未触发歧义 fail-closed。
- **修复后定向与门禁检查**（全部 `exit 0`，见 [audit/exit-codes.json](audit/exit-codes.json)）：
  - `03-postfix-targeted-tests`（9 文件 / 153 用例，含 `visibility`、`workspace-id`、`runtime-pure`、`middleware-shape-pool`、`middleware-shape-dispatch-runtime`、`erasure`、`apply-lifecycle`、`smoke-middleware-disable-shape`、`smoke-routes-auth-shape`）：**exit 0**
  - `04-mcp-build`：`exit 0`
  - `05-mcp-typecheck`：`exit 0`
  - `06-lint`（1022 文件，0 error / 0 warning）：**exit 0**
  - `07b-dir-imports-verify`：**exit 0**（无环、无非共享跨域值边、无越界）
  - `08-export-surface`（`dsh-mcp-manager` 主导出面零 diff）：**exit 0**
  - `09-mcp-pack-check`（`pack --dry-run`）：**exit 0**
- **全包测试基线对照**（`10b-mcp-full-tests-isolated-tmp.log`，使用不含 `.dsh` 祖先目录的隔离 `TMP`）：
  - 结果：**118 passed | 4 failed (122 files)；1987 passed | 12 failed (1999 tests)**，`exit 1`。
  - 4 个失败文件 / 12 项失败与 Windows 第七轮已知基线完全一致（`catalog` 1、`file-io` 5、`unit-shape-store-save` 4、`upgrade/storage-layout` 2），本轮新增 0 项回归。

---

## 3. 最小增量补丁与正反向回退证据

- **补丁文件**：[artifacts/patches/w3bfix-bug-mcp-01-increment.patch](artifacts/patches/w3bfix-bug-mcp-01-increment.patch)（仅相对 `PREFIX_TREE=94eec288…d66ab` 的本轮增量，不含历史 P/A/A2/B/W2D 改动）
- **大小 / SHA-256**：`38,284` 字节 / `23d3018c9bffb82d244c7c789d428c787b5a5e067474c4994c8a0edcef99877b`
- **范围**：7 文件 `+598 / -63`（见 [audit/increment-numstat.tsv](audit/increment-numstat.tsv)）
- **正反向验证**（在独立临时 detached 工作树从 `952447f9` 依次应用 P/A/A2/B/W2D 复原 `PREFIX_TREE` 后实测，见 [audit/patch-rollback-proof.json](audit/patch-rollback-proof.json)）：
  - 正向：`git apply --check` `0` / `git apply` `0` → 复算树 `a62a25398248f554a7e2ac4c03d10fac79745216`（与 `POSTFIX_TREE` 精确一致）
  - 反向：`git apply -R --check` `0` / `git apply -R` `0` → 复算树 `94eec288447968e905c0e1b4d9f3d5d0758d66ab`（与 `PREFIX_TREE` 精确一致），`git diff --exit-code` `0`。

---

## 4. 新 MCP 实验制品与来源证明

详细成员级比对见 [audit/artifact-provenance.json](audit/artifact-provenance.json) 与 [artifacts/group-B-w3bfix.sha256.txt](artifacts/group-B-w3bfix.sha256.txt)：

| 制品 | 字节 | SHA-256 | 来源 / 变动说明 |
|---|---:|---|---|
| **新源码 raw MCP**（`artifacts/raw/`） | 332,617 | `ffa0213145f7ed51f0dc2a5aa3ceb23deda3301be48febcb650d66346711feea` | 由修复后工作树直接 `pnpm pack`；正式 `package.json` 无 `engines.dsh` |
| **新实验 MCP**（`artifacts/group-B-w3bfix/`） | 331,436 | `b9946d3e0463c05bd237f27371324acae3519cc24ae29f2d05d3c2e34f79f82f` | 由 raw 仅改 `package/package.json` 新增 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`；其余 140/141 成员字节与 mode `000644` 全一致 |
| 原 W2-D MCP（仅对照） | 326,132 | `c77edbefda52b81ce474ee02de64e1bb45f189f3025aa4441b5a367ec34b134d` | 135/141 成员内容 SHA-256 相同，仅 `lib/index.js`、`package.json`、`README.md` 及 3 个 `.d.ts` 更新 |
| `dsh-notifier` | 405,743 | `d78701b47b1b85ee9e88c568f281f27864707d5d4b4a12668c87341fe2211ffe` | 从 `group-B-w2d` 原样复制，哈希未变 |
| `dsh-plugins-all` | 7,007 | `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d` | 从 `group-B-w2d` 原样复制，哈希未变 |
| `dsh-provider-usage` | 419,465 | `83e4d3d8dfef7b49cb4abe15d8eb398027f47e8f0489f5fc0db349d64de2a160` | 从 `group-B-w2d` 原样复制，哈希未变 |
| `dsh-verify-isolated` | 98,996 | `839a210098a5edf65850ae0a3e9c0aef644993572fd8b8f58a7842a242613ad5` | 从 `group-B-w2d` 原样复制，哈希未变 |

- `lib/index.js` 指纹：修复前 `bbc0a9eff933b1f58ca83b488456e2a069cf9a79dda2374a810a85af4d4f6571` → 修复后 `491ff9499f938082230c724d95f0ee04321c75003a797a3b5ed982ad01e03aeb`。
- 正式版本号、catalog、peerDependencies、锁文件、CI 与发行配置均未修改。

---

## 5. rc.3 与 rc.4 双版本隔离权限验证矩阵

全部 6 个正式接纳槽位均通过官方 `runCli()` 默认 `hoisted` 布局安装（确认装入新 `lib/index.js` SHA `491ff949…`），各自独立 `HOME`/`DSH_HOME`/profile/端口/Edge 浏览器与回环 mock LLM，共 **186 次模型请求、6/6 槽位 `passed=true`（120/120 断言通过）**，见 [audit/matrix-summary.json](audit/matrix-summary.json)：

| 槽位 | 宿主 / 模式 | 注入并核实的 `serverId` | 请求数 | `mcp__*` 可见 / `tools:sdk` 声明 | T2 启用直呼 | T3 启用 `ws` | T4 禁用响应 + 状态回读 | T5 禁用直呼 | T6 禁用 `ws` | T7 兄弟 `where` | T8 重启禁用 `ws` / 直呼 | T9 跨区 `ws` / 禁用API / `@global` | T10 重启用 `ws` / 直呼 |
|---|---|---|---:|---|---:|---:|---|---:|---:|---:|---|---|---|
| `rc3-s-ctrl-f1` | `rc.3` 单包 | `oC9T1AVzO3E0`（对照） | 31 | `0` / `0` | 0 (拒) | +1 | 200 / `["echo"]` | 0 (禁用拒) | 0 (禁用拒) | +1 | 0 (禁用拒) / 0 (拒*) | 0 / 400 / +1 | +1 / 0 (拒) |
| `rc3-s-under-f1` | `rc.3` 单包 | `oC9T1AVzO3E_`（尾 `_`） | 31 | `0` / `0` | 0 (拒) | +1 | 200 / `["echo"]` | 0 (禁用拒) | 0 (禁用拒) | +1 | 0 (禁用拒) / 0 (拒*) | 0 / 400 / +1 | +1 / 0 (拒) |
| `rc3-s-dbl-f1` | `rc.3` 单包 | `oC9T1__VzO3E`（内 `__`） | 31 | `0` / `0` | 0 (拒) | +1 | 200 / `["echo"]` | 0 (禁用拒) | 0 (禁用拒) | +1 | 0 (禁用拒) / 0 (拒*) | 0 / 400 / +1 | +1 / 0 (拒) |
| `rc4-a-ctrl-f1` | `rc.4` 聚合 | `oC9T1AVzO3E0`（对照） | 31 | `0` / `0` | 0 (拒) | +1 | 200 / `["echo"]` | 0 (禁用拒) | 0 (禁用拒) | +1 | 0 (禁用拒) / 0 (拒*) | 0 / 400 / +1 | +1 / 0 (拒) |
| `rc4-a-under-f2` | `rc.4` 聚合 | `oC9T1AVzO3E_`（尾 `_`） | 31 | `0` / `0` | 0 (拒) | +1 | 200 / `["echo"]` | 0 (禁用拒) | 0 (禁用拒) | +1 | 0 (禁用拒) / 0 (拒*) | 0 / 400 / +1 | +1 / 0 (拒) |
| `rc4-a-dbl-f2` | `rc.4` 聚合 | `oC9T1__VzO3E`（内 `__`） | 31 | `0` / `0` | 0 (拒) | +1 | 200 / `["echo"]` | 0 (禁用拒) | 0 (禁用拒) | +1 | 0 (禁用拒) / 0 (拒*) | 0 / 400 / +1 | +1 / 0 (拒) |

- **禁用证据链完整性**（以每槽 `hosts/<slot>/evidence/timeline.jsonl` 为准，包含单调 `seq` 与 ISO 时间戳）：
  - `T4-disable` 完整保存脱敏 `PATCH /api/dsh-mcp/tool-disable` 请求/响应（HTTP `200`, `ok: true`, `disc-echo.disabledTools: ["echo"]`）、同工作区权威 `GET /api/dsh-mcp/servers` 回读及 `user-state.json` 的内容、字节数、SHA-256 与 mtime（严格早于 `T5`）。
  - `T5-direct-disabled` 精确返回「已被用户在「MCP」浮窗禁用」拒绝文案且 stdio `call` 计数增量 `0`。
  - `T10-reenable` 同样完整保存 `disabled: false` 响应、`user-state.json` 更新哈希、`ws_mcp_call` 恢复 `+1`、以及恢复启用后原始直呼仍返回 `内部标识` 拒绝（增量 `0`）。
- **诚实说明 T8* 注记**：重启 `h2` 后，`global-echo` 已在全局配置中先于项目级 `disc-echo` 启动，因此 `w3bfix-official.cjs` 首次拦截注入的 `FORCED_ID` 分配给了 `global-echo`（而非 `disc-echo`）。所以 `T8` 实测同时证明了：(a) `disc-echo/echo` 重启后经 `ws_mcp_call` 仍精准命中禁用并拒绝（增量 `0`）；(b) 获得 `FORCED_ID` 的 `global-echo` 工具在重启后仍完全隐藏且直呼被拒（增量 `0`）。
- **早期失败槽隔离说明**：`rc3-single-control`、`rc3-single-underscore`、`rc3-single-double`、`rc3-single-*-02`、`rc3-single-*-03`、`rc3-s-*-f0`、`rc4-a-under-f1` 均属本轮调试测试脚本阶段失败（argv 写法、POST body 嵌套、Windows 路径冒号正则、Turn 1 `<system-reminder>` 消息回溯与一次 `rc4-a-under-f1` 启动挂起），均已按原因修复脚本并在 `-f1`/`-f2` 干净重跑通过，未作为验收证据。

---

## 6. 未测试项与残余风险

1. **未测试项**：
   - 未测 `streamable-http` 传输、真实外部 LLM、真实远程 MCP 服务或真实用户长期 profile。
   - 未测多并发 Agent 竞态、真实宿主内同时装载另一个第三方 `dsh-mcp-client` 实例的端到端共存（仅在确定性单测中验证无关相似 ID 放行）。
   - 未处理浮窗遮挡（BUG-MCP-02）、`mainView` 快照警告文案、Windows 12 项历史 unit 失败（`catalog`/`file-io`/`unit-shape-store-save`/`upgrade/storage-layout`）及 39 步未跑门禁。
   - `rc.4` 未单独跑 `single-mcp` 修复后槽位（已覆盖 `rc.3` 单包 3 槽 + `rc.4` 聚合 3 槽；聚合槽同时验证了与其余 4 包共存）。
2. **残余风险**：
   - **随机 ID 字符集仍含 `_`**：本轮刻意保留 `defaultServerIdFactory()` 原样以防止仅靠改随机字符集规避历史缺陷。若未来与其他插件的外部 `serverName` 恰好形成前缀重叠（如本包拥有 `foo` 而外部插件拥有 `foo_`），在宿主 `ctx.tools.getAll()` 不暴露来源元数据的前提下，从平铺注册名 `mcp__foo___echo` 无法数学区分归属，此时本实现按 fail-closed 保守隐藏与拒绝（可能误伤该极低概率外部冲突名）。如需进一步降低概率，可在后续独立评审中考虑收紧新生成 ID 为 `[A-Za-z0-9-]` 作为纵深防御。
   - 宿主默认 DeepSeek provider 在无 API Key 隔离环境下启动日志会出现一次 `models` 拉取 HTTP 401 回退提示（本轮所有会话请求均严格走回环 `127.0.0.1` `w3bfixmock`，未涉及真实凭据）。

---

## 7. 收尾、清理与阶段建议

- **清理核对**：全部 12 个测试端口均无监听，`Win32_Process` 中无残留 `w8w3bfix`/`w3bfix-` 进程；`main` 保持 `952447f9` 干净（0 项变更）；W2-D 工作树保留 67 项未动；修复工作树保留 74 项未提交变更（未提交/推送/合并）。
- **关于解除 BUG-MCP-01 阻断与进入 W3-C 的建议**：
  - **建议主控审查后考虑解除 `BUG-MCP-01` 本项缺陷阻断**：根因已通过共享单点归属匹配彻底修复，且经过修复前失败单测、修复后 1987 项单测通过（零新增回归）、补丁正反向字节级回退、制品来源证明以及双 RC 6 槽位全链路实测（含完整禁用响应/回读/`user-state.json`/实际执行计数）。
  - **本轮不自行关闭 HIGH 问题、不解除正式发布阻断，也不进入 W3-C**：是否进入 W3-C 或 Notifier 专项，以及是否对 Windows 12 项旧红灯、BUG-MCP-02 浮窗遮挡与可选 ID 字符集收紧另行立项，须由主控独立审查并授权。
- **校验清单**：见 [SHA256SUMS.txt](SHA256SUMS.txt) 与 [STATUS.md](STATUS.md)。
