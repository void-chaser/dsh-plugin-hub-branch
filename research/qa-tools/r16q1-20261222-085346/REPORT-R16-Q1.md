# R16-Q1 交付：Notifier 验收工具研究修订与全项目验收可信度只读筛查

日期：2026-12-22（Asia/Shanghai）。状态：研究交付完成，交主控独立复核。**不构成正式送测资格、Notifier 产品验收完成、第三阶段结束、工程门禁通过或发行许可。**

## 0. 边界与结论摘要

- 唯一写入的工程内容是 `research/qa-tools/r16q1-20261222-085346/` 研究批次及本交接档的记录。未改 `main` 产品、正式测试、公共门禁、工作流、依赖、锁、版本或基线，未进 R16-M1 工作树。验证只用离线合成输入；未启动真实 DSH 宿主、浏览器、模型、MCP、外投、通知或业务入口。
- A：新校验器 `2.0.0` 用独立证据协议重做前置、业务重算、原始证据关联和最终复判。37 个自建反例/边界用例最终 `exit 0`，另有真实 CLI 三态验证。它只实现 8 项业务检查，另外 8 项及 INST-01 明确 BLOCKED；不安装实机编排，`run` 应拒绝。
- B：确认两项高优先体系问题：聚合补丁生成器静默丢失 Verify Isolated 的 `config`；公共 Vitest 包装只看测试文件数，条件跳过仍可得到绿色。另确认可选用法探针的 0 码混义与其源码锚点测试的接线盲区，详见分级报告。
- C：建议定向重验，不建议因本轮自测或静态筛查全盘作废历史结果，也不允许把历史绿色直接升级为正式结论。

## A. Notifier 验收工具修订版与主控复核

### A.1 文件入口

研究根：`research/qa-tools/r16q1-20261222-085346/notifier/`。

- 新入口：[run-r16.cjs](notifier/kit/run-r16.cjs)；新增研究说明：[README-R16.md](notifier/kit/README-R16.md)；修订后摘要清单：[MANIFEST.sha256](notifier/kit/MANIFEST.sha256)（30 项，含固定单包与旧历史文件）。
- 重写模块：`kit/lib/r16/{canonical,trust,ledger,gate,png,outcome,verify}.cjs`。旧 `run-r15.cjs`、旧 `evaluator.cjs` 等保留为历史输入，不被新入口使用；固定 `artifacts/wingsky-1-dsh-notifier-0.2.13.tgz` 未改。
- 独立反例套件：[tests/run-tests.cjs](notifier/tests/run-tests.cjs)、[tests/support.cjs](notifier/tests/support.cjs)。期望/观察/重算结果原件：[evidence/independent-tests-r2/summary.json](notifier/evidence/independent-tests-r2/summary.json)，执行原日志：[independent-tests-r2-run.log](notifier/evidence/independent-tests-r2-run.log)，CLI 记录：[cli-smoke.txt](notifier/evidence/cli-smoke.txt)。`evidence/debug*` 与过期 `evidence/independent-tests` 不是交付依据。

### A.2 共性问题与新机制（不是逐反例特判）

| 失败模式 | 旧版已暴露的问题 | v2 的可检验替代 |
|---|---|---|
| 把操作当诊断 | R15A.1 主控复核显示探测缺字段仍可放行、审计未过仍可能点发送、Approval 只凭布尔切换 | 本轮不保留实机编排。`run` 无条件 `ISOLATION_NOT_ADMITTED`、退出 3，不读配置；不在离线自测中假装完成了网络级隔离或宿主启动 |
| 同类数据自证 | 被测目录可自填计数/清理结论/汇总；同目录清单只是自洽 | 观察者、隔离证明、授权、动作记录分角色公钥与签名域；`verify-results` 的信任由核验者另行传入，不读证据包自带的信任根 |
| 结果脱离原始动作 | 自报 PASS、接口成功、页面出现均不足以证明实际投递与终态 | 校验链、会话、时序、动作开始/结束与注入故障原始记录；须先 permit 后动作；业务从记录重算而非采信汇总 |
| 只看最终字段存在 | 旧正控可被同改、删字段、错原因、非静音等破坏仍接受；中文合理原因也可能误拒 | 通知、历史 DOM、后端渠道、候选请求、前后台结果分字段约束并交叉关联；保留重试前失败和跨周期不覆盖；原因与展示文本不能互相替代 |
| 证据被程序自身结果替代 | 自报截图或 cleanup 字段可被当成已看见/已清理 | PNG 不只查后缀：签名、块结构/CRC/解压、尺寸和像素多样性；清理由动作/进程/端口证据核验，缺少证据阻断而不是补默认 false/true |
| 汇总盖过复判 | 坏子项可由总体 PASS 或空集合掩盖，矛盾目录仍可能被接纳 | 独立汇总 PASS/FAIL/BLOCKED；缺项、证据不足、自报不一致均不能 PASS；自报必须与重算规范化结果一致；产品失败不能被未实现项掩盖或改写为工具通过 |

