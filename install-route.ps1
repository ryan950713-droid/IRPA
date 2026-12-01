# IRPA research market route installer (ASCII only; Windows PowerShell 5.1 compatible).
# Run from the IRPA project root.
$ErrorActionPreference = 'Stop'

$root = (Get-Location).Path
$index = Join-Path $root 'server\index.cjs'
$route = Join-Path $root 'server\researchMarketRoutes.cjs'
$daily = Join-Path $root 'server\researchDaily.cjs'

foreach ($path in @($index, $route, $daily)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw ('Required file not found: ' + $path)
    }
}

$code = [System.IO.File]::ReadAllText($index)
if ($code.Contains('researchMarketRoutes.cjs')) {
    Write-Host 'Route already registered. No changes needed.'
    exit 0
}

$matches = [regex]::Matches($code, '(?m)\bapp\s*\.\s*listen\s*\(')
if ($matches.Count -ne 1) {
    throw ('Expected exactly one app.listen(...) in server/index.cjs; found ' + $matches.Count + '. No changes made.')
}

$backup = $index + '.before-research-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.bak'
Copy-Item -LiteralPath $index -Destination $backup -ErrorAction Stop

$registration = 'app.use("/api/research/market", require("./researchMarketRoutes.cjs"));' + [Environment]::NewLine
$position = $matches[0].Index
$updated = $code.Insert($position, $registration)
[System.IO.File]::WriteAllText($index, $updated, (New-Object System.Text.UTF8Encoding($false)))

Write-Host ('Route registered: POST /api/research/market/daily')
Write-Host ('Backup saved: ' + $backup)
Write-Host 'Restart the Node backend to enable the route.'
