# DSH Plugin Hub 第四轮独立验收 — Notifier 高价值回归报告

- Slot：notifier（R4_NS=notifier；端口段 9331-9419）
- Run：r4-20261217-221006；日期：2026-12-17（Asia/Shanghai）
- 结论计数：**13 PASS / 1 FAIL / 0 BLOCKED（整场景）/ 4 NOT TESTED**（18 个场景；已执行 14/18 = 77.8%）
- 机器可读：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/notifier/findings.json`；原始证据：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/`；截图：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/`；脚本：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/notifier/scripts/`。

## 0. 结论摘要（完成比例、未测项、最重要发现）

- **#3 并发保存与超时恢复：已执行部分全部 PASS。** 覆盖 409 冲突→加载最新→保留我的修改并覆盖（N-02）；双击仅 1 个 PUT（N-03）；离线失败/草稿保留/重试（N-04）；超时 14296ms 后提示、按钮恢复、草稿保留、重试成功（N-05）；迟到响应→409→加载最新得到服务端真实变更（N-06）；真实 UI 新增 webhook、掩码、草稿 dry-run 不投递（N-07/N-08）。N-05 的 CDP 迟到 PUT 子步骤 BLOCKED（错误原文 `Error: CDP Invalid InterceptionId.`），由 N-06 覆盖同一验证目的。
- **#20 本地测试通知历史自动刷新：FAIL（P3），候选修复无效。** 6/6 专用运行（4 开 webhook、2 关 webhook）页面在 POST 后 9–12s 仍显示「暂无通知记录」；应用自身紧跟 POST 的 history GET 在 117–144ms 返回 n=0，而记录约 779–825ms 才归档。加 3 次慢/错/超时 webhook 支持性运行后，自动显示仍为 0/9。手动刷新后记录出现，API 记录数=1，未观察到重复条目。
- **候选唯一 notifier 改动不足以修复 #20。** 工作树 diff 仅 `packages/dsh-notifier/src/client/index.tsx:1293` 在 sendTest 成功后追加一行 `loadHistory({ value: true });`。该请求发生在异步投递/归档之前；根因与证据见 N-09。没有观察到“已修复并通过验证”的问题。
- **通过的关键回归**：真实本地 webhook 实际请求已见（header 含 x-r4-auth、完成/500/超时三种结果均落记录）；慢响应 3000ms 后成功落 1 条且不阻断 browser/system；SSE `since` 断线补拉不漏不重（raw EventSource，N-13），生产客户端 EventSource 重连补拉 seq13 且重复帧只显示一次横幅（N-14）。
- **未测项（不计入 PASS）**：浏览器系统弹窗、Windows toast、声音三项均未亲自观察；真实业务事件（审批/提问/失败/子代理/多会话/真实回合/跨重启去重）未测。未执行纯单元测试；未使用真实模型 Provider、外网或真实凭据。
- **清理**：只停本 slot 的 host/Edge/webhook；端口 9331/9332/9333 全部关闭，PID 存活检查 false；见 §5 与 cleanup.json。

## 1. 环境、制品、夹具与真实性层级

### E1 环境（所有场景共用；逐场景以 E1 引用）

- Windows；Node v26.15.0；DSH 0.3.0-rc.3（`WORKSPACE/dsh-plugin-hub/research/rc3/node_modules/@deepseek-ai/dsh`，独立 npm，无外网）。
- 预置隔离 profile：`verify_rc4_notifier`；home=`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/home-notifier`；cwd=`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/cwd-notifier`；真实 host `http://127.0.0.1:9331`（报告不含访问 token）。
- 独立 Edge（本 slot 启动）：CDP 9332；无既有用户数据。
- 本地合成 webhook 接收器：`http://127.0.0.1:9333/notifier-webhook`（脚本 `subagents/notifier/scripts/webhook-server.mjs`，控制文件 `temp/state-notifier/webhook-control.json`），模式 ok / slow 3000ms / error 500 / hang；日志 `logs/subagents/notifier/webhook-requests.jsonl`。仅合成数据与合成凭据 `X-R4-Auth`。
- R4_NS=notifier，R4_PORT_MIN=9331，R4_PORT_MAX=9419；显式端口启动。未连接 lead 的 8447/6939/9420 或其它 slot。

### ART1 制品（所有场景共用；逐场景以 ART1 引用）

