# W2 暂停状态（非完成报告）

日期：2026-12-20 Asia/Shanghai。W2 执行目录：`w8w2-20261220-115145-clean`。本文件记录中断状态，**不是 W2 完成结论，也不是 A/B 可用制品交付**。

## 已完成

- 完整阅读 `handoff/08-windows-w2.md`、根与 `main/AGENTS.md`、工作空间 README §7、项目继承提示、W1 报告、W1 实际 rc.4 packaged-runtime 安装日志，以及 `handoff/README.md` §4 的主控勘误。遵守只做 Windows 原生；未连接 NAS、未用 WSL/Docker/Linux；没有触碰用户 Desktop 日常 profile。
- 检查 main HEAD `952447f9eda5ad6f388d12484fc1238dfe413d06` 且 clean；第七轮 final 与 W1 复原 worktree 均保留 60 项既有候选差异；旧 W1/W7 树未改。
- 新建本批隔离目录；从 W1 A 复制五个原样 tgz，并校验 name/version/size/SHA-256。生成 B 四个功能包时，在 package.json 保留原 Node 要求、完整 Peer、其他字段，单独增加精确 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`；Plugins All A/B SHA 相同。初步比较显示 5 包 member path 数和 file set 相同、实际字节内容差异限定为四个功能包的 package.json。
- 在 W2 最小 Notifier 对照中，rc.3 A、B 官方 manager add 均 exit 0；rc.4 A 官方 packaged Desktop CLI add exit 1，列 10 条 rc.3 peers并回滚；rc.4 B 同一官方 packaged Node/pnpm 的 add exit 0，profile 中有 B Notifier、B lock/Peer/engines 和无 exemption。rc.3 A/B 的 DSH `--dump-config` 及 200 HTML/boot graph 记录存在，但不能作为浏览器 JS 执行或插件实际业务加载证据。

## 阻断：B 制品的 archive metadata 不符合 W2 acceptance

B 首次通过在 Windows 文件系统解压、编辑 JSON、再用系统 `tar -czf` 生成。后续用 Python tarfile 对 A/B 实际 tgz成员比较 SHA256、size、mode、mtime，结果揭示：四个 B tarball 的所有文件权限 mode 与 A 不一致（A 通常 `0644`，B 为 `0666`；例如 Notifier 172 files 均出现 mode 差异）。这违反 W2 提示 §15 的“完整清单、内容、权限及 JSON 语义仅有预期字段变化”要求。B 文件内容 hash与大小除 package.json外一致，但 mode差异使 B 组目前不合格。

差异报告（初版详列 mode/mtime）：

- `../w8w2-20261220-112731/diffs/dsh-notifier-tarball-diff.json`
- `../w8w2-20261220-112731/diffs/dsh-mcp-manager-tarball-diff.json`
- `../w8w2-20261220-112731/diffs/dsh-provider-usage-tarball-diff.json`
- `../w8w2-20261220-112731/diffs/dsh-verify-isolated-tarball-diff.json`
- Plugins All 内容/元数据本体未变，A/B SHA 相同 `E59629DC343B01C1BDE6D2C9CB2C89C3A4A5B632C6B63C5EDE32FEC72C5DE1D5`。

W2 prompt 要求遇到无法保证回退/来源或有效制品时暂停受影响路径，不尝试第二种重打包方法；故**不能重新压制/归一化 mode后继续**，不能用当前 B 的 rc.4 add exit 0、运行记录或 A/B 差异作为正式 W2 有效证据。A组不受此问题影响，但为了对照变量受控，本批不扩大后续 W2 场景。

## 仍未完成/不得当作通过

- rc.4 A gate rejection、B gate acceptance虽有真实命令输出，B归档元数据缺陷意味着本轮无有效的 A/B 对照结论。
- rc.3 B clean install已取得 exit 0；rc.3 A/B Host HTTP 200 仅配置HTML/boot graph证据，未执行浏览器 JS/Notifier业务。rc.4 B Host启动操作因 Electron runner等待/进程管理观察不可靠，不能声称 Host启动、插件active或reload后状态已测。
- 未启动其它三包的A/B官方单包安装、Plugins All A/B、追加安装、依赖冲突/重复宿主/缓存污染、重启、升级 rc.3→rc.4/回退、合成数据完整性、未声明宿主版本拒绝等有效对照。
- 未核实 `engines.dsh`在临时 manifest上能否保持打包权限模式；不假定系统tarball默认就是再打包的可接受方式。
- 没有 W2 README/results/矩阵完成品，没有 W2“进入 W3/交 Linux”决定。

## 下一位 W2 执行者应做

1. 先读本批与较早 `w8w2-20261220-112731` 下的文件、日志和 W1/主控勘误；保持现存A/B包、profile、锁、缓存、logs只读，不删除或重用。
2. 在一个新 W2 unique run中，从 W1 A原样 SHA开始，独立重建B副本；第一步用 archive-aware manifest-only writer从原 tar成员复制 member mode/mtime/uid/gid/owner，不依赖 Windows loose-file 默认 mode，然后在打包前后对A/B逐成员比对。若无法使“只有 package.json 的 engines.dsh 字段不同、其余路径/内容/权限/metadata均一致”这一条件成立，立即停止，不用第二种压缩方法。
3. 若有效B件获证且条件满足，建立全新 profile/home/cache和空态快照，统一同宿主工具链做 rc.3 和 rc.4 Notifier A/B。先满足W2 §21–22再按顺序扩大；每一步后核验 manifest/lock integrity/resolution路径、enable/composition、Host startup、bundle实际运行和进程/端口清理。不能将 HTTP HTML/boot graph引用计作插件加载。
4. 不修改 `main/`、W1/worktrees及正式包；不使用 allow-version；不做 Windows/Linux之间的共用profile；不进入W3、Notifier UX、Linux、Docker或其他平台；不提交/推送/发布。

所有进行中的实验宿主均已停止；运行目录、W1 A与初步B tar、profile和日志保留。W2 当前状态：**已暂停，因B archive permissions mismatch阻断，结论待完成。**