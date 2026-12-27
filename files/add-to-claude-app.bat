@echo off
rem Adds the tools to the Claude desktop app on this PC. That way does not use the
rem gateway or its modes: the app itself asks before each tool.
"%~dp0tools\windows-mcp\Scripts\python.exe" "%~dp0desktop-app.py" add Registry
pause
