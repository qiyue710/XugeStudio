"""后端单元测试（只用标准库 unittest，Windows 私有 Python 也能运行）：
python app.py 同目录下执行  python -m unittest tests.backend_tests -v  或  python tests/backend_tests.py"""
import io, json, os, shutil, sys, tempfile, unittest, zipfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT))
from studio import storage, exporter
from studio.storage import inside, check_doc

def doc(name='测试'):
    return {'format': 'xuge-studio', 'schema': 2, 'name': name, 'fps': 24, 'style': '深海蓝', 'assets': {}, 'tracks': {'audio': [], 'captions': []},
            'shots': [{'id': 's1', 'name': '一', 'duration': 2, 'layers': [{'id': 't', 'type': 'text', 'props': {'text': '你好'}}]}]}

class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='xuge-test-')); self.proj = storage.new_project(self.tmp, '项目 甲', doc())
    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

class PathSafety(unittest.TestCase):
    def test_inside_rejects_escape(self):
        base = Path(tempfile.mkdtemp())
        for bad in ['../x', '..\\x', '/etc/passwd', 'C:\\Windows\\x', 'a/../../x', 'assets/../../x', '\\\\server\\share']:
            with self.assertRaises(ValueError, msg=bad): inside(base, bad)
        self.assertEqual(inside(base, 'assets/a.png'), (base / 'assets/a.png').resolve())
    def test_check_doc_rejects_bad_asset_keys(self):
        d = doc(); d['assets'] = {'../evil.png': {'kind': 'image'}}
        with self.assertRaises(ValueError): check_doc(d)
        d['assets'] = {'assets/0123456789abcdef0123.png': {'kind': 'image'}}; self.assertEqual(check_doc(d), 'ok')
    def test_reserved_names(self):
        self.assertTrue(storage.safe_name('CON').startswith('_')); self.assertNotIn('/', storage.safe_name('a/b:c'))

class SaveLoad(Base):
    def test_save_history_conflict(self):
        r = storage.load_project(self.proj); d = r['doc']; d['name'] = '改名'
        sha2 = storage.save_project(self.proj, d, r['sha'])
        self.assertTrue((self.proj / 'previous.json').is_file()); self.assertEqual(len(list((self.proj / '.history').glob('*.json'))), 1)
        with self.assertRaises(storage.ConflictError): storage.save_project(self.proj, d, r['sha'])
        storage.save_project(self.proj, d, r['sha'], force=True)
        self.assertEqual(storage.load_project(self.proj)['doc']['name'], '改名')
    def test_history_rotation(self):
        r = storage.load_project(self.proj); sha = r['sha']; d = r['doc']
        for i in range(storage.HISTORY_KEEP + 5):
            d['name'] = f'v{i}'; sha = storage.save_project(self.proj, d, sha)
        self.assertEqual(len(list((self.proj / '.history').glob('*.json'))), storage.HISTORY_KEEP)
    def test_corrupt_recovers_from_previous(self):
        r = storage.load_project(self.proj); d = r['doc']; d['name'] = '第二版'; storage.save_project(self.proj, d, r['sha'])
        (self.proj / 'project.json').write_bytes(b'{"schema": 2, "name": "\xe5\x9d')  # 截断损坏
        r2 = storage.load_project(self.proj); self.assertIn('recoveredFrom', r2); self.assertEqual(r2['doc']['name'], '项目 甲')
    def test_autosave_detected(self):
        r = storage.load_project(self.proj); d = r['doc']; d['name'] = '未保存'; storage.autosave(self.proj, d, r['sha'])
        os.utime(self.proj / '.autosave.json', (os.path.getmtime(self.proj / 'project.json') + 5,) * 2)
        self.assertIn('autosave', storage.load_project(self.proj)); self.assertEqual(storage.read_autosave(self.proj)['name'], '未保存')
        storage.save_project(self.proj, d, r['sha']); self.assertFalse((self.proj / '.autosave.json').exists())

