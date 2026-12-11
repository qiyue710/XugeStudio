@echo off
rem XugeStudio launcher (ASCII only on purpose). Starts the private runtime; never touches system PATH or other software.
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\start.ps1"
if errorlevel 1 pause
