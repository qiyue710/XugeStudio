"""视频导出：无头浏览器逐帧渲染 → FFmpeg 编码（含多音轨混音、视频原声、字幕文件）→ 无覆盖发布。
编码阶段只写临时目录；只有完整成功才把成片放到 exports；取消、浏览器崩溃、磁盘写满都不会留下半成品。"""
import errno
import hashlib
import json
import os
import shutil
import subprocess
import threading
import time
import uuid
from collections import deque
from datetime import datetime
from pathlib import Path

from . import browser, media
from .fileops import file_lock, publish_file, work_area
from .storage import ROOT, atomic_json, read_json, sha, check_doc, missing_assets, inside, safe_name
from .version import VERSION

_engine_hash = None


def engine_hash():
    global _engine_hash
    if _engine_hash is None:
        h = hashlib.sha256()
        files = sorted([*(ROOT / 'web' / 'engine').glob('*.js'), ROOT / 'web' / 'render.html', *(ROOT / 'studio').glob('*.py'), ROOT / 'app.py'])
        for p in files:
            if p.is_file():
                h.update(p.relative_to(ROOT).as_posix().encode()); h.update(b'\0'); h.update(p.read_bytes())
        _engine_hash = h.hexdigest()
    return _engine_hash


def shot_frames(doc):
    fps = doc.get('fps', 24)
    return [max(1, round(float(s.get('duration', 5)) * fps)) for s in doc['shots']]


def output_paths(dest):
    return dest.with_suffix('.render.json'), dest.with_name('.' + dest.name + '.pending.json'), dest.parent / '.xuge-export.lock', dest.with_suffix('.srt')


def recover_output(dest):
    """上次发布若在中途被打断（断电/强退），按日志恢复到一致状态；仍有同名文件则拒绝覆盖。"""
    log, journal, _, srt = output_paths(dest)
    if journal.exists():
        pending = read_json(journal)
        if dest.exists():
            if sha(dest) != pending['video'] or not log.exists() or sha(log) != pending['log']:
                raise ValueError('上次导出的文件与记录不一致，已保留现场：' + dest.name)
        else:
            for f in (log, srt):
                if f.is_file():
                    f.unlink()
        journal.unlink()
    for f in (dest, log, srt):
        if f.exists():
            raise FileExistsError('已有同名成片或记录：' + f.name + '（不会覆盖已有成片，请换一个名称）')


