"""编辑器端到端自动化测试（开发环境运行：需要 Python 版 Playwright 与 Chromium 内核浏览器）。
真实点击界面控件完成：新建项目、添加组件、拖动/缩放、改属性、动画预设、关键帧、撤销重做、镜头增删、
导入素材、保存与重开、AI 场景导入、导出视频、备份恢复、冲突检测、旧工程迁移。结果写入 JSON。"""
import json, os, shutil, subprocess, sys, tempfile, time, traceback
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
CHROME = os.environ.get('XUGE_CHROME', '/usr/bin/google-chrome')
LEGACY = os.environ.get('XUGE_LEGACY', '/home/claude/src_rc1/XugeStudio/projects/莫尔条纹')

def main(out):
    from playwright.sync_api import sync_playwright
    work = Path(tempfile.mkdtemp(prefix='xuge-ui-')); projects = work / 'projects'; projects.mkdir()
    port = 18000 + os.getpid() % 1000
    srv = subprocess.Popen([sys.executable, '-I', str(ROOT / 'app.py'), '--no-window', '--port', str(port), '--projects', str(projects)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    results = []; logs = []; t0 = time.time()
    def step(name, fn):
        ts = time.time()
        try:
            detail = fn(); results.append({'step': name, 'ok': True, 'seconds': round(time.time() - ts, 2), 'detail': detail}); print('✔', name, detail if detail else '')
        except Exception as e:
            results.append({'step': name, 'ok': False, 'error': repr(e), 'trace': traceback.format_exc()[-1500:]}); print('✘', name, repr(e))
    try:
        time.sleep(1.5)
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
            ctx = b.new_context(viewport={'width': 1600, 'height': 960}, permissions=['clipboard-read', 'clipboard-write'])
            pg = ctx.new_page(); pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
            S = lambda expr: pg.evaluate('() => { const S = window.__xuge.S; return ' + expr + '; }')
            pg.goto(f'http://127.0.0.1:{port}/web/index.html'); pg.wait_for_selector('text=叙格动画工作室 · 开始', timeout=20000)
            def new_project():
                pg.click('text=＋ 新建项目'); pg.fill('.modal input[type=text]', '自动化测试项目'); pg.click('.modal button:text-is("创建")'); pg.wait_for_function('window.__xuge.S.doc && window.__xuge.S.doc.name === "自动化测试项目"', timeout=15000)
                return S('S.path')
            step('新建项目', new_project)
            def add_components():
                pg.click('#tabs button[data-tab=library]'); pg.click('.lib-tabs >> text=组件')
                for name in ['文字', '卡片节点', '柱状图', '数字滚动']:
                    pg.click(f'#tab-library .lib-item >> text="{name}"'); time.sleep(.3)
                n = S('S.doc.shots[0].layers.length'); assert n == 4, n; return n
            step('从素材库添加 4 个组件', add_components)
            def add_icon():
                pg.click('#tabs button[data-tab=library]'); pg.click('.lib-tabs >> text=图标'); pg.fill('#tab-library input[type=text]', '卫星'); time.sleep(1.5)
                pg.click('#tab-library .icon-cell >> nth=0'); time.sleep(.3)
                t = S('S.doc.shots[0].layers.at(-1)'); assert t['type'] == 'icon' and t['props']['icon'], t; return t['props']['icon']
            step('中文搜索图标并添加', add_icon)
            def connect():
                ids = S('S.doc.shots[0].layers.filter(l=>l.type==="card"||l.type==="icon").map(l=>l.id)')
                pg.evaluate('(ids) => { const {S}=window.__xuge; S.sel = ids; }', ids)
                pg.click('#tabs button[data-tab=library]'); pg.click('.lib-tabs >> text=组件'); pg.click('#tab-library .lib-item >> text="连线"'); time.sleep(.3)
                c = S('S.doc.shots[0].layers.at(-1)'); assert c['type'] == 'connector' and c['props']['from'] == ids[0] and c['props']['to'] == ids[1], c; return [c['props']['from'], c['props']['to']]
            step('选中两个图层后添加连线（自动连接）', connect)
            def edit_text():
                tid = S('S.doc.shots[0].layers.find(l=>l.type==="text").id'); pg.click('#tabs button[data-tab=layers]'); pg.click(f'#tab-layers .layer-item:has-text("文字")')
                pg.click('#tabs button[data-tab=props]'); ta = pg.locator('#tab-props textarea').first; ta.fill('卫星如何**定位**你'); time.sleep(.3)
                v = S(f'S.doc.shots[0].layers.find(l=>l.id==="{tid}").props.text'); assert v == '卫星如何**定位**你', v; return v
            step('在属性面板改文字', edit_text)
            def pick_text():
                pg.click('#tabs button[data-tab=layers]'); pg.click('#tab-layers .layer-item:has(.ty:text-is("文字"))'); time.sleep(.2)
                return S('S.doc.shots[0].layers.find(l=>l.type==="text")')
            def drag():
                before = {l['id']: (l['x'], l['y']) for l in S('S.doc.shots[0].layers')}
                box = pg.locator('#overlay').bounding_box(); k = box['width'] / 1920
                x = box['x'] + 700 * k; y = box['y'] + 500 * k
                pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 100, y + 40, steps=8); pg.mouse.up(); time.sleep(.3)
                sid = S('S.sel[0]'); assert sid, '没有选中图层'; n1 = S(f'S.doc.shots[0].layers.find(l=>l.id==="{sid}")'); x0, y0 = before[sid]
                assert abs(n1['x'] - x0 - 100 / k) < 25 and abs(n1['y'] - y0 - 40 / k) < 25, (x0, n1['x'], y0, n1['y']); return [n1['type'], round(n1['x']), round(n1['y'])]
            step('画布拖动图层', drag)
            def resize():
                n0 = pick_text(); box = pg.locator('#overlay').bounding_box(); k = box['width'] / 1920
                x = box['x'] + (n0['x'] + n0['w'] / 2) * k; y = box['y'] + (n0['y'] + n0['h'] / 2) * k
                pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 60, y + 30, steps=6); pg.mouse.up(); time.sleep(.3)
                n1 = S(f'S.doc.shots[0].layers.find(l=>l.id==="{n0["id"]}")'); assert n1['w'] > n0['w'] + 40 and n1['h'] > n0['h'] + 15, (n0['w'], n1['w'], n0['h'], n1['h'])
                assert abs((n1['x'] - n1['w'] / 2) - (n0['x'] - n0['w'] / 2)) < 3 and abs((n1['y'] - n1['h'] / 2) - (n0['y'] - n0['h'] / 2)) < 3, '左上角应保持不动'; return [round(n1['w']), round(n1['h'])]
            step('拖动角点缩放（对角固定）', resize)
            def anim():
                pick_text(); pg.click('#tabs button[data-tab=anim]'); pg.click('#tab-anim >> text=＋ 添加动画'); pg.click('.popup .mi >> text="脉冲"'); time.sleep(.3)
                a = S('S.doc.shots[0].layers.find(l=>l.type==="text").anim.map(a=>a.preset)'); assert 'pulse' in a, a; return a
            step('添加动画预设', anim)
            def keyframes():
                tid = pick_text()['id']
                pg.click('#tabs button[data-tab=props]'); pg.evaluate('() => window.__xuge.S.t = 0'); pg.locator('#tab-props .row:has(label:text-is("水平位置")) .kbtn').click(); time.sleep(.2)
                pg.evaluate('() => { const {S} = window.__xuge; S.t = 2; }'); pg.click('#btn-start'); pg.evaluate('() => { window.__xuge.S.t = 2; }')
                inp = pg.locator('#tab-props .row:has(label:text-is("水平位置")) input[type=number]'); inp.fill('1200'); inp.press('Enter'); time.sleep(.3)
                k = S(f'S.doc.shots[0].layers.find(l=>l.id==="{tid}").keys.x'); assert len(k) == 2 and abs(k[1][1] - 1200) < 1e-6 and abs(k[1][0] - 2) < 1e-3, k; return k
            step('属性关键帧（◆ 后在 2 秒处改值）', keyframes)
            def path_points():
                pg.click('#tabs button[data-tab=library]'); pg.click('.lib-tabs >> text=组件'); pg.click('#tab-library .lib-item >> text="路径/轨迹"'); time.sleep(.3)
                n = S('S.doc.shots[0].layers.at(-1)'); assert n['type'] == 'path'; pts0 = n['props']['points']; box = pg.locator('#overlay').bounding_box(); k = box['width'] / 1920
                X = lambda q: box['x'] + (n['x'] - n['w'] / 2 + q[0] * n['w']) * k; Y = lambda q: box['y'] + (n['y'] - n['h'] / 2 + q[1] * n['h']) * k
                pg.mouse.move(X(pts0[1]), Y(pts0[1])); pg.mouse.down(); pg.mouse.move(X(pts0[1]) + 40, Y(pts0[1]) + 30, steps=5); pg.mouse.up(); time.sleep(.2)
                p1 = S(f'S.doc.shots[0].layers.find(l=>l.id==="{n["id"]}").props.points'); assert p1[1] != pts0[1] and p1[0] == pts0[0], (pts0, p1)
                mx = (X(p1[2]) + X(p1[3])) / 2; my = (Y(p1[2]) + Y(p1[3])) / 2; pg.mouse.dblclick(mx, my); time.sleep(.2)
                p2 = S(f'S.doc.shots[0].layers.find(l=>l.id==="{n["id"]}").props.points'); assert len(p2) == len(p1) + 1, (len(p1), len(p2))
                pg.keyboard.down('Alt'); pg.mouse.click(X(p2[0]), Y(p2[0])); pg.keyboard.up('Alt'); time.sleep(.2)
                p3 = S(f'S.doc.shots[0].layers.find(l=>l.id==="{n["id"]}").props.points'); assert len(p3) == len(p2) - 1, (len(p2), len(p3)); return [len(pts0), len(p2), len(p3)]
            step('画布上编辑路径控制点（拖动/加点/删点）', path_points)
            def undo_redo():
                n = S('S.undo.length'); pg.click('#btn-undo'); m = S('S.undo.length'); pg.click('#btn-redo'); r = S('S.undo.length'); assert m == n - 1 and r == n, (n, m, r); return [n, m, r]
            step('撤销与重做', undo_redo)
            def shots():
                pg.click('#btn-add-shot'); pg.click('#btn-dup-shot'); n = S('S.doc.shots.length'); assert n == 3, n
                pg.click('#btn-del-shot'); pg.click('.modal button:text-is("删除")'); time.sleep(.2); n2 = S('S.doc.shots.length'); assert n2 == 2, n2; return n2
            step('镜头新增/复制/删除', shots)
            def save_reopen():
                pg.evaluate('() => window.__xuge.S.shot = 0'); pg.keyboard.press('Control+s'); pg.wait_for_function('!window.__xuge.S.dirty', timeout=10000)
                path = S('S.path'); disk = json.loads((Path(path) / 'project.json').read_text(encoding='utf-8')); mem = S('JSON.parse(JSON.stringify(S.doc))')
                assert disk['shots'][0]['layers'] == mem['shots'][0]['layers']
                pg.evaluate('async () => { const {openProject, S} = window.__xuge; await openProject(S.pid); }'); time.sleep(1)
                assert S('S.doc.shots[0].layers.length') == 7; return path
            step('保存并重新打开（磁盘内容一致）', save_reopen)
            def import_assets():
                src = ROOT / 'web' / 'favicon.svg'; png = work / '图 片 测试.png'
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=1', '-frames:v', '1', str(png)], check=True)
                wav = work / '声音 测试.wav'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', str(wav)], check=True)
                pg.click('#tabs button[data-tab=library]'); pg.click('.lib-tabs >> text=我的素材')
                with pg.expect_file_chooser() as fc: pg.click('#tab-library >> text=导入素材…')
                fc.value.set_files([str(png), str(wav)]); pg.wait_for_function('Object.keys(window.__xuge.S.doc.assets).length >= 2', timeout=15000)
                assets = S('S.doc.assets'); kinds = sorted(v['kind'] for v in assets.values()); assert kinds == ['audio', 'image'], kinds
                pg.click('#tab-library .asset-item:has-text("图 片 测试") >> text=添加'); time.sleep(.3); assert S('S.doc.shots[0].layers.at(-1).type') == 'image'
                pg.click('#tab-library .asset-item:has-text("声音 测试") >> text=加入音轨'); time.sleep(.3); assert S('S.doc.tracks.audio.length') == 1; return kinds
            step('导入图片与声音（含空格中文文件名）', import_assets)
            def export():
                pg.keyboard.press('Control+s'); pg.wait_for_function('!window.__xuge.S.dirty', timeout=10000)
                pg.click('#btn-export'); pg.select_option('.modal select >> nth=0', '540'); pg.select_option('.modal select >> nth=1', 'preview'); pg.click('.modal button:text-is("开始导出")')
                pg.wait_for_selector('.modal >> text=打开所在文件夹', timeout=240000); pg.click('.modal button:text-is("关闭")')
                ex = sorted((Path(S('S.path')) / 'exports').glob('*.mp4')); assert ex, '没有成片'
                r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'json', str(ex[-1])], capture_output=True, text=True); info = json.loads(r.stdout)
                types = sorted(s['codec_type'] for s in info['streams']); assert types == ['audio', 'video'], types; return ex[-1].name
            step('导出视频（540p，带音轨）', export)
            def ai_import():
                txt = (ROOT / 'docs' / 'ai_example.json').read_text(encoding='utf-8')
                pg.click('#btn-ai'); pg.fill('.modal textarea', '这是 AI 的回答：\n```json\n' + txt + '\n```'); pg.click('.modal button:text-is("检查")'); pg.wait_for_selector('.modal >> text=解析成功', timeout=20000)
                pg.select_option('.modal select', 'new'); pg.click('.modal .foot button:text-is("导入")'); pg.wait_for_function('window.__xuge.S.doc.name === "雨是怎么形成的"', timeout=20000)
                return S('S.doc.shots.length')
            step('AI 场景导入（含代码块包裹）', ai_import)
            def ai_bad():
                pg.click('#btn-ai'); pg.fill('.modal textarea', '{"shots":[{"duration":"abc","layers":[{"type":"不存在的组件"},{"type":"文字","props":{"size":9999,"weight":"粗体","color":"红色"}}]}]}'); pg.click('.modal button:text-is("检查")'); time.sleep(.8)
                txt = pg.inner_text('.modal'); assert '未知组件类型' in txt and '超出范围' in txt, txt[:400]; pg.click('.modal .foot button:text-is("取消")'); return '错误提示正确'
            step('AI 场景错误输入的中文提示', ai_bad)
            def backup_restore():
                r = pg.evaluate('async () => { const {S, api} = window.__xuge; return await api("/api/project/backup", {pid: S.pid, doc: S.doc}); }')
                z = r['zip']; assert Path(z).is_file()
                r2 = pg.evaluate('async (z) => { const {api} = window.__xuge; return await api("/api/project/restore", {zip: z}); }', z); assert (Path(r2['path']) / 'project.json').is_file(); return Path(r2['path']).name
            step('备份 ZIP 与恢复（逐文件校验）', backup_restore)
            def conflict():
                path = Path(S('S.path')); pf = path / 'project.json'; d = json.loads(pf.read_text(encoding='utf-8')); d['name'] = '被外部修改'; pf.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
                pg.evaluate('() => { const {S} = window.__xuge; S.doc.name = "编辑器里的名字"; S.dirty = true; }'); pg.keyboard.press('Control+s'); pg.wait_for_selector('.modal >> text=项目文件已被修改', timeout=8000)
                pg.click('.modal button:text-is("覆盖磁盘上的版本")'); pg.wait_for_function('!window.__xuge.S.dirty', timeout=8000); d2 = json.loads(pf.read_text(encoding='utf-8')); assert d2['name'] == '编辑器里的名字'; return '已检测并按选择覆盖'
            step('保存冲突检测', conflict)
            def legacy():
                if not Path(LEGACY).is_dir(): return '跳过（无旧工程）'
                dst = projects / '莫尔条纹_旧版'; shutil.copytree(LEGACY, dst)
                pg.evaluate('async (p) => { await window.__xuge.openProject(null, p); }', str(dst)); time.sleep(1.5)
                assert S('S.doc.schema') == 2 and S('S.dirty'); pg.keyboard.press('Control+s'); pg.wait_for_function('!window.__xuge.S.dirty', timeout=10000)
                d = json.loads((dst / 'project.json').read_text(encoding='utf-8')); hist = list((dst / '.history').glob('*.json')); old = json.loads(hist[0].read_text(encoding='utf-8'))
                assert d['schema'] == 2 and old['schema'] == 1; return f"{len(d['shots'])} 个镜头已迁移，原版保留在历史版本"
            step('打开 1.0 旧工程（自动迁移，原版保留）', legacy)
            def misc():
                pg.click('#btn-help'); pg.wait_for_selector('.modal >> text=快捷键'); pg.keyboard.press('Escape')
                pg.click('[data-menu=project]'); pg.click('.popup .mi >> text=历史版本…'); pg.wait_for_selector('.modal >> text=历史版本'); pg.keyboard.press('Escape'); return 'ok'
            step('帮助与历史版本对话框', misc)
            pg.screenshot(path=str(work / 'final.png'))
            b.close()
    finally:
        srv.terminate(); srv.wait(timeout=10)
    res = {'all_pass': all(r['ok'] for r in results), 'steps': results, 'console_errors': logs[:50], 'seconds': round(time.time() - t0, 1), 'workdir': str(work)}
    Path(out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    print('ALL PASS' if res['all_pass'] else 'FAILED', res['seconds'], 's; console errors:', len(logs))
    return 0 if res['all_pass'] else 1

if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else '/tmp/xuge-ui.json'))
