# 开发用：启动服务，无头打开编辑器，截图并收集控制台错误
import subprocess, sys, time, json, os
from playwright.sync_api import sync_playwright
ROOT='/home/claude/xs2/XugeStudio'
port=int(sys.argv[1]) if len(sys.argv)>1 else 18765
out=sys.argv[2] if len(sys.argv)>2 else '/home/claude/work/t/ui.png'
srv=subprocess.Popen([sys.executable,'-I','app.py','--no-window','--port',str(port),'--projects','/home/claude/work/proj'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
time.sleep(1.5)
logs=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    pg=b.new_page(viewport={'width':1600,'height':960})
    pg.on('console',lambda m: logs.append(m.type+': '+m.text) if m.type in ('error','warning') else None); pg.on('pageerror',lambda e: logs.append('PAGEERROR: '+str(e)))
    pg.goto(f'http://127.0.0.1:{port}/web/index.html'); time.sleep(4)
    pg.screenshot(path=out)
    for step in sys.argv[3:]:
      exec(step)
    b.close()
finally:
  srv.terminate(); srv.wait()
for l in logs[:40]: print(l)