- 候选：`@wingsky-1/dsh-notifier@0.2.13` tgz SHA-256 `5ea1bc553acd6137a94906f901c352ea0aa33937019ee365d50cbda04af3f5c9`。
- 实际加载 profileDir 的 `node_modules/@wingsky-1/dsh-notifier/lib/index.js` SHA-256 `9853b58b87d4829f006440efa34d6b453fea3ace9fe64c40a054a01b6dff7ca3`，与 BRIEF / slot-environments.json 一致；核对记录 `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/loaded-artifact-hash.txt`。
- 候选源码树（只读）：`WORKSPACE/dsh-plugin-hub/worktrees/rc3-acceptance-r4`。Notifier 只有以下一处未提交 diff（保存于 `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/candidate-notifier-client.diff.txt`）：

```diff
@@ -1290,6 +1290,7 @@ function SettingsCard() {
         if (channelId === undefined) {
           loadStatus({ value: true });
+          loadHistory({ value: true });
           return;
         }
```

未修改候选、共享脚本、WT/main、前轮证据或用户 DSH_HOME；只读检查；输出仅在授权目录与本 slot temp/state。

### 真实性层级（逐场景在“层级”列出）

- **L1 真实 host + 真实候选加载 + 独立 Edge 真实 UI 操作**（主要场景）；事件为本地合成 test 通知（或真实 UI 保存）。
- **L2 页面级合成注入**：N-04 的离线由页面网络层模拟；N-05 的挂起由 CDP Fetch 拦截；N-06 的迟到响应由 fetch wrapper 挂起响应（但 PUT 真实到 host 并真实写入）；N-14 的 onerror 与重复 onmessage 为合成注入。
- **L3 host 协议级脚本**：N-13 以原始页面 EventSource 验证 SSE since 补拉；测试通知由真实 /test 路由生成，但不是生产客户端状态机。
- **L4 纯单测**：未执行。
- 无真实远端模型 / 无本地 mock Provider 会话 / 无外网 / 无真实凭据。

## 2. 结果总览

| ID | 关联 issue | 状态 | 标题 | 频率 |
|---|---|---|---|---|
| N-01 | —（环境与制品基线） | **PASS** | 启动真实 DSH 0.3.0-rc.3 + 独立 Edge，核对已加载 notifier 制品并打开通知中心 | 1/1 |
| N-02 | #3（A 并发冲突） | **PASS** | 双页面并发保存：409 冲突、草稿保留、加载最新、明确覆盖 | 1/1（含两次冲突，加载最新与覆盖两条路径各 1 次） |
| N-03 | #3（B 双击保存） | **PASS** | 双击保存只发出一次 PUT | 1/1 |
| N-04 | #3（C 离线保存与重试） | **PASS** | 离线保存失败提示、按钮恢复、草稿保留，恢复后退避重试成功 | 1/1 |
| N-05 | #3（D 保存超时/草稿保留/重试；迟到写入子步骤 BLOCKED） | **PASS** | PUT 被拦截挂起后的客户端超时恢复与重试 | 超时/草稿/重试 1/1 PASS；迟到写入子步骤 0/1 BLOCKED（CDP 夹具） |
| N-06 | #3（E 迟到响应/冲突恢复） | **PASS** | 页面级 fetch 包装立即写入服务端但 20s 后才返回响应：超时后冲突与加载最新 | 1/1 |
| N-07 | #3（F/任务书 D：新增真实 Webhook 频道） | **PASS** | 真实 UI 新增 Webhook 频道并保存：配置掩码与真实请求认证头 | 1/1 |
| N-08 | R3-09（草稿 dry-run vs 真实投递） | **PASS** | 未落盘 Webhook 草稿的发送测试不泄漏真实请求，并提示先保存 | 1/1 |
| N-09 | #20（R3-03） | **FAIL** | 发送测试通知后通知记录列表不自动刷新：候选新增 loadHistory 一行未生效 | FAIL 6/6 专用（4/4 开 webhook，2/2 关 webhook），含支持性 0/9 自动显示。手动刷新可显示 1 条。 |
| N-10 | 任务书 D（慢本地 webhook + 历史） | **PASS** | 慢 webhook（3000ms）真实到达、成功归档且不阻断其他频道 | 1/1 |
| N-11 | 任务书 D（错误返回 webhook） | **PASS** | webhook 返回 HTTP 500：记录具体失败原因，其他频道仍成功 | 1/1 |
| N-12 | 任务书 D（webhook 超时） | **PASS** | webhook 挂起超过 10s：超时失败落记录，无重试风暴 | 1/1 |
| N-13 | 任务书 D（SSE 首连/断线补拉协议） | **PASS** | SSE since 补拉：不漏不重，fresh 连接不重放旧事件 | 1/1 |
| N-14 | 任务书 D（生产客户端首连/断线重连/去重） | **PASS** | 生产 Notifier 客户端 EventSource 重连补拉 seq13，重复帧不重复提示 | 1/1 |
| N-15 | 任务书 D（浏览器弹窗） | **NOT TESTED** | 浏览器系统弹窗（Notification API）未亲自观察 | 0/0（未测） |
| N-16 | 任务书 D（Windows toast） | **NOT TESTED** | Windows 系统 toast 未观察 | 0/0（未测） |
| N-17 | 任务书 D（声音） | **NOT TESTED** | 浏览器/系统声音与手势解锁未测 | 0/0（未测） |
| N-18 | 任务书 D（事件类型对账） | **NOT TESTED** | 真实业务事件（审批/提问/失败/子代理/多会话/重启去重）未测 | 0/0（未测） |

