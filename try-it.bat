@echo off
rem Installs a separate test copy, next to a bridge you already use. It has its own
rem folder (Documents\PCBridge-test), ports (8100 and 8101) and browser profile.
rem It never touches Tailscale, starting with Windows, or the Claude desktop app, so
rem only the browser extension part can be tried. To remove it, run uninstall.bat in
rem Documents\PCBridge-test.
setlocal
set "PCBRIDGE_TEST=1"
call "%~dp0install.bat" %*
