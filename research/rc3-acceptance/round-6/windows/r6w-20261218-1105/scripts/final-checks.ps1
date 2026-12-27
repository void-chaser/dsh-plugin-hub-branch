$ErrorActionPreference = 'Stop'
$Workspace = 'WORKSPACE/dsh-plugin-hub'
$Run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105'
$Main = Join-Path $Workspace 'main'
$Gate = Join-Path $Workspace 'worktrees\r6-windows-gate'
$Provider = Join-Path $Workspace 'worktrees\r6-windows-provider'
$lines = [System.Collections.Generic.List[string]]::new()
function Add-Line([string]$s) { $lines.Add($s) | Out-Null }
Add-Line '=== WINDOWS ROUND 6 FINAL CHECKS ==='
Add-Line ('sampled_at=' + (Get-Date).ToString('o'))
foreach ($w in @(@{n='main';p=$Main}, @{n='gate';p=$Gate}, @{n='provider';p=$Provider})) {
  Add-Line ('--- worktree ' + $w.n + ' ---')
  $head = & git -C $w.p rev-parse HEAD 2>&1; $he = $LASTEXITCODE
  Add-Line ('HEAD=' + ($head -join ' ') + ' exit=' + $he)
  $branch = & git -C $w.p branch --show-current 2>&1; $be = $LASTEXITCODE
  Add-Line ('BRANCH=' + ($branch -join ' ') + ' exit=' + $be)
  $st = @(& git -C $w.p status --porcelain=v1 2>&1); $se = $LASTEXITCODE
  Add-Line ('STATUS_LINES=' + $st.Count + ' exit=' + $se)
  if ($st.Count -gt 0) { foreach ($line in $st) { Add-Line ('  ' + $line) } }
  $cached = @(& git -C $w.p diff --cached --name-only 2>&1); $ce = $LASTEXITCODE
  Add-Line ('CACHED_FILES=' + $cached.Count + ' exit=' + $ce)
  if ($cached.Count -gt 0) { foreach ($line in $cached) { Add-Line ('  cached ' + $line) } }
  $short = & git -C $w.p diff --cached --shortstat 2>&1; $sse = $LASTEXITCODE
  Add-Line ('CACHED_SHORTSTAT=' + ($short -join ' ') + ' exit=' + $sse)
  $tree = & git -C $w.p write-tree 2>&1; $te = $LASTEXITCODE
  Add-Line ('INDEX_TREE=' + ($tree -join ' ') + ' exit=' + $te)
  $unstaged = @(& git -C $w.p diff --name-only 2>&1); $ue = $LASTEXITCODE
  Add-Line ('UNSTAGED_FILES=' + $unstaged.Count + ' exit=' + $ue)
  foreach ($line in $unstaged) { Add-Line ('  unstaged ' + $line) }
  $untracked = @(& git -C $w.p ls-files --others --exclude-standard 2>&1); $ute = $LASTEXITCODE
  Add-Line ('UNTRACKED_FILES=' + $untracked.Count + ' exit=' + $ute)
  foreach ($line in $untracked) { Add-Line ('  untracked ' + $line) }
  $wc = @(& git -C $w.p diff --check 2>&1); $wce = $LASTEXITCODE
  Add-Line ('DIFF_CHECK_EXIT=' + $wce + ' lines=' + $wc.Count)
  foreach ($line in $wc) { Add-Line ('  ' + $line) }
}
Add-Line '--- reverse-apply check of final patches against their worktrees ---'
& git -C $Gate apply --reverse --check (Join-Path $Run 'patches\A-windows-gate.patch') 2>&1 | Out-Null
Add-Line ('A_REVERSE_CHECK_EXIT=' + $LASTEXITCODE)
& git -C $Provider apply --reverse --check (Join-Path $Run 'patches\B-provider-usage-usg-bug-01.patch') 2>&1 | Out-Null
Add-Line ('B_REVERSE_CHECK_EXIT=' + $LASTEXITCODE)
Add-Line '--- patch hashes ---'
foreach ($f in @('A-windows-gate.patch','B-provider-usage-usg-bug-01.patch','SHA256SUMS.txt')) {
  $p = Join-Path $Run ('patches\' + $f)
  $h = Get-FileHash -Algorithm SHA256 -LiteralPath $p
  Add-Line ((Get-Item -LiteralPath $p).Name + ' bytes=' + (Get-Item -LiteralPath $p).Length + ' sha256=' + $h.Hash)
}
$patchcand = Join-Path $Workspace 'research\rc3-acceptance\stabilization\rc3-stabilization.patch'
Add-Line ('original_candidate_patch_sha256=' + (Get-FileHash -Algorithm SHA256 -LiteralPath $patchcand).Hash)
Add-Line '--- sensitive-run cleanup scan (node/msedge command lines) ---'
$procs = @(Get-CimInstance Win32_Process | Where-Object { ($_.Name -in @('node.exe','msedge.exe')) -and ($_.CommandLine -match 'r6w-20261218-1105|provider-browser-e1|r6-windows-') })
Add-Line ('MATCHING_NODE_OR_MSEDGE=' + $procs.Count)
foreach ($p in $procs) { Add-Line ('  pid=' + $p.ProcessId + ' name=' + $p.Name) }
Add-Line '--- self launched loopback ports ---'
try {
  $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -in @(11787,4140,9333) })
  Add-Line ('LISTENING_ON_11787_4140_9333=' + $listeners.Count)
  foreach ($l in $listeners) { Add-Line ('  ' + $l.LocalAddress + ':' + $l.LocalPort + ' pid=' + $l.OwningProcess) }
} catch { Add-Line ('PORT_CHECK_ERROR=' + $_.Exception.Message) }
$lines
exit 0