# Downloads and unpacks the uv zip when Windows' own curl or tar is missing or fails,
# which happens on stripped-down Windows builds. Tries, in order: a copy the user put
# next to install.bat, curl, then PowerShell. The checksum is checked whichever worked.
param([string]$Url, [string]$Sha256, [string]$OfflineCopy, [string]$To, [string]$Zip)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'  # the progress bar makes 5.1 downloads many times slower
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$curl = "$env:SystemRoot\System32\curl.exe"
$wrong = $false

$ways = @(
  @{ name = 'the copy next to install.bat'; run = { if (-not (Test-Path $OfflineCopy)) { throw 'not there' }; Copy-Item $OfflineCopy $Zip -Force } }
  @{ name = 'curl'; run = { & $curl -sSL --fail --retry 3 --connect-timeout 15 -o $Zip $Url; if ($LASTEXITCODE) { throw "curl error $LASTEXITCODE" } } }
  @{ name = 'PowerShell'; run = { Invoke-WebRequest -UseBasicParsing $Url -OutFile $Zip -TimeoutSec 120 } }
)
foreach ($way in $ways) {
  try {
    & $way.run
    $sha = [Security.Cryptography.SHA256]::Create()
    $got = -join ($sha.ComputeHash([IO.File]::ReadAllBytes($Zip)) | ForEach-Object { $_.ToString('x2') })
    if ($got -ne $Sha256) { $wrong = $true; Remove-Item $Zip; throw 'the checksum does not match' }
    # .NET instead of tar or Expand-Archive: always there, whatever was stripped out.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path $To) { Remove-Item $To -Recurse -Force }
    [IO.Compression.ZipFile]::ExtractToDirectory($Zip, $To)
    Write-Host "      Got it with $($way.name)."
    exit 0
  } catch { if ("$_" -ne 'not there') { Write-Host "      $($way.name) didn't work: $_" } }
}
exit $(if ($wrong) { 2 } else { 1 })
