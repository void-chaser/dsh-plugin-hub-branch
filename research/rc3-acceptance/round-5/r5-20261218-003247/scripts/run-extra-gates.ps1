param([string]$Slot = 'extra')
. "$PSScriptRoot\env.ps1" -Slot $Slot
$ErrorActionPreference = 'Continue'
Set-Location 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-5\r5-20261218-003247\temp\cand-wt'
$res = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-5\r5-20261218-003247\logs\gates-extra-results.txt'
Set-Content -Path $res -Value "# extra gate run slot=$Slot start=$(Get-Date -Format o)" -Encoding utf8
$steps = @(
  @{k='dirImportsHard'; exe='node'; args=@('scripts/gate/verify-dir-imports.mjs','--package','dsh-mcp-manager','--package','dsh-notifier')},
  @{k='dirImportsSoft'; exe='node'; args=@('scripts/gate/verify-dir-imports.mjs','--package','dsh-provider-usage','--soft')},
  @{k='exportNotifier'; exe='node'; args=@('scripts/gate/export-surface-snapshot.mjs','--package','dsh-notifier')},
  @{k='exportMcp'; exe='node'; args=@('scripts/gate/export-surface-snapshot.mjs','--package','dsh-mcp-manager')},
  @{k='exportUsage'; exe='node'; args=@('scripts/gate/export-surface-snapshot.mjs','--package','dsh-provider-usage')},
  @{k='sharedFanin'; exe='node'; args=@('scripts/gate/verify-shared-fanin.mjs')},
  @{k='hostSeams'; exe='node'; args=@('scripts/gate/verify-host-seams.mjs')},
  @{k='usageShape'; exe='node'; args=@('scripts/gate/verify-provider-usage-shape.mjs')},
  @{k='contract'; exe='pnpm'; args=@('contract')},
  @{k='aggregateCheck'; exe='pnpm'; args=@('aggregate:check')},
  @{k='strykerCheck'; exe='pnpm'; args=@('stryker:check')},
  @{k='formatCheck'; exe='pnpm'; args=@('format:check')},
  @{k='forbidSrcTests'; exe='node'; args=@('scripts/gate/forbid-src-tests.mjs')},
  @{k='forbidHomedir'; exe='node'; args=@('scripts/gate/forbid-homedir-src.mjs')},
  @{k='forbidModuleState'; exe='node'; args=@('scripts/gate/forbid-module-state-src.mjs')},
  @{k='forbidRawExit2'; exe='node'; args=@('scripts/gate/forbid-raw-exit2.mjs')},
  @{k='docsCheck'; exe='pnpm'; args=@('docs:check')},
  @{k='scriptsIndex'; exe='node'; args=@('scripts/gate/verify-scripts-index.mjs')},
  @{k='coverageScope'; exe='node'; args=@('scripts/gate/verify-coverage-scope.mjs')},
  @{k='proseCounts'; exe='node'; args=@('scripts/gate/verify-prose-counts.mjs')},
  @{k='vendoredBinaries'; exe='node'; args=@('scripts/gate/verify-vendored-binaries.mjs')},
  @{k='ciIsm'; exe='node'; args=@('scripts/gate/ci-ism-check.mjs')},
  @{k='pluginLocale'; exe='node'; args=@('scripts/gate/plugin-locale.ts')},
  @{k='npmLayout'; exe='pnpm'; args=@('verify:npmlayout')}
)
foreach ($step in $steps) {
  $k = $step.k
  $log = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-5\r5-20261218-003247\logs\extra-' + $k + '.log'
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $global:LASTEXITCODE = 0
  & $step.exe @($step.args) *> $log
  $code = $LASTEXITCODE
  $sw.Stop()
  $line = "$k`t$($step.exe) $($step.args -join ' ')`texit=$code`tseconds=$([math]::Round($sw.Elapsed.TotalSeconds,1))`tend=$(Get-Date -Format o)"
  Add-Content -Path $res -Value $line -Encoding utf8
  Write-Host $line
}
Write-Host 'EXTRA_GATES_DONE'