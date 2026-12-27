@echo off
rem Takes this PC out of the Claude desktop app again.
"%~dp0tools\windows-mcp\Scripts\python.exe" "%~dp0desktop-app.py" remove
pause
