# Provider Usage 第4轮独立验收报告

- 最终状态：已落盘；生成时间：2026-12-17 23:16 +08:00
- slot：usage；范围：#13、#21 与任务卡中用量、适配器、报告、Windows ACL 场景

## 完成度与结论

**24 场景：PASS 18、FAIL 3、BLOCKED 1、NOT TESTED 2；PASS 中 U-S18 附性能 WARN。**

### 高严重度失败

- U-S20（#21 High）：用户适配器 provider=__proto__ 通过 inspect/add；stats?provider=__proto__ 超时，刷新或重启后设置适配器页显示 0 个 provider、r4mock 映射丢失；只手改 user-adapters.json 删除并重启后恢复。源码 registry.ts:295 的普通对象 enabled[provider]=name 受原型 setter 影响。
- U-S21（#13 High，范围缺口）：atomicWrite 核心在私有/宽松父目录均通过；但真实 host 产物仅 4/11 protected，另 7/11 继承 Administrators/SYSTEM/Authenticated Users/Users 等 ACE：Provider trend/details 与 adapter-state，Notifier config/status/history，MCP mcp/user-state。README 已承认 #13 仅覆盖 atomicWrite，因此全写面验收 FAIL，需维护者裁决范围或另立跟进。

### 阻塞与未测

- U-S22 BLOCKED：报告失败重试链。mock HTTP500 与空 assistant SSE 都被 DSH 映射为 provider-finish-failed/permanent，retry.attempts=0、terminal=true，没有可重试错误；未验证 retry/backoff 或重试后交付，不断言产品无重试。
- U-S23 NOT TESTED：真实 UI 删除适配器。无删除按钮或 API，仅能停用；删除异常条目靠手改清单并重启，属产品功能缺口。
- U-S24 NOT TESTED：Provider history/migration rewrite、Notifier、MCP 写路径未逐个在宽松父目录矩阵实测；已做源码审查和真实 host 产物 ACL 抽查。

### 警告与观察（未计 FAIL）

- U-S18 WARN：候选 atomicWrite 12 次均值 37.8ms（中位 37.6，30.2–47.9）vs baseline writeFile+rename 均值 1.5ms（1.1–2.4），约 25 倍、每次 +36ms。每次调用一个 icacls.exe，whoami.exe SID 每进程缓存一次。未测高并发吞吐。
- 基线真实 UI 发送：mock 收到主对话 hasTools=37 与标题生成 hasTools=0 两个请求，usage 均 144；trend 仅计 1 次/144，标题生成未计入（待确认是否预期，仅观察）。
- 检查非法文件会把 load error 写入 adapters.json.errors（即使未成功添加）；热更新恢复后旧失败 error 仍显示直到重启；均为低级别残留提示观察。
- 报告 HTML 正文来自 mock LLM 简短合成回复，只验证数值/管道，不评价文案。

## 环境、制品与方法

- 隔离 RUN：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006
- DSH_HOME=temp/home-usage；profile=verify_rc4_usage；cwd=temp/cwd-usage；端口 9250–9289。
- 本地组件：mock Provider 9250、合成适配器数据 9251、真实 usage host 9252、Edge CDP 9253、本地 webhook receiver 9254；全为 127.0.0.1，无外网/无真实凭据。
- Windows x64；DSH 0.3.0-rc.3；Node v26.15.0；独立 Edge headless profile=browser-profile-usage。
- 合成模型：r4-mock 120 prompt/24 completion/16 cached/144 total；r4-mock-b 200/50/100/250；r4-mock-c 60/10/70。
- 证据根：logs/subagents/usage 与 screenshots/usage（以下均为绝对路径）；脚本：subagents/usage/scripts。
- 方法边界：真实 UI 发送、添加/切换/热更新/故障是真实 DSH 宿主+Edge；报告生成用 Edge 同源 fetch 调真实宿主 API（非点击生成按钮）；调度旧 lastRun 由夹具合成后等真实 tick；ACL 是真实 OS 调用/真实 host 文件；非纯单测、非真实远端模型。

### 候选制品 SHA-256

- @wingsky-1/dsh-provider-usage@0.2.13：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980（使用/关联）
- @wingsky-1/dsh-notifier@0.2.13：5ea1bc553acd6137a94906f901c352ea0aa33937019ee365d50cbda04af3f5c9（使用/关联）
- @wingsky-1/dsh-mcp-manager@0.2.13：6c301b3fb29ddcffa62db84ed01ca5839bc9d1998132be2b57cf5287044a511e（使用/关联）
- @wingsky-1/dsh-verify-isolated@0.2.13：144b606f729af56031c61140fb5b14ead7b9e15cb4ee199fa2e3470ebd4c66a1（未用）
- @wingsky-1/dsh-plugins-all@0.2.13：e59629dc343b01c1bde6d2c9cb2c89c3a4a5b632c6b63c5ede32fec72c5de1d5（未用）
- 已安装 usage lib/index.js SHA-256：79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c

