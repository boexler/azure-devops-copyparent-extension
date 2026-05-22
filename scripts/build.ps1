Param(
    [switch]$SkipExtension
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

Write-Host "==> Copy Parent Fields – Build" -ForegroundColor Cyan

if (-not $SkipExtension) {
    Write-Host "Building extension..." -ForegroundColor Yellow
    Push-Location (Join-Path $root "extension")
    if (-not (Test-Path "node_modules")) { npm install }
    npm run build
    Pop-Location
}

Write-Host "Build abgeschlossen." -ForegroundColor Green
