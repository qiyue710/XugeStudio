# 把随包的 1.0 工程迁移为 2.0 格式保存（原文件自动进入 .history），与用户在编辑器中打开并保存的效果相同
import sys, json, threading, http.server, functools
sys.path.insert(0, '/home/claude/xs2/XugeStudio')
from pathlib import Path
from studio import storage
from playwright.sync_api import sync_playwright
ROOT = Path('/home/claude/xs2/XugeStudio')
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = b.new_page()
    pg.goto(f'http://127.0.0.1:{srv.server_address[1]}/web/selftest.html'); pg.wait_for_function('window.ready')
    for d in sorted((ROOT / 'projects').iterdir()):
        r = storage.load_project(d)
        if not r.get('legacy'): print('skip', d.name); continue
        out = pg.evaluate('([doc, plates]) => { const m = XE.migrateLegacy(doc, {plates}); const v = XE.validateScene(m.doc, {assetsOptional: true}); return {doc: v.doc, report: m.report, errors: v.issues.filter(i => i.level === "error")}; }', [r['doc'], r.get('plates', {})])
        sha = storage.save_project(d, out['doc'], r['sha'])
        print(d.name, 'shots', len(out['doc']['shots']), 'plates', list(r.get('plates', {}).keys()), 'report', out['report'], 'errors', out['errors'][:3])
    b.close()
