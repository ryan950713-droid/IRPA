$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$index = Join-Path $root 'server\index.cjs'
if (-not (Test-Path -LiteralPath $index)) {
  throw 'Cannot find server/index.cjs. Open PowerShell in IRPA project root.'
}
foreach ($relative in @('server\rollingEngine.cjs', 'server\rollingMarket.cjs', 'server\rollingRoutes.cjs')) {
  $path = Join-Path $root $relative
  if (-not (Test-Path -LiteralPath $path)) {
    throw "Missing required file: $relative"
  }
}
$src = [System.IO.File]::ReadAllText($index)
$mount = 'app.use("/api/rolling", require("./rollingRoutes.cjs"));'
if ($src.Contains('app.use("/api/rolling"')) {
  Write-Host 'Rolling API route already installed. No changes made.'
} else {
  $matches = [regex]::Matches($src, '(?m)^\s*app\.listen\s*\(')
  if ($matches.Count -ne 1) {
    throw "Expected exactly one app.listen() statement, found $($matches.Count). No changes made."
  }
  $backup = "$index.backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
  Copy-Item -LiteralPath $index -Destination $backup -ErrorAction Stop
  $insertAt = $matches[0].Index
  $newSource = $src.Insert($insertAt, $mount + "`r`n`r`n")
  try {
    [System.IO.File]::WriteAllText($index, $newSource, (New-Object System.Text.UTF8Encoding($false)))
    & node --check $index
    if ($LASTEXITCODE -ne 0) {
      throw 'Node syntax check failed.'
    }
    Write-Host "Backup saved: $backup"
    Write-Host 'PASS: Rolling API route installed and syntax check passed.'
  } catch {
    Copy-Item -LiteralPath $backup -Destination $index -Force
    throw "Install failed. Original index.cjs restored from backup. Details: $_"
  }
}
Write-Host 'Next: restart the existing IRPA backend task.'
