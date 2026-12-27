# R15-Tools 40.1 修复报告（任务 41）

日期：2026-12-23  
交付副本：[r15-tools41-20261223-193850](./)  
只读基准：`research/notifier/round-15/windows/r15-tools-20261223-161819`

## 结论

两条工具线的剩余缺陷已在新副本中补修，并完成共用数据的离线联测与历史回放适配。统一入口 `pwsh -NoProfile -File offline/run-offline.ps1` 实际运行 **PASS**：22 条子命令全部达到预期退出码，`failures=[]`，外置合成临时目录在通过后已清理。此处“通过”仅指方案 A 的离线自检与接口一致性，**不是** Windows Sandbox、Notifier 真机业务验收或发布结论，仍待主控独立审核。

## 沙盒运行工具

- `wsb-env.py`：将纯离线 `selftest` / `verify` 在加载运行配置和宿主盘点前分派，归档复判不因无 `config.local.json` 提前失败；保留原安全限制。`verify` 对启动器退出码要求真正的整数 `0`，缺失、`null`、字符串 `"0"`、布尔 `false`、非零及自动清理证据不足分别按原因拒绝；对初始/最终 `.NET` DNS 记录失活给出阶段原因。运行时 Node 版本接受至多一个前缀 `v` 并做完整 SemVer 等值校验，其余组件保留严格等值；投放清单的预期摘要参与实际校验，缺件、多件、越界、摘要或尺寸错误在发射前拒绝。新增脱敏 [config.template.json](config.template.json)，只含占位、插件禁用与未授权，不含本机配置；未创建本地运行配置。
- `guest/bootstrap.ps1`、`guest/probe-lib.ps1`：引导投放按清单准确绑定已校验的 `runtime-driver.mjs`，不取末件，并强制 `runtime-safety.mjs` 同目录。参数构造收拢为真实入口与离线检查共用逻辑；严格模式下解析路径、带空格路径、空的可选参数、颠倒的清单顺序和命名角色，参数位置、引号、尾反斜杠及依赖错误在启动前拒绝。本轮未真实启动来宾进程。
- `guest/runtime-driver.mjs`、`guest/runtime-safety.mjs`：保持官方释放回执、循环回环/隔离门与计数证据约束，补足无法证明已释放时不二启的拒绝路径；仅以纯合成报告验证原因映射。

## Notifier 验收工具

