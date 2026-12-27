# 问题、观察与风险分类

本文件只归档，不创建/修改线上 Issue，不开 P0，不修改产品源码、版本、锁或发布配置。P0/P1 仅为后续分诊标签，不表示已执行治理操作。

## 兼容与集成问题

| ID | 分类 | 事实与证据 | 影响/处置 |
| --- | --- | --- | --- |
| W2-COMPAT-01 | 版本声明（已确认） | A 四功能包精确 rc.3 DSH peers、无 engines.dsh；官方 rc.4 对四包分别 12/10/8/1 个未满足；rc.4 A Notifier/All 真实安装 exit 1 并回滚。`audit/official-compat-packages-rc4.json`、rc4-A 槽安装日志 | rc.4 最早阻断是自有 DSH 声明门禁，不是 npm/pnpm 解析或插件业务。仅在隔离实验清单 B 加 engines.dsh 并集后，rc.4 B 五包官方检查无未满足且四个单包及 All 实装 exit 0；正式配置未改 |
| W2-AGG-01 | 历史聚合集成缺口（已定位） | rc.3、rc.4 的 B All 与 rc.3 A All 对照均宿主启动、Notifier/MCP 有加载证据，但 authenticated skill list 无 Verify；单包 B Verify 两版均注册。`packages/dsh-verify-isolated/cordis.patch.yml` 的官方 skill-filesystem provider 带独立 config，而 `packages/dsh-plugins-all/cordis.patch.yml` 只登记同 id/name、缺独立 config | All 不等于四子包全部激活；非 rc.4 新增或 engines.dsh 导致。后续应作为独立聚合缺陷修复/补回归，不以改 B 制品规避，不在本轮动源码 |

## 运行观察（不能夸称业务通过）

| ID | 分类 | 事实 | 判词 |
| --- | --- | --- | --- |
| W2-RUNTIME-01 | 两版共有警告 | rc.3、rc.4 的 B MCP 客户端 console 都出现“读不到当前会话（官方 sessions.list 快照无 mainView 行）：项目级 MCP 暂不绑定。未知不等于无项目，故不向宿主发送清空。”管理入口出现，宿主无崩溃 | 注册/客户端模块执行正证据，但运行态有警告；不归为新 rc.4 回归，真实项目级 MCP 与工具调用未测 |
| W2-ENV-01 | 环境无凭据业务降级 | B Provider Usage 两版可见客户端浮动胶囊，标题 `用量获取失败：no-api-key · 提供商未识别`，无 console 异常/failure | 不是兼容阻断，也不能证业务功能通过；没有使用或读取真实密钥 |
| W2-TEST-01 | 探针/操作瑕疵，不是产品失败 | rc.4 MCP 初次探针超时，官方 Web UI 启用后成功；已启用 MCP 开关被误点关闭，出现 ERR_INCOMPLETE_CHUNKED_ENCODING，再启用恢复。rc.3 空槽重启缺 profile；若干 raw helper 因未传 pnpm/node PATH 退出非 0 | 原始失败链保留。不能计为产品未安装、卸载、兼容失败或回归；相关未能证明的卸载/业务项列未测 |
| W2-TEST-02 | API 方法/检测修正 | Verify 探针先前 GET `/api/skills/list` 返回 404；改官方读取方式后两版单包 `containsVerifyIsolated=true` | 初次 404 是探针错误，不是插件失败 |

## 残余风险与未测

- `engines.dsh` 存在时官方逻辑忽略全部 DSH peer。B 的并集放宽是一般性范围声明，只实测 Windows + 两版 rc；宿主接口在本实验范围有加载正证据，但不代表所有 API 语义等价、所有业务或未来 rc 可用。保留精确 peer/catalog 只固定安装/类型基线，运行时 semver 选择由 engines.dsh 单独决定。
- B 的四个功能包由 A 的根 package.json 单字段变化产生，All 归档完全一致；这些是本轮本地受控实验制品，未发 npm/registry、未改正式版本或发布物，不可当官方已发布候选。来源目录 W2-A/W2BC 的证据与哈希要一起传递。
- 受控本地来源与未来自有 npm scope 迁移限制：安装器只解析到本 RUN 指定 A/B tgz（All 四个子包也锁定到同组本地来源），未测公共源同名包、registry 发布顺序、作用域/包名迁移、签名与发布权限、用户全新安装或升级回退。迁移需独立设计与凭据/权限审核；本轮没有发布、重命名、改 npm scope 或注册表操作，不能把本地来源成功外推为公开分发通过。
- 未测：rc.4 A 四功能包中 MCP/Provider/Verify 独立安装（只有官方判断）、rc.3 A 这三个独立加载、真正的包升级命令/卸载、重复宿主包、npm/registry 与本地 tgz 同名冲突、真实第三方冲突、完全漏声明 manifest 的官方安装、真实 MCP/Provider/Notice 业务、真实通知/提示音体验与 Notifier 用户体验专项、其他 rc/平台（Linux/WSL/Docker/lab-host 均未介入）。
- 官方兼容函数对“完全无 DSH peer/engine”返回无未满足。不能说所有未声明版本都被官方拒绝；仅 invalidEngine `0.3.0-rc.2` 与空 range 是实测拒绝。B 仍明确声明 rc.3 或 rc.4。
- 回退证据是同一已装状态按 rc.3→rc.4→rc.3 更换宿主可执行文件，不是 `dsh plugin update` 的包版本升级；合成配置持久值只验证归一/读取不变，不等价保存/业务投递或完整数据完整性。rc.4 追加 Provider 验证了成功追加，不证明任意顺序/冲突安全。
- MCP/Provider 客户端有实际执行证据，但业务功能失败/未测不能算兼容失败，也不能算整包通过。Plugins All 两版仍有 Verify 缺注册；Windows 发布阻断保持，合并/公开 Beta/稳定版继续 NO-GO。

## 最小后续实验建议（未授权，不执行）

1. 先对 W2-AGG-01 聚合 Verify provider config 缺失走独立缺陷评审并补正，不改变 B 归档或放宽 skill 断言。
2. 若产品方向考虑支持 rc.4，在独立副本/分支提案中保留精确 catalog/peer，设计显式 engines.dsh 并集清单以及真实宿主接口回归；不得把本轮 B 直接升级为正式版本或默认支持 rc.4。
3. 经批准后在 Linux 原生环境用相同哈希 A/B、相同判词矩阵复核；仍不在本 Windows 阶段执行跨平台或 W3。