统计：PASS 13（N-01..N-08、N-10..N-14）；FAIL 1（N-09）；NOT TESTED 4（N-15..N-18）；BLOCKED 整场景 0；另 N-05 有一个 BLOCKED 子步骤。总完成比例：14/18 = 77.8%。

## 3. 逐场景记录

### N-01 [PASS] 启动真实 DSH 0.3.0-rc.3 + 独立 Edge，核对已加载 notifier 制品并打开通知中心

- 关联 issue：—（环境与制品基线）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 Edge UI
- 操作：预先设 R4_NS=notifier、R4_PORT_MIN=9331、R4_PORT_MAX=9419；startHost(notifier,{port:9331})；ensureBrowser(CDP 9332)；读取页面设置版本；对 profile 内 notifier lib/index.js 做 Get-FileHash；完成 onboarding 后打开通知中心。
- 预期：宿主在 127.0.0.1:9331 正常服务；版本显示 0.3.0-rc.3；notifier 已加载件 SHA-256 与 BRIEF 一致；通知中心默认项可读。
- 实际：页面标题 DeepSeek Harness；设置显示 当前版本 0.3.0-rc.3；通知中心可打开（页签 通知事件/通知频道/通知记录）；默认：审批等待 true、向你提问 true、任务完成 true、子任务完成 false、任务出错 true、轮次完成 false、免打扰 false；lib 哈希 9853b58b… 与 BRIEF 一致。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/n01-boot-probe.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/n02-ui-open.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/loaded-artifact-hash.txt`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/host-notifier.log`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n01-boot.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n02-after-onboarding.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n03-settings.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n04-notifier-events.png`

### N-02 [PASS] 双页面并发保存：409 冲突、草稿保留、加载最新、明确覆盖

- 关联 issue：#3（A 并发冲突）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI；两个独立页面共享同一 profile
- 操作：p1 打开通知中心并把 轮次完成 打开→保存，得 rev 462076611（turnEnd=true）。p2 用旧快照尝试保存（旧 rev 3740510018）→出现冲突。p2 点 加载最新 核对勾选；p1 再切换 轮次完成 为关并保存得 rev 3740510018。p2 再次保存见冲突后点 保留我的修改并覆盖。
- 预期：旧快照不得静默覆盖；冲突时保留草稿并提示；加载最新后表单反映服务端；明确覆盖才能写入。
- 实际：两次保存均出现冲突横幅且草稿保留（轮次完成 true、任务出错 true）；点加载最新后勾选项为 {轮次完成:true,任务出错:true,子任务完成:false}，与 rev 462076611 一致；第二次冲突后点 保留我的修改并覆盖 返回 200、rev 1712446009，turnEnd=false、taskError=false、subagent=false，与草稿一致。
- 频率：1/1（含两次冲突，加载最新与覆盖两条路径各 1 次）
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-03-conflict.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-05-p1-saved-turnend.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-06-conflict-banner.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-07-load-latest.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-07b-p1-reloaded.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-08-second-conflict.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-09-after-overwrite.png`

### N-03 [PASS] 双击保存只发出一次 PUT

- 关联 issue：#3（B 双击保存）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI
- 操作：在 通知频道 页面对保存按钮做双击，记录网络请求序列和最终配置。
- 预期：保存中断连点不得产生重复写入；只应有一次 PUT。
- 实际：请求序列 GET,PUT,GET；putCallsOnDoubleClick=1；最终 rev 3740510018、taskError=true。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-04-network.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-10-double-click-saving.png`

### N-04 [PASS] 离线保存失败提示、按钮恢复、草稿保留，恢复后退避重试成功

- 关联 issue：#3（C 离线保存与重试）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI；网络离线由浏览器调试协议合成
- 操作：页面可见时切换 轮次完成 并保存；在页面网络层模拟离线后保存，核对错误文案、按钮状态、草稿与配置；恢复网络后重试保存。
- 预期：显示保存失败；按钮可用；草稿保留；服务端配置不变；重试成功。
- 实际：出现 保存失败：Failed to fetch；保存按钮重新可用；草稿保留；离线期间配置未变；恢复后重试成功（rev 462076611、turnEnd=true，显示已保存）。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-04-network.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-11-save-failed-offline.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-12-retry-saved.png`

