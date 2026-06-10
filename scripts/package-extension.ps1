Param(
    [string]$Version = "0.1.8"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

& (Join-Path $PSScriptRoot "build.ps1")

Push-Location (Join-Path $root "extension")

if (-not (Get-Command tfx -ErrorAction SilentlyContinue)) {
    Write-Host "tfx-cli nicht gefunden. Installiere mit: npm install -g tfx-cli" -ForegroundColor Red
    exit 1
}

npm run package

Pop-Location

$vsix = Get-ChildItem (Join-Path $root "extension\*.vsix") | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Write-Host "VSIX erstellt: $($vsix.FullName)" -ForegroundColor Green
