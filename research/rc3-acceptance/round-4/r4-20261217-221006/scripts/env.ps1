param([string]$Slot = 'build')
$script:R4Run = 'WORKSPACE/dsh-plugin-hub\research\rc3-acceptance\round-4\r4-20261217-221006'
$script:R4Temp = Join-Path $script:R4Run ('temp\' + $Slot + '-tmp')
$script:R4Home = Join-Path $script:R4Run ('temp\' + $Slot + '-home')
$script:R4Agents = Join-Path $script:R4Run ('temp\' + $Slot + '-agents')
foreach ($d in $script:R4Temp, $script:R4Home, $script:R4Agents) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
$env:TEMP = $script:R4Temp; $env:TMP = $script:R4Temp; $env:TMPDIR = $script:R4Temp
$env:DSH_HOME = $script:R4Home
$env:DSH_AGENTS_HOME = $script:R4Agents
$env:DSH_TELEMETRY_DISABLED = '1'
$env:PATH = (Join-Path $script:R4Run 'scripts\shim') + ';' + $env:PATH
$env:npm_config_yes = 'true'
Write-Host "[env] slot=$Slot temp=$($env:TEMP) home=$($env:DSH_HOME) agents=$($env:DSH_AGENTS_HOME)"
