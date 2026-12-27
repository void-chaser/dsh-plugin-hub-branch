# DSH Plugin Hub 第十五轮续接 R15A：Windows Notifier 离线验收套件交付报告

> **批次**: `r15a-20261222-003354` · **执行日期**: 2026-12-22 · **角色**: 独立验收执行者
> **结论**: **离线套件已静态核验 / 实测 `BLOCKED-ISOLATION`**（尚无用户指定并授权的仅回环 Windows 测试环境，R15B 未启动）
> **唯一冻结单包**: `wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`，SHA-256 `d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87`，R14 `ABB3 = 9da97e68…`，未改代码、未重打包）

---

## 1. 可移交离线验收套件交付物

| 项目 | 路径 / 值 |
| --- | --- |
| 套件目录 | [kit/](kit/) |
| **可移交 ZIP** | [deliverables/r15a-notifier-offline-qa-kit.zip](deliverables/r15a-notifier-offline-qa-kit.zip)（`460,878 B`） |
| **ZIP SHA-256** | `2180cee6f8985dd3703677295d438f9ceb4c7a4ee43573370f5d89938d503694` |
| 内部清单 | `kit/MANIFEST.sha256`（`16/16` 项，自身 SHA-256 `73951f33c960201920f4f4b096950bb8fb58d1728251a430cdb7bdbd8410d187`） |
| 随包原包副本 | `kit/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz`（`413,808 B`，`d4a0357c…`） |
| 操作者一页说明 | [kit/README-OPERATOR.md](kit/README-OPERATOR.md) |

套件结构：单一入口 `run-r15.cjs`（默认只读 `check`；无 `--skip-isolation` 开关）、公共层 `lib/{constants,manifest,sanitizer,env-and-gate,assertions,cdp}.cjs`、本地夹具 `fixtures/{mock-llm,approval-fixture,webhook-receiver,official-cli}.mjs/.cjs`、纯数据自检 `selftest/run-selftest.cjs`、显式路径模板 `config.example.json`、隔离证据模板 `isolation-evidence.template.json`。零外部 npm 依赖、零开发机绝对路径、零真实凭据、零宿主/缓存捆绑。

安全强化（针对 R12 缺陷）：所有宿主、包管理器、浏览器及本地夹具均通过 `lib/env-and-gate.cjs:buildMinimalEnv` 从空对象白名单构造环境，显式禁止转发 `DEEPSEEK_*`/`CUSTOM_API_KEY`/`OPENAI_*`/`ANTHROPIC_*`/`*_PROXY`/`NODE_OPTIONS`/`BASH_ENV`/`SHELLOPTS`。

---

## 2. 目标测试机离线前提清单

1. **合格的仅回环隔离环境（硬前置）**：推荐**无外部网卡、无默认路由、无宿主机/LAN 互通**的独立 Windows VM（保留外侧 0 网卡配置与内侧只读网络状态）；若用默认拒绝非回环出站策略，须覆盖父进程及全部子进程、IPv4/IPv6 全封堵、无 TUN 绕过、仅放行回环。仅断公网但可达局域网不合格。
2. **Windows 原生 DSH `0.3.0-rc.4`**（含 `app.asar` 内置 `@deepseek-ai/dsh`、`@deepseek-ai/dsh-web-app` 及官方 CLI）。
3. **Node.js `>=24.9`（推荐 `24.22.3` 或 `26.x`，内置 `WebSocket` 与 `fetch`）** 与 **离线可用 pnpm `11.x` (`pnpm.mjs`)**。
4. **Microsoft Edge 或 Chromium**（支持 `--headless=new` 与 `--remote-debugging-port`）。
5. **Windows 内置 `tar` 与 `taskkill`**。

---

## 3. 操作者直接执行命令

退出码：`0` 通过；`1` 断言失败；`2` 前置/清单/包/配置校验失败；`3` `BLOCKED-ISOLATION`；`4` 参数错误。

```powershell
# 1. 核对 ZIP 摘要并解压到独立目录，填好 config.local.json 与 isolation-evidence.json
Get-FileHash -Algorithm SHA256 .\r15a-notifier-offline-qa-kit.zip
Copy-Item .\config.example.json .\config.local.json
node .\run-r15.cjs check --config .\config.local.json --isolation-evidence .\isolation-evidence.json

# 2. 在已授权隔离测试机运行 16 项真实验收
node .\run-r15.cjs run --config .\config.local.json --isolation-evidence .\isolation-evidence.json --out .\r15b-out

# 3. 核验脱敏结果目录完整性与 16 项断言
node .\run-r15.cjs verify-results --dir .\r15b-out
```

