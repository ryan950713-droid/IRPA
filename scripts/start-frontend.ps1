$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$owner = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($owner) { Write-Host "Frontend port 5173 already listening (PID $($owner.OwningProcess))."; exit 0 }
Push-Location $root
try { & npm.cmd run dev; exit $LASTEXITCODE } finally { Pop-Location }
