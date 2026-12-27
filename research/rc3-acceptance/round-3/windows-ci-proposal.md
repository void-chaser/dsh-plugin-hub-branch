# Windows CI 方案（对应 Issue #14）

> 性质：仅方案与可落地 YAML 草案。**本轮未修改、未新增任何 workflow 文件，未改分支保护、未提交、未推送。** 由维护者评审后再落到 `.github/workflows/`。
> 依据：`round-3/test-matrix.md` #10–#15、#39、#41；`round-3/issues.md` R3-01/R3-11；`round-2/windows-failure-analysis.md`。

## 1. 先解决的事（不先把这些变成绿，就无法靠 CI 门禁）

| 追踪 | 现状（rc.3，2026-12-17） | CI 上必须达到 |
|---|---|---|
| #10 pnpm/Bash/tar 子进程 | `node pnpm.mjs run pack:check` 仍 `spawnSync pnpm ENOENT` ×5；无 pnpm PATH 的 `dsh plugin add` exit 1；加 pnpm shim 后可工作 | 原生 Windows runner（`pnpm` 在 PATH）上 `pnpm pack:check` 直接 PASS；再单独有断言证明 `spawnSync(pnpm)` 可解析，不能靠 preload 转换器掩盖 |
| #9 路径/跨盘 | 本轮未取得新独立证据；`test:scripts` 中路径分隔符类失败仍在 | 统一比较经 `path.resolve` + `path.relative`（或 `pathToFileURL`/realpath）后比较；新增 C:/D: 跨盘、junction/symlink、大小写不敏感盘场景 |
| #11 缺失入口的反向测试 | 本轮未重跑 | `surface-extract-lib.test.ts` 不再移走真实源码入口；用 `mkdtemp` 夹具或在临时拷贝里验证；并行时其它测试不能见到半截树 |
| #12 链接夹具 | 本轮 `test:scripts` 日志仍有 25 处含 symlink 的 EPERM（总 EPERM 54 次） | 先能力探测：允许则跑实体断言；不允许则**显式**报“环境缺乏符号链接权限/跳过原因”，在 GitHub Windows runner 上强制要求能力存在，不能静默通过 |
| #13 文件权限 | `pnpm test` 仍 2 FAIL（paths.test.ts:78；atomic-write.test.ts:60）。本轮真实 DACL 显示 temp home 下文件继承 `Authenticated Users:(I)(M)`、`Users:(I)(RX)`（R3-11） | win32 不跑 POSIX mode 断言；新增“写后取实际 DACL”测试（要求仅 owner/SYSTEM/Administrators，或按产品选择收紧）。POSIX 的 0600 断言继续在 Linux runner 上真跑 |
| #15 隔离安装 | 本轮官方 add 在 PATH shim + web 模板下 PASS；A/B/C 也 PASS | CI 使用原生 pnpm 跑三条安装路径：A(tarball npm)、B(loopback registry 仅聚合包)、F(official add)；起真实 DSH 并用 HTTP/标题断言，最后回收进程树 |

另：本轮还发现 R3-01（verify-isolated `--browser` 的 Edge 在就绪后即死）与 R3-04（`--audit` 误报 sessions）。Windows CI 若计划把 verify-isolated 含浏览器路径纳入，先修 R3-01 并加回归；否则 CI 只跑无 `--browser` 的隔离启动/清理路径，不能假装已覆盖。

## 2. 建议的 Job 拓扑