### N-05 [PASS] PUT 被拦截挂起后的客户端超时恢复与重试

- 关联 issue：#3（D 保存超时/草稿保留/重试；迟到写入子步骤 BLOCKED）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI；CDP Fetch 拦截挂起 PUT（夹具）
- 操作：用 CDP Fetch interception 挂起 PUT；等客户端超时；尝试 continue 迟到请求；再重试保存并核对最终配置。
- 预期：约 14s 后显示保存超时；保存按钮恢复；草稿保留；重试成功；迟到请求若到达，其服务端结果可解释。
- 实际：timeoutMs=14296，出现 保存超时；按钮可用；草稿保留（切换后的 false）；服务端 rev 仍 462076611；CDP continue 迟到请求报错 Error: CDP Invalid InterceptionId.，未应用到服务端；随后重试成功 rev 3740510018、turnEnd=false、勾选 false。原始 JSON 的 ok:false 来自该子步骤夹具失败，不代表超时/重试失败。
- 频率：超时/草稿/重试 1/1 PASS；迟到写入子步骤 0/1 BLOCKED（CDP 夹具）
- 阻塞子步骤：CDP Fetch continue 迟到 PUT 报 Error: CDP Invalid InterceptionId.；由 N-06 用页面级 fetch 响应挂起覆盖同一目的。
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-05-timeout.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-13-save-timeout.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-14-after-timeout-retry.png`

### N-06 [PASS] 页面级 fetch 包装立即写入服务端但 20s 后才返回响应：超时后冲突与加载最新

- 关联 issue：#3（E 迟到响应/冲突恢复）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI；页面级 fetch wrapper 合成迟到响应（服务端写入是真实 PUT）
- 操作：页面内 fetch wrapper 让 PUT 立即发到真实服务端，但把响应挂起 20s；等待客户端保存超时；再保存观察冲突；点 加载最新 核对最终配置。
- 预期：客户端超时后不会误以为保存成功；服务端晚到的配置变更应触发冲突；加载最新后看到真实最新值。
- 实际：超时提示出现（elapsed 14392ms）；超时期间服务端已应用 turnEnd=true、rev 462076611；重试得到 409 冲突；点 加载最新 后提示含 已加载最新配置，rev 462076611、turnEnd=true、checkbox=true。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-06-late-response.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-16-late-timeout.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-17-late-retry-conflict.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-18-late-after-load-latest.png`

### N-07 [PASS] 真实 UI 新增 Webhook 频道并保存：配置掩码与真实请求认证头

- 关联 issue：#3（F/任务书 D：新增真实 Webhook 频道）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI；本地合成 webhook 接收器（实际 HTTP）
- 操作：通知中心→通知频道→添加 Webhook；显示名称 R4 本地接收器；URL http://127.0.0.1:9333/notifier-webhook；认证 header，headerName=X-R4-Auth，合成 header 值；timeoutSec=10；保存频道并 GET 配置；之后真实发送测试，检查本地接收器日志。
- 预期：频道保存启用；GET 配置不回显明文；真实测试请求到达本地接收器且带请求头。
- 实际：保存后 rev 1271318418，browser/system/webhook-1 均 enabled；GET 配置 secretPlaintextLeakedInGetConfig=false；保存前/草稿测试 0 个新接收请求，真实发送后 webhook-requests.jsonl 首条到达 headerNames 含 x-r4-auth 且 syntheticAuthHeaderPresent=true。
- 频率：1/1
- 备注：原始 JSON ok:false 是脚本对草稿发送的旧断言；草稿行为归 N-08，真实发送与保存均符合预期。
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-07-webhook-add.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/webhook-requests.jsonl`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-21-webhook-draft-filled.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-22-webhook-saved.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-24-notifier-history.png`

### N-08 [PASS] 未落盘 Webhook 草稿的发送测试不泄漏真实请求，并提示先保存

