# lab-host Linux 验证机只读预检 · 2026-12-18

第六轮 A 已完成。经 private-network 路由、严格主机密钥校验和指定密钥非交互登录，确认 lab-host。未变更远端配置或部署软件。未验证外网下载、实际构建、容器服务状态或发行门禁。

## 实测

- Debian 12 bookworm，x86_64，glibc 2.36，6 个可用逻辑 CPU，内存 7.8 GiB，采样时可用 4.8 GiB。
- 系统盘 ext4 空余 44 GiB，含 home、/tmp。/vol1 Btrfs 空余约 3.4 TiB，/vol2 Btrfs 空余约 23 GiB，挂载带 ssd 标记。未实测吞吐和配额。
- /vol1/1000/Projects 和 /vol2/1000 当前账号可写可进入，挂载未见 noexec。旧 Projects/dsh-notifier 为空，保留。两个建议路径均未占用。目录权限由只读查询判断，未写探针文件。
- Git 2.39.5、jq 1.6、Bash 5.2、curl、tar、xz、rsync、make、gcc、g++、Python 3 存在。当前 SSH PATH 未发现 node、pnpm、corepack。Docker CLI 28.5.2 已有，当前账号访问守护进程 socket 被拒，未提权。

## B 阶段建议，待维护者授权

1. Windows 保留 DeepSeek 和调度，SSH 只执行 Linux 工具。首选一次性 Ubuntu 环境，由维护者通过已有容器管理渠道配置，容器内用普通用户，不映射 Docker socket、日常 home 或无关 NAS 数据，不开放端口。预算先用 2 CPU、3 GiB 内存、串行任务，根据峰值调整。先核对镜像存储所在卷和剩余空间。
2. /vol1/1000/Projects/dsh-plugin-hub 用作制品与脱敏报告归档。/vol2/1000/dsh-ci 用于工具缓存和单次工作目录，先估算镜像、依赖和检出空间，空间不足改到 vol1。共享缓存仅限依赖，基线与候选分开，临时目录放在 Git 检出以外。禁止覆盖旧目录。
3. 低变更备选为 Debian 用户态 Node 24 + pnpm 11.21.0（仓库 packageManager），不改全局环境。当前账号具有管理权限，直接执行依赖脚本缺少容器隔离，优先使用受限账户。WSL 可补 Linux 对照，独立于 NAS。三者均不可代替托管 CI 最终结果。
4. 首次先验证 Git 元数据、锁文件、模拟 gh 隔离、目录导入和 verify:npmlayout，再跑代表脚本及非发布门禁。仅传可核验的干净基线和指定补丁，不带凭据、旧 node_modules 或日常 profile。无需在 NAS 安装 DeepSeek 或启动 DSH Web。回传日志后仅移除本次自建的临时资源。
