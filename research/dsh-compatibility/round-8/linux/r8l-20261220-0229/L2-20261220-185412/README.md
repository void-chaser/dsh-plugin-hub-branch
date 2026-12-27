# 第八轮 Linux L2 专项报告：候选输入核验、宿主与依赖审查及停点裁决

- **批次规划**：`r8l-20261220-0229`（仅本地规划标识，未在 lab-host 创建目录）
- **运行目录**：[L2-20261220-185412](.)
- **状态档案**：[STATUS.md](STATUS.md) · [manifest-r8l-l2.json](manifest-r8l-l2.json) · [local-verification.json](audit/local-verification.json) · [local-host-inventory.json](audit/local-host-inventory.json) · [tree-diff-base-to-w3bfix.tsv](audit/tree-diff-base-to-w3bfix.tsv)
- **执行日期**：2026-12-20（Asia/Shanghai）
- **执行模式**：单 Agent 串行（原生子 Agent 工具本会话禁用）

> **核心结论（诚实停点）**：**插件源码候选链与五包实验制品 `group-B-w3bfix` 已在本地 100% 核验就绪；但官方 Linux `0.3.0-rc.3` / `0.3.0-rc.4` 宿主材料与离线依赖锁定闭包尚未就绪，因此严格按 L2 门控停在本地——未连接 lab-host SSH、未探网、未下载、未同步远端、未启动任何容器。不得将本轮准备核验表述为 Linux 验证通过或双 RC 正式支持。**

---

## 1. 五项独立判定

| 判定问题 | 结论 | 依据 |
|---|---|---|
| 1. 插件候选输入（源码链 + 五包实验制品）是否就绪？ | **是（就绪）** | 基线 `952447f9`、`baseline.bundle`、6 份补丁、tree `a62a2539…`（74 项差异）、`group-B-w3bfix` 五包字节/SHA-256/SHA-512 SRI/mode/来源全部一致，0 失配 |
| 2. Linux 官方双 RC 宿主材料是否就绪？ | **否（未就绪）** | 本地无 Linux `0.3.0-rc.3`/`0.3.0-rc.4` 宿主归档或 `pnpm-lock.yaml`；`rc.4` 无任何 Linux 来源/integrity；`r6l` 控制层仅支持单 P 且缺双 RC 离线闭包与浏览器 |
| 3. 远端 lab-host 环境是否具备启动条件？ | **未核验 / 暂不具备** | 因宿主材料与依赖锁定方案未就绪，按 L2 门控未执行 lab-host 只读 SSH 预检（严禁复用 `r6l` 的 `READY TO BOOTSTRAP`） |
| 4. 是否建议立即进入 L3？ | **否（不建议）** | 须先完成缺口补齐与 `r8l` 控制层定稿，并完成 lab-host 只读预检后，再按阶段申请 L3 授权 |
| 5. 仍需要哪些明确授权？ | **分步授权** | ① 受控联网查询/获取官方 Linux `rc.3`/`rc.4` 依赖锁与 integrity（可在本地/prepare 单独授权）；② lab-host 只读 SSH 预检；③ 新批 `r8l` 同步、bootstrap/prepare、离线 runner（详见第 8 节） |

---

## 2. 源码候选链与本地工作树核验

只读核验结果（详见 [audit/local-verification.json](audit/local-verification.json) 与 [audit/tree-diff-base-to-w3bfix.tsv](audit/tree-diff-base-to-w3bfix.tsv)）：

- **`main/`（只读）**：HEAD = `origin/main` = `952447f9eda5ad6f388d12484fc1238dfe413d06`，工作区干净。
- **既有历史批次保护**：未改动 `r6l-20261218-1409`（34 文件 P 候选）、`worktrees/r7-windows-final`（60 项）、`worktrees/w8-w2d-20261220-150951`（67 项）、`worktrees/w8-w3b-fix-20261220-165400`（74 项）。
- **Git tree 对象核验**（均实际存在于 `main/.git` 对象库，确认为 `tree` 而非 `commit`）：
  - 基线 commit tree：`9a4ba555e0381bbfeca402e658212473bb5ad01d`（`tree`）
  - 第七轮 P→A→A2→B：`8db38dc3f1f0fd2480db222101d95cd678a2a202`（`tree`，60 项）
  - W2-D：`94eec288447968e905c0e1b4d9f3d5d0758d66ab`（`tree`，67 项）
  - **W3-B Fix 最终源码树**：`a62a25398248f554a7e2ac4c03d10fac79745216`（`tree`，**74 项 = 62 M + 12 A**）