- 关联 issue：R3-09（草稿 dry-run vs 真实投递）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 UI；本地合成 webhook 接收器
- 操作：在 Webhook 频道草稿尚未保存的状态点击其卡片 发送测试；核对接收器新请求数、历史记录数及 UI 提示。
- 预期：草稿测试不落盘、不向 loopback 真实投递；UI 明确说明是草稿并提示保存。
- 实际：UI 横幅为 草稿测试·未落盘webhook:webhook-1 · 投递失败：Webhook 请求失败（网络或超时）｜回环地址（127.0.0.0/8）去保存放弃草稿；接收器 newWebhookRequests=0；historyRecords=0。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-07-webhook-add.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-23-after-send-test.png`

### N-09 [FAIL] 发送测试通知后通知记录列表不自动刷新：候选新增 loadHistory 一行未生效

- 关联 issue：#20（R3-03）
- 状态：FAIL
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实 UI 实际点击发送；合成测试通知由真实 /test 路由产生；本地 webhook 实际接收
- 操作：打开通知中心→通知记录；DELETE /api/dsh-notifier/history 清空后点刷新确认 暂无通知记录；点击 发送测试通知；用 fetch wrapper 记录页面自身请求时间，每 ~100ms 轮询页面和 API 直到记录出现（≤9–12s）；随后点 刷新。共 6 次专用运行（4 次 webhook 开启，2 次 UI 关闭 webhook），另 3 次慢/错/超时 webhook 作为支持性复现。
- 预期：测试通知的投递记录应在不点刷新的情况下自动出现，且每次发送只出现一条（候选说明在 POST 成功后追加 loadHistory）。
- 实际：6/6 专用运行自动刷新失败：页面整段（9–12s）保持 暂无通知记录。应用自身 POST /test 完成后立即 GET /api/dsh-notifier/history，时间 117–144ms，返回 n=0；API 轮询在 779–825ms 才见 records=1（慢 webhook 时为 3157ms、超时 10203ms）。手动点 刷新 后记录出现（DSH：测试通知；channels 状态按期望），API 轮询计数=1，未见重复。支持性 3 次也全部 auto=false。总 auto 0/9；6/6 专用 FAIL。
- 频率：FAIL 6/6 专用（4/4 开 webhook，2/2 关 webhook），含支持性 0/9 自动显示。手动刷新可显示 1 条。
- 严重级别：P3
- 最小复现：
  - 1) 打开通知中心→通知记录，清空后刷新确认 暂无通知记录。
  - 2) 点击 发送测试通知；不要点 刷新。
  - 3) 等 ≥12s：页面仍 暂无通知记录；期间 GET /api/dsh-notifier/history 已有 records=1。
  - 4) 点 刷新：DSH：测试通知 记录出现。
- 根因证据：
  - packages/dsh-notifier/src/server/api/impl/probe/index.ts:135-139：/test 路由调用 pipeline.submit(...) 后立即 sendJson(res,200,{ok:true,sseConnections:...})，不等待投递/归档。
  - packages/dsh-notifier/src/server/pipeline/impl/service/index.ts:73-80 与 :102-119：submit 走 void this.send(...)；send 等 dispatcher.dispatch 完成后才 archive(stores, request, ts, {channels: deliveries})，记录才会进入 history。
  - packages/dsh-notifier/src/client/index.tsx:1291-1294（候选唯一 notifier 改动）：POST 成功后只立即 loadHistory({value:true}) 一次，实测该次 GET 早于 archive，结果 n=0；之后没有轮询/推送再刷新。
- 候选 vs 环境/夹具：候选侧修复不完整（唯一 notifier 变更即在 sendTest 成功后追加一行 loadHistory）；不是环境或夹具：记录确实生成，手动刷新可见，开关 webhook 与慢/错/超时均复现。
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-08-realtest-history.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-09-realtest-repeat.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-10-nowebhook-realtest.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-11-slow-webhook.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-12-error-webhook.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-13-timeout-webhook.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/candidate-notifier-client.diff.txt`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/webhook-requests.jsonl`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-31-realtest-auto-refresh.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-32-realtest-repeat-1.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-32-realtest-repeat-2.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-32-realtest-repeat-3.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-33-history-after-manual-refresh.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-34-nowebhook-realtest-1.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-34-nowebhook-realtest-2.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-35-slow-webhook-auto.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-36-error-webhook-auto.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-37-timeout-webhook-auto.png`

### N-10 [PASS] 慢 webhook（3000ms）真实到达、成功归档且不阻断其他频道

