param(
    [string]$Port,
    [switch]$CompileOnly,
    [switch]$NativeUsb,
    [ValidateRange(9600, 921600)][int]$UploadBaud = 115200,
    [switch]$NoStub
)
$ErrorActionPreference='Stop'
$nhCli=Get-Command arduino-cli -ErrorAction SilentlyContinue
$nhCliPath=if($nhCli){$nhCli.Source}else{'C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe'}
if(-not(Test-Path -LiteralPath $nhCliPath)){throw 'Can Arduino IDE/arduino-cli.'}
if(-not $CompileOnly -and [string]::IsNullOrWhiteSpace($Port)){throw 'Chi ro -Port COMx cua S3 hoac -CompileOnly.'}
$nhCdc=if($NativeUsb){'cdc'}else{'default'}
$nhFqbn="esp32:esp32:esp32s3:FlashSize=16M,PSRAM=opi,PartitionScheme=app3M_fat9M_16MB,USBMode=hwcdc,CDCOnBoot=$nhCdc,UploadSpeed=115200"
$nhSketch=Join-Path $PSScriptRoot 'ngoc_huyen'
$nhBuild=Join-Path $PSScriptRoot '..\.firmware-s3-ngoc-huyen-build'
$nhUploadArgs=@('upload', '--port', $Port, '--fqbn', $nhFqbn, '--input-dir', $nhBuild,
    '--upload-property', "upload.speed=$UploadBaud")
if($NoStub){
    # Keep the installed core's offsets and filenames; only disable the RAM stub
    # and compression for this invocation. Do not edit Arduino's platform.txt.
    $nhPlatform=Join-Path $env:LOCALAPPDATA 'Arduino15\packages\esp32\hardware\esp32\2.0.14\platform.txt'
    if(-not(Test-Path -LiteralPath $nhPlatform)){throw 'Can core esp32 2.0.14 de dung -NoStub.'}
    $nhRecipe=@(Get-Content -LiteralPath $nhPlatform | Where-Object { $_.StartsWith('tools.esptool_py.upload.pattern_args=') })
    if($nhRecipe.Count -ne 1){throw 'Khong doc duoc lenh nap cua core; chua nap.'}
    $nhPattern=$nhRecipe[0].Substring('tools.esptool_py.upload.pattern_args='.Length)
    if(-not $nhPattern.Contains('{upload.flags}') -or -not $nhPattern.Contains(' -z ')){
        throw 'Lenh nap core khong nhu du kien; chua nap.'
    }
    $nhPattern=$nhPattern.Replace(' -z ', ' --no-compress ')
    $nhUploadArgs+=@('--upload-property', 'upload.flags=--no-stub',
        '--upload-property', "tools.esptool_py.upload.pattern_args=$nhPattern")
}
$nhUploadArgs+=@($nhSketch)
& $nhCliPath compile --fqbn $nhFqbn --build-path $nhBuild $nhSketch
if($LASTEXITCODE -ne 0){throw 'Bien dich loi; chua nap.'}
if($CompileOnly){Write-Host 'BIEN DICH XONG; chua nap S3.';exit 0}
Write-Host "Dang nap TEST NGOC HUYEN vao $Port o $UploadBaud baud. Dong Serial Monitor truoc."
if($NoStub){Write-Host 'Che do ROM: bo qua stub, khong nen du lieu; nap se lau hon.'}
& $nhCliPath @nhUploadArgs
if($LASTEXITCODE -ne 0){throw 'Nap loi. Thu -UploadBaud 57600 -NoStub; BOOT/RESET, cap USB du lieu, rut ngoai vi khi da ngat nguon. Gui log tu Connecting den fatal error neu van loi.'}
Write-Host 'DA NAP. Serial Monitor 115200, Newline. Nhap van ban tieng Viet hoac /TEST roi Send.'