这些约束的实现可定位到 `trust.cjs`（域分离签名）、`ledger.cjs`（哈希链和关闭检查点）、`gate.cjs`（隔离证明、授权、动作门）、`png.cjs`（真实像素解析）和 `verify.cjs`（8 项逐笔重算与总体合成）。

### A.3 新旧对照的边界

旧版比较依据为只读查看 [R15A.1 历史 kit](../../notifier/round-15/windows/r15a1-20261222-005518/kit/lib/evaluator.cjs) 和[主控已记录的独立复核](../../../handoff/README.md)；本轮**没有重跑旧工具或真实产品**。旧证据协议是 R15 的 `meta/samples/results-summary/evidence`，新协议为 `r16q1-evidence-bundle/v2`，不能把新 CLI 直接喂旧目录后声称旧工具“实测失败”。新工具走独立实现；其价值由下列具体反例和正确边界共同界定，不由自测总数宣布合格。

### A.4 独立反例覆盖与结果

运行：`node research/qa-tools/r16q1-20261222-085346/notifier/tests/run-tests.cjs`（最终改动后再次运行，退出 0；`completed 37 cases; failures 0`）。测试套件自建密钥、签名、事件、PNG 与故障/清理证据，只用 Node 离线执行；它是校验器功能的合成测试，不是实际产品证据。

- 操作/信任/证据：`T10` 未固定公钥、`T11` 账本载荷改写、`T12` 授权篡改、`T13` 隔离未证明、`T14` 动作先于许可、`T15` 注入故障缺原始记录、`T40–T42` 释放先于故障/无失败拦截/注入数量不足。错误不被当成产品 FAIL，而是相应完整性问题阻断。
- 历史业务：`T20–T27` 覆盖目标缺失、非静音、自动/手刷画面不符、服务端无关额外结果、缺慢投递证据、超时原因错、失败却报 SSE 成功。
- B3 业务：`T30–T35` 覆盖合并窗口过短、首结果未收敛、第二次结果错、未走预取、刷新时机、接收端重叠未证明。修复后恢复终态仍须保留旧失败；先失败后成功不能洗掉失败。
- 故障与清场：`T43–T45` 空清场、进程残留、端口仍监听均不能 PASS。
- 截图：`T50` 真实可解码但空白的 PNG、`T51` 假后缀、`T52` 截断、`T53` CRC 损坏、`T54` 文件缺失全部不能作为可见证据。
- 最终复判与正控：`T00` fixture 的受支持检查全 PASS，总体仍 `BLOCKED / FIXTURE_BUNDLE_NOT_PRODUCT_ACCEPTANCE`；`T01` live 合成正控只证明对应子项，因未有实机观察/隔离等仍 BLOCKED；`T02/T02b` 缺省自报不阻断，但写入与重算不符的自报必须 BLOCKED；`T60` 汇总不一致；`T61` 一个真实业务 FAIL 不被未实现项掩盖；`T70` 缺全部业务证据不给 PASS。

覆盖限制明确：v2 重算仅 `HIST-01..04` 与 `B3-01..03b` 共 8 项；`CFG-01`、`MULTI-01..05`、`RST-01` 为 `BLOCKED / CHECK_NOT_IMPLEMENTED_IN_V2`，`INST-01` 也未实现实机隔离/审计验证。测试通过不等于这些未实现部分可用。

