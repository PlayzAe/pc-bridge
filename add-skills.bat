@echo off
setlocal
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem Adds the skills folder to the AI coding tools on this PC. See add-skills.ps1.
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0add-skills.ps1"
if not "%~1"=="quiet" pause
