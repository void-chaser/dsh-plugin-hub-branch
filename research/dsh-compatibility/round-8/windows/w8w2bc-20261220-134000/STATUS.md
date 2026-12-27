# W2-B/C 状态

状态：本轮 Windows 原生实验扩展已完成并停止；没有进入 W3，也没有介入 Linux、WSL、Docker 或 lab-host。

## 已完成

- 复用同哈希 A/B 五包制品，验证 A/B 的归档成员、内容差异、哈希、模式与 All 字节相同。
- 两版官方 app-boot 真实兼容函数：A/B manifest、实际安装五包、无声明/并集 engine/空 range/invalid rc.2/仅 rc.3 peer 的合成负例。
- rc.4 A Notifier、All 真实安装拒绝和回滚；rc.3 A 两控制安装。
- rc.3/rc.4 B 四个单包和 All 官方安装、隔离 profile、宿主启动与逐层加载；W2-A 同哈希 Notifier 专属设置面复用。
- rc.4 追加 Provider、重启、同一已装状态 rc.3→rc.4→rc.3 回退与合成配置归一一致性。
- 聚合 Verify 缺失定位到生成 patch 缺独立 provider config；MCP/Provider 运行观察及探针/环境失败分类。
- 14 安装槽的来源、锁 integrity、解包字节核对；完整证据及后续建议归档。

## 未做/未测

- 未改正式产品源码、版本、catalog/peer、锁、生成器或发行配置；未启用版本豁免、降断言、跳门禁、提交/推送/合并/发布或改线上 Issue。
- 未进行 Notifier 真实投递、桌面体验、其他业务执行或完整卸载/真正包版本升级/冲突/重复宿主/漏声明安装等未授权或未测项，见 [issues.md](issues.md)。
- 未将 B 制品发布或宣布为正式支持 rc.4；Windows 发布阻断仍保留，总体仍是 NO-GO。

## 最小下一步

另案评审聚合 Verify config 缺口；若考虑 rc.4 运行支持，基于当前冻结哈希做独立提案和接口回归，再经授权做 Linux 原生复核。W2 的肯定只表示已测清单/加载路径，不是 W3、发布或普遍兼容放行。
