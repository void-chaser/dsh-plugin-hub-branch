# Freeze new tree ABB3, export ABB2->ABB3 and R9->ABB3 patches, and prove round-trip independence in isolated GIT_INDEX_FILE.
$ErrorActionPreference = 'Stop'

$batch = 'WORKSPACE/dsh-plugin-hub\research\notifier\round-14\windows\r14n-20261221-2303'
$wt = 'WORKSPACE/dsh-plugin-hub\worktrees\r14-notifier-b3'
$pR9 = 'WORKSPACE/dsh-plugin-hub\research\notifier\round-12\windows\r12n-20261221-1646\patches\base-to-r9-full.patch'
$pR9ToAbb2 = 'WORKSPACE/dsh-plugin-hub\research\notifier\round-13\windows\r13n-20261221-2029\patches\r9-to-abb2.patch'

$BASE = '952447f9eda5ad6f388d12484fc1238dfe413d06'
$R9   = '058cb058f0258bce7c1da715727a9d668501283b'
$ABB2 = 'da096e2fe0e60ef16dc9f7e50efaf80f63679f49'

$patchDir = Join-Path $batch 'patches'
$tmpIdxDir = Join-Path $batch 'runtime\tmp-proof'
New-Item -ItemType Directory -Path $tmpIdxDir -Force | Out-Null
$idx = Join-Path $tmpIdxDir 'index'

function Write-BytesNoBom([string]$path, [byte[]]$bytes) {
  [System.IO.File]::WriteAllBytes($path, $bytes)
}

function Run-GitRaw([string]$repo, [string[]]$gitArgs, [string]$outFile = '') {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'git'
  $psi.WorkingDirectory = $repo
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.Arguments = (($gitArgs | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }) -join ' ')
  $p = [System.Diagnostics.Process]::Start($psi)
  $ms = New-Object System.IO.MemoryStream
  $p.StandardOutput.BaseStream.CopyTo($ms)
  $err = $p.StandardError.ReadToEnd()
  $p.WaitForExit()
  if ($p.ExitCode -ne 0) { throw "git $($gitArgs -join ' ') failed ($($p.ExitCode)): $err" }
  if ($outFile) { Write-BytesNoBom $outFile $ms.ToArray() }
  return $ms.ToArray()
}

function Snapshot-Tree([string]$repo, [string]$indexFile) {
  if (Test-Path -LiteralPath $indexFile) { Remove-Item -LiteralPath $indexFile -Force }
  $env:GIT_INDEX_FILE = $indexFile
  try {
    git -C $repo read-tree HEAD | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'read-tree HEAD failed' }
    git -C $repo add -A | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'add -A failed' }
    $t = (git -C $repo write-tree).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'write-tree failed' }
    return $t
  } finally {
    Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
  }
}

function Apply-In-Isolated-Index([string]$repo, [string]$startTree, [string]$patchPath, [bool]$reverse, [string]$indexFile) {
  if (Test-Path -LiteralPath $indexFile) { Remove-Item -LiteralPath $indexFile -Force }
  $env:GIT_INDEX_FILE = $indexFile
  try {
    git -C $repo read-tree $startTree | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "read-tree $startTree failed" }
    $checkArgs = @('-C', $repo, 'apply', '--cached', '--check')
    $applyArgs = @('-C', $repo, 'apply', '--cached')
    if ($reverse) { $checkArgs += '-R'; $applyArgs += '-R' }
    $checkArgs += $patchPath
    $applyArgs += $patchPath
    & git @checkArgs | Out-Null
    $checkExit = $LASTEXITCODE
    if ($checkExit -ne 0) { return [ordered]@{ ok = $false; checkExit = $checkExit; applyExit = $null; actual = $null } }
    & git @applyArgs | Out-Null
    $applyExit = $LASTEXITCODE
    if ($applyExit -ne 0) { return [ordered]@{ ok = $false; checkExit = $checkExit; applyExit = $applyExit; actual = $null } }
    $actual = (git -C $repo write-tree).Trim()
    return [ordered]@{ ok = $true; checkExit = $checkExit; applyExit = $applyExit; actual = $actual }
  } finally {
    Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
  }
}

