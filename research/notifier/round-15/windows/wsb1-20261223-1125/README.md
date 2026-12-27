# R15-WSB1 可复用 Windows 沙盒离线测试基础环境

本目录提供一套零第三方依赖、可独立复核的 Windows 沙盒（Windows Sandbox）离线测试基础设施，用于在不触碰物理宿主机网络与真实 DSH 配置的前提下，在禁网来宾内运行真实 Edge 浏览器与 DSH `0.3.0-rc.4` 空载 Web 环境。

**边界声明**：本套环境仅完成基础设施与空载冒烟，未安装或测试任何 Hub 业务插件，不修改旧 A.4 门禁、产品代码或历史证据，不替代 R15B 正式业务验收裁决。

## 1. 目录结构

- `wsb-env.py`：宿主统一入口（Python 3.10+，`python -I -B`，默认只读 `check`）。
- `config.template.json`：通用配置模板（含可替换占位符）。
- `config.local.json`：本机实测配置（不含凭据或个人私有目录）。
- `guest/probe-lib.ps1`：来宾隔离探针库（PowerShell 5.1 兼容，纯 ASCII，`StrictMode`）。
- `guest/bootstrap.ps1`：来宾固定引导脚本（校验 `probe-lib.ps1` 摘要后经 `scriptblock::Create` 加载，不改执行策略）。
- `guest/runtime-driver.mjs`：来宾离线运行时驱动（由内置 Node `24.22.3` 执行，零外部依赖）。
- `evidence/`：`host-check.json`、`selftest.json`。
- `runs/`：每轮独立原始证据（`smoke-1` 中止留证、`smoke-2`、`smoke-3`、`runtime-1`、`runtime-2`、`runtime-3`）。
- `STATUS.md` / `REPORT.md` / `SHA256SUMS.txt`：分层状态、完整中文报告与完整性清单。

## 2. 本机精确命令（在工作空间根执行）

```powershell
$E = 'WORKSPACE/dsh-plugin-hub\research\notifier\round-15\windows\wsb1-20261223-1125\wsb-env.py'

# 1. 只读宿主预检（默认，不启动沙盒）
python -I -B $E check

# 2. 纯数据门控负例自检（零沙盒、零网络、零子进程）
python -I -B $E selftest

# 3. 基础禁网与传输冒烟（4096 MiB；每实例全新随机短目录）
python -I -B $E smoke --archive <新的输出目录> [--prev-sentinel-id <上次runId>]

# 4. 离线运行时 + 真实 Edge + DSH 0.3.0-rc.4 空载 Web 首启与二启（8192 MiB）
python -I -B $E runtime --archive <新的输出目录> [--prev-sentinel-id <上次runId>]

# 5. 仅基于原始证据复判指定归档目录（不执行回传内容）
python -I -B $E verify <归档目录>

# 6. 清理已确认无运行实例且归属匹配的本批临时目录
python -I -B $E cleanup <WORKSPACE/R15WSB1-xxxx> [--run-id <runId>]
```

## 3. 配置与隔离机制

- **宿主与来宾环境隔离**：宿主调用 `WindowsSandbox.exe` 时从空字典构造最小环境白名单；来宾侧为每轮创建独占 `HOME`、`USERPROFILE`、`APPDATA`、`LOCALAPPDATA`、`TEMP/TMP`、`DSH_HOME`、`DSH_AGENTS_HOME`、`XDG_CACHE_HOME`、`workspace` 与 Edge `user-data-dir`，并清空父进程代理/令牌/启动注入选项。
- **`.wsb` 硬校验**：使用 `xml.etree.ElementTree` 生成并回读校验；`Networking`、`ClipboardRedirection`、`PrinterRedirection`、`AudioInput`、`VideoInput`、`VGpu` 全为 `Disable`；仅固定两项映射 `C:\WSBInput`（只读）与 `C:\WSBOutput`（可写，宿主视作不可信数据区）。拒绝重叠、父子嵌套、重解析点、链接、UNC 及宿主敏感路径。
- **离线运行时布局**：保留 `D:\Apps\Deepseek Harness` 未修改的 `app.asar` 及配套布局，仅剔除 `resources/runtime/primary-runtime/dependencies/python`；另附宿主 `node.exe`（`v26.15.0`）供版本核对。运行时压缩包在临时目录按实例生成并校验 SHA-256，清场后不随证据留存。
- **浏览器与 DSH 约束**：真实 Edge 保留浏览器沙箱（严禁 `--no-sandbox`），启用静音与禁后台联网，CDP 仅绑定 `127.0.0.1` 动态端口；DSH 仅加载 `@deepseek-ai/dsh-base` 与 `@deepseek-ai/dsh-web-app`，经 `cordis.patch.yml` 显式禁用外部 LLM、账户、遥测、分析与网页搜索，无任何 Hub 插件。

## 4. 预留插件接口契约（本轮禁止执行）

`config.template.json` 预留 `pluginContract` 字段（`enabled`、`archivePath`、`archiveSha256`、`testScript`、`resultDir`、`authorized`）。`wsb-env.py` 在 `R15-WSB1` 阶段对任何非空/启用配置一律拒绝（`plugin-execution-blocked-in-r15-wsb1`）。后续如另派 Notifier 专项，冻结输入为 R14 tree `9da97e682fd1dace8d1806e495689bcb2cbaf188`、原包 SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`；旧 A.4 ZIP `6e066f66…` 不送测。

## 5. 与旧 A.4 隔离门禁的差异提示

本机 Windows Sandbox 禁网状态下，`.NET` 与 `Get-DnsClientServerAddress` 均一致返回仅绑定回环接口（实测 `ifIndex=200`）的三个站点本地地址 `fec0:0:0:ffff::1`、`::2`、`::3`，且 `ActiveStore` 路由表中无任何到达这三者的路径。本套环境层将其单列为 `site-local-trio-no-route` 并保留原始脱敏记录（`legacyR15a4Compatible: false`）。旧 `r15a4-20261222-113000\kit\lib\live-isolation-probe.cjs:119` 与 `env-and-gate.cjs:492` 仍会因 DNS 数组非空而拒绝；本轮未修改旧门禁，适配建议见 `REPORT.md`。

## 6. 退出与清场说明

本机实测全部成功场次中，来宾均正常写完原子 `result.json` 并发起关机，`WindowsSandbox.exe` 退出码为 `0`；但 `WindowsSandboxClient.exe`（及 `runtime` 场次中的 `WindowsSandbox.exe`）在 `shutdownWait`（45s/90s）结束时仍驻留。因此外层如实返回退出码 `3`（`cleanupStatus=needs-confirmation-client-running`），不误报无人值守自动退出通过。确认进程归零后使用 `wsb-env.py cleanup` 删除已验证归属的本批临时目录。
