# Pure parameter-construction checks for the guest runtime-driver launch helper.
# Dot-sources only function definitions from probe-lib.ps1; never calls Start-Process,
# never reads host network state, and never creates the synthetic paths.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'guest\probe-lib.ps1')
$results = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$Name, [bool]$Pass, $Detail) {
  $results.Add([ordered]@{ name = $Name; pass = $Pass; detail = $Detail })
}
function Expected([string]$Value) {
  $trailing = 0
  for ($i = $Value.Length - 1; $i -ge 0 -and $Value[$i] -eq '\'; $i--) { $trailing++ }
  return '"' + $Value + ('\' * $trailing) + '"'
}

try {
  $base = 'C:\Program Files\R15 Fake Root\Work Dir\'
  $driver = Join-Path $base 'runtime-driver.mjs'
  $argsList = [ordered]@{
    NodePath = 'C:\Program Files\nodejs\node.exe'
    DriverPath = $driver
    SafetyPath = (Join-Path $base 'runtime-safety.mjs')
    ExtractRoot = (Join-Path $base 'extract with spaces\')
    RunWork = (Join-Path $base 'run work\')
    OutDir = (Join-Path $base 'out dir\')
    InboxDir = (Join-Path $base 'inbox dir\')
    RecheckScript = (Join-Path $base 'bootstrap.ps1')
    EdgePath = (Join-Path $base 'Edge App\msedge.exe')
  }
  $launch = New-WsbRuntimeDriverLaunch @argsList
  $expectedOrder = @($argsList.DriverPath, $argsList.ExtractRoot, $argsList.RunWork, $argsList.OutDir, $argsList.InboxDir, $argsList.RecheckScript, $argsList.EdgePath)
  $expectedArgs = ($expectedOrder | ForEach-Object { Expected $_ }) -join ' '
  Add-Check 'strictmode_spaced_trailing_backslash_paths_generate_exact_expected_arguments' ($launch.FileName -ceq $argsList.NodePath -and $launch.Arguments -ceq $expectedArgs -and $launch.WorkingDirectory -ceq $argsList.RunWork -and $launch.DriverPath -ceq $driver -and $launch.SafetyPath -ceq $argsList.SafetyPath -and $launch.SafetyResolvedPath -ceq $argsList.SafetyPath) ([ordered]@{ arguments = $launch.Arguments; expected = $expectedArgs; fileName = $launch.FileName; workingDirectory = $launch.WorkingDirectory })

  $emptyEdge = New-WsbRuntimeDriverLaunch @argsList -EdgePath ''
  $emptyArgs = ($expectedOrder[0..5] | ForEach-Object { Expected $_ }) -join ' '
  Add-Check 'empty_optional_edge_path_is_quoted_not_dropped' ($emptyEdge.Arguments -ceq ($emptyArgs + ' ""')) ($emptyEdge.Arguments)
  Add-Check 'argument_positions_follow_named_roles_driver_first_edge_last' ($launch.Arguments.StartsWith((Expected $driver) + ' ') -and $launch.Arguments.EndsWith(' ' + (Expected $argsList.EdgePath)) -and $launch.Arguments -ceq $expectedArgs) 'driver, extract, run, out, inbox, recheck, edge'

  $reversed = New-WsbRuntimeDriverLaunch -EdgePath $argsList.EdgePath -RecheckScript $argsList.RecheckScript -InboxDir $argsList.InboxDir -OutDir $argsList.OutDir -RunWork $argsList.RunWork -ExtractRoot $argsList.ExtractRoot -SafetyPath $argsList.SafetyPath -DriverPath $argsList.DriverPath -NodePath $argsList.NodePath
  Add-Check 'named_parameter_reverse_call_order_still_emits_fixed_argument_positions' ($reversed.Arguments -ceq $expectedArgs) $reversed.Arguments

  $badRaw = ConvertTo-WsbCommandLineArgument 'bad"quote'
  Add-Check 'forbidden_quote_must_be_rejected' $false $badRaw
} catch {
  if ($_.Exception.Message -eq 'argument-contains-forbidden-character') {
    Add-Check 'forbidden_quote_must_be_rejected' $true $_.Exception.Message
  } else {
    Add-Check 'unexpected_helper_exception' $false ([ordered]@{ message = $_.Exception.Message; line = $_.InvocationInfo.ScriptLineNumber })
  }
}

function Test-Rejected([string]$Name, [scriptblock]$Call, [string]$Pattern) {
  try { & $Call; Add-Check $Name $false 'accepted' }
  catch { Add-Check $Name ($_.Exception.Message -match $Pattern) $_.Exception.Message }
}
Test-Rejected 'empty_node_path_rejected' { New-WsbRuntimeDriverLaunch -NodePath '' -DriverPath 'C:\x\runtime-driver.mjs' -SafetyPath 'C:\x\runtime-safety.mjs' -ExtractRoot 'C:\x\e' -RunWork 'C:\x\r' -OutDir 'C:\x\o' -InboxDir 'C:\x\i' -RecheckScript 'C:\x\bootstrap.ps1' -EdgePath '' } 'runtime-launch-node-missing|Cannot bind argument'
Test-Rejected 'empty_driver_path_rejected' { New-WsbRuntimeDriverLaunch -NodePath 'C:\node.exe' -DriverPath '' -SafetyPath 'C:\x\runtime-safety.mjs' -ExtractRoot 'C:\x\e' -RunWork 'C:\x\r' -OutDir 'C:\x\o' -InboxDir 'C:\x\i' -RecheckScript 'C:\x\bootstrap.ps1' -EdgePath '' } 'driver-name-invalid|Cannot bind argument'
Test-Rejected 'other_module_cannot_be_used_as_driver' { New-WsbRuntimeDriverLaunch -NodePath 'C:\node.exe' -DriverPath 'C:\x\evil.mjs' -SafetyPath 'C:\x\runtime-safety.mjs' -ExtractRoot 'C:\x\e' -RunWork 'C:\x\r' -OutDir 'C:\x\o' -InboxDir 'C:\x\i' -RecheckScript 'C:\x\bootstrap.ps1' -EdgePath '' } 'runtime-launch-driver-name-invalid'
Test-Rejected 'traversal_driver_name_rejected' { New-WsbRuntimeDriverLaunch -NodePath 'C:\node.exe' -DriverPath 'C:\x\..\runtime-driver.mjs' -SafetyPath 'C:\x\runtime-safety.mjs' -ExtractRoot 'C:\x\e' -RunWork 'C:\x\r' -OutDir 'C:\x\o' -InboxDir 'C:\x\i' -RecheckScript 'C:\x\bootstrap.ps1' -EdgePath '' } 'runtime-launch-modules-not-colocated'
Test-Rejected 'safety_in_different_directory_rejected' { New-WsbRuntimeDriverLaunch -NodePath 'C:\node.exe' -DriverPath 'C:\x\a\runtime-driver.mjs' -SafetyPath 'C:\x\b\runtime-safety.mjs' -ExtractRoot 'C:\x\e' -RunWork 'C:\x\r' -OutDir 'C:\x\o' -InboxDir 'C:\x\i' -RecheckScript 'C:\x\bootstrap.ps1' -EdgePath '' } 'runtime-launch-modules-not-colocated'
Test-Rejected 'mismatched_safety_filename_rejected' { New-WsbRuntimeDriverLaunch -NodePath 'C:\node.exe' -DriverPath 'C:\x\runtime-driver.mjs' -SafetyPath 'C:\x\runtime-other.mjs' -ExtractRoot 'C:\x\e' -RunWork 'C:\x\r' -OutDir 'C:\x\o' -InboxDir 'C:\x\i' -RecheckScript 'C:\x\bootstrap.ps1' -EdgePath '' } 'runtime-launch-safety-name-invalid'
Test-Rejected 'newline_in_path_rejected' { ConvertTo-WsbCommandLineArgument "C:\x`ny" } 'argument-contains-forbidden-character'

$arr = @($results.ToArray())
$failed = @($arr | Where-Object { -not $_.pass }).Count
[ordered]@{ schema = 'r15tools41-sandbox-helper/1'; powershell = $PSVersionTable.PSVersion.ToString(); strictMode = 'Latest'; processesStarted = 0; filesWritten = 0; total = $arr.Count; failed = $failed; results = $arr } | ConvertTo-Json -Depth 12
if ($failed -ne 0) { exit 1 }
