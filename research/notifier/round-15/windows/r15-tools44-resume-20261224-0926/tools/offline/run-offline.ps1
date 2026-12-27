param(
  [string]$Node = 'D:\Apps\NodeJS\node.exe',
  [string]$Python = 'USER_HOME\.local\bin\python3.12.exe',
  [string]$ScratchRoot,
  [switch]$KeepScratch
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$B = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$BatchRoot = (Resolve-Path -LiteralPath (Join-Path $B '..')).Path
$Projects = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\..\..\..\..\..\..')).Path
$Evidence = Join-Path $BatchRoot 'evidence\offline-regression'
$Offline = Join-Path $B 'offline'
$Guest = Join-Path $B 'guest'
$Kit = Join-Path $B 'notifier\kit'
$ProjectRoot = Join-Path $Projects 'dsh-plugin-hub'
$Baseline = Join-Path $ProjectRoot 'research\notifier\round-15\windows\r15-tools-20261223-161819'
$R12 = Join-Path $ProjectRoot 'research\notifier\round-12\windows\r12n-20261221-1646\evidence\slot-new\history-refresh-4cases.json'
$ExpectedBaselineHash = 'cd428f58410ad4cd13859a05701dab67c41c4cbcdc9fd17ea080911d883f7090'
$Utf8 = [Text.UTF8Encoding]::new($false)

if ('projects' -ne (Split-Path -Leaf $Projects).ToLowerInvariant()) { throw "unexpected Projects root: $Projects" }
if (-not (Test-Path -LiteralPath (Join-Path $B 'wsb-env.py') -PathType Leaf)) { throw "unexpected tools root: $B" }
foreach ($item in @($Node, $Python, $Baseline, $R12, $Kit, (Join-Path $Offline 'integration.cjs'))) {
  if (-not (Test-Path -LiteralPath $item)) { throw "required input missing: $item" }
}
foreach ($name in @('wsb-env.py','guest\bootstrap.ps1','guest\probe-lib.ps1','guest\runtime-driver.mjs','guest\runtime-safety.mjs','notifier\kit\MANIFEST.sha256','notifier\kit\run-r15.cjs','notifier\kit\selftest\run-selftest.cjs','notifier\kit\artifacts\wingsky-1-dsh-notifier-0.2.13.tgz')) {
  if (-not (Test-Path -LiteralPath (Join-Path $B $name) -PathType Leaf)) { throw "required copy file missing: $name" }
}
[void][IO.Directory]::CreateDirectory($Evidence)

function Get-Sha256([string]$Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Get-OwnedHash([string[]]$Names, [string]$Root) {
  $concat = [Text.StringBuilder]::new()
  foreach ($n in $Names) { [void]$concat.Append((Get-Sha256 (Join-Path $Root $n))) }
  return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::ASCII.GetBytes($concat.ToString()))).ToLowerInvariant()
}

$inputNames = @('wsb-env.py','guest\bootstrap.ps1','guest\probe-lib.ps1','guest\runtime-driver.mjs','guest\runtime-safety.mjs')
$baselineHash = Get-OwnedHash $inputNames $Baseline
$finalHash = Get-OwnedHash $inputNames $B
if ($baselineHash -ne $ExpectedBaselineHash) { throw "baseline input identity mismatch: $baselineHash" }

$ownedScratch = -not $PSBoundParameters.ContainsKey('ScratchRoot')
if ($ownedScratch) {
  $ScratchRoot = Join-Path $Projects ('r15tools44-offline-' + [guid]::NewGuid().ToString('N').Substring(0,12))
} else {
  $ScratchRoot = [IO.Path]::GetFullPath($ScratchRoot)
  $badScratch = '^[A-Za-z]:\\(?:Users|Windows|Program Files|Program Files \(x86\)|Apps)(\\|$)|^' + [regex]::Escape($ProjectRoot) + '(\\|$)|\\\\|\.dsh(\\|$)'
  if ($ScratchRoot -match $badScratch) { throw "unsafe scratch root: $ScratchRoot" }
}
$scratchLeaf = Split-Path -Leaf $ScratchRoot
$scratchParent = (Get-Item -LiteralPath (Split-Path -Parent $ScratchRoot)).FullName
$scratchAllowed = ($scratchParent -ieq $Projects) -and ($scratchLeaf -match '^r15tools44-(offline-[a-f0-9]{12}|fixture-a)$')
[void][IO.Directory]::CreateDirectory($ScratchRoot)
$Archives = Join-Path $ScratchRoot 'archives'
[void][IO.Directory]::CreateDirectory($Archives)

$ledger = [Collections.Generic.List[object]]::new()
$failures = [Collections.Generic.List[string]]::new()
$checks = [ordered]@{}
$script:removedEnvCount = 0

