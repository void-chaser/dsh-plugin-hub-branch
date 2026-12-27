param([string]$Slot = 'base')
. "$PSScriptRoot\env.ps1" -Slot $Slot
Set-Location 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\temp\baseline-wt'
$log = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gate-test-baseline.log'
$sw=[System.Diagnostics.Stopwatch]::StartNew()
& pnpm -r --no-bail --filter '!dsh-plugin-hub' run test *> $log
$code=$LASTEXITCODE; $sw.Stop()
Add-Content -Path 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gates-results.txt' -Value "baselineTest`tpnpm -r --no-bail --filter !dsh-plugin-hub run test (baseline worktree)`texit=$code`tseconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))`tend=$(Get-Date -Format o)" -Encoding utf8
Write-Host "baseline exit=$code seconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))"
Write-Host 'BASELINE_DONE'