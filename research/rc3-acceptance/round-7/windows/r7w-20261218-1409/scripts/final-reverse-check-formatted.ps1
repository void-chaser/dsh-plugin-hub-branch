param([string]$Workspace = 'WORKSPACE/dsh-plugin-hub')
$ErrorActionPreference = 'Stop'
$run = Join-Path $Workspace 'research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
$wt = Join-Path $Workspace 'worktrees\r7-windows-final-reverse2'
$main = Join-Path $Workspace 'main'
$base = '952447f9eda5ad6f388d12484fc1238dfe413d06'
$expectedTree = '8db38dc3f1f0fd2480db222101d95cd678a2a202'
$log = Join-Path $run 'logs\REV-03-final-formatted-apply-reverse-check.log'
$artifact = Join-Path $run 'artifacts'
if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force }
function Log([object]$v) { Add-Content -LiteralPath $log -Value ([string]$v) -Encoding utf8 }
function Run-Git([string[]]$gargs, [switch]$AllowNonZero) {
  Log ('> git ' + ($gargs -join ' '))
  $out = & git @gargs 2>&1
  $code = $LASTEXITCODE
  foreach ($line in $out) { Log ([string]$line) }
  Log ('[exit ' + $code + ']')
  if ($code -ne 0 -and -not $AllowNonZero) { throw ('git failed: ' + ($gargs -join ' ')) }
  return $code
}
$patches = @(
  @{ Name = 'P'; Path = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\stabilization\rc3-stabilization.patch'; Hash = 'E8E33E8E9B4400C14DADE7AAFFD31C0C83EDAEF5DD1BC50F46C3F0966A34850F' },
  @{ Name = 'A'; Path = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105\patches\A-windows-gate.patch'; Hash = '187EAE28732141B02037F06ED4943AA0526DFB4CA9B4D3C3F50AEF887BEF34EF' },
  @{ Name = 'A2'; Path = (Join-Path $run 'patches\A2-windows-posix-fixture-and-mcp-isolation.patch'); Hash = '6B2D764DDD4B71A39F4F3135DE6678D29A94D23560371EC163842FA651460FCE' },
  @{ Name = 'B'; Path = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105\patches\B-provider-usage-usg-bug-01.patch'; Hash = '41558CA66D99826C0715AF008C503B26380FB9C634F8509B1604203BB9332791' }
)
Log '== REV-03 final formatted composite independent apply and reverse check =='
Log ('node=' + (& node -v) + ' pnpm_wrapper=' + (& pnpm -v))
Log '== worktree list before =='
Run-Git @('-C', $main, 'worktree', 'list', '--porcelain') | Out-Null
if (Test-Path -LiteralPath $wt) { throw ('target already exists: ' + $wt) }
Log ('> git -C ' + $main + ' worktree add --detach ' + $wt + ' ' + $base)
$out = & git -C $main worktree add --detach $wt $base 2>&1
$code = $LASTEXITCODE
foreach ($line in $out) { Log ([string]$line) }
Log ('[exit ' + $code + ']')
if ($code -ne 0) { throw 'worktree add failed' }
foreach ($p in $patches) {
  $h = (Get-FileHash -LiteralPath $p.Path -Algorithm SHA256).Hash
  Log ('HASH ' + $p.Name + ' ' + $h)
  if ($h -ne $p.Hash) { throw ('hash mismatch: ' + $p.Name) }
  Run-Git @('-C', $wt, 'apply', '--binary', '--check', $p.Path) | Out-Null
  Run-Git @('-C', $wt, 'apply', '--binary', $p.Path) | Out-Null
}
$idx = Join-Path $run 'temp\reverse-check-index'
if (Test-Path -LiteralPath $idx) { Remove-Item -LiteralPath $idx -Force }
$oldIndex = $env:GIT_INDEX_FILE
$env:GIT_INDEX_FILE = $idx
try {
  Run-Git @('-C', $wt, 'read-tree', $base) | Out-Null
  Run-Git @('-C', $wt, 'add', '-A') | Out-Null
  Run-Git @('-C', $wt, 'diff', '--cached', '--check', $base) | Out-Null
  $tree = (& git -C $wt write-tree)
  if ($LASTEXITCODE -ne 0) { throw 'write-tree failed' }
  Log ('COMBINED_TREE=' + $tree)
  if ($tree -ne $expectedTree) { throw ('combined tree mismatch: ' + $tree) }
  $nameStatus = & git -C $wt diff --cached --name-status --no-renames $base
  if ($LASTEXITCODE -ne 0) { throw 'name-status failed' }
  Set-Content -LiteralPath (Join-Path $artifact 'final-combined-files.tsv') -Value $nameStatus -Encoding utf8NoBOM
  $num = & git -C $wt diff --cached --numstat --no-renames $base
  if ($LASTEXITCODE -ne 0) { throw 'numstat failed' }
  Set-Content -LiteralPath (Join-Path $artifact 'final-combined-numstat.txt') -Value $num -Encoding utf8NoBOM
  $fileCount = (& git -C $wt diff --cached --name-only --no-renames $base | Measure-Object).Count
  Log ('COMBINED_FILES=' + $fileCount)
  $num = & git -C $wt diff --cached --numstat --no-renames $base
  $adds = 0; $dels = 0
  foreach ($l in $num) { $c = $l -split "`t"; if ($c.Count -ge 3 -and $c[0] -ne '-') { $adds += [int]$c[0]; $dels += [int]$c[1] } }
  Log ('COMBINED_NUMSTAT=' + $adds + '/' + $dels)
} finally {
  if ($null -eq $oldIndex) { Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue } else { $env:GIT_INDEX_FILE = $oldIndex }
}
Log '== reverse order B, A2, A, P =='
for ($i = $patches.Count - 1; $i -ge 0; $i--) {
  $p = $patches[$i]
  Run-Git @('-C', $wt, 'apply', '-R', '--binary', '--check', $p.Path) | Out-Null
  Run-Git @('-C', $wt, 'apply', '-R', '--binary', $p.Path) | Out-Null
}
$status = (& git -C $wt status --porcelain)
Log ('AFTER_REVERSE_STATUS_COUNT=' + ($status | Measure-Object).Count)
if ($status) { foreach ($l in $status) { Log ([string]$l) }; throw 'reverse left working tree dirty' }
Run-Git @('-C', $wt, 'diff', '--exit-code') | Out-Null
$revHead = (& git -C $wt rev-parse HEAD)
$revTree = (& git -C $wt write-tree)
$baseTree = (& git -C $wt rev-parse ($base + '^{tree}'))
Log ('AFTER_REVERSE_HEAD=' + $revHead)
Log ('AFTER_REVERSE_INDEX_TREE=' + $revTree)
Log ('BASE_TREE=' + $baseTree)
if ($revHead -ne $base -or $revTree -ne $baseTree) { throw 'reverse did not restore baseline tree' }
Log 'RESULT=PASS'
Write-Output ('RESULT=PASS log=' + $log)
