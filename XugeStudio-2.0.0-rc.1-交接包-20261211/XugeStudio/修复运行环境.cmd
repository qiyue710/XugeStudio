@echo off
rem Re-download and verify the two runtime files, then rebuild runtime\ (old runtime kept until success).
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\prepare.ps1" -Force
pause