- 关联 issue：任务书 D（慢本地 webhook + 历史）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 UI 实际发送 → 真实 host 投递 → 本地合成接收器（慢响应由夹具控制）
- 操作：本地接收器设 slow、delayMs=3000；点击 发送测试通知；等待并轮询 history 与接收器日志；核对记录、频道状态，并观察是否自动刷新。
- 预期：实际 POST 到达，约 3s 后 200；history 生成一条含各频道 ok 的记录；浏览器/系统频道不受阻；UI 自动刷新（另属 #20）。
- 实际：POST /test 74–133ms；接收器 arrival at 1797518975227，responded at 1797518978243 status 200 elapsedMs=3016，1 次到达；history GET 134–142ms n=0；apiCount=1 at 3157ms；record channels: browser ok, system ok, webhook:webhook-1 ok；status webhook lastStatus=ok failStreak=0；自动 UI=false，手动刷新后可见。
- 频率：1/1
- 备注：自动刷新 false 计入 N-09/#20 的同一缺陷；慢投递本身 PASS。
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-11-slow-webhook.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/webhook-requests.jsonl`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-35-slow-webhook-auto.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-35-slow-webhook-after-refresh.png`

### N-11 [PASS] webhook 返回 HTTP 500：记录具体失败原因，其他频道仍成功

- 关联 issue：任务书 D（错误返回 webhook）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 UI 实际发送 → 真实 host → 本地合成接收器返回 500
- 操作：接收器改 error 模式，返回 HTTP 500 body {"ok":false,"error":"synthetic-r4-failure"}；点击 发送测试通知；读取 history 与频道状态。
- 预期：记录 webhook 失败及 HTTP 状态/原始正文；browser/system 独立成功；不伪造成功、不阻断其他频道。
- 实际：POST 76–116ms；history 117–122ms n=0；apiCount=1 at 787ms；到达 id=6；record: browser ok, system ok, webhook:webhook-1 failed，reason={code:reasonWebhookHttp,params:{status:500},detail:'{"ok":false,"error":"synthetic-r4-failure"}'}；status webhook lastStatus=failed failStreak=1。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-12-error-webhook.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/webhook-requests.jsonl`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-36-error-webhook-auto.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-36-error-webhook-after-refresh.png`

### N-12 [PASS] webhook 挂起超过 10s：超时失败落记录，无重试风暴

- 关联 issue：任务书 D（webhook 超时）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 UI 实际发送 → 真实 host → 本地合成接收器挂起
- 操作：接收器改 hang 模式（不响应），timeoutSec 默认 10；点击 发送测试通知；等约 10s 查 history、频道状态与到达数。
- 预期：约 10s 后 webhook 失败、原因为超时；其他频道成功；只投递一次，不自动重试。
- 实际：POST 74–120ms；history 121–126ms n=0；apiCount=1 at 10203ms；到达 id=7 且无 responded；record: browser ok, system ok, webhook:webhook-1 failed，reason={code:reasonWebhookRequestFailed,detail:"The operation was aborted due to timeout"}；status webhook lastStatus=failed failStreak=2；仅 1 次到达、无重试。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-13-timeout-webhook.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/webhook-requests.jsonl`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-37-timeout-webhook-auto.png`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-37-timeout-webhook-after-refresh.png`

### N-13 [PASS] SSE since 补拉：不漏不重，fresh 连接不重放旧事件

- 关联 issue：任务书 D（SSE 首连/断线补拉协议）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host SSE 路由 + 页面内原始 EventSource（脚本合成控制）；测试通知由真实 /test 产生；非生产客户端状态机
- 操作：页面内 raw EventSource 连 /api/dsh-notifier/events；收 hello；POST /test 得 seq10；关闭后在断线期再 POST /test（seq11）；用 ?since=10 重连；另开不带 since 的新连接。
- 预期：hello 携带 seq/covered；since 重连仅补 >since 的通知恰好一次；fresh 连接不重放历史。
- 实际：fresh hello {type:hello,seq:9,covered:true}；连接中 POST 得 1 个 notify seq10；断线期 POST 生成 seq11；?since=10 重连得 hello {seq:11,covered:true} 后恰好 1 个 notify seq11，无 seq≤10 重放；独立不带 since 连接 hello seq11、0 个 notify。
- 频率：1/1
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-14-sse-replay.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-38-sse-replay.png`

### N-14 [PASS] 生产 Notifier 客户端 EventSource 重连补拉 seq13，重复帧不重复提示

