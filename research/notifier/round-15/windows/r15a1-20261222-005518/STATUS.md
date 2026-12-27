# 第十五轮续接 R15A.1 执行状态（r15a1-20261222-005518）

- 总体状态：**离线验收套件修正版已静态与合成贯通核验通过（`R15A.1 PASS`） / R15B 真实宿主 16 项实测仍为 `BLOCKED-ISOLATION`**
- 日期：2026-12-22
- 角色：验收工具执行者（未修改 Notifier 产品代码，未重打产品包，未覆盖任何历史批次）
- 源批次与候选保留：
  - R14 冻结候选树（非 commit）：`9da97e682fd1dace8d1806e495689bcb2cbaf188`
  - R14 冻结原包逐字节副本：`kit/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`，SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，172 成员，双 lib 指纹一致）
  - 旧 R15A 批次 `r15a-20261222-003354` 及旧 ZIP `2180cee6…` 保持只读未改、不送测
- 新交付 ZIP：`deliverables/r15a1-notifier-offline-qa-kit.zip`（`497,568 B`，`22` 文件含顶层 `kit/`，SHA-256 `5c84c913c8c1bab684491d652881e06f956287fe5a1440e8f6ae74aa4127fe12`；内部 `kit/MANIFEST.sha256` `21/21`，自身 `fde962b2c27a7f3f766ceccd384bd870447777db0b6ede3bf0a984d1556d90de`）
- 核验摘要：
  - 先红复现旧 R15A 全部主控反例（`node --permission` 只读禁写禁网禁子进程 `exit 1`，见 `evidence/red-repro-old-r15a.json`）；
  - 新旧对照验证 `evidence/before-vs-after-comparison.json` `exit 0`（浏览器注入脚本编译转绿、过期无实物隔离拒收、正控 PASS、重复 POST 与全部 6 个主控固定反例逐一拒收）；
  - 语法检查 `17/17 exit 0`；纯离线自检 `28/28 exit 0`（保留原 17 项意图 + 11 项新增贯通正负例）；
  - 默认 `check` 在 `node --permission` 严格禁子进程下 `exit 0`（`processesSpawned=0`，纯 Node 完成外包与内层 172 成员校验）；
  - 独立临时解压 ZIP 按单页说明同级目录布局核验全部通过（`extra=0`、ASAR 路径识别、额外文件 `exit 2`、非空 `--out` `exit 2`、隔离模板 `exit 3`、仅 `samples.json`+清单 `verify-results` `exit 2`、零开发机路径与敏感泄漏，临时目录已清）。
- 未执行与限制：全程未启动 DSH CLI、安装器、宿主、浏览器、模型/审批/Webhook 夹具；未重复本机网络盘点、R14 九例或仓库门禁；未改系统/网络/注册表/工作树。合成自检通过不等于真实 UI 已跑。
- 停点：**等待主控独立复核与用户另行指定授权的独立仅回环 Windows 测试环境；R15B 16 项仍 `BLOCKED-ISOLATION`，`#20` 仍开，Notifier 未收尾，合并与发行仍 NO-GO。** 不提交、不推送、不合并、不发布、不关闭 `#20`、不向下委派。