- **基线 bundle**：`research/rc3-acceptance/round-6/linux/r6l-20261218-1409/input/baseline.bundle`，`59,028,532` B，SHA-256 `c66eaf8524fb7b1f6e6c62ded8de76e143c4b0b7960cbc585c48365ade0e8d4c`（可复用为只读基线对象源，但不改动原 `r6l` 目录）。
- **工作树与 tree 对象一致性**：逐文件 `git hash-object` 核对 `worktrees/w8-w3b-fix-20261220-165400` 全部 74 项变更与 `a62a2539` blob，**失配数 = `0`**。
- **增量特征核实**：
  - `paab → w2d`：8 文件（5 M + 3 A，见 [audit/tree-diff-paab-to-w2d.txt](audit/tree-diff-paab-to-w2d.txt)）；
  - `w2d → w3bfix`：7 文件（6 M + 1 A，含新增 `mcp-ownership-boundary.test.ts`，见 [audit/tree-diff-w2d-to-w3bfix.txt](audit/tree-diff-w2d-to-w3bfix.txt)）；
  - 相对 `952447f9`，`pnpm-lock.yaml`、`pnpm-workspace.yaml` 与各包 `package.json` 均 **0 项差异**；
  - `scripts/data/dir-imports-baseline.json` 中除 `dsh-mcp-manager` 3 项 +1 外，保留既有 `dsh-notifier.crossModuleRefs: 132→131`（无 Notifier 源码差异，本轮未改动）。

### 六份补丁链 SHA-256 核验（6/6 匹配）

| 顺序 | 补丁 | 字节 | SHA-256 | 核验 |
|---:|---|---:|---|---|
| 1 | P（`rc3-stabilization.patch`） | 45,104 | `e8e33e8e9b4400c14dade7aaffd31c0c83edaef5dd1bc50f46c3f0966a34850f` | 匹配 |
| 2 | A（`A-windows-gate.patch`） | 39,763 | `187eae28732141b02037f06ed4943aa0526dfb4ca9b4d3c3f50aef887bef34ef` | 匹配 |
| 3 | A2（`A2-windows-posix-fixture-and-mcp-isolation.patch`） | 41,152 | `6b2d764ddd4b71a39f4f3135de6678d29a94d23560371ec163842fa651460fce` | 匹配 |
| 4 | B（`B-provider-usage-usg-bug-01.patch`） | 39,644 | `41558ca66d99826c0715af008c503b26380fb9c634f8509b1604203bb9332791` | 匹配 |
| 5 | W2-D（`w2d-aggregate-config-increment.patch`） | 36,469 | `8cb6c3460e55894a6aac75d3409f0e4c3cd91a94e35f387a73734488679b3766` | 匹配 |
| 6 | W3-B Fix（`w3bfix-bug-mcp-01-increment.patch`） | 38,284 | `23d3018c9bffb82d244c7c789d428c787b5a5e067474c4994c8a0edcef99877b` | 匹配 |

---

## 3. 五包实验制品 `group-B-w3bfix` 核验与来源证明

目录：`research/dsh-compatibility/round-8/windows/w8w3bfix-20261220-165400/artifacts/group-B-w3bfix/`
参考校验表：`artifacts/group-B-w3bfix.sha256.txt`（546 B，`f98a9ecb…d9f`）与 `audit/artifact-provenance.json`（49,343 B，`70ef12b9…1b7`）。
目录内精确 5 个文件，**0 多余、0 缺失**；全部归档成员 mode 统一为 **`0o644`**、uid/gid 统一为 **`0:0`**（无 `0666` 异常）；**0 个原生二进制文件**（无 `.node`/`.so`/`.dll`/`.dylib`/`.exe`）。

