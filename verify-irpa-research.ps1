# ASCII-only, compatible with Windows PowerShell 5.1 and PowerShell 7.
# Run at IRPA project root while Express backend is running.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here
Write-Host 'IRPA shared research diagnostics' -ForegroundColor Cyan
$files = @('src/components/AdvancedPortfolioResearch.jsx','src/components/AnalysisWorkspace.jsx','src/components/SharedResearchControls.jsx','server/researchMarketRoutes.cjs','server/researchDaily.cjs')
foreach ($file in $files) {
  if (!(Test-Path $file)) { throw "MISSING: $file" }
  Write-Host "PRESENT: $file"
}
node --check server/researchMarketRoutes.cjs
if ($LASTEXITCODE -ne 0) { throw 'researchMarketRoutes syntax failed' }
node --check server/researchDaily.cjs
if ($LASTEXITCODE -ne 0) { throw 'researchDaily syntax failed' }
$symbols = @('2317.TW','2330.TW','0050.TW')
$start = '2024-01-01'
$end = '2026-09-30'
$body = @{ symbols=$symbols; startDate=$start; endDate=$end; baseCurrency='TWD' } | ConvertTo-Json -Depth 5
Write-Host 'Requesting shared daily data (Yahoo Finance2 / TWD)...'
$r = Invoke-RestMethod -Uri 'http://127.0.0.1:3001/api/research/market/daily' -Method Post -ContentType 'application/json' -Body $body
if ($r.success -ne $true) { throw 'API did not return success' }
if ($r.meta.baseCurrency -ne 'TWD') { throw 'Unexpected base currency' }
$reference = @($r.dailyBySym.($symbols[0]))
if ($reference.Count -lt 20) { throw 'Fewer than 20 common days' }
$dates = @($reference | ForEach-Object { $_.date })
if ($dates.Count -ne @($dates | Sort-Object -Unique).Count) { throw 'Duplicated daily dates' }
for ($i=1;$i -lt $dates.Count;$i++) { if ($dates[$i] -le $dates[$i-1]) { throw 'Unsorted dates' } }
foreach ($symbol in $symbols) {
  $series = @($r.dailyBySym.$symbol)
  if ($series.Count -ne $reference.Count) { throw "Date count mismatch: $symbol" }
  for ($i=0;$i -lt $series.Count;$i++) {
    if ($series[$i].date -ne $dates[$i]) { throw "Date mismatch: $symbol at $i" }
    $price = [double]$series[$i].price
    if ([double]::IsNaN($price) -or [double]::IsInfinity($price) -or $price -le 0) { throw "Bad price: $symbol at $i" }
  }
  Write-Host "PASS: $symbol / $($series.Count) days"
}
Write-Host "PASS: shared market API, matching dates, positive finite prices. $($r.meta.firstDate) to $($r.meta.lastDate)" -ForegroundColor Green
Write-Host "Source: $($r.meta.source)"
Write-Host 'NOTE: this checks consistency, not FX freshness, backtest math, or cross-tab browser behavior.'
