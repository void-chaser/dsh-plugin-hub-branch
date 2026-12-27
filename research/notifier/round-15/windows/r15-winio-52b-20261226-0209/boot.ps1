$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$src='C:\WSBInput';$out='C:\WSBOutput';$root='C:\H47'
$rid='d42c9b85ba1149c9b0c8e41b619d989f'
$stage='identity';$utf=[Text.UTF8Encoding]::new($false)
function hash48($path){(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
function emit48($name,$obj){
 $p=Join-Path $out $name
 [IO.File]::WriteAllText($p+'.tmp',($obj|ConvertTo-Json -Depth 24 -Compress),$utf)
 [IO.File]::Move($p+'.tmp',$p)
}
if($env:USERNAME -ne 'WDAGUtilityAccount' -or $env:USERPROFILE -notlike 'USER_HOME -or [Security.Principal.WindowsIdentity]::GetCurrent().Name -notmatch '\\WDAGUtilityAccount$'){exit 9}
$fin=[ordered]@{runId=$rid;ok=$false;start=[DateTime]::UtcNow.ToString('o')}
try{
 $stage='mount'
 foreach($p in @($src,$out,"$src\control")){if(!(Test-Path -LiteralPath $p -PathType Container) -or ([IO.File]::GetAttributes($p) -band 1024)){throw 'boundary'}}
 if(@([IO.Directory]::GetFileSystemEntries($out)).Count -or [IO.Directory]::Exists($root)){throw 'used'}
 $stage='seal'
 if((hash48 "$src\seal.json") -ne 'e200e1a6b6407930bc2064f7eda9bdef3dbe9202c366c43a3d20d1e384b8ba1c'){throw 'seal'}
 $seal=[IO.File]::ReadAllText("$src\seal.json")|ConvertFrom-Json
 if($seal.runId -cne $rid -or $seal.challenge -cne '49cdf37232690c89d99fed47a3cc1c19d385857d15f286a0'){throw 'identity'}
 foreach($m in $seal.files){if((hash48 (Join-Path $src $m.name)) -cne $m.sha){throw 'payload'}}
 . ([scriptblock]::Create([IO.File]::ReadAllText("$src\isolation.ps1")))
 $stage='isolation'
 $iso=Check48 'ready' $rid
 $ready=[ordered]@{runId=$rid;challenge=$seal.challenge;seal=(hash48 "$src\seal.json");boot=(hash48 "$src\boot.ps1");iso=$iso}
 emit48 'ready.json' $ready
 if(!$iso.ok){throw 'isolation'}
 $stage='permit';$gate="$src\control\permit.json"
 while(![IO.File]::Exists($gate) -and [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -lt $seal.deadline){Start-Sleep -Milliseconds 300}
 if([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge $seal.deadline){throw 'deadline'}
 $go=[IO.File]::ReadAllText($gate)|ConvertFrom-Json
 if($go.runId -cne $rid -or $go.challenge -cne $seal.challenge -or $go.ready -cne (hash48 "$out\ready.json") -or $go.instance -notmatch '^[a-f0-9-]{32,38}$' -or $go.seal -cne $ready.seal){throw 'mismatch'}
 $fin.instance=$go.instance
 $stage='extract';[IO.Directory]::CreateDirectory($root)|Out-Null
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $zip=[IO.Compression.ZipFile]::OpenRead("$src\data.zip")
 $catalog=[IO.File]::ReadAllText("$src\catalog.json")|ConvertFrom-Json
 $table=@{};foreach($m in $catalog){$table.Add($m.path,$m)}
 try{
 foreach($e in $zip.Entries){
  $s=$e.FullName;$m=$table[$s]
  if(!$m -or $s -cne $m.path -or $s -match '(^/|[\\:]|//|(^|/)\.{1,2}(/|$))' -or $e.Length -ne $m.bytes -or (($e.ExternalAttributes -shr 16) -band 0xf000) -eq 0xa000){throw 'member'}
  $p=[IO.Path]::GetFullPath("$root\$s");if(!$p.StartsWith('C:\H47\')){throw 'path'}
  [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($p))|Out-Null
  [IO.Compression.ZipFileExtensions]::ExtractToFile($e,$p,$false)
  if(([IO.File]::GetAttributes($p) -band 1024) -or (hash48 $p) -cne $m.sha){throw 'digest'}
  $table.Remove($s)
 }
 }finally{$zip.Dispose()}
 if($table.Count -or [IO.Directory]::GetFiles($root,'*','AllDirectories').Length -ne $catalog.Count){throw 'missing'}
 $fin.checked=$catalog.Count
 $stage='preflight';$fin.pre=Check48 'pre' $rid;if(!$fin.pre.ok){throw 'pre'}
 $stage='driver'
 $psi=[Diagnostics.ProcessStartInfo]::new();$psi.UseShellExecute=$false;$psi.WorkingDirectory=$root
 $psi.FileName="$root\app\resources\runtime\primary-runtime\dependencies\node\bin\node.exe";$psi.Arguments='C:\H47\case.mjs';$psi.EnvironmentVariables.Clear()
 foreach($k in @('SystemRoot','windir','SystemDrive','ComSpec','PATHEXT','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS','ProgramFiles','ProgramFiles(x86)','ProgramData')){$psi.EnvironmentVariables[$k]=[Environment]::GetEnvironmentVariable($k)}
 $psi.EnvironmentVariables['PATH']="C:\Windows\System32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0;"+[IO.Path]::GetDirectoryName($psi.FileName)
 foreach($k in @('TEMP','TMP','USERPROFILE','HOME','LOCALAPPDATA','APPDATA','DSH_HOME','DSH_AGENTS_HOME','PNPM_HOME','XDG_CACHE_HOME','XDG_CONFIG_HOME','XDG_DATA_HOME')){
  $d="$root\$k";[IO.Directory]::CreateDirectory($d)|Out-Null;$psi.EnvironmentVariables[$k]=$d
 }
 $psi.EnvironmentVariables['HIST_ID']=$rid;$psi.EnvironmentVariables['INSTANCE48']=$go.instance
 $proc=[Diagnostics.Process]::Start($psi);$fin.pid=$proc.Id
 if(!$proc.WaitForExit(900000)){throw 'timeout'}
 $fin.driverExit=$proc.ExitCode;$fin.ok=($proc.ExitCode -eq 0);$stage='complete'
}catch{$fin.failure=$_.Exception.GetBaseException().GetType().Name;$fin.line=$_.InvocationInfo.ScriptLineNumber}
finally{
 $fin.stage=$stage
 if($fin.instance){try{$fin.post=Check48 'post' $rid}catch{$fin.post=$null}}
 $fin.files=@();foreach($p in [IO.Directory]::GetFiles($out)){$fin.files+=@{name=[IO.Path]::GetFileName($p);sha=(hash48 $p);bytes=([IO.FileInfo]$p).Length}}
 $ledger=@($fin.files|ForEach-Object {$_.sha+' *'+$_.name})
 [IO.File]::WriteAllLines("$out\SHA256SUMS.txt",[string[]]$ledger,$utf)
 $fin.ledger=hash48 "$out\SHA256SUMS.txt"
 $fin.end=[DateTime]::UtcNow.ToString('o');emit48 'finish.json' $fin
}