| 包名 | 版本 | 字节 | SHA-256 | SHA-512 SRI（与 W3-C 锁一致） | 成员数 | 来源追溯 |
|---|---|---:|---|---|---:|---|
| `@wingsky-1/dsh-mcp-manager` | 0.2.13 | 331,436 | `b9946d3e0463c05bd237f27371324acae3519cc24ae29f2d05d3c2e34f79f82f` | `sha512-tHUYxnvH9eoGLBTJC/Hwo7u+mcIEHUYTYdFrEbOguao8uLNQCU6tKWdFqijjW7pHPw4M9d4mrFDo/GkGr1oSEA==` | 141 | **W3-B Fix 新建**（raw `ffa02131…` 仅增 `engines.dsh`；`lib/index.js` = `491ff949…`） |
| `@wingsky-1/dsh-notifier` | 0.2.13 | 405,743 | `d78701b47b1b85ee9e88c568f281f27864707d5d4b4a12668c87341fe2211ffe` | `sha512-Ozs1ZHT2JTs6tUCir4Iz931FScamekE/9kWRUAgFWfPw7IKyfLCvLM0rpWuEVK+zYkJtbPzbx4lNRbDsgof1Vw==` | 172 | 同字节复用 W2-B/C `B` / W2-D |
| `@wingsky-1/dsh-plugins-all` | 0.2.13 | 7,007 | `af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d` | `sha512-zbBwqoduKNBxFXXsTO6ADl77WAqr/CkXKmBLAxBKxNdlhc2+cjvFk1V5pqUSkrpEZgDigD61cq9r2GJKOsRPeg==` | 8 | 同字节复用 W2-D（含 Verify `dsh-skill-filesystem` provider config） |
| `@wingsky-1/dsh-provider-usage` | 0.2.13 | 419,465 | `83e4d3d8dfef7b49cb4abe15d8eb398027f47e8f0489f5fc0db349d64de2a160` | `sha512-PHKfwCR2KLGcQrYECfVQWJEitNT7V2OcRoHkhYu385beahpf0pStrCmqVgyELM7kRoJxTZK0FZXlzlYRbZ+T7g==` | 138 | 同字节复用 W2-B/C `B` / W2-D |
| `@wingsky-1/dsh-verify-isolated` | 0.2.13 | 98,996 | `839a210098a5edf65850ae0a3e9c0aef644993572fd8b8f58a7842a242613ad5` | `sha512-y+v/sBw99DAuuX+/fGa6yfDT6oLdZ344QN25eqyV6AZMgBF2kKmjBJzlleJPy/XulzrW+E+lOjzCf0bTNc9FcQ==` | 35 | 同字节复用 W2-B/C `B` / W2-D（`SKILL.md` `5ac43bd5…`；`verify-isolated.mjs` `277807f7…`） |

**与源码树 `a62a2539` 的清单差异核对**：
- 4 个功能包：仅 `catalog:`/`workspace:*` 由 `pnpm pack` 展开、`prepublishOnly` 被剔除，以及实验新增 `engines.dsh: "0.3.0-rc.3 || 0.3.0-rc.4"`；`engines.node` 为 `>=20.0.0`（Verify 为 `>=22.0.0`）；全部 `peerDependencies` 仍精确锁 `0.3.0-rc.3`（Cordis `4.2.1`）且均为 `optional: true`。
- `dsh-plugins-all`：仅 `workspace:*` 展开为 `0.2.13` / `0.0.0`、剔除 `prepublishOnly`；无 `engines.dsh` 与 `peerDependencies`；`cordis.patch.yml` 保留 Verify `dsh-skill-filesystem` 独立行。
- **已知版本硬编码保留确认**：`verify-isolated.mjs:168` 仍为 `const TARGET_DSH_VERSION = "0.3.0-rc.3";`，Linux L3 必须保留对 `rc.4` 的 `exit 2` 拒绝负例，禁止放宽。

---

## 4. Linux 官方双 RC 宿主材料与依赖来源审查

按四类严格区分（详见 [audit/local-host-inventory.json](audit/local-host-inventory.json)）：

### 4.1 已有可信本地文件
- 基线 `baseline.bundle`（`59,028,532` B，`c66eaf85…`）
- 6 份补丁及 `group-B-w3bfix` 5 个实验 `.tgz`（全部如上核验）
- 参考证据（**不可作为 Linux 依赖或宿主安装源**）：
  - `research/rc3/package-lock.json`（472,773 B，`081a274d…`，Windows 生成的 `0.3.0-rc.3` npm lockfileVersion 3）
  - `research/rc3-acceptance/round-5/.../node-v24.11.0-linux-x64.tar.xz`（**注意**：版本 `v24.11.0` **不满足** `@deepseek-ai/dsh@0.3.0-rc.3` 的 `engines.node: "^24.22.3 || >=26.13.1"`，**严禁复用**！）

