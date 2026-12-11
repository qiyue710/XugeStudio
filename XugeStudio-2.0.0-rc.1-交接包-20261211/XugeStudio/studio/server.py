"""本地服务：只监听 127.0.0.1。提供编辑器页面、项目读写、素材、导出任务等接口。
写操作需要会话令牌（防止其他网页冒用），并校验 Host 头（防 DNS 重绑定）。"""
import hashlib
import json
import mimetypes
import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import storage, media, browser
from .exporter import ExportJob, engine_hash
from .storage import ROOT, inside, read_json, atomic_json
from .version import VERSION

HEARTBEAT_TIMEOUT = 150  # 秒：编辑器窗口关闭后多久自动退出后台服务

MIME = {'.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.otf': 'font/otf', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
        '.gif': 'image/gif', '.bmp': 'image/bmp', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
        '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.opus': 'audio/ogg', '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.zip': 'application/zip'}
STATIC = {'web', 'library', 'extensions', 'docs'}


class App:
    def __init__(self, port=0, projects_dir=None, app_mode=False):
        self.token = secrets.token_hex(16); self.jobs = {}; self.pids = {}; self.app_mode = app_mode; self.last_beat = time.time()
        self.projects_dir = Path(projects_dir or ROOT / 'projects').resolve(); self.projects_dir.mkdir(parents=True, exist_ok=True)
        self.logdir = ROOT / 'data' / 'logs'; self.logdir.mkdir(parents=True, exist_ok=True)
        app = self
        class Server(ThreadingHTTPServer):
            daemon_threads = True
            def handle_error(self, request, client_address):  # 连接被对方关闭属正常情况；其他异常写入日志，不在控制台刷屏
                exc = sys.exc_info()[1]
                if not isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
                    app.log('http error: ' + traceback.format_exc()[-1500:])
        self.httpd = Server(('127.0.0.1', port), self._handler())
        self.port = self.httpd.server_address[1]
        self.log(f'start {VERSION} port={self.port} python={sys.version.split()[0]} platform={sys.platform}')
        self._clean_stale_tmp()

    def _clean_stale_tmp(self):
        # 渲染器的临时配置目录在 Windows 上偶尔因文件占用没能当场删除：启动时清理 6 小时以前的残留
        d = ROOT / 'data' / 'tmp'
        try:
            for p in d.glob('xuge-render-*'):
                if p.is_dir() and time.time() - p.stat().st_mtime > 6 * 3600:
                    shutil.rmtree(p, ignore_errors=True)
        except OSError:
            pass

    def log(self, msg):
        try:
            with (self.logdir / (datetime.now().strftime('%Y-%m-%d') + '.log')).open('a', encoding='utf-8') as f:
                f.write(datetime.now().strftime('%H:%M:%S ') + msg + '\n')
        except Exception:
            pass

    def pid_for(self, folder):
        folder = Path(folder).resolve(); pid = hashlib.sha1(str(folder).encode('utf-8')).hexdigest()[:16]; self.pids[pid] = folder; return pid

    def folder_of(self, pid=None, path=None):
        if pid:
            f = self.pids.get(pid)
            if not f:
                raise LookupError('项目尚未打开')
            return f
        if path:
            f = Path(path).resolve()
            if not storage.project_file(f).is_file():
                raise LookupError('文件夹中没有项目：' + str(f))
            self.pid_for(f); return f
        raise LookupError('缺少项目参数')

    def serve(self):
        if self.app_mode:
            threading.Thread(target=self._watchdog, daemon=True).start()
        try:
            self.httpd.serve_forever(poll_interval=.25)
        finally:
            self.log('stop')

    def _watchdog(self):
        # 编辑器窗口关闭后自动退出后台；电脑休眠唤醒或窗口最小化时不误判
        prev = time.time()
        while True:
            time.sleep(5)
            now = time.time()
            if now - prev > 30:  # 两次检查间隔异常变长：电脑刚从休眠中恢复，重新计时
                self.last_beat = now; self.log('resume after sleep, heartbeat timer reset')
            prev = now
            busy = any(j.state in ('preparing', 'rendering', 'encoding') for j in self.jobs.values())
            if not busy and now - self.last_beat > HEARTBEAT_TIMEOUT:
                self.log('no editor heartbeat, shutting down'); self.shutdown(); return

    def shutdown(self):
        threading.Thread(target=self.httpd.shutdown, daemon=True).start()

    # -------------------------------------------------------------- API
    def api(self, h, method, route, q, body):
        g = lambda k, d=None: (q.get(k) or [d])[0]
        if route == '/api/ping':
            return {'ok': True, 'app': 'XugeStudio', 'version': VERSION}
        if route == '/api/session':
            return {'token': self.token, 'version': VERSION, 'projectsDir': str(self.projects_dir), 'platform': sys.platform, 'engine': engine_hash()[:12],
                    'tools': {'ffmpeg': media.ffmpeg_path(), 'browser': browser.find_browser()}, 'appMode': self.app_mode, 'recent': media.settings().get('recent', [])}
        if route == '/api/heartbeat':
            self.last_beat = time.time(); return {'ok': True}
        if route == '/api/projects':
            items = storage.list_projects([self.projects_dir] + [Path(p).parent for p in media.settings().get('recent', []) if Path(p).parent != self.projects_dir])
            seen = set(); out = []
            for it in items:
                if it['path'] in seen:
                    continue
                seen.add(it['path']); it['pid'] = self.pid_for(it['path']); out.append(it)
            return {'projects': out, 'dir': str(self.projects_dir)}
        if route == '/api/project' and method == 'GET':
            f = self.folder_of(g('pid'), g('path')); res = storage.load_project(f); res['pid'] = self.pid_for(f); res['path'] = str(f)
            res['missing'] = storage.missing_assets(res['doc'], f) if not res.get('legacy') else []
            self.remember(f); return res
        if route == '/api/project/new':
            parent = Path(body.get('parent') or self.projects_dir).resolve(); d = storage.new_project(parent, storage.safe_name(body.get('name') or '新项目'), body['doc'])
            self.remember(d); return {'path': str(d), 'pid': self.pid_for(d), 'sha': storage.sha(storage.project_file(d))}
        if route == '/api/project/save':
            f = self.folder_of(body.get('pid')); return {'sha': storage.save_project(f, body['doc'], body.get('baseSha'), bool(body.get('force')))}
        if route == '/api/project/autosave':
            f = self.folder_of(body.get('pid')); storage.autosave(f, body['doc'], body.get('baseSha')); return {'ok': True}
        if route == '/api/project/autosave/load':
            f = self.folder_of(body.get('pid')); return {'doc': storage.read_autosave(f)}
        if route == '/api/project/autosave/discard':
            f = self.folder_of(body.get('pid')); (f / '.autosave.json').unlink(missing_ok=True); return {'ok': True}
        if route == '/api/project/history':
            f = self.folder_of(g('pid')); hist = sorted((f / '.history').glob('project-*.json'), reverse=True)
            return {'items': [{'file': p.name, 'time': p.name[8:23].replace('-', ' ', 1)} for p in hist]}
        if route == '/api/project/history/load':
            f = self.folder_of(body.get('pid')); p = inside(f, '.history/' + Path(body['file']).name); d = read_json(p); storage.check_doc(d, f); return {'doc': d}
        if route == '/api/project/saveas':
            f = self.folder_of(body.get('pid')); parent = Path(body.get('parent') or self.projects_dir)
            d = storage.save_as(body['doc'], f, parent, storage.safe_name(body.get('name') or body['doc']['name']), bool(body.get('withExports')))
            self.remember(d); return {'path': str(d), 'pid': self.pid_for(d)}
        if route == '/api/project/backup':
            f = self.folder_of(body.get('pid')); dest = Path(body.get('dest') or (f / 'exports' / 'backups' / (storage.safe_name(body['doc']['name']) + '-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '.zip')))
            return {'zip': str(storage.backup(body['doc'], f, dest))}
        if route == '/api/project/restore':
            d = storage.restore(body['zip'], Path(body.get('parent') or self.projects_dir)); self.remember(d); return {'path': str(d), 'pid': self.pid_for(d)}
        if route == '/api/asset/import':
            f = self.folder_of(g('pid')); n = int(h.headers.get('Content-Length') or 0)
            info = storage.import_asset_stream(f, g('name') or 'asset.bin', h.rfile, n)
            if info['kind'] in ('video', 'audio'):
                try:
                    info['probe'] = media.probe(inside(f, info['key']))
                except Exception as exc:
                    info['probeError'] = str(exc)
            return info
        if route == '/api/asset/probe':
            f = self.folder_of(g('pid')); return media.probe(inside(f, g('asset')))
        if route == '/api/frames':
            f = self.folder_of(g('pid')); st = media.frames_status(f, g('asset'))
            if st.get('ready'):
                st['base'] = f"/pf/{g('pid')}/cache/frames/{Path(g('asset')).stem}/"
            return st
        if route == '/api/peaks':
            f = self.folder_of(g('pid')); return media.peaks(f, g('asset'))
        if route == '/api/export':
            f = self.folder_of(body.get('pid')); job = ExportJob(self, f, body['doc'], body.get('options') or {}); self.jobs[job.id] = job; job.start(); return job.info()
        if route == '/api/job':
            j = self.jobs.get(g('id'))
            if not j:
                raise LookupError('任务不存在')
            return j.info()
        if route == '/api/job/cancel':
            j = self.jobs.get(body.get('id'))
            if j:
                j.cancel()
            return {'ok': True}
        if route == '/api/job/scene':
            j = self.jobs.get(g('job'))
            if not j:
                raise LookupError('任务不存在')
            return {'doc': j.doc, 'pid': self.pid_for(j.folder), 'width': j.render_size[0], 'height': j.render_size[1], 'from': j.frame_from, 'to': j.frame_to}
        if route == '/api/job/frame':
            j = self.jobs.get(g('job')); n = int(h.headers.get('Content-Length') or 0); data = h.rfile.read(n)
            if not j or len(data) != n:
                raise LookupError('任务不存在或数据不完整')
            if not j.on_frame(int(g('i')), data):
                return 409, {'stop': True, 'reason': j.page_error or '已取消'}
            return {'ok': True}
        if route == '/api/job/fail':
            j = self.jobs.get(g('job'))
            if j:
                j.on_page_fail(body.get('message', '渲染页出错'))
            return {'ok': True}
        if route == '/api/job/info':
            j = self.jobs.get(g('job'))
            if j:
                j.gpu = str(body.get('gpu', ''))[:300]; j.ua = str(body.get('ua', ''))[:300]
            return {'ok': True}
        if route == '/api/job/done':
            j = self.jobs.get(g('job'))
            if j:
                j.on_page_done()
            return {'ok': True}
        if route == '/api/library':
            return self.library()
        if route == '/api/library/prefab':
            d = ROOT / 'library' / 'prefabs' / 'user'; d.mkdir(parents=True, exist_ok=True)
            data = body['prefab']; name = storage.safe_name(data.get('name') or '我的模板'); p = d / (name + '.json'); i = 2
            while p.exists() and not body.get('overwrite'):
                p = d / f'{name}_{i}.json'; i += 1
            atomic_json(p, data); return {'file': p.relative_to(ROOT).as_posix()}
        if route == '/api/open':
            target = Path(body['path']).resolve()
            if not target.exists():
                raise FileNotFoundError('不存在：' + str(target))
            if os.name == 'nt':
                os.startfile(str(target))  # noqa
            elif shutil.which('xdg-open'):
                subprocess.Popen(['xdg-open', str(target)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return {'ok': True}
        if route == '/api/fs/list':
            return self.fs_list(g('dir'))
        if route == '/api/import/xlsx':
            from .legacy_xlsx import convert
            n = int(h.headers.get('Content-Length') or 0); data = h.rfile.read(n); tmp = ROOT / 'data' / ('import-' + secrets.token_hex(6) + '.xlsx'); tmp.parent.mkdir(exist_ok=True)
            try:
                tmp.write_bytes(data); return {'doc': convert(tmp, g('name') or '旧工作簿')}
            finally:
                tmp.unlink(missing_ok=True)
        if route == '/api/settings':
            if method == 'POST':
                s = media.settings(); s.update({k: v for k, v in body.items() if k in ('ui', 'defaultStyle', 'previewQuality', 'browser', 'ffmpeg')}); media.save_settings(s)
            return media.settings()
        if route == '/api/shutdown':
            self.shutdown(); return {'ok': True}
        if route == '/api/log':
            self.log('client: ' + str(body.get('message', ''))[:4000]); return {'ok': True}
        raise LookupError('未知接口：' + route)

    def remember(self, folder):
        s = media.settings(); r = [str(folder)] + [x for x in s.get('recent', []) if x != str(folder)]; s['recent'] = r[:12]
        try:
            media.save_settings(s)
        except Exception:
            pass

    def library(self):
        lib = ROOT / 'library'; prefabs = []
        for p in sorted((lib / 'prefabs').rglob('*.json')):
            try:
                d = read_json(p); prefabs.append({'file': p.relative_to(ROOT).as_posix(), 'id': d.get('id') or p.stem, 'name': d.get('name', p.stem), 'category': d.get('category', '模板'), 'desc': d.get('desc', ''), 'user': 'user' in p.parts, 'size': d.get('size')})
            except Exception:
                continue
        examples = []
        for p in sorted((lib / 'examples').glob('*.json')):
            try:
                d = read_json(p); examples.append({'file': p.relative_to(ROOT).as_posix(), 'name': d.get('name', p.stem), 'desc': (d.get('meta') or {}).get('desc', '')})
            except Exception:
                continue
        ext = sorted('/' + p.relative_to(ROOT).as_posix() for p in (ROOT / 'extensions').glob('*.js'))
        sets = read_json(lib / 'icons' / 'sets.json') if (lib / 'icons' / 'sets.json').is_file() else {}
        return {'prefabs': prefabs, 'examples': examples, 'extensions': ext, 'iconSets': sets}

    def fs_list(self, d):
        if not d:
            if os.name == 'nt':
                import string
                drives = os.listdrives() if hasattr(os, 'listdrives') else [f'{c}:\\' for c in string.ascii_uppercase if os.path.exists(f'{c}:\\')]
                return {'dir': '', 'parent': None, 'entries': [{'name': x, 'path': x, 'project': False} for x in drives]}
            d = str(Path.home())
        p = Path(d).resolve(); ents = []
        try:
            for c in sorted(p.iterdir(), key=lambda x: x.name.lower()):
                if c.is_dir() and not c.name.startswith('.'):
                    ents.append({'name': c.name, 'path': str(c), 'project': (c / 'project.json').is_file()})
        except OSError:
            pass
        par = str(p.parent) if p.parent != p else ('' if os.name == 'nt' else None)
        return {'dir': str(p), 'parent': par, 'entries': ents[:2000]}

    # -------------------------------------------------------------- HTTP
    def _handler(app):
        class H(BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.1'
            server_version = 'XugeStudio'

            def log_message(self, *a):
                pass

            def _host_ok(self):
                host = (self.headers.get('Host') or '').split(':')[0]
                return host in ('127.0.0.1', 'localhost')

            def send_json(self, code, obj):
                data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
                self.send_response(code); self.send_header('Content-Type', 'application/json; charset=utf-8'); self.send_header('Content-Length', str(len(data)))
                self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(data)

            def do_GET(self):
                self.route('GET')

            def do_POST(self):
                self.route('POST')

            def do_HEAD(self):
                self.route('HEAD')

            def route(self, method):
                if not self._host_ok():
                    return self.send_json(403, {'error': '仅限本机访问'})
                u = urllib.parse.urlsplit(self.path); path = urllib.parse.unquote(u.path); q = urllib.parse.parse_qs(u.query)
                try:
                    if path == '/' or path == '':
                        self.send_response(302); self.send_header('Location', '/web/index.html'); self.send_header('Content-Length', '0'); self.end_headers(); return
                    if path.startswith('/api/'):
                        body = {}
                        if method == 'POST':
                            if path not in ('/api/ping',) and self.headers.get('X-Xuge-Token') != app.token:
                                return self.send_json(403, {'error': '会话令牌无效'})
                            if path not in ('/api/asset/import', '/api/job/frame', '/api/import/xlsx'):
                                n = int(self.headers.get('Content-Length') or 0)
                                if n > storage.MAX_DOC_BYTES * 2:
                                    return self.send_json(413, {'error': '请求过大'})
                                raw = self.rfile.read(n) if n else b''
                                body = json.loads(raw.decode('utf-8')) if raw else {}
                        elif path in ('/api/job/scene', '/api/session') and q.get('t', [''])[0] not in ('', app.token):
                            return self.send_json(403, {'error': '会话令牌无效'})
                        res = app.api(self, method, path, q, body)
                        if isinstance(res, tuple):
                            return self.send_json(res[0], res[1])
                        return self.send_json(200, res)
                    if path.startswith('/pf/'):
                        parts = path.split('/', 3)
                        if len(parts) < 4:
                            return self.send_json(404, {'error': '无效路径'})
                        folder = app.pids.get(parts[2])
                        if not folder:
                            return self.send_json(404, {'error': '项目未打开'})
                        return self.file(inside(folder, parts[3]), method)
                    top = path.strip('/').split('/', 1)[0]
                    if top in STATIC:
                        return self.file(inside(ROOT, path.strip('/')), method)
                    if path == '/favicon.ico':
                        return self.file(ROOT / 'web' / 'favicon.svg', method)
                    return self.send_json(404, {'error': '未找到'})
                except storage.ConflictError as exc:
                    return self.send_json(409, {'error': str(exc), 'conflict': True})
                except (LookupError, FileNotFoundError) as exc:
                    return self.send_json(404, {'error': str(exc)})
                except FileExistsError as exc:
                    return self.send_json(409, {'error': str(exc)})
                except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
                    app.log(f'400 {path}: {exc!r}')
                    return self.send_json(400, {'error': str(exc) or exc.__class__.__name__})
                except (BrokenPipeError, ConnectionResetError):
                    return
                except OSError as exc:
                    app.log(f'500 {path}: {exc!r}')
                    msg = '磁盘空间不足' if getattr(exc, 'errno', None) == 28 else str(exc)
                    return self.send_json(500, {'error': msg})
                except Exception as exc:
                    app.log(f'500 {path}: {traceback.format_exc()}')
                    return self.send_json(500, {'error': '内部错误：' + str(exc)})

            def file(self, p, method):
                if not p.is_file():
                    return self.send_json(404, {'error': '文件不存在'})
                size = p.stat().st_size; ctype = MIME.get(p.suffix.lower()) or mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
                rng = self.headers.get('Range'); start, end = 0, size - 1; code = 200
                if rng and rng.startswith('bytes='):
                    a, _, b = rng[6:].partition('-')
                    try:
                        if a:
                            start = int(a); end = int(b) if b else size - 1
                        else:
                            start = max(0, size - int(b))
                        end = min(end, size - 1)
                        if start > end:
                            raise ValueError
                        code = 206
                    except ValueError:
                        self.send_response(416); self.send_header('Content-Range', f'bytes */{size}'); self.send_header('Content-Length', '0'); self.end_headers(); return
                self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(end - start + 1)); self.send_header('Accept-Ranges', 'bytes')
                if code == 206:
                    self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
                cache = 'no-cache' if p.suffix in ('.js', '.html', '.css', '.json') else 'max-age=3600'
                self.send_header('Cache-Control', cache); self.end_headers()
                if method == 'HEAD':
                    return
                with p.open('rb') as f:
                    f.seek(start); left = end - start + 1
                    while left > 0:
                        b = f.read(min(1 << 20, left))
                        if not b:
                            break
                        self.wfile.write(b); left -= len(b)
        return H
