"""叙格动画工作室 2.0 启动入口。

    python app.py                      启动本地服务并打开编辑器窗口
    python app.py --render 项目文件夹   命令行导出（不开窗口），可加 --height 720 --name 成片名 --quality preview
    python app.py --self-test          自检：运行环境、字体、图标库，并真实导出一段 2 秒测试视频
    python app.py --check 项目文件夹    检查项目结构与素材完整性
"""
import argparse
import json
import os
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from studio import storage, media, browser  # noqa: E402
from studio.version import VERSION  # noqa: E402


def existing_server():
    p = ROOT / 'data' / 'server.json'
    try:
        info = json.loads(p.read_text(encoding='utf-8'))
        with urllib.request.urlopen(f"http://127.0.0.1:{info['port']}/api/ping", timeout=1.5) as r:
            if json.loads(r.read()).get('app') == 'XugeStudio':
                return info['port']
    except Exception:
        return None


def start(port=0, projects=None, app_mode=False):
    from studio.server import App
    app = App(port, projects, app_mode)
    threading.Thread(target=app.serve, daemon=True).start()
    return app


def wait_job(app, job, quiet=False):
    last = ''
    while job.state in ('preparing', 'rendering', 'encoding'):
        time.sleep(.5)
        if not quiet and job.message != last:
            last = job.message; print(f'  {job.progress:5.1f}%  {job.message}', flush=True)
    return job.info()


def cmd_render(a):
    folder = Path(a.render).resolve(); res = storage.load_project(folder)
    if res.get('legacy'):
        raise SystemExit('这是 1.0 旧工程：请先在编辑器中打开并保存一次（自动迁移为 2.0 格式），再用命令行导出。')
    app = start(0, a.projects)
    from studio.exporter import ExportJob
    opts = {'height': a.height, 'quality': a.quality}
    if a.name:
        opts['name'] = a.name
    if a.shots:
        s0, _, s1 = a.shots.partition('-'); opts['fromShot'] = int(s0) - 1; opts['toShot'] = int(s1 or s0) - 1
    job = ExportJob(app, folder, res['doc'], opts); app.jobs[job.id] = job; job.start()
    info = wait_job(app, job, a.quiet); app.shutdown()
    print(json.dumps(info, ensure_ascii=False, indent=1))
    return 0 if info['state'] == 'done' else 1


def cmd_check(a):
    folder = Path(a.check).resolve(); res = storage.load_project(folder); doc = res['doc']
    out = {'project': doc.get('name'), 'schema': doc.get('schema'), 'legacy': bool(res.get('legacy')), 'missing_assets': [] if res.get('legacy') else storage.missing_assets(doc, folder),
           'shots': len(doc.get('shots', [])), 'recoveredFrom': res.get('recoveredFrom')}
    print(json.dumps(out, ensure_ascii=False, indent=1)); return 0 if not out['missing_assets'] else 1


def cmd_selftest(a):
    report = {'version': VERSION, 'python': sys.version.split()[0], 'platform': sys.platform, 'root': str(ROOT)}
    ok = True
    report['ffmpeg'] = media.ffmpeg_path(); report['browser'] = browser.find_browser()
    fonts = sorted(p.name for p in (ROOT / 'web' / 'fonts').glob('*.otf')); report['fonts'] = fonts
    icons = sorted(p.name for p in (ROOT / 'library' / 'icons').glob('*.json')); report['icon_files'] = icons
    for k, cond in [('ffmpeg', report['ffmpeg']), ('browser', report['browser']), ('fonts', len(fonts) >= 5), ('icons', 'tb.json' in icons)]:
        if not cond:
            ok = False; report.setdefault('problems', []).append(k)
    if ok and not a.no_render:
        import shutil
        import tempfile
        tmp = Path(tempfile.mkdtemp(prefix='xuge-selftest-', dir=str(ROOT / 'data')))
        try:
            doc = json.loads((ROOT / 'library' / 'examples' / '00_自检.json').read_text(encoding='utf-8'))
            d = storage.new_project(tmp, '自检项目', doc)
            app = start(0, str(tmp))
            from studio.exporter import ExportJob
            job = ExportJob(app, d, storage.read_json(d / 'project.json'), {'height': 540, 'quality': 'preview', 'name': '自检'}); app.jobs[job.id] = job; job.start()
            info = wait_job(app, job, True); app.shutdown(); report['render'] = {k: info[k] for k in ('state', 'message', 'elapsed')}; report['render']['gpu_renderer'] = getattr(job, 'gpu', None)
            if info['state'] == 'done':
                pr = media.probe(info['result']['file']); report['render']['probe'] = pr
                if not (pr['video'] and pr['width'] == 960 and pr['height'] == 540 and abs((pr['duration'] or 0) - 2) < .2):
                    ok = False
            else:
                ok = False
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    report['ok'] = ok
    out = json.dumps(report, ensure_ascii=False, indent=1); print(out)
    try:
        (ROOT / 'data' / 'logs').mkdir(parents=True, exist_ok=True); (ROOT / 'data' / 'logs' / 'self-test.json').write_text(out, encoding='utf-8')
    except Exception:
        pass
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser(description='叙格动画工作室 ' + VERSION)
    ap.add_argument('--render'); ap.add_argument('--height', type=int, default=1080); ap.add_argument('--name'); ap.add_argument('--quality', default='final', choices=['final', 'preview'])
    ap.add_argument('--shots', help='只导出部分镜头，如 2-4'); ap.add_argument('--quiet', action='store_true')
    ap.add_argument('--check'); ap.add_argument('--self-test', action='store_true'); ap.add_argument('--no-render', action='store_true')
    ap.add_argument('--projects', help='项目文件夹（默认 projects）'); ap.add_argument('--port', type=int, default=0); ap.add_argument('--no-window', action='store_true')
    a = ap.parse_args()
    (ROOT / 'data').mkdir(exist_ok=True)
    if a.render:
        return cmd_render(a)
    if a.check:
        return cmd_check(a)
    if a.self_test:
        return cmd_selftest(a)
    port = existing_server()
    if port and not a.no_window:
        browser.open_editor(f'http://127.0.0.1:{port}/web/index.html'); return 0
    from studio.server import App
    app = App(a.port, a.projects, app_mode=not a.no_window)
    storage.atomic_json(ROOT / 'data' / 'server.json', {'port': app.port, 'pid': os.getpid(), 'version': VERSION})
    url = f'http://127.0.0.1:{app.port}/web/index.html'
    print('叙格动画工作室', VERSION, url, flush=True)
    if not a.no_window:
        browser.open_editor(url)
    try:
        app.serve()
    except KeyboardInterrupt:
        pass
    finally:
        try:
            (ROOT / 'data' / 'server.json').unlink()
        except OSError:
            pass
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except BaseException:  # 无控制台（pythonw）时也留下原因，供“诊断”与排查
        import traceback
        try:
            (ROOT / 'data' / 'logs').mkdir(parents=True, exist_ok=True)
            with (ROOT / 'data' / 'logs' / 'startup-error.log').open('a', encoding='utf-8') as f:
                f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + VERSION + ' ' + ' '.join(sys.argv[1:]) + '\n' + traceback.format_exc() + '\n')
        except Exception:
            pass
        raise
