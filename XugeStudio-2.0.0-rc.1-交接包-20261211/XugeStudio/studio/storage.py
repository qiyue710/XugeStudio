"""项目存储：原子保存、冲突检测、历史版本、自动保存、素材入库、另存、ZIP 备份与恢复、旧版底片识别。
只使用 Python 标准库，Windows 与 Linux 行为一致。"""
import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
import time
import uuid
import zipfile
from datetime import datetime
from pathlib import Path, PurePosixPath, PureWindowsPath

from .fileops import file_lock, publish_file, rename_new, work_area, check_cancel

ROOT = Path(__file__).resolve().parents[1]
PROJECT_FILE = 'project.json'
HISTORY_KEEP = 30
MAX_DOC_BYTES = 64 * 1024 * 1024
EXTS = {
    'image': {'.png', '.jpg', '.jpeg', '.webp', '.svg', '.bmp', '.gif'},
    'video': {'.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v'},
    'audio': {'.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus'},
    'model': {'.glb'},
}
MAX_ASSET = 4 * 1024 ** 3


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for buf in iter(lambda: f.read(1 << 20), b''):
            h.update(buf)
    return h.hexdigest()


def sha_bytes(b):
    return hashlib.sha256(b).hexdigest()


def replace_retry(src, dst, tries=12):
    # Windows：目标文件被杀毒软件或索引服务短暂占用时 os.replace 会报“拒绝访问”，稍等重试
    for i in range(tries):
        try:
            return os.replace(src, dst)
        except PermissionError:
            if os.name != 'nt' or i == tries - 1:
                raise
            time.sleep(.05 * (i + 1))