- 关联 issue：任务书 D（生产客户端首连/断线重连/去重）
- 状态：PASS
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：真实 host + 真实加载的 notifier 客户端；CDP 注入 EventSource 包装与合成 onerror/重复 onmessage
- 操作：CDP addScriptToEvaluateOnNewDocument 包装 window.EventSource 记录 URL/帧，MutationObserver 记录 .dn-banner；reload 页面；读取首连 hello；触发 es.onerror 两次并等待重连；断线期 POST /test；重连后核对帧；再把同一 seq13 notify 原始帧重复注入 onmessage，比较横幅数。
- 预期：首连 hello；错误后重连带 ?since=lastSeq；补拉得到断线期通知且仅一次；重复帧被客户端去重；UI 有且只有一个提示。
- 实际：初始 /api/dsh-notifier/events hello seq=12 covered=true；第一次 onerror 后立即重连 /api/dsh-notifier/events?since=12，hello seq12；第二次 onerror 后 3712ms 重连（受 5000ms 节流）且带 since=12；断线期 POST /test 200（51ms）产生 seq13；重连 URL 带 since=12，hello seq13 covered=true，恰 1 个 notify seq13（title DSH：测试通知）；.dn-banner 数=1（🔔 DSH：测试通知 通知链路工作正常…）；手工再次 onmessage(seq13) 后横幅仍为 1。
- 频率：1/1
- 备注：onerror 与重复帧为合成注入，非真实断网/外部事件；覆盖测试通知的 SSE 首连、断线补拉与内存内去重，不能代替真实业务事件与重启去重。
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-15-client-sse-reconnect.json`
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/n-39-client-sse-reconnect.png`

### N-15 [NOT TESTED] 浏览器系统弹窗（Notification API）未亲自观察

- 关联 issue：任务书 D（浏览器弹窗）
- 状态：NOT TESTED
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：探针显示 headless Edge 的 Notification.permission=default、visibilityState=visible；未触发/观察系统弹窗
- 操作：仅探针读取 Notification.permission 和 visibilityState；未做授予权限后的真实弹窗观察。
- 预期：在可用的浏览器通知许可下，事件触发真实页面外弹窗。
- 实际：未观察到真实系统弹窗。页内 .dn-banner 在 N-14 中出现（不是系统弹窗）。
- 频率：0/0（未测）
- 备注：探针输出当时显示为临时 stdout，未落原始 JSON；不据此声称 PASS。
- 证据（绝对路径）：
  - `WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/notifier/scripts/_probe-page.mjs`

### N-16 [NOT TESTED] Windows 系统 toast 未观察

- 关联 issue：任务书 D（Windows toast）
- 状态：NOT TESTED
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：无真实 Windows 通知弹窗观察/GUI 录屏
- 操作：未执行可观察的系统 toast 测试。
- 预期：系统渠道触发可见 Windows toast，正文与来源正确。
- 实际：未测，不能由 history 中 system:ok 推断 toast 可见。
- 频率：0/0（未测）
- 证据（绝对路径）：

### N-17 [NOT TESTED] 浏览器/系统声音与手势解锁未测

- 关联 issue：任务书 D（声音）
- 状态：NOT TESTED
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：无音频采集或可听设备观察
- 操作：未执行发声测试或播放次数/节流观察。
- 预期：相应事件触发预期音色且遵守节流/手势解锁。
- 实际：未测，未对音频输出下任何结论。
- 频率：0/0（未测）
- 证据（绝对路径）：

### N-18 [NOT TESTED] 真实业务事件（审批/提问/失败/子代理/多会话/重启去重）未测

- 关联 issue：任务书 D（事件类型对账）
- 状态：NOT TESTED
- 环境/制品：§1 E1 / ART1（notifier 0.2.13 tgz 5ea1…；实际加载 lib 9853…；完整哈希见 §1）
- 层级：未启用本地 mock Provider，也未产生真实会话事件；仅用 /test 测试通知做了 SSE 协议与去重
- 操作：未执行真实审批等待、向你提问、任务出错、子代理、多会话或跨重启的 one-event-one-notify 对账。
- 预期：每种真实宿主事件只通知一次、无漏通知；重连/重启去重与 seq 演进正确。
- 实际：未测；N-13/N-14 仅覆盖测试通知的 SSE 首连、断线补拉、重复 seq 去重与一次重连。真实事件、不同 kind、跨重启持久化 seq 重置/去重、多会话并发归属均未验证。
- 频率：0/0（未测）
- 证据（绝对路径）：

## 4. 缺陷登记与根因摘要

### F-R4-NOTIFIER-01 / issue #20 (R3-03) — 发送测试通知后通知记录不自动刷新；候选新增的一行 loadHistory 无效

