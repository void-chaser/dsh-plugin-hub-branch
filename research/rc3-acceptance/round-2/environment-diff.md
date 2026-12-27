# 环境差异与版本核验

## 版本事实

| 项目 | 第一轮基线/结果 | 第二轮实际值 | 证据与说明 |
|---|---|---|---|
| 系统 Node | `24.22.1`（第一轮记录） | `26.15.0` | `where node` 首项 `D:\Apps\NodeJS\node.exe`；`node -v` 输出 `v26.15.0` |
| 对照 Node | DSH Electron Node `24.22.3` | `24.22.3` 对照运行时 | `pnpm test` 使用独立对照 Node；未改系统 PATH 或日常 DSH |
| npm | 第一轮未作为安装运行时 | `12.2.1` | `npm -v`；A/B 安装显式使用 npm CLI JS 入口和 Node 26 |
| pnpm | `11.25.0` | `11.25.0` | `pnpm -v`；锁文件声明仍为仓库指定版本，pnpm frozen/offline 安装无变更 |
| DSH | Desktop Electron 路径导致 home 偏离 | `@deepseek-ai/dsh@0.3.0-rc.3` | 固定绝对入口 `research/rc3/node_modules/@deepseek-ai/dsh/lib/bin.js`；未将 Desktop `dsh.cmd` 作为主要入口 |
| Cordis | `4.2.1` | `4.2.1` | 本地 DSH npm 依赖元数据 |
| 测试提交 | `952447f9...` | `952447f9eda5ad6f388d12484fc1238dfe413d06` | `main`、`origin/main`、验收工作树均一致；工作树 detached HEAD |

## 结果差异

- `pnpm test`：Node 26.15.0 与 Node 24.22.3 的汇总相同：753 项中 747 PASS、2 FAIL、4 SKIP。版本升级未消除两项 Windows 语义失败。
- `pnpm test:scripts`：仅在 Node 26.15.0 运行，1512 项中 1342 PASS、168 FAIL、2 SKIP。没有 Node 24.22.3 的完整对照，不能归因这 168 项与 Node 版本无关。
- 原始 `pnpm pack:check`：Node 26.15.0 下仍失败，五个包均报 `spawnSync pnpm ENOENT`。兼容调用器明确指定 Node 与 pnpm CLI JS 入口后，五个包检查完成；该结果归为“兼容调用方式通过”，原始命令仍为 FAIL。
- `pnpm build`：Node 26.15.0 下成功。工作树依赖安装以 `--offline --frozen-lockfile` 成功完成。
- 真实宿主：两套新临时 home 均由 npm 版 DSH 入口启动，监听地址限定 `127.0.0.1`，随机端口分配。A/B 的 HTTP 首次响应为 303；A 的 Edge 截图实际显示 Web GUI。这里的 303 与截图均不证明插件设置或业务流程通过。

## 源码与制品

构建与 tarball 均来自验收工作树提交 `952447f9...`；五包仍为 `@wingsky-1/*@0.2.13`。完整 SHA-256 见 `logs/pack-local.json`。B 的临时 registry 仅返回本次本地 `artifacts/` tarball：请求日志确认聚合包请求了四个 scoped 依赖元数据，并下载了对应本地 tarball；没有向 npm 公网解析这些四个包。

## 结论

系统 Node 升级成功，实际版本是 `26.15.0`。本轮现有失败更符合 Windows 路径、进程入口、工具与权限语义差异；`pnpm test` 对照没有显示 Node 版本影响。由于脚本套件没有 Node 24 的对照，尚不能排除其部分失败受 Node 26 行为影响。
