# R15B Dedicated Guest Bootstrap (Windows PowerShell 5.1 compatible, ASCII-only)
# ONLY runs inside a fresh no-network Windows Sandbox launched by r15b-sandbox.py.
# Strictly binds runId, challenge, pinned R14 single-package tarball, and rc.5 runtime.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest

$inbox = 'C:\WSBInput'
$out = 'C:\WSBOutput'
$workRoot = 'C:\WSBWork'

if ($env:USERNAME -ne 'WDAGUtilityAccount' -or $env:USERPROFILE -notlike 'USER_HOME { exit 9 }
if (-not (Test-Path -LiteralPath (Join-Path $inbox 'run-meta.json')) -or -not (Test-Path -LiteralPath $out)) { exit 9 }

function Sha256-Hex([string]$filePath) {
  return (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
}

$meta = Get-Content -LiteralPath (Join-Path $inbox 'run-meta.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$probeLibPath = Join-Path $inbox 'probe-lib.ps1'
if ((Sha256-Hex $probeLibPath) -ne [string]$meta.hashes.probeLibSha256) {
  [IO.File]::WriteAllText((Join-Path $out 'result.json'), '{"schema":"r15b-boot-error/1","error":"probe-lib-hash-mismatch"}', [Text.UTF8Encoding]::new($false))
  exit 8
}
. ([scriptblock]::Create([IO.File]::ReadAllText($probeLibPath, [Text.Encoding]::UTF8)))

$runId = [string]$meta.runId
$challenge = [string]$meta.challenge
$result = [ordered]@{
  schema = 'r15b-guest-result/1'
  id = $runId
  challenge = $challenge
  mode = 'r15b-notifier'
  startedUtc = [DateTime]::UtcNow.ToString('o')
  endedUtc = $null
  stage = 'boot'
  ok = $false
  expectedDshVersion = [string]$meta.expectedDshVersion
  errorType = $null
  errorLine = $null
  errorCode = $null
  errorDetail = $null
  isolationInitialOk = $false
  isolationFinalOk = $false
  kitCheckExitCode = $null
  runExitCode = $null
  verifyResultsExitCode = $null
  resultsZipSha256 = $null
  resultsZipBytes = $null
  guestLocalVerificationOk = $false
  guestLocalVerificationExit = $null
  stagesReached = @()
}
$stages = New-Object System.Collections.Generic.List[string]
function Mark-Stage([string]$name) {
  $result.stage = $name
  $stages.Add($name)
  $result.stagesReached = @($stages)
}

try {
  Mark-Stage 'started'
  if ($runId -notmatch '^[a-f0-9]{32}$' -or $challenge -notmatch '^[a-f0-9]{32}$') {
    throw 'invalid-run-meta-id'
  }
  Write-AtomicJson -dir $out -baseName 'started' -obj ([ordered]@{
    schema = 'r15b-started/1'
    id = $runId
    challenge = $challenge
    mode = 'r15b-notifier'
    startedUtc = $result.startedUtc
    guestUser = 'WDAGUtilityAccount'
  })

  # 1. Verify pinned scripts, outer evidence, kit zip, runtime zip hashes BEFORE extraction
  Mark-Stage 'verify-inputs'
  if ((Sha256-Hex (Join-Path $inbox 'r15b-bootstrap.ps1')) -ne [string]$meta.hashes.bootstrapSha256) { throw 'bootstrap-hash-mismatch' }
  if ((Sha256-Hex (Join-Path $inbox 'dsh-runtime.zip')) -ne [string]$meta.hashes.runtimeZipSha256) { throw 'runtime-zip-hash-mismatch' }
  if ((Sha256-Hex (Join-Path $inbox 'r15-kit.zip')) -ne [string]$meta.hashes.kitZipSha256) { throw 'kit-zip-hash-mismatch' }
  if ((Sha256-Hex (Join-Path $inbox 'outer-isolation-evidence.json')) -ne [string]$meta.hashes.outerEvidenceSha256) { throw 'outer-evidence-hash-mismatch' }
  if ((Sha256-Hex (Join-Path $inbox 'isolation-evidence.json')) -ne [string]$meta.hashes.isolationEvidenceSha256) { throw 'isolation-evidence-hash-mismatch' }

  # 2. Initial isolation gate inside guest (HARD STOP before extracting/running runtime or kit)
  Mark-Stage 'isolation-initial'
  $isoInit = Get-GuestIsolationSnapshot -phase 'initial' -runId $runId
  $isoInit['challenge'] = $challenge
  Write-AtomicJson -dir $out -baseName 'network-initial' -obj $isoInit
  $result.isolationInitialOk = [bool]$isoInit.ok
  if (-not $isoInit.ok) {
    throw ('isolation-initial-failed:' + ($isoInit.reasons -join ','))
  }

  # 3. Locate Edge inside guest
  $edgePath = $null
  foreach ($ep in @(
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe'
  )) {
    if (Test-Path -LiteralPath $ep) { $edgePath = $ep; break }
  }
  if (-not $edgePath) { throw 'guest-edge-missing' }

  # 4. Extract runtime and kit safely to local C:\WSBWork
  Mark-Stage 'extract'
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  function Extract-SafeZip([string]$zipSrc, [string]$destDir) {
    if (Test-Path -LiteralPath $destDir) { Remove-Item -LiteralPath $destDir -Recurse -Force }
    New-Item -ItemType Directory -Path $destDir -Force | Out-Null
    $prefix = [IO.Path]::GetFullPath($destDir).TrimEnd('\') + '\'
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $za = [IO.Compression.ZipFile]::OpenRead($zipSrc)
    try {
      foreach ($entry in $za.Entries) {
        $ename = $entry.FullName.Replace('/', '\')
        if ([string]::IsNullOrEmpty($ename) -or $ename.StartsWith('\') -or $ename.Contains(':') -or $ename -match '(^|\\)\.\.(\\|$)') {
          throw 'unsafe-zip-entry-path'
        }
        $unixMode = (($entry.ExternalAttributes -shr 16) -band 0xF000)
        if ($unixMode -eq 0xA000) { throw 'unsafe-zip-symlink-entry' }
        if ($ename.EndsWith('\')) { continue }
        if (-not $seen.Add($ename)) { throw 'duplicate-zip-entry' }
        $dest = [IO.Path]::GetFullPath((Join-Path $destDir $ename))
        if (-not $dest.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'zip-file-escape' }
        $parent = Split-Path -Parent $dest
        if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $dest, $false)
      }
    } finally {
      $za.Dispose()
    }
  }

  $rtRoot = Join-Path $workRoot 'rt'
  $kitRoot = Join-Path $workRoot 'kit'
  $evRoot = Join-Path $workRoot 'ev'
  $outRoot = Join-Path $workRoot 'r15-out'
  $isoHome = Join-Path $workRoot 'home'
  $isoTmp = Join-Path $workRoot 'tmp'
  foreach ($d in @($evRoot, $isoHome, (Join-Path $isoHome 'AppData\Roaming'), (Join-Path $isoHome 'AppData\Local'), $isoTmp)) {
    New-Item -ItemType Directory -Path $d -Force | Out-Null
  }
  Extract-SafeZip (Join-Path $inbox 'dsh-runtime.zip') $rtRoot
  Extract-SafeZip (Join-Path $inbox 'r15-kit.zip') $kitRoot

  # Verify extracted kit MANIFEST.sha256 and every listed member hash BEFORE executing anything
  $kitManifestPath = Join-Path $kitRoot 'MANIFEST.sha256'
  if (-not (Test-Path -LiteralPath $kitManifestPath -PathType Leaf)) { throw 'kit-manifest-missing-in-guest' }
  $kitListed = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  foreach ($rawLn in (Get-Content -LiteralPath $kitManifestPath -Encoding UTF8)) {
    $ln = $rawLn.Trim()
    if (-not $ln) { continue }
    if ($ln -notmatch '^([0-9a-f]{64}) \*([A-Za-z0-9./_-]+)$') { throw 'kit-manifest-line-invalid-in-guest' }
    $expSha = $matches[1]
    $rel = $matches[2]
    if ($rel.StartsWith('/') -or ($rel.Split('/') -contains '..') -or (-not $kitListed.Add($rel))) { throw 'kit-manifest-path-invalid-in-guest' }
    $fp = Join-Path $kitRoot ($rel.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $fp -PathType Leaf)) { throw ('kit-member-missing-in-guest:' + $rel) }
    if ((Sha256-Hex $fp) -ne $expSha) { throw ('kit-member-hash-mismatch-in-guest:' + $rel) }
  }
  if ($kitListed.Count -ne 27) { throw ('kit-manifest-count-mismatch-in-guest:' + $kitListed.Count) }
  $actualKitFiles = Get-ChildItem -LiteralPath $kitRoot -Recurse -File | ForEach-Object { $_.FullName.Substring($kitRoot.Length + 1).Replace('\', '/') } | Where-Object { $_ -ne 'MANIFEST.sha256' }
  foreach ($af in $actualKitFiles) {
    if (-not $kitListed.Contains($af)) { throw ('kit-extra-file-in-guest:' + $af) }
  }

  # Verify frozen R14 tarball inside extracted kit BEFORE executing anything
  $tgzPath = Join-Path $kitRoot 'artifacts\wingsky-1-dsh-notifier-0.2.13.tgz'
  if ((Sha256-Hex $tgzPath) -ne 'd4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87') {
    throw 'r14-tgz-hash-mismatch-in-guest'
  }

  # Copy sealed outer + isolation evidence into $evRoot
  [IO.File]::Copy((Join-Path $inbox 'outer-isolation-evidence.json'), (Join-Path $evRoot 'outer-isolation-evidence.json'), $true)
  [IO.File]::Copy((Join-Path $inbox 'isolation-evidence.json'), (Join-Path $evRoot 'isolation-evidence.json'), $true)

  # Build R15B kit config strictly pointing at extracted rc.5 runtime and guest Edge
  $dshDesktop = Join-Path $rtRoot 'dsh-desktop'
  $electronExe = Join-Path $dshDesktop 'DeepSeek Harness.exe'
  $dshInstallDir = Join-Path $dshDesktop 'resources\app.asar\dsh\node_modules\@deepseek-ai\dsh'
  $bundledNode = Join-Path $dshDesktop 'resources\runtime\primary-runtime\dependencies\node\bin\node.exe'
  $bundledPnpm = Join-Path $dshDesktop 'resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs'
  $hostNode = Join-Path $rtRoot 'host-node\node.exe'
  $runnerNode = if (Test-Path -LiteralPath $hostNode) { $hostNode } else { $bundledNode }

  $cfgObj = [ordered]@{
    electronExe = $electronExe
    dshInstallDir = $dshInstallDir
    nodeExe = $bundledNode
    pnpmMjs = $bundledPnpm
    browserExe = $edgePath
  }
  $cfgPath = Join-Path $evRoot 'r15b-config.json'
  [IO.File]::WriteAllText($cfgPath, ($cfgObj | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))
  $isoPath = Join-Path $evRoot 'isolation-evidence.json'
  $runR15 = Join-Path $kitRoot 'run-r15.cjs'

  function Invoke-KitNode([string[]]$nodeArgs, [string]$outFile, [string]$errFile, [int]$timeoutMs) {
    $psi = [Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $runnerNode
    $psi.Arguments = (($nodeArgs | ForEach-Object { '"' + $_.Replace('"', '\"') + '"' }) -join ' ')
    $psi.WorkingDirectory = $workRoot
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.EnvironmentVariables.Clear()
    $psi.EnvironmentVariables['SystemRoot'] = $env:SystemRoot
    $psi.EnvironmentVariables['WINDIR'] = $env:windir
    $psi.EnvironmentVariables['SystemDrive'] = $env:SystemDrive
    $psi.EnvironmentVariables['COMSPEC'] = $env:COMSPEC
    $psi.EnvironmentVariables['PATHEXT'] = '.COM;.EXE;.BAT;.CMD'
    $psi.EnvironmentVariables['PATH'] = "$env:windir\System32;$env:windir;$env:windir\System32\WindowsPowerShell\v1.0"
    $psi.EnvironmentVariables['HOME'] = $isoHome
    $psi.EnvironmentVariables['USERPROFILE'] = $isoHome
    $psi.EnvironmentVariables['APPDATA'] = (Join-Path $isoHome 'AppData\Roaming')
    $psi.EnvironmentVariables['LOCALAPPDATA'] = (Join-Path $isoHome 'AppData\Local')
    $psi.EnvironmentVariables['TEMP'] = $isoTmp
    $psi.EnvironmentVariables['TMP'] = $isoTmp
    $psi.EnvironmentVariables['NO_PROXY'] = '127.0.0.1,localhost,::1'
    $p = [Diagnostics.Process]::Start($psi)
    $tOut = $p.StandardOutput.ReadToEndAsync()
    $tErr = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($timeoutMs)) {
      try { $p.Kill() } catch {}
      throw ('kit-node-timeout:' + $outFile)
    }
    $so = $tOut.Result
    $se = $tErr.Result
    $safeOut = ($so -replace 'token=[A-Za-z0-9_~.-]+', 'token=[REDACTED]') -replace 'Bearer\s+[A-Za-z0-9_~.=+-]+', 'Bearer [REDACTED]'
    $safeErr = ($se -replace 'token=[A-Za-z0-9_~.-]+', 'token=[REDACTED]') -replace 'Bearer\s+[A-Za-z0-9_~.=+-]+', 'Bearer [REDACTED]'
    [IO.File]::WriteAllText((Join-Path $out $outFile), $safeOut, [Text.UTF8Encoding]::new($false))
    if ($errFile -and $safeErr.Length -gt 0) {
      [IO.File]::WriteAllText((Join-Path $out $errFile), $safeErr, [Text.UTF8Encoding]::new($false))
    }
    return $p.ExitCode
  }

  # 5. Kit preflight check
  Mark-Stage 'kit-check'
  $result.kitCheckExitCode = Invoke-KitNode @($runR15, 'check', '--config', $cfgPath, '--isolation-evidence', $isoPath) 'r15b-check.stdout.json' 'r15b-check.stderr.txt' 60000
  if ($result.kitCheckExitCode -ne 0) {
    throw ('kit-check-failed:' + $result.kitCheckExitCode)
  }

  # 6. Execute real R15B 16-item business acceptance via existing kit orchestrator
  Mark-Stage 'kit-run'
  $result.runExitCode = Invoke-KitNode @($runR15, 'run', '--config', $cfgPath, '--isolation-evidence', $isoPath, '--out', $outRoot) 'r15b-run.stdout.json' 'r15b-run.stderr.txt' 900000

  # 7. Independent verify-results inside guest (even if run exited non-zero, collect evidence!)
  Mark-Stage 'kit-verify-results'
  if (Test-Path -LiteralPath $outRoot) {
    $result.verifyResultsExitCode = Invoke-KitNode @($runR15, 'verify-results', '--dir', $outRoot) 'r15b-verify-results.stdout.json' 'r15b-verify-results.stderr.txt' 120000
    $localVerify = $null
    try {
      $localVerify = Get-Content -LiteralPath (Join-Path $out 'r15b-verify-results.stdout.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    } catch {
      $localVerify = $null
    }
    if ($null -ne $localVerify) {
      $localDi = $localVerify.directoryIntegrity
      $localIc = $localVerify.internalConsistency
      $localBe = $localVerify.businessEvaluation
      $localCl = $localVerify.cleanup
      $localEp = $localVerify.externalProvenance
      $localIntegrityAndBusiness = ($localDi.ok -eq $true -and $localIc.ok -eq $true -and $localBe.overallPassed -eq $true -and [int]$localBe.counts.PASS -eq 16 -and [int]$localBe.counts.total -eq 16 -and $localCl.ok -eq $true)
      $localComplete = ($localIntegrityAndBusiness -and $result.verifyResultsExitCode -eq 0 -and $localVerify.exitCode -eq 0 -and $localVerify.ok -eq $true -and $localEp.ok -eq $true -and @($localEp.errors).Count -eq 0)
      $localExternalOnly = ($localIntegrityAndBusiness -and $result.verifyResultsExitCode -eq 2 -and $localVerify.exitCode -eq 2 -and $localVerify.ok -eq $false -and $localEp.ok -eq $false -and @($localEp.errors).Count -eq 1 -and [string]$localEp.errors[0] -eq 'external-provenance-requires-lead-independent-verification')
      $result.guestLocalVerificationOk = [bool]($localComplete -or $localExternalOnly)
      $result.guestLocalVerificationExit = $localVerify.exitCode
    }
    # Package sanitized output directory into one zip for strict host whitelist pickup
    $zipOut = Join-Path $out 'r15b-results.zip'
    if (Test-Path -LiteralPath $zipOut) { Remove-Item -LiteralPath $zipOut -Force }
    [IO.Compression.ZipFile]::CreateFromDirectory($outRoot, $zipOut, [IO.Compression.CompressionLevel]::Fastest, $false)
    $result.resultsZipBytes = (Get-Item -LiteralPath $zipOut).Length
    $result.resultsZipSha256 = Sha256-Hex $zipOut
  }

  # 8. Final isolation recheck
  Mark-Stage 'isolation-final'
  $isoFinal = Get-GuestIsolationSnapshot -phase 'final' -runId $runId
  $isoFinal['challenge'] = $challenge
  Write-AtomicJson -dir $out -baseName 'network-final' -obj $isoFinal
  $result.isolationFinalOk = [bool]$isoFinal.ok

  Mark-Stage 'done'
  $result.ok = [bool]($result.isolationInitialOk -and $result.isolationFinalOk -and $result.kitCheckExitCode -eq 0 -and $result.runExitCode -eq 0 -and $result.guestLocalVerificationOk)
} catch {
  $baseEx = $_.Exception.GetBaseException()
  $result.errorType = $baseEx.GetType().Name
  $result.errorLine = $_.InvocationInfo.ScriptLineNumber
  $result.errorCode = $baseEx.HResult
  $msg = [string]$baseEx.Message
  if ($msg.Length -gt 240) { $msg = $msg.Substring(0, 240) }
  $result.errorDetail = ($msg -replace 'token=[A-Za-z0-9_~.-]+', 'token=[REDACTED]')
} finally {
  $result.endedUtc = [DateTime]::UtcNow.ToString('o')
  Write-AtomicJson -dir $out -baseName 'result' -obj $result
  if ($env:USERNAME -eq 'WDAGUtilityAccount' -and $env:USERPROFILE -like 'USER_HOME -and $runId -match '^[a-f0-9]{32}$' -and (Test-Path -LiteralPath (Join-Path $out 'result.json'))) {
    & "$env:windir\System32\shutdown.exe" /s /t 0
  }
}
