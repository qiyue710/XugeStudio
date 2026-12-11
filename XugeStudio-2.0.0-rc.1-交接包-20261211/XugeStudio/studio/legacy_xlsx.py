"""导入 1.0 时代的 XLSX 分镜工作簿（标准 OOXML，无需 Excel），生成 1.0 格式工程，再由编辑器按迁移规则转换。"""
import copy
import posixpath
import re
import uuid
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
RNS = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
KINDS = {"text": "文字", "graph": "关系网络", "bars": "数量图", "optics": "折射界面", "model": "三维模型"}
SIZES = {"text": (850, 115), "graph": (1060, 450), "bars": (850, 400), "optics": (900, 510), "model": (800, 530)}
DEFAULTS = {
    "text": {"text": "新的解释", "size": 62, "weight": "粗体", "align": "左", "rule": False},
    "graph": {"nodes": [["a", "输入"], ["b", "处理"], ["c", "输出"]], "edges": [["a", "b", 1], ["b", "c", 2]], "layout": "横向", "radius": 1},
    "bars": {"values": [["甲", 72], ["乙", 48], ["丙", 31]], "unit": "", "cap": 0},
    "optics": {"n1": 1.5, "n2": 1, "a0": 24, "a1": 58},
    "model": {"asset": "builtin:coupling.glb", "parts": [], "axis": "Z", "spread": 1, "camera": 28, "orbit": 24, "elev": 22, "rig": "冷暖轮廓", "surface": "原材质", "quality": "标准"},
}


def ident():
    return uuid.uuid4().hex[:12]


def layer(kind):
    w, h = SIZES[kind]
    return dict(id=ident(), kind=kind, name=KINDS[kind], x=800, y=450, w=w, h=h, rot=0, opacity=1, color="主题主色", start=0, end=0, intro="淡入", ease="缓入缓出", depth=1,
                blend="正常", visible=True, follow="", orient=False, glow=.24, keys=[], p=copy.deepcopy(DEFAULTS[kind]))


def shot(name):
    return dict(id=ident(), name=name, duration=5, theme="午夜青", bg="渐变", camX=0, camY=0, zoom=1.04, transition="切换", layers=[])


def tables(path):
    with ZipFile(path) as z:
        if sum(q.file_size for q in z.infolist()) > 60 * 1024 ** 2:
            raise ValueError("工作簿过大")
        wb = ET.fromstring(z.read('xl/workbook.xml'))
        rel = {v.get('Id'): v.get('Target') for v in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        strings = []
        if 'xl/sharedStrings.xml' in z.namelist():
            for row in ET.fromstring(z.read('xl/sharedStrings.xml')):
                strings.append(''.join(t.text or '' for t in row.iter(NS + 't')))
        out = {}
        for s in wb.iter(NS + 'sheet'):
            target = rel[s.get(RNS + 'id')]
            target = target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join('xl', target))
            rows = []
            for r in ET.fromstring(z.read(target)).iter(NS + 'row'):
                cells = {}
                for cell in r.findall(NS + 'c'):
                    k = re.match('[A-Z]+', cell.get('r', '')).group(); raw = cell.findtext(NS + 'v'); typ = cell.get('t')
                    if cell.find(NS + 'f') is not None:
                        raise ValueError('请把工作簿公式保存为值')
                    if typ == 'inlineStr':
                        val = ''.join(v.text or '' for v in cell.iter(NS + 't'))
                    elif typ == 's':
                        val = strings[int(raw)]
                    elif raw is None:
                        continue
                    elif typ in ('str', 'e'):
                        val = raw
                    else:
                        val = float(raw)
                    cells[k] = val
                if cells:
                    rows.append(cells)
            if rows:
                out[s.get('name')] = [{name: r.get(col) for col, name in rows[0].items()} for r in rows[1:]]
        return out


def textlayer(content, x, y, w, h, size, colour, bold=False):
    a = layer('text'); a.update(name=str(content).split('\n')[0][:22], x=x, y=y, w=w, h=h, color=colour); a['p'].update(text=content, size=size, weight='粗体' if bold else '常规'); return a


def convert(path, name):
    data = tables(path); doc = dict(schema=1, name=name, fps=24, shots=[], assets={}, audio="", audioStart=0, audioVolume=1)
    for r in data['镜头']:
        key = r['镜头ID']; kind = {'流程': 'graph', '比较': 'bars', '折射': 'optics', '装配': 'model'}[r['类型']]
        s = shot(str(r['标题'])); s['duration'] = r['秒']; nodes = [a for a in data['对象'] if a['镜头ID'] == key]; edges = [a for a in data['连线'] if a['镜头ID'] == key]
        a = layer(kind); a.update(name=r['类型'], x=972, y=530, w=1045, h=535)
        if kind == 'graph':
            a['p'].update(nodes=[[n['对象ID'], n['标签']] for n in nodes], edges=[[e['起点'], e['终点'], int(e['阶段'])] for e in edges])
        elif kind == 'bars':
            a['p'].update(values=[[n['标签'], n['数值或位移']] for n in nodes], unit=r['单位'] or '')
        elif kind == 'optics':
            a['p'].update(n1=r['入射n'], n2=r['出射n'], a0=r['起始角'], a1=r['终止角'])
        else:
            a['p'].update(asset='builtin:' + r['资产'], axis=r['拆分轴'].upper(), parts=[[n['对象ID'], n['数值或位移']] for n in nodes])
        s['layers'] = [a, textlayer(r['标题'], 800, 140, 1440, 110, 65, '象牙白', True), textlayer(r['说明'] or '', 240, 455, 315, 270, 28, '灰蓝')]
        if r['图注']:
            s['layers'].append(textlayer(r['图注'], 800, 837, 1440, 62, 21, '灰蓝'))
        doc['shots'].append(s)
    return doc
