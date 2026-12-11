"""交接包逐文件核对。
用法（在解压出的 XugeStudio 目录里）：
    python3 -I 交接/校验交接包.py            核对：每个文件是否存在、大小与 SHA-256 是否一致，并列出清单外的文件
    python3 -I 交接/校验交接包.py --create   按当前目录重新生成清单（修改交接包内容后使用）
运行时生成的内容不计入清单：data/、runtime/、tools/downloads/、__pycache__/、工程里的 .xuge-* 锁文件与 .xuge-tasks/。"""
import hashlib, json, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / '交接' / '交接包文件清单.json'
SKIP_DIRS = {'data', 'runtime', '__pycache__', '.xuge-tasks'}


def skipped(rel: Path) -> bool:
    parts = rel.parts
    if parts and parts[0] in ('data', 'runtime'):
        return True
    if len(parts) >= 2 and parts[0] == 'tools' and parts[1] == 'downloads':
        return True
    if any(p in SKIP_DIRS for p in parts):
        return True
    return rel.name.startswith('.xuge-') and rel.name.endswith('.lock')


def walk():
    out = {}
    for p in sorted(ROOT.rglob('*')):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT)
        if skipped(rel) or p == MANIFEST:
            continue
        h = hashlib.sha256()
        with p.open('rb') as f:
            for b in iter(lambda: f.read(1 << 20), b''):
                h.update(b)
        out[rel.as_posix()] = [p.stat().st_size, h.hexdigest()]
    return out


def main():
    cur = walk()
    if '--create' in sys.argv:
        total = sum(v[0] for v in cur.values())
        MANIFEST.write_text(json.dumps({'created_utc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'files_count': len(cur),
                                        'total_bytes': total, 'files': cur}, ensure_ascii=False, indent=0), encoding='utf-8')
        print(f'已生成清单：{len(cur)} 个文件，共 {total:,} 字节')
        return 0
    if not MANIFEST.exists():
        print('找不到清单：' + str(MANIFEST)); return 2
    man = json.loads(MANIFEST.read_text(encoding='utf-8'))['files']
    missing = sorted(k for k in man if k not in cur)
    changed = sorted(k for k in man if k in cur and cur[k] != man[k])
    extra = sorted(k for k in cur if k not in man)
    print(f'清单 {len(man)} 个文件：缺失 {len(missing)}，内容不符 {len(changed)}，清单外 {len(extra)}')
    for title, items in (('缺失', missing), ('内容不符', changed), ('清单外（仅提示）', extra)):
        for k in items[:50]:
            print(f'  {title}：{k}')
        if len(items) > 50:
            print(f'  ……另有 {len(items) - 50} 项')
    if missing or changed:
        print('结论：交接包不完整或被改动'); return 1
    print('结论：全部一致')
    return 0


if __name__ == '__main__':
    sys.exit(main())
