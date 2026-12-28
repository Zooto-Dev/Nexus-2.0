@echo off
rem Nexus 2.0 - Tally Helper install: double-click this file (keep it in the same folder as Setup.ps1 and NexusTallyHelper.ps1)
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Setup.ps1"
echo.
echo If you see a red error above, send a photo of this window.
pause
