"""Build and verify the application archive, including only validated, referenced plate variants."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile
import zipfile
ROOT=Path(__file__).resolve().parents[2]
import sys
sys.path[:0]=[str(ROOT),str(ROOT/'tests'),str(ROOT/'docs/maintenance')]
from studio import model,projectio,rendercache as cache
from dependencies import inventory
from release_gate import assess

def inputs():
    allowed_plates=set()
    for project in (ROOT/'projects').glob('*/project.json'):
        directory=project.parent
        doc=projectio.validate_portable(directory)
        for shot,layer in projectio.models(doc):
            rec,_=cache.recipe(directory,layer,shot['duration'],doc['fps'])
            for device in ('CPU','OPTIX'):
                root=directory/'cache';plate=cache.archived(root,rec,device)
                if plate:
                    allowed_plates.add(cache.pin_path(root,rec,device))
                    allowed_plates.update(p for p in plate.iterdir() if p.is_file())
    downloads={ROOT/'downloads'/entry['file'] for entry in inventory() if entry['state']=='verified'}
    old_exports=set()
    for log in ROOT.glob('projects/*/exports/*.render.json'):
        if json.loads(log.read_text(encoding='utf8')).get('version')=='1.0.0':
            old_exports.update((log,log.with_name(log.name[:-len('.render.json')]+'.mp4')))
    for p in sorted(ROOT.rglob('*')):
        rel=p.relative_to(ROOT)
        if not p.is_file() or p.is_symlink() or any(x.startswith('.') or x=='__pycache__' for x in rel.parts):continue
        if rel.parts[0] in ('runtime','runtime-last-good','local') or rel.parts[0].startswith('runtime-prep-'):continue
        if rel.parts[0]=='downloads' and p not in downloads:continue
        if 'cache' in rel.parts and rel.parts[0]=='projects' and p not in allowed_plates:continue
        if p in old_exports or p.name=='recovery.json' or p.suffix in ('.pyc','.partial','.lock'):continue
        yield p

def write_zip(dest,formal=False):
    dest=Path(dest).resolve()
    if dest.is_relative_to(ROOT) or dest.exists():raise ValueError('输出应为工程外的新文件')
    gate=assess()
    if not gate['checks']['冻结文件与清单一致']:raise ValueError('源码与冻结清单不一致')
    if formal and (not gate['release_qualified'] or model.VERSION!='1.0.1'):raise ValueError('正式版验收条件未满足')
    dest.parent.mkdir(parents=True,exist_ok=True)
    fd,temp=tempfile.mkstemp(dir=dest.parent,suffix='.partial');os.close(fd)
    try:
        hashes={}
        with zipfile.ZipFile(temp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=4,allowZip64=True) as z:
            for p in inputs():
                rel=p.relative_to(ROOT).as_posix()
                method=zipfile.ZIP_STORED if p.suffix.lower() in ('.mp4','.zip','.png','.whl','.jpg') else zipfile.ZIP_DEFLATED
                z.write(p,'XugeStudio/'+rel,compress_type=method)
                hashes[rel]=model.sha(p)
            z.writestr('XugeStudio/package-integrity.json',json.dumps(dict(version=model.VERSION,release_qualified=gate['release_qualified'],files=hashes),ensure_ascii=False,indent=2))
        with zipfile.ZipFile(temp) as z:
            for name,want in hashes.items():
                with z.open('XugeStudio/'+name) as stream:
                    if hashlib.file_digest(stream,'sha256').hexdigest()!=want:raise ValueError('归档校验错误：'+name)
            if z.testzip():raise ValueError('归档 CRC 错误')
        from studio.fileops import publish_file
        publish_file(temp,dest)
        return {'filename':dest.name,'entries':len(hashes)+1,'bytes':dest.stat().st_size,'sha256':model.sha(dest)}
    finally:Path(temp).unlink(missing_ok=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('out',type=Path);parser.add_argument('--formal',action='store_true');a=parser.parse_args()
    print(json.dumps(write_zip(a.out,a.formal),ensure_ascii=False))