- 本轮改动 `notifier/kit/lib/cdp.cjs`、`lib/isolation-dns-policy.cjs`、`lib/live-isolation-probe.cjs`、`lib/orchestrator.cjs`、`selftest/run-selftest.cjs`；`lib/webhook-lifecycle.cjs` 及其他 kit 文件未改，只随清单复核。重算 [kit/MANIFEST.sha256](notifier/kit/MANIFEST.sha256)：最终 **27 项全部匹配**，清单自摘要 `6728ad4c68bc11d5d1e15778ade800db0714194f13305c57a9fda519f1f60909`。R14 归档 `wingsky-1-dsh-notifier-0.2.13.tgz` 字节未改，只读校验通过：`d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，413808 字节，172 成员；未安装、未执行该归档中的插件。
- DNS 隔离合规检查区分实证三地址、来源冲突、接口归属、回读失败与仅声明可达；空 DNS 相关的拒绝分支以共享合成样本与真实 Python 入口双向复判。探针脚本改为 Windows PowerShell 5.1 可解析的 IPv4/IPv6 属性读取，外部 DNS 摘要使用观测值，不再硬编码空摘要。
- 组合资源识别覆盖 `??` 组合与多资源形式，w15a4 的 `rc4-entry` 对照通过并保留 `direct=false` 观测；接收器生命周期区分 EOF 与早关。运行编排按每场实际点击、生效配置、提交结果和最终证据审计；完整运行应为 24 次实际刷新且每次绑定页面角色 `GET /api/dsh-notifier/history`（200、`startTs` 等于点击时刻、快照/count/摘要一致）。无刷新场景仅追踪首事件，其余禁用目标与配置受阻场不混计动作。
- 套件自检在 Node `--permission` 限制下实跑 **14/14**，`r12BoundFromFile=true`，历史 R12 对照从其原件只读绑定；未放宽禁用零发送、终态、耗时或目录完整性断言。

## 离线联测与历史回放

- 新增 `offline/integration.cjs`、`probe-serialization.ps1`、`sandbox_eval.py`：从真实 PowerShell 序列化出的 4 份合成探针产生 28 个沙盒隔离快照，经真实 Python `verify_isolation_snapshot` 入口复判 **28/28**，真实序列化与 Node 侧形状断言 **0 失败**；反向由 Notifier 侧读取这些探针，权限模式生效，断言全部通过。
- 新增 `offline/runtime_gate_checks.mjs`、`sandbox_helper_checks.ps1`、`sandbox_manifest_checks.py`、`sandbox_archive_fixture.py` 与统一入口 `offline/run-offline.ps1`。结果：运行门 **14/14**（权限限制开启）、来宾启动参数 **12/12**（StrictMode Latest）、清单/版本/合成报告 **42/42**、合成归档真实 CLI **8/8**（1 正控 + 7 拒绝，退出码与原因逐项匹配）。
- 历史适配副本位于 `notifier/evidence/`：w15a4 为 **11/11**（2 条协议/接收器 + 9 个编排场景，`unexpected outcomes: 0`）；lead18 为 **18/18**、`mismatches=0`，旧 18 行及原单点变异保留，仅对缺失的终态/生效配置/手刷证据补入明确标记的合成字段；独立重放为 **24/24**、`mismatches=0`、`violations=0`，其中旧工具直接是 23/24，唯一适配是把 `disabled-target` 的旧原因名对到当前 `effective-config-at-send / saved-draft-target-not-enabled` 契约。适配只证明接口与判定可复测，不冒充实测数据。

## 复测入口与证据

```powershell
pwsh -NoProfile -File "WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\r15-tools41-20261223-193850\offline\run-offline.ps1"
```

可选 `-Node`、`-Python` 指定本机运行时。脚本不调用网络，移除 `NODE_*`、`DSH_*`、代理及凭据类环境变量，记录每条命令的退出码与输出摘要；纯离线分支只用 Node 权限只读范围，历史适配因需读取项目内保留资料仅授予项目只读通配。合成归档及其他临时输入放在项目外、非用户目录的 `WORKSPACE/r15tools41-offline-*`，全部通过时自动删除；失败时留作诊断。

- 汇总与逐命令：[run-summary.json](evidence/offline/run-summary.json)、[commands.json](evidence/offline/commands.json)；44 份 stdout/stderr 原始输出同目录。
- 环境身份：只读原件五件按任务书顺序合并摘要为 `cd428f58410ad4cd13859a05701dab67c41c4cbcdc9fd17ea080911d883f7090`，与预期一致；修补副本五件合并摘要为 `163c484b596c48a3a8d1a95781af2598368cc444be4e905c85ff5e630fbeee77`，差异限于 `wsb-env.py` 与来宾引导/驱动/安全模块的有意补丁。
- 历史适配器落盘：[w15a4](notifier/evidence/adapters-w15a4-lead.r15-tools41.json)、[lead18](notifier/evidence/adapters-lead-18-comparison.r15-tools41.json)、[独立重放](notifier/evidence/adapters-r15a4-independent-replay.r15-tools41.json)。统一入口复算 w15a4 stdout SHA-256 `0e35eb343ac4d86f450d5f04a5c3c8e7b86d07a1ab9c931aa8ee0c7def486a30` 与落盘记录一致。
- 文件来源与全部新增/变更清单见 [CHANGES.md](CHANGES.md)；交付目录外清单 `../r15-tools41-20261223-193850.MANIFEST.sha256` 覆盖副本内全部文件（不含清单自身）。

## 尚未验证 / 不作声明

- 按方案 A 全程未启动 Windows Sandbox、任何 DSH、浏览器、真实网络服务或真实业务验收，未操作用户设置、真实 profile、正式插件源码或冻结候选。未提交、未推送。
- 合成归档的启动器退出和来宾 JSON 是内存构造的测试夹具；证明真实拒绝分支和退出码，不证明实机停机、自动清理、真实来宾启动或真实 DNS 隔离。
- Notifier 结果基于合成 VFS/DOM/事件与历史证据；不代表真实 DSH 页面、真实发送渠道或业务消息已验证。工具仍未获准送测，R15B、#20 与第十六轮均不因本报告放行。
