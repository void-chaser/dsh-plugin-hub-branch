# R15-WSB1 Guest Isolation Probe Library (Windows PowerShell 5.1 compatible, ASCII-only)
Set-StrictMode -Version Latest

function ConvertTo-WsbCommandLineArgument([AllowEmptyString()][string]$Value) {
  if ($null -eq $Value) { throw 'argument-null' }
  if ($Value -match '[\r\n\x00"]') { throw 'argument-contains-forbidden-character' }
  $trailing = 0
  for ($i = $Value.Length - 1; $i -ge 0 -and $Value[$i] -eq '\'; $i--) { $trailing++ }
  $escaped = $Value + ('\' * $trailing)
  return '"' + $escaped + '"'
}

function New-WsbRuntimeDriverLaunch {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$NodePath,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$DriverPath,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$SafetyPath,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$ExtractRoot,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$RunWork,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$OutDir,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$InboxDir,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$RecheckScript,
    [Parameter(Mandatory=$true)][AllowEmptyString()][string]$EdgePath
  )
  if ([string]::IsNullOrWhiteSpace($NodePath)) { throw 'runtime-launch-node-missing' }
  if ([IO.Path]::GetFileName($DriverPath) -cne 'runtime-driver.mjs') { throw 'runtime-launch-driver-name-invalid' }
  if ([IO.Path]::GetFileName($SafetyPath) -cne 'runtime-safety.mjs') { throw 'runtime-launch-safety-name-invalid' }
  $driverDir = [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($DriverPath))
  $safetyDir = [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($SafetyPath))
  if (-not [string]::Equals($driverDir, $safetyDir, [StringComparison]::OrdinalIgnoreCase)) { throw 'runtime-launch-modules-not-colocated' }
  $quoted = @(
    (ConvertTo-WsbCommandLineArgument $DriverPath),
    (ConvertTo-WsbCommandLineArgument $ExtractRoot),
    (ConvertTo-WsbCommandLineArgument $RunWork),
    (ConvertTo-WsbCommandLineArgument $OutDir),
    (ConvertTo-WsbCommandLineArgument $InboxDir),
    (ConvertTo-WsbCommandLineArgument $RecheckScript),
    (ConvertTo-WsbCommandLineArgument $EdgePath)
  )
  return [pscustomobject]@{
    FileName = $NodePath
    Arguments = ($quoted -join ' ')
    WorkingDirectory = $RunWork
    DriverPath = $DriverPath
    SafetyPath = $SafetyPath
    SafetyResolvedPath = (Join-Path $driverDir 'runtime-safety.mjs')
  }
}

function Write-AtomicJson([string]$dir, [string]$baseName, $obj) {
  $final = Join-Path $dir "$baseName.json"
  $tmp = Join-Path $dir "$baseName.json.tmp"
  $json = $obj | ConvertTo-Json -Depth 10
  $utf8 = [Text.UTF8Encoding]::new($false)
  if (Test-Path -LiteralPath $tmp) {
    Remove-Item -LiteralPath $tmp -Force
  }
  [IO.File]::WriteAllText($tmp, $json, $utf8)
  if (Test-Path -LiteralPath $final) {
    Remove-Item -LiteralPath $final -Force
  }
  [IO.File]::Move($tmp, $final)
}

function Test-LoopbackEcho([Net.IPAddress]$ip) {
  $server = [Net.Sockets.TcpListener]::new($ip, 0)
  $client = [Net.Sockets.TcpClient]::new($ip.AddressFamily)
  $peer = $null
  $nonceOut = [byte](Get-Random -Minimum 17 -Maximum 120)
  $nonceIn = [byte](Get-Random -Minimum 121 -Maximum 240)
  try {
    $server.Start()
    $port = $server.LocalEndpoint.Port
    $client.Connect($ip, $port)
    $peer = $server.AcceptTcpClient()
    $peer.ReceiveTimeout = 5000
    $client.ReceiveTimeout = 5000
    $client.GetStream().WriteByte($nonceOut)
    $got1 = $peer.GetStream().ReadByte()
    if ($got1 -ne $nonceOut) {
      return [ordered]@{ ok = $false; family = $ip.AddressFamily.ToString(); port = $port; reason = 'request-byte-mismatch' }
    }
    $peer.GetStream().WriteByte($nonceIn)
    $got2 = $client.GetStream().ReadByte()
    return [ordered]@{ ok = ($got2 -eq $nonceIn); family = $ip.AddressFamily.ToString(); port = $port; reason = if ($got2 -eq $nonceIn) { 'ok' } else { 'response-byte-mismatch' } }
  } catch {
    return [ordered]@{ ok = $false; family = $ip.AddressFamily.ToString(); reason = $_.Exception.GetBaseException().GetType().Name }
  } finally {
    if ($null -ne $peer) { try { $peer.Close() } catch {} }
    try { $client.Close() } catch {}
    try { $server.Stop() } catch {}
  }
}

function Get-GuestIsolationSnapshot([string]$phase, [string]$runId) {
  $snap = [ordered]@{
    schema = 'r15wsb1-isolation/1'
    id = $runId
    phase = $phase
    capturedAtUtc = [DateTime]::UtcNow.ToString('o')
    ok = $false
    reasons = @()
    guestIdentity = [ordered]@{
      isWdag = $false
      profileIsWdag = $false
      tokenMatchesWdag = $false
      osVersion = [Environment]::OSVersion.Version.ToString()
      osRevision = $null
      psVersion = $PSVersionTable.PSVersion.ToString()
    }
    net = @()
    routes = @()
    dns = [ordered]@{
      dotnetAddresses = @()
      systemAddresses = @()
      sourcesMatch = $false
      classification = 'error'
      hasRouteToSiteLocalTrio = $null
      externalRegistryCount = $null
      legacyR15a4Compatible = $false
      legacyR15a4Note = 'r15a4 live-isolation-probe.cjs:119 and env-and-gate.cjs:492 reject any non-empty DNS array'
    }
    activeNonLoopbackIps = $null
    nonLoopbackLinks = $null
    adapterUpCount = $null
    forwardingCount = $null
    proxy = [ordered]@{
      envProxyCount = $null
      userProxyEnabled = $null
      userAutoConfigUrl = $null
      winhttpExitCode = $null
      winhttpDirect = $null
    }
    tunnels = [ordered]@{
      tunnelInterfaceCount = $null
    }
    errors = @()
  }

  $reasons = New-Object System.Collections.Generic.List[string]
  $errors = New-Object System.Collections.Generic.List[string]

  try {
    $snap.guestIdentity.osRevision = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction Stop).UBR
  } catch {
    $errors.Add("os-revision:$($_.Exception.GetBaseException().GetType().Name)")
  }

  try {
    $tokName = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    # Confirm real OS token is WDAGUtilityAccount (independent of trimmed child env vars); do not emit machine name
    $isTokenWdag = ($tokName -match '(^|\\)WDAGUtilityAccount$')
    $snap.guestIdentity.tokenMatchesWdag = $isTokenWdag
    $snap.guestIdentity.isWdag = $isTokenWdag
    $snap.guestIdentity.profileIsWdag = $isTokenWdag
  } catch {
    $errors.Add("token-identity:$($_.Exception.GetBaseException().GetType().Name)")
  }

  if (-not $snap.guestIdentity.isWdag) {
    $reasons.Add('guest-identity-mismatch')
  }

  # 1. .NET network interfaces (dynamic ifIndex, no hardcoded 1 or 200)
  $loopV4 = $null
  $loopV6 = $null
  $dotnetDnsList = New-Object System.Collections.Generic.List[string]
  $dotnetDnsRecords = @()
  $dotnetDnsReadOk = $false
  try {
    $nics = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces())
    $netOut = @()
    $tunnelCount = 0
    foreach ($nic in $nics) {
      $typeStr = $nic.NetworkInterfaceType.ToString()
      if ($typeStr -match 'Tunnel|Ppp|Wwan|Wireless|Ethernet') {
        if ($nic.OperationalStatus.ToString() -eq 'Up') { $tunnelCount++ }
      }
      $props = $nic.GetIPProperties()
      $v4Idx = $null
      $v6Idx = $null
      try { $v4Idx = [int]$props.GetIPv4Properties().Index } catch {}
      try { $v6Idx = [int]$props.GetIPv6Properties().Index } catch {}
      $nonLoopUnicast = @($props.UnicastAddresses | Where-Object { -not [Net.IPAddress]::IsLoopback($_.Address) }).Count
      $dnsSanitized = @()
      $rawDnsAddresses = @($props.DnsAddresses | ForEach-Object { $_.ToString() })
      $dotnetDnsRecords += [ordered]@{ interfaceIndex = $(if ($null -ne $v4Idx) { $v4Idx } else { $v6Idx }); interfaceType = $typeStr; state = $nic.OperationalStatus.ToString(); addresses = @($rawDnsAddresses) }
      foreach ($da in $props.DnsAddresses) {
        $raw = $da.ToString().Split('%')[0].ToLowerInvariant()
        if ($raw -match '^fec0:0:0:ffff::[123]$') {
          $dnsSanitized += $raw
          $dotnetDnsList.Add($raw)
        } elseif ($raw -match '^(127\.|::1$)') {
          $dnsSanitized += 'loopback'
          $dotnetDnsList.Add($raw)
        } else {
          $dnsSanitized += 'other'
          $dotnetDnsList.Add('other')
        }
      }
      $netOut += [ordered]@{
        type = $typeStr
        state = $nic.OperationalStatus.ToString()
        v4Index = $v4Idx
        v6Index = $v6Idx
        nonLoopbackUnicastCount = $nonLoopUnicast
        gatewayCount = $props.GatewayAddresses.Count
        dns = $dnsSanitized
      }
      if ($typeStr -eq 'Loopback') {
        $loopV4 = $v4Idx
        $loopV6 = $v6Idx
      }
    }
    $snap.net = $netOut
    $dotnetDnsReadOk = $true
    $snap.tunnels.tunnelInterfaceCount = $tunnelCount
    if ($netOut.Count -ne 1) { $reasons.Add('interface-count-not-1') }
    foreach ($n in $netOut) {
      if ($n.type -ne 'Loopback') { $reasons.Add('non-loopback-interface') }
      if ($n.nonLoopbackUnicastCount -ne 0) { $reasons.Add('non-loopback-unicast') }
      if ($n.gatewayCount -ne 0) { $reasons.Add('gateway-present') }
    }
    if ($null -eq $loopV4 -or $loopV4 -le 0 -or $null -eq $loopV6 -or $loopV6 -le 0) {
      $reasons.Add('missing-dynamic-loopback-index')
    }
    if ($tunnelCount -ne 0) { $reasons.Add('active-tunnel-or-external-nic') }
  } catch {
    $errors.Add("dotnet-net:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('dotnet-net-error')
  }

  # 2. ActiveStore routes (fail-closed on cmdlet error)
  $allowedPrefixes = @(
    '127.0.0.0/8',
    '127.0.0.1/32',
    '127.255.255.255/32',
    '::1/128',
    '224.0.0.0/4',
    '255.255.255.255/32',
    'ff00::/8'
  )
  $allRoutesSafe = $true
  try {
    $rawRoutes = @(Get-NetRoute -PolicyStore ActiveStore -ErrorAction Stop)
    if ($rawRoutes.Count -eq 0) {
      $reasons.Add('routes-empty')
      $allRoutesSafe = $false
    }
    $routeOut = @()
    foreach ($rt in $rawRoutes) {
      $ix = [int]$rt.ifIndex
      $fam = $rt.AddressFamily.ToString()
      $expected = if ($fam -eq 'IPv4') { $loopV4 } elseif ($fam -eq 'IPv6') { $loopV6 } else { $null }
      $isLoop = ($null -ne $expected -and $ix -gt 0 -and $ix -eq $expected)
      $isLocal = ($rt.NextHop -in @('0.0.0.0', '::'))
      $pfx = if ($allowedPrefixes -contains $rt.DestinationPrefix) { $rt.DestinationPrefix } else { 'other' }
      $routeOut += [ordered]@{
        family = $fam
        ifIndex = $ix
        isLoopbackIf = $isLoop
        isLocalNextHop = $isLocal
        prefix = $pfx
      }
      if (-not $isLoop -or -not $isLocal -or $pfx -eq 'other') {
        $allRoutesSafe = $false
      }
    }
    $snap.routes = $routeOut
    if (-not $allRoutesSafe) { $reasons.Add('unsafe-route-present') }
  } catch {
    $allRoutesSafe = $false
    $errors.Add("routes:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('routes-error')
  }

  # 3. Dual-source DNS check (.NET vs Get-DnsClientServerAddress)
  $sysDnsList = New-Object System.Collections.Generic.List[string]
  $sysDnsRecords = @()
  $sysDnsReadOk = $false
  try {
    $dnsItems = @(Get-DnsClientServerAddress -ErrorAction Stop)
    foreach ($d in $dnsItems) {
      $sysRaw = @($d.ServerAddresses | Where-Object { $_ } | ForEach-Object { $_.ToString() })
      $sysDnsRecords += [ordered]@{ interfaceIndex = [int]$d.InterfaceIndex; addresses = @($sysRaw) }
      foreach ($addr in @($d.ServerAddresses)) {
        if (-not $addr) { continue }
        $norm = $addr.ToString().Split('%')[0].ToLowerInvariant()
        if ($norm -match '^fec0:0:0:ffff::[123]$') {
          $sysDnsList.Add($norm)
        } elseif ($norm -match '^(127\.|::1$)') {
          $sysDnsList.Add('loopback')
        } else {
          $sysDnsList.Add('other')
        }
      }
    }
    $sysDnsReadOk = $true
  } catch {
    $errors.Add("sys-dns:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('sys-dns-error')
  }

  $dotnetSorted = @($dotnetDnsList | Select-Object -Unique | Sort-Object)
  $sysSorted = @($sysDnsList | Select-Object -Unique | Sort-Object)
  $snap.dns.dotnetAddresses = $dotnetSorted
  $snap.dns.systemAddresses = $sysSorted
  $sourcesMatch = (($dotnetSorted -join ',') -eq ($sysSorted -join ','))
  $snap.dns.sourcesMatch = $sourcesMatch

  $regDnsRecords = @()
  $regDnsReadOk = $false
  $regExternalCount = 0
  try {
    $regRoots = @('HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters') + @(Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces' -ErrorAction Stop | ForEach-Object { $_.PSPath })
    foreach ($rp in $regRoots) {
      $rv = Get-ItemProperty -LiteralPath $rp -ErrorAction Stop
      foreach ($rk in @('NameServer', 'DhcpNameServer')) {
        $prop = $rv.PSObject.Properties[$rk]
        if ($null -ne $prop -and [string]$prop.Value) {
          $vals = @(([string]$prop.Value) -split '[, ]+' | Where-Object { $_ })
          if ($vals.Count -gt 0) {
            $regDnsRecords += [ordered]@{ source = $(if ($rk -eq 'NameServer') { 'manual' } else { 'dhcp' }); addresses = @($vals) }
            foreach ($v in $vals) {
              $normalized = (($v -split '%')[0]).ToLowerInvariant()
              if ($normalized -notmatch '^fec0:0:0:ffff::[123]$') { $regExternalCount++ }
            }
          }
        }
      }
    }
    $regDnsReadOk = $true
  } catch {
    $errors.Add("dns-registry:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('dns-registry-error')
  }
  $snap.dns.externalRegistryCount = $regExternalCount
  $snap.dns.dotnetRecords = @($dotnetDnsRecords)
  $snap.dns.systemRecords = @($sysDnsRecords)
  $snap.dns.registryRecords = @($regDnsRecords)
  $snap.dns.dotnetReadOk = $dotnetDnsReadOk
  $snap.dns.systemReadOk = $sysDnsReadOk
  $snap.dns.registryReadOk = $regDnsReadOk

  $trio = 'fec0:0:0:ffff::1,fec0:0:0:ffff::2,fec0:0:0:ffff::3'
  $allDnsReadsOk = ($dotnetDnsReadOk -and $sysDnsReadOk -and $regDnsReadOk)
  $emptyRegistry = (@($regDnsRecords).Count -eq 0)
  if ($allDnsReadsOk -and $sourcesMatch -and $regExternalCount -eq 0 -and $dotnetSorted.Count -eq 0 -and $emptyRegistry) {
    $snap.dns.classification = 'none'
    $snap.dns.hasRouteToSiteLocalTrio = $false
    $snap.dns.legacyR15a4Compatible = $true
  } elseif ($allDnsReadsOk -and $sourcesMatch -and $regExternalCount -eq 0 -and (($dotnetSorted -join ',') -eq $trio) -and $snap.net.Count -eq 1 -and $snap.net[0].type -eq 'Loopback' -and $snap.tunnels.tunnelInterfaceCount -eq 0 -and $allRoutesSafe) {
    $snap.dns.classification = 'site-local-trio-no-route'
    $snap.dns.hasRouteToSiteLocalTrio = $false
    $snap.dns.legacyR15a4Compatible = $false
  } elseif (-not $allDnsReadsOk) {
    $snap.dns.classification = 'error'
  } else {
    $snap.dns.classification = 'unknown-or-mismatch'
    $reasons.Add('dns-unknown-or-mismatch')
    if (-not $allRoutesSafe) { $reasons.Add('site-local-trio-reachable-route') }
    if ($regExternalCount -ne 0) { $reasons.Add('external-dns-registry-present') }
  }

  # 4. Active IPs, links, adapters, forwarding
  try {
    $activeIps = @(Get-NetIPAddress -PolicyStore ActiveStore -ErrorAction Stop | Where-Object { $_.IPAddress -notin @('127.0.0.1', '::1') }).Count
    $snap.activeNonLoopbackIps = $activeIps
    if ($activeIps -ne 0) { $reasons.Add('non-loopback-active-ip') }
  } catch {
    $errors.Add("active-ips:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('active-ips-error')
  }

  try {
    $nonLoopLinks = @(Get-NetIPInterface -PolicyStore ActiveStore -ErrorAction Stop | Where-Object { $_.ifIndex -notin @($loopV4, $loopV6) }).Count
    $snap.nonLoopbackLinks = $nonLoopLinks
    if ($nonLoopLinks -ne 0) { $reasons.Add('non-loopback-link') }
  } catch {
    $errors.Add("active-links:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('active-links-error')
  }

  try {
    $adaptersUp = @(Get-NetAdapter -ErrorAction Stop | Where-Object { $_.Status -eq 'Up' }).Count
    $snap.adapterUpCount = $adaptersUp
    if ($adaptersUp -ne 0) { $reasons.Add('physical-or-virtual-adapter-up') }
  } catch {
    $errors.Add("adapters:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('adapters-error')
  }

  try {
    $fwd = @(Get-NetIPInterface -ErrorAction Stop | Where-Object { $_.Forwarding -eq 'Enabled' }).Count
    $snap.forwardingCount = $fwd
    if ($fwd -ne 0) { $reasons.Add('ip-forwarding-enabled') }
  } catch {
    $errors.Add("forwarding:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('forwarding-error')
  }

  # 5. Proxy / PAC / WinHTTP
  try {
    $proxyEnv = @(Get-ChildItem Env: | Where-Object { $_.Name -match '^(http|https|all)_proxy$' }).Count
    $snap.proxy.envProxyCount = $proxyEnv
    if ($proxyEnv -ne 0) { $reasons.Add('proxy-env-present') }
  } catch {
    $errors.Add("proxy-env:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('proxy-env-error')
  }

  try {
    $inetKey = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
    $pe = if ($null -ne $inetKey -and $null -ne $inetKey.PSObject.Properties['ProxyEnable']) { [int]$inetKey.ProxyEnable } else { 0 }
    $pac = if ($null -ne $inetKey -and $null -ne $inetKey.PSObject.Properties['AutoConfigURL']) { [string]$inetKey.AutoConfigURL } else { '' }
    $snap.proxy.userProxyEnabled = ($pe -ne 0)
    $snap.proxy.userAutoConfigUrl = [bool]$pac
    if ($pe -ne 0 -or $pac) { $reasons.Add('user-proxy-or-pac-enabled') }
  } catch {
    $errors.Add("proxy-user:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('proxy-user-error')
  }

  try {
    $prevOutEnc = [Console]::OutputEncoding
    try {
      [Console]::OutputEncoding = [Text.Encoding]::UTF8
      $wh = (& "$env:windir\System32\netsh.exe" winhttp show proxy | Out-String)
      $whCode = $LASTEXITCODE
    } finally {
      try { [Console]::OutputEncoding = $prevOutEnc } catch {}
    }
    $snap.proxy.winhttpExitCode = $whCode
    $zhDirect1 = [string]([char]0x76f4) + [char]0x63a5 + [char]0x8bbf + [char]0x95ee
    $zhDirect2 = [string]([char]0x76f4) + [char]0x63a5 + [char]0x5b58 + [char]0x53d6
    $isDirect = ($whCode -eq 0 -and ($wh -match ('Direct access|' + [regex]::Escape($zhDirect1) + '|' + [regex]::Escape($zhDirect2))))
    $snap.proxy.winhttpDirect = $isDirect
    if (-not $isDirect) { $reasons.Add('winhttp-not-direct') }
  } catch {
    $errors.Add("winhttp:$($_.Exception.GetBaseException().GetType().Name)")
    $reasons.Add('winhttp-error')
  }

  $snap.reasons = @($reasons | Select-Object -Unique)
  $snap.errors = @($errors)
  $snap.ok = ($snap.reasons.Count -eq 0 -and $snap.errors.Count -eq 0)
  return $snap
}
