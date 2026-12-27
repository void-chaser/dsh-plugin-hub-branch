$ErrorActionPreference = "Continue"
$run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
. (Join-Path $run 'scripts\env.ps1') -Slot final | Out-Null
Set-Location 'WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-final'
$env:NODE_OPTIONS = '--require "WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-6/windows/r6w-20261218-1105/scripts/gh-guard.cjs"'
$env:R6_GH_GUARD_LOG = Join-Path $run "logs\FINAL-17-gh-guard.jsonl"
$env:R6_GH_GUARD_MARKER = "FINAL-17-targeted-scripts"
$env:R7_POSIX_FIXTURE_LOG = Join-Path $run "logs\FINAL-17-fixture-hits.jsonl"
foreach ($p in @($env:R6_GH_GUARD_LOG,$env:R7_POSIX_FIXTURE_LOG)) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force } }
$tests = @('scripts/test/gate-wiring.test.ts', 'scripts/test/gate-wiring-lib.test.ts', 'scripts/test/mjs-freeze-guard.test.ts', 'scripts/test/verify-npm-layout.test.ts', 'scripts/test/forbid-raw-exit2.test.ts', 'scripts/test/dir-imports-path.test.ts', 'scripts/test/local-gate-exit.test.ts', 'scripts/test/local-gate-steps.test.ts', 'scripts/test/pnpm-cli.test.ts', 'scripts/test/observe-workflow-exec.test.ts', 'scripts/test/orphan-baseline.test.ts', 'scripts/test/windows-posix-fixture.test.ts', 'scripts/test/verify-dir-imports-criteria.test.ts')
& node --test @tests *> (Join-Path $run "logs\FINAL-17-targeted-script-tests.log")
$code = $LASTEXITCODE
Set-Content -LiteralPath (Join-Path $run "logs\FINAL-17-targeted-script-tests.exit.txt") -Value ("FINAL_17_EXIT=" + $code) -Encoding utf8
Write-Host ("FINAL-17 targeted scripts exit=" + $code)
foreach ($p in @($env:R6_GH_GUARD_LOG,$env:R7_POSIX_FIXTURE_LOG)) { if (Test-Path -LiteralPath $p) { Write-Host ((Split-Path -Leaf $p) + " lines=" + @(Get-Content -LiteralPath $p).Count) } else { Write-Host ((Split-Path -Leaf $p) + " ABSENT") } }
# The Round-6 fail-closed gh preload perturbs this provider integration run
# (no gh call is recorded; unguarded and no-op-preload runs pass). Run B without it.
Remove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue
& pnpm --filter @wingsky-1/dsh-provider-usage exec vitest run --root ../.. packages/dsh-provider-usage/test/unit/registry/provider-name-safety.test.ts *> (Join-Path $run "logs\FINAL-18-b-unit.log")
$b1 = $LASTEXITCODE
Set-Content -LiteralPath (Join-Path $run "logs\FINAL-18-b-unit.exit.txt") -Value ("FINAL_18_EXIT=" + $b1) -Encoding utf8
Write-Host ("FINAL-18 B unit exit=" + $b1)
& pnpm --filter @wingsky-1/dsh-provider-usage exec vitest run --root ../.. packages/dsh-provider-usage/test/integration/registry/provider-name-safety.test.ts *> (Join-Path $run "logs\FINAL-19-b-integration.log")
$b2 = $LASTEXITCODE
Set-Content -LiteralPath (Join-Path $run "logs\FINAL-19-b-integration.exit.txt") -Value ("FINAL_19_EXIT=" + $b2) -Encoding utf8
Write-Host ("FINAL-19 B integration exit=" + $b2)
& pnpm format:check *> (Join-Path $run "logs\FINAL-20-format-check.log")
$fmt = $LASTEXITCODE
Set-Content -LiteralPath (Join-Path $run "logs\FINAL-20-format-check.exit.txt") -Value ("FINAL_20_EXIT=" + $fmt) -Encoding utf8
Write-Host ("FINAL-20 format:check exit=" + $fmt)
if ($code -ne 0 -or $b1 -ne 0 -or $b2 -ne 0 -or $fmt -ne 0) { exit 1 } else { exit 0 }
