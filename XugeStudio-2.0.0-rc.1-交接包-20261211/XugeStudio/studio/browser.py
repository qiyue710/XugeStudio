"""浏览器内核：编辑器窗口与导出渲染都使用 Chromium 内核（Windows 11 自带 Edge；也可放入私有 Chrome）。
使用独立的配置目录，不读写用户日常浏览器的数据。"""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from .storage import ROOT
from .media import settings, NOWIN


def _win_candidates():
    out = []
    try:
        import winreg
        for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            for name in ('msedge.exe', 'chrome.exe'):
                try:
                    with winreg.OpenKey(hive, r'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths' + '\\' + name) as k:
                        out.append(winreg.QueryValue(k, None).strip().strip('"'))
                except OSError:
                    pass
    except ImportError:
        pass
    for env in ('PROGRAMFILES(X86)', 'PROGRAMFILES', 'LOCALAPPDATA'):
        base = os.environ.get(env)
        if base:
            out += [os.path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), os.path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe')]
    return out


def find_browser():
    s = settings().get('browser')
    cands = [s] if s else []
    if os.name == 'nt':
        cands += [str(ROOT / 'runtime' / 'chrome' / 'chrome.exe')] + _win_candidates()
    else:
        cands += [str(ROOT / 'runtime' / 'chrome' / 'chrome')]
        for n in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'):
            w = shutil.which(n)
            if w:
                cands.append(w)
    for c in cands:
        if c and Path(c).is_file():
            return str(Path(c))
    return None


def _common():
    a = ['--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-features=Translate,MediaRouter,OptimizationHints', '--disable-background-networking', '--metrics-recording-only', '--password-store=basic']
    if os.name != 'nt' and hasattr(os, 'geteuid') and os.geteuid() == 0:
        a.append('--no-sandbox')
    return a


def open_editor(url, profile=None):
    exe = find_browser()
    if not exe:
        import webbrowser
        webbrowser.open(url); return None
    profile = Path(profile or ROOT / 'data' / 'browser-profile'); profile.mkdir(parents=True, exist_ok=True)
    # 编辑器窗口最小化或被遮挡时不降低计时器频率（否则心跳变慢，后台可能误以为窗口已关闭）
    args = [exe, f'--app={url}', f'--user-data-dir={profile}', '--window-size=1600,960', '--force-device-scale-factor=1' if settings().get('fixedScale') else '--enable-features=OverlayScrollbar',
            '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] + _common()
    return subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **NOWIN)


def launch_headless(url, profile_parent):
    exe = find_browser()
    if not exe:
        raise RuntimeError('未找到 Chromium 内核浏览器（Windows 11 自带的 Microsoft Edge 即可）')
    prof = tempfile.mkdtemp(prefix='xuge-render-', dir=profile_parent)
    args = [exe, '--headless=new', f'--user-data-dir={prof}', '--mute-audio', '--hide-scrollbars', '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows', '--window-size=1920,1080', '--force-device-scale-factor=1', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] + _common() + [url]
    if sys.platform.startswith('linux'):
        args.insert(-1, '--use-angle=swiftshader')
    log = None
    if os.environ.get('XUGE_BROWSER_LOG'):  # 诊断：记录渲染浏览器输出
        args.insert(-1, '--enable-logging=stderr'); args.insert(-1, '--v=0'); log = open(os.environ['XUGE_BROWSER_LOG'], 'ab')
    p = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=log or subprocess.DEVNULL, stderr=log or subprocess.DEVNULL, **NOWIN)
    p._xuge_profile = prof
    return p


def kill(p):
    if p is None:
        return
    try:
        if p.poll() is None:
            if os.name == 'nt':
                subprocess.run(['taskkill', '/T', '/F', '/PID', str(p.pid)], capture_output=True, **NOWIN)
            else:
                p.kill()
            p.wait(timeout=10)
    except Exception:
        pass
    prof = getattr(p, '_xuge_profile', None)
    if prof:
        import time
        for i in range(8):  # Windows 上浏览器退出后文件句柄可能稍后才释放
            shutil.rmtree(prof, ignore_errors=True)
            if not os.path.exists(prof):
                break
            time.sleep(.25 * (i + 1))