| Job | Runner | Node | 内容 | 何时阻断 |
|---|---|---|---|---|
| `unit-linux` | ubuntu-latest | 24.x、26.x | `pnpm install --frozen-lockfile` → `pnpm build` → `pnpm test`（POSIX 断言真跑） | PR 必过（rc 线） |
| `unit-windows` | windows-latest | 24.x、26.x | 同上：构建、`pnpm test`；JUnit 报告上传 | blockers 修完后 PR 必过；在修复期单独状态，不用 `continue-on-error` 伪装绿 |
| `scripts-windows` | windows-latest | 26.x | `pnpm test:scripts`；失败签名按测试文件聚类上传 | 修完 #9–#12 后 PR 必过；可 nightly 先试运行 |
| `pack-windows` | windows-latest | 26.x | `pnpm build` → `pnpm pack:check`（原始命令）→ 上传五个 tgz 及 SHA256 | PR/pack 必过；禁止用 shim/兼容预加载器替代 |
| `install-windows` | windows-latest | 26.x | 取 pack 产物，分别跑 A/B/F 安装，起 DSH 302/303/200 请求并打开页面 | PR 必过（#15/#14 核心） |
| `links-acl-windows` | windows-latest | 26.x | symlink 能力探测、链接测试；DACL 断言；`git config core.longpaths true` | 修完 #12/#13 后 PR 必过 |
| `node24-control` | 两个 OS | 24.x | 至少全量 unit + `test:scripts` | nightly，或 PR label 触发 |

运行成本：Windows runner 约为 Linux 1–3 分钟/并发作业；`unit-windows` 与 `scripts-windows` 可共用安装缓存但独立 job 便于定位。PR 默认跑 Node 26 单版本；nightly 跑 Node 24+26 全矩阵。

## 3. 关键步骤（草稿，未执行）

```yaml
name: windows-ci
on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "17 19 * * *"
  workflow_dispatch:

permissions:
  contents: read
concurrency:
  group: windows-ci-${{ github.ref }}-${{ github.event_name }}
  cancel-in-progress: true
env:
  DSH_TELEMETRY_DISABLED: "1"
  CI: "1"

jobs:
  unit-windows:
    strategy:
      fail-fast: false
      matrix:
        node: ["24.x", "26.x"]
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4          # 版本从 package.json packageManager 读
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node }}
          cache: pnpm
      - name: git config
        run: |
          git config --global core.autocrlf false
          git config --global core.longpaths true
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm test
      - name: upload reports
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: unit-windows-${{ matrix.node }}
          path: |
            reports/**
            **/junit*.xml

  scripts-windows:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: "26.x", cache: pnpm }
      - run: git config --global core.longpaths true
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm test:scripts
      - if: always()
        uses: actions/upload-artifact@v4
        with: { name: scripts-windows, path: "**/*.log" }

  pack-install-windows:
    needs: [unit-windows]
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: "26.x", cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm pack:check
      # 此处调用仓库既有/待补的打包与隔离安装驱动脚本；本轮只验证了本地脚本，不是此 YAML。
      # 在 ${{ runner.temp }} 下做 A npm install、B loopback registry、F 官方 add；
      # 起 DSH --host 127.0.0.1 --port 0，等待 URL，HTTP 断言后 taskkill /PID /T /F。
      # 令牌 URL 不得直传 artifact/PR 评论；日志用脱敏函数。

  cross-drive-links-acl:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: "26.x", cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - name: cross-drive paths
        shell: pwsh
        run: |
          # GitHub Windows runner 工作目录在 D:，系统盘在 C:；分别建临时目录做跨盘断言
          $a = Join-Path $env:RUNNER_TEMP "cross-drive-a"
          $b = "C:\r3-cross-drive-b"
          New-Item -ItemType Directory -Force -Path $a,$b | Out-Null
          # 由 node 测试断言；待补的 CI 驱动脚本名按实际实现调整
      - run: node scripts/test/run-link-suite.mjs
      - run: node scripts/test/run-windows-acl-suite.mjs
```

> 上面 `scripts/test/run-link-suite.mjs`、`run-windows-acl-suite.mjs` 是**待补的 CI 驱动脚本名**（仓库当前可能不存在，维护者按实际实现改造）；本轮未新增这些文件，也未测该 YAML。它只是接线的起点，不是已通过的 workflow。

## 4. 关键设计说明（按问题）

