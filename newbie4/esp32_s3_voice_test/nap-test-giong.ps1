param([string]$Port, [switch]$CompileOnly, [switch]$NativeUsb)
$ErrorActionPreference='Stop'
$voiceCli=Get-Command arduino-cli -ErrorAction SilentlyContinue
$voiceCliPath=if($voiceCli){$voiceCli.Source}else{'C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe'}
if(-not(Test-Path -LiteralPath $voiceCliPath)){throw 'Can Arduino IDE/arduino-cli.'}
if(-not $CompileOnly -and [string]::IsNullOrWhiteSpace($Port)){throw 'Chi ro -Port COMx cua S3, hoac -CompileOnly.'}
$voiceCdc=if($NativeUsb){'cdc'}else{'default'}
$voiceFqbn="esp32:esp32:esp32s3:FlashSize=16M,PSRAM=opi,PartitionScheme=app3M_fat9M_16MB,USBMode=hwcdc,CDCOnBoot=$voiceCdc,UploadSpeed=115200"
$voiceSketch=Join-Path $PSScriptRoot 'voice_test'
$voiceLibraries=Join-Path $PSScriptRoot 'libraries'
$voiceBuild=Join-Path $PSScriptRoot '..\.firmware-s3-voice-test-build'
& $voiceCliPath compile --fqbn $voiceFqbn --libraries $voiceLibraries --build-path $voiceBuild $voiceSketch
if($LASTEXITCODE -ne 0){throw 'Bien dich loi; chua nap.'}
if($CompileOnly){Write-Host 'BIEN DICH XONG, chua nap S3.';exit 0}
Write-Host "Dang nap ban TEST GIONG DOC vao $Port o 115200 baud."
& $voiceCliPath upload --port $Port --fqbn $voiceFqbn --input-dir $voiceBuild $voiceSketch
if($LASTEXITCODE -ne 0){throw 'Nap loi. Kiem tra COM/cap USB; thu giu BOOT, bam RESET, tha BOOT.'}
Write-Host 'DA NAP. Loa tu doc sau khoi dong. Serial Monitor 115200; gui 1 de doc lai.'
