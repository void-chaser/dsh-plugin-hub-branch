# 任务46离线结论报告

## 结论

本轮确认并修复了一个工具层时序判据缺陷；完整离线套件独立重跑为 28/28、exit 0。但任务46的验收目标**未完全完成**：remote-connection 的 disabled/enabled 门控对照未做，bridge 正控没有从生产路径生成。因此不得称“离线候选可送主控评审”，也不得据 suite 全绿推断真实 B-2 通过。

## 证据链与归类

### 1. 跨进程时钟

历史 B-2 的 Edge renderer `Date.now()` 比 Node `Date.now()` 快约 6–14 ms；Node 自身 12 步仍单调。原 reader 对跨进程 wall-clock 做严格链式比较，产生 `interaction-timing-inconsistent`。这属于**工具缺陷**，不是历史业务动作倒序的证据。

新副本保留原始时间和来源（Edge renderer / Node Date.now），另外由 Node `process.hrtime.bigint()` 派生 `orderMonotonicMs`，reader 只用同一 Node 单调时钟检查动作与阶段因果，不用固定容差。回归为 69/69：正控使 wall-clock 有偏移但因果链通过；负控验证阶段倒序、阶段窗外动作、重复动作仍拒绝。此结果证明离线 reader 的设计修复，不是对历史真实运行的重判；没有 live Edge/Node 测试。

### 2. 空载 remote-connection

实际生成逻辑写入 `cordis.patch.yml` 时将 `remote-connection` 设为 `disabled: true`（副本 `tools/guest/runtime-driver.mjs`）。已安装 DSH composition reference 说明 disabled row 通常不会挂载所需 config。该证据支持“夹具配置可能导致连接能力未挂载”的假设，但**不能证明官方空载 host 应该启用它**，也不能证明它就是两启告警的原因。任务46要求的 disabled/enabled 纯离线门控成对测试未加入；不得用伪造 `connectionStatus`、页面文本或宿主事件替代。

归类为**证据不足**（夹具配置疑点），不归因为产品问题、不擅自切换 enabled。需主控先确定官方空载预期和可执行的静态/内存装配契约，再补成对测试。

### 3. B-2 bridge / outer isolation evidence

任务45 runtime producer (`wsb-env.py:2118-2206`) 的输出路径没有写 `outer-isolation-evidence.json`；Notifier bridge (`sandbox_to_notifier.cjs:30-35,87-105`) 在 `smoke` 和 `runtime` 都要求该文件并 fail-closed。另一条 R15B 生产路径确实生成 outer evidence。现有 `port42.py` bridge 正控自己写合成 archive JSON，不能满足“生产路径生成真实结构数据”的验收要求。桥接负控逐项 fail-closed 且 27 项通过，但负控通过不能证明正向生产链。

归类为**证据不足／生产链与 bridge 契约不匹配**。现在尚不能判定是 bridge 被用于不适用模式、runtime producer 漏掉必要外层证据，还是 schema 将不同时序/责任混在一起。保留安全检查，不删条件、不跳过 reader、不合成假证据冒充闭环。要继续需明确 mode-specific schema、证据责任和同批身份源后，新增不启动真实宿主的生产路径正控及完整负控。

## 离线验证与阻塞

新副本全套正常策略独立复跑：28 commands、0 failures、scratchRemoved=true、exit 0；`wsb-env selftest` 69/69、bridge/archive专项 9/9、port42控制 exit 0。Node 26.15.0 使用既有受限 `--permission`；Python 3.12.16 用 `-I -B`；PowerShell 7.7.1。运行未启动任何真实业务、宿主、Edge、Sandbox、服务或网络探针。

独立审查发现 runner 原先把 `run-summary.json` / `commands.json` 标为 `r15tools42`、scratch 命名沿用 `r15tools44`。仅在 task46 副本修正 summary/commands schema 和 scratch prefix/allowlist，测试本体未变；修复后再完整复跑 exit 0。最终 runner schema 为 `r15tools46`，scratch=`WORKSPACE/r15tools46-offline-46c7c03a6374` 且记录 scratchRemoved=true。内部 guest-DNS/runprofile-fixture 记录仍使用其各自生产者的旧 schema 名，不是 batch identity。

复制来源 task45 的 25 项 final-tool-hashes 与 27 项 kit manifest 均先核对；新副本 24 项（排除本地 `config.local.json`）逐项对来源计算 SHA-256，只有五个预期文件变化，其中 runner 只改 task46 provenance 标签。R14 tgz 原 SHA-256 保持 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`；未改包。

## 后续边界

旧真实 B-2 保持 FAIL（runId `0995f9d056fc0adb280299dcebe67206`，outer exit 3 / `passed=false` / env reader 1 / bridge 1）；C 保持 0/16。任务45额度不重置。本报告不建议直接进行本机手测；先由主控裁决 bridge 契约并补齐离线正控、补 remote-connection disabled/enabled 的纯离线门控对照，再审核是否另批任何真实测试。本轮未执行也未请求新 Sandbox 实例。
