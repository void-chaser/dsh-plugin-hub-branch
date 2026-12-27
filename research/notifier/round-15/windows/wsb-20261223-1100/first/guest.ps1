$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$inbox='C:\WSBInput'
$out='C:\WSBOutput'
if ($env:USERNAME -ne 'WDAGUtilityAccount' -or !(Test-Path -LiteralPath "$inbox\probe.ps1") -or !(Test-Path -LiteralPath $out)) { exit 9 }
$r=[ordered]@{started=[DateTime]::UtcNow.ToString('o');step='start';ok=$false}
function Save-Result($name) { [IO.File]::WriteAllText("$out\$name.json",($r|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false)) }
function Echo-Local([Net.IPAddress]$ip) {
  $server=[Net.Sockets.TcpListener]::new($ip,0)
  $client=[Net.Sockets.TcpClient]::new($ip.AddressFamily)
  $peer=$null
  try {
    $server.Start(); $client.Connect($ip,$server.LocalEndpoint.Port); $peer=$server.AcceptTcpClient()
    $peer.ReceiveTimeout=3000; $client.ReceiveTimeout=3000
    $client.GetStream().WriteByte(49); if ($peer.GetStream().ReadByte() -ne 49) { throw 'request' }
    $peer.GetStream().WriteByte(87); return ($client.GetStream().ReadByte() -eq 87)
  } finally { if ($peer) {$peer.Close()}; $client.Close(); $server.Stop() }
}
try {
  $r.id=[IO.File]::ReadAllText("$inbox\id.txt")
  Save-Result 'started'
  $r.step='interfaces'
  $r.build=[Environment]::OSVersion.Version.ToString()
  $r.ps=$PSVersionTable.PSVersion.ToString()
  $r.edge=(Test-Path 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe') -or (Test-Path 'C:\Program Files\Microsoft\Edge\Application\msedge.exe')
  $r.net=@([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object {
    $props=$_.GetIPProperties()
    [ordered]@{type=$_.NetworkInterfaceType.ToString(); state=$_.OperationalStatus.ToString();nonLoop=@($props.UnicastAddresses | Where-Object {![Net.IPAddress]::IsLoopback($_.Address)}).Count; gateways=$props.GatewayAddresses.Count; dns=$props.DnsAddresses.Count}
  })
  $r.step='routes'
  $r.routes=@(Get-NetRoute -PolicyStore ActiveStore | ForEach-Object { [ordered]@{family=$_.AddressFamily.ToString();loop=($_.InterfaceIndex -eq 1);local=($_.NextHop -in '0.0.0.0','::');prefix=if ($_.DestinationPrefix -match '^(127\.|::1/128$|224\.0\.0\.0/4$|255\.255\.255\.255/32$|ff00::/8$)') {$_.DestinationPrefix} else {'other'}} })
  $r.step='proxy'
  $r.proxyVars=@(Get-ChildItem Env: | Where-Object Name -match '^(http|https|all)_proxy$').Count
  $r.proxyUser=([int](Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue).ProxyEnable -ne 0) -or [bool](Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue).AutoConfigURL
  $wh=(& netsh.exe winhttp show proxy | Out-String); $r.winhttpDirect=($LASTEXITCODE -eq 0 -and $wh -match 'Direct access|\u76f4\u63a5\u8bbf\u95ee|\u76f4\u63a5\u5b58\u53d6')
  $r.forwarding=@(Get-NetIPInterface | Where-Object {$_.Forwarding -eq 'Enabled'}).Count
  $r.step='boundary'; Save-Result 'network'
  if (!$r.net.Count -or !$r.routes.Count -or @($r.net | Where-Object {$_.type -ne 'Loopback' -or $_.nonLoop -or $_.gateways -or $_.dns}).Count -or @($r.routes | Where-Object {!$_.loop -or !$_.local -or $_.prefix -eq 'other'}).Count -or $r.proxyVars -or $r.proxyUser -or !$r.winhttpDirect -or $r.forwarding) {throw 'isolation'}
  $r.step='readonly'
  $r.writeDenied=$false
  try {[IO.File]::WriteAllText("$inbox\must-not-exist.txt",'test')} catch { $r.writeDenied=$_.Exception.GetBaseException() -is [UnauthorizedAccessException]; $r.writeError=$_.Exception.GetBaseException().HResult }
  if (!$r.writeDenied) {throw 'unexpected write result'}
  $r.step='tcp'
  $r.ipv4=Echo-Local ([Net.IPAddress]::Loopback); $r.ipv6=Echo-Local ([Net.IPAddress]::IPv6Loopback)
  $r.step='copy'
  $local=Join-Path $env:TEMP 'wsb-probe.bin'
  $watch=[Diagnostics.Stopwatch]::StartNew(); [IO.File]::Copy("$inbox\payload.bin",$local); $watch.Stop(); $r.readMs=$watch.ElapsedMilliseconds
  $r.bytes=(Get-Item -LiteralPath $local).Length; $r.sha=(Get-FileHash -LiteralPath $local -Algorithm SHA256).Hash
  $watch.Restart(); [IO.File]::Copy($local,"$out\echo.bin"); $watch.Stop(); $r.writeMs=$watch.ElapsedMilliseconds
  $r.step='done'; $r.ok=$r.ipv4 -and $r.ipv6 -and $r.writeDenied -and ($r.bytes -eq 33554432)
} catch { $r.errorType=$_.Exception.GetBaseException().GetType().Name; $r.line=$_.InvocationInfo.ScriptLineNumber; $r.code=$_.Exception.GetBaseException().HResult }
finally {
  $r.ended=[DateTime]::UtcNow.ToString('o'); Save-Result 'result'
  if ($env:USERNAME -eq 'WDAGUtilityAccount' -and $env:USERPROFILE -like 'USER_HOME -and $r.id -match '^[a-f0-9]{32}$' -and (Test-Path -LiteralPath 'C:\WSBOutput\result.json')) { & "$env:windir\System32\shutdown.exe" /s /t 0 }
}