## 缺陷摘要

- USG-BUG-01 [high] providers 含 __proto__ 被接受并破坏 enabled/适配器状态。根因证据：registry.ts:295 enabled[provider] = name 在普通对象上写入原型键。
- USG-BUG-02 [high] #13 全写面残留：仅 atomicWrite 收紧，其他 7/11 产物仍为继承 DACL。根因证据：aggregate/store.ts:80 appendFile；history/history.ts:59 appendFile；user-adapters.ts:418-438 open/rename 无 restrict；notifier 与 mcp 的 file-io.ts writeOnce 只 writeFile(mode)+rename。README 承认 #13 仅 atomicWrite。
- USG-BUG-03 [medium] 文档要求用户适配器零 import，检查/添加却接受并可运行。根因证据：adapter-guide.md:7,75,150 明确零 import；校验只查 version/name/providers。适配器已有完整 Node 权限，严重度中等。

## 场景索引

| ID | Issue | 状态 | 严重度 | 主题 | 频率 |
|---|---|---|---|---|---|
| U-S01 | #21 | PASS | none | 真实 UI 会话→采集→悬浮窗/设置/趋势基线 | 1/1 |
| U-S02 | #21 | PASS | none | 真实 UI 多模型用量、分模型聚合与重启持久化 | 4/4 真实 UI 发送 + 1/1 重启 |
| U-S03 | #21 | PASS | none | 真实 UI 添加适配器 A：检查→确认→即时取数 | 1/1 |
| U-S04 | #21 | PASS | none | 真实 UI 添加适配器 B 并切换 r4mock 的适配器 | 1/1 添加 + 1/1 切换 |
| U-S05 | #21 | PASS | none | 真实 UI 停用再启用适配器（降级与恢复） | 1/1 停用→启用 cycle |
| U-S06 | #21 | PASS | none | 适配器上游 HTTP 500 → stale → 恢复 | 1/1 故障 + 1/1 恢复 |
| U-S07 | #21 | PASS | none | 适配器取数挂起超时 → stale → 恢复 | 1/1 超时 + 1/1 恢复 |
| U-S08 | #21 | PASS | none | 适配器文件热更新（有效→无效→恢复） | 3/3 转换（有效/无效/恢复） |
| U-S09 | #21 | PASS | none | 适配器检查拒绝：不存在/坏版本/语法错误；重复名 | 3/3 非法拒绝 + 1/1 重名拒绝 |
| U-S10 | #21 | PASS | none | 正常适配器/用量状态跨宿主重启持久化 | 1/1 重启 |
| U-S11 | #21 | PASS | none | 真实宿主生成日报/周报/月报（本地模型） | 3/3 周期 |
| U-S12 | #21 | PASS | none | 报告通知真实推送至本地 webhook 接收器 | 3/3 报告实际送达 |
| U-S13 | #21 | PASS | none | 重复生成同周期报告去重（manual generate） | 1/1 |
| U-S14 | #21 | PASS | none | 真实调度 tick 自动补发并推送（合成过期 lastRun） | 1/1 自动 tick |
| U-S15 | #13 | PASS | none | atomicWrite 私有父目录：首次/覆盖/失败清理/最终 ACL | 3/3 检查 |
| U-S16 | #13 | PASS | none | atomicWrite 宽松父目录：首次/覆盖/失败清理/最终 ACL | 3/3 检查 |
| U-S17 | #13 | PASS | none | Windows ACL 依赖工具不可用/非零退出时 fail-closed | 2/2 故障模式 |
| U-S18 | #13 | PASS | WARN | Windows 额外进程/时延开销（对照基准） | 12/12 + 12/12 计时 |
| U-S19 | #21 | FAIL | medium | 契约接受带 Node ESM import 的用户适配器（与文档零 import 冲突） | 1/1 复现 |
| U-S20 | #21 | FAIL | high | providers:["__proto__"] 被接受并破坏适配器/统计状态；需手改文件才恢复 | 1/1 复现 + 1/1 手工恢复 |
| U-S21 | #13 | FAIL | high | #13 仅 Provider atomicWrite 收紧 ACL；其他真实写入仍继承宽松 DACL | 7/11 现有文件未收紧；4/11 protected |
| U-S22 | #21 | BLOCKED | unknown | 报告失败重试链端到端未能触发（两份合成失败均被判永久错误） | 2 合成失败模式 / 0 次进入 retry |
| U-S23 | #21 | NOT TESTED | medium | 从 UI 删除用户适配器（功能/入口缺失） | 0/0 可执行 UI |
| U-S24 | #13 | NOT TESTED | medium | 历史/迁移及 MCP、Notifier 写路径未逐一在宽松父目录矩阵实测 | 0/0 矩阵 |

