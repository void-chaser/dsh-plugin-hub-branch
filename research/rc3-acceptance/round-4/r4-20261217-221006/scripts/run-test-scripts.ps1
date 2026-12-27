param([string]$Slot = 'scripts')
. "$PSScriptRoot\env.ps1" -Slot $Slot
Set-Location 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\temp\scripts-copy'
$log = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gate-test-scripts.log'
$sw=[System.Diagnostics.Stopwatch]::StartNew()
& pnpm test:scripts *> $log
$code=$LASTEXITCODE; $sw.Stop()
Add-Content -Path 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006\logs\gates-results.txt' -Value "testScripts`tpnpm test:scripts (disposable copy)`texit=$code`tseconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))`tend=$(Get-Date -Format o)" -Encoding utf8
Write-Host "test:scripts exit=$code seconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))"
Write-Host 'SCRIPTS_DONE'