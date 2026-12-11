# Windows 实机验收脚本（开发方使用）：私有运行环境、系统隔离、重复启动、真实导出、GPU 证据。
# 用法：在全新解包的程序目录中运行  powershell -ExecutionPolicy Bypass -File tools\windows_acceptance.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $Root 'data\logs\windows-acceptance.json'; New-Item -ItemType Directory -Force -Path (Split-Path $out) | Out-Null
$r = [ordered]@{ started = (Get-Date -Format o); os = (Get-CimInstance Win32_OperatingSystem).Caption; build = [Environment]::OSVersion.Version.ToString() }
$r.gpu = (Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join '; '
$pathBefore = [Environment]::GetEnvironmentVariable('Path', 'Machine') + '|' + [Environment]::GetEnvironmentVariable('Path', 'User')
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'prepare.ps1'); $r.prepare_exit = $LASTEXITCODE
$py = Join-Path $Root 'runtime\python\python.exe'
& $py -X utf8 (Join-Path $Root 'app.py') --self-test | Out-Null; $r.selftest_exit = $LASTEXITCODE
$r.selftest = (Get-Content -Raw -Encoding UTF8 (Join-Path $Root 'data\logs\self-test.json') | ConvertFrom-Json)   # 读 UTF-8 报告文件，不依赖控制台代码页
$nv = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($nv) { $r.nvidia_smi = (& nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader) -join '; ' }
# 后台服务能否启动并响应（不打开窗口）
$p1 = Start-Process -FilePath (Join-Path $Root 'runtime\python\python.exe') -ArgumentList @('-X', 'utf8', "`"$(Join-Path $Root 'app.py')`"", '--no-window') -WorkingDirectory $Root -PassThru
Start-Sleep -Seconds 3; $srv = Get-Content -Raw -Encoding UTF8 (Join-Path $Root 'data\server.json') | ConvertFrom-Json
$ping = Invoke-RestMethod -Uri ("http://127.0.0.1:" + $srv.port + "/api/ping"); $r.server_ping = $ping
Stop-Process -Id $p1.Id -Force
$pathAfter = [Environment]::GetEnvironmentVariable('Path', 'Machine') + '|' + [Environment]::GetEnvironmentVariable('Path', 'User')
$r.path_unchanged = ($pathBefore -eq $pathAfter)
$r.finished = (Get-Date -Format o)
$r | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 $out
Write-Host ('结果已写入 ' + $out)
