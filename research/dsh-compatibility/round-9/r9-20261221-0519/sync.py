from pathlib import Path
w=Path(__file__).resolve().parents[4]/'worktrees/r9-min'
v=w/'packages/dsh-verify-isolated';s=v/'skills/dsh-verify-isolated';t=v/'test/e2e'
changes={}
def sub(p,*pairs):
 text=p.read_text('utf8')
 for a,b in pairs:
  assert a in text,(p,a);text=text.replace(a,b)
 changes[p]=text
sub(s/'scripts/verify-isolated.mjs',('为 0.3.0-rc.3。','至少为 0.3.0-rc.3。'),('读取失败或其它版本','读取失败、非法或过低版本'),('import { isWinScript, readDshVersion, resolveDsh }','import { MIN_DSH_VERSION, dshVersionError, isWinScript, readDshVersion, resolveDsh }'),('// 目标 runtime 单版锚定（精确版本，不放宽成 semver range）。\nconst TARGET_DSH_VERSION = "0.3.0-rc.3";\n',''),('TARGET_DSH_VERSION','MIN_DSH_VERSION'),('请安装 dsh ${','请安装 dsh >=${'),('期望版本: ${','最低版本: ${'),('if (dshVersion !== MIN_DSH_VERSION) {','const versionError = dshVersionError(dshVersion);\n  if (versionError) {'),('错误: dsh 版本不匹配:', '错误: ${versionError}:'))
sub(s/'scripts/lib/cli.mjs',('targetDshVersion','minDshVersion'),('为 ${minDshVersion}（找不到、读取失败或其它版本均拒绝）','满足 >=${minDshVersion}（含预发布；缺失、读取失败、无效或过低均拒绝；更高版本未必经过验证）'))
sub(t/'smoke-support.ts',('TARGET_DSH_VERSION','MIN_DSH_VERSION'))
sub(t/'smoke-onboarding-runtime.ts',('TARGET_DSH_VERSION','MIN_DSH_VERSION'),('期望版本','最低版本'),('单版锚定，不兼容','低于下限'),('单版锚定：','最低版本：'),('越界版本 0.2.3-rc.1 被拒绝，不退化为 semver range','低于下限的 0.2.3-rc.1 被拒绝'),('过新版本','0.2.3 旧版本'),('tooNewVersion','belowMinimum'),('too-new-version-','below-minimum-'))
sub(t/'smoke-core.ts',('TARGET_DSH_VERSION','MIN_DSH_VERSION'),('显式锁定目标 dsh 单版本','显示 dsh 运行下限'),('expect(h.out).toContain(MIN_DSH_VERSION);','expect(h.out).toContain(`>=${MIN_DSH_VERSION}`);'),('export function verifyCoreContract() {','''export function verifyCoreContract() {
  it.each([
    ["0.2.2-rc.2", false],
    ["0.3.0-rc.2", false],
    ["", false],
    ["invalid", false],
    ["0.3.0-rc.03", false],
    ["0.3.0-rc", false],
    ["0.3.0-beta.9", false],
    ["0.3.0-1", false],
    ["0.3.0-rc.3", true],
    ["0.3.0-rc.3+build.01", true],
    ["0.3.0-rc.3.0", true],
    ["0.3.0-rc.4", true],
    ["0.3.0-rc.5", true],
    ["0.3.0-rc.10", true],
    ["0.3.0", true],
    ["0.3.1-rc.1", true],
    ["0.4.0-alpha.1", true],
    ["1.0.0", true],
    ["1.0.0+broken..meta", false],
    ["01.0.0", false],
  ])("dsh %s 通过最低版本检查: %s", async (version, allowed) => {
    const entry = await import(pathToFileURL(join(SCRIPTS_DIR, "lib", "dsh-entry.mjs")).href);
    expect(entry.dshVersionError(version) === null).toBe(allowed);
  });

  it.each(["mcp-manager", "notifier", "provider-usage", "verify-isolated"])(
    "dsh-%s 的运行声明与 Verify 下限一致",
    (name) => {
      const manifest = join(PKG_ROOT, "..", `dsh-${name}`, "package.json");
      expect(JSON.parse(readFileSync(manifest, "utf8")).engines.dsh).toBe(`>=${MIN_DSH_VERSION}`);
    },
  );
'''))
zh='最低运行版本为 dsh `0.3.0-rc.3`。更高版本（含预发布）可尝试运行，不代表已经验证。'
sub(s/'SKILL.md',('为 `0.3.0-rc.3`（只支持该版本）','满足 `>=0.3.0-rc.3`'),('本 skill 只支持 dsh `0.3.0-rc.3`，不兼容其它 runtime。',zh),('版本不匹配','版本无效或过低'),('入口为 `0.3.0-rc.3`','版本满足 `>=0.3.0-rc.3`'),('dsh `0.3.0-rc.3` 目标产物','当前 dsh 目标产物'))
sub(s/'references/script-contracts.md',('只认 `0.3.0-rc.3`','要求 `>=0.3.0-rc.3`，含预发布；无效版本拒绝'))
sub(v/'README.md',('入口并确认版本为 `0.3.0-rc.3`','入口并确认版本满足 `>=0.3.0-rc.3`'),('dsh 0.3.0-rc.3 的同一份','dsh 的同一份'),('dsh 为 0.3.0-rc.3','dsh >=0.3.0-rc.3'),('本包只支持 dsh `0.3.0-rc.3`，不兼容其它 runtime。',zh),('版本不匹配','版本无效或过低'),('`dsh --version` 为 `0.3.0-rc.3`','`dsh --version` 满足 `>=0.3.0-rc.3`'))
sub(v/'README.en.md',('require version\n  `0.3.0-rc.3`','require version\n  `>=0.3.0-rc.3`'),('requires dsh 0.3.0-rc.3','requires dsh >=0.3.0-rc.3'),('This package supports only dsh `0.3.0-rc.3` and is incompatible with every other runtime.','The minimum dsh version is `0.3.0-rc.3`. Later versions, including prereleases, may run but are not necessarily tested.'),('unreadable, or mismatched','unreadable, invalid, or too old'),('on PATH is `0.3.0-rc.3`','on PATH satisfies `>=0.3.0-rc.3`'))
sub(w/'README.md',('首个独立版本以 **DSH 0.3.0-rc.3** 为目标','首个独立版本以 **DSH 0.3.0-rc.3** 为最低运行版本'),('版本适配（只适配 rc）','版本适配（最低运行版本）'),('本分支的开发目标为','本分支的编译基线为'),('；其他 DSH 版本不在本轮支持范围','，不作为运行白名单'),('catalog 更新前，不对 alpha、旧 runtime 或其他版本作兼容承诺','四个功能包的 `engines.dsh` 均为 `>=0.3.0-rc.3`。按 SemVer 比较，允许更高版本（含 alpha、beta 和未来主版本）尝试加载。\n- 运行许可不等于实测通过。Windows 定向验证范围为 `0.3.0-rc.3` 和 `0.3.0-rc.4` 的隔离启动及关键契约，不覆盖全部功能或其他平台。'))
sub(w/'README.en.md',('release targets **DSH 0.3.0-rc.3**','release requires at least **DSH 0.3.0-rc.3**'),('Version support (rc only)','Version support (minimum runtime)'),('This plugin set only adapts to **rc (release-candidate) releases of DeepSeek Harness — alpha versions are not supported**.','The build baseline is DeepSeek Harness `0.3.0-rc.3` (Cordis `4.2.1`).'),('**the DSH CLI and every linked/registry plugin must match this exact target**; other DSH versions are unsupported','these pins are not a runtime allowlist.'),('Support for newer official rc releases is evaluated individually, without a commitment to\n  follow every release. **Alpha versions are unsupported**; versions outside the stated\n  compatibility baseline are not covered by a compatibility promise.','All four functional packages declare `engines.dsh` as `>=0.3.0-rc.3`. Higher SemVer versions, including alpha, beta and future major versions, may attempt to load.\n- Admission is not evidence of compatibility. The Windows validation scope is isolated startup and key contracts on `0.3.0-rc.3` and `0.3.0-rc.4`, not every feature or platform.'))
for p,text in changes.items():p.write_text(text,'utf8',newline='\n')
