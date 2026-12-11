"""外部工具与媒体处理：查找 FFmpeg / 浏览器，探测音视频，抽取视频帧，生成音频波形数据。"""
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import threading
from array import array
from pathlib import Path

from .storage import ROOT, sha, inside, atomic_json, read_json, replace_retry

SETTINGS = ROOT / 'data' / 'settings.json'
_lock = threading.Lock()
_jobs = {}
NOWIN = {'creationflags': 0x08000000} if os.name == 'nt' else {}  # Windows：不弹出黑色命令窗口


def settings():
    try:
        return read_json(SETTINGS)
    except Exception:
        return {}


def save_settings(d):
    atomic_json(SETTINGS, d)


def ffmpeg_path():
    s = settings().get('ffmpeg')
    cands = [s] if s else []
    exe = 'ffmpeg.exe' if os.name == 'nt' else 'ffmpeg'
    cands += [str(ROOT / 'runtime' / 'ffmpeg' / exe)]
    if os.name != 'nt' or not settings().get('privateOnly'):
        w = shutil.which('ffmpeg')
        if w:
            cands.append(w)
    for c in cands:
        if c and Path(c).is_file():
            return str(Path(c))
    return None


def run(cmd, timeout=None, **kw):
    return subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout, **NOWIN, **kw)


def probe(path):
    """用 ffmpeg -i 解析时长、尺寸、帧率、是否有声音（Windows 私有运行时只带 ffmpeg，不依赖 ffprobe）。"""
    exe = ffmpeg_path()
    if not exe:
        raise RuntimeError('未找到 FFmpeg')
    r = run([exe, '-hide_banner', '-nostdin', '-i', str(path)], timeout=60)
    err = r.stderr.decode('utf-8', 'replace')
    info = {'duration': None, 'width': None, 'height': None, 'fps': None, 'video': False, 'audio': False}
    m = re.search(r'Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)', err)
    if m:
        info['duration'] = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    for line in err.splitlines():
        if 'Stream #' in line and 'Video:' in line and not info['video']:
            if 'attached pic' in line:
                continue
            info['video'] = True
            m = re.search(r',\s*(\d{2,5})x(\d{2,5})', line)
            if m:
                info['width'], info['height'] = int(m.group(1)), int(m.group(2))
            m = re.search(r'(\d+(?:\.\d+)?)\s*fps', line) or re.search(r'(\d+(?:\.\d+)?)\s*tbr', line)
            if m:
                info['fps'] = float(m.group(1))
        if 'Stream #' in line and 'Audio:' in line:
            info['audio'] = True
    if info['duration'] is None and not info['video'] and not info['audio']:
        raise ValueError('无法识别的媒体文件')
    return info


def frames_dir(folder, key):
    digest = Path(key).stem
    return Path(folder) / 'cache' / 'frames' / digest


def frames_status(folder, key):
    """视频帧缓存：首次请求时后台抽帧，完成后写 manifest.json。"""
    d = frames_dir(folder, key); man = d / 'manifest.json'
    if man.is_file():
        try:
            m = read_json(man)
            if m.get('count', 0) > 0 and (d / f"{m['count']:06d}.jpg").is_file():
                return dict(m, ready=True)
        except Exception:
            pass
    jid = str(d)
    with _lock:
        j = _jobs.get(jid)
        if j is None or (j.get('error') and j.get('retry')):
            j = {'state': 'running'}; _jobs[jid] = j
            threading.Thread(target=_extract, args=(Path(folder), key, d, j), daemon=True).start()
    if j.get('error'):
        return {'ready': False, 'error': j['error']}
    return {'ready': False, 'progress': j.get('progress', 0)}


def _extract(folder, key, d, j):
    try:
        src = inside(folder, key); info = probe(src)
        if not info['video']:
            raise ValueError('素材中没有视频画面')
        fps = info['fps'] or 24
        fps = min(60.0, fps)
        tmp = d.with_name(d.name + '.part'); shutil.rmtree(tmp, ignore_errors=True); tmp.mkdir(parents=True)
        cmd = [ffmpeg_path(), '-hide_banner', '-nostdin', '-v', 'error', '-i', str(src), '-vf', f"fps={fps},scale='min(1920,iw)':-2", '-q:v', '3', str(tmp / '%06d.jpg')]
        r = run(cmd, timeout=3600)
        if r.returncode:
            raise ValueError('抽取视频帧失败：' + r.stderr.decode('utf-8', 'replace')[-400:])
        files = sorted(tmp.glob('*.jpg'))
        if not files:
            raise ValueError('视频没有可用的帧')
        w, h = info['width'] or 0, info['height'] or 0
        if w > 1920:
            h = round(h * 1920 / w); w = 1920
        atomic_json(tmp / 'manifest.json', {'count': len(files), 'fps': fps, 'width': w, 'height': h, 'duration': info['duration'], 'source_sha256': sha(src)})
        shutil.rmtree(d, ignore_errors=True); replace_retry(tmp, d)
        j['state'] = 'done'
    except Exception as exc:
        j['error'] = str(exc)[:500]; j['state'] = 'failed'; j['retry'] = True


def peaks(folder, key):
    """音频 → 8 位单声道数据：短音频（≤120 秒）保留 8 kHz 样本，长音频保存每 1/400 秒的峰值。缓存为 JSON。"""
    folder = Path(folder); src = inside(folder, key)
    cache = folder / 'cache' / 'peaks' / (Path(key).stem + '.json')
    if cache.is_file():
        try:
            return read_json(cache)
        except Exception:
            pass
    exe = ffmpeg_path()
    if not exe:
        raise RuntimeError('未找到 FFmpeg')
    r = run([exe, '-hide_banner', '-nostdin', '-v', 'error', '-i', str(src), '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'], timeout=600)
    if r.returncode or not r.stdout:
        raise ValueError('声音素材解码失败')
    a = array('h'); a.frombytes(r.stdout[:len(r.stdout) // 2 * 2])
    if sys.byteorder != 'little':
        a.byteswap()
    dur = len(a) / 8000
    if dur <= 120:
        out = bytes((max(-127, min(127, v // 256)) & 0xff) for v in a); kind = 'samples'; rate = 8000
    else:
        step = 20; buf = bytearray()
        for i in range(0, len(a), step):
            ch = a[i:i + step]; lo, hi = min(ch), max(ch)
            buf.append(max(-127, min(127, lo // 256)) & 0xff); buf.append(max(-127, min(127, hi // 256)) & 0xff)
        out = bytes(buf); kind = 'peaks'; rate = 400
    res = {'kind': kind, 'rate': rate, 'duration': dur, 'data': base64.b64encode(out).decode('ascii')}
    atomic_json(cache, res)
    return res
