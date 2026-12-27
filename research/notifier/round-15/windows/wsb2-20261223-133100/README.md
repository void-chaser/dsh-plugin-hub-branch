# R15-WSB2 + R15A.5 工作批次

本目录记录第十五轮 WSB2 环境/停机链和 Notifier 验收工具副本的校准工作，范围与结果见 [REPORT.md](REPORT.md) 和 [STATUS.md](STATUS.md)。

结论包括一场真实禁网 Windows Sandbox 基础 smoke和受限离线回归；另外一次物理宿主回环接收器 probe 越出任务书要求的来宾范围，不计入验收。未完成 Edge/DSH 空载环境、正常 DSH 停机与二启，工具副本未获送测资格。禁止把本批副本用于 R15B，禁止安装或启动 Hub 插件。

- `env/`：保留 WSB2 环境输入副本与读回资料；真实基础 smoke 的配置/结果在 `runs/smoke-1/`。
- `notifier/kit/`：R15A.4 工具的独立新副本及增量修订。
- `notifier/evidence/`：固定 18/24 组只读复判脚本副本；原定义未修改。
- `guest/`：停机取证与二启门修订的副本；其中新 driver 未在来宾执行，只做了语法与纯函数受限离线检查。
- `evidence/`：受限离线 14 项结果及原始输出、10 项停机门自检、固定复判摘要、WSB2 前置/Smoke 与清场回执、以及执行偏差记录。
- `runs/smoke-1/`：一场真实 Sandbox 基础 smoke；未生成真实 Edge/DSH runtime run，未二启。
