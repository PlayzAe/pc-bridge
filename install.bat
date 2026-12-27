@echo off
setlocal EnableExtensions
title PC Bridge - installer

rem ==========================================================================
rem  install.bat - lets AIs see and control this Windows PC, with your approval.
rem
rem  What it installs, all in Documents\PCBridge:
rem    1. uv 0.14.0, a Python tool manager. Zip from astral-sh's GitHub
rem       release, checked against its SHA-256 before use.
rem    2. Python 3.14, downloaded by uv. It stays apart from any Python you have.
rem    3. Windows-MCP 0.9.1 from PyPI. Open source, MIT, by CursorTouch. It
rem       takes the screenshots, clicks, types and runs commands.
rem    4. The gateway, dashboard, tray icon and browser extension from here.
rem    5. A Desktop shortcut that opens AI websites with the extension loaded.
rem  Windows-MCP also keeps a small settings folder at %USERPROFILE%\.windows-mcp.
rem  Everything else is set up in the dashboard, which opens at the end.
rem
rem  No AI model runs on this PC.
rem  Run it by double-clicking, as yourself. Do not "Run as administrator".
rem  It is safe to run again: finished steps are skipped, settings are kept.
rem ==========================================================================

rem ---- Settings. Change these here if you need to. ----------------------------
set "ROOT=%USERPROFILE%\Documents\PCBridge"
rem Installed before the project was renamed? Keep using that folder.
if exist "%USERPROFILE%\Documents\ClaudePC\config\" set "ROOT=%USERPROFILE%\Documents\ClaudePC"
rem To install somewhere else, set PCBRIDGE_DIR to the folder to put PCBridge in.
if defined PCBRIDGE_DIR set "ROOT=%PCBRIDGE_DIR%\PCBridge"

set "UV_VERSION=0.14.0"
set "UV_SHA256=4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f"
set "UV_URL=https://github.com/astral-sh/uv/releases/download/%UV_VERSION%/uv-x86_64-pc-windows-msvc.zip"
set "PY_VERSION=3.14"
set "MCP_VERSION=0.9.1"

rem The first port to try, and the next one. If they are taken when the bridge
rem starts, it tries 10 higher, up to four times.
set "PORT=8000"
rem try-it.bat sets this: a separate copy that shares nothing with a real install.
if not defined PCBRIDGE_TEST goto :not_test
set "PORT=8100"
set "ROOT=%USERPROFILE%\Documents\PCBridge-test"
if defined PCBRIDGE_DIR set "ROOT=%PCBRIDGE_DIR%\PCBridge-test"
:not_test
rem Windows-MCP tools no AI gets, whatever its mode. For a safer, less capable
rem setup add PowerShell (comma, no spaces: Registry,PowerShell).
set "EXCLUDE_TOOLS=Registry"

rem Full paths to Windows' own tools. Git, MSYS and others put different programs
rem with the same names on the PATH, and some fail on C:\ paths.
set "SYS=%SystemRoot%\System32"
set "PS=%SYS%\WindowsPowerShell\v1.0\powershell.exe"
set "UV_DIR=%ROOT%\uv"
set "UV_CACHE_DIR=%ROOT%\uv-cache"
set "UV_PYTHON_INSTALL_DIR=%ROOT%\python"
set "UV_PYTHON_BIN_DIR=%ROOT%\python-bin"
set "UV_TOOL_DIR=%ROOT%\tools"
set "UV_TOOL_BIN_DIR=%ROOT%\bin"
rem The gateway runs through Windows-MCP's own Python. The windows-mcp.exe shortcut
rem that uv makes failed on some PCs with "source code cannot contain null bytes".
set "MCP_PY=%UV_TOOL_DIR%\windows-mcp\Scripts\python.exe"

rem ---- Check this PC before changing anything. ---------------------------------
rem Opening install.bat inside the ZIP, without extracting it, ends here.
if not exist "%~dp0files\gateway.py" goto :fail_files
if not exist "%~dp0extension\manifest.json" goto :fail_files
if not exist "%~dp0skills\pc-guardrails\SKILL.md" goto :fail_files
if /i not "%PROCESSOR_ARCHITECTURE%"=="AMD64" goto :fail_arch
for %%T in (choice.exe icacls.exe xcopy.exe) do if not exist "%SYS%\%%T" goto :fail_tools
if not exist "%PS%" goto :fail_tools
rem Some work PCs switch PowerShell to a limited mode, or only run signed scripts.
"%PS%" -NoProfile -Command "if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage' -or $PSVersionTable.PSVersion -lt [version]'5.1') { exit 1 }"
if errorlevel 1 goto :fail_powershell
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\make-shortcut.ps1" -Test
if errorlevel 1 goto :fail_powershell