try {
  # Verify real index staged == 0
  $staged = @(git -C $wt diff --cached --name-only | Where-Object { $_ })
  if ($staged.Count -ne 0) { throw "Real index is not clean: staged=$($staged.Count)" }

  # Snapshot current ABB3 tree
  $ABB3 = Snapshot-Tree $wt $idx
  Write-Output "TREE_ABB3=$ABB3"

  # Export ABB2 -> ABB3 incremental patch and R9 -> ABB3 combined patch (binary-safe, full-index, no ext-diff/textconv)
  $pAbb2ToAbb3 = Join-Path $patchDir 'abb2-to-abb3.patch'
  $pR9ToAbb3   = Join-Path $patchDir 'r9-to-abb3.patch'
  [void](Run-GitRaw $wt @('diff', '--binary', '--full-index', '--no-ext-diff', '--no-textconv', $ABB2, $ABB3) $pAbb2ToAbb3)
  [void](Run-GitRaw $wt @('diff', '--binary', '--full-index', '--no-ext-diff', '--no-textconv', $R9, $ABB3) $pR9ToAbb3)

  # Check diff --check
  $env:GIT_INDEX_FILE = $idx
  try {
    git -C $wt diff --check $ABB2 $ABB3 | Out-Null
    $dcAbb2 = $LASTEXITCODE
    git -C $wt diff --check $R9 $ABB3 | Out-Null
    $dcR9 = $LASTEXITCODE
  } finally {
    Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
  }
  $pathsVsAbb2 = @(git -C $wt diff --name-status $ABB2 $ABB3 | Where-Object { $_ })
  $pathsVsR9   = @(git -C $wt diff --name-status $R9 $ABB3 | Where-Object { $_ })

  # Prove all round-trips in isolated GIT_INDEX_FILE (never touches working tree or real index)
  $c1 = Apply-In-Isolated-Index $wt $BASE $pR9 $false $idx
  $c1.expected = $R9; $c1.ok = ($c1.ok -and $c1.actual -eq $R9)

  $c2 = Apply-In-Isolated-Index $wt $R9 $pR9ToAbb2 $false $idx
  $c2.expected = $ABB2; $c2.ok = ($c2.ok -and $c2.actual -eq $ABB2)

  $c3 = Apply-In-Isolated-Index $wt $ABB2 $pAbb2ToAbb3 $false $idx
  $c3.expected = $ABB3; $c3.ok = ($c3.ok -and $c3.actual -eq $ABB3)

  $c4 = Apply-In-Isolated-Index $wt $ABB3 $pAbb2ToAbb3 $true $idx
  $c4.expected = $ABB2; $c4.ok = ($c4.ok -and $c4.actual -eq $ABB2)

  $c5 = Apply-In-Isolated-Index $wt $R9 $pR9ToAbb3 $false $idx
  $c5.expected = $ABB3; $c5.ok = ($c5.ok -and $c5.actual -eq $ABB3)

  $c6 = Apply-In-Isolated-Index $wt $ABB3 $pR9ToAbb3 $true $idx
  $c6.expected = $R9; $c6.ok = ($c6.ok -and $c6.actual -eq $R9)

  $allPassed = ($c1.ok -and $c2.ok -and $c3.ok -and $c4.ok -and $c5.ok -and $c6.ok -and $dcAbb2 -eq 0 -and $dcR9 -eq 0 -and $staged.Count -eq 0)

  $proof = [ordered]@{
    trees = [ordered]@{
      baseCommit = $BASE
      R9         = $R9
      ABB2       = $ABB2
      ABB3       = $ABB3
    }
    realIndexStaged = $staged.Count
    diffCheckAbb2Exit = $dcAbb2
    diffCheckR9Exit = $dcR9
    pathsVsAbb2 = $pathsVsAbb2
    pathsVsR9 = $pathsVsR9
    patchFiles = [ordered]@{
      'abb2-to-abb3.patch' = [ordered]@{
        bytes = (Get-Item -LiteralPath $pAbb2ToAbb3).Length
        sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $pAbb2ToAbb3).Hash.ToLower()
      }
      'r9-to-abb3.patch' = [ordered]@{
        bytes = (Get-Item -LiteralPath $pR9ToAbb3).Length
        sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $pR9ToAbb3).Hash.ToLower()
      }
    }
    checks = [ordered]@{
      base_to_r9             = $c1
      r9_to_abb2             = $c2
      abb2_to_abb3           = $c3
      withdraw_b3_to_abb2    = $c4
      r9_to_abb3             = $c5
      abb3_to_r9             = $c6
    }
    allPassed = $allPassed
  }
  $proofPath = Join-Path $batch 'evidence\patch-independence-proof.json'
  $proof | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $proofPath -Encoding UTF8
  Write-Output ($proof | ConvertTo-Json -Depth 6)
  if (-not $allPassed) { throw 'Patch independence proof FAILED!' }
} finally {
  if (Test-Path -LiteralPath $tmpIdxDir) { Remove-Item -LiteralPath $tmpIdxDir -Recurse -Force }
}