- 严重级别：P3；状态：FAIL
- 摘要：真实 UI 发送测试后页面自身立即 GET history 在 117–144ms 返回 n=0，记录在投递完成后（约 779–825ms；慢/超时更晚）才归档；UI 在 9–12s 轮询期间保持 暂无通知记录，点刷新才出现。含支持性运行自动刷新 0/9，明确专用用例失败 6/6。
- 根因：POST /test 立即 200（不等异步 send/dispatch/archive）；客户端候选只在 POST 返回后追加一次 loadHistory，恰在 archive 之前。
- 归因：候选侧修复不完整，不是环境/夹具问题。
- 已修复未验证：无；候选仅附带一行 loadHistory，实测未修复。
- 证据：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-08-realtest-history.json`、`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-09-realtest-repeat.json`、`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-10-nowebhook-realtest.json`、`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-11-slow-webhook.json`、`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-12-error-webhook.json`、`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-13-timeout-webhook.json`、`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/candidate-notifier-client.diff.txt`

最小复现（#20）：清空通知记录并刷新确认「暂无通知记录」→ 点击「发送测试通知」→ 不点刷新等 ≥12s，页面仍「暂无通知记录」→ 此时 API `/api/dsh-notifier/history` 已有 1 条记录（含 channels 状态）→ 手动点「刷新」出现 1 条「DSH：测试通知」。6/6 专用复现，含关闭 webhook 的 2 次。

修复方向建议（未改代码、不作为已验证结论）：让 /test 响应等待投递/归档，或在归档完成后推送/短轮询；仅加一次立即可得的 loadHistory 不够。

## 5. 清理情况

- 清理脚本：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/notifier/scripts/29-cleanup.mjs`；结果：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/cleanup.json`（ok=true）。
- 开始前：host PID 17648（9331）、Edge 主 PID 20116（9332）、webhook PID 16140（9333）在三端口 LISTENING。
- `stopHost("notifier")` 返回 exit 0；taskkill 输出确认终止 host 子进程 PID 20644、42888、30356 与 host 17648；`stopBrowser()` 已调用；webhook 按精确 PID 16140 taskkill exit 0。
- 结束后端口 9331/9332/9333 均 false；aliveAfter 16140/17648/20116 均 false；portsFree=true。finishedAt 2026-12-17T14:53:57.451Z。
- 只停止自己启动并记录的 PID/helper；未停 lead/其他 slot，未按进程名批量杀；未删除证据。

## 6. 未测项、限制与不计入 PASS 的内容

- N-15 浏览器系统弹窗：仅探针看到 `Notification.permission=default`、`visibilityState=visible`（headless Edge）；未观察系统弹窗，未据此判 PASS。N-14 的页内 `.dn-banner` 不是浏览器系统弹窗。
- N-16 Windows toast、N-17 声音/手势解锁：未亲自观察；历史记录中 `system:ok` 不能推断 toast 可见或声音播放。
- N-18 真实业务事件（审批等待/向你提问/任务出错/子代理/多会话/真实回合）与跨重启去重未测；N-13/N-14 只覆盖测试通知和合成 onerror/重复帧的内存去重。
- N-05 CDP 迟到 PUT 子步骤 BLOCKED（`Error: CDP Invalid InterceptionId.`）；N-06 用页面级 fetch 响应挂起覆盖。
- 未执行任何纯单元测试（本轮为真实 UI 回归；不继承前轮 PASS）。未建本地 mock Provider、未生成真实会话。
- 未验证的安全相关仅限：GET 配置不含 headerValue 明文（secretPlaintextLeakedInGetConfig=false）；不做“无其他泄漏面”的总括结论。

## 7. 证据索引

- 机器可读结果：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/notifier/findings.json`（含 18 场景、bug、blockedSubsteps、cleanup、realism）。
- 环境/启动：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/n01-boot-probe.json`、`n02-ui-open.json`、`n10-restore.json`、`host-notifier.log`、`loaded-artifact-hash.txt`、`candidate-notifier-client.diff.txt`。
- 场景原始 JSON：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/notifier-03-conflict.json` 至 `notifier-15-client-sse-reconnect.json`。
- webhook 原件：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/webhook-requests.jsonl`（arrival 与 responded 成对事件，含 headerNames、syntheticAuthHeaderPresent、响应耗时）；清理：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/notifier/cleanup.json`。
- 截图目录：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/screenshots/notifier/`（n01–n04 环境、n-05–n-18 #3、n-21–n-24 webhook 草稿/保存、n-31–n-39 真实发送/自动刷新/webhook/SSE；各场景证据列表已列绝对路径）。
- 脚本：`WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/subagents/notifier/scripts/`（共享 helper 副本 `lib/ui.mjs`、`lib/flows.mjs`，webhook-server.mjs，01/02/09–13/20–29 等运行脚本，_probe-page.mjs，_scenario-template.mjs）。

—— 完 ——
