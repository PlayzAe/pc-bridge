@echo off
setlocal EnableExtensions
title PC Bridge - phone access
rem Gives this PC one HTTPS address, so AIs with connectors (Claude, Mistral, Grok)
rem can reach it from a phone or any browser. Installs Tailscale, a system app, and
rem uses its Funnel. "Set up phone access" in the dashboard opens this.
set "SYS=%SystemRoot%\System32"
set "PS=%SYS%\WindowsPowerShell\v1.0\powershell.exe"
set "ROOT=%~dp0"
set "TS_EXE=%ProgramFiles%\Tailscale\tailscale.exe"
rem Answers from PowerShell come back through a file: quoting them in "for /f" breaks
rem on some folder names.
set "ANSWER=%TEMP%\pcbridge-answer.txt"

set "PORT="
"%PS%" -NoProfile -Command "[int](Get-Content -Raw ($env:ROOT + 'config\bridge.json') | ConvertFrom-Json).port" > "%ANSWER%"
set /p PORT=<"%ANSWER%"
if not defined PORT (
  echo ERROR: config\bridge.json is missing. Run install.bat again.
  goto :fail
)

echo.
echo  This needs a free Tailscale account. You can sign in with Google, Microsoft
echo  or GitHub.
echo.
if exist "%TS_EXE%" goto :login
echo  Installing Tailscale. Windows will ask for permission: that is for Tailscale's own
echo  installer, which adds a network connection to this PC. PC Bridge itself never
echo  needs administrator rights.
where winget.exe >nul 2>nul || goto :by_hand
winget install --id Tailscale.Tailscale --exact --source winget
if exist "%TS_EXE%" goto :login
:by_hand
echo  Opening the Tailscale download page. Install it, then come back here.
start "" "https://tailscale.com/download/windows"
pause
if not exist "%TS_EXE%" goto :by_hand

:login
call :signed_in
if not errorlevel 1 goto :funnel
echo  Sign in to Tailscale. A sign-in link appears below. If it doesn't, use the
echo  Tailscale icon by the clock and choose Log in.
"%TS_EXE%" up
call :signed_in
if not errorlevel 1 goto :funnel
echo  Not connected yet. Finish signing in. If your account approves devices by hand,
echo  its owner must approve this PC at https://login.tailscale.com/admin/machines
echo  first. Then press a key.
pause
goto :login

:funnel
rem The address may already lead to another program. Ask before taking it over.
"%PS%" -NoProfile -Command "$first = [int](Get-Content -Raw ($env:ROOT + 'config\bridge.json') | ConvertFrom-Json).port; $mine = 0..4 | ForEach-Object { 'http://127.0.0.1:' + ($first + 10 * $_) }; $w = (& $env:TS_EXE serve status --json | Out-String | ConvertFrom-Json).Web; if ($w) { foreach ($site in $w.PSObject.Properties) { if ($site.Name -like '*:443') { foreach ($h in $site.Value.Handlers.PSObject.Properties) { if ($h.Value.Proxy -notin $mine) { Write-Host ('  Now used for: ' + $h.Name + ' ' + $h.Value.Proxy + $h.Value.Path + $h.Value.Text); $other = 1 } } } } }; if ($other) { exit 1 }; exit 0"
if not errorlevel 1 goto :turn_on
echo  This PC's Tailscale address already leads to the program above. Going on points
echo  it at PC Bridge instead, and that program loses it.
"%SYS%\choice.exe" /c YN /n /m "Go on? Press Y for yes or N for no: "
if errorlevel 2 exit /b 0
:turn_on
rem The first time, Tailscale prints a link to approve Funnel and HTTPS for your
rem account. Open it, approve, and the command carries on by itself.
echo  If a link appears below, open it and approve. Only the owner or an admin of the
echo  Tailscale account can.
"%TS_EXE%" funnel --bg http://127.0.0.1:%PORT%
if errorlevel 1 goto :fail_funnel
set "TS_NAME="
"%PS%" -NoProfile -Command "((& $env:TS_EXE status --json | Out-String | ConvertFrom-Json).Self.DNSName).TrimEnd('.')" > "%ANSWER%"
set /p TS_NAME=<"%ANSWER%"
del "%ANSWER%"
if not defined TS_NAME goto :fail_funnel
"%PS%" -NoProfile -Command "$f = $env:ROOT + 'config\bridge.json'; $c = Get-Content -Raw $f | ConvertFrom-Json; $c.url = 'https://' + $env:TS_NAME + '/mcp'; $c.funnel = $true; $c | ConvertTo-Json | Set-Content -Encoding ascii -LiteralPath $f"
if errorlevel 1 (
  echo ERROR: could not save the address in config\bridge.json.
  goto :fail
)

echo.
echo  Stop this PC going to sleep while it is plugged in? An AI can't reach a
echo  sleeping PC. The screen can still turn off.
"%SYS%\choice.exe" /c YN /n /m "Press Y for yes or N for no: "
if not errorlevel 2 "%SYS%\powercfg.exe" /change standby-timeout-ac 0
echo.
echo  Phone access is on. Restarting the bridge. The dashboard opens again.
call "%ROOT%stop.bat" quiet
call "%ROOT%start.bat"
exit /b 0

:signed_in
"%PS%" -NoProfile -Command "try { if ((& $env:TS_EXE status --json | Out-String | ConvertFrom-Json).BackendState -eq 'Running') { exit 0 } } catch {}; exit 1"
exit /b %errorlevel%

:fail_funnel
echo ERROR: Tailscale Funnel did not start. Open https://login.tailscale.com/admin/dns,
echo turn on MagicDNS and HTTPS, approve Funnel if asked, then try again.
:fail
pause
exit /b 1
