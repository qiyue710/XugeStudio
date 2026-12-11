# 模拟 Windows pythonw：sys.stdout/stderr 为 None，验证后台服务可启动并正常响应
import sys, runpy, threading, time, json, urllib.request, os
root = sys.argv[1]
sys.stdout = None; sys.stderr = None
sys.argv = [os.path.join(root, 'app.py'), '--no-window', '--projects', sys.argv[2]]
t = threading.Thread(target=lambda: runpy.run_path(os.path.join(root, 'app.py'), run_name='__main__'), daemon=True)
t.start()
res = {}
for i in range(60):
    time.sleep(.25)
    try:
        info = json.load(open(os.path.join(root, 'data', 'server.json'), encoding='utf-8')); port = info['port']
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/api/ping', timeout=2) as r: res['ping'] = json.loads(r.read())
        break
    except Exception as e:
        res['err'] = repr(e)
try:
    with urllib.request.urlopen(f'http://127.0.0.1:{port}/web/index.html', timeout=2) as r: res['index'] = r.status
    with urllib.request.urlopen(f'http://127.0.0.1:{port}/api/session', timeout=2) as r: s = json.loads(r.read()); res['session_tools'] = s['tools']
    try:
        urllib.request.urlopen(f'http://127.0.0.1:{port}/web/nope.js', timeout=2)
    except urllib.error.HTTPError as e: res['404'] = e.code
    req = urllib.request.Request(f'http://127.0.0.1:{port}/api/projects', headers={'Host': 'evil.example'})
    try: urllib.request.urlopen(req, timeout=2); res['host_check'] = 'NOT BLOCKED'
    except urllib.error.HTTPError as e: res['host_check'] = e.code
    req = urllib.request.Request(f'http://127.0.0.1:{port}/api/shutdown', data=b'{}', headers={'X-Xuge-Token': s['token'], 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=2) as r: res['shutdown'] = r.status
except Exception as e:
    res['err2'] = repr(e)
time.sleep(1)
open('/tmp/pythonw_sim.json', 'w').write(json.dumps(res, ensure_ascii=False))
