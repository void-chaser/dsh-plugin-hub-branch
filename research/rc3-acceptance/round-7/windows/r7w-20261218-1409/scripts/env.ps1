param([string]$Slot = 'dev')
$script:R7Run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-7\windows\r7w-20261218-1409'
$script:R7Temp = Join-Path $script:R7Run ('temp\' + $Slot + '-tmp')
$script:R7Home = Join-Path $script:R7Run ('temp\' + $Slot + '-home')
$script:R7Agents = Join-Path $script:R7Run ('temp\' + $Slot + '-agents')
foreach ($d in $script:R7Temp, $script:R7Home, $script:R7Agents) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
$env:TEMP = $script:R7Temp; $env:TMP = $script:R7Temp; $env:TMPDIR = $script:R7Temp
$env:DSH_HOME = $script:R7Home
$env:DSH_AGENTS_HOME = $script:R7Agents
$env:DSH_TELEMETRY_DISABLED = '1'
$env:PATH = (Join-Path $script:R7Run 'scripts\shim') + ';' + $env:PATH
$env:npm_config_yes = 'true'
$env:R7_SLOT = $Slot
Write-Host "[env] slot=$Slot temp=$($env:TEMP) home=$($env:DSH_HOME) agents=$($env:DSH_AGENTS_HOME)"