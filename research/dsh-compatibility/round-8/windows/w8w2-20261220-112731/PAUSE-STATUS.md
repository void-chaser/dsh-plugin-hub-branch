# W2 暂停交接状态（授权 W2 尚未完成）

日期：2026-12-20 Asia/Shanghai。W2 仍处进行中，notifier 最小 A/B 链路未完成到两宿主与有效 B package diff 的验收；未进入 W3。暂停原因为 B tarball metadata/diff 不符合 W2 §15 的差异验收条件，且 rc.4 host/start 边界未跑通。此报告不作为 W2 完成或跨版本兼容结论。

## 本批与输入

- 当前 W2 run：`w8w2-20261220-112731`（完整输入/诊断均在该目录）
- 第二次最小 Notifier fresh profile 尝试：`w8w2-20261220-115145-clean`（保留，不复用为后续新场景）
- 正式源码工作树、main、第七轮 final 和 W1 worktree均未改动；W1 A tgz bytes在新 run `/artifacts/A/` 复核hash为 W1 candidate list的 `41C...`、`2A156...` 等。
- 四功能包 B manifest逐包只新增精确 `engines.dsh = "0.3.0-rc.3 || 0.3.0-rc.4"`，现有 Node engines / Peer 保持；Plugins All A/B原 bytes相同 `E59629...C5DE1D5`。

## 阻断证据：初版 B tgz 归档权限改变

在 W2 run 112731 用 Windows tar 从工作目录重新压制 B。使用 Python tarfile读取 A/B tgz成员后，所有四功能包 B 的文件模式与 A 不同：B 文件 `0666` vs A `0644`，虽文件名集合相同、文件内容 SHA仅 package.json 预期变化，但 metadata差异明显违反用户任务 §15 `path/content/permissions` 仅预期清单变更。五包详细比较见 `diffs/dsh-*-tarball-diff.json` 与 summaries。该问题使该批 B 全部不满足验收；四功能包 B 已按 SHA 复制到 `failed-attempts/b-permission-mismatch/` 并登记 `invalid-B-manifest.json`，不用于后续场景/结论。

按 W2 失败边界，本轮停止“扩大矩阵”动作。不能用旧 manifest-only engines tar、B invalid tar、缓存预装 profile 证明 W2成功；不能再试另一种 archive repair/tar implementation。现已发现：有效 A→rc.4官方安装应拒绝，正确 B(暂不算归档有效)→rc.4单Notifier add曾exit0；这两项不足以完成有效 A/B制品测试。

## 实验时发现与更正

- 第二次干净 profile尝试 run115145发现 rc.3/rc.4 rc4 wrapper反复有路径环境差异。该 run先前 profile实际已被旧尝试安装而不是fresh；保留为诊断，不作fresh证据。
- 新 run121500的 profile使用了干净配置、全新 cache，但一次 `pnpm workspace settings` override 曾改写 archive path metadata。同一 B候选 A/B官方安装后还做了 rc.3 html probe；未在 browser 执行脚本，也未达到加载/业务测试。
- 起初某些 PowerShell script引号/系统运行器调用错误导致的 MODULE_NOT_FOUND/PNPM not recognized/JS等待错误属 W2执行器问题，保留于失败尝试日志，不能记为产品或宿主兼容失败。
- W1 的 `engines-range-probe` 不复用；W2 clean profile指向自己RUN的A/B，仅主机 runtime包从本机官方安装读取。W1 marker不作为W2 evidence。

## 当前有效的最小 A/B add 结果（注：初版 B 无效）

- rc3 A official add exit 0，Peer满足，安装正确。
- rc3 B official add exit 0，B engines/Peer保持，安装正确（安装的是 archive metadata不合格 B）。
- rc4 A official add exit 1，拒绝10个rc.3 Peer并恢复干净profile。
- rc4 B官方 add曾在clean profile exit0，profile和lock只装B tgz、无 allow-version；**因B权限 metadata不符而不作合格B通过**。

该最小对照尚未评估正确B制品。四条记录/真实首次输入状态在 `hosts/<slot>/initial-state.json`、`official-add.log`、pnpm lock与安装清单。`initial-state.json`确认W2 profiles初始干净。A/B候选 hash及增量manifest应以 `artifacts/ab-summary.json`、`diffs/*-summary.json`、`diffs/*-tarball-diff.json`和W2 artifacts原件为准。

## 边界与状态

- 未做追加插件、dependency conflict、重复宿主dependency、宿主重启加载、rc.3→rc.4 upgrade/backout、合成用户配置/数据回退、负例（unversioned）等。
- B原tar站 mode mismatch存在，cache均为新 run独立目录；未访问NPM dependency resolution以外的外部账号、未使用付费模型/推送、未设置兼容豁免。
- rc.4 B B-profile启动尝试的 HTML返回401（没有使用token/cookie认证），所以不能称启动成功或失败；该情况记录为无法判定。rc3 A/B 有单profile add与 Web startup evidence，但 Browser JS未执行。
- W2 第一步按“B仍被拒绝则停止扩大”未触发，但“无法核保证据条件”停止条件触发：现B不合格，停止扩展；需要后续决定能否基于 W1候选生成归档metadata一致的B包。
- 不进入 W3、不启动 Notifier专项、不推进Linux，不提交/推送/合并/issue/发布。当前所有 W2启动的 Web进程已停止；为保护审查，所有独立 profile/cache/tmp/invalid artifacts均保留不清理。