set /a "PORT2=PORT+1"
echo.
echo  PC Bridge installer
echo  ==================
echo  Everything goes into: %ROOT%
echo.
echo  What it does, in this order. Nothing happens until you agree below.
echo    1. Makes that folder. Only your Windows account can read its config folder.
echo    2. Downloads uv %UV_VERSION%, an open source Python installer, from
echo         %UV_URL%
echo       and only uses it if its SHA-256 is
echo         %UV_SHA256%
echo    3. uv downloads Python %PY_VERSION% from github.com/astral-sh/python-build-standalone
echo       into the folder. Any Python you already have is left alone.
echo    4. uv downloads Windows-MCP %MCP_VERSION% and the libraries it needs from pypi.org.
echo       Windows-MCP is the open source part that takes screenshots, clicks and types.
echo    5. Copies PC Bridge's own files from this folder. All plain text you can read.
echo    6. Puts a "PC Bridge" icon on your Desktop.
echo    7. Starts the bridge, hidden, with an icon by the clock. It listens on this PC
echo       only, 127.0.0.1 ports %PORT% and %PORT2%, so nothing on your network can reach it.
echo.
echo  It does NOT: ask for admin rights, edit the registry, install a service, open a
echo  firewall port, run anything at startup unless you say so, or send your data
echo  anywhere. Windows-MCP's own anonymous usage stats are switched off. The only
echo  internet traffic is the downloads above.
echo  To undo all of it, run uninstall.bat in the folder above.
echo.
echo  Once it runs, an AI you connect can see your screen, click, type, and read and
echo  save files. It asks you on this PC before it deletes something or runs an
echo  unfamiliar command. You can make it stricter for each AI in the dashboard.
echo.
rem ---- The terms. Nothing installs until the user agrees. ----------------------
rem install.bat /y /agree skips the questions, for scripted installs. /y alone is
rem refused: a silent install must still say, on purpose, that it accepts the terms.
set "YES="
set "AGREE="
for %%A in (%*) do (
  if /i "%%~A"=="/y" set "YES=1"
  if /i "%%~A"=="/agree" set "AGREE=1"
)
echo  TERMS. Read this, it matters. The full text is in TERMS.md next to this file.
echo  --------------------------------------------------------------------------
echo  1. PC Bridge drives AI chat websites such as ChatGPT, Gemini, Arena, Duck.ai,
echo     Perplexity and Meta AI through your browser, using YOUR account on them.
echo  2. Those sites' terms forbid or limit automated use. Using PC Bridge may break
echo     them, and a site can flag, limit or ban your account, free or paid.
echo  3. You are responsible for your own accounts, for what you ask an AI to do,
echo     and for what it then does on this PC. Use an account you can afford to lose.
echo  4. PC Bridge is free and open source, with no warranty. It is not made by,
echo     approved by or connected to OpenAI, Google, Meta, DuckDuckGo, Perplexity,
echo     Arena or any other AI company.
echo.
if defined YES if defined AGREE (
  echo  Accepted with /agree on the command line.
  goto :yes
)
if defined YES goto :need_agree
set "ANSWER="
set /p "ANSWER=  Type I agree and press Enter to install. Anything else stops: "
if /i not "%ANSWER%"=="I agree" goto :declined
:yes
echo.
set "BOOT=N"
set "PHONE=N"
if defined PCBRIDGE_TEST goto :asked
if defined YES goto :asked
echo  Two quick questions, then it installs by itself.
echo.
echo  1. Start PC Bridge every time Windows starts? Then the dashboard and the
echo     browser bar just work after a restart. You can change this later in
echo     the dashboard's Settings.
"%SYS%\choice.exe" /c YN /n /m "   Press Y for yes or N for no: "
if not errorlevel 2 set "BOOT=Y"
echo.
echo  2. Use it from your phone too (Claude, Mistral or Grok apps)? That needs a
echo     free Tailscale account and one Windows permission box for Tailscale's
echo     own installer. Most people only use AI websites on this PC: press N.
echo     You can do this later from the dashboard's Setup page.
"%SYS%\choice.exe" /c YN /n /m "   Press Y for yes or N for no: "
if not errorlevel 2 set "PHONE=Y"
echo.
:asked

