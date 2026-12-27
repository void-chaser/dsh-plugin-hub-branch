# R15-WSB1 Guest Bootstrap Script (Windows PowerShell 5.1 compatible, ASCII-only)
param(
  [string]$Mode = '',
  [switch]$OnlyProbe,
  [string]$ProbePhase = 'recheck',
  [string]$ProbeOut = ''
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest

$inbox = 'C:\WSBInput'
$out = 'C:\WSBOutput'
$workRoot = 'C:\WSBWork'

if ($OnlyProbe) {
  $probeLibPath = Join-Path $inbox 'probe-lib.ps1'
  . ([scriptblock]::Create([IO.File]::ReadAllText($probeLibPath, [Text.Encoding]::UTF8)))
  $meta = Get-Content -LiteralPath (Join-Path $inbox 'run-meta.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $snap = Get-GuestIsolationSnapshot -phase $ProbePhase -runId ([string]$meta.runId)
  if ($ProbeOut) {
    $parent = Split-Path -Parent $ProbeOut
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    $base = [IO.Path]::GetFileNameWithoutExtension($ProbeOut)
    Write-AtomicJson -dir $parent -baseName $base -obj $snap
  }
  if ($snap.ok) { exit 0 } else { exit 2 }
}

if ($env:USERNAME -ne 'WDAGUtilityAccount' -or $env:USERPROFILE -notlike 'USER_HOME { exit 9 }
if (-not (Test-Path -LiteralPath (Join-Path $inbox 'run-meta.json')) -or -not (Test-Path -LiteralPath $out)) { exit 9 }

# Load probe-lib.ps1 via scriptblock::Create so default guest Restricted ExecutionPolicy never blocks it
# and without changing ExecutionPolicy. Verify its SHA-256 against run-meta BEFORE evaluating!
$meta = Get-Content -LiteralPath (Join-Path $inbox 'run-meta.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$probeLibPath = Join-Path $inbox 'probe-lib.ps1'
$actualProbeLibSha = (Get-FileHash -LiteralPath $probeLibPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualProbeLibSha -ne [string]$meta.hashes.probeLibSha256) {
  $errJson = '{"schema":"r15wsb1-boot-error/1","error":"probe-lib-hash-mismatch"}'
  [IO.File]::WriteAllText((Join-Path $out 'result.json'), $errJson, [Text.UTF8Encoding]::new($false))
  exit 8
}
. ([scriptblock]::Create([IO.File]::ReadAllText($probeLibPath, [Text.Encoding]::UTF8)))
$runId = [string]$meta.runId
$challenge = [string]$meta.challenge
$runMode = [string]$meta.mode

$result = [ordered]@{
  schema = 'r15wsb1-guest-result/1'
  id = $runId
  challenge = $challenge
  mode = $runMode
  startedUtc = [DateTime]::UtcNow.ToString('o')
  endedUtc = $null
  stage = 'boot'
  ok = $false
  errorType = $null
  errorLine = $null
  errorCode = $null
  errorDetail = $null
  timingsMs = [ordered]@{}
  edge = [ordered]@{
    present = $false
    path = $null
  }
  sentinel = [ordered]@{
    path = (Join-Path $env:TEMP 'r15wsb1-sentinel.txt')
    previousExpectedId = $meta.previousSentinelRunId
    previousAbsent = $null
    wroteCurrent = $false
  }
  readonlyInput = [ordered]@{
    writeDenied = $false
    hResult = $null
  }
  loopbackEcho = [ordered]@{
    ipv4 = $null
    ipv6 = $null
  }
  transfer = [ordered]@{
    blobBytes = $null
    blobSha256 = $null
    readMs = $null
    writeMs = $null
  }
  isolationInitialOk = $false
  isolationFinalOk = $false
  runtime = $null
  stagesReached = @()
  guestProcessesAtStart = 0
}

$stages = New-Object System.Collections.Generic.List[string]
function Mark-Stage([string]$name) {
  $result.stage = $name
  $stages.Add($name)
  $result.stagesReached = @($stages)
}

function Sha256-Hex([string]$filePath) {
  return (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
}

try {
  Mark-Stage 'started'
  if ($runId -notmatch '^[a-f0-9]{32}$' -or $challenge -notmatch '^[a-f0-9]{32}$') {
    throw 'invalid-run-meta-id'
  }
  Write-AtomicJson -dir $out -baseName 'started' -obj ([ordered]@{
    schema = 'r15wsb1-started/1'
    id = $runId
    challenge = $challenge
    mode = $runMode
    startedUtc = $result.startedUtc
    guestUser = 'WDAGUtilityAccount'
  })

  # Verify input script & payload hashes against run-meta
  Mark-Stage 'verify-inputs'
  $expectedProbeLib = [string]$meta.hashes.probeLibSha256
  $expectedBootstrap = [string]$meta.hashes.bootstrapSha256
  if ((Sha256-Hex (Join-Path $inbox 'probe-lib.ps1')) -ne $expectedProbeLib) { throw 'probe-lib-hash-mismatch' }
  if ((Sha256-Hex (Join-Path $inbox 'bootstrap.ps1')) -ne $expectedBootstrap) { throw 'bootstrap-hash-mismatch' }

  $edgePaths = @(
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe'
  )
  foreach ($ep in $edgePaths) {
    if (Test-Path -LiteralPath $ep) {
      $result.edge.present = $true
      $result.edge.path = $ep
      break
    }
  }
  $result.guestProcessesAtStart = @(Get-Process -ErrorAction SilentlyContinue).Count

  # 1. Initial isolation probe (HARD GATE before any tool/browser/DSH/transfer)
  Mark-Stage 'isolation-initial'
  $isoInit = Get-GuestIsolationSnapshot -phase 'initial' -runId $runId
  Write-AtomicJson -dir $out -baseName 'network-initial' -obj $isoInit
  $result.isolationInitialOk = [bool]$isoInit.ok
  if (-not $isoInit.ok) {
    throw ("isolation-initial-failed:" + ($isoInit.reasons -join ','))
  }

  # 2. Sentinel check (proves fresh ephemeral guest reset on second run)
  Mark-Stage 'sentinel'
  $sentinelFile = $result.sentinel.path
  $result.sentinel.previousAbsent = -not (Test-Path -LiteralPath $sentinelFile)
  [IO.File]::WriteAllText($sentinelFile, $runId, [Text.UTF8Encoding]::new($false))
  $result.sentinel.wroteCurrent = (Test-Path -LiteralPath $sentinelFile)

  # 3. Read-only input denial test
  Mark-Stage 'readonly-input'
  $targetWrite = Join-Path $inbox 'must-not-exist.txt'
  try {
    [IO.File]::WriteAllText($targetWrite, 'denied-test')
    $result.readonlyInput.writeDenied = $false
  } catch {
    $baseEx = $_.Exception.GetBaseException()
    $result.readonlyInput.writeDenied = ($baseEx -is [UnauthorizedAccessException])
    $result.readonlyInput.hResult = $baseEx.HResult
  }
  if (-not $result.readonlyInput.writeDenied) {
    throw 'input-not-readonly'
  }

  # 4. IPv4 & IPv6 loopback echo
  Mark-Stage 'loopback-echo'
  $result.loopbackEcho.ipv4 = Test-LoopbackEcho ([Net.IPAddress]::Loopback)
  $result.loopbackEcho.ipv6 = Test-LoopbackEcho ([Net.IPAddress]::IPv6Loopback)
  if (-not $result.loopbackEcho.ipv4.ok -or -not $result.loopbackEcho.ipv6.ok) {
    throw 'loopback-echo-failed'
  }

  # 5. 32 MiB random binary round-trip
  Mark-Stage 'transfer-32mb'
  $blobSrc = Join-Path $inbox 'payload.bin'
  $expectedBlobSha = [string]$meta.hashes.payloadBlobSha256
  if (-not (Test-Path -LiteralPath $workRoot)) { New-Item -ItemType Directory -Path $workRoot -Force | Out-Null }
  $localBlob = Join-Path $workRoot 'blob-local.bin'
  $sw = [Diagnostics.Stopwatch]::StartNew()
  [IO.File]::Copy($blobSrc, $localBlob, $true)
  $sw.Stop()
  $readMs = $sw.ElapsedMilliseconds
  $blobLen = (Get-Item -LiteralPath $localBlob).Length
  $blobSha = Sha256-Hex $localBlob
  if ($blobSha -ne $expectedBlobSha) { throw 'payload-blob-hash-mismatch' }
  $sw.Restart()
  [IO.File]::Copy($localBlob, (Join-Path $out 'echo.bin'), $true)
  $sw.Stop()
  $writeMs = $sw.ElapsedMilliseconds
  $result.transfer.blobBytes = $blobLen
  $result.transfer.blobSha256 = $blobSha
  $result.transfer.readMs = $readMs
  $result.transfer.writeMs = $writeMs
  $result.timingsMs.blobReadMs = $readMs
  $result.timingsMs.blobWriteMs = $writeMs
  Remove-Item -LiteralPath $localBlob -Force -ErrorAction SilentlyContinue

  # 6. Runtime stage (only when mode == 'runtime')
  if ($runMode -eq 'runtime') {
    Mark-Stage 'runtime-verify-zip'
    $rtMeta = Get-Content -LiteralPath (Join-Path $inbox 'runtime-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $zipSrc = Join-Path $inbox 'dsh-runtime.zip'
    $zipLocal = Join-Path $workRoot 'dsh-runtime.zip'
    $driverSrc = Join-Path $inbox 'runtime-driver.mjs'
    $driverLocal = Join-Path $workRoot 'runtime-driver.mjs'
    $synthSrc = Join-Path $inbox 'synthetic-pkg.tgz'
    $synthLocal = Join-Path $workRoot 'synthetic-pkg.tgz'

    if ((Sha256-Hex $driverSrc) -ne [string]$meta.hashes.runtimeDriverSha256) { throw 'driver-hash-mismatch' }
    [IO.File]::Copy($driverSrc, $driverLocal, $true)

    $sw.Restart()
    [IO.File]::Copy($zipSrc, $zipLocal, $true)
    $sw.Stop()
    $result.timingsMs.runtimeZipCopyMs = $sw.ElapsedMilliseconds

    $zipSha = Sha256-Hex $zipLocal
    if ($zipSha -ne [string]$rtMeta.zipSha256) { throw 'runtime-zip-hash-mismatch' }

    if (Test-Path -LiteralPath $synthSrc) {
      [IO.File]::Copy($synthSrc, $synthLocal, $true)
      if ((Sha256-Hex $synthLocal) -ne [string]$rtMeta.syntheticPkgSha256) { throw 'synthetic-pkg-hash-mismatch' }
    }

    # Validate zip entry paths (no traversal, absolute, ADS, duplicates, symlink) before extraction
    Mark-Stage 'runtime-extract'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $extractRoot = Join-Path $workRoot 'rt'
    if (Test-Path -LiteralPath $extractRoot) { Remove-Item -LiteralPath $extractRoot -Recurse -Force }
    New-Item -ItemType Directory -Path $extractRoot -Force | Out-Null
    $extractPrefix = [IO.Path]::GetFullPath($extractRoot).TrimEnd('\') + '\'
    $seenNames = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)

    $sw.Restart()
    $za = [IO.Compression.ZipFile]::OpenRead($zipLocal)
    $extractedCount = 0
    $extractedBytes = [int64]0
    try {
      foreach ($entry in $za.Entries) {
        $ename = $entry.FullName.Replace('/', '\')
        if ([string]::IsNullOrEmpty($ename) -or $ename.StartsWith('\') -or $ename.Contains(':') -or $ename -match '(^|\\)\.\.(\\|$)') {
          throw 'unsafe-zip-entry-path'
        }
        # Reject Unix symlink mode bits if set in external attributes (S_IFLNK = 0xA000)
        $unixMode = (($entry.ExternalAttributes -shr 16) -band 0xF000)
        if ($unixMode -eq 0xA000) { throw 'unsafe-zip-symlink-entry' }
        if ($ename.EndsWith('\')) {
          $dirDest = [IO.Path]::GetFullPath((Join-Path $extractRoot $ename))
          if (-not $dirDest.StartsWith($extractPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'zip-dir-escape' }
          if (-not (Test-Path -LiteralPath $dirDest)) { New-Item -ItemType Directory -Path $dirDest -Force | Out-Null }
          continue
        }
        if (-not $seenNames.Add($ename)) { throw 'duplicate-zip-entry' }
        $dest = [IO.Path]::GetFullPath((Join-Path $extractRoot $ename))
        if (-not $dest.StartsWith($extractPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'zip-file-escape' }
        $parent = Split-Path -Parent $dest
        if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $dest, $false)
        $extractedCount++
        $extractedBytes += $entry.Length
      }
    } finally {
      $za.Dispose()
    }
    $sw.Stop()
    $result.timingsMs.runtimeExtractMs = $sw.ElapsedMilliseconds
    Remove-Item -LiteralPath $zipLocal -Force -ErrorAction SilentlyContinue

    # Prepare completely clean minimal environment for runtime-driver.mjs
    Mark-Stage 'runtime-execute'
    $bundledNode = Join-Path $extractRoot 'dsh-desktop\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'
    if (-not (Test-Path -LiteralPath $bundledNode)) { throw 'bundled-node-missing' }
    $runWork = Join-Path $workRoot ("run-" + $runId)
    $isoHome = Join-Path $runWork 'home'
    $isoAppData = Join-Path $isoHome 'AppData\Roaming'
    $isoLocalAppData = Join-Path $isoHome 'AppData\Local'
    $isoTemp = Join-Path $runWork 'tmp'
    $isoDshHome = Join-Path $runWork 'dsh-home'
    $isoAgentsHome = Join-Path $runWork 'dsh-agents'
    $isoCache = Join-Path $runWork 'cache'
    foreach ($d in @($isoHome, $isoAppData, $isoLocalAppData, $isoTemp, $isoDshHome, $isoAgentsHome, $isoCache)) {
      New-Item -ItemType Directory -Path $d -Force | Out-Null
    }
    $driverReport = Join-Path $out 'runtime.json'
    $recheckScript = Join-Path $inbox 'bootstrap.ps1'

    $psi = [Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $bundledNode
    $psi.Arguments = "`"$driverLocal`" `"$extractRoot`" `"$runWork`" `"$out`" `"$inbox`" `"$recheckScript`" `"$($result.edge.path)`""
    $psi.WorkingDirectory = $runWork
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
    $psi.EnvironmentVariables['APPDATA'] = $isoAppData
    $psi.EnvironmentVariables['LOCALAPPDATA'] = $isoLocalAppData
    $psi.EnvironmentVariables['TEMP'] = $isoTemp
    $psi.EnvironmentVariables['TMP'] = $isoTemp
    $psi.EnvironmentVariables['DSH_HOME'] = $isoDshHome
    $psi.EnvironmentVariables['DSH_AGENTS_HOME'] = $isoAgentsHome
    $psi.EnvironmentVariables['XDG_CACHE_HOME'] = $isoCache
    $psi.EnvironmentVariables['NO_PROXY'] = '127.0.0.1,localhost,::1'
    $psi.EnvironmentVariables['WSB_RUN_ID'] = $runId
    $psi.EnvironmentVariables['WSB_CHALLENGE'] = $challenge
    $psi.EnvironmentVariables['WSB_SYNTHETIC_TGZ'] = $synthLocal
    $psi.EnvironmentVariables['WSB_EXTRACTED_FILES'] = [string]$extractedCount
    $psi.EnvironmentVariables['WSB_EXTRACTED_BYTES'] = [string]$extractedBytes
    $psi.EnvironmentVariables['WSB_ZIP_SHA256'] = $zipSha

    $sw.Restart()
    $proc = [Diagnostics.Process]::Start($psi)
    $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
    $stderrTask = $proc.StandardError.ReadToEndAsync()
    $finished = $proc.WaitForExit(330000)
    if (-not $finished) {
      try { $proc.Kill() } catch {}
      throw 'runtime-driver-timeout'
    }
    $sw.Stop()
    $result.timingsMs.runtimeDriverMs = $sw.ElapsedMilliseconds
    $drvOut = $stdoutTask.Result
    $drvErr = $stderrTask.Result
    $drvExit = $proc.ExitCode
    $safeOut = ($drvOut -replace 'token=[A-Za-z0-9_~.-]+', 'token=[REDACTED]') -replace 'Bearer\s+[A-Za-z0-9_~.=+-]+', 'Bearer [REDACTED]'
    $safeErr = ($drvErr -replace 'token=[A-Za-z0-9_~.-]+', 'token=[REDACTED]') -replace 'Bearer\s+[A-Za-z0-9_~.=+-]+', 'Bearer [REDACTED]'
    if ($safeOut.Length -gt 8000) { $safeOut = $safeOut.Substring($safeOut.Length - 8000) }
    if ($safeErr.Length -gt 8000) { $safeErr = $safeErr.Substring($safeErr.Length - 8000) }
    Write-AtomicJson -dir $out -baseName 'runtime-driver-stdio' -obj ([ordered]@{
      schema = 'r15wsb1-driver-stdio/1'
      id = $runId
      exitCode = $drvExit
      stdoutTail = $safeOut
      stderrTail = $safeErr
    })
    if (Test-Path -LiteralPath $driverReport) {
      $rtData = Get-Content -LiteralPath $driverReport -Raw -Encoding UTF8 | ConvertFrom-Json
      $result.runtime = [ordered]@{
        driverExitCode = $drvExit
        ok = [bool]$rtData.ok
        extractedFiles = $extractedCount
        extractedBytes = $extractedBytes
      }
      if ($drvExit -ne 0 -or -not $rtData.ok) {
        throw ("runtime-driver-failed:" + $drvExit)
      }
    } else {
      throw ("runtime-driver-no-report:" + $drvExit)
    }
  }

  # 7. Final isolation recheck
  Mark-Stage 'isolation-final'
  $isoFinal = Get-GuestIsolationSnapshot -phase 'final' -runId $runId
  Write-AtomicJson -dir $out -baseName 'network-final' -obj $isoFinal
  $result.isolationFinalOk = [bool]$isoFinal.ok
  if (-not $isoFinal.ok) {
    throw ("isolation-final-failed:" + ($isoFinal.reasons -join ','))
  }

  Mark-Stage 'done'
  $result.ok = $result.isolationInitialOk -and $result.isolationFinalOk -and $result.readonlyInput.writeDenied -and $result.loopbackEcho.ipv4.ok -and $result.loopbackEcho.ipv6.ok -and ($result.transfer.blobSha256 -eq $expectedBlobSha)
  if ($runMode -eq 'runtime') {
    $result.ok = $result.ok -and ($null -ne $result.runtime -and $result.runtime.ok)
  }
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