### A.5 CLI 原始结果与复核步骤

最终 CLI 验证退出 0 表示验证脚本自身完成，不表示被测包产品通过。记录三行：

1. `node .\kit\run-r16.cjs check` → 进程退出 0，`status=PASS, code=STATIC_CHECK_OK`，只证明清单/摘要/大小自洽。固定 tgz SHA-256 仍 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`。
2. 对一个临时合成的 fixture 目录，核验者单独写公钥信任文件后 `verify-results <dir> --trust <trust.json>` → 退出 2，`BLOCKED / FIXTURE_BUNDLE_NOT_PRODUCT_ACCEPTANCE`，内部 `fixtureChecksPassed=true` 不改变总体结论。
3. `run --config <任意路径>` → 退出 3，`BLOCKED / ISOLATION_NOT_ADMITTED`，不打开配置或启动业务。

本轮实际首次跑 CLI 曾暴露入口引用旧模块路径以及 `run` 被参数解析先判为 USAGE；已修入口接线并用上述真实入口重验，同时重跑完整套件。这个故障也说明为什么仅有静态源码断言/库级测试不足以证明可操作。

建议主控独立复核（**只读源码、读取或复制到自己的离线新目录；不要直接对正式产品跑**）：

1. 先读任务书、本报告及 `kit/README-R16.md`，记录研究树与 `main` 的 `git status --porcelain`、`git worktree list`，确认未改正式基线。核对 `kit/MANIFEST.sha256` 30 项与固定 tgz 摘要/大小，核对 `evidence/cli-smoke.txt` 和 `summary.json`。
2. 将 `notifier` 整个目录复制到主控自己的新临时工作位置，避免替执行方改写原始证据；保持 Node 仅本机离线。先 `node kit/run-r16.cjs check`，再自行运行独立套件。若运行套件，它会重写自己目录内 `evidence/independent-tests-r2`；复核原件与重放应分目录保存。
3. 不直接信套件打印的 `ok`：从 `summary.json` 自己抽样每类预期，至少检查 T00/T02b/T14/T15/T26/T32/T35/T41/T44/T50/T53/T60/T61/T70 的结论码，并检查未实现检查是否 BLOCKED 而非 PASS。用 `support.cjs` 独立构造或改写一件证据（例如换未固定公钥、改时间顺序、改业务字段、改自报汇总）直接调用 `verifyBundle` 或 CLI，确认不是断言恒真。
4. 从 `verify-results` 反序列化自己的输出确认退出码由总体状态决定。主控若要独立信任测试，应生成自己的密钥和原始事件；不要复用执行者私有测试夹具的信任作为产品证据。
5. 复核结论应分别写：“工具在某反例集上行为正确/仍有缺口”“可进入下一版正式工具设计或实机授权流程”“某产品验收通过”三件事。当前只有第一件有本轮证据，第二件待主控裁决，第三件未被本轮测试。

## B. 其余插件与公共门禁可信度只读筛查

方法：对 `main` 做静态只读检查，重点读公共测试包装、Verify Isolated 探测与测试接线、聚合生成器及产物、工作流非致命步骤/本地门禁/repo-gate 判定；对 MCP Manager、Provider Usage 只抽查测试结构和条件跳过。没有运行正式 vitest、真实探针、宿主/浏览器/网络入口；只读执行了聚合 `--check`。**未逐行审计 MCP 121 文件、Provider 73 文件的全部断言，不宣称未发现问题等于没有问题。**

| ID / 优先级 | 已确认问题或缺口 | 原始证据与机制 | 影响 / 修复方向 |
|---|---|---|---|
| B-01 · P1 高（发布/聚合前优先） | 聚合补丁生成器单向丢配置，Verify Isolated 聚合安装可能不获得其随包 skill 配置 | [aggregate.ts](../../../main/scripts/gate/aggregate.ts) 的 `parsePatchRows` 仅抓 `id/name`，`renderPatch` 只输出二者；[dsh-plugins-all/cordis.patch.yml](../../../main/packages/dsh-plugins-all/cordis.patch.yml) 实际只有 id/name；[子包 patch](../../../main/packages/dsh-verify-isolated/cordis.patch.yml) 有 `providerName/includeDefaultRoots/bundledSkillDir`。只读 `node scripts/gate/aggregate.ts --check` 退出 **0**，只证明生成器与清单自洽，不能证明语义正确 | 子包/单独安装正常不能推导聚合安装同名能力正常；应保留或显式建模插件配置并用真实结构比较/隔离加载测试验证。本轮不改生成器，未启动真实聚合安装，缺失 skill 的实际运行症状按静态缺口报告，不编造实测 |
| B-02 · P1 高（所有 Vitest 包共用） | 公共测试包装把测试文件存在/至少 N 文件作为成功，不统计实际执行、通过、跳过或 todo；条件跳过可能全绿 | [run-vitest.mjs](../../../main/scripts/test/run-vitest.mjs) 取 JSON `testResults.length` 对比 `--min`；各包 `--min` 等于现存文件数；Vitest 对全部 skipped 的文件通常仍退出 0。源码 grep 发现平台/观察能力条件跳过，本机未见运行报告不能断言实际全跳 | 历史绿色只能证明进程退 0 和文件下限，不能证明每个检查业务已跑。修复：解析断言结果与 passed/failed/skipped/pending，零执行或关键用例跳过应显式 fail/blocked 并输出清单；只是建议，未改公共门禁 |
| B-03 · P2 中（可选功能易误读） | Verify Isolated 的 Provider Usage 探针以 0 表达多种并非“取数成功”的状态 | [verify-isolated.mjs](../../../main/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs) 的 `runProviderUsageProbeStep` 在 skip/pass 均 0，启用时 `requestExit(probeCode,null)`；[provider-usage-probe.mjs](../../../main/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/lib/provider-usage-probe.mjs) 仅有效凭据且 `stats.ok=true` 才是真实成功，`stats.ok=false` 的非 no-api-key（例如 timeout）仍 exit0，skip exit0。主报告保留 `providerUsage` | 若人为启用可选参数并把总退出 0 当作“用量链路已验证”，可能高估。该步默认可选，且输出有报告字段，因此不是已证实的产品失败被成功门禁放行；建议三态并消费端强制按 status/error 解释 |
| B-04 · P2 中（验证接线盲区） | 名为 CLI 接入契约的测试只读源码找锚点，不执行接入路径；接线错误可能照绿 | [provider-usage-probe.test.ts](../../../main/packages/dsh-verify-isolated/test/e2e/provider-usage-probe.test.ts) 的 523 行附近以 `execFileSync(node, ["-e", ...readFileSync...])` 做字符串 `indexOf/toContain`。邻近函数级 probe 测试确实用注入 fetch 运行真实函数，故不能全盘否定该文件 | 源码存在不等于主 CLI 正确接线/退出/报告输出。建议用临时目录和假命令或受控依赖注入运行入口契约；本轮新增 CLI 就实际抓到旧模块 require 和参数分流问题。未证实正式 CLI 当前已坏，只确认测试不能排除该类坏法 |
| B-05 · P2/P3 覆盖缺口 | POSIX 权限/目录 fsync 用例在 Windows 明确跳过，Windows 绿色不覆盖这些行为 | [apply.test.ts](../../../main/packages/dsh-provider-usage/test/unit/apply/apply.test.ts) 的 `it.skipIf(win32)`/`describe.skipIf(win32)`；Verify Isolated 探针测试也显式预期 skip exit0；Notifier 正式测试同样有平台/环境条件跳过。本轮 grep 到项目测试中的 16 个左右 skip 条件（含同一 describe 下多项，不能当精确用例数） | 合理平台条件跳过不应当被判产品失败，但必须计为未验证；由 B-02 汇总修复时分别报 skipped 原因。Windows 报告不得据此声称 POSIX 行为通过，需要时在对应 OS 重跑 |
| B-06 · P2 结构缺口 | 聚合包自身无 `test`、无测试文件，只有生成器自洽与 id 清单测试 | [aggregate.ts](../../../main/scripts/gate/aggregate.ts) 及 [plugins-manifest.test.ts](../../../main/scripts/test/plugins-manifest.test.ts) 主要验证集合/生成一致性；包清单显示 `dsh-plugins-all` 无测试脚本/测试文件 | B-01 能穿过的原因之一。需要至少对聚合 manifest 的必备配置字段与安装语义有失败对照，而不只比较字节自洽 |

### B.1 检查过但本轮未确认误判的防线

- [local-gate.mjs](../../../main/scripts/gate/local-gate.mjs) 的 `stepFault` 把子进程 `status=null`、spawn/signal 故障、子门禁 exit2 与真实 fail 分开；摘要把后续未跑项列 skip，不称通过。只是静态/抽样阅读，未重跑正式门禁。
- [repo-gate-assert.mjs](../../../main/scripts/gate/repo-gate-assert.mjs) 对 GHA `skipped/cancelled/failure`、缺失 outputs、未证明 `failureClass=judged` 有显式 fail-closed/三态分流；[observe.yml](../../../main/.github/workflows/observe.yml) 的 `continue-on-error` 位于 artifact 下载，注释表明零报告由后续齐备性校验判红，并非直接跳过最终判定；没有据此确认“全部失败仍绿”的实例。
- MCP Manager 抽查 `middleware-shape-cold-start.test.ts`、`routes-a2.test.ts`：包含真实并发、teardown、凭据脱敏与持久化值断言，并非只构造 mocked PASS 再断言它；Provider Usage 抽查多为实际调用函数。不能把“使用 mock/替身”本身等同于无效测试；本轮未覆盖它们全部业务状态机，也未重跑测试。
- 公共 MCP/Provider/Verify 测试的 `--min` 与现存测试文件数相近；这只是文件下限，不是覆盖充分证据。正常测试的绿色对其断言覆盖范围仍有效，不因包一层弱计数就全部失效。

## C. 历史验收结论重新验证建议

1. **Notifier 历史实测与 R14/R15：** R15A.1 已被主控判为工具不送测，不因本轮新副本改判；旧离线套件生成的“通过”结论如需作为正式证据，应以新的独立复判重新核对原始记录。R14 有独立打包/运行和旧反例证据的限定接纳可保留为历史本地候选事实，但不等同于当前工具复判或正式验收；不要在未获授权环境重跑真实业务。待主控审查 v2 后另定完整设计与隔离环境，再决定是否需要重验哪些既有离线证据。
2. **聚合安装 / Verify Isolated skill：** 若任何历史或拟发行结论依赖 `dsh-plugins-all` 能注册随包 Verifier skill，应标为“聚合语义待验证”，未来在授权隔离环境核对实际挂载、技能发现/清单与单项安装差异；`aggregate --check` 绿色不能关闭此问题。这是 B 中最高优先的针对性复验。
3. **Provider Usage 的 Verify Isolated 报告：** 只对读过原始报告并发现 `providerUsage.status=skip`、或非 no-api-key 的 `stats.ok=false` 却对外写“用量验证通过”的历史结论降级为“未验证/仅可选探针返回”。本轮未翻查历史报告，不能宣布已经发生大面积误报；今后必须看原始字段，不只看进程 0。
4. **各包 Vitest 绿色：** 历史绿灯继续证明测试进程成功和相关已执行断言，但若要作为关键发布/跨平台验收依据，应补读原始 JSON/CI 日志中的实际执行与 skipped 数。凡关键行为只覆盖于被跳过或 todo 的用例，标为覆盖缺口并在适用 OS 安排验证；无需无差别重跑所有已执行且断言有效的套件。
5. **静态源码锚点测试：** 对依赖此类锚点证明“真实 CLI/探针已接线”的历史结论，转列待运行级复核；已运行的核心函数测试仍有效。未发现正式 Provider Usage 接线当前确已损坏的证据，不预判产品回归。
6. **不需要重验的事项：** 本轮没有改动产品版本、固定包摘要或正式门禁，不能据研究副本自测重开产品缺陷或宣称工程门禁通过；历史主控记录中的 R16-M1 业务进度原样保留，不纳入本轮结论。

## 交付停止点

已交付研究代码、离线反例、原始日志/摘要、筛查发现及主控复核方法。未提交、推送、合并、发布，未改线上 Issue，未开始下一轮。下一步仅由主控独立复核并裁决是否继续工具正式化/受控隔离实机验证及修复公共门禁；执行方到此停止。
