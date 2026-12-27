# PC Bridge: runs the bridge hidden, with an icon by the clock.
# install.bat copies this next to config\bridge.json, which holds the address and port.
param([string]$Root = $PSScriptRoot, [switch]$NoFunnel)
$ErrorActionPreference = 'Continue'
$log = Join-Path $Root 'bridge.log'
$serverLog = Join-Path $Root 'bridge-server.log'
$stopFlag = Join-Path $Root 'config\stop'
$ts = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'
function Log($m) { "$(Get-Date -Format s)  $m" | Out-File -Append -Encoding utf8 $log }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Fail($m) {
  Log "ERROR $m"
  [System.Windows.Forms.MessageBox]::Show($m, 'PC Bridge') | Out-Null
  exit 1
}

if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) { Move-Item $log "$log.old" -Force }

try { $cfg = Get-Content (Join-Path $Root 'config\bridge.json') -Raw -ErrorAction Stop | ConvertFrom-Json } catch { Fail 'config\bridge.json is missing or damaged. Run install.bat again.' }
$firstPort = [int]$cfg.port
$port = $firstPort
if (-not $cfg.funnel) { $NoFunnel = $true }  # extension only, no public address

# One copy at a time. A copy running as administrator refuses access to its mutex, which also means it is running.
try {
  $mutex = New-Object System.Threading.Mutex($false, "Global\PCBridgeTray_$($Root.ToLower() -replace '[^a-z0-9]', '_')") -ErrorAction Stop
  if (-not $mutex.WaitOne(0)) { exit }
} catch [System.Threading.AbandonedMutexException] { } catch { exit }

$py = Join-Path $Root 'tools\windows-mcp\Scripts\python.exe'
if (-not (Test-Path $py)) { Fail 'Python is missing. Run install.bat again.' }

Remove-Item $stopFlag, (Join-Path $Root 'config\dashboard-url.txt') -ErrorAction SilentlyContinue
$script:server = $null
$script:started = $null
$script:fails = 0
$script:retryAt = $null
$script:funnelOn = [bool]$NoFunnel
$script:funnelRetryAt = Get-Date

# How many seconds to wait before restarting a server that has died $fails times in a row.
# A run of 60 seconds or more resets $fails to 0. Return -1 to give up.
function Get-RestartDelay([int]$fails) {
  # TODO(human): replace the fixed delay with a restart policy
  return 15
}

function Open-Funnel {
  # Right after login Tailscale may not be ready yet, so the timer calls this until it works.
  $out = & $ts funnel --bg --yes "http://127.0.0.1:$port" 2>&1 | ForEach-Object { "$_" }
  $script:funnelOn = $LASTEXITCODE -eq 0
  $script:funnelRetryAt = (Get-Date).AddSeconds(15)
  if ($script:funnelOn) { Log 'public address on' } else { Log "public address failed, will retry: $($out -join ' ')" }
}

# A port that was free yesterday may be taken after a restart, so this looks every time.
# It tries to listen instead of asking who listens: Windows can also reserve ports (Hyper-V, WSL).
function Test-Port([int]$p) {
  $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
  $l.ExclusiveAddressUse = $true
  try { $l.Start(); $l.Stop(); $true } catch { $false }
}

function Find-Port {
  # The extension tries the same five, see PORTS in extension\background.js.
  foreach ($p in 0..4 | ForEach-Object { $firstPort + 10 * $_ }) { if ((Test-Port $p) -and (Test-Port ($p + 1))) { return $p } }
  return $null
}