def atomic_write(path, data: bytes):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='.' + path.name + '.', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data); f.flush(); os.fsync(f.fileno())
        replace_retry(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def dump(doc):
    return json.dumps(doc, ensure_ascii=False, indent=1, allow_nan=False).encode('utf-8')


def atomic_json(path, doc):
    atomic_write(path, dump(doc))


def read_json(path):
    with Path(path).open('rb') as f:
        data = f.read(MAX_DOC_BYTES + 1)
    if len(data) > MAX_DOC_BYTES:
        raise ValueError('项目文件过大')
    return json.loads(data.decode('utf-8-sig'))


def safe_name(s):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', str(s)).strip(' .')[:72] or '动画项目'
    if re.fullmatch(r'(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', name, re.I):
        name = '_' + name
    return name


def create_dir(parent, label):
    parent = Path(parent); parent.mkdir(parents=True, exist_ok=True)
    for i in range(10000):
        d = parent / (safe_name(label) + (f'_{i + 1}' if i else ''))
        try:
            d.mkdir(); return d
        except FileExistsError:
            pass
    raise ValueError('项目目录重名过多')


def inside(base, rel):
    """把相对路径安全地解析到 base 之内（防止 ../ 与绝对路径越界）。"""
    base = Path(base).resolve()
    if not isinstance(rel, str) or not rel or '\x00' in rel:
        raise ValueError('路径无效')
    if rel.startswith(('/', '\\')) or '\\' in rel or PureWindowsPath(rel).drive or ':' in rel:
        raise ValueError('路径必须是项目内的相对路径')
    p = (base / rel).resolve()
    if p != base and base not in p.parents:
        raise ValueError('路径越出项目文件夹')
    return p


# ------------------------------------------------------------------ 结构安全校验（组件级校验在编辑器里完成）
def check_doc(doc, folder=None):
    if not isinstance(doc, dict):
        raise ValueError('项目内容必须是对象')
    if doc.get('schema') == 1:
        return 'legacy'
    if doc.get('schema') != 2:
        raise ValueError('不支持的项目版本（schema）')
    if not isinstance(doc.get('name'), str) or not 0 < len(doc['name'].strip()) <= 200:
        raise ValueError('项目名称无效')
    if not isinstance(doc.get('shots'), list) or not 1 <= len(doc['shots']) <= 2000:
        raise ValueError('项目需要 1–2000 个镜头')
    assets = doc.get('assets', {})
    if not isinstance(assets, dict):
        raise ValueError('素材表无效')
    for key, meta in assets.items():
        if not re.fullmatch(r'assets/[0-9a-f]{20}\.[a-z0-9]{2,5}', key):
            raise ValueError('素材路径格式无效：' + str(key)[:80])
        if not isinstance(meta, dict) or meta.get('kind') not in EXTS:
            raise ValueError('素材类型无效：' + key)
        if folder is not None:
            inside(folder, key)
    total = 0
    def walk(nodes, depth):
        nonlocal total
        if depth > 32:
            raise ValueError('组合嵌套过深')
        for n in nodes:
            if not isinstance(n, dict) or not isinstance(n.get('type'), str):
                raise ValueError('图层格式无效')
            total += 1
            if isinstance(n.get('children'), list):
                walk(n['children'], depth + 1)
    for s in doc['shots']:
        if not isinstance(s, dict) or not isinstance(s.get('layers'), list):
            raise ValueError('镜头格式无效')
        d = s.get('duration')
        if isinstance(d, bool) or not isinstance(d, (int, float)) or not 0.05 <= d <= 3600:
            raise ValueError('镜头时长无效')
        walk(s['layers'], 0)
    if total > 200000:
        raise ValueError('图层数量过多')
    return 'ok'


# ------------------------------------------------------------------ 项目读写
def project_file(folder):
    return Path(folder) / PROJECT_FILE


def load_project(folder):
    folder = Path(folder).resolve()
    pf = project_file(folder)
    if not pf.is_file():
        raise FileNotFoundError('文件夹中没有 project.json：' + str(folder))
    raw = pf.read_bytes()
    try:
        doc = json.loads(raw.decode('utf-8-sig'))
        kind = check_doc(doc, folder)
    except (ValueError, UnicodeDecodeError) as exc:
        # 主文件损坏：尝试从上一次保存或历史版本恢复（不覆盖原文件）
        alt = latest_good_version(folder)
        if not alt:
            raise ValueError('项目文件已损坏，且没有可用的历史版本：' + str(exc))
        return {'doc': alt[1], 'sha': sha_bytes(raw), 'recoveredFrom': alt[0], 'error': str(exc), 'legacy': alt[1].get('schema') == 1}
    out = {'doc': doc, 'sha': sha_bytes(raw), 'legacy': kind == 'legacy'}
    au = folder / '.autosave.json'
    if au.is_file() and au.stat().st_mtime > pf.stat().st_mtime:
        try:
            a = read_json(au)
            if a.get('baseSha') == out['sha'] and isinstance(a.get('doc'), dict):
                check_doc(a['doc'], folder)
                out['autosave'] = {'time': datetime.fromtimestamp(au.stat().st_mtime).strftime('%Y-%m-%d %H:%M:%S')}
        except Exception:
            pass
    if kind == 'legacy':
        out['plates'] = legacy_plates(doc, folder)
    return out


def latest_good_version(folder):
    folder = Path(folder)
    cands = [folder / 'previous.json'] + sorted((folder / '.history').glob('project-*.json'), reverse=True)
    for c in cands:
        if c.is_file():
            try:
                d = read_json(c); check_doc(d, folder); return (c.name, d)
            except Exception:
                continue
    return None


def save_project(folder, doc, base_sha=None, force=False):
    folder = Path(folder).resolve(); pf = project_file(folder)
    check_doc(doc, folder)
    data = dump(doc)
    if len(data) > MAX_DOC_BYTES:
        raise ValueError('项目文件过大')
    with file_lock(folder / '.xuge-save.lock'):
        if pf.is_file():
            cur = pf.read_bytes(); cur_sha = sha_bytes(cur)
            if base_sha and cur_sha != base_sha and not force:
                raise ConflictError('项目文件已被其他窗口或程序修改')
            if cur_sha != sha_bytes(data):
                hist = folder / '.history'; hist.mkdir(exist_ok=True)
                stamp = datetime.now().strftime('%Y%m%d-%H%M%S-%f')
                atomic_write(hist / f'project-{stamp}.json', cur)
                atomic_write(folder / 'previous.json', cur)
                olds = sorted(hist.glob('project-*.json'))
                for o in olds[:-HISTORY_KEEP]:
                    o.unlink(missing_ok=True)
        atomic_write(pf, data)
    (folder / '.autosave.json').unlink(missing_ok=True)
    return sha_bytes(data)


class ConflictError(Exception):
    pass


def autosave(folder, doc, base_sha):
    folder = Path(folder).resolve(); check_doc(doc, folder)
    atomic_json(folder / '.autosave.json', {'baseSha': base_sha, 'time': time.time(), 'doc': doc})


def read_autosave(folder):
    a = read_json(Path(folder) / '.autosave.json'); check_doc(a['doc'], folder); return a['doc']


def new_project(parent, name, doc):
    d = create_dir(parent, name)
    try:
        doc = dict(doc); doc['name'] = name
        check_doc(doc, d)
        atomic_json(project_file(d), doc)
        (d / 'assets').mkdir(exist_ok=True); (d / 'exports').mkdir(exist_ok=True)
    except BaseException:
        shutil.rmtree(d, ignore_errors=True); raise
    return d


def list_projects(parents):
    out = []
    for parent in parents:
        parent = Path(parent)
        if not parent.is_dir():
            continue
        for d in sorted(parent.iterdir()):
            pf = d / PROJECT_FILE
            if d.is_dir() and not d.name.startswith('.') and pf.is_file():
                try:
                    doc = read_json(pf)
                    out.append({'path': str(d.resolve()), 'name': doc.get('name', d.name), 'schema': doc.get('schema'), 'shots': len(doc.get('shots', [])),
                                'duration': round(sum(float(s.get('duration', 0)) for s in doc.get('shots', []) if isinstance(s, dict)), 2),
                                'modified': datetime.fromtimestamp(pf.stat().st_mtime).strftime('%Y-%m-%d %H:%M'), 'mtime': pf.stat().st_mtime,
                                'exports': sorted(p.name for p in (d / 'exports').glob('*.mp4')) if (d / 'exports').is_dir() else []})
                except Exception as exc:
                    out.append({'path': str(d.resolve()), 'name': d.name, 'broken': str(exc)[:200]})
    out.sort(key=lambda x: -x.get('mtime', 0))
    return out


# ------------------------------------------------------------------ 素材入库：按内容摘要命名，重复导入不重复占用空间
def kind_of(name):
    ext = Path(name).suffix.lower()
    for k, v in EXTS.items():
        if ext in v:
            return k
    return None


def import_asset_stream(folder, filename, stream, length=None):
    folder = Path(folder).resolve(); kind = kind_of(filename)
    if not kind:
        raise ValueError('不支持的素材格式：' + Path(filename).suffix)
    adir = folder / 'assets'; adir.mkdir(exist_ok=True)
    h = hashlib.sha256(); tmp = adir / ('.import-' + uuid.uuid4().hex + '.tmp'); size = 0
    try:
        with tmp.open('xb') as out:
            while True:
                want = 1 << 20 if length is None else min(1 << 20, length - size)
                if want <= 0:
                    break
                b = stream.read(want)
                if not b:
                    break
                size += len(b)
                if size > MAX_ASSET:
                    raise ValueError('素材超过 4 GiB')
                h.update(b); out.write(b)
            out.flush(); os.fsync(out.fileno())
        if length is not None and size != length:
            raise ValueError('上传中断，素材不完整')
        if size == 0:
            raise ValueError('素材为空')
        digest = h.hexdigest(); key = 'assets/' + digest[:20] + Path(filename).suffix.lower()
        dest = inside(folder, key)
        if dest.exists():
            if sha(dest) != digest:
                raise ValueError('已有同名素材但内容不一致：' + dest.name)
        else:
            replace_retry(tmp, dest)
        return {'key': key, 'kind': kind, 'name': Path(filename).name, 'size': size, 'sha256': digest}
    finally:
        tmp.unlink(missing_ok=True)


def assets_used(doc):
    keys = set(doc.get('assets', {}).keys())
    return sorted(k for k in keys)


def missing_assets(doc, folder):
    return [k for k in assets_used(doc) if not inside(folder, k).is_file()]


# ------------------------------------------------------------------ 另存为 / 复制项目（含素材与缓存，逐文件校验）
def copy_checked(src, dst, cancel):
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dst); check_cancel(cancel)
    if src.stat().st_size != dst.stat().st_size or sha(src) != sha(dst):
        raise ValueError('复制校验失败：' + src.name)


