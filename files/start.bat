@echo off
setlocal
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem Starts the bridge if it isn't running, then opens the dashboard.
rem An icon appears by the clock.
set "ROOT_DIR=%~dp0"
start "" /min "%PS%" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File "%~dp0bridge-tray.ps1"
echo Starting the bridge. The dashboard opens in your browser.
echo.
echo You can close this window. The bridge runs by itself, with an icon by the clock.
echo To stop it: the power button in the dashboard, the icon by the clock, or stop.bat.
"%PS%" -NoProfile -Command "$ProgressPreference = 'SilentlyContinue'; for ($i = 0; $i -lt 60; $i++) { Start-Sleep 1; try { $u = (Get-Content -Raw ($env:ROOT_DIR + 'config\dashboard-url.txt') -ErrorAction Stop).Trim(); Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 2 | Out-Null; Start-Process $u; exit 0 } catch {} }; exit 1"
if errorlevel 1 (
  echo The bridge did not start. Look at bridge.log and bridge-server.log in this folder.
  pause
)
