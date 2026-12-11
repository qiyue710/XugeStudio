"""把程序目录打成 ZIP（压缩包内顶层文件夹为 XugeStudio/），自动排除运行时生成的内容。
用法（在 XugeStudio 目录里）：python3 -I 交接/打包.py <输出 ZIP 路径>
排除：data/、runtime/、tools/downloads/、__pycache__/、工程里的 .xuge-* 锁文件与 .xuge-tasks/（与 交接/校验交接包.py 的规则一致）。
打包前请先运行 python3 -I 交接/校验交接包.py --create 更新清单（如果交接包内容有改动）。"""
import sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '交接'))
from 校验交接包 import skipped  # noqa: E402  同一套排除规则

STORE = {'.mp4', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.glb', '.zip', '.whl', '.woff', '.woff2', '.mov', '.webm', '.m4a', '.mp3', '.ogg', '.opus', '.aac', '.flac'}


def main():
    if len(sys.argv) < 2:
        print(__doc__); return 2
    out = Path(sys.argv[1]).resolve()
    if out.exists():
        print('输出文件已存在，不覆盖：' + str(out)); return 2
    n = 0; total = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for p in sorted(ROOT.rglob('*')):
            rel = p.relative_to(ROOT)
            if skipped(rel) or (p.is_file() and p.resolve() == out):
                continue
            arc = 'XugeStudio/' + rel.as_posix()
            if p.is_dir():
                if not any(True for _ in p.iterdir()):
                    z.writestr(arc + '/', b'')  # 保留空目录
                continue
            z.write(p, arc, compress_type=zipfile.ZIP_STORED if p.suffix.lower() in STORE else zipfile.ZIP_DEFLATED)
            n += 1; total += p.stat().st_size
    print(f'已打包 {n} 个文件（原始大小 {total:,} 字节）→ {out}（{out.stat().st_size:,} 字节）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
