param([Parameter(Mandatory=$true)][string]$OutDir)
# Pure synthetic serialization check for the same ConvertTo-Json depth/compress switch used by
# lib/live-isolation-probe.cjs. It never enumerates or modifies host network state.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$trio = @('fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3')

function New-SyntheticOut {
  param([string[]]$Addresses, [object[]]$RegistryRecords, [object[]]$TopDns)
  $records = @([ordered]@{ interfaceIndex = 200; ipv4Index = 200; ipv6Index = 200; interfaceType = 'Loopback'; state = 'Up'; addresses = @($Addresses) })
  $sys = @([ordered]@{ interfaceIndex = 200; addresses = @($Addresses) })
  $dnsIsolation = [ordered]@{
    schema = 'r15-dns-isolation/1'
    dotnet = [ordered]@{ ok = $true; records = @($records) }
    system = [ordered]@{ ok = $true; records = @($sys) }
    registry = [ordered]@{ ok = $true; records = @($RegistryRecords) }
    routes = [ordered]@{ ok = $true; allRoutesSafe = $true; trioReachable = $false; count = 2 }
    adapters = [ordered]@{ ok = $true; loopbackIndices = @(200); activeLoopbackCount = 1; activeNonLoopbackCount = 0; activeTunnelsOrVpns = @() }
  }
  $out = [ordered]@{
    sectionErrors = @()
    loopbackUp = $true
    activeNonLoopbackAdapters = @()
    activeTunnelsOrVpns = @()
    defaultRoutesV4 = @()
    defaultRoutesV6 = @()
    nonLoopbackDnsServers = @($TopDns)
    dnsIsolation = $dnsIsolation
    proxyEnabled = $false
    winHttpProxy = 'direct'
    forwardingEnabled = $false
    firewallProfiles = @()
  }
  return ($out | ConvertTo-Json -Depth 10 -Compress)
}

$empty = New-SyntheticOut -Addresses @() -RegistryRecords @() -TopDns @()
$trioJson = New-SyntheticOut -Addresses $trio -RegistryRecords @([ordered]@{ source = 'manual'; registryPath = 'synthetic'; addresses = @($trio[0], $trio[1], $trio[2]) }) -TopDns @()
$single = New-SyntheticOut -Addresses @('fec0:0:0:ffff::1') -RegistryRecords @() -TopDns @('8.8.8.8')
$multi = New-SyntheticOut -Addresses $trio -RegistryRecords @([ordered]@{ source = 'manual'; registryPath = 'synthetic'; addresses = @($trio[0], $trio[1], $trio[2]) }) -TopDns @('8.8.8.8', '1.1.1.1', '9.9.9.9')

$utf8 = New-Object System.Text.UTF8Encoding($false)
foreach ($pair in @(@('probe-empty.json', $empty), @('probe-trio.json', $trioJson), @('probe-single.json', $single), @('probe-trio-full3.json', $multi))) {
  [IO.File]::WriteAllText((Join-Path $OutDir $pair[0]), [string]$pair[1], $utf8)
}
