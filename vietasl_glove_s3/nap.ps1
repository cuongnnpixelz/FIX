param(
    [string]$Port,
    [switch]$CompileOnly,
    [switch]$NativeUsb,
    [switch]$RomLoader
)

$ErrorActionPreference = 'Stop'
if (-not $CompileOnly -and -not $Port) { throw 'Use -Port COMx or -CompileOnly.' }
$cli = Get-Command arduino-cli -ErrorAction SilentlyContinue
$cliPath = if ($cli) { $cli.Source } else { 'C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe' }
if (-not (Test-Path -LiteralPath $cliPath)) { throw 'Install Arduino IDE or arduino-cli.' }

$cdc = if ($NativeUsb) { 'cdc' } else { 'default' }
$board = "esp32:esp32:esp32s3:FlashSize=16M,PSRAM=opi,PartitionScheme=app3M_fat9M_16MB,USBMode=hwcdc,CDCOnBoot=$cdc,UploadSpeed=115200"
$build = Join-Path $PSScriptRoot '.build'
& $cliPath compile --fqbn $board --build-path $build $PSScriptRoot
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($CompileOnly) { exit 0 }
$uploadOptions = @()
if ($RomLoader) { $uploadOptions = @('--upload-property', 'upload.flags=--no-stub') }
& $cliPath upload --port $Port --fqbn $board --input-dir $build @uploadOptions $PSScriptRoot
exit $LASTEXITCODE
