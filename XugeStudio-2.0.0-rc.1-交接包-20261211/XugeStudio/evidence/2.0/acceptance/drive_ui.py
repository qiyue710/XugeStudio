# 验收驱动：像用户一样操作冻结版编辑器——AI 场景导入（粘贴 AI 回答）→ 检查 → 导入为新项目 → 保存 → 导出视频。
# 用法：python3 drive_ui.py <程序目录> <场景JSON> <证据输出目录> [高度] [质量]
import json, os, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

root, scene, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
height = sys.argv[4] if len(sys.argv) > 4 else '1080'
quality = sys.argv[5] if len(sys.argv) > 5 else 'final'
out.mkdir(parents=True, exist_ok=True)
port = 18900 + os.getpid() % 90
srv = subprocess.Popen([sys.executable, '-I', str(root / 'app.py'), '--no-window', '--port', str(port)], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
rec = {'scene': scene.name, 'height': height, 'quality': quality, 'steps': []}
def mark(name, t0, **kw):
    rec['steps'].append({'step': name, 'seconds': round(time.time() - t0, 2), **kw}); print(name, round(time.time() - t0, 2), kw if kw else '', flush=True)
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        pg = b.new_page(viewport={'width': 1600, 'height': 960})
        errors = []; pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        S = lambda expr: pg.evaluate('() => { const S = window.__xuge.S; return ' + expr + '; }')
        pg.goto(f'http://127.0.0.1:{port}/web/index.html'); pg.wait_for_selector('text=叙格动画工作室 · 开始', timeout=30000)
        pg.keyboard.press('Escape'); time.sleep(.3)
        # 1) AI 场景导入：把“AI 的回答”整段粘贴（含说明文字与代码块）
        t0 = time.time(); answer = '好的，下面是按说明书生成的场景 JSON：\n```json\n' + scene.read_text(encoding='utf-8') + '\n```\n如需调整请告诉我。'
        pg.click('#btn-ai'); pg.fill('.modal textarea', answer); pg.click('.modal button:text-is("检查")')
        pg.wait_for_selector('.modal >> text=解析成功', timeout=30000); time.sleep(.3)
        summary = pg.inner_text('.modal .hint >> nth=1'); issues = pg.locator('.modal .issue').all_inner_texts()
        pg.screenshot(path=str(out / '01_AI导入检查.png'))
        mark('AI 场景导入·检查', t0, summary=summary, issues=issues)
        t0 = time.time(); pg.select_option('.modal select', 'new'); pg.click('.modal .foot button:text-is("导入")')
        name = json.loads(scene.read_text(encoding='utf-8'))['name']
        pg.wait_for_function(f'window.__xuge.S.doc && window.__xuge.S.doc.name === {json.dumps(name)}', timeout=30000)
        pg.keyboard.press('Control+s'); pg.wait_for_function('!window.__xuge.S.dirty', timeout=15000)
        mark('导入为新项目并保存', t0, path=S('S.path'), shots=S('S.doc.shots.length'), duration=S('S.doc.shots.reduce((a, s) => a + s.duration, 0)'))
        time.sleep(1.5); pg.screenshot(path=str(out / '02_编辑器.png'))
        # 2) 导出视频（与用户点击“导出视频”相同）
        t0 = time.time(); pg.click('#btn-export'); pg.select_option('.modal select >> nth=0', height); pg.select_option('.modal select >> nth=1', quality)
        pg.click('.modal button:text-is("开始导出")'); pg.wait_for_selector('.modal >> text=打开所在文件夹', timeout=1800000)
        msg = pg.inner_text('.modal .body'); pg.click('.modal button:text-is("关闭")')
        mark('导出视频', t0, message=msg[-200:])
        exp = sorted((Path(S('S.path')) / 'exports').glob('*.mp4'), key=lambda x: x.stat().st_mtime)[-1]
        rec['export'] = str(exp); rec['console_errors'] = errors[:20]
        b.close()
finally:
    srv.terminate()
    try: srv.wait(10)
    except Exception: srv.kill()
(out / 'ui_run.json').write_text(json.dumps(rec, ensure_ascii=False, indent=1), encoding='utf-8')
print('OK', rec.get('export'))
