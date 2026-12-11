"""开发者工具：根据当前组件库生成 docs/组件目录.md、docs/AI场景规范.md 与 library/catalog.json。
需要能启动无头浏览器（开发环境）。普通使用不需要运行它——编辑器里的“复制给 AI 的说明书”会实时生成同样内容。"""
import json, subprocess, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def main():
    from playwright.sync_api import sync_playwright
    port = 18999
    srv = subprocess.Popen([sys.executable, '-I', str(ROOT / 'app.py'), '--no-window', '--port', str(port)], cwd=ROOT)
    time.sleep(1.5)
    try:
        with sync_playwright() as p:
            exe = sys.argv[1] if len(sys.argv) > 1 else None
            b = p.chromium.launch(**({'executable_path': exe} if exe else {}), args=['--no-sandbox'])
            pg = b.new_page(); pg.goto(f'http://127.0.0.1:{port}/web/catalog.html'); pg.wait_for_function('window.catalogReady')
            cat = pg.evaluate('window.catalog()')
            tpl = (ROOT / 'docs' / 'AI场景规范模板.md').read_text(encoding='utf-8'); zh = json.loads((ROOT / 'library' / 'icons' / 'zh.json').read_text(encoding='utf-8'))
            ex = json.loads((ROOT / 'docs' / 'ai_example.json').read_text(encoding='utf-8'))
            spec, md = pg.evaluate('async ([t,z,e]) => { const c = await import("/web/engine/catalog.js"); return [c.buildSpec(t,z,e), c.catalogMarkdown()]; }', [tpl, zh, ex])
            b.close()
    finally:
        srv.terminate(); srv.wait()
    (ROOT / 'library' / 'catalog.json').write_text(json.dumps(cat, ensure_ascii=False, indent=1), encoding='utf-8')
    (ROOT / 'docs' / 'AI场景规范.md').write_text(spec, encoding='utf-8')
    (ROOT / 'docs' / '组件目录.md').write_text('# 组件目录（自动生成）\n\n' + md, encoding='utf-8')
    print('components', len(cat['components']), 'presets', len(cat['presets']), 'spec chars', len(spec))
if __name__ == '__main__':
    main()