def srt_text(caps):
    def ts(t):
        ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
        return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'
    out = []
    for i, c in enumerate(caps, 1):
        out.append(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{str(c['text']).strip()}\n")
    return '\n'.join(out)


def atempo_chain(speed):
    parts = []; s = speed
    while s > 2.0:
        parts.append('atempo=2.0'); s /= 2.0
    while s < 0.5:
        parts.append('atempo=0.5'); s /= 0.5
    parts.append(f'atempo={s:.6f}')
    return ','.join(parts)


def audio_plan(doc, folder, total):
    """把音轨与视频图层原声换算成 FFmpeg 输入与滤镜。"""
    inputs, chains = [], []
    def add(path, start, offset, length, vol, fi, fo, loop=False, speed=1.0):
        if length <= 0.01 or start >= total:
            return
        length = min(length, total - start); k = len(inputs) + 1
        inputs.append((['-stream_loop', '-1'] if loop else []) + ['-i', str(path)])
        f = f'[{k}:a]atrim=start={offset:.4f}:duration={length * speed:.4f},asetpts=PTS-STARTPTS'
        if abs(speed - 1) > 1e-3:
            f += ',' + atempo_chain(speed)
        if fi > 0:
            f += f',afade=t=in:st=0:d={min(fi, length):.3f}'
        if fo > 0:
            f += f',afade=t=out:st={max(0, length - fo):.3f}:d={min(fo, length):.3f}'
        f += f',volume={vol:.4f},aresample=48000,aformat=channel_layouts=stereo,adelay=delays={int(round(start * 1000))}:all=1[a{k}]'
        chains.append(f)
    for a in doc.get('tracks', {}).get('audio', []):
        path = inside(folder, a['asset']); info = media.probe(path); d = info['duration'] or 0
        off = float(a.get('offset', 0)); length = d - off
        if a.get('duration'):
            length = min(length, float(a['duration']))
        add(path, float(a.get('start', 0)), off, length, float(a.get('volume', 1)), float(a.get('fadeIn', 0)), float(a.get('fadeOut', 0)))
    fps = doc.get('fps', 24); t0 = 0.0
    for s, n in zip(doc['shots'], shot_frames(doc)):
        dur = n / fps
        def walk(nodes):
            for nd in nodes:
                if nd.get('hidden'):
                    continue
                p = nd.get('props') or {}
                if nd.get('type') == 'video' and p.get('audio') and p.get('asset'):
                    path = inside(folder, p['asset']); info = media.probe(path)
                    if info['audio']:
                        st = float(nd.get('start', 0)); en = float(nd.get('end') or 0) or dur; en = min(en, dur)
                        add(path, t0 + st, float(p.get('trim', 0)), en - st, float(p.get('volume', 1)), 0.02, 0.05, bool(p.get('loop', True)), float(p.get('speed', 1)) or 1.0)
                walk(nd.get('children') or [])
        walk(s.get('layers', [])); t0 += dur
    return inputs, chains


class ExportJob:
    def __init__(self, server, folder, doc, opts):
        self.id = uuid.uuid4().hex; self.server = server; self.folder = Path(folder).resolve(); self.doc = doc; self.opts = opts
        self.state = 'preparing'; self.progress = 0; self.message = '准备中'; self.result = None; self.error = None
        self.cancelled = threading.Event(); self.page_done = threading.Event(); self.lock = threading.Lock()
        self.expected = 0; self.proc = None; self.browser = None; self.last_frame = time.time(); self.t0 = time.time(); self.page_error = None
        self.frame_from = 0; self.frame_to = 0; self.tail = deque(maxlen=12)

    def info(self):
        return {'id': self.id, 'state': self.state, 'progress': round(self.progress, 1), 'message': self.message, 'result': self.result, 'error': self.error,
                'elapsed': round(time.time() - self.t0, 1)}

    def start(self):
        threading.Thread(target=self.run, daemon=True).start(); return self

    def cancel(self):
        self.cancelled.set(); self.message = '正在取消…'

    # 渲染页逐帧上传 PNG；顺序到达，直接写入 FFmpeg
    def on_frame(self, index, data):
        with self.lock:
            if self.cancelled.is_set() or self.state not in ('rendering',):
                return False
            if len(data) != self.render_size[0] * self.render_size[1] * 4:
                self.page_error = f'帧数据大小不符：{len(data)} 字节'; self.cancelled.set(); return False
            if index != self.expected:
                self.page_error = f'帧序号错乱：收到 {index}，期望 {self.expected}'; self.cancelled.set(); return False
            try:
                self.proc.stdin.write(data)
            except (BrokenPipeError, OSError) as exc:
                self.page_error = 'FFmpeg 已停止：' + self.ffmpeg_tail(); self.cancelled.set(); return False
            self.expected += 1; self.last_frame = time.time()
            n = self.frame_to - self.frame_from
            self.progress = 2 + 95 * (self.expected - self.frame_from) / max(1, n)
            el = time.time() - self.t0; done = self.expected - self.frame_from
            eta = (el / max(1, done)) * (n - done)
            self.message = f'渲染 {done}/{n} 帧 · 预计还需 {int(eta // 60)} 分 {int(eta % 60)} 秒'
            return True

    def on_page_fail(self, msg):
        self.page_error = str(msg)[:2000]; self.cancelled.set()

    def on_page_done(self):
        self.page_done.set()

    def ffmpeg_tail(self):
        return b''.join(self.tail).decode('utf-8', 'replace')[-1500:].strip()

    def run(self):
        work = None
        try:
            self._run()
        except InterruptedError:
            self.state = 'cancelled'; self.message = '已取消，未生成成片'
        except Exception as exc:
            msg = exc.strerror if isinstance(exc, OSError) and exc.strerror else str(exc)
            self.state = 'failed'; self.error = msg; self.message = '导出失败：' + msg
            self.server.log('export failed: ' + repr(exc))
        finally:
            browser.kill(self.browser)
            if self.proc and self.proc.poll() is None:
                self.proc.kill()

    def _run(self):
        doc = self.doc; folder = self.folder; opts = self.opts
        check_doc(doc, folder)
        miss = missing_assets(doc, folder)
        if miss:
            raise FileNotFoundError('缺失素材：' + '，'.join(miss[:5]))
        exe = media.ffmpeg_path()
        if not exe:
            raise RuntimeError('未找到 FFmpeg（运行环境不完整，请用启动器修复）')
        height = int(opts.get('height', 1080))
        if height not in (360, 540, 720, 1080, 1440, 2160):
            raise ValueError('不支持的画幅高度')
        width = height * 16 // 9; fps = doc.get('fps', 24)
        frames = shot_frames(doc); starts = [sum(frames[:i]) for i in range(len(frames))]
        s0 = int(opts.get('fromShot', 0)); s1 = int(opts.get('toShot', len(frames) - 1))
        s0 = max(0, min(s0, len(frames) - 1)); s1 = max(s0, min(s1, len(frames) - 1))
        self.frame_from = starts[s0]; self.frame_to = starts[s1] + frames[s1]; self.expected = self.frame_from
        total = (self.frame_to - self.frame_from) / fps
        name = safe_name(opts.get('name') or (doc['name'] + '-' + datetime.now().strftime('%Y%m%d-%H%M%S')))
        if not name.lower().endswith('.mp4'):
            name += '.mp4'
        exports = folder / 'exports'; exports.mkdir(exist_ok=True); dest = (exports / name).absolute()
        with file_lock(output_paths(dest)[2]):
            recover_output(dest)
        quality = opts.get('quality', 'final')
        with work_area(exports, '.render-', lambda: self.cancelled.is_set()) as td:
            tmp = Path(td); ready = tmp / 'video.mp4'
            ainputs, chains = ([], [])
            if s0 == 0 and s1 == len(frames) - 1:
                ainputs, chains = audio_plan(doc, folder, total)
            else:  # 只导出部分镜头时，按全片时间截取声音
                full_in, full_ch = audio_plan(doc, folder, sum(frames) / fps); ainputs, chains = full_in, full_ch
            cmd = [exe, '-hide_banner', '-nostdin', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{width}x{height}', '-r', str(fps), '-i', 'pipe:0']
            for a in ainputs:
                cmd += a
            if chains:
                ss = self.frame_from / fps
                if len(chains) == 1:
                    graph = chains[0] + f';[a1]apad,atrim=start={ss:.4f}:duration={total:.4f},asetpts=PTS-STARTPTS[aout]'
                else:
                    labels = ''.join(f'[a{i + 1}]' for i in range(len(chains)))
                    graph = ';'.join(chains) + f';{labels}amix=inputs={len(chains)}:normalize=0:dropout_transition=0,apad,atrim=start={ss:.4f}:duration={total:.4f},asetpts=PTS-STARTPTS[aout]'
                cmd += ['-filter_complex', graph, '-map', '0:v:0', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000']
            else:
                cmd += ['-map', '0:v:0', '-an']
            crf = '17' if quality == 'final' else '23'; preset = 'medium' if quality == 'final' else 'veryfast'
            cmd += ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', preset, '-crf', crf, '-pix_fmt', 'yuv420p',
                    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-r', str(fps), '-t', f'{total:.6f}', '-movflags', '+faststart', str(ready)]
            self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, **media.NOWIN)
            def drain():
                with self.proc.stderr as st:
                    for chunk in iter(lambda: st.read(2048), b''):
                        self.tail.append(chunk)
            reader = threading.Thread(target=drain, daemon=True); reader.start()
            self.state = 'rendering'; self.message = '启动渲染器…'; self.last_frame = time.time()
            self.render_size = (width, height)
            url = f'http://127.0.0.1:{self.server.port}/web/render.html?job={self.id}&t={self.server.token}'
            prof_parent = ROOT / 'data' / 'tmp'; prof_parent.mkdir(parents=True, exist_ok=True)  # 渲染器配置目录放在程序目录，不占用导出盘
            self.browser = browser.launch_headless(url, str(prof_parent))
            timeout = float(opts.get('frameTimeout', 180))
            while not self.page_done.is_set():
                if self.cancelled.is_set():
                    break
                if self.browser.poll() is not None:
                    self.page_error = self.page_error or '渲染器意外退出（浏览器进程结束）'; break
                if self.proc.poll() is not None:
                    self.page_error = self.page_error or ('FFmpeg 意外停止：' + self.ffmpeg_tail()); break
                if time.time() - self.last_frame > timeout:
                    self.page_error = f'渲染器 {int(timeout)} 秒没有输出新帧'; break
                time.sleep(.1)
            browser.kill(self.browser); self.browser = None
            if self.proc.poll() is not None and self.proc.returncode:  # 编码器先出错（如磁盘写满）时，以编码器的原因为准
                reader.join(timeout=3); msg = self.ffmpeg_tail()
                if 'No space left' in msg or shutil.disk_usage(tmp).free < 1024 * 1024:
                    raise OSError(errno.ENOSPC, '磁盘空间不足，导出未完成（原项目不受影响）。')
                if not self.cancelled.is_set() or self.page_error:
                    raise RuntimeError('FFmpeg 编码失败：' + msg[-600:])
            if self.cancelled.is_set() and not self.page_error:
                self._abort(); raise InterruptedError()
            if self.page_error:
                self._abort()
                if shutil.disk_usage(tmp).free < 2 * 1024 * 1024:
                    raise OSError(errno.ENOSPC, '磁盘空间不足，导出未完成（原项目不受影响）。')
                raise RuntimeError(self.page_error)
            if self.expected != self.frame_to:
                self._abort(); raise RuntimeError(f'渲染帧数不完整：{self.expected - self.frame_from}/{self.frame_to - self.frame_from}')
            self.state = 'encoding'; self.message = '正在完成编码…'
            try:
                self.proc.stdin.close()
            except OSError:
                pass
            while self.proc.poll() is None:
                if self.cancelled.is_set():
                    self._abort(); raise InterruptedError()
                time.sleep(.05)
            reader.join(timeout=3)
            if self.proc.returncode:
                msg = self.ffmpeg_tail()
                if 'No space left' in msg or shutil.disk_usage(tmp).free < 1024 * 1024:
                    raise OSError(errno.ENOSPC, '磁盘空间不足，导出未完成（原项目不受影响）。' + msg[-300:])
                raise RuntimeError('FFmpeg 编码失败：' + msg[-600:])
            with ready.open('rb+') as f:
                os.fsync(f.fileno())
            caps = [c for c in doc.get('tracks', {}).get('captions', []) if c.get('text')]
            srt = None
            if caps and s0 == 0 and s1 == len(frames) - 1:
                srt = tmp / 'captions.srt'; srt.write_text(srt_text(caps), encoding='utf-8-sig')
            record = {'app': 'XugeStudio', 'version': VERSION, 'engine_sha256': engine_hash(), 'project': doc['name'],
                      'project_sha256': hashlib.sha256(json.dumps(doc, ensure_ascii=False, sort_keys=True).encode()).hexdigest(),
                      'format': [width, height, fps], 'frames': self.frame_to - self.frame_from, 'seconds': total, 'shots': [s0 + 1, s1 + 1],
                      'quality': quality, 'elapsed_seconds': round(time.time() - self.t0, 3), 'created': datetime.now().astimezone().isoformat(),
                      'audio_inputs': len(chains), 'captions': len(caps) if srt else 0, 'browser': browser.find_browser(), 'gpu_renderer': getattr(self, 'gpu', None), 'user_agent': getattr(self, 'ua', None), 'video_sha256': sha(ready)}
            self.commit(ready, srt, record, dest)
            self.state = 'done'; self.progress = 100; self.message = '已完成：' + dest.name
            self.result = {'file': str(dest), 'name': dest.name, 'srt': str(dest.with_suffix('.srt')) if srt else None, 'record': record}

    def _abort(self):
        try:
            if self.proc and self.proc.poll() is None:
                self.proc.kill(); self.proc.wait(timeout=10)
        except Exception:
            pass

    def commit(self, ready, srt, record, dest):
        log, journal, lock, srt_dest = output_paths(dest)
        rec_tmp = ready.parent / 'record.json'; atomic_json(rec_tmp, record)
        with file_lock(lock):
            recover_output(dest)
            atomic_json(journal, {'video': record['video_sha256'], 'log': sha(rec_tmp)})
            made = []
            try:
                publish_file(rec_tmp, log); made.append(log)
                if srt:
                    publish_file(srt, srt_dest); made.append(srt_dest)
                publish_file(ready, dest)
            except BaseException:
                for f in made:
                    f.unlink(missing_ok=True)
                journal.unlink(missing_ok=True); raise
            journal.unlink(missing_ok=True)
