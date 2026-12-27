param([int]$Runs = 12)
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot 'env.ps1') -Slot verify | Out-Null
Set-Location 'WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-verify'
$log = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409\logs\D-02-mcp-isolation-regression.log'
$exitLog = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409\logs\D-02-mcp-isolation-regression.exit.txt'
if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force }
if (Test-Path -LiteralPath $exitLog) { Remove-Item -LiteralPath $exitLog -Force }
Add-Content -LiteralPath $log -Value ('command: pnpm --filter @wingsky-1/dsh-mcp-manager exec vitest run --root ../.. packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts packages/dsh-mcp-manager/test/integration/apply-listeners-shape.test.ts --maxWorkers=3 --reporter=verbose')
Add-Content -LiteralPath $log -Value ('shared DSH_HOME: ' + $env:DSH_HOME)
$codes = @()
for ($i = 1; $i -le $Runs; $i++) {
  Add-Content -LiteralPath $log -Value ('===== isolated regression run ' + $i + ' =====')
  & pnpm --filter @wingsky-1/dsh-mcp-manager exec vitest run --root ../.. packages/dsh-mcp-manager/test/e2e/smoke-apply-shape.test.ts packages/dsh-mcp-manager/test/e2e/smoke-config-post-shape.test.ts packages/dsh-mcp-manager/test/integration/apply-listeners-shape.test.ts --maxWorkers=3 --reporter=verbose *>> $log
  $code = $LASTEXITCODE
  $codes += $code
  Add-Content -LiteralPath $exitLog -Value ('run ' + $i + ' exit=' + $code)
}
$failed = @($codes | Where-Object { $_ -ne 0 }).Count
Add-Content -LiteralPath $exitLog -Value ('runs=' + $Runs + ' failedRuns=' + $failed + ' exits=' + ($codes -join ','))
if ($failed -gt 0) { exit 1 } else { exit 0 }
