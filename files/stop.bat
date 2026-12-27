@echo off
setlocal
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem Cuts every AI off: closes the public address and stops the bridge.
rem The tray program watches for config\stop. That works even when it runs as
rem administrator, and stops it restarting the server.
set "ROOT=%~dp0"
type nul > "%ROOT%config\stop"
for /l %%I in (1,1,8) do if exist "%ROOT%config\stop" ping -n 2 127.0.0.1 >nul
if not exist "%ROOT%config\stop" goto :stopped

rem No tray answered. Close the address and stop anything it left behind.
del "%ROOT%config\stop"
rem Only if this copy uses it: the address may belong to another bridge or program.
"%PS%" -NoProfile -Command "if ((Get-Content -Raw ($env:ROOT + 'config\bridge.json') -ErrorAction SilentlyContinue | ConvertFrom-Json).funnel) { & (Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe') funnel --https=443 off | Out-Null }"
"%PS%" -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter \"Name = 'python.exe'\" | Where-Object { $_.ExecutablePath -like ($env:ROOT + '*') -and $_.CommandLine -match 'gateway.py|--stateless-http' }; $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep 1; $n = Get-Content ($env:ROOT + 'config\port.txt') -ErrorAction SilentlyContinue; if ($n -and $p -and (Get-NetTCPConnection -LocalPort $n -State Listen -ErrorAction SilentlyContinue)) { exit 1 }; exit 0"
if errorlevel 1 (
  echo WARNING: the bridge is still running.
  echo Right-click stop.bat and choose Run as administrator, or restart the PC.
  if not "%~1"=="quiet" pause
  exit /b 1
)
:stopped
echo No AI can reach this PC through the bridge now.
if not "%~1"=="quiet" pause
exit /b 0