class Assets(Base):
    def test_import_dedup_and_names(self):
        data = b'\x89PNG\r\n\x1a\n' + os.urandom(2000)
        a = storage.import_asset_stream(self.proj, '图 片 1.PNG', io.BytesIO(data), len(data)); b = storage.import_asset_stream(self.proj, '另一个名字.png', io.BytesIO(data), len(data))
        self.assertEqual(a['key'], b['key']); self.assertTrue(a['key'].endswith('.png')); self.assertEqual(len(list((self.proj / 'assets').glob('*.png'))), 1)
    def test_reject_bad_imports(self):
        with self.assertRaises(ValueError): storage.import_asset_stream(self.proj, 'x.exe', io.BytesIO(b'1'), 1)
        with self.assertRaises(ValueError): storage.import_asset_stream(self.proj, 'x.png', io.BytesIO(b''), 0)
        with self.assertRaises(ValueError): storage.import_asset_stream(self.proj, 'x.png', io.BytesIO(b'12345'), 10)  # 上传中断
        self.assertEqual(list((self.proj / 'assets').glob('.import-*')), [])
    def test_missing_assets(self):
        d = doc(); d['assets'] = {'assets/0123456789abcdef0123.png': {'name': 'a.png', 'kind': 'image'}}
        self.assertEqual(storage.missing_assets(d, self.proj), ['assets/0123456789abcdef0123.png'])

class BackupRestore(Base):
    def _with_asset(self):
        data = os.urandom(5000); a = storage.import_asset_stream(self.proj, 'a.png', io.BytesIO(data), len(data))
        r = storage.load_project(self.proj); d = r['doc']; d['assets'][a['key']] = {'name': 'a.png', 'kind': 'image'}; storage.save_project(self.proj, d, r['sha']); return d, a
    def test_roundtrip(self):
        d, a = self._with_asset(); z = storage.backup(d, self.proj, self.tmp / 'b.zip'); dest = storage.restore(z, self.tmp / 'restored')
        self.assertEqual(storage.sha(dest / a['key']), a['sha256']); self.assertEqual(storage.read_json(dest / 'project.json')['name'], d['name'])
        with self.assertRaises(FileExistsError): storage.backup(d, self.proj, z)
    def test_tampered_backup_rejected(self):
        d, a = self._with_asset(); z = storage.backup(d, self.proj, self.tmp / 'b.zip'); bad = self.tmp / 'bad.zip'
        with zipfile.ZipFile(z) as zi, zipfile.ZipFile(bad, 'w') as zo:
            for it in zi.infolist(): zo.writestr(it, zi.read(it) if it.filename != a['key'] else b'tampered')
        with self.assertRaises(ValueError): storage.restore(bad, self.tmp / 'r2')
        self.assertFalse(any(p.is_dir() and not p.name.startswith('.') for p in (self.tmp / 'r2').iterdir()) if (self.tmp / 'r2').exists() else False)
    def test_zip_slip_rejected(self):
        evil = self.tmp / 'evil.zip'
        with zipfile.ZipFile(evil, 'w') as z: z.writestr('../../outside.txt', 'x'); z.writestr('integrity.json', '{}')
        with self.assertRaises(ValueError): storage.restore(evil, self.tmp / 'r3')
        self.assertFalse((self.tmp / 'outside.txt').exists())
    def test_save_as(self):
        d, a = self._with_asset(); dest = storage.save_as(d, self.proj, self.tmp / '副本 目录', '新 名字')
        self.assertTrue((dest / a['key']).is_file()); self.assertEqual(storage.read_json(dest / 'project.json')['name'], '新 名字')
        with self.assertRaises(ValueError): storage.save_as(d, self.proj, self.proj / 'inner', 'x')

class ExportPublish(Base):
    def test_no_overwrite_and_journal_recovery(self):
        ex = self.proj / 'exports'; dest = ex / '成片.mp4'; dest.write_bytes(b'old')
        with self.assertRaises(FileExistsError): exporter.recover_output(dest)
        dest.unlink(); log, journal, lock, srt = exporter.output_paths(dest)
        log.write_text('{}'); journal.write_text(json.dumps({'video': 'x', 'log': storage.sha(log)}))  # 模拟发布到一半断电：只有记录没有视频
        exporter.recover_output(dest); self.assertFalse(log.exists()); self.assertFalse(journal.exists())
    def test_srt(self):
        t = exporter.srt_text([{'start': 0.5, 'end': 61.25, 'text': '第一句'}]); self.assertIn('00:00:00,500 --> 00:01:01,250', t)
    def test_frames(self):
        d = doc(); d['shots'].append({'id': 's2', 'name': '二', 'duration': 1.03, 'layers': []}); self.assertEqual(exporter.shot_frames(d), [48, 25])

if __name__ == '__main__':
    unittest.main(verbosity=2)
