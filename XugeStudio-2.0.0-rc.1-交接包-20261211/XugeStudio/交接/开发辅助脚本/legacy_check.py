# 旧工程迁移保真度检查：用新引擎渲染迁移后的 1.0 工程，与 1.0.1 成片同一时刻对比
import sys, json, base64, threading, http.server, functools, subprocess
sys.path.insert(0,'/home/claude/xs2/XugeStudio')
from studio import storage
from playwright.sync_api import sync_playwright
SRC='/home/claude/src_rc1/XugeStudio/projects'
ROOT='/home/claude/xs2/XugeStudio'
proj=sys.argv[1]; times=[float(x) for x in sys.argv[2].split(',')]
folder=f'{SRC}/{proj}'
res=storage.load_project(folder)
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p=path.split('?')[0]
        if p.startswith('/proj/'): return folder+'/'+p[6:]
        if p.startswith('/peaks/'):
            from studio import media
            import json as J, tempfile, os
            d=media.peaks(folder, p[7:]); f=tempfile.NamedTemporaryFile('w',suffix='.json',delete=False); J.dump(d,f); f.close(); return f.name
        return ROOT+p
    def log_message(self,*a): pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),H); threading.Thread(target=s.serve_forever,daemon=True).start(); port=s.server_address[1]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    pg=b.new_page(viewport={'width':1920,'height':1080}); logs=[]; pg.on('pageerror',lambda e: logs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{port}/web/selftest.html'); pg.wait_for_function('window.ready')
    pg.evaluate("window.__projectBase='/proj/'; window.assets.peaksUrl = k => '/peaks/' + k;")
    out=pg.evaluate('''async ([doc,plates,times])=>{ const m=XE.migrateLegacy(doc,{plates}); const v=XE.validateScene(m.doc,{assetsOptional:true}); window.__doc=v.doc; const r=await window.renderAt(v.doc,times,{strict:false}); return {r, report:m.report, issues:v.issues.filter(i=>i.level!=='warn').slice(0,10)}; }''',[res['doc'],res.get('plates',{}),times])
    print('plates',res.get('plates')); print('report',out['report']); print('issues',out['issues'][:5])
    for i,r in enumerate(out['r']):
        open(f'new_{i}.png','wb').write(base64.b64decode(r['url'].split(',')[1]))
        if r['missing'] or r['errors']: print('t',r['t'],r['missing'][:3],r['errors'][:3])
    print(logs[:5]); b.close()
mp4=[x for x in __import__('glob').glob(f'{folder}/exports/*.mp4')][0]
for i,t in enumerate(times):
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(t),'-i',mp4,'-frames:v','1',f'old_{i}.png'])
