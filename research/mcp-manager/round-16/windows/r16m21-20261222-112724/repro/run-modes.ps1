$ErrorActionPreference = 'Stop'
$batch = Split-Path -Parent $PSScriptRoot
$node = 'D:\Apps\NodeJS\node.exe'
$script = Join-Path $PSScriptRoot 'r16m21-import-contract.mjs'
$fixtures = Join-Path $PSScriptRoot 'fixtures.json'
$manifest = Join-Path $PSScriptRoot 'approved-manifest.json'
$evidence = Join-Path $batch 'evidence'
$out = Join-Path $batch 'out'
$safeCwd = Join-Path $out 'safe-process-cwd'
$workspace = [System.IO.Path]::GetFullPath((Join-Path $batch '..\..\..\..\..'))
$lib = Join-Path $workspace 'worktrees\r16-mcp-import\packages\dsh-mcp-manager\lib\index.js'

$allowReadArgs = @($script, $fixtures, $manifest, $lib) | ForEach-Object { "--allow-fs-read=$_" }
$allowReadArgs = $allowReadArgs -join ' '

foreach ($dir in @($safeCwd, (Join-Path $out 'tmp'), (Join-Path $out 'home'), (Join-Path $out 'dsh-home'), $evidence)) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
}

$systemRoot = $env:SystemRoot
$exitCodes = [ordered]@{}
$outerChecks = [ordered]@{}
$manifestObj = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
$expectedIds = @($manifestObj.cases | ForEach-Object { $_.id } | Sort-Object)
$expectedTargetFailIds = @($manifestObj.expectedTargetFailureIds | Sort-Object)

foreach ($mode in @('current', 'target')) {
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $node
  $psi.Arguments = "--permission $allowReadArgs `"$script`" --mode $mode"
  $psi.WorkingDirectory = $safeCwd
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
  $psi.Environment.Clear()
  $psi.Environment['SystemRoot'] = $systemRoot
  $psi.Environment['WINDIR'] = $systemRoot
  $psi.Environment['TEMP'] = Join-Path $out 'tmp'
  $psi.Environment['TMP'] = Join-Path $out 'tmp'
  $psi.Environment['HOME'] = Join-Path $out 'home'
  $psi.Environment['USERPROFILE'] = Join-Path $out 'home'
  $psi.Environment['DSH_HOME'] = Join-Path $out 'dsh-home'
  $p = [System.Diagnostics.Process]::Start($psi)
  $stdoutTask = $p.StandardOutput.ReadToEndAsync()
  $stderrTask = $p.StandardError.ReadToEndAsync()
  $p.WaitForExit()
  $stdout = $stdoutTask.GetAwaiter().GetResult()
  $stderr = $stderrTask.GetAwaiter().GetResult()
  [System.IO.File]::WriteAllText((Join-Path $evidence "$mode.stdout.json"), $stdout, [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText((Join-Path $evidence "$mode.stderr.txt"), $stderr, [System.Text.UTF8Encoding]::new($false))
  $exitCodes[$mode] = $p.ExitCode

  $parsed = $stdout | ConvertFrom-Json
  $actualIds = @($parsed.results | ForEach-Object { $_.id } | Sort-Object)
  $failIds = @($parsed.results | Where-Object { -not $_.pass } | ForEach-Object { $_.id } | Sort-Object)
  $expectedExit = if ($mode -eq 'current') { 0 } else { 1 }
  $expectedFailIds = if ($mode -eq 'current') { @() } else { $expectedTargetFailIds }
  $idSetOk = ($actualIds -join '|') -eq ($expectedIds -join '|')
  $failSetOk = ($failIds -join '|') -eq ($expectedFailIds -join '|')
  $stderrEmpty = ($stderr.Length -eq 0)
  $preLoadOk = ($parsed.preLoadVerified -eq $true) -and ($parsed.builtEntrySha256 -eq $manifestObj.builtEntrySha256) -and ($parsed.fixturesSha256 -eq $manifestObj.fixturesSha256)
  $outerOk = ($p.ExitCode -eq $expectedExit) -and $idSetOk -and $failSetOk -and $stderrEmpty -and $preLoadOk -and ($parsed.totals.controls -eq 16) -and ($parsed.totals.controlFailed -eq 0)
  $outerChecks[$mode] = [ordered]@{
    childExitCode = $p.ExitCode
    expectedChildExitCode = $expectedExit
    stderrBytes = $stderr.Length
    preLoadVerified = $preLoadOk
    executedCases = $parsed.results.Count
    idSetExactMatch = $idSetOk
    passed = $parsed.totals.passed
    failed = $parsed.totals.failed
    controlsSubset = $parsed.totals.controls
    controlFailed = $parsed.totals.controlFailed
    failIdSetExactMatch = $failSetOk
    failIds = $failIds
    outerOk = $outerOk
  }
}

$allOk = ($outerChecks.current.outerOk -eq $true) -and ($outerChecks.target.outerOk -eq $true)
$summary = [ordered]@{
  schema = 'r16-m21-runner-exit-v1'
  node = $node
  modes = $exitCodes
  outerVerificationOk = $allOk
}
[System.IO.File]::WriteAllText((Join-Path $evidence 'exit-codes.json'), ($summary | ConvertTo-Json -Depth 4) + "`n", [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText((Join-Path $evidence 'outer-verification.json'), ($outerChecks | ConvertTo-Json -Depth 6) + "`n", [System.Text.UTF8Encoding]::new($false))
$summary | ConvertTo-Json -Depth 4
if (-not $allOk) {
  throw "Outer verification failed; inspect evidence/outer-verification.json"
}
