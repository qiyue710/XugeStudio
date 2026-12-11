# 启动：确认私有运行环境 → 用 pythonw 启动本地服务并打开编辑器窗口（Edge 应用模式，独立配置目录）
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Add-Type -AssemblyName PresentationFramework
$py = Join-Path $Root 'runtime\python\pythonw.exe'
if (-not (Test-Path $py) -or -not (Test-Path (Join-Path $Root 'runtime\ffmpeg\ffmpeg.exe'))) {
  $r = [System.Windows.MessageBox]::Show("首次使用需要准备运行环境（约 40 MB，只下载一次，放在程序文件夹内，不改动电脑上的其他软件）。现在开始吗？", '叙格动画工作室', 'OKCancel', 'Information')
  if ($r -ne 'OK') { exit 0 }
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'prepare.ps1')) -Wait -PassThru
  if ($p.ExitCode -ne 0) { [System.Windows.MessageBox]::Show("运行环境准备失败。详情见 data\logs\prepare.log。`n若网络受限，可把 tools\windows-lock.json 中的两个文件下载后放进 tools\downloads 再启动。", '叙格动画工作室', 'OK', 'Error') | Out-Null; exit 1 }
}
$server = Join-Path $Root 'data\server.json'
$t0 = (Get-Date).AddSeconds(-2)
# -X utf8：无论系统区域设置如何，都按 UTF-8 读写文本
$proc = Start-Process -FilePath $py -ArgumentList @('-X', 'utf8', "`"$(Join-Path $Root 'app.py')`"") -WorkingDirectory $Root -PassThru
for ($i = 0; $i -lt 120; $i++) {
  Start-Sleep -Milliseconds 250
  if ((Test-Path $server) -and ((Get-Item $server).LastWriteTime -ge $t0)) { exit 0 }   # 新的后台服务已就绪
  if ($proc.HasExited) { if ($proc.ExitCode -eq 0) { exit 0 } else { break } }            # 0 = 已有后台在运行，只打开了新窗口
}
[System.Windows.MessageBox]::Show("程序没有正常启动。请双击“诊断.cmd”，诊断报告会保存在 data\logs 文件夹中（startup-error.log、self-test.json）。", '叙格动画工作室', 'OK', 'Warning') | Out-Null
exit 1
