param([Parameter(Mandatory=$true)][string]$OutFile)
# Executes the shipped DNS observation/classification block verbatim from guest/probe-lib.ps1.
# Only the lowest-level system reads are replaced. Read-success flags and classification are
# produced by the shipped block, never supplied by this harness.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$lib = Join-Path (Split-Path $PSScriptRoot -Parent) 'guest\probe-lib.ps1'
$src = [IO.File]::ReadAllText($lib)
$startMarker = '  # 3. Dual-source DNS check'
$endMarker = '  # 4. Active IPs, links, adapters, forwarding'
$start = $src.IndexOf($startMarker, [StringComparison]::Ordinal)
$end = $src.IndexOf($endMarker, $start, [StringComparison]::Ordinal)
if ($start -lt 0 -or $end -le $start) { throw 'dns block markers not found' }
$lineStart = $src.LastIndexOf("`n", $start) + 1
$lineStart = $src.LastIndexOf("`n", $lineStart - 2) + 1
$code = $src.Substring($lineStart, $end - $lineStart)
$formalDnsBlock = [scriptblock]::Create($code)

$trio = @('fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3')

function Invoke-FormalDnsCase([string]$Name, [string]$Mode) {
  function Get-DnsClientServerAddress {
    if ($Mode -eq 'throw') { throw [InvalidOperationException]::new('synthetic-read-failure') }
    [string[]]$addresses = @()
    if ($Mode -eq 'trio' -or $Mode -eq 'throw') { $addresses = [string[]]@('fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3') }
    elseif ($Mode -eq 'single') { $addresses = [string[]]@('fec0:0:0:ffff::1') }
    elseif ($Mode -eq 'full3') { $addresses = [string[]]@('fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3', '192.0.2.53') }
    elseif ($Mode -ne 'empty') { throw 'unknown synthetic mode' }
    return [pscustomobject]@{ InterfaceIndex = 200; ServerAddresses = $addresses }
  }
  function Get-ChildItem { return @() }
  function Get-ItemProperty {
    if ($Mode -eq 'empty') { return [pscustomobject]@{} }
    return [pscustomobject]@{ NameServer = ($trio -join ',') }
  }

  # Synthetic upstream .NET NIC observation. The .NET read-success bit is part of this
  # upstream observation; the system read-success bit under test is set only by $formalDnsBlock.
  $dotnetDnsReadOk = $true
  $dotnetDnsList = New-Object System.Collections.Generic.List[string]
  switch ($Mode) {
    'empty' { }
    'trio' { foreach ($x in $trio) { $dotnetDnsList.Add($x) } }
    'single' { $dotnetDnsList.Add('fec0:0:0:ffff::1') }
    'full3' { foreach ($x in $trio) { $dotnetDnsList.Add($x) }; $dotnetDnsList.Add('other') }
    'throw' { foreach ($x in $trio) { $dotnetDnsList.Add($x) } }
  }
  $dotnetDnsRecords = @([ordered]@{ interfaceIndex = 200; addresses = @($dotnetDnsList | ForEach-Object { $_ }) })
  $dotnetSorted = @($dotnetDnsList | Select-Object -Unique | Sort-Object)
  $errors = New-Object System.Collections.Generic.List[string]
  $reasons = New-Object System.Collections.Generic.List[string]
  $snap = [ordered]@{
    dns = [ordered]@{}
    net = @([pscustomobject]@{ type = 'Loopback' })
    tunnels = [ordered]@{ tunnelInterfaceCount = 0 }
  }
  $allRoutesSafe = $true
  $sysDnsList = New-Object System.Collections.Generic.List[string]
  $sysDnsRecords = @()
  & $formalDnsBlock
  $snap.ok = ($reasons.Count -eq 0 -and $errors.Count -eq 0)
  return [ordered]@{
    name = $Name
    mode = $Mode
    ok = $snap.ok
    reasons = @($reasons)
    errors = @($errors)
    dns = $snap.dns
  }
}

$cases = @(
  (Invoke-FormalDnsCase 'empty' 'empty'),
  (Invoke-FormalDnsCase 'trio' 'trio'),
  (Invoke-FormalDnsCase 'single' 'single'),
  (Invoke-FormalDnsCase 'full3' 'full3'),
  (Invoke-FormalDnsCase 'system-read-throws' 'throw')
)
$sha = [Security.Cryptography.SHA256]::Create()
try { $libHash = ([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($lib)))).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
$report = [ordered]@{
  schema = 'r15tools42-guest-dns-logic/1'
  powershell = $PSVersionTable.PSVersion.ToString()
  source = 'guest/probe-lib.ps1 DNS block executed verbatim; lowest-level system reads replaced'
  sourceSha256 = $libHash
  blockFirstLine = ($code -split "`r?`n" | Where-Object { $_.Trim().Length -gt 0 } | Select-Object -First 1).Trim()
  blockLastLine = ($code -split "`r?`n" | Where-Object { $_.Trim().Length -gt 0 } | Select-Object -Last 1).Trim()
  cases = $cases
}
[IO.File]::WriteAllText($OutFile, (($report | ConvertTo-Json -Depth 14) + "`n"), (New-Object System.Text.UTF8Encoding($false)))
