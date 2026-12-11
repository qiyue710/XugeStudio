// 镜头列表、图层树、素材库（组件/模板/图标/素材/风格）、时间轴、图标选择器、素材导入。
import * as XE from '../engine/index.js';
import { S, on, emit, curShot, findNode, parentOf, edit, select, setShot, setTime, walk, palette, cloneWithNewIds } from './state.js';
import { $, $$, h, toast, modal, popup, debounce, pickFiles, fmtTime, confirmBox } from './ui.js';
import { api, upload } from './api.js';
import { requestDraw } from './stage.js';

let thumbR = null;
export function initPanels() {
  thumbR = new XE.Renderer({ assets: S.assets, strict: false, quality: 'preview' });
  on('doc', (l, o = {}) => { drawShots(); if (!o.fromInspector || o.structural) drawLayers(); drawTimeline(); });
  on('shot', () => { drawShots(); drawLayers(); drawTimeline(); }); on('sel', () => { drawLayers(); drawTimeline(); markShots(); }); on('time', movePlayhead);
  on('lib', drawLibrary); on('assets', drawLibrary);
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b)); document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab)); if (b.dataset.tab === 'library') drawLibrary(); });
  $('#btn-add-shot').onclick = addShot; $('#btn-dup-shot').onclick = dupShot; $('#btn-del-shot').onclick = delShot;
  $('#tl-ruler').addEventListener('mousedown', rulerDown);
  S.assets.onChange = debounce(() => { requestDraw(); thumbsDirty = true; drawThumbs(); }, 120);
}

// ---------------------------------------------------------------- 镜头列表
let thumbsDirty = true;
export function drawShots() {
  const list = $('#shot-list'); list.innerHTML = ''; if (!S.doc) { $('#total-dur').textContent = ''; return; }
  const total = S.doc.shots.reduce((a, s) => a + s.duration, 0); $('#total-dur').textContent = '共 ' + fmtTime(total);
  S.doc.shots.forEach((s, i) => {
    const cv = h('canvas', { width: 320, height: 180 });
    const el = h('div', { class: 'shot' + (i === S.shot ? ' on' : ''), draggable: true, onclick: () => setShot(i), ondblclick: () => { setShot(i); document.querySelector('#tabs button[data-tab=props]').click(); } },
      cv, h('span', { class: 'num' }, i + 1), h('div', { class: 'cap' }, h('span', {}, s.name), h('span', { class: 'muted' }, s.duration.toFixed(1) + ' 秒')));
    el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-shot', String(i)); });
    el.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-shot')) { e.preventDefault(); el.classList.add('dragover'); } });
    el.addEventListener('dragleave', () => el.classList.remove('dragover'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('dragover'); const from = +e.dataTransfer.getData('text/x-shot'); if (from === i) return; edit('调整镜头顺序', d => { const [m] = d.shots.splice(from, 1); d.shots.splice(i, 0, m); }); setShot(i); });
    el._cv = cv; el._i = i; list.append(el);
  });
  thumbsDirty = true; drawThumbs();
}
function markShots() { $$('#shot-list .shot').forEach((el, i) => el.classList.toggle('on', i === S.shot)); }
const drawThumbs = debounce(() => {
  if (!S.doc) return;
  for (const el of $$('#shot-list .shot')) { const s = S.doc.shots[el._i]; if (!s) continue; const g = el._cv.getContext('2d'); try { thumbR.renderFrame(g, S.doc, S.doc.shots.slice(0, el._i).reduce((a, x) => a + x.duration, 0) + Math.min(s.duration - .01, Math.max(s.duration * .7, (s.transition?.duration || 0) + .05)), { captions: false }); } catch (e) { } }
}, 250);
async function addShot() {
  if (!S.doc) return;
  const idx = S.shot + 1; edit('新镜头', d => { const s = XE.newShot('镜头 ' + (d.shots.length + 1)); d.shots.splice(idx, 0, s); }); setShot(idx);
}
function dupShot() { if (!S.doc) return; const i = S.shot; edit('复制镜头', d => { const c = structuredClone(d.shots[i]); c.id = XE.uid('s'); c.name += ' 副本'; c.layers = c.layers.map(cloneWithNewIds); d.shots.splice(i + 1, 0, c); }); setShot(i + 1); }
async function delShot() { if (!S.doc) return; if (S.doc.shots.length <= 1) return toast('至少保留一个镜头'); if (!await confirmBox('删除镜头', `确定删除镜头「${curShot().name}」？可以用“撤销”恢复。`, '删除', 'danger')) return; const i = S.shot; edit('删除镜头', d => { d.shots.splice(i, 1); }); setShot(Math.max(0, i - 1)); }

