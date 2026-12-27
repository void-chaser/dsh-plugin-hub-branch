# W3-A STATUS

- 状态：**已完成，已停止，待主控审查**。仅 Windows 原生布局取证；未改源码、正式清单、锁、官方宿主或候选，未重打包，不进入 W3-B。
- 输入基线：`audit/inputs.json` assertions passed；唯一聚合包 7007B，SHA-256 `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d`；四功能包与 W2-B/C 实验 B 同哈希；旧包和控制重打包件未用。正式 main `952447f9eda5ad6f388d12484fc1238dfe413d06` 干净，W2-D 工作树保留 56 修改 + 11 未跟踪。
- A 阶段完成：官方 rc.4 本机 Desktop 内捆运行时与工作区独立官方 rc.3 的路径、版本、工具链与源码证据已留档；两版官方模板自行写 `nodeLinker: hoisted` / `autoInstallPeers: false`。安装脚本只隔离环境、调官方 `runCli()`，并追加五条本地归档 overrides；不含布局强制。
- B1 rc.4 完成：`rc4-official-default-02` 全新隔离官方初始化 exit 0、安装 exit 0（1324ms）；实际布局 hoisted，锁文件 `2c0c1755293eb6724537258635d341f86231a9e1b820296b36b1e42f27b87526`。完整性、解析、隔离 Web bundle 准备、初次与重启实际注册均 exit 0。早期 `rc4-official-default-01` 是自身包装漏传目标 tgz 的诊断槽，不是产品失败，不纳入验收。
- B2 rc.3 完成：`rc3-official-default-01` 全新隔离官方初始化 exit 0、安装 exit 0（1828ms）；与 rc.4 相同布局与锁摘要。完整性、解析、隔离 Web bundle 准备、初次与重启实际注册均 exit 0。
- 两版结果合并：五个 `@wingsky-1/*` 为各槽 profile 顶层真实目录，逐成员与归档一致，锁 integrity 与归档重算一致。三路解析命中本槽；Verify 自身不能解析未安装的 `dsh-skill-filesystem` peer，但 profile `baseUrl` 的 Verify 路径、`bundledSkillDir` 指向的 `SKILL.md`（SHA-256 `5ac43bd51f84a1e1f522c0d015cea29dc2dcb972cb6e26b656c423c3c4578ab1`）及宿主注册一致。
- 真实宿主：rc.4 初启/重启端口 13242/10373，rc.3 初启/重启端口 1825/2156；真实隔离 Edge 官方认证会话捕获 `POST /api/skills/list` HTTP 200 四次，均总 6 项、Verify 恰一次且 `modelInvocable=true`。四次非预期异常与网络失败均为 0；三插件仅确认已有 health/config/控件/接口信号，不称完整业务或视觉交互回归。隔离自定义 profile 仅为启动 Web 增补官方预装 `dsh-web-app`，原始快照与 before/after 哈希保留。
- 归档：最终报告 [README.md](README.md)；机器可读退出码 [audit/exit-codes.json](audit/exit-codes.json)，正式取证 16 个实际观测退出码全为 0；8 个审计 JSON 与四组原始证据、日志和脚本保持原位；根目录 [SHA256SUMS.txt](SHA256SUMS.txt) 覆盖最终报告、状态、审计、日志、脚本及两槽四场景正式证据。
- 收尾：四组验收端口无监听，记录宿主/Edge PID 均不存在；未提交、推送、合并、改 Issue 或发布。外部 `handoff/README.md` 已更新当前决策、第 4 节现场快照与第 5 节阶段记录，保留其他并行成果并回读。报告第 8 节列明未测、默认用户风险与 W3-B 建议。下一步由主控审查，不自动进入 W3-B 或其他专项。
