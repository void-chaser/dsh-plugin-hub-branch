# r8l Windows → Linux 输入交接清单

状态：**Windows 暂存目录已有未完成材料；完整 W1 选定制品交接仍未收到。不得将部分材料视为已选择，不能用本表启动或代替实际 manifest。**

原则：Windows 执行者交付选定制品；Linux 侧只读接收、验证哈希并原样使用。不得重打包、从旧候选替换、通过未锁定 registry 解析补齐依赖，或把接收材料写入第六轮旧批次。凭据、令牌、个人 `.npmrc`、真实配置不得交接。

## 接收包

| 组别 | 每项要求 | 接收状态 |
|---|---|---|
| 候选身份 | 正式基线 commit；所选候选说明；树对象/完整文件状态清单；是否为 P→A→A2→B；若不是，明确逐项差异 | 暂存目录有 P/A/A2/B 应用摘要、8 个新增路径和 52 行 numstat；tree.txt 仍是基线 tree，不是最终组合树；未提供 W1 候选选择确认 |
| 五个插件包 | Notifier、MCP Manager、Provider Usage、Verify Isolated、Plugins All：包名/版本/文件名/字节数/SHA-256/源路径/产物关联证据 | 暂存目录有 5 个 0.2.13 tgz，但旧来源/与选定组合的关联未证实，禁止当作交付使用 |
| 宿主 rc.3 | 官方包名/版本、官方下载或 registry 来源、tarball integrity/SHA-256、Linux 安装入口、依赖闭包锁定资料 | 等待 Windows/官方可追溯来源 |
| 宿主 rc.4 | 与 rc.3 相同字段；不得以桌面 app.asar 代码包替代 Linux 可运行宿主制品 | 等待 Windows/官方可追溯来源 |
| Cordis/运行时 | 实际 Cordis 版本、来源与完整性；Node 主版本/架构约束；同版双宿主运行命令 | 等待 Windows W1 |
| 依赖来源 | 每个实际解析项的精确版本、registry/本地来源、lockfile integrity、tarball SHA-256、获取步骤；不得有浮动/回退路径 | 等待 Windows |
| Windows 对照结果 | 五包官方兼容判定；单包与聚合安装、启用、启动和子包激活状态；路径、解析版本、exit、未测原因 | 只有 Notifier 单包安装/list 日志；两版均 pending 等待 webServer；官方兼容探针 rc.3/rc.4 JSON 均以 semver invalid version 错误退出；rc3/rc4 all 目录仅见 pnpm shim；无完整矩阵，未完成 W1 交接 |

## 当前发现的暂存材料（不构成接收确认）

只读看到 `research/dsh-compatibility/round-8/windows/w8w-20261220-022948/`。其中 `patches.json` 记载 P/A/A2/B 的 check/apply exit 0、`tree.txt` 记录的却是基线 tree `9a4ba555...`；`untracked-files.txt` 有 8 个新增文件，`combined-numstat.tsv` 仅列 52 个差异。`package-manifest-audit.json` 对五包均记候选 tgz 不可用、`enginesDsh=null`、四功能包 peer 锁 rc.3；`artifacts/` 里有五个 0.2.13 tarball，其来源指向旧 `research/rc3` 包。RC3/RC4 Notifier 宿主目录只展示两个隔离 profile 与安装日志，profile 引用的也是旧 `research/rc3-acceptance/artifacts` 路径；宿主启动日志均为 Notifier pending（等待 `webServer`）。目前未找到完整 Windows W1 报告/结果矩阵、最终选定制品声明、最终归档清单与哈希表、两版官方宿主/依赖锁定来源或全部五包相同制品的验证记录。`official-compat-0.3.0-rc.3.json` 与 `official-compat-0.3.0-rc.4.json` 两个探针结果均为 semver `Invalid version` 异常而非兼容判定；`rc3-all`/`rc4-all` 暂存目录仅有 pnpm shim。因此此暂存目录不能作为 Linux 输入：不要复制其中任何包或复用其宿主状态，不要据此把旧包定为候选。

## Linux 接收核对（未来且须另授权）

| 核对动作 | 接收值/判据 | 状态 |
|---|---|---|
| 来源交接时间及发送者/接收者记录 | 不含账号秘密；文件源路径可追溯 | 未执行 |
| 五个原始 tarball | SHA-256 与 Windows 清单完全相同；记录字节数；设为只读 | 未执行 |
| 两个宿主包/锁 | 版本、官方来源、完整性与实得 SHA-256 一致；rc.3/rc.4 依赖闭包独立 | 未执行 |
| 依赖闭包 | 所有版本/integrity 固定；没有同名旧包解析或不可说明的联网解析 | 未执行 |
| 候选重建 | 只在获准新输入上按 base→P→A→A2→B 校验；最终文件集合/对象与 Windows 来源证据一致；8 个新增文件不得丢失 | 未执行 |
| 控制平面 | manifest 覆盖所有输入与脚本；无软链/多余文件；固定 r8l 新 project/tag/network/container；Compose 生效契约无偏差 | 未执行 |
| 双版本隔离 | 同 Node、同五个 tgz；不同 DSH_HOME/profile/cache/tmp/port；依序测试；runner network none | 未执行 |

任何必需字段空缺、哈希不符、来源不可验证、同名旧包覆盖、组合与 Windows 选择不一致时：标为 `BLOCKED`，保留原物并停止。不得将待填字段用旧批次的数值自动补齐。
