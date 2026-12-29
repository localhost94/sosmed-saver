param(
    [Parameter(Mandatory = $true)]
    [string]$ServerUrl,

    [Parameter(Mandatory = $true)]
    [string]$AdminToken,

    [string]$RuntimeVersion = "1.0.0"
)

$ErrorActionPreference = "Stop"

Write-Host "==> 1. Export bundle Expo untuk Android..."
npx expo export --platform android --output-dir dist --clear
if ($LASTEXITCODE -ne 0) { throw "expo export gagal" }

$zipPath = Join-Path $env:TEMP "sosmed-ota-$RuntimeVersion.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

Write-Host "==> 2. Kompres folder dist ke $zipPath..."
Compress-Archive -Path "dist\*" -DestinationPath $zipPath -Force

$endpoint = "$($ServerUrl.TrimEnd('/'))/ota/publish?runtimeVersion=$RuntimeVersion"
Write-Host "==> 3. Upload OTA ke $endpoint..."

$resp = Invoke-RestMethod `
    -Uri $endpoint `
    -Method Post `
    -Headers @{ Authorization = "Bearer $AdminToken" } `
    -InFile $zipPath `
    -ContentType "application/zip"

Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
Write-Host "==> OTA berhasil dipublikasikan:"
$resp | ConvertTo-Json -Depth 5
