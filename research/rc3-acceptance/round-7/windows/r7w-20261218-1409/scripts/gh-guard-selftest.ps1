$ErrorActionPreference = "Continue"
$run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
$env:NODE_OPTIONS = '--require "WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-6/windows/r6w-20261218-1105/scripts/gh-guard.cjs"'
$env:R6_GH_GUARD_LOG = Join-Path $run "logs\FINAL-15-gh-guard-selftest.jsonl"
$env:R6_GH_GUARD_MARKER = "FINAL-15-selftest"
if (Test-Path -LiteralPath $env:R6_GH_GUARD_LOG) { Remove-Item -LiteralPath $env:R6_GH_GUARD_LOG -Force }
& node -e "try { require('node:child_process').spawnSync('gh', ['--version']); process.stdout.write('UNBLOCKED'); process.exit(9); } catch (e) { process.stdout.write(e.code + '|' + e.message.split(':')[0]); process.exit(0); }" *> (Join-Path $run "logs\FINAL-15-gh-guard-selftest.log")
$code = $LASTEXITCODE
Set-Content -LiteralPath (Join-Path $run "logs\FINAL-15-gh-guard-selftest.exit.txt") -Value ("GUARD_SELFTEST_EXIT=" + $code) -Encoding utf8
Write-Host ("GUARD_SELFTEST_EXIT=" + $code)
Get-Content -LiteralPath (Join-Path $run "logs\FINAL-15-gh-guard-selftest.log")
if (Test-Path -LiteralPath $env:R6_GH_GUARD_LOG) { Write-Host ("GUARD_SELFTEST_HITS=" + @(Get-Content -LiteralPath $env:R6_GH_GUARD_LOG).Count) } else { Write-Host "GUARD_SELFTEST_HITS=0_FILE_ABSENT" }
exit $code