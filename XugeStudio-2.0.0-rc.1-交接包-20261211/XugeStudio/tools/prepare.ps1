# 准备私有运行环境：下载/校验两份官方文件 → 解压到 runtime\（失败时保留原环境）
param([switch]$Force)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'  # Windows PowerShell 5.1 的进度条会让下载慢十几倍
$Root = Split-Path -Parent $PSScriptRoot
$Lock = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'windows-lock.json') | ConvertFrom-Json
$Dl = Join-Path $PSScriptRoot 'downloads'; New-Item -ItemType Directory -Force -Path $Dl | Out-Null
$LogDir = Join-Path $Root 'data\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir 'prepare.log'
function Log($m) { $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $m; Add-Content -Path $Log -Value $line -Encoding UTF8; Write-Host $m }
function Hash($p) { (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLower() }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$rt = Join-Path $Root 'runtime'
if (-not $Force -and (Test-Path (Join-Path $rt 'python\python.exe')) -and (Test-Path (Join-Path $rt 'ffmpeg\ffmpeg.exe'))) { Log '运行环境已就绪'; exit 0 }
Log ('准备运行环境，程序目录：' + $Root)
foreach ($f in $Lock.files) {
  $dest = Join-Path $Dl $f.file
  if ((Test-Path $dest) -and ((Hash $dest) -eq $f.sha256)) { Log ('已有并校验通过：' + $f.file); continue }
  $ok = $false
  foreach ($u in $f.urls) {
    try {
      Log ('下载：' + $u); $part = $dest + '.part'
      Invoke-WebRequest -UseBasicParsing -Uri $u -OutFile $part -TimeoutSec 600
      if ((Hash $part) -ne $f.sha256) { Remove-Item -Force $part; Log '校验不符，换下一个地址'; continue }
      Move-Item -Force $part $dest; $ok = $true; break
    } catch { Log ('下载失败：' + $_.Exception.Message) }
  }
  if (-not $ok) { Log ('无法取得 ' + $f.file + '。可以在其他电脑下载后放到 tools\downloads 再运行。'); exit 2 }
}
$stage = Join-Path $Root ('runtime.new-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $stage | Out-Null
try {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $Dl 'python-3.13.12-embed-amd64.zip'), (Join-Path $stage 'python'))
  if (-not (Test-Path (Join-Path $stage 'python\pythonw.exe'))) { throw '解压后的 Python 不完整' }
  $wheel = [IO.Compression.ZipFile]::OpenRead((Join-Path $Dl 'imageio_ffmpeg-0.6.0-py3-none-win_amd64.whl'))
  try {
    $exe = $wheel.Entries | Where-Object { $_.FullName -like 'imageio_ffmpeg/binaries/ffmpeg-win*.exe' } | Select-Object -First 1
    if (-not $exe) { throw '安装包中没有 FFmpeg' }
    New-Item -ItemType Directory -Force -Path (Join-Path $stage 'ffmpeg') | Out-Null
    [IO.Compression.ZipFileExtensions]::ExtractToFile($exe, (Join-Path $stage 'ffmpeg\ffmpeg.exe'), $true)
  } finally { $wheel.Dispose() }
  $v = & (Join-Path $stage 'python\python.exe') -c "import sys,json,http.server,zipfile,hashlib;print(sys.version.split()[0])"
  if ($LASTEXITCODE -ne 0) { throw 'Python 无法运行' }
  $fv = (& (Join-Path $stage 'ffmpeg\ffmpeg.exe') -hide_banner -version | Select-Object -First 1)
  @{ python = $v; ffmpeg = "$fv"; prepared = (Get-Date -Format o) } | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $stage 'runtime.json')
  $old = $null
  if (Test-Path $rt) { $old = $rt + '.old-' + [guid]::NewGuid().ToString('N'); Move-Item $rt $old }
  try { Move-Item $stage $rt } catch { if ($old -and -not (Test-Path $rt)) { Move-Item $old $rt }; throw }
  if ($old) { Remove-Item -Recurse -Force $old -ErrorAction SilentlyContinue }
  Log ('运行环境就绪：Python ' + $v + '；' + $fv)
} catch {
  Log ('准备失败：' + $_.Exception.Message + '（如果工作室正在运行，请先关闭它再修复）'); Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue; exit 3
}
