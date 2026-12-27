# R15A Windows Notifier 离线验收套件（操作者一页说明）

本套件用于在一台**无外网、无本仓库、无在线 Agent**的独立 Windows 测试机/虚拟机上，对第十四轮冻结单包执行第十五轮业务验收（16 项必验）。**不包含**宿主安装包、个人缓存、历史日志或真实凭据。

## 1. 冻结输入身份
- 候选树（非 commit）：`9da97e682fd1dace8d1806e495689bcb2cbaf188`
- 随包原件：`artifacts/wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`）
- SHA-256：`d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`（172 成员）
- `package/lib/client.js`：`c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f`
- `package/lib/index.js`：`39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4`

## 2. 测试机必须预置的离线前提
1. **隔离环境（硬前置）**：推荐使用**无外部网卡、无默认路由、无宿主机/LAN 互通**的独立 Windows VM（保留外侧“0 网卡”配置截屏/导出证据及内侧只读网络状态）；若使用默认拒绝非回环出站策略，须证明覆盖父进程及全部子进程且 IPv4/IPv6 均封堵、无 TUN 绕过、仅放行回环。仅断公网但可达局域网不合格。
2. **Windows 原生 DSH `0.3.0-rc.4`**（含 `app.asar` 内置 `@deepseek-ai/dsh`、`@deepseek-ai/dsh-web-app` 及官方安装器）。
3. **Node.js `>=24.9`（推荐 `24.22.3` 或 `26.x`，须内置 `WebSocket` 与 `fetch`）** 与 **pnpm `11.x`**（离线可用的 `pnpm.mjs`）。
4. **Microsoft Edge 或 Chromium**（支持 `--headless=new` 与 `--remote-debugging-port`）。
5. **Windows 自带 `tar` 与 `taskkill`**（Win10/11 默认内置）。

## 3. 退出码约定
- `0`：检查/验收/结果核验全部通过
- `1`：业务断言未通过（`verify-results` 或 `run`）
- `2`：前置条件/清单/冻结包/配置校验失败（未启动宿主）
- `3`：`BLOCKED-ISOLATION`（隔离证据缺失或不合格，未启动宿主）
- `4`：命令行参数错误

## 4. 三条操作命令（在解包目录执行）
### 步骤 1：核对 zip 摘要与本地前置（默认只读，不启动宿主）
```powershell
Get-FileHash -Algorithm SHA256 .\r15a-notifier-offline-qa-kit.zip
# 解压到独立目录后进入 kit 目录：
Copy-Item .\config.example.json .\config.local.json
# 编辑 config.local.json 填入本机 5 个绝对路径，复制并按实填报 isolation-evidence.json
node .\run-r15.cjs check --config .\config.local.json --isolation-evidence .\isolation-evidence.json
```

### 步骤 2：在已授权的隔离测试机执行真实验收（16 项）
```powershell
node .\run-r15.cjs run --config .\config.local.json --isolation-evidence .\isolation-evidence.json --out .\r15b-out
```
说明：套件启动前强制验证 `MANIFEST.sha256`、冻结 `.tgz`（172 成员及双 `lib` 哈希）与隔离证据；无 `--skip-isolation` 开关。全程预置 `system.enabled=false`、浏览器静音，不触碰真实 `DSH_HOME`、HKCU、扬声器或公网。

### 步骤 3：核验并带回脱敏结果
```powershell
node .\run-r15.cjs verify-results --dir .\r15b-out
```
核验通过后（或如实记录非零退出码），仅将 `r15b-out` 目录打包经离线介质带回开发机。不要为取结果恢复测试机网络。开发机另存 `research\notifier\round-15\windows\r15b-<日期时间>\`，仅读取数据，不执行返回物。

## 5. 明确排除项
以下项目**不在**本套件自动验收范围内，需另行授权与人工实见实听：
- Windows 真实桌面 toast 实见与 HKCU `AppUserModelId` 注册表写入
- `bell` / `chime` / 系统提示音扬声器实听
- 真实外部模型、真实凭据、公网 Bark / Webhook 外投