function Start-Bridge {
  # A tray or gateway that was killed can leave these behind, holding the port.
  Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" | Where-Object { $_.ExecutablePath -like "$Root\*" -and ($_.CommandLine -like '*gateway.py*' -or $_.CommandLine -like '*windows_mcp*--stateless-http*') } | ForEach-Object { Log "stopping leftover pid=$($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  $found = Find-Port
  if (-not $found) {
    Log "no free port from $firstPort to $($firstPort + 41), will retry"
    $script:retryAt = (Get-Date).AddSeconds(15)
    Set-Status 'no free port, retrying'
    return
  }
  if ($found -ne $port) { $script:funnelOn = [bool]$NoFunnel }  # the public address must follow
  $script:port = $found
  Set-Content -LiteralPath (Join-Path $Root 'config\port.txt') -Value $port -Encoding ascii
  if (Test-Path $serverLog) { Move-Item $serverLog "$serverLog.old" -Force -ErrorAction SilentlyContinue }
  $script:server = Start-Process -FilePath $py -ArgumentList "`"$(Join-Path $PSScriptRoot 'gateway.py')`" `"$Root`" $port" -WindowStyle Hidden -PassThru -RedirectStandardError $serverLog
  $null = $script:server.Handle  # keeps ExitCode readable later
  $script:started = Get-Date
  $script:retryAt = $null
  Log "bridge started pid=$($script:server.Id) port=$port"
}

function Stop-Bridge {
  if (-not $NoFunnel) { & $ts funnel --https=443 off 2>&1 | Out-Null; $script:funnelOn = $false }
  if ($script:server -and -not $script:server.HasExited) { taskkill /pid $script:server.Id /t /f | Out-Null }
  $script:server = $null
  $script:retryAt = $null
  Log 'bridge stopped'
}

function Open-Dashboard {
  $file = Join-Path $Root 'config\dashboard-url.txt'
  if (Test-Path $file) { Start-Process (Get-Content $file -Raw).Trim() }
}

function Set-Status($text) {
  if ($status.Text -ne "PC Bridge: $text") { $status.Text = "PC Bridge: $text"; $icon.Text = $status.Text }
}

function Exit-Tray {
  Stop-Bridge
  Remove-Item $stopFlag -ErrorAction SilentlyContinue
  $icon.Visible = $false
  [System.Windows.Forms.Application]::Exit()
}

$icon = New-Object System.Windows.Forms.NotifyIcon
try { $icon.Icon = [System.Drawing.Icon]::FromHandle((New-Object System.Drawing.Bitmap (Join-Path $Root 'extension\icon-32.png')).GetHicon()) } catch { $icon.Icon = [System.Drawing.SystemIcons]::Shield }
$icon.Visible = $true
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$status = $menu.Items.Add('PC Bridge: starting'); $status.Enabled = $false
$menu.Items.Add('Open dashboard', $null, { Open-Dashboard }) | Out-Null
$menu.Items.Add('Copy address', $null, { [System.Windows.Forms.Clipboard]::SetText($cfg.url) }) | Out-Null
$menu.Items.Add('Open folder', $null, { Start-Process explorer.exe "`"$Root`"" }) | Out-Null
$menu.Items.Add('Restart bridge', $null, { Stop-Bridge; $script:fails = 0; $script:funnelOn = [bool]$NoFunnel; $script:funnelRetryAt = Get-Date; Start-Bridge }) | Out-Null
$menu.Items.Add('-') | Out-Null
$menu.Items.Add('Stop bridge (cut every AI off)', $null, { Exit-Tray }) | Out-Null
$icon.ContextMenuStrip = $menu
$icon.add_MouseClick({ if ($_.Button -eq 'Left') { $m = [System.Windows.Forms.NotifyIcon].GetMethod('ShowContextMenu', [Reflection.BindingFlags]'Instance,NonPublic'); $m.Invoke($icon, $null) } })

function Watch-Bridge {
  if (Test-Path $stopFlag) { Log 'stop.bat asked to stop'; Exit-Tray; return }
  if ($script:retryAt) {
    if ((Get-Date) -ge $script:retryAt) { Start-Bridge }
    return
  }
  if (-not $script:server) { return }
  if ($script:server.HasExited) {
    if (((Get-Date) - $script:started).TotalSeconds -ge 60) { $script:fails = 0 }
    $script:fails++
    $delay = Get-RestartDelay $script:fails
    Log "server exited with code $($script:server.ExitCode), failure $($script:fails) in a row"
    $script:server = $null
    if ($delay -lt 0) {
      Set-Status 'stopped after repeated crashes'
      $icon.ShowBalloonTip(5000, 'PC Bridge', 'It keeps crashing, so it was stopped. See bridge-server.log.', [System.Windows.Forms.ToolTipIcon]::Warning)
      return
    }
    $script:retryAt = (Get-Date).AddSeconds($delay)
    Set-Status 'crashed, restarting'
    return
  }
  if (-not $script:funnelOn -and (Get-Date) -ge $script:funnelRetryAt) { Open-Funnel }
  if ($script:funnelOn) { Set-Status 'running' } else { Set-Status 'waiting for Tailscale' }
}

Start-Bridge
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 2000
$timer.add_Tick({ Watch-Bridge })
$timer.Start()
[System.Windows.Forms.Application]::Run()