## 场景明细

### U-S01 [PASS] 真实 UI 会话→采集→悬浮窗/设置/趋势基线

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：独立 Edge 在真实 DSH host(9252) 的会话编辑器 Input.insertText 输入并点击发送，模型 r4mock/r4-mock；等流结束，查 mock 请求日志、/trend、/stats、设置页与悬浮窗。
- 预期：主对话计 1 次、total=144（输入104+输出24+缓存16），turns=1；按模型 r4-mock=144；悬浮窗/设置/趋势一致。
- 实际：mock 收到 2 请求：主对话 hasTools=37、标题生成 hasTools=0，二者 usage 均 144；趋势 summary total=144,calls=1,turns=1,toolCalls=0，byModel 唯一 part r4-mock=144。悬浮窗“用量 144 tok”，设置“今日 Token 144/输入104/输出24/缓存16”；无适配器时 stats ok=false,configured=false,reason=no-adapter。标题生成用量未计入（观察）。
- 频率：1/1
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/s01-after-baseline.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/send-01-baseline.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-01-baseline-reply.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-02-usage-float-open.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-04-settings-usage-tab.png

### U-S02 [PASS] 真实 UI 多模型用量、分模型聚合与重启持久化

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：在真实会话模型选择器切 U Mock B 发送 2 次、切 U Mock C 发送 1 次（此前 A 1 次），查 trend byModel；停止并重启自启 usage host 后复查。
- 预期：累计 calls=4、total=714；byModel A=144,B=500,C=70；重启后不丢不重。
- 实际：4 次发送均收到 mock 回复；trend total=714,calls=4,turns=4；parts 为 r4-mock 144、r4-mock-b 500、r4-mock-c 70。重启(restart2)后仍 total=714 且三 part 相同；重启后 stats/history/adapter 选择均仍在。
- 频率：4/4 真实 UI 发送 + 1/1 重启
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-multi-model-log.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/trend-after-04.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/restart2-probe.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-03-modelb-t2-reply.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-04-modelc-reply.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-28-after-second-restart-home.png

### U-S03 [PASS] 真实 UI 添加适配器 A：检查→确认→即时取数

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：设置→用量统计→适配器→+ 添加适配器，填临时文件 u4mock-a.mjs 绝对路径，点“检测文件”，查看卡片，点“确认添加”。适配器从本地合成数据 9251 取数。
- 预期：inspect 200，add 200；r4mock 启用 u4mock-a；stats 缓存/成功并有 capsuleHtml；无需整页刷新悬浮窗即更新。
- 实际：inspect 返回 name u4mock-a, label U4 synthetic A, providers[r4mock], version2；POST inspect/add 200。enabled.r4mock=u4mock-a，stats status cached、ok=true、configured=true、adapterName=u4mock-a、capsuleHtml <span>U-ADAPTER-A 4323 tok</span>、fetchedAt=1797518612303、lastSuccessAt=null。关闭设置后悬浮窗立即显示 U-ADAPTER-A 4323 tok，title u4mock-a · 缓存 · 更新于 刚刚；无 reload。
- 频率：1/1
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-a-inspect.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-a-adapters.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-a-fetch-tap.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-a-stats.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-after-add-a-dom.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-08-adapter-a-inspected.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-09-adapter-a-added.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-10-after-adapter-a-float.png

### U-S04 [PASS] 真实 UI 添加适配器 B 并切换 r4mock 的适配器

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：同一 UI 添加 u4mock-b.mjs，再在提供商行勾选 A 的开关，观察 switches/select 请求与胶囊。
- 预期：add 200；B 启用后 stats 为 B；切换后 select 200，enabled.r4mock=u4mock-a，stats 显示 A。
- 实际：添加 B 后 enabled.r4mock=u4mock-b，stats capsule <span>U-ADAPTER-B 4325 tok</span>。点击 A 开关触发 POST /adapters/select 200 {ok:true,provider:r4mock,adapterName:u4mock-a}；enabled.r4mock=u4mock-a，stats capsule <span>U-ADAPTER-A 4326 tok</span>。
- 频率：1/1 添加 + 1/1 切换
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-b-adapters.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-b-stats.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-b-fetch-tap.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-1-switched-to-a.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-1-fetch-tap.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-12-after-add-b.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-13-switched-to-a.png

