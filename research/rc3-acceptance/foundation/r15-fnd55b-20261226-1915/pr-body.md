Refs #8 #9 #10 #11 #12

## 说明

收敛 Windows 门禁工具链在固定 Node/pnpm 入口下的执行形态，并补齐聚合 Verify 激活配置契约与最低 DSH rc.3 运行版本声明，保持离线可验证和 fail-closed 语义。

## 改动

- 36 个文件，范围集中在 scripts/gate、scripts/lib、scripts/test、根文档、聚合 patch 与 3 个包的 package.json engines 声明。
- 新增 `aggregate-config-contract.ts`、`dir-imports-path.ts`、`pnpm-cli.ts` 及对应测试和 Windows POSIX fixture；补登 `scripts/README.md` 索引。
- `scripts/gate/aggregate.ts` 仅保留已核实 Verify provider 的激活配置，YAML `!!js` 保留为 `TaggedJsExpression` 不求值。
- 不包含未验收单包源码、`packages/dsh-notifier/**` 或 `scripts/data/dir-imports-baseline.json`。

## 验证

- 固定 Node v24.22.3、pnpm v11.21.0 离线构建通过。
- 静态、契约、格式、lint 与定向脚本自测通过；定向测试 355 passed、1 skipped、0 failed。
- 提交后 `ci-face-coverage` 与 `mjs-freeze-guard` 11 passed；提交前后红线门禁均为 `changedFiles=36`、exit 0。
- 真实 lefthook `pre-commit` 与 `commit-msg` 均通过。

### 客户端改动截图证据（勾选式）

- [x] **不涉及客户端改动**（未改动 `src/client/**`、`src/client/style.css`、客户端产物 `lib/client.js`）
- [ ] **涉及客户端改动**，已在隔离环境实测并归档截图
  - 包内路径：
  - 覆盖场景：
  - 仅插件 UI 截图，不含整窗 / 本机环境 / 凭据
  - issue 评论与 PR 双向引用