def materialize(doc, source, stage, name, with_exports=False, cancel=lambda: False, progress=lambda a, b: None):
    source = Path(source).resolve(); stage.mkdir(parents=True)
    doc = json.loads(json.dumps(doc)); doc['name'] = name
    files = [inside(source, k) for k in assets_used(doc)]
    for f in files:
        if not f.is_file():
            raise FileNotFoundError('缺失素材：' + f.name)
    extra = []
    for sub in ['cache'] + (['exports'] if with_exports else []):
        d = source / sub
        if d.is_dir():
            extra += [p for p in d.rglob('*') if p.is_file() and not any(part.startswith('.') for part in p.relative_to(source).parts)]
    allf = files + extra
    for i, f in enumerate(allf):
        check_cancel(cancel); progress(i, len(allf))
        copy_checked(f, stage / f.relative_to(source), cancel)
    (stage / 'assets').mkdir(exist_ok=True); (stage / 'exports').mkdir(exist_ok=True)
    atomic_json(stage / PROJECT_FILE, doc)
    return doc


def publish_dir(stage, parent, name):
    with file_lock(Path(parent) / '.xuge-projects.lock'):
        for i in range(10000):
            dest = Path(parent) / (safe_name(name) + (f'_{i + 1}' if i else ''))
            if dest.exists():
                continue
            try:
                if os.name == 'nt':
                    os.rename(stage, dest)
                else:
                    rename_new(stage, dest)
                return dest
            except FileExistsError:
                continue
    raise ValueError('副本名称重复过多')