### U-S05 [PASS] 真实 UI 停用再启用适配器（降级与恢复）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：在适配器卡片把 A 开关从开切到关，再切回开；每步读 /adapters.json、/stats 与 UI pill。
- 预期：停用后 enabled 无 r4mock，stats 明确 no-enabled-adapter 不崩溃；重新启用后恢复成功缓存。
- 实际：关闭开关后 enabled 无 r4mock、提供商行显示“未启用适配器”；stats {adapterName:r4mock,status:stale,ok:false,reason:no-enabled-adapter,error:null}，无未捕获错误/崩溃。重新启用后 enabled.r4mock=u4mock-a，stats cached、capsule <span>U-ADAPTER-A 4327 tok</span>。
- 频率：1/1 停用→启用 cycle
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-0-before-switch.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-2-disabled-a.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-2-fetch-tap.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-3-reenabled-a.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-14-disabled-a.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-15-reenabled-a.png

### U-S06 [PASS] 适配器上游 HTTP 500 → stale → 恢复

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：临时控制 9251 合成数据源 mode=fail（HTTP 500），在已缓存状态触发 UI refresh（visibilitychange）；再改回 ok 触发 refresh。
- 预期：失败保留最近成功 capsule 与 lastSuccessAt，标 stale/可见错误且不崩溃；上游恢复后重新 fresh 并清除错误。
- 实际：基线 cached/ok=true，capsule <span>U-ADAPTER-A 4327 tok</span>。fail 后观察到 stale：ok=false,error=synthetic upstream HTTP 500,reason=fetch-failed,lastSuccessAt=1797518668597,capsuleHtml 保留 4327 并加 <span>stale</span>；悬浮窗文字“U-ADAPTER-A 4327 tok stale · 最后更新 刚刚”。恢复后 ok=true、capsule A 4328、fetchedAt=1797518729420；r4mock health.fetchErrors 清除。
- 频率：1/1 故障 + 1/1 恢复
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-failure-log.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-failure-1-wait.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-failure-summary.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-16-failure-02-upstream-500-stale.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-16-failure-03-recovered-after-500.png

### U-S07 [PASS] 适配器取数挂起超时 → stale → 恢复

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：把合成数据源 mode=hang，让 fetchData 永不返回，触发 refresh；之后改回 ok 再 refresh。
- 预期：约 5 秒 fetchData 超时并进入 stale/失败态，保留旧 capsule；恢复后回正常。
- 实际：hang 后在 fetchedAt=1797518759581 的首次观察显示 ok=false,error=fetchData 超时,reason=fetch-failed,lastSuccessAt=1797518729420，capsule 保留 4328+stale；观察约 5005ms。改回 ok 后恢复 ok=true、capsule A 4329、fetchedAt=1797518789865；健康 r4mock fetchErrors 清除。
- 频率：1/1 超时 + 1/1 恢复
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-failure-2-wait.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-failure-summary.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-failure-health2.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-16-failure-04-timeout-stale.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-16-failure-05-recovered-after-timeout.png

### U-S08 [PASS] 适配器文件热更新（有效→无效→恢复）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：修改 u4mock-a.mjs 的 label/capsule 为 v2，等 mtime 轮询；再写入语法错误；再恢复原文件。期间不重启 host。
- 预期：热更有效约 2s 生效且更新 label/取数；无效文件报错并保留旧适配器；恢复原文件后再次生效。
- 实际：基线 label U4 synthetic A/capsule A 4330；有效编辑后 5 个 step 中 elapsedMs=2090，label=v2/capsule A2 4331；无效编辑 elapsedMs=408，errors 新增 file:u4mock-a.mjs “热更新失败：Invalid or unexpected token”，旧 v2/capsule 4331 仍可用；恢复 original elapsedMs=2075，label=A/capsule 4332。恢复后 errors 仍显示旧热更失败直到重启后清空（轻微 UI 观察）。
- 频率：3/3 转换（有效/无效/恢复）
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-hotreload.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-17-hotreload-valid-edit.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-18-hotreload-invalid-edit.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-19-hotreload-restored.png

### U-S09 [PASS] 适配器检查拒绝：不存在/坏版本/语法错误；重复名

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：在添加表单分别检查不存在路径、version=1、语法错误 .mjs，再重复添加已存在 name 的 A 文件。
- 预期：三类非法文件检查/确认添加被拒并显示原因；同名 add 返回 409，不破坏现有状态。
- 实际：不存在→“文件不存在/不可读，或路径未规整（禁穿越）”，确认添加 disabled；version1→“契约校验失败（version 必须 === 2（实际 1））”；语法错误→“Unexpected identifier 'is'”。重复添加 A：inspect 200，POST add 409 {error:duplicate-name,detail:适配器 name 已存在：u4mock-a}。注：检查非法文件会把 load error 写入 adapters.json.errors（即使未添加，观察）。
- 频率：3/3 非法拒绝 + 1/1 重名拒绝
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-inspect-nonexistent.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-inspect-bad-version.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-inspect-syntax.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-dup-adapters.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-dup-fetch-tap.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-07-inspect-bad-version.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-07-inspect-nonexistent.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-07-inspect-syntax.png