### 4.2 已锁定参考来源（沿自 `r6l`，尚未为 `r8l` 实例化/拉取）
- Ubuntu 24.04 index digest：`sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18`（DaoCloud / 1ms 双候选镜源；lab-host 本地是否已有镜像尚未现场查验）。
- Node.js Linux x64：`v24.24.0`，SHA-256 `e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17`（满足 `^24.22.3`，与 Windows `v24.22.3` 存在小版本差）。
- `research/rc3/package-lock.json` 显示 `0.3.0-rc.3` 全部 737 个解析包来自 `registry.npmjs.org`（含 388 个 `@deepseek-ai/*` 包、`@deepseek-ai/cordis@4.2.1`、`@deepseek-ai/dsh-web-app` 175 依赖）。

### 4.3 待 `prepare` 下载内容（本轮未联网、未下载）
- `@deepseek-ai/dsh@0.3.0-rc.3` Linux x64 完整依赖闭包（含 `@deepseek-ai/dsh-web-app` 及下述平台原生/脚本依赖）。
- `@deepseek-ai/dsh@0.3.0-rc.4` Linux x64 完整依赖闭包（**来源与 SRI 尚未在本地确认**）。
- 选定版本 `pnpm` 安装包（须固定 tarball SHA-256/SRI）。
- Ubuntu 24.04 `apt` 运行与构建包（`ca-certificates curl git xz-utils jq python3 make g++ libc6-dev patch procps iproute2`）。
- （可选，视 L3 是否要在容器内完成 UI 审批/问题点击与 MCP `A→B→A` 切换而定）headless Chromium / Playwright 及系统字体/库。

### 4.4 真实缺失项（阻塞进入 lab-host 预检与 L3）
1. **无任何官方 Linux `0.3.0-rc.3` / `0.3.0-rc.4` 宿主归档或 `pnpm-lock.yaml`**（工作区内 `node_modules` 之外 0 个 `@deepseek-ai/*` / `cordis` `.tgz`；Windows Desktop `app.asar` 明确不可替代 Linux 宿主）。
2. **`0.3.0-rc.4` 缺少完整依赖图与 SRI 校验锚**（仅历史文档记录过 `@deepseek-ai/dsh-app-boot@0.3.0-rc.4` 的 npm registry URL）。
3. **Node / pnpm 版本未与 Windows 对齐裁决**：`r6l` 为 `v24.24.0` / `pnpm 11.21.0`，Windows W3 为 `v24.22.3` / `pnpm 11.28.5`。
4. **供应链锁定不足**：`r6l` Dockerfile 中 `npm install --global pnpm@11.21.0` 无 SRI、`apt-get install` 无 snapshot/deb hash 锁定。
5. **无 `r8l` 控制层脚本**：`r6l` 脚本仅面向单 P 源码门禁，未适配 74 项树、五包实验制品、双 RC 独立宿主槽、离线安装。
6. **无浏览器自动化组件**：`r6l` 镜像不含 Chromium/Playwright。

---

## 5. 依赖锁定、平台原生依赖与离线安装可行性

### 5.1 五个实验插件自身：完全自包含、可 100% 离线安装
- 4 个功能包 **0 运行时 `dependencies`、0 `optionalDependencies`、0 原生二进制**；所有第三方库已在构建期 esbuild 内联。
- 全部 `peerDependencies` 均标 `optional: true`，配合官方 `dsh` `initProfile` 默认生成的 `nodeLinker: hoisted` / `autoInstallPeers: false`，**不需要外网解析任何 peer**。
- **`dsh-plugins-all` 本地解析方案**：其 `dependencies` 写明四个兄弟包为 `"0.2.13"`（非 `file:` 协议）。在 Linux 隔离 profile 中必须通过 `pnpm.overrides` 将 5 个 `@wingsky-1/dsh-*@0.2.13` 精确映射为 `file:/input/artifacts/<filename>.tgz`（完整模板见 [manifest-r8l-l2.json](manifest-r8l-l2.json)），严禁退回公开 npm 同名包，亦严禁复制 Windows `pnpm-lock.yaml`（内含 `D:/...` 路径）。

