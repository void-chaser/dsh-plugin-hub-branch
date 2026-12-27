$ErrorActionPreference = "Stop"
$wt = 'WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-final'
$run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
$log = Join-Path $run 'logs\FINAL-01-apply-sequence.log'
Start-Transcript -LiteralPath $log -Force | Out-Null
try {
  function Invoke-GitChecked([string[]]$GitArgs) {
    & git @GitArgs
    if ($LASTEXITCODE -ne 0) { throw ("git failed exit=" + $LASTEXITCODE + " args=" + ($GitArgs -join " ")) }
  }
  if (Test-Path -LiteralPath (Join-Path $run "temp\final-combined-index")) { Remove-Item -LiteralPath (Join-Path $run "temp\final-combined-index") -Force }
  $baseline = '952447f9eda5ad6f388d12484fc1238dfe413d06'
  $patches = @(@{Name='P'; Path='WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\stabilization\rc3-stabilization.patch'; Hash='E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F'}, @{Name='A'; Path='WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105\patches\A-windows-gate.patch'; Hash='187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF'}, @{Name='A2-final'; Path='WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409\patches\A2-windows-posix-fixture-and-mcp-isolation.patch'; Hash='28C56D9D27AAE6D07813C33F5DB0BBC377E16AF96BF52EBE1C583FD0C6E68D14'}, @{Name='B'; Path='WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105\patches\B-provider-usage-usg-bug-01.patch'; Hash='41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791'})
  $head = (& git -C $wt rev-parse HEAD).Trim()
  Write-Host "HEAD=$head"
  if ($head -ne $baseline) { throw "unexpected HEAD $head" }
  $before = @(& git -C $wt status --porcelain)
  Write-Host ("BEFORE_STATUS_COUNT=" + $before.Count)
  if ($before.Count -ne 0) { throw "worktree not clean before apply" }
  foreach ($patch in $patches) {
    $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $patch.Path).Hash
    Write-Host ("PATCH=" + $patch.Name + " SHA256=" + $actual + " EXPECTED=" + $patch.Hash + " MATCH=" + ($actual -eq $patch.Hash))
    if ($actual -ne $patch.Hash) { throw ("hash mismatch " + $patch.Path) }
    & git -C $wt apply --binary --check $patch.Path
    Write-Host ("CHECK=" + $patch.Name + " EXIT=" + $LASTEXITCODE)
    if ($LASTEXITCODE -ne 0) { throw ("check failed " + $patch.Name) }
    & git -C $wt apply --binary $patch.Path
    Write-Host ("APPLY=" + $patch.Name + " EXIT=" + $LASTEXITCODE)
    if ($LASTEXITCODE -ne 0) { throw ("apply failed " + $patch.Name) }
  }
  $after = @(& git -C $wt status --porcelain)
  Write-Host ("AFTER_STATUS_COUNT=" + $after.Count)
  $after | ForEach-Object { Write-Host $_ }
  $idx = Join-Path $run 'temp\final-combined-index'
  $env:GIT_INDEX_FILE = $idx
  & git -C $wt read-tree HEAD
  if ($LASTEXITCODE -ne 0) { throw "read-tree failed" }
  & git -C $wt add -A
  if ($LASTEXITCODE -ne 0) { throw "add failed" }
  $tree = (& git -C $wt write-tree).Trim()
  $numOut = Join-Path $run "artifacts\final-combined-numstat.txt"
  $nameOut = Join-Path $run "artifacts\final-combined-name-status.tsv"
  & git -C $wt diff --cached --numstat "--output=$numOut" $baseline
  Write-Host ("DIFF_NUMSTAT_EXIT=" + $LASTEXITCODE)
  if ($LASTEXITCODE -ne 0) { throw "numstat failed" }
  & git -C $wt diff --cached --name-status "--output=$nameOut" $baseline
  Write-Host ("DIFF_NAMESTATUS_EXIT=" + $LASTEXITCODE)
  if ($LASTEXITCODE -ne 0) { throw "name-status failed" }
  & git -C $wt diff --cached --check $baseline
  Write-Host ("DIFF_CHECK_EXIT=" + $LASTEXITCODE)
  if ($LASTEXITCODE -ne 0) { throw "diff check failed" }
  Remove-Item Env:GIT_INDEX_FILE
  Remove-Item -LiteralPath $idx -Force
  $numstatPath = Join-Path $run "artifacts\final-combined-numstat.txt"
  $added = 0; $deleted = 0; $fileCount = 0
  Get-Content -LiteralPath $numstatPath | ForEach-Object { $parts = $_ -split "`t"; if ($parts.Count -eq 3) { $fileCount++; if ($parts[0] -match "^[0-9]+$") { $added += [int]$parts[0]; $deleted += [int]$parts[1] } } }
  Write-Host ("FINAL_COMBINED_TREE=" + $tree)
  Write-Host ("FINAL_COMBINED_FILES=" + $fileCount)
  Write-Host ("FINAL_COMBINED_NUMSTAT=" + $added + "/" + $deleted)
  Write-Host "RESULT=PASS"
} finally {
  if (Test-Path Env:GIT_INDEX_FILE) { Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue }
  Stop-Transcript | Out-Null
}
