$ErrorActionPreference='Continue'
$root=Split-Path -Parent $PSScriptRoot
Set-Location $root
Write-Host '=== IRPA FINAL QA ===' -ForegroundColor Cyan
$results=@()
function Run-Step($name, $cmd, $arguments) {
  Write-Host "`n[$name]" -ForegroundColor Cyan
  & $cmd @arguments
  $exit=$LASTEXITCODE
  $script:results += [pscustomobject]@{Step=$name;Result=$(if($exit -eq 0){'PASS'}else{'FAIL'});ExitCode=$exit}
}
foreach($p in @('server/index.cjs','server/rollingMarket.cjs','server/rollingRoutes.cjs','server/researchMarketRoutes.cjs','server/researchDaily.cjs')) {
  if(Test-Path $p){Run-Step "syntax $p" 'node' @('--check',$p)} else {Write-Host "WARN missing $p" -ForegroundColor Yellow}
}
foreach($t in @('tests/testRiskUtility.mjs','tests/testPersonalRolling.cjs')) {
  if(Test-Path $t){Run-Step "test $t" 'node' @($t)} else {Write-Host "WARN missing $t" -ForegroundColor Yellow}
}
Run-Step 'Vite production build' 'npm.cmd' @('run','build')
$ports=@(3001,5173)
foreach($port in $ports){
  $owner=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if($owner){
    $proc=Get-CimInstance Win32_Process -Filter "ProcessId = $($owner.OwningProcess)" -ErrorAction SilentlyContinue
    Write-Host "PORT $port : PID $($owner.OwningProcess) $($proc.CommandLine)"
  }else{Write-Host "PORT $port : NOT LISTENING" -ForegroundColor Yellow}
}
if(Test-Path 'tests/check-all-live.cjs') {Run-Step 'Live all-strategy and personal daily regression' 'node' @('tests/check-all-live.cjs')}
Write-Host "`n=== SUMMARY ===" -ForegroundColor Cyan
$results | Format-Table -AutoSize
$failed=@($results|Where-Object Result -eq 'FAIL').Count
if($failed){Write-Host "$failed step(s) failed; review log." -ForegroundColor Red; exit 1}
Write-Host 'All executed steps passed.' -ForegroundColor Green
