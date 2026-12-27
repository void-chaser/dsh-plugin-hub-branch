# STATUS — 任务 44 (`r15-tools44-20261224-005957`)

- 更新时间：2026-12-24 01:12 (+08:00)
- 授权范围：A + B + C + G（用户明确直接授权）
- 宿主策略：DSH `0.3.0-rc.5` 暂按 `0.3.0-rc.4` 兼容；实际验收目标精确为 `0.3.0-rc.5`
- 预算与额度：
  - 局部补修复测：2 / 4 轮已用
  - 计划沙盒实例：smoke (1/1 已运行，待退出确认清理)、runtime (0/1)、C/R15B (0/1)
  - 额外沙盒复测额度：0 / 2 已用
- 已完成：
  - Step 1：全部固定锚点、R14 87/87、冻结包 172 成员及双 lib、补丁检查通过。
  - Step 2 (G)：本地索引 `R15-PRE-RC5-T43` 完成；GitHub `#8` 评论 `8001277870` 单次发布并回读 `exactMatch=true`。
  - Step 3：rc.5 影响核查完成（仅 `app.asar` +162,798 B，1892 件 0 缺失，`runProfile/shutdown` 形状一致，18 核心包均为 `0.3.0-rc.5`）。
  - Step 4–8 (A)：P0-1/P0-2/P1-1/P1-2 全完成；`run-offline.ps1` **27/27 PASS**（exit 0, failures=0, scratchRemoved=True）；新 kit `MANIFEST.sha256` = `e0cc74d432f9734832d3f6d5b1d8f599034126901585211cc96f083eba1987b3`；rc.5 实装白名单 dry-run 1892/402，`REASONS=[]`、`LOG_LEAKS=[]`。
  - Step 9 (B-1 smoke)：来宾全过（`verify.ok=true`，31.5s），真实同批 P0-2 桥接 `BRIDGE_EXIT=0`；外层因 `WindowsSandboxRemoteSession`（PID 25612，runId `de659afb2c7ed8e4314593f399d80927`）停留退出确认弹窗 exit 3（verify exit 1 仅因清理未完成）。
- 当前暂停点：等待用户关闭 Windows Sandbox 退出提示窗（PID 25612，禁止强杀）。
- 恢复后第一条命令：
  1. 确认 `Get-Process -Name "WindowsSandbox*"` 为空
  2. `python3.12 -I -B -X utf8 tools/wsb-env.py cleanup WORKSPACE/R15WSB44-wjr1bn35 --run-id de659afb2c7ed8e4314593f399d80927`
  3. 记录有人值守退出确认 `cleanup-confirmed.json`
  4. 启动 B-2：`python3.12 -I -B -X utf8 tools/wsb-env.py runtime --archive runs/runtime-20261224-01 --prev-sentinel-id de659afb2c7ed8e4314593f399d80927`
  5. B-2 通过后启动 C：`python3.12 -I -B -X utf8 tools/r15b-sandbox.py run --archive runs/r15b-20261224-01 --authorize-r15b`
