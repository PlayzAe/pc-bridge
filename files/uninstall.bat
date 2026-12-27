@echo off
setlocal
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem Removes everything install.bat and add-skills.bat put on this PC.
set "ROOT=%~dp0"
echo This removes PC Bridge:
echo   - the bridge, its keys, its log and the browser profile with your AI logins
echo     in %ROOT%
echo   - the Desktop shortcut and starting with Windows
echo   - its entry in the Claude desktop app, and the skills it added to coding tools
if exist "%ROOT%config\test" echo This is the test copy. Your real bridge and its settings are not touched.
echo Nothing you or an AI made elsewhere on this PC is touched.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Remove all of it? Press Y for yes or N for no: "
if errorlevel 2 exit /b 0

call "%ROOT%stop.bat" quiet
if errorlevel 1 (
  pause
  exit /b 1
)
rem Close the shortcut's Edge windows, which keep files in the browser folder open.
"%PS%" -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name = 'msedge.exe'\" | Where-Object { $_.CommandLine -like ('*' + $env:ROOT + 'browser*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
rem A test copy shares nothing, so everything outside its folder but the shortcut stays.
if not exist "%ROOT%config\test" goto :shared
"%PS%" -NoProfile -Command "Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'AI chats (PC Bridge test).lnk'), (Join-Path ([Environment]::GetFolderPath('Desktop')) 'PC Bridge (test).lnk') -ErrorAction SilentlyContinue"
goto :files
:shared
"%ROOT%tools\windows-mcp\Scripts\python.exe" "%ROOT%desktop-app.py" remove
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%ROOT%add-skills.ps1" -Remove
"%PS%" -NoProfile -Command "Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'AI chats (PC Bridge).lnk'), (Join-Path ([Environment]::GetFolderPath('Desktop')) 'PC Bridge.lnk') -ErrorAction SilentlyContinue"
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Claude PC bridge.cmd" 2>nul

rem Older versions made these two, as administrator.
set "OLD="
schtasks /Query /TN "Claude PC bridge" >nul 2>nul && set "OLD=1"
netsh advfirewall firewall show rule name="Claude PC bridge - block remote" >nul 2>nul && set "OLD=1"
if not defined OLD goto :tailscale
echo Removing the old login task and firewall rule. Windows asks for permission.
> "%TEMP%\pcbridge-old.cmd" echo @schtasks /Delete /TN "Claude PC bridge" /F
>> "%TEMP%\pcbridge-old.cmd" echo @netsh advfirewall firewall delete rule name="Claude PC bridge - block remote"
"%PS%" -NoProfile -Command "Start-Process (Join-Path $env:TEMP 'pcbridge-old.cmd') -Verb RunAs -Wait"
del "%TEMP%\pcbridge-old.cmd"

:tailscale
if not exist "%ProgramFiles%\Tailscale\tailscale.exe" goto :mcp_settings
echo.
echo Remove Tailscale too? Say no if you use it for anything else.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Press Y for yes or N for no: "
if not errorlevel 2 winget uninstall --id Tailscale.Tailscale --exact

:mcp_settings
if not exist "%USERPROFILE%\.windows-mcp\" goto :files
echo.
echo Remove Windows-MCP's settings folder? Say no if you use Windows-MCP on its own.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Press Y for yes or N for no: "
if not errorlevel 2 rmdir /s /q "%USERPROFILE%\.windows-mcp"

:files
echo.
if exist "%ROOT%config\test" goto :delete
echo Last step, on the web: remove the connector from each AI you connected.
echo For Claude that is https://claude.ai/customize/connectors
pause
:delete
rem Only names install.bat made, so anything else in the folder is kept.
rem One line, because this file deletes itself.
cd /d "%TEMP%" & (for %%D in (uv uv-cache python python-bin tools bin config downloads extension skills browser __pycache__) do rmdir /s /q "%ROOT%%%D" 2>nul) & (for %%F in (bridge.log bridge.log.old bridge-server.log bridge-server.log.old activity.log activity.old.log CONNECT-CLAUDE.txt bridge-tray.ps1 bridge-tray.vbs start.bat phone-access.bat add-to-claude-app.bat stop.bat gateway.py usage.py get-file.ps1 dashboard.html ais.json guardrails.md desktop-app.py make-shortcut.ps1 pcbridge.ico add-skills.ps1 add-skills.bat remove-from-claude-app.bat) do del "%ROOT%%%F" 2>nul) & del "%ROOT%uninstall.bat" & rmdir "%ROOT%" 2>nul & if exist "%ROOT%" (echo Some files are left in "%ROOT%". Delete that folder if you don't need them. & pause) else (echo PC Bridge is gone. & pause)