### U-S10 [PASS] 正常适配器/用量状态跨宿主重启持久化

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：完成多模型发送后停止并启动真实 usage host，查 /trend、/stats、/history、/adapters.json 与 UI。
- 预期：累计 total714/calls4 与三模型 parts 不变，adapterName=u4mock-a、capsule 可读，历史记录保留。
- 实际：restart2-probe：new host pid34808；trend summary total=714,calls=4,turns=4，parts r4-mock144/r4-mock-b500/r4-mock-c70；stats adapterName u4mock-a,cached,capsule A 4344；enabled r4mock=u4mock-a；history 多次记录保留。
- 频率：1/1 重启
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/restart2-probe.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-28-after-second-restart-home.png

### U-S11 [PASS] 真实宿主生成日报/周报/月报（本地模型）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：用合成聚合数据预置前日/上周/上月窗口并重启 host；从独立 Edge 同源 fetch 调真实宿主 /api/dsh-provider-usage/reports/generate (POST) 分别 daily/weekly/monthly，轮询任务到完成，读 detail 与 reports 索引。非 UI 按钮点击。
- 预期：生成任务 done，索引/HTML/meta 落盘，totals 与窗口聚合一致：daily 144/1、weekly 1750/7、monthly 2100/30。
- 实际：3/3 生成成功：daily key2026-12-16（total144,calls1,activeDays1,peak 12-16 144,peakHour h12）；weekly key2026-12-07（total1750,calls7,activeDays7,longestStreak7,wowRatio25）；monthly key2026-11（total2100,calls30,activeDays30,longestStreak30,peakHour h12）。reports/detail GET 200；index.jsonl 3 条，HTML/meta 文件存在。生成走真实 host、真实本地 mock LLM（r4mock/r4-mock 流式，合成 usage144；无外网）。
- 频率：3/3 周期
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-generate-daily-1797519505852.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-generate-weekly-1797519515784.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-generate-monthly-1797519520685.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-detail-daily.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-detail-weekly.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-detail-monthly.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-30-report-generated-daily.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-30-report-generated-weekly.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-30-report-generated-monthly.png

### U-S12 [PASS] 报告通知真实推送至本地 webhook 接收器

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：将候选 notifier 的 webhook report-hook 指向我们 9254 本地 /hook，allowKinds=[provider-usage:report]；生成三份报告后检查接收器原始 JSONL、notifier history/status。
- 预期：三份报告各收到一次 POST，title/kind/severity/message/ts 正确（含对应数字）；history 记录 browser/system/webhook 均 ok。
- 实际：receiver :9254 收到 seq2 daily(14:58:25.598Z,175 bytes)、seq3 weekly(14:58:35.398Z,178B)、seq4 monthly(14:58:40.331Z,177B)，均为 POST /hook JSON：title 用量报告,kind provider-usage:report,severity info,message 含各报告 key 与 token 总量/调用次数。notifier history 三条 kind provider-usage:report 记录 channels browser/system/webhook:report-hook 全 ok，status failStreak0。无真实远端。
- 频率：3/3 报告实际送达
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/reports-inspect.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-setup.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/raw-logs-usage/usage-report-receiver.jsonl

### U-S13 [PASS] 重复生成同周期报告去重（manual generate）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：再次 POST reports/generate {period:daily}（不带 force），对照旧 meta、reports 索引、mock 请求数、receiver 行数。
- 预期：返回已存在/复用同一报告，不新增模型调用、索引或推送。
- 实际：响应 HTTP200 {ok:true,reused:true,meta 同一 daily generatedAt=1797519505304,cycleId=[redacted]}；index 仍3条，mock/请求与receiver hits 未增加（receiver 仍4行含 listen）。
- 频率：1/1
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-generate-daily-latest.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/reports-inspect.json

### U-S14 [PASS] 真实调度 tick 自动补发并推送（合成过期 lastRun）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：通过真实 report-config API 将 daily 改为 enabled=true,time=23:59；仅夹具改 lastRun.daily 为 2026-12-14（模拟漏跑），不重启 host/不手动调 generate，轮询 reports/receiver/mock；完后还原 config 与 lastRun。
- 预期：下一 60s 调度 tick 自动认领到期 daily，生成报告并推送（无需手动 generate/模型必须调用视有无数据）；状态持久化 lastRun。
- 实际：16113ms 后自动出现 daily key2026-12-15：ok=true,noData=true,totalTokens null,durationMs0；lastRun.daily 更新为2026-12-15；receiver 立即新增 seq5 POST /hook(175B) message“daily 2026-12-15…token 总量 无数据，调用 0 次…”。该窗口无合成明细，故 noData 且未调 mock（合理）；config 已还原 daily.enabled=false/time08:00，lastRun.daily 还原2026-12-16。
- 频率：1/1 自动 tick
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-schedule-catchup.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-31-report-schedule-catchup.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/raw-logs-usage/usage-report-receiver.jsonl

