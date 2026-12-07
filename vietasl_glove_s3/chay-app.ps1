$ErrorActionPreference = 'Stop'
$app = Join-Path (Split-Path -Parent $PSScriptRoot) 'vietasl-web\vietasl-web'
if (-not (Test-Path -LiteralPath (Join-Path $app 'package.json'))) {
    throw 'Dat thu muc vietasl-web canh vietasl_glove_s3 trong do an.'
}
if (-not (Test-Path -LiteralPath (Join-Path $app 'node_modules'))) {
    throw 'Can npm install trong vietasl-web\vietasl-web truoc.'
}
$deviceConfig = Join-Path $PSScriptRoot 'device.local.h'
if (-not $env:GROQ_API_KEY -and (Test-Path -LiteralPath $deviceConfig)) {
    $configText = Get-Content -Raw -LiteralPath $deviceConfig
    if ($configText -match 'GROQ_API_KEY\s*\[\s*\]\s*=\s*"([^"]+)"') {
        $env:GROQ_API_KEY = $Matches[1]
    }
}
& npm.cmd --prefix $app run dev -- --strictPort
exit $LASTEXITCODE
