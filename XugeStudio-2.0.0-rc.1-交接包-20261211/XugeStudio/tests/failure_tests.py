"""异常与故障注入测试（真实进程）：导出中途杀掉渲染浏览器、用户取消、整个程序被强制结束后再导出、
磁盘写满（需在 Linux 上以 `unshare -Urm` 运行本脚本的 --disk-full 部分）。结果写入 JSON。"""
import json, os, shutil, signal, subprocess, sys, tempfile, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT))
from studio import storage, browser
from studio.server import App
from studio.exporter import ExportJob
import threading

def scene(seconds=10):
    d = json.loads((ROOT / 'library' / 'examples' / '00_自检.json').read_text(encoding='utf-8')); d['shots'][0]['duration'] = seconds; return d
def mp4s(folder): return sorted(p.name for p in (Path(folder) / 'exports').glob('*.mp4'))
def leftovers(folder): return sorted(p.name for p in (Path(folder) / 'exports').iterdir() if p.name.startswith('.render-'))

def job_case(app, proj, action):
    j = ExportJob(app, proj, storage.read_json(proj / 'project.json'), {'height': 540, 'quality': 'preview', 'name': 'case-' + action}); app.jobs[j.id] = j; j.start()
    while j.expected - j.frame_from < 30 and j.state in ('preparing', 'rendering'): time.sleep(.1)
    if action == 'kill-browser': browser.kill(j.browser) if j.browser else None
    elif action == 'cancel': j.cancel()
    while j.state in ('preparing', 'rendering', 'encoding'): time.sleep(.2)
    return {'state': j.state, 'message': j.message, 'frames_before': j.expected - j.frame_from, 'mp4': mp4s(proj), 'stage_dirs_left': leftovers(proj)}

def main(out):
    res = {}; tmp = Path(tempfile.mkdtemp(prefix='xuge-fail-'))
    proj = storage.new_project(tmp, '故障测试', scene(10)); app = App(0, str(tmp)); threading.Thread(target=app.serve, daemon=True).start()
    try:
        r = job_case(app, proj, 'kill-browser'); r['ok'] = r['state'] == 'failed' and not r['mp4'] and not r['stage_dirs_left']; res['导出中途渲染浏览器被杀'] = r
        r = job_case(app, proj, 'cancel'); r['ok'] = r['state'] == 'cancelled' and not r['mp4'] and not r['stage_dirs_left']; res['导出中途取消'] = r
    finally:
        app.shutdown()
    # 整个程序被强制结束（SIGKILL 整个进程组），再次导出同名成片
    p = subprocess.Popen([sys.executable, '-I', str(ROOT / 'app.py'), '--render', str(proj), '--height', '540', '--quality', 'preview', '--name', '强退测试', '--quiet'], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t0 = time.time()
    while time.time() - t0 < 60 and not leftovers(proj): time.sleep(.2)
    time.sleep(3); os.killpg(p.pid, signal.SIGKILL); p.wait()
    after_kill = {'mp4': mp4s(proj), 'stage_dirs_left': leftovers(proj)}
    p2 = subprocess.run([sys.executable, '-I', str(ROOT / 'app.py'), '--render', str(proj), '--height', '540', '--quality', 'preview', '--name', '强退测试', '--quiet'], capture_output=True, text=True, timeout=600)
    info = json.loads(p2.stdout[p2.stdout.index('{'):]); res['程序被强制结束后重新导出'] = {'after_kill': after_kill, 'rerun_state': info['state'], 'mp4': mp4s(proj), 'stage_dirs_left': leftovers(proj),
        'ok': not after_kill['mp4'] and info['state'] == 'done' and '强退测试.mp4' in mp4s(proj) and not leftovers(proj)}
    shutil.rmtree(tmp, ignore_errors=True)
    Path(out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8'); print(json.dumps(res, ensure_ascii=False, indent=1))
    return 0 if all(v['ok'] for v in res.values()) else 1

def disk_full(out):
    """在只有 1.2 MiB 的 tmpfs 上导出 1080p 成片：应报“磁盘空间不足”，不发布半成品，项目文件完好。"""
    mnt = Path(tempfile.mkdtemp(prefix='xuge-small-')); subprocess.run(['mount', '-t', 'tmpfs', '-o', 'size=1200k', 'tmpfs', str(mnt)], check=True)
    try:
        proj = storage.new_project(mnt, '小磁盘', scene(20)); before = storage.sha(proj / 'project.json')
        app = App(0, str(mnt)); threading.Thread(target=app.serve, daemon=True).start()
        j = ExportJob(app, proj, storage.read_json(proj / 'project.json'), {'height': 1080, 'quality': 'final', 'name': '写满测试'}); app.jobs[j.id] = j; j.start()
        while j.state in ('preparing', 'rendering', 'encoding'): time.sleep(.3)
        app.shutdown()
        r = {'state': j.state, 'message': j.message[:300], 'frames': j.expected - j.frame_from, 'ffmpeg_tail': j.ffmpeg_tail()[-300:], 'mp4': mp4s(proj), 'project_intact': storage.sha(proj / 'project.json') == before, 'stage_dirs_left': leftovers(proj)}
        r['ok'] = j.state == 'failed' and ('空间' in j.message or 'No space' in j.message) and not r['mp4'] and r['project_intact'] and not r['stage_dirs_left']
    finally:
        subprocess.run(['umount', str(mnt)])
    Path(out).write_text(json.dumps({'磁盘写满': r}, ensure_ascii=False, indent=1), encoding='utf-8'); print(json.dumps(r, ensure_ascii=False, indent=1)); return 0 if r['ok'] else 1

if __name__ == '__main__':
    if '--disk-full' in sys.argv: sys.exit(disk_full(sys.argv[-1]))
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else '/tmp/xuge-fail.json'))
