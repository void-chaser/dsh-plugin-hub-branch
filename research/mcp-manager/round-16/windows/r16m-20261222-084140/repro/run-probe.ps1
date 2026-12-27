param(
  [string]$Candidate = 'WORKSPACE/dsh-plugin-hub\worktrees\r16-mcp-import',
  [string]$RunDir = (Split-Path $PSScriptRoot -Parent),
  [string]$Node = 'D:\Apps\NodeJS\node.exe'
)
$ErrorActionPreference = 'Stop'
$Candidate = (Resolve-Path -LiteralPath $Candidate).Path
$RunDir = (Resolve-Path -LiteralPath $RunDir).Path
$scratch = Join-Path $Candidate '.maintenance-drafts\r16-probe'
$envDir = Join-Path $RunDir '_work\env'
$homeDir = Join-Path $envDir 'home'
$tmpDir = Join-Path $envDir 'tmp'
$cacheDir = Join-Path $RunDir '_work\vitest-cache'
$safeCwd = Join-Path $RunDir '_work\safe-process-cwd'
if (Test-Path -LiteralPath $safeCwd) {
  $resolvedSafe = (Resolve-Path -LiteralPath $safeCwd).Path
  $expectedSafe = [System.IO.Path]::GetFullPath((Join-Path $RunDir '_work\safe-process-cwd'))
  if ($resolvedSafe -ne $expectedSafe) { throw "unexpected safe cwd: $resolvedSafe" }
  Remove-Item -LiteralPath $resolvedSafe -Recurse -Force
}
foreach ($d in @($scratch, $homeDir, $tmpDir, $cacheDir, $safeCwd, (Join-Path $RunDir 'evidence'))) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
# 检查临时根及进程 cwd 祖先不含真实项目标记，避免被测 findProjectRoot 污染。
foreach ($d in @($homeDir, $tmpDir, $safeCwd)) {
  $cur = (Resolve-Path -LiteralPath $d).Path
  while ($cur) {
    foreach ($m in @('.git', '.dsh', '.mcp.json')) { if (Test-Path -LiteralPath (Join-Path $cur $m)) { throw "unsafe temp ancestor: $cur has $m" } }
    $parent = Split-Path $cur -Parent
    if (-not $parent -or $parent -eq $cur) { break }
    $cur = $parent
  }
}
$old = @{}
foreach ($k in @('HOME', 'USERPROFILE', 'DSH_HOME', 'TMP', 'TEMP', 'TMPDIR', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'R16_RUN_DIR', 'R16_VITEST_CACHE', 'R16_SAFE_CWD')) { $old[$k] = [Environment]::GetEnvironmentVariable($k, 'Process') }
try {
  $env:HOME = $homeDir
  $env:USERPROFILE = $homeDir
  $env:DSH_HOME = Join-Path $envDir 'dsh-home-initial-unused'
  $env:TMP = $tmpDir
  $env:TEMP = $tmpDir
  $env:TMPDIR = $tmpDir
  $env:XDG_CACHE_HOME = Join-Path $envDir 'xdg-cache'
  $env:XDG_CONFIG_HOME = Join-Path $envDir 'xdg-config'
  $env:XDG_DATA_HOME = Join-Path $envDir 'xdg-data'
  $env:R16_RUN_DIR = $RunDir
  $env:R16_VITEST_CACHE = $cacheDir
  $env:R16_SAFE_CWD = $safeCwd
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'r16-probe.test.ts') -Destination (Join-Path $scratch 'r16-probe.test.ts') -Force
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'vitest.config.ts') -Destination (Join-Path $scratch 'vitest.config.ts') -Force
  $vitest = Join-Path $Candidate 'node_modules\vitest\vitest.mjs'
  $log = Join-Path $RunDir 'evidence\probe-stdout.txt'
  Push-Location $Candidate
  try {
    & $Node $vitest run --config '.maintenance-drafts/r16-probe/vitest.config.ts' *> $log
    $code = $LASTEXITCODE
  } finally { Pop-Location }
  Write-Output "probe exit code: $code"
  Write-Output "safe process cwd residue count: $((Get-ChildItem -LiteralPath $safeCwd -Force | Measure-Object).Count)"
  Write-Output "candidate probe scratch is present while test completes; finally block removes it."
  Get-Content -LiteralPath $log -Tail 24
  exit $code
} finally {
  foreach ($k in $old.Keys) { [Environment]::SetEnvironmentVariable($k, $old[$k], 'Process') }
  if (Test-Path -LiteralPath $scratch) {
    $resolved = (Resolve-Path -LiteralPath $scratch).Path
    $expected = Join-Path $Candidate '.maintenance-drafts\r16-probe'
    if ($resolved -eq $expected) { Remove-Item -LiteralPath $resolved -Recurse -Force }
  }
}