### U-S15 [PASS] atomicWrite 私有父目录：首次/覆盖/失败清理/最终 ACL

- 关联 issue：#13
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：直接 import 候选真实 src/shared/ui-config.ts 的 atomicWrite，在新建私有父目录夹具（icacls /inheritance:r 只给当前用户）执行首次创建、覆盖、以已存在目录为目标触发失败，逐步 icacls + PowerShell GetAccessControl 读回 DACL 与目录列表。
- 预期：新文件 DACL protected、单一当前 SID FullControl；覆盖保持；失败抛错且无临时文件残留。
- 实际：首次 privateFirst：protected=true，仅 SID S-1-5-21-…-1001 Allow FullControl inherited=false，内容正确，耗时约59–65ms；覆盖后 protected 同样成立、内容替换；失败报 EPERM(errno -4048,rename) 且目录列表无 *.tmp，目标保持目录。三者均通过。
- 频率：3/3 检查
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/acl13-windows.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/usage/scripts/acl13-windows.mjs

### U-S16 [PASS] atomicWrite 宽松父目录：首次/覆盖/失败清理/最终 ACL

- 关联 issue：#13
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：夹具父目录含 Everyone:(OI)(CI)F 等继承 ACE；对不存在的文件首次写、对预置继承 Everyone 权限的文件覆盖、对目录目标失败；真实 icacls 读回。
- 预期：即使父目录全员可写，atomicWrite 后新文件/覆盖文件都转为 protected 且只当前 SID FullControl；父目录 ACL 不改；失败清理不留临时文件。
- 实际：looseFirst 新文件 protected=true，仅当前 SID FullControl inherited=false；looseOverwrite 证明变换前 preexisting 含 Everyone S-1-1-0 FullControl，之后内容被替换且 ACL protected=true只当前SID，父目录仍保持宽松。looseFailure EPERM，无 *.tmp，目标目录保持。
- 频率：3/3 检查
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/acl13-windows.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/usage/scripts/acl13-windows.mjs

### U-S17 [PASS] Windows ACL 依赖工具不可用/非零退出时 fail-closed

- 关联 issue：#13
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：在 Node 已启动后改写子进程 SystemRoot 指向假根：其 System32 缺 whoami/icacls 或放入伪装工具（复制 whoami.exe 重命名 icacls.exe 使其参数非零退出）；对已有目标调用 atomicWrite。
- 预期：工具缺失/失败时 atomicWrite 拒绝，目标不被破坏、不留临时文件。
- 实际：缺失：whoami.exe spawn ENOENT errno -4058，atomicWrite 立即 reject；目标不存在、无 tmp。非零：icacls 退出 code1，atomicWrite reject（error.code=1）；原有 keep-me.json 内容仍是 old-before-tool-failure，无 *.tmp。注意必须启动后覆写 SystemRoot；启动前改会让 Node crypto 在加载前崩溃（夹具问题，不是产品错误）。
- 频率：2/2 故障模式
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/acl13-windows.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/usage/scripts/acl13-windows.mjs

### U-S18 [PASS] Windows 额外进程/时延开销（对照基准）

- 关联 issue：#13
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：同目录同进程、预热缓存 SID 后，候选 atomicWrite 与 baseline fs.writeFile(tmp,{mode:600})+rename 各跑12次，取时延；源码确认每次 candidate 调 icacls，userSid 进程内缓存（whoami 仅一次）。
- 预期：无硬性阈值；记录实际额外开销与风险（额外进程/延迟）。
- 实际：candidate 12次 30.2–47.9ms，mean37.8/median37.6ms；baseline 12次 1.1–2.4ms，mean1.5/median1.4ms，约慢25x（约+36ms/写），首次含 whoami 约65ms。源码每次 atomicWrite 启动一次 icacls.exe（timeout10s）；未测高负载/大量共享写吞吐。标 WARN 性能风险，不判失败。
- 频率：12/12 + 12/12 计时
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/acl13-windows.json；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/src/shared/ui-config.ts

### U-S19 [FAIL] 契约接受带 Node ESM import 的用户适配器（与文档零 import 冲突）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：构造 u4mock-no-import.mjs，含 import fs from node:fs 及 name u4mock-d，通过真实 UI 添加表单检查并确认；查 adapters/stat/取数。
- 预期：候选文档称用户适配器必须纯 JS 单文件、零 import；检查/添加应拒绝此类文件（至少明确契约一致）。
- 实际：inspect 200 成功并允许确认；add 后 r4mock 自动启用 u4mock-d，stats cached ok=true capsule <span>U-ADAPTER-D 4334 tok</span>。该模块还使用 Node import 运行正常。文档 packages/dsh-provider-usage/docs/adapter-guide.md:7,75,150 明确“零 import、完全自包含/不要写 import”；但 isProviderList/契约只查 version/name/providers 等，无 import/依赖形态检查。候选接受、不是夹具异常；severity medium（适配器本身已有完整 Node 权限，主要影响文档契约/可移植性）。
- 频率：1/1 复现
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-inspect-import.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-d-adapters.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-d-stats.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-07-inspect-import.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-11-inspect-d.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-12-after-add-d.png；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/docs/adapter-guide.md