### 5.2 官方 DSH 宿主本身：存在显著 Linux x64 原生/脚本依赖
从 `research/rc3/package-lock.json` 静态审计出 **13 个 Linux x64 (glibc) 平台可选或 `hasInstallScript` 依赖**（`rc.4` 须独立审计）：
- **平台可选包（9）**：`@deepseek-ai/libreoffice-kit-linux-x64-glibc@0.2.4`、`@deepseek-ai/node-addon-system-linux-x64@0.1.2`、`@img/sharp-libvips-linux-x64@1.3.4`、`@img/sharp-linux-x64@0.35.5`、`@koromix/koffi-linux-x64@3.1.1`、`@vscode/ripgrep-linux-x64@1.18.0`、`node-addon-require-builtin-linux-x64-gnu@0.1.10`、`sherpa-onnx-linux-x64@1.13.8`、`@deepseek-ai/dsh-cua-windows@0.3.0-rc.3`（标 `os: ['win32','linux']`）。
- **`hasInstallScript: true`（4）**：`@deepseek-ai/dsh-subprocess-local@0.3.0-rc.3`、`koffi@3.1.1`、`node-pty@1.2.0-beta.15`（需留意编译工具链）、`protobufjs@7.6.6`。
- **结论**：**绝对不可复制 Windows `node_modules`**（如 `libreoffice-kit-win32-x64` 等完全不兼容 Linux）；双 RC 必须在隔离的 `prepare` 容器中按 Linux x64 独立安装至 `/work/hosts/rc3` 与 `/work/hosts/rc4`（并留存各自的 `pnpm-lock.yaml` / `package-lock.json` + SHA-256），离线 `runner` 仅只读复用两份已就绪宿主槽 + 本地五包 `.tgz` 与独立 `pnpm-store`。

---

## 6. lab-host 只读预检结果与未执行项

**本轮未连接 lab-host SSH，所有远端核验项均为「未执行（因宿主/依赖锁定缺口停在本地）」。**

| 预检项 | 状态 | 原因 / 历史参考 |
|---|---|---|
| SSH 入口与主机身份/密钥核验 | **未执行** | 遵守 L2「输入未就绪停本地」门控 |
| CPU / 内存 / 磁盘容量 / 架构 | **未执行** | 历史参考：lab-host 为 x86_64 Debian 12；现场须重核 |
| Docker 28.5.2 / Compose 2.40.3 / BuildKit | **未执行** | 历史来自 2026-12-18 审计，不可代替当前实时状态 |
| 目录 `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/` 真实路径、属主、挂载 | **未执行** | 预计尚未创建 |
| 批次名、镜像 tag、网络、容器占用及 `r6l` 现状 | **未执行** | 须在后续获准 SSH 时检查 |
| 既有授权目录 manifest 对照 | **未执行** | 同上 |

### 隔离与资源边界核对（设计 vs 实测）

| 约束 | 状态 | 说明 |
|---|---|---|
| 非 root `1000:1001`、只读 rootfs、`cap_drop: ALL`、`no-new-privileges` | **仅设计（继承 r6l/L1）** | 尚未实例为 `r8l` Compose 与 inspect |
| 仅 `input:ro`、`work`/`reports` 可写、无 Docker socket、无宿主端口 | **仅设计** | 同上 |
| `prepare` 专用 bridge、`runner` `network_mode: none` | **仅设计** | 同上 |
| 每容器 ≤ 2 CPU / 3 GiB / 512 PID、重型作业串行 | **仅设计** | 现场宿主余量未核 |
| `HOME`/`DSH_HOME`/cache/tmp/profile 全落隔离根 | **仅设计** | `r8l` runner 须在启动前显式断言 |
| 共享 Docker base layers / BuildKit cache 非批次隔离 | **已知架构风险** | 沿用 L1/r6l 说明，清理禁止 `prune` |
| 7890 入站无宿主限制（来自 lab-host 34 号审计） | **历史安全边界** | 默认不用代理；本轮未复查 |

---

## 7. 最小补齐方案与 L3 启动条件

在进入 lab-host 预检与 L3 之前，按最小成本依次完成：

