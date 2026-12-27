'use strict';
// Read-only inside-machine live isolation state collector for future R15B execution.
// NEVER sends public network probes, NEVER modifies firewall/NIC/DNS/proxy/registry.
// Strictly distinguishes unobserved / read-error / explicit boolean false.
// Does NOT infer loopback-only coverage from Windows Firewall profile counts.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { buildMinimalEnv } = require('./env-and-gate.cjs');
const { evaluateDnsIsolation } = require('./isolation-dns-policy.cjs');

/**
 * Pure parser for the JSON emitted by the read-only PowerShell probe script.
 * Fails closed on any missing array, missing/non-boolean proxyEnabled or forwardingEnabled,
 * missing winHttpProxy, or failed probe section.
 */
function parseLiveProbeJson(rawText, capturedAtIso) {
  try {
    const data = JSON.parse(String(rawText || ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { readable: false, error: 'probe-json-not-object', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    if (Array.isArray(data.sectionErrors) && data.sectionErrors.length > 0) {
      return {
        readable: false,
        error: `probe-section-errors:${data.sectionErrors.join(',')}`,
        capturedAt: capturedAtIso,
        publicNetworkProbeSent: false,
      };
    }
    const requiredArrays = [
      'activeNonLoopbackAdapters',
      'defaultRoutesV4',
      'defaultRoutesV6',
      'nonLoopbackDnsServers',
      'activeTunnelsOrVpns',
    ];
    for (const k of requiredArrays) {
      if (!Array.isArray(data[k])) {
        return { readable: false, error: `probe-missing-or-invalid-array:${k}`, capturedAt: capturedAtIso, publicNetworkProbeSent: false };
      }
    }
    // Strictly require EXPLICIT booleans — NEVER coerce undefined to false!
    if (typeof data.proxyEnabled !== 'boolean') {
      return { readable: false, error: 'probe-missing-or-nonboolean:proxyEnabled', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    if (typeof data.forwardingEnabled !== 'boolean') {
      return { readable: false, error: 'probe-missing-or-nonboolean:forwardingEnabled', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    if (typeof data.winHttpProxy !== 'string' || !data.winHttpProxy.trim()) {
      return { readable: false, error: 'probe-missing-winHttpProxy', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    if (typeof data.loopbackUp !== 'boolean') {
      return { readable: false, error: 'probe-missing-or-nonboolean:loopbackUp', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    if (data.hostOrLanReachable !== undefined && typeof data.hostOrLanReachable !== 'boolean') {
      return { readable: false, error: 'probe-invalid-nonboolean:hostOrLanReachable', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    const adapters = data.activeNonLoopbackAdapters;
    const routesV4 = data.defaultRoutesV4;
    const routesV6 = data.defaultRoutesV6;
    const dns = data.nonLoopbackDnsServers;
    const tunnels = data.activeTunnelsOrVpns;
    const fwProfiles = Array.isArray(data.firewallProfiles) ? data.firewallProfiles : [];
    const dnsIsolation = evaluateDnsIsolation(data.dnsIsolation);
    const inferredReachable = adapters.length > 0 || routesV4.length > 0 || routesV6.length > 0 || dns.length > 0 || tunnels.length > 0 || !dnsIsolation.ok;
    const hostOrLanReachable = data.hostOrLanReachable === true || inferredReachable;

    return {
      readable: true,
      capturedAt: capturedAtIso,
      publicNetworkProbeSent: false,
      loopbackUp: data.loopbackUp,
      activeNonLoopbackAdapters: adapters,
      defaultRoutesV4: routesV4,
      defaultRoutesV6: routesV6,
      nonLoopbackDnsServers: dns,
      dnsIsolation,
      dnsIsolationEvidence: data.dnsIsolation,
      reportedDnsServers: dns,
      dnsReadable: dnsIsolation.ok,
      activeTunnelsOrVpns: tunnels,
      proxyEnabled: data.proxyEnabled,
      winHttpProxy: data.winHttpProxy.trim(),
      forwardingEnabled: data.forwardingEnabled,
      hostOrLanReachable,
      firewallProfiles: fwProfiles,
      // Firewall profile count alone NEVER proves exception-free outbound isolation.
      policyCoverage: {
        verified: false,
        reason: 'firewall-profile-count-does-not-prove-exception-free-process-tree-isolation',
        profileCount: fwProfiles.length,
      },
    };
  } catch (err) {
    return {
      readable: false,
      error: `probe-parse-failed:${err.message}`,
      capturedAt: capturedAtIso,
      publicNetworkProbeSent: false,
    };
  }
}

/**
 * Executes a strictly read-only Windows PowerShell inspection using absolute path & empty-base minimal env.
 * Records every section error explicitly (no silent ErrorActionPreference swallowing).
 * NEVER called in check or selftest; ONLY invoked in future R15B run mode before host start & restart.
 */
function collectWindowsLiveIsolationState({ sourceEnv, runtimeRoot, cwd, spawnSyncFn = spawnSync, nowFn = () => Date.now() }) {
  const capturedAt = new Date(nowFn()).toISOString();
  const sysRoot = sourceEnv?.SystemRoot || sourceEnv?.WINDIR;
  if (!sysRoot || !path.isAbsolute(sysRoot)) {
    return { readable: false, error: 'SystemRoot-missing', capturedAt, publicNetworkProbeSent: false };
  }
  const psExe = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const env = buildMinimalEnv({ sourceEnv, runtimeRoot });

  const dnsEvidenceScript = [
    "try { $dotnetRecords = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object { $ni = $_; $np = $ni.GetIPProperties(); $v4Ix = $null; $v6Ix = $null; try { $v4Ix = [int]$np.GetIPv4Properties().Index } catch {}; try { $v6Ix = [int]$np.GetIPv6Properties().Index } catch {}; $ix = 0; if ($null -ne $v4Ix -and $v4Ix -gt 0) { $ix = $v4Ix } elseif ($null -ne $v6Ix -and $v6Ix -gt 0) { $ix = $v6Ix }; [ordered]@{ interfaceIndex = $ix; ipv4Index = $v4Ix; ipv6Index = $v6Ix; interfaceType = $ni.NetworkInterfaceType.ToString(); state = $ni.OperationalStatus.ToString(); addresses = @($np.DnsAddresses | ForEach-Object { $_.ToString() }) } }); $dotnetReadOk = $true } catch { [void]$errs.Add('dns-dotnet:' + $_.Exception.Message); $dotnetRecords = @(); $dotnetReadOk = $false }",
    "try { $sysRecords = @(Get-DnsClientServerAddress -ErrorAction Stop | ForEach-Object { [ordered]@{ interfaceIndex = [int]$_.InterfaceIndex; addresses = @($_.ServerAddresses | Where-Object { $_ } | ForEach-Object { $_.ToString() }) } }); $sysReadOk = $true } catch { [void]$errs.Add('dns-system:' + $_.Exception.Message); $sysRecords = @(); $sysReadOk = $false }",
    "try { $regRecords = @(); $regRoots = @('HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters') + @(Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces' -ErrorAction Stop | ForEach-Object { $_.PSPath }); foreach ($rp in $regRoots) { $rv = Get-ItemProperty -LiteralPath $rp -ErrorAction Stop; foreach ($rk in @('NameServer', 'DhcpNameServer')) { $prop = $rv.PSObject.Properties[$rk]; if ($null -ne $prop -and [string]$prop.Value) { $vals = @(([string]$prop.Value).Split(',') + ([string]$prop.Value).Split(' ' ) | ForEach-Object { $_.Trim() } | Where-Object { $_ }); if ($vals.Count -gt 0) { $regRecords += [ordered]@{ source = $(if ($rk -eq 'NameServer') { 'manual' } else { 'dhcp' }); registryPath = $rp.Replace('Microsoft.PowerShell.Core\\Registry::', ''); addresses = @($vals) } } } } }; $regReadOk = $true } catch { [void]$errs.Add('dns-registry:' + $_.Exception.Message); $regRecords = @(); $regReadOk = $false }",
    "try { $allDnsRoutes = @(Get-NetRoute -PolicyStore ActiveStore -ErrorAction Stop); $dnsAllowed = @('127.0.0.0/8','127.0.0.1/32','127.255.255.255/32','::1/128','224.0.0.0/4','255.255.255.255/32','ff00::/8'); $dnsRoutesSafe = ($allDnsRoutes.Count -gt 0); foreach ($dr in $allDnsRoutes) { if (($dnsAllowed -notcontains [string]$dr.DestinationPrefix) -or ($dr.NextHop -notin @('0.0.0.0','::'))) { $dnsRoutesSafe = $false } }; $routesReadOk = $true } catch { [void]$errs.Add('dns-routes:' + $_.Exception.Message); $dnsRoutesSafe = $false; $routesReadOk = $false }",
    "try { $dnsAdapters = @(Get-NetAdapter -ErrorAction Stop); $activeOutside = @($dnsAdapters | Where-Object { $_.Status -eq 'Up' -and $_.InterfaceDescription -notmatch 'Loopback' }); $dnsTunnels = @($dnsAdapters | Where-Object { $_.Status -eq 'Up' -and ($_.Name -match 'Clash|Meta|private-network|WireGuard|OpenVPN|TAP|TUN|VPN|Wintun' -or $_.InterfaceDescription -match 'Wintun|WireGuard|TAP|TUN|private-network|Clash|VPN') } | ForEach-Object { $_.Name }); $activeLoopbacks = @($dotnetRecords | Where-Object { $_.interfaceType -eq 'Loopback' -and $_.state -eq 'Up' }); $loopIndices = @($activeLoopbacks | ForEach-Object { $_.interfaceIndex; $_.ipv4Index; $_.ipv6Index } | Where-Object { $null -ne $_ -and [int]$_ -gt 0 } | Select-Object -Unique); $adaptersReadOk = $true } catch { [void]$errs.Add('dns-adapters:' + $_.Exception.Message); $loopIndices = @(); $activeLoopbacks = @(); $activeOutside = @(); $dnsTunnels = @(); $adaptersReadOk = $false }",
    "$dnsIsolation = [ordered]@{ schema = 'r15-dns-isolation/1'; dotnet = [ordered]@{ ok = $dotnetReadOk; records = @($dotnetRecords) }; system = [ordered]@{ ok = $sysReadOk; records = @($sysRecords) }; registry = [ordered]@{ ok = $regReadOk; records = @($regRecords) }; routes = [ordered]@{ ok = $routesReadOk; allRoutesSafe = $dnsRoutesSafe; trioReachable = (-not $dnsRoutesSafe); count = @($allDnsRoutes).Count }; adapters = [ordered]@{ ok = $adaptersReadOk; loopbackIndices = @($loopIndices); activeLoopbackCount = @($activeLoopbacks).Count; activeNonLoopbackCount = @($activeOutside).Count; activeTunnelsOrVpns = @($dnsTunnels) } }",
  ];
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$errs = New-Object System.Collections.ArrayList",
    "try { $allIf = @(Get-NetAdapter); $adapters = @($allIf | Where-Object { $_.Status -eq 'Up' -and $_.InterfaceDescription -notmatch 'Loopback' } | ForEach-Object { $_.InterfaceDescription }); $tunnels = @($allIf | Where-Object { $_.Status -eq 'Up' -and ($_.Name -match 'Clash|Meta|private-network|WireGuard|OpenVPN|TAP|TUN|VPN|Wintun' -or $_.InterfaceDescription -match 'Wintun|WireGuard|TAP|TUN|private-network|Clash|VPN') } | ForEach-Object { $_.Name }) } catch { [void]$errs.Add('adapters:' + $_.Exception.Message); $adapters = $null; $tunnels = $null }",
    "try { $loopIf = @(Get-NetIPInterface | Where-Object { $_.InterfaceAlias -match 'Loopback' -and $_.ConnectionState -eq 'Connected' }); $loopbackUp = ($loopIf.Count -gt 0) } catch { [void]$errs.Add('loopback:' + $_.Exception.Message); $loopbackUp = $null }",
    "try { $r4 = @(Get-NetRoute -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.DestinationPrefix -eq '0.0.0.0/0' -or ($_.DestinationPrefix -notmatch '^127\\.' -and $_.DestinationPrefix -notmatch '^224\\.' -and $_.DestinationPrefix -notmatch '^255\\.' -and $_.InterfaceAlias -notmatch 'Loopback') } | ForEach-Object { $_.DestinationPrefix + '->' + $_.NextHop }) } catch { [void]$errs.Add('routesV4:' + $_.Exception.Message); $r4 = $null }",
    "try { $r6 = @(Get-NetRoute -AddressFamily IPv6 -ErrorAction Stop | Where-Object { $_.DestinationPrefix -eq '::/0' -or ($_.DestinationPrefix -ne '::1/128' -and $_.DestinationPrefix -notmatch '^ff' -and $_.InterfaceAlias -notmatch 'Loopback') } | ForEach-Object { $_.DestinationPrefix + '->' + $_.NextHop }) } catch { [void]$errs.Add('routesV6:' + $_.Exception.Message); $r6 = $null }",
    "try { $dns = @(Get-DnsClientServerAddress | ForEach-Object { $_.ServerAddresses } | Where-Object { $_ -and $_ -notmatch '^(127\\.|::1$)' -and $_ -notmatch '^(?i)fec0:0:0:ffff::[123](%[^ ]+)?$' } | Select-Object -Unique) } catch { [void]$errs.Add('dns:' + $_.Exception.Message); $dns = $null }",
    "try { $inet = Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'; $proxyOn = ([bool]($inet.ProxyEnable -eq 1) -or [bool]$inet.AutoConfigURL) } catch { [void]$errs.Add('proxy:' + $_.Exception.Message); $proxyOn = $null }",
    "try { $whRaw = (& (Join-Path $env:SystemRoot 'System32\\netsh.exe') winhttp show proxy) -join ' '; $winHttp = if ($whRaw -match 'Direct access') { 'direct' } else { 'configured-or-unknown' } } catch { [void]$errs.Add('winhttp:' + $_.Exception.Message); $winHttp = $null }",
    "try { $fwd = (@(Get-NetIPInterface | Where-Object { $_.Forwarding -eq 'Enabled' })).Count -gt 0 } catch { [void]$errs.Add('forwarding:' + $_.Exception.Message); $fwd = $null }",
    "try { $fwp = @(Get-NetFirewallProfile | ForEach-Object { @{ name = [string]$_.Name; enabled = [bool]$_.Enabled; defaultOutboundAction = [string]$_.DefaultOutboundAction } }) } catch { [void]$errs.Add('firewall:' + $_.Exception.Message); $fwp = @() }",
    ...dnsEvidenceScript,
    "$out = @{ sectionErrors = @($errs); loopbackUp = $loopbackUp; activeNonLoopbackAdapters = $adapters; activeTunnelsOrVpns = $tunnels; defaultRoutesV4 = $r4; defaultRoutesV6 = $r6; nonLoopbackDnsServers = $dns; dnsIsolation = $dnsIsolation; proxyEnabled = $proxyOn; winHttpProxy = $winHttp; forwardingEnabled = $fwd; firewallProfiles = $fwp }",
    "$out | ConvertTo-Json -Depth 10 -Compress",
  ].join('; ');

  const res = spawnSyncFn(psExe, ['-NoProfile', '-NonInteractive', '-Command', script], {
    cwd,
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  if (res.error || res.status !== 0) {
    return {
      readable: false,
      error: `live-probe-failed:status=${res.status}:${res.error ? res.error.message : (res.stderr || '').slice(0, 120)}`,
      capturedAt,
      publicNetworkProbeSent: false,
    };
  }
  return parseLiveProbeJson(res.stdout, capturedAt);
}

module.exports = {
  parseLiveProbeJson,
  collectWindowsLiveIsolationState,
};
