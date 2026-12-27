# 固定与新增反例矩阵

状态含义：`PASS` 仅表示给定离线 reader/fixture 在本次测试中按预期接受或拒绝，不代表真实宿主已测。

| 类别 | 正控 / 输入 | 负控 / 变异 | 离线结果 | 独立复判 / 限制 |
|---|---|---|---|---|
| Settings 时间 | 正常阶段因果链，renderer 与 Node wall-clock 偏移 | wall-clock 偏移保留原始值但不破坏 Node monotonic 顺序 | PASS；69/69 selftest | 使用合成 archive；未真实启动 Edge |
| Settings 阶段 | 按 before/open/after 与动作序号的真实预期顺序 | 阶段倒序；动作落在阶段观察窗外 | PASS；对应负例 fail-closed | 新 reader 仍保留 stage/action 强顺序断言 |
| Settings 重复动作 | 每步唯一、编号连续 | 重复 action / 序号不匹配 | PASS；对应负例拒绝 | 不是删断言或固定容差 |
| Runtime archive reader | 既有 9 个 archive roundtrip 正向/反向情况 | 缺失、越界或绑定失效的历史 archive 结构 | PASS；9/9 | 只证明 archive reader fixture |
| Bridge 同批正控 | port42 synthetic archive | 不适用 | 28-control 汇总中存在正向结果 | **未满足任务要求**：正控由 `port42.py` 手工构造 `outer-isolation-evidence.json`，不是 production producer 输出；不能作为 bridge 生产链 PASS |
| Bridge fail-closed | 合成同批 bridge 输入 | runId/challenge/mode、阶段/时间、process/PID/exit、cleanup、外层证据、XML hash 等缺失或篡改 | 27 negatives matched | negative coverage 通过，但不补足生产路径正控 |
| remote-connection门控 | 无 | disabled/enabled 成对门控影响 | **未执行** | patch 实际 disabled；DSH composition reference 说明 disabled 通常不挂载，但官方空载期望未知。没有权威契约，不改值、不伪造连接状态 |
| 旧真实 B-2 | 不适用 | `runId=0995f9d056fc0adb280299dcebe67206` 原始 FAIL | 保持原判 | 外层 exit 3、env reader 1、bridge 1；截图/清场成功不覆盖失败 |
| C 业务矩阵 | 不适用 | 16 项均未运行 | 0/16 未测 | 没有真实业务、模型、通知或外投测试 |
