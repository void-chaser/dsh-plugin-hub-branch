param([string]$Slot = 'build')
. "$PSScriptRoot\env.ps1" -Slot $Slot
Set-Location 'WORKSPACE/dsh-plugin-hub\worktrees\rc3-acceptance-r4'
$log = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gate-test-nobail.log'
$sw=[System.Diagnostics.Stopwatch]::StartNew()
& pnpm -r --no-bail --filter '!dsh-plugin-hub' run test *> $log
$code=$LASTEXITCODE; $sw.Stop()
Add-Content -Path 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gates-results.txt' -Value "testNobail`tpnpm -r --no-bail --filter !dsh-plugin-hub run test`texit=$code`tseconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))`tend=$(Get-Date -Format o)" -Encoding utf8
Write-Host "nobail exit=$code seconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))"
Write-Host 'NOBAIL_DONE'