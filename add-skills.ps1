# Copies the skills to every AI coding tool found on this PC, and makes ponytail and
# caveman load in every session by adding lines to each tool's own instructions file.
# Skills you already have are left alone. -Remove takes the lines and the added skills out again.
param([string]$UserFolder = $env:USERPROFILE, [switch]$Remove)
$ErrorActionPreference = 'Stop'

$tools = @(
  @{ name = 'Claude Code'; folder = '.claude'; notes = 'CLAUDE.md'; import = $true }
  @{ name = 'Codex'; folder = '.codex'; notes = 'AGENTS.md'; import = $false }
  @{ name = 'Gemini CLI'; folder = '.gemini'; notes = 'GEMINI.md'; import = $true }
  @{ name = 'Qwen Code'; folder = '.qwen'; notes = 'QWEN.md'; import = $true }
  @{ name = 'OpenCode'; folder = '.config\opencode'; notes = 'AGENTS.md'; import = $false }
)
$always = 'ponytail', 'caveman'
$begin = '<!-- pc-bridge skills: start -->'
$end = '<!-- pc-bridge skills: end -->'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$found = 0

foreach ($tool in $tools) {
  $home_ = Join-Path $UserFolder $tool.folder
  if (-not (Test-Path $home_)) { continue }
  $found++
  $notes = Join-Path $home_ $tool.notes
  $old = if (Test-Path $notes) { [IO.File]::ReadAllText($notes) } else { '' }
  # Take out what an earlier run added, so running again never adds it twice.
  $new = [regex]::Replace($old, "(\r?\n)*$([regex]::Escape($begin))[\s\S]*?$([regex]::Escape($end))\r?\n?", '')

  if ($Remove) {
    # Only folders this script made carry the marker.
    Get-ChildItem (Join-Path $home_ 'skills') -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path (Join-Path $_.FullName '.pc-bridge') } | Remove-Item -Recurse -Force
  } else {
    foreach ($skill in Get-ChildItem (Join-Path $PSScriptRoot 'skills') -Directory) {
      $target = Join-Path $home_ "skills\$($skill.Name)"
      if (-not (Test-Path $target)) {
        New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
        Copy-Item $skill.FullName $target -Recurse
        New-Item -ItemType File (Join-Path $target '.pc-bridge') | Out-Null
      }
    }
    $lines = foreach ($s in $always) {
      $file = (Join-Path $home_ "skills\$s\SKILL.md") -replace '\\', '/'
      if ($tool.import) { "@./skills/$s/SKILL.md" } else { "At the start of every session, read $file and follow it." }
    }
    $new = $new.TrimEnd() + "`r`n`r`n" + (@($begin) + $lines + $end -join "`r`n") + "`r`n"
    $new = $new.TrimStart()
  }

  if ($new -ne $old) {
    if ($old -and -not (Test-Path "$notes.before-pc-bridge")) { Copy-Item $notes "$notes.before-pc-bridge" }
    [IO.File]::WriteAllText($notes, $new, $utf8)
  }
  Write-Host "$($tool.name): $(if ($Remove) { 'skills removed,' } else { 'skills added,' }) $notes"
}
if (-not $found) { Write-Host 'No AI coding tool found (Claude Code, Codex, Gemini CLI, Qwen Code, OpenCode). Nothing was changed.' }
