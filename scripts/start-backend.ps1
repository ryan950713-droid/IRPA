$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$entry = Join-Path $root 'server\index.cjs'
if (-not (Test-Path $entry)) { throw "Missing server entry: $entry" }
$owner = Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($owner) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $($owner.OwningProcess)" -ErrorAction SilentlyContinue
  $cmd = [string]$proc.CommandLine
  Write-Host "Port 3001 already in use by PID $($owner.OwningProcess): $cmd"
  if ($cmd -match 'node' -and $cmd -match '(server[\\/]index\.cjs|index\.cjs)') {
    Write-Host 'IRPA backend is already listening. Do not start a duplicate.'
    exit 0
  }
  throw 'Port 3001 is owned by another process. Inspect it before stopping anything.'
}
Push-Location $root
try {
  Write-Host "Starting IRPA backend from: $root"
  & node $entry
  exit $LASTEXITCODE
} finally { Pop-Location }
