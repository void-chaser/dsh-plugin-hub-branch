# R15A.4 Windows Notifier 验收工具修订版（操作者单页说明）

本套件用于在一台**无外网、无本仓库、无在线 Agent**的独立 Windows 测试虚拟机上，对第十四轮冻结单包执行第十五轮业务验收（16 项必验）。**不包含**宿主安装包、个人缓存、历史日志或真实凭据。本套件当前处于开发机离线交付待主控复核状态，**尚未获授权执行 R15B 实测**。

> R15A.4 是在 R15A.3 基础上的增量验收工具修订，未修改冻结产品包。修订包括：隔离/安装/续跑/重启门控在任何新动作前阻断；浏览器观察、选择、提交和点击代码在独立内存页面状态上真实执行；`verify-results` 独立识别内部证据矛盾与业务不符；默认 `check` 为只读静态核验（零子进程）。本修订不解除 `BLOCKED-ISOLATION`。

## 1. 冻结输入身份
- 候选树（非 commit）：`9da97e682fd1dace8d1806e495689bcb2cbaf188`
- 随包原件：`kit/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`）
- SHA-256：`d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`（172 成员）
- `package/lib/client.js`：`c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f`
- `package/lib/index.js`：`39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4`

## 2. 测试机必须预置的离线前提
1. **合格的仅回环隔离环境（硬前置，仅支持 `no-external-nic-vm`）**：必须由用户另行指定并授权一台**无外部网卡、无默认路由、无非回环 DNS、无代理/转发/隧道、无宿主机/LAN 互通**的独立 Windows 虚拟机，并准备外侧脱敏证据 JSON（含 `environmentId`、`capturedAt`、`attachedNicCount: 0`、`hostOnlyOrSharedNatEnabled: false`、`hostToGuestNetworkDisabled: true`）及其 SHA-256。仅靠三套防火墙默认配置无法证明无例外覆盖，本工具明确拒绝防火墙模式；仅断公网但可达局域网不合格。
2. **Windows 原生 DSH `0.3.0-rc.4`**（桌面 `app.asar` 路径直接填写，**无需也不允许解包或修改官方安装**）。
3. **Node.js `>=24.9`（推荐 `24.22.3` 或 `26.x`，内置 `WebSocket` 与 `fetch`）** 与 **离线可用 pnpm `11.x`**（`pnpm.mjs`）。
4. **Microsoft Edge 或 Chromium**（支持 `--headless=new` 与 `--remote-debugging-port`）。

## 3. 目录布局纪律（重要：绝不污染只读 `kit/`）
ZIP 解压后根目录下是只读的 **`kit/`** 文件夹，内含严格清单 `kit/MANIFEST.sha256`（禁止修改或增删文件）。**所有本地输入、外侧隔离证据与每次全新输出目录必须放在 `kit/` 的同级目录**：

```text
r15a4-work\
  kit\                           # 只读套件（含 MANIFEST.sha256，勿改勿增文件）
  config.local.json              # 本地 5 路径配置（与 kit 同级）
  outer-isolation-evidence.json  # 外侧只读无网卡 VM 证据原件（与 kit 同级）
  isolation-evidence.json        # 隔离门控输入（引用 outer-isolation-evidence.json 及哈希）
  r15b-out-01\                   # 每次全新空输出目录（不覆盖旧结果）
```

## 4. 退出码约定
- `0`：检查通过，或全部 16 项业务断言与清场及外部来源核验通过
- `1`：业务断言失败或清场核验未通过
- `2`：前置条件 / 清单 / 冻结包 / 配置 / 必需证据缺口 / 合成来源或外部复核未确认
- `3`：`BLOCKED-ISOLATION`（隔离证据、外侧原件或实时内侧核验未通过，未启动宿主或重启前阻断）
- `4`：命令行参数错误或使用禁止参数

## 5. 三条操作命令（在解压后的 `r15a4-work` 目录执行）

### 步骤 1：核对 ZIP 摘要并准备同级配置（默认只读、零子进程，不启动宿主）
```powershell
Get-FileHash -Algorithm SHA256 .\r15a4-notifier-offline-qa-kit.zip
Expand-Archive -LiteralPath .\r15a4-notifier-offline-qa-kit.zip -DestinationPath .\r15a4-work
Set-Location .\r15a4-work

Copy-Item .\kit\config.example.json .\config.local.json
Copy-Item .\kit\isolation-evidence.template.json .\isolation-evidence.json
# 按实编辑 .\config.local.json、.\outer-isolation-evidence.json 与 .\isolation-evidence.json
node .\kit\run-r15.cjs check --config .\config.local.json --isolation-evidence .\isolation-evidence.json
```

### 步骤 2：仅在主控独立复核通过且用户另行授权的隔离测试机执行 16 项真实验收
```powershell
node .\kit\run-r15.cjs run --config .\config.local.json --isolation-evidence .\isolation-evidence.json --out .\r15b-out-01
```
说明：启动宿主前与重启前均自动核验只读 `kit/MANIFEST.sha256`、冻结 `.tgz`、外侧无网卡原件与实时内侧只读网络状态；无跳过隔离或升格合成结果的开关。全程预置 `system.enabled=false`、浏览器静音，不触碰真实 `DSH_HOME`、HKCU、扬声器或公网；任何身份、静音、观测器或审批状态未确认时立即停止后续动作。

### 步骤 3：独立核验并离线带回脱敏结果
```powershell
node .\kit\run-r15.cjs verify-results --dir .\r15b-out-01
```
说明：`verify-results` 分开报告“目录完整”“证据内部一致”“16 项业务重算”“外部可信来源”四层结论；目录自身不能证明外部来源，因此单机离线核验完成后将 `r15b-out-01` 经离线介质带回开发机交主控独立复核。**严禁为取结果恢复测试机网络。** 开发机另存 `research\notifier\round-15\windows\r15b-<日期时间>\`，仅读取数据，不执行返回物。

## 6. 明确排除项
以下项目**不在**本套件自动验收范围内，需另行授权与人工实见实听：
- Windows 真实桌面 toast 实见与 HKCU `AppUserModelId` 注册表写入
- `bell` / `chime` / 系统提示音扬声器实听
- 真实外部模型、真实凭据、公网 Bark / Webhook 外投