---

## 4. 16 项验收场景与断言覆盖对应表

详见 [coverage-16-items.tsv](coverage-16-items.tsv)。全部 16 项（`INST-01`、`HIST-01..04`、`B3-01`、`B3-02`、`B3-03a/b`、`CFG-01`、`MULTI-01..05`、`RST-01`）均已在套件中实现真实 UI 驱动与纯断言函数，并经纯数据自检正反例验证：

- **R15A 静态状态**：16/16 `STATIC-READY`（自检正例 `all-16-positive-synthetic-bundle-passes` 及全部负例通过）
- **R15B 真实验收状态**：16/16 `BLOCKED-ISOLATION`（待合格环境实测）
- **明确排除项**：Windows 真实桌面 toast 实见与 HKCU 写入、`bell`/`chime`/系统音扬声器实听、真实外部模型/凭据/公网 Bark/Webhook 外投

---

## 5. 静态检查与纯数据自检真实结果

完整命令与退出码见 [commands-and-exit-codes.tsv](commands-and-exit-codes.tsv)：

| 检查项 | 退出码 | 结果 | 证据 |
| --- | ---: | --- | --- |
| 语法检查（12 个 `.cjs`/`.mjs`） | `0` | `12/12` 通过 | [syntax-checks.log](evidence/syntax-checks.log) |
| 纯数据自检（零子进程/零网络/零宿主加载/零真实 env） | `0` | **`17/17` 通过** | [selftest-result.json](evidence/selftest-result.json) |
| 默认只读 `check`（无参） | `0` | `processesSpawned=0`，清单与原包通过 | [cli-check-default.json](evidence/cli-check-default.json) |
| 负例：隔离模板 `check` | `3` | 预期 `ISOLATION_BLOCKED` 拒绝启动 | [cli-neg-isolation.json](evidence/cli-neg-isolation.json) |
| 负例：`run` 缺参 | `4` | 预期 `USAGE` | 命令台账 |
| 负例：`run` 示例配置+隔离模板 | `2` | 预期 `PRECONDITION_FAIL`，未建输出目录 | 命令台账 |
| 独立临时解压 ZIP（清单 / check / selftest / 相对引用 / 空结果核验） | `0/0/0/0/2` | `16/16` 清单一致、`17/17` 自检通过、`missing=[]`、`unresolvedRequires=[]`、`verify-results` 空目录拒收 `exit 2` | [zip-extraction-verification.json](evidence/zip-extraction-verification.json) / [cli-neg-verify-results.json](evidence/cli-neg-verify-results.json) |

敏感/开发机路径扫描：`kit/` 内零开发机路径（无 `dsh-plugin-hub`/`D:\Projects`/`D:\Apps`）、零真实账户/机器名/SID/非回环 IP/密钥。自检绿色**不代表**真实宿主业务通过。

---

## 6. 验收结果带回方式与剩余阻塞

- **带回方式**：测试机完成 `run` 与 `verify-results` 后，仅将 `r15b-out` 目录（含 `STATUS.md`、`REPORT.md`、`matrix.tsv`、`results-summary.json`、`samples.json`、`screenshots/`、`evidence/`、`SHA256SUMS.txt`）经离线介质带回开发机，**不得**为取结果恢复测试机网络。开发机另存 `research/notifier/round-15/windows/r15b-<日期时间>/`，先核验 `SHA256SUMS.txt`、文件边界及无泄漏，仅读取数据不执行返回物。
- **剩余阻塞**：当前仍无用户指定并授权的仅回环 Windows 原生 `0.3.0-rc.4` 测试环境；R15B 16 项真实验收待执行；`#20` 仍开，Notifier 业务验收未收尾；工程旧红、合并与发行仍 NO-GO。

---

## 7. 输入核验与工作树状态

- `handoff/26-windows-notifier-acceptance.txt` SHA-256：`803b18b1268c85f729bc48f8ba004624508648fe91030447d6b452b64091f762`（匹配）
- R15 `SHA256SUMS.txt`：`8/8`，自身 `4d6792fb67fbd4e996713162bb29fb9eec36ae7028941e6fb9528cfcb46f5248`（匹配）
- R14 `SHA256SUMS.txt`：`87/87`，自身 `685ecaed6aa565fc1624da1eab204d6cdfc9e44d311a786fca79638087587b0d`（匹配）
- `main`、`r14-notifier-b3`、`r15-notifier-qa` 及全部历史批次只读未改；未新建工作树；未启动宿主、安装器、浏览器或网络夹具。
- 交回主控独立复核，不提交、不推送、不合并、不发布、不关闭 `#20`。
