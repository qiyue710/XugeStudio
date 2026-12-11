"""程序冻结清单：记录全部程序文件（引擎、编辑器、后端、组件库、模板、图标、字体、启动脚本）的 SHA-256。
python tools/freeze.py --create 版本标识   创建（已存在则拒绝）
python tools/freeze.py                     校验当前文件与冻结清单一致"""
import hashlib, json, sys
from datetime import datetime, timezone
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'evidence' / '2.0' / 'freeze.json'
def files():
    out = []
    for pat in ['app.py', '*.cmd', 'studio/*.py', 'tools/*.ps1', 'tools/windows-lock.json', 'tools/freeze.py']:
        out += list(ROOT.glob(pat))
    for d in ['web', 'library', 'extensions']:
        out += [p for p in (ROOT / d).rglob('*') if p.is_file() and '__pycache__' not in p.parts and 'user' not in p.relative_to(ROOT).parts]
    return sorted(set(out))
def digest(p):
    h = hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()
def inventory():
    return {p.relative_to(ROOT).as_posix(): digest(p) for p in files()}
if __name__ == '__main__':
    cur = inventory(); combined = hashlib.sha256(json.dumps(cur, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if '--create' in sys.argv:
        if MANIFEST.exists(): raise SystemExit('已存在冻结清单：' + str(MANIFEST))
        MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(json.dumps({'version': sys.argv[-1], 'frozen_utc': datetime.now(timezone.utc).isoformat(), 'files_count': len(cur), 'inventory_sha256': combined, 'files': cur}, ensure_ascii=False, indent=1), encoding='utf-8')
        print('冻结', len(cur), '个文件', combined)
    else:
        fz = json.loads(MANIFEST.read_text(encoding='utf-8')); diff = sorted(k for k in set(fz['files']) | set(cur) if fz['files'].get(k) != cur.get(k))
        if diff: print('与冻结清单不同：', '，'.join(diff[:30])); sys.exit(1)
        print(f"一致：{len(cur)} 个文件，清单摘要 {fz['inventory_sha256']}")
