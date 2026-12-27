# 第十二轮外部模型列表 HTTP 401 静态溯源

> **性质**：纯只读静态源码与历史日志对照，未启动任何 DSH CLI、宿主、浏览器或网络探测。

## 1. 历史现象

在 [R12 批次](../../../round-12/windows/r12n-20261221-1646/REPORT.md) 以下三份宿主日志第 2 行均记录了同一外部请求失败：

- `research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-old/host-h1.log:2`
- `research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/host-h1.log:2`
- `research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/host-h2.log:2`

原文：

```text
[llm-deepseek-api-key] model listing from https://api.deepseek.com/models failed (LlmError: https://api.deepseek.com/models answered HTTP 401); using the bundled catalog
```

作为对照，[R11 批次](../../../round-11/windows/r11n-20261221-1556/REPORT.md) 的三组宿主日志（`rc4-notifier/host-h1.{stdout,stderr}.log`、`rc4-phase3/host-h1.{stdout,stderr}.log`、`rc4-phase3/host-h2.{stdout,stderr}.log`）均未出现该行（stderr 均为空文件，stdout 仅含 `dsh web: http://127.0.0.1:<port>/[redacted][REDACTED]`）。

## 2. 静态因果链

1. **环境变量泄露（R12 脚本 vs R11 脚本）**
   - `r12n-verify.cjs:176` 的 `makeEnv()` 使用 `...process.env` 全量继承父进程环境变量（仅删除 `HTTP_PROXY`/`HTTPS_PROXY`/`http_proxy`/`https_proxy`/`NODE_USE_ENV_PROXY`）。
   - 当前宿主父进程环境中确实存在 `DEEPSEEK_API_KEY` 与 `CUSTOM_API_KEY`（本批只记录存在状态，不读取或归档其值）。
   - 反观 `r11n-run-all.cjs:178-186` 使用最小环境变量白名单，未透传 `DEEPSEEK_API_KEY`。

2. **官方插件按环境凭据触发 `/models` 外联**（静态查阅 `research/rc3/node_modules/@deepseek-ai/` 同构源码）：
   - `dsh-llm-deepseek/src/config.ts:125,335`：`PUBLIC_BASE_URL = 'https://api.deepseek.com/anthropic'`，默认 `baseURL` 指向官方源。
   - `dsh-llm-deepseek-api-key/src/config.ts:55-59`：当 `new URL(connection.baseURL).origin === OFFICIAL_ORIGIN && isBuiltInCatalog(connection.models)` 时，生成 `listing: { url: modelListingURL(connection.baseURL), ...timing }`（即 `https://api.deepseek.com/models`）。
   - `dsh-llm-deepseek-api-key/src/index.ts:22,68-71,114-124`：通过 `createModelListingCache` 与 `resolveAuth` 从 `DEEPSEEK_API_KEY`（默认 `apiKeyEnv`）读取凭据，并在 `discoverModels` 中调用 `listings.view(connection.listing)`。
   - `dsh-llm-deepseek/src/listing.ts:247,261`：调用 `fetch(url, ...)`；非 2xx 时抛出 `${url} answered HTTP ${response.status}`，与 R12 日志第 2 行逐字吻合。
   - 注：此外静态目录 `research/rc3/node_modules/@deepseek-ai/` 中还存在 `dsh-host-product-telemetry-otel`、`dsh-session-telemetry-otel`、`dsh-llm-deepseek-account` 等模块，说明即使未传入 `DEEPSEEK_API_KEY`，仅凭临时 `DSH_HOME` 或最小白名单本身仍不足以证明整个宿主及浏览器子进程树无法产生非回环外联。

## 3. 对 R15 隔离门控的含义

- 剥离 `DEEPSEEK_API_KEY`/`CUSTOM_API_KEY` 是**必要卫生措施**，但**不是**网络级仅回环隔离证明。
- 本机同时存在活动 `WLAN`、**Clash Plus TUN 模式（IPv4/IPv6 metric-0 默认路由 + TUN DNS）**、`private-network` 与默认 `AllowOutbound` 的 Windows 防火墙；清代理变量无法阻止 TUN 接管直连流量。
- 因此在缺乏网络级默认拒绝非回环出站策略或无外网 Windows 隔离环境前，按任务书硬前置判 **`BLOCKED-ISOLATION`**，不启动宿主“先试试看”。
