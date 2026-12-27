param([string]$Slot = 'gate')
$script:R6Run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-6\windows\r6w-20261218-1105'
$script:R6Temp = Join-Path $script:R6Run ('temp\' + $Slot + '-tmp')
$script:R6Home = Join-Path $script:R6Run ('temp\' + $Slot + '-home')
$script:R6Agents = Join-Path $script:R6Run ('temp\' + $Slot + '-agents')
foreach ($d in $script:R6Temp, $script:R6Home, $script:R6Agents) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
$env:TEMP = $script:R6Temp; $env:TMP = $script:R6Temp; $env:TMPDIR = $script:R6Temp
$env:DSH_HOME = $script:R6Home
$env:DSH_AGENTS_HOME = $script:R6Agents
$env:DSH_TELEMETRY_DISABLED = '1'
$env:PATH = (Join-Path $script:R6Run 'scripts\shim') + ';' + $env:PATH
$env:npm_config_yes = 'true'
$env:R6_SLOT = $Slot
Write-Host "[env] slot=$Slot temp=$($env:TEMP) home=$($env:DSH_HOME) agents=$($env:DSH_AGENTS_HOME)"
