# Puts the "Collider" on/off switch on your desktop. It does NOT add anything to Windows startup.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$lnk  = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Collider.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath       = Join-Path $env:WINDIR 'System32\wscript.exe'
$s.Arguments        = '"' + (Join-Path $here 'toggle.vbs') + '"'
$s.WorkingDirectory = $here
$s.IconLocation     = (Join-Path $here 'collider-off.ico') + ',0'
$s.Description      = 'Collider is OFF. Double-click to turn it on.'
$s.Save()
Write-Output "Created $lnk"
