param([ValidateSet("dry-run","real")][string]$Mode = "dry-run")
$ErrorActionPreference = "Continue"
$run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
. (Join-Path $run 'scripts\env.ps1') -Slot final | Out-Null
Set-Location 'WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-final'
$env:NODE_OPTIONS = '--require "WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-6/windows/r6w-20261218-1105/scripts/gh-guard.cjs"'
$prefix = if ($Mode -eq "dry-run") { "FINAL-15-local-gate-changed-dryrun" } else { "FINAL-16-local-gate-changed" }
$log = Join-Path $run ("logs\" + $prefix + ".log")
$exitLog = Join-Path $run ("logs\" + $prefix + ".exit.txt")
$env:R6_GH_GUARD_LOG = Join-Path $run ("logs\" + $prefix + "-gh-guard.jsonl")
$env:R6_GH_GUARD_MARKER = $prefix
$env:R7_POSIX_FIXTURE_LOG = Join-Path $run ("logs\" + $prefix + "-fixture-hits.jsonl")
foreach ($p in @($log,$exitLog,$env:R6_GH_GUARD_LOG,$env:R7_POSIX_FIXTURE_LOG)) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force } }
Write-Host ("GUARD_ACTIVE=" + (Test-Path -LiteralPath "WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-6/windows/r6w-20261218-1105/scripts/gh-guard.cjs") + " NODE_OPTIONS=" + $env:NODE_OPTIONS)
$argv = @("scripts/gate/local-gate.mjs","--tier","changed")
if ($Mode -eq "dry-run") { $argv += "--dry-run" }
Write-Host ("RUN_MODE=" + $Mode + " command=node " + ($argv -join " "))
& node @argv *> $log
$code = $LASTEXITCODE
Set-Content -LiteralPath $exitLog -Value ("LOCAL_GATE_" + $Mode.ToUpper() + "_EXIT=" + $code) -Encoding utf8
Write-Host ("LOCAL_GATE_EXIT=" + $code)
foreach ($p in @($env:R6_GH_GUARD_LOG,$env:R7_POSIX_FIXTURE_LOG)) {
  if (Test-Path -LiteralPath $p) { Write-Host ("EVIDENCE " + (Split-Path -Leaf $p) + " lines=" + @(Get-Content -LiteralPath $p).Count) } else { Write-Host ("EVIDENCE " + (Split-Path -Leaf $p) + " ABSENT") }
}
Write-Host ("GIT_STATUS_COUNT=" + @(git status --porcelain).Count)
Write-Host ("HEAD=" + (git rev-parse HEAD))
exit $code
