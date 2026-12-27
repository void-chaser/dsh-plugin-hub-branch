param([switch]$Early)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe).Source
$probe = Join-Path $PSScriptRoot 'probe.mjs'
$tgz = Join-Path $PSScriptRoot '../../../../round-14/windows/r14n-20261221-2303/artifacts/wingsky-1-dsh-notifier-0.2.13.tgz'
$bytes = [IO.File]::ReadAllBytes($tgz)
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
if ($hash -cne 'd4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87') { throw 'R14 digest mismatch' }
$mode = if ($Early) { 'early' } else { 'settled' }
$root = Join-Path $PSScriptRoot ('tmp-' + [guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $root) { throw 'Temporary directory exists' }
$pkg = Join-Path $root 'package'
$data = Join-Path $root 'data'
try {
    [void][IO.Directory]::CreateDirectory((Join-Path $pkg 'lib'))
    [void][IO.Directory]::CreateDirectory($data)
    $tar = [System.Formats.Tar.TarReader]::new([IO.Compression.GZipStream]::new([IO.MemoryStream]::new($bytes), [IO.Compression.CompressionMode]::Decompress))
    try {
        while ($entry = $tar.GetNextEntry()) {
            if ($entry.Name -cnotin 'package/lib/index.js','package/package.json') { continue }
            if ($entry.EntryType -ne 'RegularFile') { throw 'Not a regular package file' }
            $out = [IO.File]::Open((Join-Path $root $entry.Name), [IO.FileMode]::CreateNew)
            try { $entry.DataStream.CopyTo($out) } finally { $out.Dispose() }
        }
    } finally { $tar.Dispose() }
    foreach ($phase in 'save','reload') {
        $start = [Diagnostics.ProcessStartInfo]::new($node)
        $start.WorkingDirectory = $data
        $start.Environment.Clear()
        $start.Environment['SystemRoot'] = $env:SystemRoot
        foreach ($k in 'USERPROFILE','HOME','TEMP','TMP') { $start.Environment[$k] = $data }
        foreach ($v in @('--permission',"--allow-fs-read=$probe","--allow-fs-read=$pkg","--allow-fs-read=$data","--allow-fs-write=$data",$probe,$mode,$phase)) { $start.ArgumentList.Add($v) }
        $process = [Diagnostics.Process]::Start($start)
        $process.WaitForExit()
        "mode=$mode phase=$phase exit=$($process.ExitCode)"
        if ($process.ExitCode -ne 0) { exit $process.ExitCode }
    }
} finally {
    $dir = [IO.DirectoryInfo]::new($root)
    if ($dir.Exists -and $dir.Parent.FullName -eq $PSScriptRoot -and $dir.Name -cmatch '^tmp-[0-9a-f]{32}$' -and !$dir.LinkTarget) { $dir.Delete($true) }
}