rem ---- Stop a bridge that is already running, so its files can be replaced. ----
if exist "%ROOT%\config\bridge.json" if exist "%ROOT%\stop.bat" call "%ROOT%\stop.bat" quiet
:running_check
"%PS%" -NoProfile -Command "if (Get-CimInstance Win32_Process -Filter \"Name = 'python.exe'\" | Where-Object { $_.ExecutablePath -like ($env:ROOT + '\*') }) { exit 1 }; exit 0"
if not errorlevel 1 goto :not_running
echo  The bridge in that folder is still running. Click its icon by the clock
echo  and choose Stop bridge. If the Claude desktop app uses it, quit the app too.
"%SYS%\choice.exe" /c YN /n /m "Check again? Press Y for yes or N to stop: "
if errorlevel 2 goto :end
goto :running_check
:not_running

echo [1/5] Making %ROOT%
for %%D in ("%ROOT%" "%ROOT%\downloads" "%ROOT%\config" "%UV_DIR%" "%UV_CACHE_DIR%" "%UV_PYTHON_INSTALL_DIR%" "%UV_PYTHON_BIN_DIR%" "%UV_TOOL_DIR%" "%UV_TOOL_BIN_DIR%") do if not exist "%%~D\" mkdir "%%~D"
if not exist "%ROOT%\config\" goto :fail_folder
rem Only your Windows account may read config.
"%PS%" -NoProfile -Command "$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value; & ($env:SYS + '\icacls.exe') (Join-Path $env:ROOT 'config') /inheritance:r /grant:r ('*' + $me + ':(OI)(CI)F') | Out-Null; exit $LASTEXITCODE"
if errorlevel 1 goto :fail_folder

echo [2/5] uv %UV_VERSION% from %UV_URL%
call :find_uv
if defined UV_EXE goto :uv_ready
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\get-file.ps1" -Url "%UV_URL%" -Sha256 %UV_SHA256% -OfflineCopy "%~dp0offline\uv-x86_64-pc-windows-msvc.zip" -To "%UV_DIR%" -Zip "%ROOT%\downloads\uv.zip"
if errorlevel 2 goto :fail_hash
if errorlevel 1 goto :fail_download
call :find_uv
if not defined UV_EXE goto :fail_unzip
echo       SHA-256 checked: %UV_SHA256%
:uv_ready
"%UV_EXE%" --version
if not errorlevel 1 goto :uv_works
rem Half-written, for example because the PC lost power. Remove it so the next run starts clean.
rmdir /s /q "%UV_DIR%"
goto :fail_unzip
:uv_works

echo [3/5] Python %PY_VERSION%, about 25 MB, from github.com/astral-sh/python-build-standalone
echo       into %UV_PYTHON_INSTALL_DIR%
"%UV_EXE%" python install %PY_VERSION%
if errorlevel 1 goto :fail_python

echo [4/5] Windows-MCP %MCP_VERSION% and its libraries from pypi.org
echo       into %UV_TOOL_DIR%
"%UV_EXE%" tool install "windows-mcp==%MCP_VERSION%" --python %PY_VERSION%
if errorlevel 1 goto :fail_mcp
if not exist "%MCP_PY%" goto :fail_mcp
"%MCP_PY%" -m windows_mcp --help >nul 2>nul
if errorlevel 1 goto :fail_mcp

echo       Any "not on your PATH" warnings above are normal. PC Bridge runs its own Python by its full path.
rem The download cache is only needed while installing. It is about 290 MB.
"%UV_EXE%" cache clean >nul 2>nul
del "%ROOT%\downloads\uv.zip" 2>nul
echo [5/5] Copying PC Bridge's files into %ROOT%
copy /y "%~dp0files\*" "%ROOT%\" >nul || goto :fail_folder
copy /y "%~dp0skills\pc-guardrails\SKILL.md" "%ROOT%\guardrails.md" >nul || goto :fail_folder
copy /y "%~dp0add-skills.*" "%ROOT%\" >nul || goto :fail_folder
"%SYS%\xcopy.exe" /e /i /q /y "%~dp0extension" "%ROOT%\extension" >nul || goto :fail_folder
"%SYS%\xcopy.exe" /e /i /q /y "%~dp0skills" "%ROOT%\skills" >nul || goto :fail_folder
if defined PCBRIDGE_TEST type nul > "%ROOT%\config\test"
rem The extension's copy has to know the port.
"%PS%" -NoProfile -Command "$f = Join-Path $env:ROOT 'extension\background.js'; $t = [IO.File]::ReadAllText($f); $n = $t -replace 'const PORT = \d+;', ('const PORT = ' + ([int]$env:PORT + 1) + ';'); [IO.File]::WriteAllText($f, $n)"
if errorlevel 1 goto :fail_folder
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\make-shortcut.ps1"
rem Files from older versions. Their jobs moved to the dashboard.
del "%ROOT%\copy-token.bat" "%ROOT%\CONNECT-CLAUDE.txt" 2>nul
rem Keeps the web address if phone access was set up before.
"%PS%" -NoProfile -Command "$f = Join-Path $env:ROOT 'config\bridge.json'; $c = @{ port = [int]$env:PORT; url = 'http://127.0.0.1:' + $env:PORT + '/mcp'; funnel = $false; excludeTools = $env:EXCLUDE_TOOLS }; if (Test-Path $f) { $old = Get-Content -Raw $f | ConvertFrom-Json; if ($old.funnel) { $c.url = $old.url; $c.funnel = $true } }; $c | ConvertTo-Json | Set-Content -Encoding ascii -LiteralPath $f"
if errorlevel 1 goto :fail_folder