def save_as(doc, source, parent, name, with_exports=False, cancel=lambda: False, progress=lambda a, b: None):
    parent = Path(parent).resolve(); parent.mkdir(parents=True, exist_ok=True); source = Path(source).resolve()
    if source == parent or source in parent.parents:
        raise ValueError('请选择原项目文件夹以外的位置')
    check_doc(doc)
    with work_area(parent, '.xuge-copy-', cancel) as td:
        stage = Path(td) / 'project'
        materialize(doc, source, stage, name, with_exports, cancel, progress)
        return publish_dir(stage, parent, name)


# ------------------------------------------------------------------ ZIP 备份与恢复（逐文件 SHA-256 清单，恢复前全部校验）
def member_name(name):
    if '\\' in name or PureWindowsPath(name).drive or name.startswith('/'):
        raise ValueError('备份内文件名无效')
    parts = name.split('/')
    if any(x in ('', '.', '..') or x.endswith((' ', '.')) or ':' in x or re.match(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)', x, re.I) for x in parts):
        raise ValueError('备份内文件名无效')
    return PurePosixPath(*parts)


def backup(doc, source, dest, cancel=lambda: False, progress=lambda a, b: None):
    dest = Path(dest).resolve(); dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.suffix.lower() != '.zip':
        raise ValueError('备份文件需要 .zip')
    if dest.exists():
        raise FileExistsError('备份文件已存在：' + dest.name)
    with work_area(dest.parent, '.xuge-backup-', cancel) as td:
        stage = Path(td) / 'project'; materialize(doc, source, stage, doc['name'], False, cancel, progress)
        paths = sorted(p for p in stage.rglob('*') if p.is_file())
        hashes = {p.relative_to(stage).as_posix(): sha(p) for p in paths}
        man = stage / 'integrity.json'; atomic_json(man, {'format': 2, 'app': 'XugeStudio', 'files': hashes})
        z = Path(td) / 'backup.zip'
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED, compresslevel=1) as ar:
            for p in [*paths, man]:
                check_cancel(cancel); ar.write(p, p.relative_to(stage).as_posix())
        with file_lock(dest.parent / '.xuge-projects.lock', cancel):
            publish_file(z, dest)
    return dest


