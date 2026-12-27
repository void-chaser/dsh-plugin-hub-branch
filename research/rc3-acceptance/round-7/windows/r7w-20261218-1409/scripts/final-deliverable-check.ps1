$ErrorActionPreference = "Stop"
$run = Split-Path -Parent $PSScriptRoot
$workspace = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $run)))
$issues = 0
Write-Output "FINAL DELIVERABLE SELFCHECK"
Write-Output ("RUN=" + $run)
foreach ($name in @("README.md","results.md","issues.md","SHA256SUMS.txt","patches/A2-windows-posix-fixture-and-mcp-isolation.patch","patches/PA-baseline-snapshot.patch","artifacts/final-combined-files.tsv","artifacts/final-combined-numstat.txt","mcp/matrix.md","mcp/README.md","mcp/results.json")) {
  $p = Join-Path $run $name
  $ok = Test-Path -LiteralPath $p -PathType Leaf
  Write-Output ("EXISTS=" + $ok + " " + $name)
  if (-not $ok) { $issues++ }
}
$docDir = $run
$linkCount = 0
foreach ($doc in @("README.md","results.md","issues.md")) {
  $text = [IO.File]::ReadAllText((Join-Path $docDir $doc))
  $ms = [regex]::Matches($text, "\]\(([^)]+)\)")
  foreach ($m in $ms) {
    $target = $m.Groups[1].Value.Trim()
    if ($target -match "^(https?:|#|mailto:)") { continue }
    $part = $target.Split("#")[0]
    if (-not $part) { continue }
    $linkCount++
    $full = [IO.Path]::GetFullPath([IO.Path]::Combine($docDir, $part))
    if (-not (Test-Path -LiteralPath $full)) {
      Write-Output ("BROKEN_LINK=" + $doc + " -> " + $target)
      $issues++
    }
  }
}
Write-Output ("LOCAL_MARKDOWN_LINKS_CHECKED=" + $linkCount)
$main = "WORKSPACE/dsh-plugin-hub\main"
$final = "WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-final"
$verify = "WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-verify"
$rev = "WORKSPACE/dsh-plugin-hub\worktrees\r7-windows-final-reverse2"
foreach ($wt in @($main,$final,$verify,$rev)) {
  $head = (& git -C $wt rev-parse HEAD).Trim()
  $st = @(& git -C $wt status --porcelain)
  Write-Output ("GIT " + $wt + " HEAD=" + $head + " STATUS_COUNT=" + $st.Count)
  if ($head -ne "952447f9eda5ad6f388d12484fc1238dfe413d06") { $issues++ }
}
$mh = @(& git -C $main status --porcelain).Count
$vh = @(& git -C $verify status --porcelain).Count
$fh = @(& git -C $final status --porcelain).Count
$rh = @(& git -C $rev status --porcelain).Count
if ($mh -ne 0 -or $rh -ne 0 -or $vh -ne 60 -or $fh -ne 60) { $issues++ }
$h = (Get-FileHash -LiteralPath (Join-Path $run "patches\A2-windows-posix-fixture-and-mcp-isolation.patch") -Algorithm SHA256).Hash
Write-Output ("A2_SHA256=" + $h)
if ($h -ne "6B2D764DDD4B71A39F4F3135DE6678D29A94D23560371EC163842FA651460FCE") { $issues++ }
$fc = @(Get-Content -LiteralPath (Join-Path $run "artifacts\final-combined-files.tsv")).Count
Write-Output ("COMBINED_FILES=" + $fc)
if ($fc -ne 60) { $issues++ }
$norm = @(Get-Content -LiteralPath (Join-Path $run "artifacts\final-combined-numstat.txt"))
$ins = 0; $del = 0
foreach ($ln in $norm) { $p = $ln.Split("`t"); if ($p.Count -ge 2) { $ins += [int]$p[0]; $del += [int]$p[1] } }
Write-Output ("COMBINED_NUMSTAT=" + $ins + "/" + $del)
if ($ins -ne 2228 -or $del -ne 136) { $issues++ }
Write-Output ("SELFCHECK_ISSUES=" + $issues)
if ($issues -ne 0) { exit 1 }
Write-Output "SELFCHECK_RESULT=PASS"
exit 0
