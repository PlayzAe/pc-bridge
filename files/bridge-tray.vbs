' Only for login tasks made by older versions. New installs don't use VBScript, which Windows is phasing out.
folder = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File """ & folder & "\bridge-tray.ps1""", 0, False
