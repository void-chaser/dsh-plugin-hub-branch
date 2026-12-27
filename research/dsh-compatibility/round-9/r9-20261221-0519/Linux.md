# 第九轮同候选 Linux 最小复核清单（未执行，需另行授权）

只核验本批 [五包](candidate/) 与 [SHA256SUMS](SHA256SUMS)。源码身份 `058cb058f0258bce7c1da715727a9d668501283b`（tree）。不得将旧包、旧树或旧结果标为本轮实测。以下沿用[第八轮续接隔离要求](../../../../handoff/17-linux-r8-l3c-resume.md)，不是启动授权。

1. 用户另行交办后，严格校验 SSH 主机与路径、容量、旧 runner 停机状态、心跳、空队列及无在途进程。核对旧冻结清单 `6386150f5d5c3604182fe0df3176b159c96e6e5f7e87b63f5d53af488c7c1f46`、第八轮实际镜像完整 ID（前缀 `sha256:9447cd10`）、Node 24.22.3、pnpm 11.28.5、Cordis 4.2.1、官方双 RC 宿主锁及各自自带 web-app 版本。旧 prepare.ok 只说明旧环境，不伪造新源码准备标志。缺失或漂移即停；不拉取、重建、联网 prepare 或重复 L1/L2/L3。sudo 只由用户本人执行。
2. 保留旧批只读。独立新批、新槽、新队列和报告目录，路径已存在即停。以已修 CLI 和 Usage 探针的补跑副本为参考，差异审查、语法和 Compose 渲染后重算脚本、五包、SKILL、Verify 入口及作业清单 SHA-256，更新树号、断言与汇总输入。新包按字节传输，远端复算，禁止重打包或借旧哈希放行。只读挂载核实过的宿主、输入和作业；可写缓存另复制。原 runner.sh 串行校验队列，禁用 docker exec 绕过校验，不并跑，不写历史目录，不跨符号链接。
3. 核实 `network_mode: none`、无默认路由、UID:GID `1000:1001`、只读 rootfs、cap_drop ALL、no-new-privileges、Seccomp、无 Docker socket/宿主端口、2 CPU/3 GiB/512 PID。隔离 HOME、DSH_HOME、缓存与临时目录，无真实凭据/外部模型。令牌仅用于本批回环访问，日志先脱敏。
4. 先 rc.3 再 rc.4。各用新 profile，官方安装本地 All，覆盖同版本依赖到同批五包 `file:`；核查锁、SRI、实际文件、四包下限，无公开源和豁免。保存安装原状。**在首次启动之前**确认同版宿主自带 `@deepseek-ai/dsh-web-app`，仅在隔离 profile 使 bundles 按 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`@wingsky-1/dsh-plugins-all` 排列，不安装额外包。参考 [Windows 装配前](rc3/installed.json)与[装配后](rc3/web.json)。启动参数 `--profile <profile> --host 127.0.0.1 --port <free> --no-open`，不前置 `web`。同一 profile 初启、停止、重启，确认实际端口、身份、就绪和释放。
5. 每次检查四包激活，真实 session 的 skills/list 中 Verify 恰一条、可调用、路径及哈希正确；Notifier health/config、MCP health/servers、Usage health/stats 检查业务响应。保留已有保留键负例、旧数据保留和假凭据不外泄断言（inspect 传 file，select 传 adapterName）。不以 HTTP 200 替代审批、权限或真实投递证据；无浏览器不得声明 UI 通过。
6. 从各自已安装目录执行 Verify `--json --port 0 --no-build --probe-provider-usage <已安装 Usage 目录>`。两版均要求版本正确、ready、exit 0、cleanup done、无进程/端口/临时残留、外部哨兵不变。无凭据 skip 单列未测。不存在路径应在 plugin add 失败 exit 1 并清理；非法及低版本仍拒绝。旧 rc.4 exit 2 不再成功，rc.5 仅规则放行。观察内测声明提取警告和历史 npm 跳过脚本，不擅自改宿主。
7. 任一失败停止后续投递，保留断点和部分证据。只汇总本批已核哈希的新结果，不拼接旧 060。无论成败按授权正常停本批 runner，复核退出码、队列、挂载、进程、端口和旧批摘要；不删除容器、镜像、卷或历史证据。提交脱敏日志、哈希、差异、双平台对照与未测项给主控，不自动进入发行。
