# Lets the phones reach the game on this laptop, on any wifi or phone hotspot.
# start-game.bat runs this when it is needed. You can also run it yourself:
#   right-click it > Run with PowerShell
# What it changes (one time, needs your OK as administrator):
#   1. Adds a Windows Firewall rule "Deck Builder (phones)" that lets devices on the SAME wifi or hotspot
#      (and nothing from the internet) reach the game's port. It works even when Windows calls the
#      network "Public", which it does for every new phone hotspot.
#   2. Turns off any "block Node.js" rules that Windows made if Allow was not ticked when it asked before.
# To undo: Windows Security > Firewall & network protection > Advanced settings > Inbound Rules,
#   then delete "Deck Builder (phones)".
param([int]$Port = 8080, [switch]$Check)

$RuleName = 'Deck Builder (phones)'

if ($Check) {
  # Exit 0 when the rule is already there, 1 when it is missing.
  $rule = Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
  if ($rule) { exit 0 } else { exit 1 }
}

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  # Ask Windows for permission (the "Do you want to allow this app to make changes" box), then run again.
  try {
    $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru -ArgumentList @(
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Port', $Port)
    exit $p.ExitCode
  } catch {
    Write-Host ''
    Write-Host '  Nothing was changed (Windows asked for permission and it was not given).'
    exit 1
  }
}

try {
  Write-Host ''
  Write-Host '  Setting up the firewall so the phones can connect...'
  Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName $RuleName -Description 'Lets phones on the same wifi or hotspot play Deck Builder.' `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -RemoteAddress LocalSubnet `
    -Profile Private, Public | Out-Null
  Write-Host '  Added the rule "Deck Builder (phones)".'

  # Block rules always win over allow rules in Windows Firewall, so switch off the ones made for Node.js.
  $blocks = Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue |
    Where-Object { $_.Program -like '*\node.exe' } |
    Get-NetFirewallRule -ErrorAction SilentlyContinue |
    Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Block' -and $_.Enabled -eq 'True' }
  foreach ($b in @($blocks)) {
    if ($b) { $b | Disable-NetFirewallRule; Write-Host ('  Turned off a Windows rule that blocked Node.js: ' + $b.DisplayName) }
  }
  Write-Host '  Done. The phones can connect now.'
  Start-Sleep -Seconds 3
  exit 0
} catch {
  Write-Host ''
  Write-Host ('  Could not change the firewall: ' + $_.Exception.Message)
  Write-Host '  If another security app (Norton, McAfee, Avast...) runs the firewall, allow Node.js in that app.'
  Read-Host '  Press Enter to close'
  exit 1
}
