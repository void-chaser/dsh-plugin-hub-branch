$ErrorActionPreference='Stop'
$run='WORKSPACE/dsh-plugin-hub\research\dsh-compatibility\round-8\windows\w8w2-20261220-112731'
$A=Join-Path $run 'artifacts\A'
$B=Join-Path $run 'artifacts\B'
$rows=@()
foreach($short in @('dsh-mcp-manager','dsh-notifier','dsh-provider-usage','dsh-verify-isolated')) {
  $name="wingsky-1-$short-0.2.13.tgz"
  $source=Join-Path $A $name
  $stageRoot=Join-Path $B "stage\$short"
  $stage=Join-Path $stageRoot 'package'
  New-Item -ItemType Directory -Path $stageRoot -Force|Out-Null
  tar -xzf $source -C $stageRoot
  if($LASTEXITCODE -ne 0){throw "EXTRACT_FAILED $name"}
  $pkgFile=Join-Path $stage 'package.json'
  $beforeText=[IO.File]::ReadAllText($pkgFile)
  $beforeManifest=ConvertFrom-Json -InputObject $beforeText
  if($beforeManifest.name -ne "@wingsky-1/$short" -or $beforeManifest.version -ne '0.2.13'){throw "IDENTITY_MISMATCH $short"}
  $beforeHash=(Get-FileHash -LiteralPath $pkgFile -Algorithm SHA256).Hash
  $hadEngines=($null -ne $beforeManifest.engines)
  $beforeEngines=$null
  if($hadEngines){$beforeEngines=$beforeManifest.engines|ConvertTo-Json -Depth 30 -Compress}
  if(!$hadEngines){$beforeManifest|Add-Member -NotePropertyName engines -NotePropertyValue ([pscustomobject]@{}) -Force}
  $beforeManifest.engines|Add-Member -NotePropertyName dsh -NotePropertyValue '0.3.0-rc.3 || 0.3.0-rc.4' -Force
  $afterText=$beforeManifest|ConvertTo-Json -Depth 100
  [IO.File]::WriteAllText($pkgFile,$afterText+"`n",[Text.UTF8Encoding]::new($false))
  $afterManifest=Get-Content $pkgFile -Raw|ConvertFrom-Json
  $afterPeers=$afterManifest.peerDependencies|ConvertTo-Json -Depth 50 -Compress
  $beforePeers=$beforeManifest.peerDependencies|ConvertTo-Json -Depth 50 -Compress
  if($afterPeers -ne $beforePeers){throw "PEERS_CHANGED $short"}
  if($afterManifest.engines.node -ne $beforeManifest.engines.node){throw "NODE_ENGINE_CHANGED $short"}
  if($afterManifest.engines.dsh -ne '0.3.0-rc.3 || 0.3.0-rc.4'){throw "RANGE_INVALID $short"}
  $manifestDiff=Join-Path $stageRoot 'manifest-diff.json'
  [ordered]@{sourcePackageJsonSha256=$beforeHash;originalEnginesJson=$beforeEngines;newEnginesDsh=$afterManifest.engines.dsh;peersUnchanged=($afterPeers -eq $beforePeers);originalNodeEngine=$beforeManifest.engines.node;newNodeEngine=$afterManifest.engines.node} | ConvertTo-Json | Set-Content -LiteralPath $manifestDiff -Encoding utf8
  $tgz=Join-Path $B $name
  $cwd=Get-Location
  $tarInput=Join-Path $stageRoot 'package'
  $tarRoot=Join-Path $stageRoot 'tarroot'
  New-Item -ItemType Directory -Path $tarRoot -Force|Out-Null
  $tarFiles=Get-ChildItem -LiteralPath $tarInput -Recurse -Force
  foreach($entry in $tarFiles){
    $relative=$entry.FullName.Substring($tarInput.Length).TrimStart('\\','/')
    $target=Join-Path (Join-Path $tarRoot 'package') $relative
    if($entry.PSIsContainer){New-Item -ItemType Directory -Path $target -Force|Out-Null}
    else{New-Item -ItemType Directory -Path (Split-Path $target -Parent) -Force|Out-Null;Copy-Item -LiteralPath $entry.FullName -Destination $target -Force}
  }
  $timestamp=[datetime]::new(1980,1,1,0,0,0,[DateTimeKind]::Utc)
  foreach($entry in Get-ChildItem -LiteralPath (Join-Path $tarRoot 'package') -Recurse -Force){$entry.LastWriteTimeUtc=$timestamp}
  (Get-Item -LiteralPath (Join-Path $tarRoot 'package')).LastWriteTimeUtc=$timestamp
  Set-Content -LiteralPath (Join-Path $tarRoot '.touch') -Value '' -Encoding ascii
  $cwd=Get-Location
  Set-Location $tarRoot
  tar --format=ustar --owner=0 --group=0 --numeric-owner --mtime='1980-01-01 00:00:00Z' -czf $tgz package
  $packExit=$LASTEXITCODE
  Set-Location $cwd
  Remove-Item -LiteralPath (Join-Path $tarRoot '.touch') -Force
  if($packExit -ne 0){throw "PACK_FAILED $short"}
  $packedText=tar -xOf $tgz package/package.json 2>$null
  $Bpkg=ConvertFrom-Json -InputObject ($packedText -join "`n")
  if($Bpkg.engines.dsh -ne '0.3.0-rc.3 || 0.3.0-rc.4' -or $Bpkg.peerDependencies.'@deepseek-ai/dsh-agent' -ne $afterManifest.peerDependencies.'@deepseek-ai/dsh-agent'){throw "PACK_MANIFEST_VERIFY_FAILED $short"}
  $Ahash=(Get-FileHash $source -Algorithm SHA256).Hash
  $Bhash=(Get-FileHash $tgz -Algorithm SHA256).Hash
  $rows +=[pscustomobject]@{package=$Bpkg.name;version=$Bpkg.version;Afile=$source;Asha256=$Ahash;Bfile=$tgz;Bsha256=$Bhash;Bsize=(Get-Item $tgz).Length;enginesDsh=$Bpkg.engines.dsh;peerCount=@($Bpkg.peerDependencies.PSObject.Properties|Where-Object{$_.Name -eq '@deepseek-ai/dsh' -or $_.Name.StartsWith('@deepseek-ai/dsh-')}).Count;peerAgent=$Bpkg.peerDependencies.'@deepseek-ai/dsh-agent';originalHadEngines=$hadEngines;originalNodeEngine=$beforeManifest.engines.node;peersUnchanged=($afterPeers -eq $beforePeers);packageJsonDiff=$manifestDiff}
  Write-Output "$($Bpkg.name) A=$Ahash B=$Bhash size=$((Get-Item $tgz).Length) engines=$($Bpkg.engines.dsh) node=$($Bpkg.engines.node) peerAgent=$($Bpkg.peerDependencies.'@deepseek-ai/dsh-agent')"
}
$all='wingsky-1-dsh-plugins-all-0.2.13.tgz'
Copy-Item (Join-Path $A $all) (Join-Path $B $all)
$allA=(Get-FileHash (Join-Path $A $all) -Algorithm SHA256).Hash
$allB=(Get-FileHash (Join-Path $B $all) -Algorithm SHA256).Hash
if($allA -ne $allB){throw 'PLUGINS_ALL_NOT_IDENTICAL'}
$rows+=[pscustomobject]@{package='@wingsky-1/dsh-plugins-all';version='0.2.13';Afile=(Join-Path $A $all);Asha256=$allA;Bfile=(Join-Path $B $all);Bsha256=$allB;Bsize=(Get-Item (Join-Path $B $all)).Length;enginesDsh='unchanged';peerAgent='unchanged';peersUnchanged=$true}
$rows|ConvertTo-Json -Depth 50|Set-Content -LiteralPath (Join-Path $B 'manifest-audit.json') -Encoding utf8
