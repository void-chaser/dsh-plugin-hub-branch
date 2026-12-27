# DSH rc.3 第二轮验收证据

日期：2026-12-17（Asia/Shanghai）  
验收提交：`952447f9eda5ad6f388d12484fc1238dfe413d06`  
独立测试工作树：`WORKSPACE/dsh-plugin-hub\worktrees\rc3-acceptance`  
报告状态：**BLOCKED**（已证明隔离并完成宿主启动，但未完成插件 UI 和业务操作）

## 范围

本轮在第一轮记录基础上重新核验 Node、独立 npm 版 DSH、profile 路径及 Windows 测试失败。所有仓库构建与测试仅在 `worktrees/rc3-acceptance` 运行。测试脚本、临时 profile、npm 缓存、打包件和证据均放在本目录。`main` 与测试工作树起始提交均为 `952447f9...`；结束时 `main` 和工作树 Git 状态干净。

没有读取日常 profile 的配置正文、会话、凭据或令牌。日常 `~/.dsh/profiles` 仅读取目录名称和时间元数据；本轮未创建或修改其中条目。所有 DSH 测试均设置新的 `DSH_HOME`、`DSH_AGENTS_HOME`，使用空工作目录及 `127.0.0.1`。

## 复现环境

- 系统 Node：`D:\Apps\NodeJS\node.exe`，`v26.15.0`；系统 npm `12.2.1`、pnpm `11.25.0`。
- 对照 Node：Node `24.22.3`，仅执行 `pnpm test` 对照；该版本来自独立 Codex Node 运行时，不替换系统 Node。
- DSH：`@deepseek-ai/dsh@0.3.0-rc.3`，入口 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`；Cordis `4.2.1`。
- 依赖：在独立验收工作树执行 `pnpm install --offline --frozen-lockfile`，结果 `Already up to date`，pnpm `11.25.0`。
- A profile：`research/rc3-acceptance/round-2/temp/dsh-home-a/profiles/verify_rc3_r2_a`，四个功能包依赖均指向本地 tarball。
- B profile：`.../temp/dsh-home-b/profiles/verify_rc3_r2_b`，根依赖仅聚合包；隔离回环 registry 将聚合包的四个依赖全部映射到本次本地 tarball。
- C profile：`.../temp/dsh-home-c/profiles/verify_rc3_r2_c`，额外单插件 Notifier 环境，独立安装本地 tarball 并启动 DSH。
- Agents home、浏览器 profile、端口、npm cache/store、DSH 工作目录也均独立。

## 执行步骤

1. `cd WORKSPACE/dsh-plugin-hub\worktrees\rc3-acceptance`
2. `pnpm install --offline --frozen-lockfile`
3. `pnpm build`
4. `node WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-2\scripts\pack-local.mjs`
5. 运行 `scripts/preflight-isolation.mjs` 对 A/B 进行只读 home/profile 路径校验。路径确认通过后才初始化 profile。
6. A 用 npm 从本地 tgz 安装四个功能包；B 运行 `scripts/local-registry-install.mjs b`（脚本不读取外网 registry，仅临时监听 loopback，依赖响应和 tarball 内容全部来自本目录 `artifacts/`）。
7. 使用独立 DSH 入口启动 A/B/C：`node scripts/dsh-start-probe.mjs a`、`b` 或 `c`。脚本固定 `--host 127.0.0.1 --port 0`、空 cwd，并在首个页面响应后请求终止子进程。
8. 浏览器截图 `screenshots/dsh-web-a.png` 来自同一隔离宿主进程的 Edge CDP 页面。截图展示 rc.3 Web GUI 和预览说明弹窗；它只证明初始 UI 被浏览器渲染，不表示插件设置、通知或业务工作流通过。

## 状态含义

`PASS` 只用于有本轮直接证据的实际验证；`FAIL` 是观察到的失败；`BLOCKED` 表示本轮因明确环境/测试边界不能完成；`NOT TESTED` 表示没有执行；`N/A` 为不适用。构建、测试和 HTTP 响应不替代 L3/L4/L5 插件验收。

## 证据导航

- [完整验收报告](acceptance-report.md)
- [逐项测试矩阵](test-matrix.md)
- [环境差异](environment-diff.md)
- [隔离证明](isolation-verification.md)
- [Windows 失败分析](windows-failure-analysis.md)
- [问题与待确认项](issues.md)
- `logs/`：版本、测试、启动、安装与脱敏日志
- `artifacts/`：五个本地构建 tarball
- `screenshots/`：脱敏 UI 页面截图
- `scripts/`：只存在于研究目录的测试辅助脚本

## 清理

本轮 DSH 与 Edge/CDP 子进程在测试脚本结束时收到终止请求；临时 npm registry 在安装命令结束后关闭。随后检查了 DSH 端口 `8319`、`9178`、`5436` 和 CDP 端口 `6861`，均无残留监听。保留 `temp/` 供审计复现，目录内仅为本轮生成的隔离数据；删除这些数据不会影响用户日常环境。未对日常 DSH、Codex CLI、系统 Node 配置或正式源代码进行更改。
