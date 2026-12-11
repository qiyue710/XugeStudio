"""完整回归（开发环境，Linux）：单元测试、引擎确定性、旧工程保真度、编辑器端到端（联网/断网）、故障注入、磁盘写满、自检、冻结校验。
结果写入 evidence/2.0/regression.json。需要：Python 版 Playwright、Chromium 内核浏览器、FFmpeg、numpy、unshare。"""
import json, os, subprocess, sys, time, base64, io, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / 'evidence' / '2.0'; OUT.mkdir(parents=True, exist_ok=True)
CHROME = os.environ.get('XUGE_CHROME', '/usr/bin/google-chrome'); PY = sys.executable
def run(cmd, timeout=1800, **kw):
    t = time.time(); r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout, **kw); return r, round(time.time() - t, 1)

def engine_checks():
    """引擎确定性（两次独立会话同一帧逐像素相同）+ 旧工程迁移保真度（与 1.0.1 成片对比 PSNR）。"""
    import numpy as np
    from playwright.sync_api import sync_playwright
    port = 18900; srv = subprocess.Popen([PY, '-I', 'app.py', '--no-window', '--port', str(port)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1.5)
    res = {}
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
            ex = json.loads((ROOT / 'docs' / 'ai_example.json').read_text(encoding='utf-8')); hashes = []
            for k in range(2):
                pg = b.new_page(); pg.goto(f'http://127.0.0.1:{port}/web/selftest.html'); pg.wait_for_function('window.ready')
                r = pg.evaluate('async (d) => { const v = XE.validateScene(d); const out = await window.renderAt(v.doc, [1.3, 7.2], {strict: true}); return out.map(o => o.url); }', ex)
                import hashlib; hashes.append([hashlib.sha256(base64.b64decode(u.split(',')[1])).hexdigest() for u in r]); pg.close()
            res['确定性'] = {'ok': hashes[0] == hashes[1], 'frames': hashes}
            fid = {}
            for d in sorted((ROOT / 'projects').iterdir()):
                old = sorted((d / 'exports').glob('*-1.0.1.mp4'))
                if not old: continue
                import urllib.request
                info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{port}/api/project?path=' + urllib.parse.quote(str(d))).read())
                dur = sum(s['duration'] for s in info['doc']['shots']); fps = info['doc'].get('fps', 24); times = [round(dur * f * fps) / fps for f in (.3, .62, .93)]  # 对齐到整帧
                pg = b.new_page(); pg.goto(f'http://127.0.0.1:{port}/web/selftest.html'); pg.wait_for_function('window.ready')
                pg.evaluate(f"(pid) => {{ window.__projectBase = '/pf/' + pid + '/'; window.assets.peaksUrl = k => `/api/peaks?pid=${{pid}}&asset=${{encodeURIComponent(k)}}`; }}", info['pid'])
                urls = pg.evaluate('async ([d, t]) => { const v = XE.validateScene(d, {assetsOptional: true}); const out = await window.renderAt(v.doc, t, {strict: true}); return out.map(o => o.url); }', [info['doc'], times]); pg.close()
                ps = []; ss = []
                for t, u in zip(times, urls):
                    new = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], input=base64.b64decode(u.split(',')[1]), capture_output=True).stdout, np.uint8).astype(float)
                    ref = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(old[0]), '-vf', f'select=eq(n\\,{round(t * fps)})', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout, np.uint8).astype(float)
                    mse = ((new - ref) ** 2).mean(); ps.append(round(float(10 * np.log10(255 ** 2 / max(mse, 1e-9))), 2))
                    from skimage.metrics import structural_similarity
                    from skimage.transform import resize
                    g = lambda a: resize(a.reshape(1080, 1920, 3).mean(axis=2) / 255, (270, 480), anti_aliasing=True)
                    ss.append(round(float(structural_similarity(g(new), g(ref), data_range=1.0)), 3))
                fid[d.name] = {'times': times, 'psnr_db': ps, 'ssim_480p': ss}
            res['旧工程保真度'] = {'ok': all(min(v['ssim_480p']) >= 0.9 for v in fid.values()), 'projects': fid, 'note': '以 480p 灰度结构相似度 SSIM ≥ 0.90 判为同一画面；PSNR 受字体抗锯齿与亚像素位置影响，仅供参考'}
            b.close()
    finally:
        srv.terminate(); srv.wait()
    return res

def main():
    report = {'started': time.strftime('%Y-%m-%d %H:%M:%S'), 'platform': sys.platform, 'python': sys.version.split()[0]}
    r, s = run([PY, '-I', 'tools/freeze.py']); report['冻结校验'] = {'ok': r.returncode == 0, 'out': (r.stdout + r.stderr).strip()[-400:], 'seconds': s}
    r, s = run([PY, '-I', 'tests/backend_tests.py']); report['后端单元测试'] = {'ok': r.returncode == 0, 'tail': r.stderr.strip().splitlines()[-3:], 'seconds': s}
    t = time.time(); eng = engine_checks(); report.update(eng); report['引擎检查耗时'] = round(time.time() - t, 1)
    r, s = run([PY, 'tests/ui_flow.py', str(OUT / 'ui-flow.json')]); report['编辑器端到端（联网）'] = {'ok': r.returncode == 0, 'tail': r.stdout.strip().splitlines()[-1:], 'seconds': s}
    r, s = run(['unshare', '-Urn', 'sh', '-c', f'{PY} tests/lo_up.py && {PY} tests/ui_flow.py {OUT / "ui-flow-offline.json"}']); report['编辑器端到端（断网，仅回环）'] = {'ok': r.returncode == 0, 'tail': r.stdout.strip().splitlines()[-1:], 'seconds': s}
    r, s = run([PY, '-I', 'tests/failure_tests.py', str(OUT / 'failure.json')]); report['故障注入'] = {'ok': r.returncode == 0, 'seconds': s, 'detail': json.loads((OUT / 'failure.json').read_text(encoding='utf-8')) if (OUT / 'failure.json').exists() else None}
    r, s = run(['unshare', '-Urm', PY, '-I', 'tests/failure_tests.py', '--disk-full', str(OUT / 'disk-full.json')]); report['磁盘写满'] = {'ok': r.returncode == 0, 'seconds': s, 'detail': json.loads((OUT / 'disk-full.json').read_text(encoding='utf-8')) if (OUT / 'disk-full.json').exists() else None}
    r, s = run([PY, '-I', 'app.py', '--self-test']); report['自检（真实导出 2 秒视频）'] = {'ok': r.returncode == 0, 'seconds': s, 'detail': json.loads(r.stdout[r.stdout.index('{'):]) if '{' in r.stdout else r.stdout[-300:]}
    report['all_pass'] = all(v.get('ok') for k, v in report.items() if isinstance(v, dict) and 'ok' in v)
    report['finished'] = time.strftime('%Y-%m-%d %H:%M:%S')
    (OUT / 'regression.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({k: (v['ok'] if isinstance(v, dict) and 'ok' in v else v) for k, v in report.items() if k not in ('started',)}, ensure_ascii=False, indent=1))
    return 0 if report['all_pass'] else 1
if __name__ == '__main__':
    import urllib.parse
    sys.exit(main())