// ---------------------------------------------------------------- 图层树
export function drawLayers() {
  const root = $('#tab-layers'); root.innerHTML = ''; if (!S.doc) return;
  const tools = h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '8px' } },
    ...[['组合', groupSel], ['取消组合', ungroupSel], ['复制', duplicateSel], ['删除', deleteSel], ['上移', () => moveSel(1)], ['下移', () => moveSel(-1)], ['置顶', () => moveSel(99)], ['置底', () => moveSel(-99)]].map(([t, f]) => h('button', { class: 'btn small ghost', onclick: f }, t)));
  root.append(tools, h('div', { class: 'hint' }, '列表上方的图层盖在下方图层之上。可拖动调整顺序。'));
  const items = []; const rec = (list, depth) => { for (let i = list.length - 1; i >= 0; i--) { items.push([list[i], depth]); if (list[i].children && !list[i]._collapsed) rec(list[i].children, depth + 1); } };
  rec(curShot().layers, 0);
  if (!items.length) root.append(h('div', { class: 'empty' }, '这个镜头还没有图层。到“素材库”里添加组件、图标或素材。'));
  for (const [nd, depth] of items) {
    const def = XE.component(nd.type);
    const el = h('div', { class: 'layer-item' + (S.sel.includes(nd.id) ? ' on' : ''), draggable: true, style: { paddingLeft: 6 + depth * 16 + 'px' }, onclick: e => select(e.shiftKey ? [...S.sel, nd.id] : [nd.id]) },
      nd.children ? h('button', { onclick: e => { e.stopPropagation(); nd._collapsed = !nd._collapsed; drawLayers(); } }, nd._collapsed ? '▸' : '▾') : h('span', { style: { width: '14px' } }),
      h('button', { title: '显示/隐藏', onclick: e => { e.stopPropagation(); edit('显示/隐藏', () => { findNode(nd.id).hidden = !nd.hidden; }); } }, nd.hidden ? '◌' : '●'),
      h('span', { class: 'nm' }, nd.name || nd.id), h('span', { class: 'ty' }, def ? def.name : nd.type),
      h('button', { title: '锁定', onclick: e => { e.stopPropagation(); edit('锁定', () => { findNode(nd.id).locked = !nd.locked; }); } }, nd.locked ? '🔒' : '·'));
    el.addEventListener('dragstart', e => e.dataTransfer.setData('text/x-layer', nd.id));
    el.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-layer')) { e.preventDefault(); el.classList.add('dragover'); } });
    el.addEventListener('dragleave', () => el.classList.remove('dragover'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('dragover'); const id = e.dataTransfer.getData('text/x-layer'); if (id === nd.id) return; edit('调整图层顺序', () => { const a = parentOf(id); if (!a) return; const [m] = a.list.splice(a.index, 1); const b = parentOf(nd.id); if (!b) { a.list.splice(a.index, 0, m); return; } b.list.splice(b.index + 1, 0, m); }, { structural: true }); });
    root.append(el);
  }
}
function groupSel() {
  const ids = S.sel.filter(id => parentOf(id)); if (ids.length < 2) return toast('请至少选中两个同级图层');
  const p0 = parentOf(ids[0]); if (!ids.every(id => parentOf(id).list === p0.list)) return toast('只能组合同一层级的图层');
  const nodes = ids.map(findNode); const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y); const minX = Math.min(...nodes.map(n => n.x - n.w / 2)), maxX = Math.max(...nodes.map(n => n.x + n.w / 2)), minY = Math.min(...nodes.map(n => n.y - n.h / 2)), maxY = Math.max(...nodes.map(n => n.y + n.h / 2));
  const g = XE.newNode('group', { name: '组合', x: (minX + maxX) / 2, y: (minY + maxY) / 2, w: Math.max(10, maxX - minX), h: Math.max(10, maxY - minY) });
  edit('组合', () => { const list = parentOf(ids[0]).list; const idx = Math.max(...ids.map(id => parentOf(id).index)); const kids = []; for (const id of [...ids].sort((a, b) => parentOf(a).index - parentOf(b).index)) { const p = parentOf(id); kids.push(p.list.splice(p.index, 1)[0]); }
    for (const k of kids) { k.x -= g.x - g.w / 2; k.y -= g.y - g.h / 2; } g.children = kids; list.splice(Math.min(idx - kids.length + 1, list.length), 0, g); }, { structural: true });
  select([g.id]);
}
function ungroupSel() {
  const g = findNode(S.sel[0]); if (!g || g.type !== 'group') return toast('请选中一个组合');
  edit('取消组合', () => { const p = parentOf(g.id); const kids = (g.children || []).map(k => ({ ...k, x: k.x + g.x - g.w / 2, y: k.y + g.y - g.h / 2 })); p.list.splice(p.index, 1, ...kids); }, { structural: true });
  select((g.children || []).map(k => k.id));
}
export function duplicateSel() { const ids = [...S.sel]; if (!ids.length) return; const out = []; edit('复制图层', () => { for (const id of ids) { const p = parentOf(id); if (!p) continue; const c = cloneWithNewIds(p.list[p.index]); c.x += 30; c.y += 30; c.name = (c.name || '') + ' 副本'; p.list.splice(p.index + 1, 0, c); out.push(c.id); } }, { structural: true }); select(out); }
export function deleteSel() { const ids = [...S.sel]; if (!ids.length) return; edit('删除图层', () => { for (const id of ids) { const p = parentOf(id); if (p) p.list.splice(p.index, 1); } }, { structural: true }); select([]); }
function moveSel(d) { const id = S.sel[0]; if (!id) return; edit('调整图层顺序', () => { const p = parentOf(id); const [m] = p.list.splice(p.index, 1); const ni = Math.max(0, Math.min(p.list.length, p.index + d)); p.list.splice(ni, 0, m); }, { structural: true }); }

