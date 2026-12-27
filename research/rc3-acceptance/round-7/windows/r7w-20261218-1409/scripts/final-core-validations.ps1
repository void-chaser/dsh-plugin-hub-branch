$ErrorActionPreference = "Continue"
$run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
. (Join-Path $run 'scripts\env.ps1') -Slot final | Out-Null
Set-Location 'WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-final'
$steps = @(
  @{ Name = 'FINAL-03-build'; Argv = @('pnpm','build') },
  @{ Name = 'FINAL-04-typecheck'; Argv = @('pnpm','typecheck') },
  @{ Name = 'FINAL-05-typecheck-scripts'; Argv = @('pnpm','typecheck:scripts') },
  @{ Name = 'FINAL-06-lint'; Argv = @('pnpm','lint') },
  @{ Name = 'FINAL-07-contract'; Argv = @('pnpm','contract') },
  @{ Name = 'FINAL-08-test-contract'; Argv = @('pnpm','test:contract') },
  @{ Name = 'FINAL-09-pack-check'; Argv = @('pnpm','pack:check') },
  @{ Name = 'FINAL-10-npmlayout-pnpm'; Argv = @('pnpm','verify:npmlayout') },
  @{ Name = 'FINAL-11-npmlayout-direct'; Argv = @('node','scripts/gate/verify-npm-layout.ts') },
  @{ Name = 'FINAL-12-dir-imports-hard'; Argv = @('node','scripts/gate/verify-dir-imports.mjs','--package','dsh-mcp-manager','--package','dsh-notifier') },
  @{ Name = 'FINAL-13-dir-imports-soft'; Argv = @('node','scripts/gate/verify-dir-imports.mjs','--package','dsh-provider-usage','--soft') },
  @{ Name = 'FINAL-14-aggregate-check'; Argv = @('node','scripts/gate/aggregate.ts','--check') }
)
$failed = 0
foreach ($step in $steps) {
  $log = Join-Path $run ("logs\" + $step.Name + ".log")
  $exitFile = Join-Path $run ("logs\" + $step.Name + ".exit.txt")
  $argv = $step.Argv
  $rest = @()
  if ($argv.Count -gt 1) { $rest = $argv[1..($argv.Count - 1)] }
  & $argv[0] @rest *> $log
  $code = $LASTEXITCODE
  Set-Content -LiteralPath $exitFile -Value ($step.Name + "_EXIT=" + $code) -Encoding utf8
  Write-Host ($step.Name + " exit=" + $code)
  if ($code -ne 0) { $failed++ }
}
Write-Host ("CORE_FAILED_STEPS=" + $failed)
if ($failed -gt 0) { exit 1 } else { exit 0 }
