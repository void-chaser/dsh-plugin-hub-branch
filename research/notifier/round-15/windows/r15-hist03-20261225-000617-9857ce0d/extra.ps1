function Check47($phase,$rid){
 $r=Get-GuestIsolationSnapshot $phase $rid
 $ip=@(Get-NetIPAddress -PolicyStore ActiveStore -ErrorAction Stop)
 $r.dualStack=($ip.Count -eq 2 -and @($ip|Where-Object {$_.IPAddress -eq '127.0.0.1' -and $_.InterfaceIndex -eq $r.net[0].v4Index}).Count -eq 1 -and @($ip|Where-Object {$_.IPAddress -eq '::1' -and $_.InterfaceIndex -eq $r.net[0].v6Index}).Count -eq 1)
 $r.foreignDns=@($r.dns.systemRecords|Where-Object {$_.interfaceIndex -notin @($r.net[0].v4Index,$r.net[0].v6Index)}).Count
 $null=Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction Stop
 $r.ok=($r.ok -and $r.dualStack -and !$r.foreignDns -and !$r.dns.registryRecords.Count -and $r.net[0].state -eq 'Up' -and $r.routes.prefix -contains '127.0.0.1/32' -and $r.routes.prefix -contains '::1/128')
 if(!$r.ok){$r.dns.dotnetRecords=@();$r.dns.systemRecords=@();$r.dns.registryRecords=@()}
 return $r
}