if /i not "%BOOT%"=="Y" goto :boot_done
"%PS%" -NoProfile -Command "$f = Join-Path ([Environment]::GetFolderPath('Startup')) 'Claude PC bridge.cmd'; $ps = $env:SystemRoot + '\System32\WindowsPowerShell\v1.0\powershell.exe'; $s = (Join-Path $env:ROOT 'bridge-tray.ps1').Replace('%%', '%%%%'); [IO.File]::WriteAllText($f, '@chcp 65001 >nul' + [char]13 + [char]10 + '@start \"\" /min \"' + $ps + '\" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File \"' + $s + '\"' + [char]13 + [char]10)"
echo       PC Bridge will start with Windows.
:boot_done
echo.
echo ==========================================================================
echo  Installed. The dashboard opens in your browser and takes you through the
echo  rest. This window then closes by itself.
echo.
echo  Next time, start it with the "PC Bridge" icon on your Desktop, or turn on
echo  "Start with Windows" in the dashboard's Settings.
echo ==========================================================================
call "%ROOT%\start.bat"
if /i not "%PHONE%"=="Y" goto :end
echo.
echo  Now phone access. Follow the steps in the window that opens.
start "PC Bridge - phone access" /d "%ROOT%" cmd.exe /c phone-access.bat
goto :end

:find_uv
set "UV_EXE="
for /f "delims=" %%F in ('dir /s /b "%UV_DIR%\uv.exe" 2^>nul') do set "UV_EXE=%%F"
exit /b 0

rem ---- Error messages. ---------------------------------------------------------
:declined
echo.
echo  You didn't type I agree, so nothing was installed and nothing changed.
echo  Run install.bat again if you change your mind.
pause
exit /b 1
:need_agree
echo  /y needs /agree too: install.bat /y /agree. It says you have read the terms
echo  above and in TERMS.md. Nothing was installed.
exit /b 2
:fail_files
echo ERROR: files are missing next to install.bat. If you opened it inside the ZIP,
echo close this, right-click the ZIP, choose Extract All, and run install.bat from
echo the extracted folder.
goto :fail
:fail_arch
echo ERROR: this is for 64-bit Intel or AMD Windows. This PC reports %PROCESSOR_ARCHITECTURE%.
goto :fail
:fail_tools
echo ERROR: a Windows tool this needs is missing (choice, icacls, xcopy or PowerShell).
echo A stripped-down Windows build may have removed it.
goto :fail
:fail_powershell
echo ERROR: this PC only allows limited PowerShell. That is usually a rule set by a
echo workplace or school. PC Bridge can't run here without its administrator.
goto :fail
:fail_folder
echo ERROR: could not write to %ROOT%. Free some space, check that your antivirus
echo or "Controlled folder access" isn't blocking it, and stop a running bridge.
goto :fail
:fail_download
echo ERROR: could not download uv from GitHub, in two different ways. Check the internet
echo connection, or try another network or without a VPN. You can also download
echo    %UV_URL%
echo on another PC and put it in a folder named offline next to install.bat.
goto :fail
:fail_hash
echo ERROR: the uv download does not match its published checksum, so it was not used.
echo Your network may be changing downloads. Try another one.
goto :fail
:fail_unzip
echo ERROR: could not unpack or run uv in %UV_DIR%. Your antivirus may have removed it.
goto :fail
:fail_python
echo ERROR: could not install Python %PY_VERSION%. Check the internet connection and your
echo antivirus.
goto :fail
:fail_mcp
echo ERROR: Windows-MCP %MCP_VERSION% did not install. The messages above say why.
goto :fail

:fail
echo.
echo Fix the problem above and run install.bat again. It carries on where it stopped.
pause
exit /b 1

:end
endlocal
exit /b 0
