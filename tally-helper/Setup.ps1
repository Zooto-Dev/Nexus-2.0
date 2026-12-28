# Nexus 2.0 — Tally Helper setup (run once on the Tally computer, right-click › Run with PowerShell)
# Asks for the helper key (made by the Super Admin in Nexus › Accounts › Tally Sync › Make helper key), keeps it in
# config.json readable only by this Windows user, and starts the helper with Windows (Startup folder, no admin needed).
$ErrorActionPreference = 'Stop'
# any error: show it and wait, so the window does not just close
trap { Write-Host ''; Write-Host ('  ERROR: ' + $_.Exception.Message) -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host ''
Write-Host '  Nexus 2.0 — Tally Helper setup' -ForegroundColor Cyan
Write-Host ''
$sec = Read-Host '  Paste the helper key from Nexus (it is not shown while you paste)' -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)).Trim()
if ($key -notmatch '^nxth_[0-9a-f]{64}$') { Write-Host '  That is not a Nexus helper key (it starts with nxth_).' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
$tally = Read-Host '  Tally address [press Enter for http://localhost:9000]'; if (-not $tally) { $tally = 'http://localhost:9000' }
# files downloaded from the browser are marked as from the internet: clear that so Windows lets them run
Get-ChildItem -Path $Here -Filter *.ps1 | Unblock-File
$pdf = Join-Path $Here 'pdf'
$cfg = [ordered]@{ api = 'https://nvpdncpvqwcalibpttdx.supabase.co/functions/v1/nx-tally'; key = $key; tally = $tally; pdf_folder = $pdf }
$cfgFile = Join-Path $Here 'config.json'
$cfg | ConvertTo-Json | Set-Content -Path $cfgFile -Encoding UTF8
# only this Windows user may read the key
icacls $cfgFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
New-Item -ItemType Directory -Force -Path $pdf | Out-Null
# start with Windows (hidden)
$startup = [Environment]::GetFolderPath('Startup')
$cmd = '@echo off' + "`r`n" + 'start "" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $Here 'NexusTallyHelper.ps1') + '"'
Set-Content -Path (Join-Path $startup 'NexusTallyHelper.cmd') -Value $cmd -Encoding ASCII
# test the key once
try {
  $body = [Text.Encoding]::UTF8.GetBytes((@{ action = 'poll'; host = $env:COMPUTERNAME; version = 'setup' } | ConvertTo-Json -Compress))
  $r = Invoke-RestMethod -Uri $cfg.api -Method Post -ContentType 'application/json' -Headers @{ 'x-helper-key' = $key } -Body $body -TimeoutSec 30
  Write-Host ''; Write-Host '  Connected to Nexus. Jobs waiting: ' (@($r.jobs).Count) -ForegroundColor Green
} catch { Write-Host ''; Write-Host ('  Could not reach Nexus: ' + $_.Exception.Message) -ForegroundColor Red }
Write-Host ''
Write-Host "  Tally PDFs: export them into  $pdf  (Tally › Export › PDF, keep the voucher number in the file name)."
Write-Host '  The helper now starts with Windows. Starting it now…'
Start-Process powershell.exe -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', (Join-Path $Here 'NexusTallyHelper.ps1'))
Read-Host '  Done. Press Enter to close'
