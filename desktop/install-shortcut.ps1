# Optional: puts a nice "Collider" icon on your desktop that runs the on/off switch.
# You do NOT need this - double-clicking Collider.cmd works on its own. This only
# gives the shortcut the Collider icon. It does NOT add anything to Windows startup.
#
# The shortcut runs Node on toggle.mjs in a normal window. There is no hidden
# window and no execution-policy bypass.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Output "Node.js is needed. Install it from nodejs.org, then run this again."; exit 1 }

$lnk   = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Collider.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath       = $node
$s.Arguments        = '"' + (Join-Path $here 'toggle.mjs') + '"'
$s.WorkingDirectory = $here
$s.IconLocation     = (Join-Path $here 'collider-on.ico') + ',0'
$s.Description       = 'Collider on/off switch. Double-click to turn Collider on or off.'
$s.Save()
Write-Output "Created $lnk"