### U-S20 [FAIL] providers:["__proto__"] 被接受并破坏适配器/统计状态；需手改文件才恢复

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：通过真实 UI 检查并确认添加 u4mock-reserved-provider.mjs（name u4mock-c,providers:["__proto__"]）；接着访问 provider __proto__ 的 stats/history、打开设置并硬刷新；重启 host 复查；最后从临时 user-adapters.json 移除 c 并重启恢复。
- 预期：检查/添加应拒绝保留键/非法 provider id；任何输入不应破坏已正常的 r4mock 状态。
- 实际：inspect 200 通过并可添加，adapters.json host 出现 enabled:true、providers:["__proto__"]，enabled map 不含 __proto__/后续 r4mock 丢失。访问 stats?provider=__proto__ 超时（stats timeout），history adapterName=u4mock-c 且 panel 0 entries。设置适配器页随后报“暂无启用的 provider”“共 0 个”，硬刷新仍空；重启后 c enabled=true 但 r4mock 不在 enabled。把 c 从 user-adapters.json 移除并重启后才恢复 r4mock stats adapterName u4mock-a,cached,capsule A 4340。源码证据：enabled 普通对象赋值 enabled[provider] = name（src/server/registry/registry.ts:295），__proto__ 写入走原型 setter 而非自有成功映射。候选问题，非夹具环境。恢复需手改文件（无 UI 删除）。
- 频率：1/1 复现 + 1/1 手工恢复
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-inspect-reserved.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-c-adapters.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-c-stats.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-proto-probe.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-proto-fresh-reload.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/after-host-restart-probe.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/after-remove-proto-probe.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/user-adapters-after-remove-c.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-20-proto-fresh-adapters-tab.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-23-after-host-restart-adapters-tab.png；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/usage/u-24-after-remove-proto-restored.png；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/src/server/registry/registry.ts

### U-S21 [FAIL] #13 仅 Provider atomicWrite 收紧 ACL；其他真实写入仍继承宽松 DACL

- 关联 issue：#13
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：对本次 usage host 通过真实 UI/API 写下的实际文件，用 icacls 与 PowerShell GetAccessControl 抽查并分类 ACL；再只读审查 Provider aggregate/history/adapter-state、Notifier、MCP 写路径源码（未改候选）。
- 预期：#13 若按“Windows 敏感状态 0600/仅当前用户”的整套写入面：历史/聚合/适配器状态、notifier config/history/status、mcp config/user-state 都应由写入路径限制为仅当前用户，或明确排除范围。
- 实际：11 个已存在 host 产物中仅 4 个 protected 且单当前 SID：provider reports/daily-2026-12-16.html、daily-2026-12-16.meta.json、reports/config.json、user-adapters.json。其余 7 个 inherited、protected=false，出现 BUILTIN\Administrators/SYSTEM/Authenticated Users Modify 等继承 ACE：provider trend/details/2026-12-17.jsonl、adapter-state.json；notifier config.json、status.json、history.jsonl；mcp-manager mcp.json、user-state.json。aggregate 当日文件不存在未测。源码匹配：aggregate/store.ts:80 appendFile; history/history.ts:59 appendFile; registry/user-adapters.ts:418-438 自写 open/write/rename 无 restrict; notifier/shared/file-io.ts:95-102 writeOnce; mcp-manager/shared/file-io.ts:34-50 writeOnce。README 已声明 #13 只覆盖 atomicWrite；因此 atomicWrite 本身 PASS，但对 #13“各写路径”验收为 FAIL/范围缺口（需决策是否扩大 #13 或另开 P1/P2 跟进）。
- 频率：7/11 现有文件未收紧；4/11 protected
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/acl13-windows.json；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/src/server/aggregate/store.ts；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/src/server/history/history.ts；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/src/server/registry/user-adapters.ts；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-notifier/src/server/shared/file-io.ts；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-mcp-manager/src/server/shared/file-io.ts

