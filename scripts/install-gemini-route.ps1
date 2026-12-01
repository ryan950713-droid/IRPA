$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$entry = Join-Path $root 'server\index.cjs'
$route = Join-Path $root 'server\geminiRoutes.cjs'
if (-not (Test-Path $entry)) { throw 'Cannot find server/index.cjs' }
if (-not (Test-Path $route)) { throw 'Cannot find server/geminiRoutes.cjs' }
$content = [IO.File]::ReadAllText($entry)
if ($content.Contains('geminiRoutes.cjs')) { Write-Host 'Gemini route already registered'; exit 0 }
$pos = $content.IndexOf('app.listen(')
if ($pos -lt 0) { throw 'Cannot find app.listen(' }
$backup = $entry + '.before-gemini-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.bak'
Copy-Item $entry $backup
$line = 'app.use("/api/ai", require("./geminiRoutes.cjs"));' + [Environment]::NewLine
$content = $content.Insert($pos, $line)
[IO.File]::WriteAllText($entry, $content, [Text.UTF8Encoding]::new($false))
Write-Host 'Gemini route registered. Backup:' $backup