// ---------------------------------------------------------------- 添加图层
export function addNode(type, props = {}, extra = {}) {
  if (!S.doc) return toast('请先打开或新建项目');
  const def = XE.component(type); const { focusProps, noAnim, ...rest } = extra; const n = XE.newNode(type, rest); Object.assign(n.props, props);
  n.start = 0; if (def && !def.background && type !== 'connector' && !noAnim) n.anim = [{ preset: type === 'text' ? 'drawOn' : type === 'connector' ? 'drawOn' : 'fadeIn', at: +S.t.toFixed(2), dur: type === 'text' ? 1 : .6 }];
  if (type === 'connector') { const sel = S.sel.filter(id => findNode(id)); n.props.from = sel[0] || [700, 540]; n.props.to = sel[1] || [1220, 540]; n.anim = [{ preset: 'drawOn', at: +S.t.toFixed(2), dur: .8 }]; }
  edit('添加' + (def ? def.name : type), () => { curShot().layers.push(n); }, { structural: true });
  select([n.id]); if (extra.focusProps) document.querySelector('#tabs button[data-tab=props]').click(); return n;
}

// ---------------------------------------------------------------- 素材库
let libTab = '组件';
export function drawLibrary() {
  const root = $('#tab-library'); if (!root.classList.contains('on') && root.childElementCount) return; root.innerHTML = '';
  const tabs = h('div', { class: 'lib-tabs' }, ...['组件', '模板', '图标', '我的素材', '风格'].map(t => h('button', { class: t === libTab ? 'on' : '', onclick: () => { libTab = t; root.innerHTML = ''; drawLibrary(); } }, t)));
  root.append(tabs);
  if (libTab === '组件') libComponents(root); else if (libTab === '模板') libPrefabs(root); else if (libTab === '图标') libIcons(root); else if (libTab === '我的素材') libAssets(root); else libStyles(root);
}
function libComponents(root) {
  const cats = new Map(); for (const c of XE.components()) { if (c.background || c.hiddenInLibrary || c.type === 'plate3d' || c.type === 'bars') continue; (cats.get(c.category) || cats.set(c.category, []).get(c.category)).push(c); }
  const order = ['文字', '基础图形', '图解', '数据图表', '科学机制', '素材', '三维', '结构'];
  for (const cat of [...cats.keys()].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99)) {
    root.append(h('div', { class: 'lib-cat' }, cat));
    const g = h('div', { class: 'lib-grid' });
    for (const c of cats.get(cat)) { const cv = h('canvas', { width: 24, height: 24 }); import('./inspector.js').then(m => m.paintIcon(cv, c.icon)); g.append(h('div', { class: 'lib-item', title: c.desc || '', onclick: () => addNode(c.type) }, cv, h('div', {}, h('div', { class: 't' }, c.name)))); }
    root.append(g);
  }
  root.append(h('div', { class: 'hint' }, '提示：先选中两个图层再添加“连线”，会自动连接它们。'));
}
function libPrefabs(root) {
  const pf = (S.lib && S.lib.prefabs) || [];
  root.append(h('div', { style: { display: 'flex', gap: '6px', margin: '0 0 8px' } }, h('button', { class: 'btn small', onclick: saveSelAsPrefab }, '把选中图层保存为模板')));
  if (!pf.length) root.append(h('div', { class: 'empty' }, '暂无模板'));
  const cats = new Map(); for (const p of pf) (cats.get(p.category) || cats.set(p.category, []).get(p.category)).push(p);
  for (const [cat, list] of cats) { root.append(h('div', { class: 'lib-cat' }, cat)); const g = h('div', { class: 'lib-grid' }); for (const p of list) g.append(h('div', { class: 'lib-item', title: p.desc, onclick: () => insertPrefab(p) }, h('div', {}, h('div', { class: 't' }, p.name + (p.user ? ' ★' : '')), h('div', { class: 'd' }, p.desc || '')))); root.append(g); }
}
export async function insertPrefab(p) {
  if (!S.doc) return toast('请先打开项目');
  const data = await (await fetch('/' + p.file)).json(); const layers = (data.layers || []).map(cloneWithNewIds);
  if (data.asGroup === false) { edit('插入模板：' + data.name, () => { curShot().layers.push(...layers); }, { structural: true }); select(layers.map(l => l.id)); return; }
  const pos = Array.isArray(data.pos) ? data.pos : [960, 540];
  const g = XE.newNode('group', { name: data.name, x: pos[0], y: pos[1], w: (data.size || [800, 400])[0], h: (data.size || [800, 400])[1], children: layers, anim: data.anim || [], ...(data.fixed ? { fixed: true } : {}) });
  edit('插入模板：' + data.name, () => { curShot().layers.push(g); }, { structural: true }); select([g.id]);
}
async function saveSelAsPrefab() {
  const nodes = S.sel.map(findNode).filter(Boolean); if (!nodes.length) return toast('请先选中要保存的图层（可多选或选一个组合）');
  const { promptBox } = await import('./ui.js'); const name = await promptBox('保存为模板', '模板名称（以后可在“模板”里一键插入，所有项目可用）', nodes.length === 1 ? nodes[0].name : '我的模板'); if (!name) return;
  let layers, size;
  if (nodes.length === 1 && nodes[0].type === 'group') { layers = structuredClone(nodes[0].children || []); size = [nodes[0].w, nodes[0].h]; }
  else { const minX = Math.min(...nodes.map(n => n.x - n.w / 2)), minY = Math.min(...nodes.map(n => n.y - n.h / 2)), maxX = Math.max(...nodes.map(n => n.x + n.w / 2)), maxY = Math.max(...nodes.map(n => n.y + n.h / 2)); size = [maxX - minX, maxY - minY]; layers = nodes.map(n => ({ ...structuredClone(n), x: n.x - minX, y: n.y - minY })); }
  const r = await api('/api/library/prefab', { prefab: { name, category: '我的模板', desc: '自制模板', size, layers } }); toast('已保存模板：' + name, 'ok'); S.lib = await api('/api/library'); drawLibrary();
}
// 图标搜索：中文关键词 + 英文名
export function searchIcons(q, limit = 240, set = '') {
  q = (q || '').trim().toLowerCase(); const out = []; const seen = new Set();
  const push = id => { if (!seen.has(id) && (!set || id.startsWith(set + ':'))) { seen.add(id); out.push(id); } };
  if (q && S.zh) { for (const [k, ids] of Object.entries(S.zh)) if (k.includes(q) || q.includes(k)) ids.forEach(push); }
  const sets = set ? [set] : ['tb', 'pi', 'md', 'fc'];
  for (const s of sets) { const data = S.assets.iconSet(s); if (!data) continue; for (const name of Object.keys(data.icons)) { if (out.length >= limit) break; if (!q || name.includes(q.replace(/\s+/g, '-'))) { if (s === 'pi' && !q && !name.endsWith('-duotone')) continue; push(s + ':' + name); } } }
  return out.slice(0, limit);
}
function iconGrid(container, onPick, initial = '') {
  const inp = h('input', { type: 'text', placeholder: '搜索：银行、卫星、server、arrow…', value: initial, style: { flex: 1 } });
  const setSel = h('select', {}, [['', '全部图库'], ['tb', '线条（Tabler）'], ['pi', 'Phosphor（含双色）'], ['md', 'Material'], ['fc', '彩色扁平']].map(([v, t]) => h('option', { value: v }, t)));
  const grid = h('div', { class: 'icon-grid' }); const info = h('div', { class: 'hint' });
  const run = debounce(async () => { for (const s of ['tb', 'pi', 'md', 'fc']) await S.assets.loadIconSet(s).catch(() => {}); const ids = searchIcons(inp.value, 240, setSel.value); grid.innerHTML = '';
    info.textContent = ids.length ? `找到 ${ids.length >= 240 ? '240+' : ids.length} 个图标，点击使用` : '没有找到，换个说法试试（中文或英文）';
    const { drawIcon } = await import('../engine/media.js');
    for (const id of ids) { const cv = h('canvas', { width: 48, height: 48, style: { width: '34px', height: '34px' } }); const cell = h('div', { class: 'icon-cell', title: id, onclick: () => onPick(id) }, cv); grid.append(cell); const ic = S.assets.icon(id); if (ic) drawIcon(cv.getContext('2d'), ic, 4, 4, 40, '#dbe9ff', '#4ea8ff', {}); } }, 180);
  inp.oninput = run; setSel.onchange = run; container.append(h('div', { style: { display: 'flex', gap: '6px', marginBottom: '6px' } }, inp, setSel), info, grid); run(); setTimeout(() => inp.focus(), 50);
}
function libIcons(root) { root.append(h('div', { class: 'hint' }, '约 2 万个开源图标（Tabler / Phosphor / Material / Flat Color，均可商用）。点击添加；选中“卡片/图标”时可在属性里替换。')); iconGrid(root, id => addNode('icon', { icon: id }, { w: 200, h: 200 })); }
export function openIconPicker(onPick) {
  const body = h('div'); let close;
  modal({ title: '选择图标', body, buttons: [{ label: '取消', value: null }], wide: true, onOpen: (m, c) => { close = c; iconGrid(body, id => { onPick(id); close(id); }); } });
}
function libAssets(root) {
  if (!S.doc) return root.append(h('div', { class: 'empty' }, '请先打开项目'));
  root.append(h('div', { style: { display: 'flex', gap: '6px', marginBottom: '8px' } }, h('button', { class: 'btn small primary', onclick: () => importAssets() }, '导入素材…'), h('span', { class: 'hint' }, '也可以把文件直接拖进窗口')));
  const list = Object.entries(S.doc.assets);
  if (!list.length) root.append(h('div', { class: 'empty' }, '支持图片（PNG/JPG/WebP/SVG）、视频（MP4/MOV/WebM）、声音（WAV/MP3/M4A）、三维模型（GLB）。ComfyUI 生成的图片和视频可直接导入。'));
  const icon = { image: '🖼', video: '🎞', audio: '🔊', model: '🧊' };
  for (const [k, m] of list) {
    const th = h('div', { class: 'th' }, m.kind === 'image' ? '' : icon[m.kind]); if (m.kind === 'image') th.style.backgroundImage = `url("/pf/${S.pid}/${k}")`;
    const acts = m.kind === 'image' ? [['添加', () => addNode(k.endsWith('.svg') ? 'svg' : 'image', { asset: k })], ['设为背景', () => edit('图片背景', () => { curShot().background = { type: 'bgImage', props: { asset: k } }; })]]
      : m.kind === 'video' ? [['添加', () => addNode('video', { asset: k })], ['设为背景', () => edit('视频背景', () => { curShot().background = { type: 'bgVideo', props: { asset: k } }; })]]
      : m.kind === 'audio' ? [['加入音轨', () => import('./dialogs.js').then(d => d.addAudioTrack(k))], ['波形', () => addNode('waveform', { asset: k })]]
      : [['添加', () => addNode('model3d', { asset: k })]];
    root.append(h('div', { class: 'asset-item' }, th, h('div', { class: 'nm', title: m.name }, m.name, h('div', { class: 'muted small' }, { image: '图片', video: '视频', audio: '声音', model: '三维模型' }[m.kind])), ...acts.map(([t, f]) => h('button', { class: 'btn small ghost', onclick: f }, t))));
  }
}
function libStyles(root) {
  if (!S.doc) return;
  root.append(h('div', { class: 'hint' }, '风格决定整套配色与字体。组件里选“主色/辅色/正文”等风格色，换风格时会一起变。'));
  for (const [k, st] of Object.entries(XE.STYLES)) {
    const sw = h('div', { style: { display: 'flex', gap: '3px', margin: '4px 0' } }, ...['bg', 'bg2', 'accent', 'accent2', 'accent3', 'text'].map(c => h('i', { style: { width: '22px', height: '16px', borderRadius: '4px', background: st.colors[c], display: 'inline-block', border: '1px solid #333' } })));
    root.append(h('div', { class: 'asset-item' }, h('div', { class: 'nm' }, h('b', {}, k + (S.doc.style === k ? '（当前项目）' : '')), sw),
      h('button', { class: 'btn small', onclick: () => edit('项目风格：' + k, d => { d.style = k; }) }, '用于项目'), h('button', { class: 'btn small ghost', onclick: () => edit('镜头风格：' + k, () => { curShot().style = k; }) }, '仅本镜头')));
  }
}
export async function importAssets(kind, files) {
  if (!S.doc) { toast('请先打开或新建项目'); return []; }
  const accept = { image: 'image/*,.svg', video: 'video/*,.mp4,.mov,.webm,.mkv', audio: 'audio/*,.wav,.mp3,.m4a,.flac,.ogg', model: '.glb' }[kind] || 'image/*,video/*,audio/*,.svg,.glb,.mp4,.mov,.webm,.wav,.mp3,.m4a,.flac,.ogg';
  files = files || await pickFiles(accept, true); const keys = [];
  for (const f of files) {
    try { import('./ui.js').then(u => u.status(`正在导入 ${f.name}…`)); const r = await upload(`/api/asset/import?pid=${S.pid}&name=${encodeURIComponent(f.name)}`, f, p => import('./ui.js').then(u => u.status(`正在导入 ${f.name} ${(p * 100).toFixed(0)}%`)));
      edit('导入素材', d => { d.assets[r.key] = { name: r.name, kind: r.kind, ...(r.probe ? { duration: r.probe.duration, width: r.probe.width, height: r.probe.height } : {}) }; }); keys.push(r.key); toast('已导入：' + f.name, 'ok'); }
    catch (e) { toast(f.name + '：' + e.message, 'bad', 6000); }
  }
  import('./ui.js').then(u => u.status('就绪')); emit('assets'); return keys;
}