- **#10 可执行文件解析**：`pnpm/action-setup` 会把 `pnpm` 放到 PATH，因此在 `pnpm run` 脚本里 `spawnSync(pnpm)` 应能按 PATHEXT 解析；CI 必须验证**原始**命令而不是 preload。`pnpm test:scripts` 的 Bash/POSIX 用例在 GitHub runner 上有 Git Bash，仍失败的用例需要用 `shell: bash` 步骤显式给 PATH 或证明不适用。tar：优先用 runner 自带 bsdtar；不要给 GNU 专用 `--force-local`。`pnpm pack:check` 的 5 个包逐个断言 exit 0。
- **#9 跨盘**：Windows runner 的工作目录与 `RUNNER_TEMP` 通常在 D: 而系统盘在 C:，可直接覆盖 `path.relative(Cx, Dy)` 返回绝对路径的边界；不要用 `startsWith` 比较，按路径段语义比较。补 junction 与 symlink 两类（symlink 需权限，见 #12）。长路径用 `core.longpaths` 加长路径前缀的测试。
- **#11**：测试的“移走真实入口”用桩须在每测试自己的 `mkdtemp` 内；不可共享写仓库源文件。若要在进程内模拟，使用依赖注入或子线程加载 `memfs` 替代，禁止改工作树。CI 不能靠 `--no-file-parallelism` 回避。
- **#12**：在 GitHub hosted runner 上是管理员/支持 symlink；本地开发者可能 EPERM。测试 helper 的规则：路径创建失败 → 若 `EPERM/EACCES` 且平台无 symlink 能力 → `it.skip` 并输出明确原因（不是 pass），CI env `CI=1` 要求能力必须存在，否则 fail。不要把真实产品行为失败也归成“权限不足”。
- **#13 ACL**：现在 `atomic-write.test.ts` 的 `statSync(file).mode & 0o777 === 0o600` 在 Windows 永远拿 0o666，应该平台分支：POSIX 继续走 mode；win32 走 `Get-Acl`/`icacls` 或 Node 原生 API 读取 DACL 主体，断言“除 owner/SYSTEM/Administrators 外无可读主体”。本轮实测 product 在宽松父目录下继承 `Users:(RX)`、`Authenticated Users:(M)`，实现上需要先收紧（或在 README 明确不保证 0600）。Windows CI 要加该回归。
- **#15 / #14 安装**：不要用我们 round-3 的 `pnpm.cmd` shim 作为 CI 答案；它只是本地对照。CI 先 `--from-default-profile web --dump-config` 获得 web 模板，再加包（round-3 已证不加模板的薄 profile 无 web-app）。安装后起 DSH 必须断言页面/插件/路由，而不是仅 exit 0。所有临时目录用 `${{ runner.temp }}`，每个 job 独占；结束 taskkill 后确认端口关闭、子进程消失。
- **安全**：workflow 只 `contents: read`，不改 issue/tag/版本；不明文回显带 token 的 DSH URL；用现有脱敏 helper（`cleanLine`）处理日志；不上传含令牌的状态文件。不设置任何真实 DEEPSEEK/OpenAI key secret；真实外部模型测试不在 PR 门禁中。

## 5. 落地顺序与验收门槛

1. **P0 工程阻塞**：`pnpm test` 在 Windows 绿（先修 #9/#12/#13 的测试与实现），随后 `pnpm test:scripts` 全绿或逐项有明确豁免登记；`pnpm pack:check` 原生 PASS。
2. **CI 在线（观察模式）**：新增 workflow，先允许发出红叉但不阻断合并；把所有失败归类到 #9–#13 并收敛到 0。
3. **转阻断**：PR 要求 Windows job 绿 + Linux job 绿；保护规则由维护者改。Nightly Node24/26 全矩阵，失败开 issue。
4. **验收判据**：#14 关闭的条件=在真实 `windows-latest` 的 run 链接里能看到 build/test/pack/三种安装/隔离启动/清理全绿，且失败日志可下载、无环境豁免漏网。仅本机 shim 成功≠关闭 #14（本轮未关闭）。

## 6. 本轮未做

- 未创建/修改 `.github/**`；未运行该 YAML；未注册 runner；未改 issue #14 状态；未做 GitHub Actions 的实际计费评估。
- `windows-latest` 可用性与路径盘符按 GitHub 文档/常用镜像假设撰写，接入前需在首次 workflow_dispatch 后按实际 runner 验证（如 D: 盘存在性、Git Bash、symlink 权限）。
