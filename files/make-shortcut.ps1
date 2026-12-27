# Puts "AI chats (PC Bridge)" on the Desktop. It opens Edge with the extension already
# loaded, in a profile of its own, so nobody needs Developer mode and the user's normal
# Edge stays as it is. Chrome ignores --load-extension, so this is Edge only.
param([string]$Desktop = [Environment]::GetFolderPath('Desktop'), [switch]$Test)
if ($Test) { exit 0 }  # install.bat uses this to see whether script files may run here
$ErrorActionPreference = 'Stop'
$test = Test-Path "$PSScriptRoot\config\test"
# "PC Bridge" on the Desktop: starts the bridge (if it isn't running) and opens the dashboard.
# After a restart this is the one thing to click, unless "Start with Windows" is on.
$ico = Join-Path $PSScriptRoot 'pcbridge.ico'
try {
    Add-Type -AssemblyName System.Drawing
    $png = [System.Drawing.Bitmap]::FromFile((Join-Path $PSScriptRoot 'extension\icon.png'))
    $small = New-Object System.Drawing.Bitmap $png, 64, 64
    $icon = [System.Drawing.Icon]::FromHandle($small.GetHicon())
    $out = [IO.File]::Create($ico); $icon.Save($out); $out.Close()
    $png.Dispose(); $small.Dispose()
} catch { $ico = $null }
$startName = if ($test) { 'PC Bridge (test).lnk' } else { 'PC Bridge.lnk' }
$start = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Desktop $startName))
$start.TargetPath = Join-Path $PSScriptRoot 'start.bat'
$start.WorkingDirectory = $PSScriptRoot
$start.WindowStyle = 7
$start.Description = 'Start PC Bridge and open its dashboard'
if ($ico) { $start.IconLocation = "$ico,0" }
$start.Save()
# Only for people whose own browser is Edge. Nobody else wants Edge to open.
Add-Type -Namespace PCBridge -Name Shell -MemberDefinition '[DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] public static extern int AssocQueryString(int flags, int what, string about, string verb, System.Text.StringBuilder text, ref int size);'
$size = 1024
$browser = New-Object System.Text.StringBuilder $size
[PCBridge.Shell]::AssocQueryString(0x1000, 2, 'https', 'open', $browser, [ref]$size) | Out-Null
if ("$browser" -notlike '*msedge.exe') { exit 0 }
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { Write-Host '      Microsoft Edge was not found, so no shortcut was made. See the README for Chrome.'; exit 1 }
$name = if (Test-Path "$PSScriptRoot\config\test") { 'AI chats (PC Bridge test).lnk' } else { 'AI chats (PC Bridge).lnk' }
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Desktop $name))
$link.TargetPath = $edge
$link.Arguments = "--user-data-dir=`"$PSScriptRoot\browser`" --load-extension=`"$PSScriptRoot\extension`" --no-first-run"
$link.Description = 'AI websites that can use this PC through PC Bridge'
$link.Save()
