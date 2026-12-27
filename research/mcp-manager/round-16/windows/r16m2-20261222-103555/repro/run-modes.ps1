$ErrorActionPreference = 'Stop'
$batch = Split-Path -Parent $PSScriptRoot
$node = 'D:\Apps\NodeJS\node.exe'
$script = Join-Path $PSScriptRoot 'r16m2-import-contract.mjs'
$evidence = Join-Path $batch 'evidence'
$out = Join-Path $batch 'out'
$safeCwd = Join-Path $out 'safe-process-cwd'
$fixtures = Join-Path $PSScriptRoot 'fixtures.json'
$workspace = [System.IO.Path]::GetFullPath((Join-Path $batch '..\..\..\..\..'))
$lib = Join-Path $workspace 'worktrees\r16-mcp-import\packages\dsh-mcp-manager\lib\index.js'
$allowReadArgs = @($script, $fixtures, $lib) | ForEach-Object { "--allow-fs-read=$_" }
$allowReadArgs = $allowReadArgs -join ' '
foreach ($dir in @($safeCwd, (Join-Path $out 'tmp'), (Join-Path $out 'home'), (Join-Path $out 'dsh-home'))) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
}
$systemRoot = $env:SystemRoot
$exit = [ordered]@{}
foreach ($mode in @('current', 'target')) {
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $node
  $psi.Arguments = "--permission $allowReadArgs `"$script`" --mode $mode"
  $psi.WorkingDirectory = $safeCwd
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
  $psi.Environment.Clear()
  $psi.Environment['SystemRoot'] = $systemRoot
  $psi.Environment['WINDIR'] = $systemRoot
  $psi.Environment['TEMP'] = Join-Path $out 'tmp'
  $psi.Environment['TMP'] = Join-Path $out 'tmp'
  $psi.Environment['HOME'] = Join-Path $out 'home'
  $psi.Environment['USERPROFILE'] = Join-Path $out 'home'
  $psi.Environment['DSH_HOME'] = Join-Path $out 'dsh-home'
  $p = [System.Diagnostics.Process]::Start($psi)
  $stdoutTask = $p.StandardOutput.ReadToEndAsync()
  $stderrTask = $p.StandardError.ReadToEndAsync()
  $p.WaitForExit()
  $stdout = $stdoutTask.GetAwaiter().GetResult()
  $stderr = $stderrTask.GetAwaiter().GetResult()
  [System.IO.File]::WriteAllText((Join-Path $evidence "$mode.stdout.json"), $stdout, [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText((Join-Path $evidence "$mode.stderr.txt"), $stderr, [System.Text.UTF8Encoding]::new($false))
  $exit[$mode] = $p.ExitCode
}
$summary = [ordered]@{ schema = 'r16-m2-runner-exit-v1'; node = $node; modes = $exit }
[System.IO.File]::WriteAllText((Join-Path $evidence 'exit-codes.json'), ($summary | ConvertTo-Json -Depth 4) + "`n", [System.Text.UTF8Encoding]::new($false))
$summary | ConvertTo-Json -Depth 4
