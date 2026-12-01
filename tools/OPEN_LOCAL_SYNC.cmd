@echo off
cd /d "%~dp0.."
start "" "http://127.0.0.1:4788"
node "%~dp0local-sync-ui.cjs"
pause