def restore(archive, parent, cancel=lambda: False):
    parent = Path(parent).resolve(); parent.mkdir(parents=True, exist_ok=True)
    with work_area(parent, '.xuge-restore-', cancel) as td:
        stage = Path(td) / 'project'; stage.mkdir(); seen = set(); total = 0
        with zipfile.ZipFile(archive) as z:
            for item in z.infolist():
                check_cancel(cancel); rel = member_name(item.filename); key = rel.as_posix().casefold()
                if item.is_dir():
                    continue
                if key in seen or stat.S_ISLNK(item.external_attr >> 16):
                    raise ValueError('备份包含重复或无效条目')
                total += item.file_size
                if total > 64 * 1024 ** 3:
                    raise ValueError('备份内容过大')
                seen.add(key); d = stage / rel; d.parent.mkdir(parents=True, exist_ok=True)
                with z.open(item) as src, d.open('xb') as out:
                    while part := src.read(1 << 20):
                        check_cancel(cancel); out.write(part)
        man = read_json(stage / 'integrity.json'); files = man.get('files', {})
        actual = {p.relative_to(stage).as_posix() for p in stage.rglob('*') if p.is_file()} - {'integrity.json'}
        if man.get('format') not in (1, 2) or set(files) != actual:
            raise ValueError('备份文件清单不完整')
        for k in sorted(actual):
            check_cancel(cancel)
            if sha(stage / k) != files[k]:
                raise ValueError('备份校验失败：' + k)
        doc = read_json(stage / PROJECT_FILE); check_doc(doc, stage)
        (stage / 'integrity.json').unlink()
        return publish_dir(stage, parent, doc.get('name') or '恢复的项目')


# ------------------------------------------------------------------ 1.0 旧工程：识别已有三维底片（Blender 渲染的透明 PNG 序列）
def legacy_plates(doc, folder):
    folder = Path(folder); cache = folder / 'cache'; out = {}
    if not cache.is_dir():
        return out
    sets = []
    for c in cache.glob('*/complete.json'):
        try:
            m = read_json(c); rec = m['spec']['recipe']; sets.append((c.parent, rec, m.get('files', [])))
        except Exception:
            continue
    fps = doc.get('fps', 24)
    for s in doc.get('shots', []):
        for l in s.get('layers', []):
            if l.get('kind') != 'model':
                continue
            p = dict(l.get('p', {})); asset = p.pop('asset', '')
            if asset.startswith('builtin:'):
                ap = ROOT / 'library' / 'models' / asset.split(':', 1)[1]
            else:
                try:
                    ap = inside(folder, asset)
                except ValueError:
                    continue
            if not ap.is_file():
                continue
            end = min(s['duration'], l['end']) if l.get('end') else s['duration']
            count = max(2, round((end - l.get('start', 0)) * fps)); digest = sha(ap)
            for d, rec, files in sets:
                if rec.get('asset_sha256') == digest and rec.get('options') == p and rec.get('frames') == count and rec.get('fps') == fps:
                    ok = len(files) == count and all(isinstance(f, dict) and (d / f'{i + 1:04d}.png').is_file() and (d / f'{i + 1:04d}.png').stat().st_size == f.get('size') for i, f in enumerate(files))
                    if ok:
                        out[l['id']] = {'dir': d.relative_to(folder).as_posix(), 'frames': count, 'fps': fps}
                    break
    return out
