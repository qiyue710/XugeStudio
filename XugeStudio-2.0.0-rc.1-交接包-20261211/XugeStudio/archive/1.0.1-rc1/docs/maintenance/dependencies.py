"""Verify or assemble the Windows offline dependency kit without installing anything."""
import argparse
import hashlib
import json
from pathlib import Path
import os
import tempfile
import urllib.request

ROOT=Path(__file__).resolve().parents[2]
def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def inventory(root=ROOT):
    entries=json.loads((root/'tools/windows-lock.json').read_text(encoding='utf-8-sig'))
    result=[]
    for entry in entries:
        path=root/'downloads'/entry['file']
        state='verified' if path.is_file() and digest(path)==entry['sha256'] else 'damaged' if path.exists() else 'absent'
        result.append(dict(**entry,state=state))
    return result
def fetch(root=ROOT):
    cache=root/'downloads';cache.mkdir(exist_ok=True)
    for item in inventory(root):
        if item['state']=='verified':continue
        fd,tmp=tempfile.mkstemp(dir=cache,prefix='.fetch-')
        try:
            with os.fdopen(fd,'wb') as target,urllib.request.urlopen(item['url'],timeout=45) as response:
                while data:=response.read(1<<20):target.write(data)
            if digest(Path(tmp))!=item['sha256']:raise ValueError('依赖 SHA-256 不匹配：'+item['file'])
            os.replace(tmp,cache/item['file'])
        finally:Path(tmp).unlink(missing_ok=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--fetch',action='store_true');args=parser.parse_args()
    if args.fetch:fetch()
    status=inventory();print(json.dumps(status,ensure_ascii=False,indent=2))
    raise SystemExit(0 if all(i['state']=='verified' for i in status) else 2)