// ---------------------------------------------------------------- 时间轴
let tlScale = 100;
export function drawTimeline() {
  const rows = $('#tl-rows'), ruler = $('#tl-ruler'); rows.innerHTML = ''; ruler.innerHTML = ''; if (!S.doc) return;
  const s = curShot(); const width = Math.max(200, $('#timeline').clientWidth - 160); tlScale = width / s.duration;
  const step = s.duration > 40 ? 5 : s.duration > 12 ? 1 : .5;
  for (let t = 0; t <= s.duration + 1e-6; t += step) ruler.append(h('div', { class: 'tick', style: { left: t * tlScale + 'px' } }, t % 1 === 0 ? t + 's' : ''));
  const items = []; const rec = (list, depth) => { for (let i = list.length - 1; i >= 0; i--) { items.push([list[i], depth]); if (list[i].children && !list[i]._collapsed) rec(list[i].children, depth + 1); } }; rec(s.layers, 0);
  for (const [nd, depth] of items) {
    const st = nd.start || 0, en = nd.end > 0 ? Math.min(nd.end, s.duration) : s.duration;
    const bar = h('div', { class: 'tl-bar', style: { left: st * tlScale + 'px', width: Math.max(4, (en - st) * tlScale) + 'px' } }, h('div', { class: 'h l' }), h('div', { class: 'h r' }));
    const track = h('div', { class: 'tl-track' }, bar);
    for (const a of nd.anim || []) { const P = XE.PRESETS[a.preset]; if (!P) continue; const at = a.at ?? (P.group === 'out' ? en - P.dur : st); const dur = P.group === 'loop' && !(a.dur > 0) ? en - at : (a.dur ?? P.dur); track.append(h('div', { class: 'tl-anim ' + P.group, title: P.name, style: { left: at * tlScale + 'px', width: Math.max(3, dur * tlScale) + 'px', top: '1px' } })); }
    const times = new Set(); for (const tr of Object.values(nd.keys || {})) for (const k of tr) times.add(+k[0].toFixed(3));
    for (const t of times) track.append(h('div', { class: 'tl-key', title: '关键帧 ' + t + ' 秒', style: { left: t * tlScale + 'px' }, onclick: e => { e.stopPropagation(); setTime(t); select([nd.id]); } }));
    const row = h('div', { class: 'tl-row' + (S.sel.includes(nd.id) ? ' on' : '') }, h('div', { class: 'tl-name', style: { paddingLeft: 8 + depth * 12 + 'px' }, onclick: () => select([nd.id]) }, nd.name || nd.id), track);
    bar.addEventListener('mousedown', e => barDown(e, nd.id, e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'm'));
    track.addEventListener('mousedown', e => { if (e.target === track) { const r = track.getBoundingClientRect(); setTime((e.clientX - r.left) / tlScale); } });
    rows.append(row);
  }
  if (!items.length) rows.append(h('div', { class: 'empty', style: { padding: '14px' } }, '时间轴：添加图层后，这里显示每个图层的出现时段、动画（彩色细条）与关键帧（◆）。'));
  movePlayhead();
}
function movePlayhead() { if (!S.doc) return; $('#tl-playhead').style.left = 150 + S.t * tlScale + 'px'; }
function rulerDown(e) { const r = $('#tl-ruler').getBoundingClientRect(); const mv = ev => setTime((ev.clientX - r.left) / tlScale); mv(e); const upf = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', upf); }; window.addEventListener('mousemove', mv); window.addEventListener('mouseup', upf); }
function barDown(e, id, mode) {
  e.stopPropagation(); select([id]); const n0 = structuredClone(findNode(id)); const x0 = e.clientX; const s = curShot(); const dur = s.duration; const snap = v => Math.round(v * S.doc.fps) / S.doc.fps;
  const mv = ev => { const dt = (ev.clientX - x0) / tlScale; edit('调整出现时段', () => { const n = findNode(id); const st = n0.start || 0, en = n0.end > 0 ? n0.end : dur;
    if (mode === 'l') n.start = Math.max(0, Math.min(en - .05, snap(st + dt)));
    else if (mode === 'r') { const v = Math.max(st + .05, Math.min(dur, snap(en + dt))); n.end = v >= dur - 1e-6 ? 0 : v; }
    else { const len = en - st; const ns = Math.max(0, Math.min(dur - len, snap(st + dt))); const shift = ns - st; n.start = ns; n.end = n0.end > 0 ? ns + len : (ns + len >= dur - 1e-6 ? 0 : ns + len);
      n.anim = (n0.anim || []).map(a => (a.at !== undefined ? { ...a, at: +(a.at + shift).toFixed(3) } : a)); n.keys = Object.fromEntries(Object.entries(n0.keys || {}).map(([k, tr]) => [k, tr.map(q => [+(q[0] + shift).toFixed(4), ...q.slice(1)])])); } }, { merge: 'bar' + id + x0 }); };
  const upf = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', upf); }; window.addEventListener('mousemove', mv); window.addEventListener('mouseup', upf);
}