function Invoke-SafeProcess {
  param([string]$Name, [string]$Tool, [string[]]$Arguments, [int]$ExpectedExit = 0)
  $psi = [Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $Tool
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = $Utf8
  $psi.StandardErrorEncoding = $Utf8
  $psi.WorkingDirectory = $B
  foreach ($a in $Arguments) { $psi.ArgumentList.Add([string]$a) }
  $drop = @('HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','GIT_ASKPASS','SSH_AUTH_SOCK')
  foreach ($k in @($psi.Environment.Keys)) {
    if (($k -match '^(NODE_|DSH_|ELECTRON_|NPM_|PNPM_|YARN_)') -or ($k -in $drop) -or ($k -match '(?i)(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|COOKIE|API_KEY|PRIVATE_KEY)')) {
      [void]$psi.Environment.Remove($k)
      $script:removedEnvCount++
    }
  }
  $p = [Diagnostics.Process]::new()
  $p.StartInfo = $psi
  if (-not $p.Start()) { throw "could not start $Name" }
  $p.StandardInput.Close()
  $outTask = $p.StandardOutput.ReadToEndAsync()
  $errTask = $p.StandardError.ReadToEndAsync()
  $p.WaitForExit()
  $stdout = $outTask.GetAwaiter().GetResult()
  $stderr = $errTask.GetAwaiter().GetResult()
  $code = $p.ExitCode
  $p.Dispose()
  $stdoutPath = Join-Path $Evidence ($Name + '.stdout.txt')
  $stderrPath = Join-Path $Evidence ($Name + '.stderr.txt')
  [IO.File]::WriteAllText($stdoutPath, $stdout, $Utf8)
  [IO.File]::WriteAllText($stderrPath, $stderr, $Utf8)
  $pass = ($code -eq $ExpectedExit)
  if (-not $pass) { $failures.Add("$Name : exit $code expected $ExpectedExit") }
  $displayArgs = @($Arguments | ForEach-Object { $s = [string]$_; if ($s.StartsWith($B)) { $s.Substring($B.Length + 1) } elseif ($s -eq $Tool) { '<tool>' } else { $s } })
  $ledger.Add([ordered]@{
    name = $Name
    tool = $Tool
    arguments = $displayArgs
    expectedExit = $ExpectedExit
    exitCode = $code
    pass = $pass
    stdout = (Split-Path -Leaf $stdoutPath)
    stdoutBytes = $stdout.Length
    stdoutSha256 = Get-Sha256 $stdoutPath
    stderrBytes = $stderr.Length
  })
  return [pscustomobject]@{ ExitCode = $code; Stdout = $stdout; Stderr = $stderr; Pass = $pass }
}
function Add-FailedCheck([string]$Name, [string]$Detail) { $failures.Add("$Name : $Detail") }
function Assert-True([string]$Name, [bool]$Condition, [string]$Detail) { if (-not $Condition) { Add-FailedCheck $Name $Detail } }
function Read-Json([string]$Text, [string]$Name) {
  try { return ($Text | ConvertFrom-Json) } catch { Add-FailedCheck $Name ("invalid json: " + $_.Exception.Message); return $null }
}

$started = [DateTime]::UtcNow
$pwshExe = (Get-Process -Id $PID).Path
$winPsExe = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'

# 1. T sandbox runner self-test, run from the B working copy in isolated mode.
$r = Invoke-SafeProcess 'wsb-env-selftest' $Python @('-I','-B',(Join-Path $B 'wsb-env.py'),'selftest')
$j = Read-Json $r.Stdout 'wsb-env-selftest'
if ($j) {
  $checks['wsbEnvSelftest'] = [ordered]@{ ok = [bool]$j.ok; total = $j.total; passed = $j.passed; failed = $j.failed }
  Assert-True 'wsb-env-selftest' (($j.ok -eq $true) -and ($j.failed -eq 0) -and ($j.total -ge 15) -and ($j.passed -eq $j.total)) "unexpected result ok=$($j.ok) total=$($j.total) passed=$($j.passed) failed=$($j.failed)"
  $checks['wsbEnvSelftest']['assertions'] = @('ok=true','failed=0','total>=15','passed=total')
}

# 2. PowerShell probe serialization (pure synthetic input).
$probeDir = Join-Path $ScratchRoot 'wsb-probes'
[void][IO.Directory]::CreateDirectory($probeDir)
$r = Invoke-SafeProcess 'probe-serialization' $pwshExe @('-NoLogo','-NoProfile','-NonInteractive','-File',(Join-Path $Offline 'probe-serialization.ps1'),'-OutDir',$probeDir)
$probeFiles = @('probe-empty.json','probe-trio.json','probe-single.json','probe-trio-full3.json')
$ser = [ordered]@{ generatedInScratch = $true; files = [ordered]@{} }
foreach ($f in $probeFiles) {
  $full = Join-Path $probeDir $f
  $exists = Test-Path -LiteralPath $full -PathType Leaf
  Assert-True 'probe-serialization' $exists "missing $f"
  if ($exists) { $ser.files[$f] = [ordered]@{ bytes = (Get-Item -LiteralPath $full).Length; sha256 = Get-Sha256 $full } }
}
$checks['probeSerialization'] = $ser

# 2b. Execute the shipped DNS observation/classification block under Windows PowerShell 5.1.
# Only lowest-level system readers are synthetic; read-success and classification are emitted by shipped code.
$logicJson = Join-Path $Evidence 'guest-dns-logic.json'
$r = Invoke-SafeProcess 'guest-dns-logic-produce' $winPsExe @('-NoLogo','-NoProfile','-NonInteractive','-File',(Join-Path $Offline 'probe-logic.ps1'),'-OutFile',$logicJson)
$r = Invoke-SafeProcess 'guest-dns-logic-verify' $Python @('-I','-B',(Join-Path $Offline 'verify_guest_logic.py'),$logicJson)
$j = Read-Json $r.Stdout 'guest-dns-logic-verify'
if ($j) {
  $checks['guestDnsFormalLogic'] = [ordered]@{ schema = $j.schema; ok = $j.ok; powershell = $j.powershell; caseCount = $j.caseCount; failures = @($j.failures); executesShippedBlockVerbatim = $j.executesShippedBlockVerbatim; prefilledReadSuccessOrClassification = $j.prefilledReadSuccessOrClassification }
  Assert-True 'guest-dns-formal-logic' (($j.schema -eq 'r15tools42-guest-dns-result/1') -and ($j.ok -eq $true) -and ($j.powershell -like '5.1.*') -and ($j.caseCount -eq 5) -and (@($j.failures).Count -eq 0) -and ($j.executesShippedBlockVerbatim -eq $true) -and ($j.prefilledReadSuccessOrClassification -eq $false)) "unexpected powershell=$($j.powershell) cases=$($j.caseCount) failures=$(@($j.failures).Count)"
}

# 3. Generate synthetic snapshots from the real PowerShell serializer, then evaluate through the real Python snapshot entry.
$r = Invoke-SafeProcess 'integration-emit-cases' $Node @('--permission',"--allow-fs-read=$Offline","--allow-fs-read=$Kit",(Join-Path $Offline 'integration.cjs'),'emit-cases')
$cases = Read-Json $r.Stdout 'integration-emit-cases'
$casesPath = Join-Path $ScratchRoot 'sandbox-cases.json'
if ($cases) {
  $caseList = @($cases.cases)
  Assert-True 'integration-emit-cases' (($cases.schema -eq 'r15tools41-sandbox-cases/1') -and ($caseList.Count -gt 0) -and (@($caseList | Where-Object { ($_.snapshot.PSObject.Properties.Name -contains 'runId') -or ($_.snapshot.PSObject.Properties.Name -contains 'timestampUtc') }).Count -eq 0)) 'schema/case count/normalized snapshot fields unexpected'
  [IO.File]::WriteAllText($casesPath, $r.Stdout, $Utf8)
  $r = Invoke-SafeProcess 'sandbox-eval' $Python @('-I','-B',(Join-Path $Offline 'sandbox_eval.py'),$casesPath)
  $py = Read-Json $r.Stdout 'sandbox-eval'
  if ($py) {
    $checks['sandboxEvalPython'] = [ordered]@{ isolated = $py.isolated; dontWriteBytecode = $py.dontWriteBytecode; total = $py.total; failed = $py.failed; passResults = @($py.results | Where-Object { $_.pass }).Count }
    Assert-True 'sandbox-eval' (($py.schema -eq 'r15tools41-sandbox-parity/1') -and ($py.isolated -eq $true) -and ($py.dontWriteBytecode -eq $true) -and ($py.failed -eq 0) -and ($py.total -eq $caseList.Count)) "unexpected parity result total=$($py.total) expected=$($caseList.Count) failed=$($py.failed) isolated=$($py.isolated) dontWrite=$($py.dontWriteBytecode)"
  }
}

# 4. Notifier evaluator <-> Node snapshot tooling, both directions.
$r = Invoke-SafeProcess 'integration-run' $Node @('--permission',"--allow-fs-read=$Offline","--allow-fs-read=$Kit","--allow-fs-read=$probeDir",(Join-Path $Offline 'integration.cjs'),'run',"--probe-dir=$probeDir")
$j = Read-Json $r.Stdout 'integration-run'
if ($j) {
  $shapeBad = @($j.probeScriptShape.checks.PSObject.Properties | Where-Object { $_.Value -ne $true }).Count
  $checks['integrationRun'] = [ordered]@{ schema = $j.schema; permissionRestricted = $j.permissionRestricted; failedShape = $j.failedShape; failedSerialization = $j.failedSerialization; failures = $j.failures; probeScriptShapeChecks = $j.probeScriptShape.checks; probeScriptLength = $j.probeScriptShape.scriptLength; failedShapeChecks = $j.failedShape }
  Assert-True 'integration-run' (($j.schema -eq 'r15tools41-offline-integration/1') -and ($j.permissionRestricted -eq $true) -and ($j.failures -eq 0) -and ($j.failedShape -eq 0) -and ($j.failedSerialization -eq 0) -and ($shapeBad -eq 0) -and ($j.probeScriptShape.scriptLength -gt 0)) "unexpected integration summary failures=$($j.failures) failedShape=$($j.failedShape) failedSerialization=$($j.failedSerialization) badShapeChecks=$shapeBad restricted=$($j.permissionRestricted)"
}

# 5. Guest runtime gate checks under Node permission mode.
$r = Invoke-SafeProcess 'runtime-gate' $Node @('--permission',"--allow-fs-read=$Offline","--allow-fs-read=$Guest","--allow-fs-read=$ScratchRoot",(Join-Path $Offline 'runtime_gate_checks.mjs'))
$j = Read-Json $r.Stdout 'runtime-gate'
if ($j) {
  $checks['runtimeGate'] = [ordered]@{ schema = $j.schema; total = $j.total; failed = $j.failed; permissionRestricted = $j.permissionRestricted }
  Assert-True 'runtime-gate' (($j.schema -eq 'r15tools41-runtime-gate/1') -and ($j.permissionRestricted -eq $true) -and ($j.failed -eq 0) -and ($j.total -ge 14)) "unexpected total=$($j.total) failed=$($j.failed) restricted=$($j.permissionRestricted)"
}

# 5b. Generated observer helper against fake official package exports (synthetic protocol only).
$observerScratch = Join-Path $ScratchRoot 'observer'
[void][IO.Directory]::CreateDirectory($observerScratch)
$r = Invoke-SafeProcess 'runprofile-observer-fixture' $Node @((Join-Path $Offline 'runprofile_observer_fixture.mjs'),$observerScratch)
$j = Read-Json $r.Stdout 'runprofile-observer-fixture'
if ($j) {
  if ($j.PSObject.Properties.Name -contains 'total') {
    $checks['runprofileObserverFixture'] = [ordered]@{ schema = $j.schema; syntheticOnly = $j.syntheticOnly; actualDshUsed = $j.actualDshUsed; total = $j.total; failed = $j.failed; scratchRemoved = $j.scratchRemoved }
    Assert-True 'runprofile-observer-fixture' (($j.schema -eq 'r15tools42b-runprofile-observer-fixture/1') -and ($j.syntheticOnly -eq $true) -and ($j.actualDshUsed -eq $false) -and ($j.total -eq 4) -and ($j.failed -eq 0) -and ($j.scratchRemoved -eq $true)) "unexpected total=$($j.total) failed=$($j.failed) scratchRemoved=$($j.scratchRemoved)"
  } else {
    $checks['runprofileObserverFixture'] = [ordered]@{ schema = $j.schema; syntheticOnly = $j.syntheticOnly; actualDshUsed = $j.actualDshUsed; error = $j.error; scratchRemoved = $j.scratchRemoved }
    Add-FailedCheck 'runprofile-observer-fixture' ("threw before completing: " + $j.error)
  }
}

# 6. PowerShell driver launch serialization/argument safety.
$r = Invoke-SafeProcess 'sandbox-helper-checks' $pwshExe @('-NoLogo','-NoProfile','-NonInteractive','-File',(Join-Path $Offline 'sandbox_helper_checks.ps1'))
$j = Read-Json $r.Stdout 'sandbox-helper-checks'
if ($j) {
  $checks['sandboxHelper'] = [ordered]@{ schema = $j.schema; total = $j.total; failed = $j.failed; strictMode = $j.strictMode }
  Assert-True 'sandbox-helper-checks' (($j.failed -eq 0) -and ($j.total -ge 12)) "unexpected total=$($j.total) failed=$($j.failed)"
}

# 7. Sandbox manifest/version/isolation-report checks using the real guest modules.
$r = Invoke-SafeProcess 'sandbox-manifest-checks' $Python @('-I','-B',(Join-Path $Offline 'sandbox_manifest_checks.py'),$ScratchRoot)
$j = Read-Json $r.Stdout 'sandbox-manifest-checks'
if ($j) {
  $checks['sandboxManifest'] = [ordered]@{ schema = $j.schema; total = $j.total; failed = $j.failed; syntheticRuntimeReportOnly = $j.syntheticRuntimeReportOnly; realGuestModulesReadOnly = $j.realGuestModulesReadOnly }
  Assert-True 'sandbox-manifest-checks' (($j.syntheticRuntimeReportOnly -eq $true) -and ($j.realGuestModulesReadOnly -eq $true) -and ($j.failed -eq 0) -and ($j.total -ge 42)) "unexpected total=$($j.total) failed=$($j.failed)"
}

# 8. Synthetic archive checks through the real verify subcommand (including negative mutations).
$r = Invoke-SafeProcess 'sandbox-archive-fixture' $Python @('-I','-B',(Join-Path $Offline 'sandbox_archive_fixture.py'),$Archives)
Assert-True 'sandbox-archive-fixture' ($r.Stdout.Length -ge 0) 'fixture did not run'
$expectArchives = [ordered]@{
  'positive-smoke' = @{ exit = 0; ok = $true; reasons = @() }
  'bad-launcher-null' = @{ exit = 1; ok = $false; reasons = @('host-launcher-did-not-exit-zero') }
  'bad-launcher-missing' = @{ exit = 1; ok = $false; reasons = @('host-launcher-did-not-exit-zero') }
  'bad-launcher-string-zero' = @{ exit = 1; ok = $false; reasons = @('host-launcher-did-not-exit-zero') }
  'bad-launcher-boolean-false' = @{ exit = 1; ok = $false; reasons = @('host-launcher-did-not-exit-zero') }
  'bad-launcher-nonzero' = @{ exit = 1; ok = $false; reasons = @('host-launcher-did-not-exit-zero') }
  'bad-launcher-null-with-cleanup-unproven' = @{ exit = 1; ok = $false; reasons = @('host-launcher-did-not-exit-zero','host-automatic-cleanup-not-verified') }
  'bad-dotnet-record-down' = @{ exit = 1; ok = $false; reasons = @('initial:isolation-dns-dotnet-record-not-active','final:isolation-dns-dotnet-record-not-active') }
}
$archiveChecks = [ordered]@{}
foreach ($a in $expectArchives.Keys) {
  $dir = Join-Path $Archives $a
  Assert-True 'sandbox-archive-fixture' (Test-Path -LiteralPath $dir -PathType Container) "missing archive $a"
  if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
  $exp = $expectArchives[$a]
  $r = Invoke-SafeProcess ('sandbox-archive-' + $a) $Python @('-I','-B',(Join-Path $B 'wsb-env.py'),'verify',$dir) $exp.exit
  $j = Read-Json $r.Stdout ('sandbox-archive-' + $a)
  if ($j) {
    $got = @($j.reasons | Sort-Object)
    $want = @($exp.reasons | Sort-Object)
    $same = ($got.Count -eq $want.Count)
    if ($same) { for ($i = 0; $i -lt $want.Count; $i++) { if ($got[$i] -cne $want[$i]) { $same = $false } } }
    $good = ($j.ok -eq $exp.ok) -and $same
    $archiveChecks[$a] = [ordered]@{ exitCode = $r.ExitCode; expectedExit = $exp.exit; ok = $j.ok; reasons = @($j.reasons); pass = ($good -and $r.ExitCode -eq $exp.exit) }
    if (-not $good) { Add-FailedCheck ('sandbox-archive-' + $a) "ok=$($j.ok) reasons=$(@($j.reasons) -join ',')" }
  }
}
$checks['sandboxArchives'] = [ordered]@{ total = $archiveChecks.Count; failed = @($archiveChecks.Values | Where-Object { -not $_.pass }).Count; cases = $archiveChecks }

# 8b. Run-scoped cleanup inventory hashes owned inputs larger than 128 MiB without buffering them whole.
$r = Invoke-SafeProcess 'cleanup-evidence-large-inventory' $Python @('-I','-B',(Join-Path $Offline 'cleanup_evidence_selftest.py'),$ScratchRoot)
$j = Read-Json $r.Stdout 'cleanup-evidence-large-inventory'
if ($j) {
  $checks['cleanupEvidenceLargeInventory'] = [ordered]@{ schema = $j.schema; syntheticOnly = $j.syntheticOnly; largeBytes = $j.largeBytes; total = $j.total; failed = $j.failed; checks = $j.checks; scratchRemoved = $j.scratchRemoved }
  Assert-True 'cleanup-evidence-large-inventory' (($j.schema -eq 'r15-resume-cleanup-evidence-selftest/1') -and ($j.syntheticOnly -eq $true) -and ($j.largeBytes -gt 134217728) -and ($j.total -eq 3) -and ($j.failed -eq 0) -and ($j.checks.largeAccepted -eq $true) -and ($j.checks.countsAndTotal -eq $true) -and ($j.checks.receiptBoundedReadPreserved -eq $true) -and ($j.scratchRemoved -eq $true)) "unexpected cleanup inventory selftest ok=$($j.ok) failed=$($j.failed) scratchRemoved=$($j.scratchRemoved)"
}

# 9. Notifier evaluator self-test (R12 historical fixture read from its original location).
$r = Invoke-SafeProcess 'notifier-selftest' $Node @('--permission',"--allow-fs-read=$Kit","--allow-fs-read=$R12",(Join-Path $Kit 'selftest\run-selftest.cjs'),'--r12-history',$R12)
$j = Read-Json $r.Stdout 'notifier-selftest'
if ($j) {
  $checks['notifierSelftest'] = [ordered]@{ total = $j.total; passed = $j.passed; failed = $j.failed; permissionRestricted = $j.permissionRestricted; r12BoundFromFile = $j.r12BoundFromFile; suiteId = $j.suiteId; suiteVersion = $j.suiteVersion }
  Assert-True 'notifier-selftest' (($j.failed -eq 0) -and ($j.passed -eq $j.total) -and ($j.total -ge 14) -and ($j.permissionRestricted -eq $true) -and ($j.r12BoundFromFile -eq $true)) "unexpected total=$($j.total) passed=$($j.passed) failed=$($j.failed) restricted=$($j.permissionRestricted) r12Bound=$($j.r12BoundFromFile)"
}

# 10. Final Notifier kit manifest and read-only artifact verification.
$r = Invoke-SafeProcess 'notifier-run-r15-check' $Node @('--permission',"--allow-fs-read=$Kit",(Join-Path $Kit 'run-r15.cjs'),'check')
$j = Read-Json $r.Stdout 'notifier-run-r15-check'
if ($j) {
  $checks['notifierKitCheck'] = [ordered]@{
    mode = $j.mode; scope = $j.scope; suiteId = $j.suiteId; suiteVersion = $j.suiteVersion; processesSpawned = $j.processesSpawned; liveInsideStateChecked = $j.liveInsideStateChecked
    manifest = [ordered]@{ ok = $j.kitManifest.ok; total = $j.kitManifest.total; okCount = $j.kitManifest.okCount; bad = $j.kitManifest.bad; oob = $j.kitManifest.oob; dup = $j.kitManifest.dup; link = $j.kitManifest.link; extraCount = $j.kitManifest.extraCount }
    tgz = [ordered]@{ ok = $j.tgz.ok; outerVerified = $j.tgz.outerVerified; innerVerified = $j.tgz.innerVerified; method = $j.tgz.method; bytes = $j.tgz.facts.bytes; sha256 = $j.tgz.facts.sha256; memberCount = $j.tgz.facts.memberCount }
    layoutErrors = @($j.layoutErrors).Count
    manifestFileSha256 = (Get-Sha256 (Join-Path $Kit 'MANIFEST.sha256'))
  }
  Assert-True 'notifier-run-r15-check' (($j.mode -eq 'check') -and ($j.kitManifest.ok -eq $true) -and ($j.kitManifest.total -eq 27) -and ($j.kitManifest.okCount -eq 27) -and ($j.kitManifest.bad -eq 0) -and ($j.kitManifest.bad -eq 0) -and ($j.kitManifest.oob -eq 0) -and ($j.kitManifest.dup -eq 0) -and ($j.kitManifest.link -eq 0) -and ($j.kitManifest.extraCount -eq 0) -and (@($j.layoutErrors).Count -eq 0) -and ($j.tgz.ok -eq $true) -and ($j.tgz.outerVerified -eq $true) -and ($j.tgz.innerVerified -eq $true) -and ($j.tgz.facts.sha256 -eq 'd4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87') -and ($j.tgz.facts.bytes -eq 413808) -and ($j.tgz.facts.memberCount -eq 172) -and ($j.processesSpawned -eq 0) -and ($j.liveInsideStateChecked -eq $false)) "unexpected kit check manifest=$($j.kitManifest.okCount)/$($j.kitManifest.total) tgz=$($j.tgz.ok) layout=$(@($j.layoutErrors).Count)"
}

# 10b. Dedicated R15B sandbox gate selftest (default-off, pinned R14 + rc.5)
$r = Invoke-SafeProcess 'r15b-sandbox-selftest' $Python @('-I','-B',(Join-Path $B 'r15b-sandbox.py'),'selftest')
$j = Read-Json $r.Stdout 'r15b-sandbox-selftest'
if ($j) {
  $checks['r15bSandboxSelftest'] = [ordered]@{ ok = [bool]$j.ok; total = $j.total; failed = $j.failed }
  Assert-True 'r15b-sandbox-selftest' (($j.ok -eq $true) -and ($j.failed -eq 0) -and ($j.total -ge 6)) "unexpected r15b selftest ok=$($j.ok) total=$($j.total) failed=$($j.failed)"
}

# 10c. Independent ported contract checks: actual Notifier parser/gate, refresh-vs-send ordering,
# runtime archive producer/reader, reader-only negative controls, same-batch bridge checks.
$r = Invoke-SafeProcess 'lead-port42' $Python @('-I','-B',(Join-Path $Offline 'port42.py'))
$portMatches = @($r.Stdout -split "`r?`n" | Where-Object { $_ -match '^MATCH\s' })
$portMismatches = @($r.Stdout -split "`r?`n" | Where-Object { $_ -match '^MISMATCH\s' })
$portGroups = @($portMatches | ForEach-Object { ($_ -split '\s+')[1] })
$portControls = @($r.Stdout -split "`r?`n" | Where-Object { $_ -match '^control\s' })
$expectedPortGroups = @('empty','trio','single','trio-full3','refresh-before-send','refresh-empty-get-and-dom-after','runtime-producer-to-archive','same-batch-bridge-none','same-batch-bridge-trio','same-batch-reject-missing-final','same-batch-reject-bad-route-ifindex','same-batch-reject-wrong-runid')
$portReaderOnly = ($r.Stdout -match 'reader-only-control \+ oversize \+ 14 negative controls matched')
$portFlagsWithAndWithoutSuccess = (($r.Stdout -match 'guest-emitted-flags none \(False, \[''isolation-dns-read-error''\]\)') -and ($r.Stdout -match 'guest-emitted-flags trio \(False, \[''isolation-dns-read-error''\]\)'))
$portClean = ($r.Stdout -match 'mismatches \[\] temporary directory removed True')
$portBridgeLines = @($r.Stdout -split "`r?`n" | Where-Object { $_ -match '^bridge-control\s+\{' })
$portBridge = @($portBridgeLines | ForEach-Object { ($_ -replace '^bridge-control\s+','') | ConvertFrom-Json })
$portBridgePositive = @($portBridge | Where-Object { $_.kind -eq 'positive' })
$portBridgeNegative = @($portBridge | Where-Object { $_.kind -eq 'negative' })
$portBridgePositiveOk = (($portBridgePositive.Count -eq 1) -and (@($portBridgePositive | Where-Object { ($_.ok -ne $true) -or ($_.rc -ne 0) -or ($_.validatorRc -ne 0) -or (@($_.errors).Count -ne 0) }).Count -eq 0))
$portBridgeNegativeOk = (($portBridgeNegative.Count -eq 27) -and (@($portBridgeNegative | Where-Object { ($_.ok -ne $true) -or ($_.rc -ne 1) -or (@($_.missingExpected).Count -ne 0) }).Count -eq 0))
$portBridgeSummaryLines = @($r.Stdout -split "`r?`n" | Where-Object { $_ -match '^bridge-control-summary\s+\{' })
$portBridgeSummaryOk = $false
if ($portBridgeSummaryLines.Count -eq 1) {
  $portBridgeSummary = ($portBridgeSummaryLines[0] -replace '^bridge-control-summary\s+','') | ConvertFrom-Json
  $portBridgeSummaryOk = (($portBridgeSummary.passed -eq 28) -and ($portBridgeSummary.failed -eq 0) -and ($portBridgeSummary.total -eq 28))
}
$portBridgeOk = (($r.ExitCode -eq 0) -and ($portBridge.Count -eq 28) -and $portBridgePositiveOk -and $portBridgeNegativeOk -and $portBridgeSummaryOk)
$checks['portedContractChecks'] = [ordered]@{ exitCode = $r.ExitCode; matchedGroups = $portMatches.Count; mismatchGroups = $portMismatches.Count; groups = $portGroups; independentNegativeControls = $portControls.Count; readerOnlyPositiveAndOversize = $portReaderOnly; legacyFlagsNegativeControl = $portFlagsWithAndWithoutSuccess; allTempRemoved = $portClean; bridgeControls = $portBridge.Count; bridgePositive = $portBridgePositive.Count; bridgeNegative = $portBridgeNegative.Count; bridgePositiveOk = $portBridgePositiveOk; bridgeNegativeOk = $portBridgeNegativeOk; bridgeSummaryOk = $portBridgeSummaryOk }
Assert-True 'lead-port42' (($r.ExitCode -eq 0) -and ($portMatches.Count -eq $expectedPortGroups.Count) -and ((@($portGroups | Sort-Object) -join '|') -eq (@($expectedPortGroups | Sort-Object) -join '|')) -and ($portMismatches.Count -eq 0) -and ($portControls.Count -eq 14) -and $portReaderOnly -and $portFlagsWithAndWithoutSuccess -and $portClean -and $portBridgeOk) "unexpected port exit=$($r.ExitCode) matches=$($portMatches.Count) expected=$($expectedPortGroups.Count) mismatches=$($portMismatches.Count) controls=$($portControls.Count) reader=$($portReaderOnly) flags=$($portFlagsWithAndWithoutSuccess) clean=$($portClean) bridge=$($portBridge.Count) bridgeOk=$portBridgeOk"

# 11. Historical evidence adapters copied into B (minimal explicit read scopes; NO wildcard ProjectRoot).
$adapterChecks = [ordered]@{}
$evidenceDir = Join-Path $B 'notifier\evidence'
$r = Invoke-SafeProcess 'adapter-r15a4-lead' $Node @('--permission',"--allow-fs-read=$evidenceDir","--allow-fs-read=$Kit",(Join-Path $evidenceDir 'r15a4-lead.r15-tools41.cjs'))
$leadLines = @($r.Stdout -split "`r?`n" | Where-Object { $_.Trim().Length -gt 0 })
$matchLines = @($leadLines | Where-Object { $_ -match '^MATCH\s+\S+\s+\{' })
$nonMatchLines = @($leadLines | Where-Object { $_ -notmatch '^MATCH\s+\S+\s+\{' })
$leadSummaryOnly = (($nonMatchLines.Count -eq 1) -and ($nonMatchLines[0].TrimEnd() -ceq 'unexpected outcomes: 0'))
$adapterChecks['r15a4Lead'] = [ordered]@{ exitCode = $r.ExitCode; lines = $leadLines.Count; matchLines = $matchLines.Count; nonMatchLines = $nonMatchLines.Count; summaryLine = ($nonMatchLines -join ' | '); matchScenes = @($matchLines | ForEach-Object { ($_ -split '\s+')[1] }) }
Assert-True 'adapter-r15a4-lead' (($r.ExitCode -eq 0) -and ($matchLines.Count -eq 11) -and $leadSummaryOnly) "unexpected MATCH lines=$($matchLines.Count) stderr/other=$($nonMatchLines -join ' | ')"

$r = Invoke-SafeProcess 'adapter-lead-18' $Node @('--permission',"--allow-fs-read=$evidenceDir","--allow-fs-read=$Kit","--allow-fs-read=$R12",(Join-Path $evidenceDir 'lead-18-comparison-runner.r15-tools41.cjs'))
$j = Read-Json $r.Stdout 'adapter-lead-18'
if ($j) {
  $adapt = $j.compatAdapter
  $adapterChecks['lead18'] = [ordered]@{ exitCode = $r.ExitCode; total = $j.total; mismatches = $j.mismatches; originalControls = $adapt.originalControls; originalExpectedPass = $adapt.originalExpectedPass; originalExpectedReject = $adapt.originalExpectedReject; historicalFixtureRowsPreserved = $adapt.historicalFixtureRowsPreserved; syntheticEvidenceSupplement = $adapt.syntheticEvidenceSupplement; supplementSynthetic = $adapt.supplementProvenance.synthetic; supplementHistoricalTelemetry = $adapt.supplementProvenance.historicalTelemetry; supplementFields = @($adapt.supplementProvenance.fields) }
  Assert-True 'adapter-lead-18' (($j.total -eq 18) -and ($j.mismatches -eq 0) -and ($adapt.originalControls -eq 18) -and ($adapt.originalExpectedPass -eq 6) -and ($adapt.originalExpectedReject -eq 12) -and ($adapt.historicalFixtureRowsPreserved -eq $true) -and ($adapt.syntheticEvidenceSupplement -eq $true) -and ($adapt.supplementProvenance.synthetic -eq $true) -and ($adapt.supplementProvenance.historicalTelemetry -eq $false)) "unexpected total=$($j.total) mismatches=$($j.mismatches) supplement=$($adapt.syntheticEvidenceSupplement) provenance=$($adapt.supplementProvenance.synthetic)/$($adapt.supplementProvenance.historicalTelemetry)"
}

$r = Invoke-SafeProcess 'adapter-independent-replay' $Node @('--permission',"--allow-fs-read=$evidenceDir","--allow-fs-read=$Kit",(Join-Path $evidenceDir 'r15a4-independent-replay.r15-tools41.cjs'))
$j = Read-Json $r.Stdout 'adapter-independent-replay'
if ($j) {
  $adapt = $j.compatAdapter
  $adapterChecks['independentReplay'] = [ordered]@{ exitCode = $r.ExitCode; kit = $adapt.kit; total = $j.total; matched = $j.matched; mismatches = $j.mismatches; violations = @($j.violations).Count; originalPassedOnNewKit = $adapt.originalPassedOnNewKit; originalCases = $adapt.originalCases; adaptedCases = @($adapt.adaptedCases); adaptation = $adapt.adaptation }
  Assert-True 'adapter-independent-replay' (($j.total -eq 24) -and ($j.matched -eq 24) -and ($j.mismatches -eq 0) -and (@($j.violations).Count -eq 0) -and ($adapt.kit -eq 'r15-tools41') -and (@($adapt.adaptedCases) -join ',' -eq 'disabled-target') -and ($adapt.originalCases -eq 24) -and ($adapt.originalPassedOnNewKit -eq 23)) "unexpected total=$($j.total) matched=$($j.matched) mismatches=$($j.mismatches) violations=$(@($j.violations).Count)"
}
$checks['adapters'] = $adapterChecks

$finished = [DateTime]::UtcNow
$allPassed = ($failures.Count -eq 0)
$removedScratch = $false
if ($ownedScratch -and $allPassed -and -not $KeepScratch) {
  $resolvedScratch = (Resolve-Path -LiteralPath $ScratchRoot).Path
  if ($scratchAllowed -and ($resolvedScratch -ieq $ScratchRoot)) { Remove-Item -LiteralPath $resolvedScratch -Recurse -Force; $removedScratch = -not (Test-Path -LiteralPath $resolvedScratch) }
}
$nodeVersion = (& $Node --version | Out-String).Trim()
$pythonVersion = (& $Python -I -B --version 2>&1 | Out-String).Trim()
$pwshVersion = (& $pwshExe -NoLogo -NoProfile -NonInteractive -Command '$PSVersionTable.PSVersion.ToString()' | Out-String).Trim()
$summary = [ordered]@{
  schema = 'r15tools42-offline-run/1'
  generatedBy = 'offline/run-offline.ps1'
  startedUtc = $started.ToString('o')
  finishedUtc = $finished.ToString('o')
  allPassed = $allPassed
  failures = @($failures)
  tools = [ordered]@{ node = $nodeVersion; python = $pythonVersion; powershell = $pwshVersion; pythonInvocation = 'python -I -B'; bytecodeWrites = 'disabled by -B' }
  sandboxMode = [ordered]@{ windowsSandboxStarted = $false; dshStarted = $false; browserStarted = $false; networkServiceStarted = $false; userProfileTouched = $false; realBusinessAcceptance = $false; note = 'Plan A: static and pure-offline synthetic checks only.' }
  environment = [ordered]@{ variablesRemovedByFilter = $script:removedEnvCount; sanitizedPerProcess = $true; wildcardReadPermissionUsedOnlyByHistoricalAdapters = $false }
  inputIdentity = [ordered]@{
    order = $inputNames
    algorithm = 'sha256(ascii(concat(lowercase member sha256 hex)))'
    originalT = [ordered]@{ path = $Baseline; combinedSha256 = $baselineHash; expected = $ExpectedBaselineHash; matched = ($baselineHash -eq $ExpectedBaselineHash) }
    modifiedB = [ordered]@{ combinedSha256 = $finalHash; differsFromOriginal = ($finalHash -ne $baselineHash); members = [ordered]@{} }
  }
  scratch = [ordered]@{ projectExternal = $true; syntheticOnly = $true; ownedTemporary = $ownedScratch; removedAfterPass = $removedScratch; retainedForDiagnostics = ($ownedScratch -and -not $removedScratch) }
  evidence = [ordered]@{ directory = 'evidence/offline-regression'; stdoutStderrOnlyInThisDirectory = $true; rawToolOutputs = @($ledger | ForEach-Object { $_.stdout }) }
  checks = $checks
  commands = @($ledger)
}
foreach ($n in $inputNames) {
  $summary.inputIdentity.modifiedB.members[$n] = [ordered]@{ t = (Get-Sha256 (Join-Path $Baseline $n)); b = (Get-Sha256 (Join-Path $B $n)); changed = ((Get-Sha256 (Join-Path $Baseline $n)) -ne (Get-Sha256 (Join-Path $B $n))) }
}
$json = $summary | ConvertTo-Json -Depth 14
[IO.File]::WriteAllText((Join-Path $Evidence 'run-summary.json'), $json + "`n", $Utf8)
[IO.File]::WriteAllText((Join-Path $Evidence 'commands.json'), (([ordered]@{ schema = 'r15tools42-offline-commands/1'; allPassed = $allPassed; commands = @($ledger) }) | ConvertTo-Json -Depth 8) + "`n", $Utf8)
Write-Output ("R15 Tools 44 offline run: {0}; commands={1}; failures={2}; scratchRemoved={3}; summary=evidence/offline-regression/run-summary.json" -f $(if ($allPassed) { 'PASS' } else { 'FAIL' }), $ledger.Count, $failures.Count, $removedScratch)
foreach ($f in $failures) { Write-Output ("FAIL: " + $f) }
if (-not $allPassed) { exit 1 }
exit 0
