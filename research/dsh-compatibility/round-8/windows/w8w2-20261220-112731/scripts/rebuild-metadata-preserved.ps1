$ErrorActionPreference = 'Stop'
$run = 'WORKSPACE/dsh-plugin-hub\research\dsh-compatibility\round-8\windows\w8w2-20261220-112731'
$python = 'USER_HOME\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
$rows = @()
foreach ($short in @('dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage', 'dsh-verify-isolated')) {
  $name = "wingsky-1-$short-0.2.13.tgz"
  $a = Join-Path $run "artifacts\A\$name"
  $stage = Join-Path $run "artifacts\B\stage\$short\package"
  $manifest = Join-Path $stage 'package.json'
  $b = Join-Path $run "artifacts\B\$name"
  & $python (Join-Path $run 'scripts\repack-preserve-metadata.py') $a $manifest $b | Set-Content -LiteralPath (Join-Path $run "artifacts\B\$short-repack.json") -Encoding utf8
  if ($LASTEXITCODE -ne 0) { throw "REPACK_FAILED $short" }
  $row = [ordered]@{
    name = (tar -xOf $b package/package.json 2>$null | ConvertFrom-Json).name
    version = (tar -xOf $b package/package.json 2>$null | ConvertFrom-Json).version
    A = $a
    ASize = (Get-Item $a).Length
    ASha256 = (Get-FileHash $a -Algorithm SHA256).Hash
    B = $b
    BSize = (Get-Item $b).Length
    BSha256 = (Get-FileHash $b -Algorithm SHA256).Hash
    enginesDsh = (tar -xOf $b package/package.json 2>$null | ConvertFrom-Json).engines.dsh
    peerHash = [string]((tar -xOf $b package/package.json 2>$null | ConvertFrom-Json).peerDependencies | ConvertTo-Json -Depth 50 -Compress)
  }
  $rows += [pscustomobject]$row
  Write-Output ($row | ConvertTo-Json -Compress)
}
$all = 'wingsky-1-dsh-plugins-all-0.2.13.tgz'
Copy-Item -LiteralPath (Join-Path $run "artifacts\A\$all") -Destination (Join-Path $run "artifacts\B\$all") -Force
$rows += [pscustomobject]@{name='@wingsky-1/dsh-plugins-all';version='0.2.13';A=(Join-Path $run "artifacts\A\$all");ASha256=(Get-FileHash (Join-Path $run "artifacts\A\$all") -Algorithm SHA256).Hash;B=(Join-Path $run "artifacts\B\$all");BSha256=(Get-FileHash (Join-Path $run "artifacts\B\$all") -Algorithm SHA256).Hash;enginesDsh=$null;peerHash='';unchanged=$true}
$rows | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $run 'artifacts\AB-summary.json') -Encoding utf8
