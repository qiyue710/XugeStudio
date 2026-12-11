@echo off
rem Self-test: checks runtime, fonts, icons, browser and renders a real 2-second test video. Report: data\logs\self-test.json
cd /d "%~dp0"
if not exist "runtime\python\python.exe" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\prepare.ps1"
"runtime\python\python.exe" -X utf8 app.py --self-test
pause
