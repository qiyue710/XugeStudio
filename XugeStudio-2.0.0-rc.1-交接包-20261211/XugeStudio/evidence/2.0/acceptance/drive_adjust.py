# 验收驱动（第二步）：在冻结版编辑器中打开项目 → 按审片意见修改参数（等同在属性面板里改值）→ 保存 → 重新导出。
# 用法：python3 drive_adjust.py <程序目录> <项目文件夹> <修改脚本.js> <证据目录> [高度] [质量]
import json, os, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

root, proj, js, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
height = sys.argv[5] if len(sys.argv) > 5 else '1080'
quality = sys.argv[6] if len(sys.argv) > 6 else 'final'
out.mkdir(parents=True, exist_ok=True)
port = 18990 + os.getpid() % 9
srv = subprocess.Popen([sys.executable, '-I', str(root / 'app.py'), '--no-window', '--port', str(port)], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
rec = {'project': str(proj), 'adjust': js.name, 'steps': []}
def mark(name, t0, **kw):
    rec['steps'].append({'step': name, 'seconds': round(time.time() - t0, 2), **kw}); print(name, round(time.time() - t0, 2), kw if kw else '', flush=True)
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        pg = b.new_page(viewport={'width': 1600, 'height': 960})
        errors = []; pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(f'http://127.0.0.1:{port}/web/index.html'); pg.wait_for_selector('text=叙格动画工作室 · 开始', timeout=30000)
        pg.keyboard.press('Escape'); time.sleep(.3)
        t0 = time.time()
        pg.evaluate('async p => { await window.__xuge.openProject(null, p); }', str(proj))
        pg.wait_for_function('window.__xuge.S.doc', timeout=30000)
        changes = pg.evaluate('() => { const S = window.__xuge.S; const doc = S.doc; const find = (si, id) => doc.shots[si].layers.find(l => l.id === id); const log = [];\n' + js.read_text(encoding='utf-8') + '\n; S.dirty = true; return log; }')
        pg.evaluate('async () => { await window.__xuge.saveProject(); }'); pg.wait_for_function('!window.__xuge.S.dirty', timeout=15000)
        mark('按审片意见修改并保存', t0, changes=changes)
        t0 = time.time(); pg.click('#btn-export'); pg.select_option('.modal select >> nth=0', height); pg.select_option('.modal select >> nth=1', quality)
        pg.click('.modal button:text-is("开始导出")'); pg.wait_for_selector('.modal >> text=打开所在文件夹', timeout=1800000)
        msg = pg.inner_text('.modal .body'); pg.click('.modal button:text-is("关闭")')
        mark('重新导出', t0, message=msg[msg.find('已完成'):][:120])
        exp = sorted((proj / 'exports').glob('*.mp4'), key=lambda x: x.stat().st_mtime)[-1]
        rec['export'] = str(exp); rec['page_errors'] = errors[:20]
        b.close()
finally:
    srv.terminate()
    try: srv.wait(10)
    except Exception: srv.kill()
(out / ('adjust_' + js.stem + '.json')).write_text(json.dumps(rec, ensure_ascii=False, indent=1), encoding='utf-8')
print('OK', rec.get('export'))
