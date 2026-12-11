# 开发用：起静态服务 + 无头 Chrome，按场景 JSON 渲染指定时刻为 PNG
import sys, json, base64, threading, http.server, functools, os
from playwright.sync_api import sync_playwright
ROOT = '/home/claude/xs2/XugeStudio'
def serve():
    H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    H.log_message = lambda *a: None
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); return s
def main(scene_path, out_prefix, times, extra=None):
    srv = serve(); port = srv.server_address[1]
    doc = json.load(open(scene_path, encoding='utf8'))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        pg = b.new_page(viewport={'width': 1920, 'height': 1080})
        logs = []; pg.on('console', lambda m: logs.append(m.type + ': ' + m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        pg.goto(f'http://127.0.0.1:{port}/web/selftest.html'); pg.wait_for_function('window.ready')
        if extra: pg.evaluate(f"window.__projectBase = {json.dumps(extra)}")
        res = pg.evaluate('([d,t])=>window.renderAt(d,t,{strict:false})', [doc, times])
        for i, r in enumerate(res):
            open(f'{out_prefix}_{i}.png', 'wb').write(base64.b64decode(r['url'].split(',')[1]))
            if r['missing'] or r['errors']: print('t', r['t'], 'missing', r['missing'][:5], 'errors', r['errors'][:5])
        for l in logs[:30]: print(l)
        b.close()
if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3].split(',')], sys.argv[4] if len(sys.argv) > 4 else None)
