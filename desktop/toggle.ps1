# Collider desktop switch: turns Collider on or off in Brave on this laptop.
# ON  = a small background process answers on 127.0.0.1:27150 (Brave checks it).
# OFF = that process is stopped. Nothing starts with Windows, so Collider is off after a restart.
$ErrorActionPreference = 'Stop'
$here     = Split-Path -Parent $MyInvocation.MyCommand.Path
$stateDir = Join-Path $env:LOCALAPPDATA 'Collider'
$pidFile  = Join-Path $stateDir 'switch.pid'
$server   = Join-Path $here 'switch-server.mjs'
$lnkPath  = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Collider.lnk'
New-Item -ItemType Directory -Force -Path $stateDir | Out-Null

function Test-ColliderOn {
  try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:27150/status' -TimeoutSec 2; return ($r.on -eq $true -and $r.app -eq 'collider') }
  catch { return $false }
}

# Only ever stops our own switch process: a node.exe whose command line runs switch-server.mjs.
function Get-SwitchProcesses {
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like '*switch-server.mjs*' }
}

function Set-ShortcutIcon([bool]$on) {
  if (-not (Test-Path $lnkPath)) { return }
  $shell = New-Object -ComObject WScript.Shell
  $s = $shell.CreateShortcut($lnkPath)
  $s.IconLocation = (Join-Path $here ($(if ($on) { 'collider-on.ico' } else { 'collider-off.ico' }))) + ',0'
  $s.Description  = $(if ($on) { 'Collider is ON. Double-click to turn it off.' } else { 'Collider is OFF. Double-click to turn it on.' })
  $s.Save()
}

function Show-Toast([bool]$on) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $n = New-Object System.Windows.Forms.NotifyIcon
  $n.Icon = New-Object System.Drawing.Icon (Join-Path $here ($(if ($on) { 'collider-on.ico' } else { 'collider-off.ico' })))
  $n.Visible = $true
  if ($on) {
    $n.ShowBalloonTip(3000, 'Collider is ON', 'Press Alt+Shift+S on an article. Auto-summary can be switched in Collider settings.', 'Info')
  } else {
    $n.ShowBalloonTip(3000, 'Collider is OFF', 'Alt+Shift+S and auto-summary are paused.', 'Info')
  }
  Start-Sleep -Seconds 4
  $n.Dispose()
}

if (Test-ColliderOn) {
  Get-SwitchProcesses | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Remove-Item -Force -ErrorAction SilentlyContinue $pidFile
  Set-ShortcutIcon $false
  Show-Toast $false
} else {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show('Collider needs Node.js to run its switch. Install it from nodejs.org, then try again.', 'Collider') | Out-Null
    exit 1
  }
  $p = Start-Process -FilePath $node -ArgumentList "`"$server`"" -WindowStyle Hidden -PassThru
  Set-Content -Path $pidFile -Value $p.Id
  for ($i = 0; $i -lt 20 -and -not (Test-ColliderOn); $i++) { Start-Sleep -Milliseconds 150 }
  Set-ShortcutIcon $true
  Show-Toast $true
}
