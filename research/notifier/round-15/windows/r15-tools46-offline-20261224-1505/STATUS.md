# 任务 46｜R15 任务 44 续接：离线诊断状态

- 批次：`r15-tools46-offline-20261224-1505`
- 状态：**离线诊断部分完成；不满足“离线候选可送主控评审”条件**。
- 来源：任务45批次 `r15-tools44-closure-20261224-1306`，复制至新目录；仅复制 24 个受审工具清单项，未复制 `config.local.json`。来源 `evidence/final-tool-hashes.txt` SHA-256 `201573d2fbec76af244ae18263832ce09e52c5d085a1162dfdad7b621a3407a1`，逐项验证 25/25；原 kit 清单 27/27，SHA-256 `751cde94382bebc22e074cab8c2784732a7b462151fe7ee6d627d4303b041248`。R14 冻结包 SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，未改。
- 新副本清单复核：24/24 文件存在且哈希可复算；与来源仅五个文件不同：`tools/wsb-env.py`、`tools/guest/runtime-driver.mjs`、`tools/offline/port42.py`、`tools/offline/b2_archive_roundtrip_test.py`、`tools/offline/run-offline.ps1`。kit 清单仍 27/27，SHA-256 与来源一致。详细哈希见 `evidence/final-tool-hashes.txt` 与 `evidence/tool-diff-summary.json`。

## 三项结论

1. **时钟：工具缺陷（离线修正并通过本地回归；未做真实链路验证）。** 原 reader 把 Edge `Date.now()` 与 Node `Date.now()` 跨进程严格比较，历史观测快 6–14 ms。副本改为保留原始 wall-clock 字段和来源，同时以 Node `process.hrtime.bigint()` 派生单进程单调顺序字段校验阶段因果。69/69 selftest 通过；正控覆盖墙钟偏差，负控覆盖阶段倒序、阶段窗外动作和重复动作。没有固定容差放宽、排序或删除断言。限制：本轮没有 live Edge/Node 运行，不能宣称真实链路已实证。
2. **空载连接：证据不足（夹具配置值得优先核查；不归因为产品问题）。** 生成的 patch 明确将 `remote-connection` 标为 disabled；已安装 DSH composition reference 说明 disabled row 通常不挂载。现有材料未权威说明官方空载宿主是否应该启用该 bundle，也没有在本轮新增 disabled/enabled 对门控的离线成对测试。未改配置、未伪造连接状态或事件。需后续以不启动宿主的纯配置/装配契约测试补齐；在此之前连接告警成因未决。
3. **B-2 bridge：证据契约/生产链不匹配，责任归属证据不足。** `wsb-env.py` runtime producer 生成 host/meta/config 等材料，但源码没有生成 `outer-isolation-evidence.json`；Notifier bridge 对 smoke/runtime 均要求该文件并 fail-closed。R15B 生产路径则另有生成 outer evidence 的代码。现有 bridge 正控由 `port42.py` 手工写入合成 archive，不是生产路径正控；27 个负控通过不能弥补该缺口。没有删安全检查、没有全局跳过 reader。要判定遗漏在 producer、bridge mode 适用性或 schema 设计，需先由主控裁决契约，再补生产路径可离线执行的正控与逐项负控。

## 验证结果

- `python3.12.exe -I -B tools/wsb-env.py selftest`：exit 0，69/69。
- `python3.12.exe -I -B tools/offline/b2_archive_roundtrip_test.py`：exit 0，9/9。
- `python3.12.exe -I -B tools/offline/port42.py`：exit 0；producer/archive控制及桥接负例通过，但桥接正控为合成 fixture，不能作生产路径闭环证据。
- 正常 PowerShell 策略下 Node 26 / Python 离线整套：独立复跑 exit 0，28 commands、0 failures、scratchRemoved=true。PowerShell 7.7.1、Node 26.15.0 restricted `--permission`、Python 3.12.16 `-I -B`。详见 `evidence/offline-command-ledger.md` 和 runner summary。
- 工具副本 24/24、kit manifest 27/27复核通过；发现 runner provenance 标签沿用 `r15tools42` / `r15tools44` 后，只在 task46 副本修正 `run-offline.ps1` 的 summary/commands schema 与 scratch prefix/allowlist，保留测试本体。修复后完整套件再次独立复跑 exit 0，runner summary/commands 使用 `r15tools46`，scratch 实际落在 `WORKSPACE/r15tools46-offline-46c7c03a6374` 并记录移除成功。内部 guest-DNS/runprofile 子记录的旧 schema 是各自 producer 版本，不是 runner batch ID。

## 保留的历史失败与边界

- 任务45 B-2 真实结果仍为 **FAIL**：`runId=0995f9d056fc0adb280299dcebe67206`，外层 exit 3、`passed=false`，环境 reader 与 bridge 各 exit 1。后续截图完整、退出确认和清场成功均不覆盖原失败。
- C 仍为 0/16 未测；任务45额度不重置。本轮未启动 Windows Sandbox、真实 DSH、Edge、安装器、服务、网络探针或业务；未访问 profile/凭据/旧临时目录；未改产品、R14、正式测试或 main；未提交/推送/发布/评论/关闭 #20。
- 不建议本机手测来替代尚缺的离线契约测试。阶段交回主控后停止；后续真实 B-2/C 必须另行审核、授权和独立额度。

## 交付索引

- 结论报告：`offline-diagnostic-report.md`
- 工具差异和冻结哈希：`evidence/tool-diff-summary.json`、`evidence/final-tool-hashes.txt`
- 命令及 exit code：`evidence/offline-command-ledger.md`
- 固定/新增反例和未满足项：`evidence/negative-matrix.md`
- 原任务45输入与结果保持不变。
