param([string]$Slot = 'build')
$script:R5Run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-5\r5-20261218-003247'
$script:R5Temp = Join-Path $script:R5Run ('temp\' + $Slot + '-tmp')
$script:R5Home = Join-Path $script:R5Run ('temp\' + $Slot + '-home')
$script:R5Agents = Join-Path $script:R5Run ('temp\' + $Slot + '-agents')
foreach ($d in $script:R5Temp, $script:R5Home, $script:R5Agents) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
$env:TEMP = $script:R5Temp; $env:TMP = $script:R5Temp; $env:TMPDIR = $script:R5Temp
$env:DSH_HOME = $script:R5Home
$env:DSH_AGENTS_HOME = $script:R5Agents
$env:DSH_TELEMETRY_DISABLED = '1'
$env:PATH = (Join-Path $script:R5Run 'scripts\shim') + ';' + $env:PATH
$env:npm_config_yes = 'true'
Write-Host "[env] slot=$Slot temp=$($env:TEMP) home=$($env:DSH_HOME) agents=$($env:DSH_AGENTS_HOME)"