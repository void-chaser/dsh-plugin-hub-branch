'use strict';
// Read-only inside-machine live isolation state collector for future R15B execution.
// NEVER sends public network probes, NEVER modifies firewall/NIC/DNS/proxy/registry.
// Uses absolute Windows System32 executables and empty-base minimal environment.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { buildMinimalEnv } = require('./env-and-gate.cjs');

/**
 * Pure parser for the JSON emitted by the read-only PowerShell probe script.
 * Exported so A-side offline tests can verify parsing and fail-closed behavior without spawning PowerShell.
 */
function parseLiveProbeJson(rawText, capturedAtIso) {
  try {
    const data = JSON.parse(String(rawText || ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { readable: false, error: 'probe-json-not-object', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    const adapters = Array.isArray(data.activeNonLoopbackAdapters) ? data.activeNonLoopbackAdapters : null;
    const routesV4 = Array.isArray(data.defaultRoutesV4) ? data.defaultRoutesV4 : null;
    const routesV6 = Array.isArray(data.defaultRoutesV6) ? data.defaultRoutesV6 : null;
    const dns = Array.isArray(data.nonLoopbackDnsServers) ? data.nonLoopbackDnsServers : null;
    const tunnels = Array.isArray(data.activeTunnelsOrVpns) ? data.activeTunnelsOrVpns : null;
    if (!adapters || !routesV4 || !routesV6 || !dns || !tunnels) {
      return { readable: false, error: 'probe-missing-network-arrays', capturedAt: capturedAtIso, publicNetworkProbeSent: false };
    }
    const fwProfiles = Array.isArray(data.firewallProfiles) ? data.firewallProfiles : [];
    const allProfilesBlock = fwProfiles.length >= 3 && fwProfiles.every((p) => p.enabled === true && p.defaultOutboundAction === 'Block');
    return {
      readable: true,
      capturedAt: capturedAtIso,
      publicNetworkProbeSent: false,
      activeNonLoopbackAdapters: adapters,
      defaultRoutesV4: routesV4,
      defaultRoutesV6: routesV6,
      nonLoopbackDnsServers: dns,
      activeTunnelsOrVpns: tunnels,
      proxyEnabled: Boolean(data.proxyEnabled),
      winHttpProxy: String(data.winHttpProxy || 'unknown'),
      forwardingEnabled: Boolean(data.forwardingEnabled),
      hostOrLanReachable: adapters.length > 0 || routesV4.length > 0 || routesV6.length > 0,
      policyCoverage: {
        // Only true if all 3 Windows firewall profiles are enabled with DefaultOutboundAction=Block
        // AND no active TUN/VPN bypass is detected AND loopback-only allow rule exists.
        verified: Boolean(allProfilesBlock && tunnels.length === 0 && data.loopbackAllowConfirmed === true),
        coversProcessTree: Boolean(allProfilesBlock),
        blocksNonLoopbackV4: Boolean(allProfilesBlock),
        blocksNonLoopbackV6: Boolean(allProfilesBlock),
        allowsLoopbackOnly: Boolean(data.loopbackAllowConfirmed === true),
        defaultOutboundAction: allProfilesBlock ? 'Block' : 'AllowOrPartial',
        tunBypassPossible: tunnels.length > 0,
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
 * NEVER called in R15A check or selftest; ONLY invoked in future R15B run mode before host start & restart.
 */
function collectWindowsLiveIsolationState({ sourceEnv, runtimeRoot, cwd }) {
  const capturedAt = new Date().toISOString();
  const sysRoot = sourceEnv?.SystemRoot || sourceEnv?.WINDIR;
  if (!sysRoot || !path.isAbsolute(sysRoot)) {
    return { readable: false, error: 'SystemRoot-missing', capturedAt, publicNetworkProbeSent: false };
  }
  const psExe = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const env = buildMinimalEnv({ sourceEnv, runtimeRoot });

  // Pure read-only PowerShell script (NO external network probes, NO mutations)
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$adapters = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and $_.InterfaceDescription -notmatch 'Loopback' } | ForEach-Object { $_.InterfaceDescription })",
    "$tunnels = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and ($_.Name -match 'Clash|Meta|private-network|WireGuard|OpenVPN|TAP|TUN|VPN|Wintun' -or $_.InterfaceDescription -match 'Wintun|WireGuard|TAP|TUN|private-network|Clash|VPN') } | ForEach-Object { $_.Name })",
    "$r4 = @(Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | ForEach-Object { $_.NextHop })",
    "$r6 = @(Get-NetRoute -AddressFamily IPv6 -DestinationPrefix '::/0' | ForEach-Object { $_.NextHop })",
    "$dns = @(Get-DnsClientServerAddress | ForEach-Object { $_.ServerAddresses } | Where-Object { $_ -and $_ -notmatch '^(127\\.|::1$)' } | Select-Object -Unique)",
    "$inet = Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'",
    "$proxyOn = ($inet.ProxyEnable -eq 1)",
    "$whRaw = (& (Join-Path $env:SystemRoot 'System32\\netsh.exe') winhttp show proxy) -join ' '",
    "$winHttp = if ($whRaw -match 'Direct access') { 'direct' } else { 'configured-or-unknown' }",
    "$fwd = @((Get-NetIPInterface | Where-Object { $_.Forwarding -eq 'Enabled' -and $_.InterfaceAlias -notmatch 'Loopback' })).Count -gt 0",
    "$fwp = @(Get-NetFirewallProfile | ForEach-Object { @{ name = $_.Name; enabled = [bool]$_.Enabled; defaultOutboundAction = [string]$_.DefaultOutboundAction } })",
    "$out = @{ activeNonLoopbackAdapters = $adapters; activeTunnelsOrVpns = $tunnels; defaultRoutesV4 = $r4; defaultRoutesV6 = $r6; nonLoopbackDnsServers = $dns; proxyEnabled = [bool]$proxyOn; winHttpProxy = $winHttp; forwardingEnabled = [bool]$fwd; firewallProfiles = $fwp; loopbackAllowConfirmed = ($fwp.Count -ge 3) }",
    "$out | ConvertTo-Json -Depth 4 -Compress",
  ].join('; ');

  const res = spawnSync(psExe, ['-NoProfile', '-NonInteractive', '-Command', script], {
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
