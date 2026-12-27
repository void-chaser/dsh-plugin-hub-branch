param([string]$Slot = 'build')
. "$PSScriptRoot\env.ps1" -Slot $Slot
$ErrorActionPreference = 'Continue'
Set-Location 'WORKSPACE/dsh-plugin-hub\worktrees\rc3-acceptance-r4'
$res = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gates-results.txt'
Set-Content -Path $res -Value "# gate run slot=$Slot start=$(Get-Date -Format o)" -Encoding utf8
$steps = [ordered]@{ build='build'; typecheck='typecheck'; typecheckScripts='typecheck:scripts'; lint='lint'; testContract='test:contract'; packCheck='pack:check'; test='test' }
foreach ($k in $steps.Keys) {
  $s = $steps[$k]
  $log = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gate-' + $k + '.log'
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $global:LASTEXITCODE = 0
  & pnpm $s *> $log
  $code = $LASTEXITCODE
  $sw.Stop()
  $line = "$k`tpnpm $s`texit=$code`tseconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))`tend=$(Get-Date -Format o)"
  Add-Content -Path $res -Value $line -Encoding utf8
  Write-Host $line
}
Write-Host 'GATES_DONE'