# Windows 测试失败复核

## 原始命令与结果

| 命令 | Node | 原始结果 | 复核 |
|---|---:|---|---|
| `pnpm test` | 26.15.0 | FAIL：747 PASS、2 FAIL、4 SKIP（753 项） | 同样在 Node 24.22.3 运行，汇总完全一致；两失败均与 Windows 平台语义断言有关 |
| `pnpm test:scripts` | 26.15.0 | FAIL：1342 PASS、168 FAIL、2 SKIP（1512 项） | `logs/pnpm-test-scripts-node26.log`；逐失败测试块生成签名分类。未在 Node 24 重跑 |
| `pnpm pack:check` | 26.15.0 | FAIL：五个包检查调用均报 `spawnSync pnpm ENOENT` | Windows `pnpm.cmd` 是 shell 脚本包装器，`spawnSync('pnpm')` 不会按交互 shell 的 PATHEXT 规则可靠解析它 |

## 169 项到 168 项变化

第一轮脚本套件记录为 1341 PASS、169 FAIL、2 SKIP；第二轮 Node 26 重跑为 1342 PASS、168 FAIL、2 SKIP。少 1 项失败并未被归因于产品变化或 Node 升级；属于测试执行波动/环境差异，需在受控 Windows 与 Linux 基线上复跑确认。当前 168 项按失败文本和测试位置分类如下，分类用于调查，不是对所有失败根因的最终证明。

| 分类 | 项数 | 判定 |
|---|---:|---|
| Windows 路径分隔符断言 | 40 | 测试对 `/` 与 `\\` 的预期不一致；待逐项确定夹具与产品路径输出契约 |
| 未分类 assertion/fixture | 74 | 未确证根因，不能假定为平台假红或真实缺陷 |
| Bash/POSIX 可执行文件不可用或被阻止 | 8 | 环境/沙箱信号（例如 `spawnSync bash EACCES`）；仍需在允许执行 bash 的 Windows CI 复核 |
| Windows 沙箱 symlink 权限 | 28 | 临时夹具创建 symlink 收到 `EPERM`；平台权限限制，不等于插件 symlink 行为无缺陷 |
| Windows 临时目录/路径夹具 | 3 | Windows drive 路径被按相对段拼接等夹具行为 |
| 外部/POSIX 工具差异 | 12 | POSIX 工具假设或本机工具行为不一致；需明确哪些属 test fixture |
| Windows 子进程可执行文件解析 | 3 | `.cmd` 包装器/子进程入口解析差异 |
| **总计** | **168** | 其中 74 项未查明，且其余也需基线确认 |

`pnpm pack:check` 的兼容调用使用本地临时 Node preload，将 `spawnSync/execFileSync('pnpm', ...)` 转到明确的 Node 可执行文件与 pnpm CLI JS 入口；为 Windows `bsdtar` 去除其不支持的 GNU `--force-local` 参数。兼容调用的五包检查 PASS，但它不改变原始命令 FAIL 的结论，也不是产品实现修复。

## `pnpm test` 两项失败

1. Notifier toast 脚本路径测试：Windows 返回带反斜杠的路径，断言期待 POSIX `/`。这与路径归一化/测试预期有关；是否存在运行时路径缺陷尚未证明。
2. Provider Usage 文件权限测试：代码传入 POSIX `0600`，Windows `stat.mode` 不保留该 Unix 权限语义，观察值为平台默认 mode。必须单独验证 Windows ACL 最终访问控制，不能据此宣称敏感文件权限安全，也不能直接认定 ACL 已不安全。

## Node 版本影响

`pnpm test` 两个版本结果一致，因此本次这两项没有观察到 Node 24→26 的影响。`test:scripts` 只在 Node 26 执行，Node 版本影响为 **NOT TESTED**。版本升级没有解决 `pnpm` 子进程解析及 Windows 权限/路径问题。

## 后续要求

- 在真实 Windows 与 Linux runner 上使用同一提交复跑 168 项，并保留各失败 stdout/stderr 和测试 ID。
- 74 个未分类项逐项比对；没有证据前保持未查明。
- 记录 Node 24/26 的完整脚本套件对照。
- 对 `0600` 用 Windows ACL 工具只读核验最终主体/访问权限；不要仅断言 POSIX mode。
- 给原始 pnpm 命令和兼容调用方式分别保留状态与日志。