1. **宿主材料锁定（另行授权有限只读元数据/prepare）**：
   - 在可信环境（或 `prepare` 首步）锁定 `@deepseek-ai/dsh@0.3.0-rc.3` 与 `0.3.0-rc.4` 的官方 `registry.npmjs.org` Linux x64 完整锁文件、Cordis 实际版本、13+ 原生/脚本依赖及 SHA-512 SRI。
   - 明确 Node/pnpm 对齐策略（推荐明确记录保持 `v24.24.0` 或对齐 `v24.22.3`；为 `pnpm` 锁定官方 tarball SHA-256/SRI，记录 `apt` 实际安装版本列表）。
2. **编写并静态审查独立 `r8l` 控制层**（绝不修改 `r6l`）：
   - 新目录命名、唯一 Compose project `dshhub-linux-ci-r8l-20261220-0229`、镜像/网络/容器名；
   - `prepare.sh` 还原 `952447f9 → P → A → A2 → B → W2-D → W3-B Fix` 并断言 tree = `a62a2539…`；分别准备 `/work/hosts/rc3` 与 `/work/hosts/rc4`（互不共享 `node_modules` 或 lock）与本地离线缓存；
   - `runner.sh` 全程 `network_mode: none`，用 `pnpm.overrides` 将 5 个只读 `/input/artifacts/*.tgz` 精确绑定；启动前断言所有路径（`HOME`/`DSH_HOME`/XDG/tmp/profile）均在隔离根内。
   - 决定是否将 headless Chromium/Playwright 纳入 `r8l` 镜像以覆盖 Notifier 审批/问题点击与 MCP UI 切换（否则 UI 点击项提前标为「环境限制/未测」）。
3. **补做 lab-host 只读 SSH 预检**：验证主机身份、架构、容量、Docker/Compose、名称占用、目录真实路径与属主，形成实测证据后再放行 L3。

---

## 8. L3 最小执行方案（须分步单独授权，本轮未执行）

| 子阶段 | 单独授权动作 | 验证范围与约束 |
|---|---|---|
| L3-A：新批同步 | 仅将审核通过的 `r8l` `input/`（基线、6 补丁、5 `.tgz`、manifest）与 `control/` 上传至 `/vol1/1000/Projects/dsh-plugin-hub/linux-ci/r8l-20261220-0229/` | 不碰 `r6l` 及业务目录；远端逐文件复算 SHA-256 |
| L3-B：受控联网 `prepare` | 本人 sudo 运行 `bootstrap.sh`（默认无代理；仅限基础镜像复用/拉取、镜像构建、双 RC 宿主独立安装与依赖锁归档） | 失败即停留证，不自动换源/加代理/重试/清理；记录 `rc.3`/`rc.4` 锁 SHA-256 与实际 Cordis/Node/pnpm 版本 |
| L3-C：离线串行 `runner` | 全程 `network_mode: none`，先 `rc.3` 后 `rc.4` 顺序运行同一套 `group-B-w3bfix` 五包 | ① 官方默认 `hoisted` 聚合与单包安装、重启、子包路径与 `lib/index.js` 指纹核对；② MCP 边界（常规、尾 `_`、内 `__`、禁用回读、跨工作区）；③ Notifier 事件/持久化/SSE 去重（及如装浏览器则测审批与问题回答）；④ Provider Usage 保留键/own `__proto__` 保留/假 env 密钥脱敏；⑤ Verify `--help`/rc.3 清理/rc.4 **保留 `exit 2` 拒绝负例** |

- **跨平台边界提醒**：Ubuntu 容器结果**不能**替代 Windows `pwsh` ACL 行为、桌面系统弹窗、声音或托管 GitHub CI。
- **停止与回退边界**：任一哈希不符、路径逃逸、同名公开包命中、Compose 契约异常、资源不足、宿主身份变更或需要改 DNS/Clash/Docker daemon/防火墙/业务容器时立即停止。清理仅限获准后调用 `r8l` 精确清理入口（只删本批容器、网络、专用 image tag；绝不 `prune`、绝不碰 `work/`、`reports/`、`attempts/`、`r6l` 或业务容器）。
- **与 Windows 已有证据对齐**：Windows W3-C 已证范围见 [W3-C README](../../../windows/w8w3c-20261220-175530/README.md)；Linux 仅做同制品对照，不代替正式发布门禁（合并与发布仍 NO-GO）。

---

## 9. 交付校验

本目录文件清单及 SHA-256 见 [SHA256SUMS.txt](SHA256SUMS.txt)。本轮到此停止，交回主控审查。
