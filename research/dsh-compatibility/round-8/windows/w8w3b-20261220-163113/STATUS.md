# W3-B STATUS

- RUN: `w8w3b-20261220-163113`
- 当前状态：全部授权取证、单变量对照、进程清理、归档与报告已完成；准备更新并回读 `handoff/README.md` 后停止。
- 完成汇总（15 项执行退出码全部为 `0`）：
  - `rc3-single`、`rc3-all`、`rc4-single`、`rc4-all` 四槽常规随机 ID 运行均 `mcp__*` 可见 `0`、允许/禁用/重启禁用/重启用/UI `A→B→A` 归属/重启均符合契约；`rc3-all` 与 `rc4-all` 均观测到 `floatOccluded: true`（BUG-MCP-02）。
  - `mainView` 警告在全部 4 槽 × 5 次冷加载/刷新窗口稳定出现 `1` 次（20/20），在会话切换及正常操作期间 `0` 次，不影响绑定且与 BUG-MCP-01 无关。
  - 单变量对照 `rc3-disc-control` (`oC9T1AVzO3E0`) 拦截生效；`rc3-disc-underscore` 与 `rc4-disc-underscore` (`oC9T1AVzO3E_`) 在双 RC 均复现 5 个原始 `mcp__*` 工具暴露、允许态直呼执行、及 **`tool-disable` 禁用后仍绕过直呼执行**（BUG-MCP-01 根因确证：`idOf` / `splitRegisteredName` 使用 `indexOf("__")` 对末尾 `_` 或内含 `__` 的 12 字符 base64url 随机 ID 截断失配 `ownsServerId`）。
- 停止线遵守：未修改产品源码/正式清单/锁/官方宿主/候选，未进入 W3-C 或其他平台；无遗留进程与监听端口。