### U-S22 [BLOCKED] 报告失败重试链端到端未能触发（两份合成失败均被判永久错误）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：改 daily prompt 带 [U_ERR_ONCE] 使本地 mock 首次 HTTP500，force generate；再改 [U_EMPTY_ONCE] 让 mock 首次仅回空 assistant SSE(usage144)，force generate。轮询任务 status、retry-ledger、reports、receiver/mock。
- 预期：可重试的瞬时性失败应进入 retry 调度/attempts>0，按退避重试并在恢复后完成一份且不破坏既有报告。
- 实际：两法都失败为 provider-finish-failed：task failed,retry.attempts=0,maxAttempts5,terminal=true,terminalReason {code:provider-finish-failed,kind:permanent}；ledger 短暂记录 terminal attempts0 后清空，任务未 done，旧 daily 不被覆盖，receiver 仍仅旧3份+调度1份。host 日志 report_attempt status terminal。没有产生被 runner 视为可重试的 error，故未验证 retry/backoff/retry 后交付；不能据此断言产品无重试缺陷。
- 频率：2 合成失败模式 / 0 次进入 retry
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-retry-permanent-500.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/report-retry-empty.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/host-usage.err.log

### U-S23 [NOT TESTED] 从 UI 删除用户适配器（功能/入口缺失）

- 关联 issue：#21
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：在适配器设置中查看每个适配器可用操作，寻找删除/移除入口；尝试通过 API 查找删除端点；最终删除 __proto__ 适配器只能编辑 user-adapters.json 并重启。
- 预期：按 #21 任务卡可经真实 UI 添加、修改、删除；删除不应要求手改状态文件。
- 实际：UI 只有启用/停用开关和添加；无删除按钮、无 delete 路由可用，故“UI 删除→自动刷新”无法测试（NOT TESTED）。实际恢复依赖手改临时 user-adapters.json 后重启；此为功能缺口，非伪造 PASS。
- 频率：0/0 可执行 UI
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-switch-0-before-switch.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/ui-add-c-adapters.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/user-adapters-before-remove-c.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/user-adapters-after-remove-c.json；WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/after-remove-proto-probe.json

### U-S24 [NOT TESTED] 历史/迁移及 MCP、Notifier 写路径未逐一在宽松父目录矩阵实测

- 关联 issue：#13
- 环境：Windows 10 x64 / DSH 0.3.0-rc.3 / Node v26.15.0 / profile verify_rc4_usage / usage@0.2.13 lib sha256 79f2364559c4ccc2092e4253a928164e55da92c586003196a26c87f617d7136c
- 制品 SHA-256：bbfd24b062aa4b841859763b9d049d13b18b2f07efa3a3141e4b3d6302e66980
- 操作：仅做候选源码审查及 usage host 实际文件 ACL 抽查；未另建宽松父目录夹具逐个触发 Provider history/migration rewrite、MCP config/user-state 写、Notifier config/status/history 写。
- 预期：若要宣称 #13 修复覆盖全仓，各写路径都需独立宽松父目录首次/覆盖/失败/最终 ACL 与工具失败验证。
- 实际：未执行本矩阵（NOT TESTED）；但现有 usage host 产生的7个这些路径文件实际已显示 inherited/非 protected，且源码无 restrictWindowsFile，因此 U-S21 足以判当前 #13 全范围 FAIL。未测试并不抵消该实际证据。
- 频率：0/0 矩阵
- 证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/acl13-windows.json；WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4/packages/dsh-provider-usage/docs/adapter-guide.md

## 意外操作事件披露（非候选缺陷）

早先报告 setup 脚本缺 R4_NS/端口约束时连到 lead 旧 host-a（127.0.0.1:8447，隔离 temp/home-a），误写 notifier webhook report-hook→127.0.0.1:9254/hook 与 report-config（r4mock/r4-mock/push、合成 prompts）。未生成报告、未投递 webhook、lead 会话历史未改。已于 14:57:30Z 通过授权 host 恢复：notifier channels 回原 [browser,system]、allowKinds=[]，report-config 回空 provider/model、push=false；notifierMatchesBefore=true、reportConfigMatchesBefore=true。残余：当时两配置文件仍存在且值已等价恢复，notifier revision 改 103799344；无报告任务/投递。已报告 lead 并获确认。证据：
- WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/incident-lead-home-a-accidental-setup.json
- WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/incident-lead-home-a-rollback.json

## 清理

- 仅停本 slot 自有进程：host 40680、Edge 44420、mock 38624、adapterData 49760、receiver 37532；停止前核对命令行，host/browser 用 taskkill /T，自启 node 用 process.kill。
- 端口 9250–9254 全部释放；9250–9289 无监听；存活检查均 false。未停止其他 slot/host，未改共享脚本、候选源码或主仓。
- 清理证据：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/usage/cleanup-usage.json

## 配套

- findings.json：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/usage/findings.json
- report.md：WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/usage/report.md
- 24 scenarios、3 bugs、blocked/notTested/warnings、incident、cleanup、notes、artifact hashes 均在 findings.json 结构化保存。
