// 属性面板与动画面板：根据组件定义自动生成中文控件；有关键帧的属性按当前时间写关键帧。
import * as XE from '../engine/index.js';
import { S, on, emit, curShot, findNode, edit, selNodes, palette, writeProp, liveValue, hasTrack, keyAt, toggleKey, animatable, getDeep, setDeep, keyPath } from './state.js';
import { $, h, colorControl, popup, toast, fmtTime } from './ui.js';
import { openIconPicker, importAssets } from './panels.js';

let bound = [];
const n = id => findNode(id);
export function initInspector() {
  on('sel', render); on('shot', render); on('time', refresh);
  on('doc', (label, opts = {}) => { if (opts.fromInspector) refresh(); else render(); });
  on('focus-text', id => { const ta = $('#tab-props textarea'); $$tab('props'); if (ta) { ta.focus(); ta.select(); } });
  render();
}
function $$tab(name) { document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name)); document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + name)); }
function refresh() { for (const b of bound) { try { b.refresh && b.refresh(); } catch (e) { } } }
const ed = (label, id, path, v, merge = true) => edit(label, () => { const x = n(id); if (x) writeProp(x, path, v); }, { merge: merge ? 'p:' + id + ':' + path : null, fromInspector: true });

function sec(title, body, closed = false, extra = null) {
  const s = h('div', { class: 'sec' + (closed ? ' closed' : '') }, h('h4', { onclick: () => s.classList.toggle('closed') }, h('span', {}, title), h('span', { class: 'grow' }), extra), h('div', { class: 'body' }, body)); return s;
}
function row(label, ctl, kb, wide) { return h('div', { class: 'row' + (wide ? ' wide' : '') }, h('label', { title: label }, label), ctl, kb || h('span')); }
function keyBtn(id, path) {
  const b = h('button', { class: 'kbtn', title: '在当前时间添加/删除关键帧' }, '◆');
  const upd = () => { const x = n(id); if (!x) return; const tr = hasTrack(x, path), at = keyAt(x, path, S.t) >= 0; b.className = 'kbtn' + (at ? ' on' : tr ? ' track' : ''); };
  b.onclick = () => { edit('关键帧', () => toggleKey(n(id), path), { fromInspector: true }); upd(); };
  upd(); bound.push({ refresh: upd }); return b;
}
// 数值控件：滑块 + 数字框
function numCtl(id, path, spec, label) {
  const lo = spec.min ?? -1e9, hi = spec.max ?? 1e9, span = hi - lo; const step = spec.step || (spec.type === 'int' ? 1 : span <= 2 ? .01 : span <= 60 ? .1 : 1);
  const val = () => { const v = liveValue(n(id), path); return v === null || v === undefined ? '' : v; };
  const num = h('input', { type: 'number', step, value: fix(val(), step) });
  const slider = span <= 100000 && isFinite(span) ? h('input', { type: 'range', min: lo, max: hi, step, value: val() }) : null;
  const set = (v, merge) => { if (v === '' || !Number.isFinite(+v)) return; v = Math.min(hi, Math.max(lo, +v)); if (spec.type === 'int') v = Math.round(v); ed('修改' + label, id, path, v, merge); };
  num.onchange = () => set(num.value, false); num.onkeydown = e => { if (e.key === 'Enter') num.blur(); };
  if (slider) slider.oninput = () => { num.value = fix(slider.value, step); set(slider.value, true); };
  bound.push({ refresh: () => { const v = val(); if (document.activeElement !== num) num.value = fix(v, step); if (slider && document.activeElement !== slider) slider.value = v; } });
  return h('div', { class: 'ctl' }, slider, num);
}
const fix = (v, step) => (v === '' || v === null || v === undefined ? '' : step >= 1 ? Math.round(+v) : +(+v).toFixed(step >= .1 ? 2 : 3));

function propControl(node, spec, prefix = 'props.') {
  const id = node.id, path = prefix + spec.key, label = spec.label; const kb = animatable(node, path) ? keyBtn(id, path) : null; const cur = getDeep(node, path);
  switch (spec.type) {
    case 'number': case 'int': return row(label, numCtl(id, path, spec, label), kb);
    case 'color': { const c = colorControl(liveValue(node, path), v => ed('修改' + label, id, path, v, false), palette, spec.default === '' || spec.default === 'none'); bound.push({ refresh: () => c.set(liveValue(n(id), path)) }); return row(label, c, kb); }
    case 'bool': { const cb = h('input', { type: 'checkbox', checked: !!cur, onchange: () => ed('修改' + label, id, path, cb.checked, false) }); return row(label, h('div', { class: 'ctl' }, cb), null); }
    case 'choice': { const sel = h('select', { onchange: () => { const o = spec.options[sel.selectedIndex]; ed('修改' + label, id, path, o, false); } }, spec.options.map((o, i) => h('option', { selected: o === cur }, (spec.labels || spec.options)[i])));
      return row(label, h('div', { class: 'ctl' }, sel)); }
    case 'text': { const inp = h('input', { type: 'text', value: cur ?? '', oninput: () => ed('修改' + label, id, path, inp.value) }); return row(label, h('div', { class: 'ctl' }, inp)); }
    case 'longtext': { const ta = h('textarea', { rows: Math.min(8, Math.max(2, String(cur || '').split('\n').length + 1)), oninput: () => ed('修改' + label, id, path, ta.value) }); ta.value = cur ?? '';
      return row(label + (spec.key === 'text' ? '（**主色** ==辅色==）' : ''), ta, null, true); }
    case 'lines': { const ta = h('textarea', { rows: 4, oninput: () => ed('修改' + label, id, path, ta.value.split('\n')) }); ta.value = (Array.isArray(cur) ? cur : []).join('\n'); return row(label, ta, null, true); }
    case 'icon': { const show = h('canvas', { width: 26, height: 26 }); const name = h('span', { class: 'small muted' }, cur || '（无）');
      paintIcon(show, cur); const b = h('button', { class: 'btn small', onclick: () => openIconPicker(v => { ed('修改' + label, id, path, v, false); }) }, '选择图标');
      const clr = cur ? h('button', { class: 'btn small ghost', onclick: () => ed('清除图标', id, path, '', false) }, '清除') : null;
      return row(label, h('div', { class: 'ctl' }, show, name, b, clr)); }
    case 'asset': { const kind = spec.kind; const list = Object.entries(S.doc.assets).filter(([k, m]) => m.kind === kind || (kind === 'image' && m.kind === 'image'));
      const opts = [h('option', { value: '' }, '（未选择）'), ...(spec.default && spec.default.startsWith('builtin:') ? [h('option', { value: 'builtin:coupling.glb', selected: cur === 'builtin:coupling.glb' }, '内置：联轴器'), h('option', { value: 'builtin:cartridge.glb', selected: cur === 'builtin:cartridge.glb' }, '内置：滤芯')] : []),
        ...list.map(([k, m]) => h('option', { value: k, selected: k === cur }, m.name))];
      const sel = h('select', { onchange: () => ed('更换素材', id, path, sel.value, false) }, opts);
      const imp = h('button', { class: 'btn small', onclick: async () => { const keys = await importAssets(kind); if (keys && keys[0]) ed('更换素材', id, path, keys[0], false); } }, '导入…');
      return row(label, h('div', { class: 'ctl' }, sel, imp)); }
    case 'ref': { const ids = []; const walkL = (l, d) => l.forEach(x => { if (x.id !== id) ids.push([x.id, '　'.repeat(d) + (x.name || x.id)]); if (x.children) walkL(x.children, d + 1); }); walkL(curShot().layers, 0);
      const isPt = Array.isArray(cur);
      const sel = h('select', { onchange: () => ed('修改' + label, id, path, sel.value === '@pt' ? [960, 540] : sel.value, false) }, [h('option', { value: '' }, '（无）'), ...ids.map(([v, t]) => h('option', { value: v, selected: v === cur }, t)), h('option', { value: '@pt', selected: isPt }, '坐标点…')]);
      const ctl = h('div', { class: 'ctl' }, sel);
      if (isPt) { const px = h('input', { type: 'number', value: cur[0], style: { width: '64px' } }), py = h('input', { type: 'number', value: cur[1], style: { width: '64px' } }); const upd = () => ed('修改' + label, id, path, [+px.value, +py.value], false); px.onchange = upd; py.onchange = upd; ctl.append(px, py); }
      return row(label, ctl); }
    case 'table': case 'grid': return tableCtl(node, spec, path);
    case 'points': case 'json': { const ta = h('textarea', { rows: 3, spellcheck: false }); ta.value = JSON.stringify(cur); ta.onchange = () => { try { ed('修改' + label, id, path, JSON.parse(ta.value), false); ta.style.borderColor = ''; } catch (e) { ta.style.borderColor = '#ff6b6b'; toast('格式错误：' + e.message, 'bad'); } };
      return row(label + '（JSON）', ta, null, true); }
  }
  return row(label, h('span', { class: 'muted' }, '—'));
}
function tableCtl(node, spec, path) {
  const id = node.id; const data = (getDeep(node, path) || []).map(r => [...r]);
  const cols = spec.columns || (data[0] ? data[0].map((_, i) => ({ key: 'c' + i, label: '列' + (i + 1), type: typeof data[0][i] === 'number' ? 'number' : 'text' })) : [{ key: 'a', label: '内容', type: 'text' }]);
  const ncol = Math.max(cols.length, ...data.map(r => r.length));
  const save = () => ed('修改' + spec.label, id, path, data.map(r => r.map((v, j) => ((cols[j] || {}).type === 'number' && v !== '' && v !== null && Number.isFinite(+v)) ? +v : v)), true);
  const tb = h('table', { class: 'grid' });
  const draw = () => {
    tb.innerHTML = ''; tb.append(h('tr', {}, Array.from({ length: ncol }, (_, j) => h('td', { class: 'muted small' }, (cols[j] || {}).label || '列' + (j + 1))), h('td')));
    data.forEach((r, i) => tb.append(h('tr', {}, Array.from({ length: ncol }, (_, j) => { const inp = h('input', { type: 'text', value: r[j] ?? '' }); inp.oninput = () => { r[j] = inp.value; save(); }; return h('td', {}, inp); }),
      h('td', { class: 'del', title: '删除此行', onclick: () => { data.splice(i, 1); save(); draw(); } }, '×'))));
  };
  draw();
  const add = h('button', { class: 'btn small', onclick: () => { data.push(Array.from({ length: ncol }, (_, j) => ((cols[j] || {}).type === 'number' ? 0 : ''))); save(); draw(); } }, '＋ 添加一行');
  return h('div', { class: 'row wide' }, h('label', {}, spec.label), tb, add);
}
export function paintIcon(cv, id) {
  const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); if (!id) return;
  const ic = S.assets.icon(id); if (!ic) { setTimeout(() => paintIcon(cv, id), 300); return; }
  import('../engine/media.js').then(m => m.drawIcon(g, ic, 2, 2, cv.width - 4, '#cfe6ff', '#4ea8ff', {}));
}

// ---------------------------------------------------------------- 属性面板
function render() {
  bound = []; const root = $('#tab-props'); root.innerHTML = ''; const aroot = $('#tab-anim'); aroot.innerHTML = '';
  if (!S.doc) { root.append(h('div', { class: 'empty' }, '尚未打开项目')); return; }
  const nodes = selNodes();
  if (!nodes.length) { root.append(shotPanel()); aroot.append(cameraAnimPanel()); return; }
  if (nodes.length > 1) { root.append(h('div', { class: 'hint' }, `已选中 ${nodes.length} 个图层。可拖动画布整体移动，或在“图层”页组合。`), alignTools(nodes)); aroot.append(h('div', { class: 'empty' }, '请选择单个图层编辑动画')); return; }
  const node = nodes[0]; const def = XE.component(node.type);
  root.append(h('div', { class: 'hint' }, h('b', {}, def ? def.name : node.type), def && def.desc ? '　' + def.desc : ''));
  // 基本
  const nameInp = h('input', { type: 'text', value: node.name || '', oninput: () => edit('重命名', () => { n(node.id).name = nameInp.value; }, { merge: 'name' + node.id, fromInspector: true }) });
  const idSpan = h('span', { class: 'small muted', title: '连线、遮罩、跟随路径按这个 ID 引用图层' }, 'ID ' + node.id);
  const copyId = h('button', { class: 'btn small ghost', onclick: () => { navigator.clipboard.writeText(node.id).then(() => toast('已复制图层 ID')); } }, '复制ID');
  root.append(sec('图层', [row('名称', h('div', { class: 'ctl' }, nameInp)), row('标识', h('div', { class: 'ctl' }, idSpan, copyId)),
    row('显示', h('div', { class: 'ctl' }, h('input', { type: 'checkbox', checked: !node.hidden, onchange: e => edit('显示/隐藏', () => { n(node.id).hidden = !e.target.checked; }, { fromInspector: true }) }), h('span', { class: 'muted small' }, '　锁定'), h('input', { type: 'checkbox', checked: !!node.locked, onchange: e => edit('锁定', () => { n(node.id).locked = e.target.checked; }, { fromInspector: true }) })))]));
  // 变换
  if (node.type !== 'connector') {
    const T = [['x', '水平位置', -4000, 6000], ['y', '垂直位置', -3000, 4000], ['w', '宽度', 1, 6000], ['h', '高度', 1, 4000], ['rot', '旋转', -360, 360], ['scale', '缩放', 0, 5], ['opacity', '不透明度', 0, 1], ['z', '景深（远 +）', -.9, 10]];
    const rows = T.map(([k, lab, lo, hi]) => row(lab, numCtl(node.id, k, { min: lo, max: hi, type: 'number', step: k === 'opacity' || k === 'scale' || k === 'z' ? .01 : 1 }, lab), keyBtn(node.id, k)));
    rows.push(row('固定在屏幕', h('div', { class: 'ctl' }, h('input', { type: 'checkbox', checked: !!node.fixed, onchange: e => edit('固定在屏幕', () => { n(node.id).fixed = e.target.checked; }, { fromInspector: true }) }), h('span', { class: 'muted small' }, '不随镜头运动（标题、字幕条）'))));
    root.append(sec('位置与变换', rows));
  }
  const tm = [row('出现时间', numCtl(node.id, 'start', { min: 0, max: curShot().duration, step: .05 }, '出现时间'), h('button', { class: 'kbtn', title: '设为当前时间', onclick: () => ed('出现时间', node.id, 'start', +S.t.toFixed(3), false) }, '⇤')),
    row('消失时间', numCtl(node.id, 'end', { min: 0, max: curShot().duration, step: .05 }, '消失时间'), h('button', { class: 'kbtn', title: '设为当前时间', onclick: () => ed('消失时间', node.id, 'end', +S.t.toFixed(3), false) }, '⇥')),
    h('div', { class: 'hint' }, '消失时间为 0 表示持续到镜头结束。')];
  root.append(sec('出现时间', tm));
  // 组件参数
  if (def && def.props.length) {
    const groups = def.props.filter(p => !p.hidden).map(p => propControl(node, p));
    if (node.type === 'path') groups.unshift(h('div', { class: 'hint' }, '在画布上拖动黄色控制点改变形状；双击路径附近添加控制点；按住 Alt 点击控制点删除。'));
    if (node.type === 'model3d' && node.props.asset) { const hint = h('div', { class: 'hint' }, '读取部件名称…'); groups.unshift(hint);
      (async () => { try { const url = node.props.asset.startsWith('builtin:') ? '/library/models/' + node.props.asset.slice(8) : `/pf/${S.pid}/${node.props.asset}`; const buf = await (await fetch(url)).arrayBuffer(); const { modelParts } = await import('../engine/model3d.js'); const names = modelParts(buf);
        hint.textContent = '模型部件：' + (names.length ? names.join('、') : '（未命名）') + '。在“部件位移”“高亮部件名”“透视时保持实体的部件”中填写这些名称。'; } catch (e) { hint.textContent = '无法读取部件：' + e.message; } })(); }
    root.append(sec(def.name + ' 参数', groups));
  }
  // 效果
  const fx = node.fx || {}; const fxRows = [['shadow', '阴影', 0, 1], ['glow', '发光', 0, 1], ['blur', '模糊', 0, 60], ['tint', '着色强度', 0, 1]].map(([k, lab, lo, hi]) => row(lab, numCtl(node.id, 'fx.' + k, { min: lo, max: hi, step: hi > 1 ? .5 : .01 }, lab), keyBtn(node.id, 'fx.' + k)));
  fxRows.push(propControl(node, { key: 'glowColor', label: '发光颜色', type: 'color', default: '' }, 'fx.'));
  fxRows.push(propControl(node, { key: 'tintColor', label: '着色颜色', type: 'color', default: 'accent2' }, 'fx.'));
  const blends = [['normal', '正常'], ['screen', '滤色（变亮）'], ['multiply', '正片叠底（变暗）'], ['overlay', '叠加'], ['lighter', '相加发光'], ['soft-light', '柔光']];
  fxRows.push(row('混合模式', h('div', { class: 'ctl' }, h('select', { onchange: e => edit('混合模式', () => setDeep(n(node.id), 'fx.blend', e.target.value), { fromInspector: true }) }, blends.map(([v, t]) => h('option', { value: v, selected: (fx.blend || 'normal') === v }, t))))));
  const shapes = []; const wl = l => l.forEach(x => { if (x.id !== node.id && XE.component(x.type)?.shapePath) shapes.push(x); if (x.children) wl(x.children); }); wl(curShot().layers);
  fxRows.push(row('遮罩', h('div', { class: 'ctl' }, h('select', { onchange: e => edit('遮罩', () => { const x = n(node.id); if (e.target.value) x.mask = e.target.value; else delete x.mask; }, { fromInspector: true }) }, [h('option', { value: '' }, '（无）'), ...shapes.map(s => h('option', { value: s.id, selected: node.mask === s.id }, s.name || s.id))]),
    h('label', { class: 'small muted' }, h('input', { type: 'checkbox', checked: !!node.maskInvert, onchange: e => edit('反向遮罩', () => { n(node.id).maskInvert = e.target.checked; }, { fromInspector: true }) }), '反向'))));
  fxRows.push(h('div', { class: 'hint' }, '遮罩：只在所选形状范围内显示本图层；被用作遮罩的形状自身不显示。'));
  root.append(sec('效果', fxRows, true));
  // 动画页
  aroot.append(animPanel(node));
}
function alignTools(nodes) {
  const ids = nodes.map(x => x.id);
  const al = (fn, label) => h('button', { class: 'btn small', onclick: () => edit(label, () => { const ns = ids.map(n); const xs = ns.map(x => x.x), ys = ns.map(x => x.y); fn(ns, xs, ys); }) }, label);
  return sec('对齐与分布', [h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
    al((ns, xs) => { const m = Math.min(...xs); ns.forEach(x => writeProp(x, 'x', m)); }, '左对齐'), al((ns, xs) => { const m = (Math.min(...xs) + Math.max(...xs)) / 2; ns.forEach(x => writeProp(x, 'x', m)); }, '水平居中'),
    al((ns, xs) => { const m = Math.max(...xs); ns.forEach(x => writeProp(x, 'x', m)); }, '右对齐'), al((ns, xs, ys) => { const m = Math.min(...ys); ns.forEach(x => writeProp(x, 'y', m)); }, '顶对齐'),
    al((ns, xs, ys) => { const m = (Math.min(...ys) + Math.max(...ys)) / 2; ns.forEach(x => writeProp(x, 'y', m)); }, '垂直居中'), al((ns, xs, ys) => { const m = Math.max(...ys); ns.forEach(x => writeProp(x, 'y', m)); }, '底对齐'),
    al(ns => { const s = [...ns].sort((a, b) => a.x - b.x); const a = s[0].x, b = s[s.length - 1].x; s.forEach((x, i) => writeProp(x, 'x', a + (b - a) * i / Math.max(1, s.length - 1))); }, '水平等距'),
    al(ns => { const s = [...ns].sort((a, b) => a.y - b.y); const a = s[0].y, b = s[s.length - 1].y; s.forEach((x, i) => writeProp(x, 'y', a + (b - a) * i / Math.max(1, s.length - 1))); }, '垂直等距'))]);
}

// ---------------------------------------------------------------- 镜头面板（未选中图层时）
function shotPanel() {
  const s = curShot(); const sid = s.id; const box = h('div');
  const es = (label, fn, merge) => edit(label, () => fn(S.doc.shots.find(x => x.id === sid)), { merge, fromInspector: true });
  box.append(h('div', { class: 'hint' }, '未选中图层：这里设置当前镜头。点击画面中的对象可编辑它。'));
  const nm = h('input', { type: 'text', value: s.name, oninput: () => es('镜头名称', x => { x.name = nm.value; }, 'sn' + sid) });
  const du = h('input', { type: 'number', min: .2, max: 600, step: .1, value: s.duration, onchange: () => es('镜头时长', x => { x.duration = Math.max(.2, Math.min(600, +du.value || 5)); }) });
  const styles = Object.keys(XE.STYLES);
  const st = h('select', { onchange: () => es('镜头风格', x => { if (st.value) x.style = st.value; else delete x.style; }) }, [h('option', { value: '' }, '（跟随项目：' + S.doc.style + '）'), ...styles.map(k => h('option', { selected: s.style === k }, k))]);
  box.append(sec('镜头', [row('名称', h('div', { class: 'ctl' }, nm)), row('时长（秒）', h('div', { class: 'ctl' }, du)), row('风格', h('div', { class: 'ctl' }, st)),
    row('备注/旁白', (() => { const ta = h('textarea', { rows: 3, placeholder: '这一镜头要讲的话、分镜说明（不会出现在画面中）', oninput: () => es('镜头备注', x => { x.notes = ta.value; }, 'nt' + sid) }); ta.value = s.notes || ''; return ta; })(), null, true)]));
  // 背景
  const bgs = XE.components().filter(c => c.background); const bg = s.background || { type: '' };
  const bsel = h('select', { onchange: () => es('背景', x => { x.background = bsel.value ? { type: bsel.value, props: {} } : null; }) }, [h('option', { value: '' }, '（风格默认）'), ...bgs.map(c => h('option', { value: c.type, selected: bg.type === c.type }, c.name))]);
  const brows = [row('背景类型', h('div', { class: 'ctl' }, bsel))];
  if (s.background) { const d = XE.component(s.background.type); const fake = { id: '__bg', type: s.background.type, props: s.background.props || {} };
    for (const p of d.props.filter(q => !q.hidden)) brows.push(bgControl(sid, p)); }
  box.append(sec('背景', brows));
  // 转场
  const tr = s.transition || { type: 'cut', duration: .6 };
  const tsel = h('select', { onchange: () => es('转场', x => { x.transition = { ...(x.transition || {}), type: tsel.value }; }) }, Object.entries(XE.TRANSITIONS).map(([k, v]) => h('option', { value: k, selected: tr.type === k }, v)));
  const tdu = h('input', { type: 'number', min: 0, max: 5, step: .05, value: tr.duration ?? .6, onchange: () => es('转场时长', x => { x.transition = { ...(x.transition || {}), duration: +tdu.value }; }) });
  const tdir = h('select', { onchange: () => es('转场方向', x => { x.transition = { ...(x.transition || {}), dir: tdir.value }; }) }, [['left', '向左'], ['right', '向右'], ['up', '向上'], ['down', '向下']].map(([v, t]) => h('option', { value: v, selected: (tr.dir || 'left') === v }, t)));
  box.append(sec('进入本镜头的转场', [row('方式', h('div', { class: 'ctl' }, tsel)), row('时长（秒）', h('div', { class: 'ctl' }, tdu)), row('方向（擦除/推移）', h('div', { class: 'ctl' }, tdir))]));
  // 镜头运动
  box.append(cameraSection(s));
  return box;
}
function bgControl(sid, p) {
  const get = () => { const s = S.doc.shots.find(x => x.id === sid); return (s.background.props || {})[p.key] ?? p.default; };
  const set = (v, merge) => edit('修改背景', () => { const s = S.doc.shots.find(x => x.id === sid); s.background.props = { ...(s.background.props || {}), [p.key]: v }; }, { merge: merge ? 'bg' + sid + p.key : null, fromInspector: true });
  if (p.type === 'number' || p.type === 'int') { const lo = p.min ?? 0, hi = p.max ?? 100; const sl = h('input', { type: 'range', min: lo, max: hi, step: p.type === 'int' ? 1 : (hi - lo) / 200, value: get() }); const nb = h('input', { type: 'number', value: get(), step: p.type === 'int' ? 1 : .01 });
    sl.oninput = () => { nb.value = sl.value; set(+sl.value, true); }; nb.onchange = () => set(+nb.value, false); return row(p.label, h('div', { class: 'ctl' }, sl, nb)); }
  if (p.type === 'color') return row(p.label, colorControl(get(), v => set(v, false), palette));
  if (p.type === 'bool') { const cb = h('input', { type: 'checkbox', checked: !!get(), onchange: () => set(cb.checked, false) }); return row(p.label, h('div', { class: 'ctl' }, cb)); }
  if (p.type === 'choice') { const sel = h('select', { onchange: () => set(p.options[sel.selectedIndex], false) }, p.options.map((o, i) => h('option', { selected: o === get() }, (p.labels || p.options)[i]))); return row(p.label, h('div', { class: 'ctl' }, sel)); }
  if (p.type === 'asset') { const list = Object.entries(S.doc.assets).filter(([k, m]) => m.kind === p.kind); const sel = h('select', { onchange: () => set(sel.value, false) }, [h('option', { value: '' }, '（未选择）'), ...list.map(([k, m]) => h('option', { value: k, selected: k === get() }, m.name))]);
    return row(p.label, h('div', { class: 'ctl' }, sel, h('button', { class: 'btn small', onclick: async () => { const k = await importAssets(p.kind); if (k && k[0]) set(k[0], false); } }, '导入…'))); }
  return row(p.label, h('span', { class: 'muted' }, String(get())));
}
const CAM = [['x', '水平移动', -2000, 2000], ['y', '垂直移动', -1200, 1200], ['zoom', '推拉（缩放）', .2, 5], ['rot', '旋转', -45, 45], ['dof', '景深模糊', 0, 3], ['focus', '对焦深度', -1, 10], ['shake', '手持晃动', 0, 3]];
function cameraSection(s) {
  const sid = s.id; const rows = [];
  for (const [k, lab, lo, hi] of CAM) {
    const get = () => { const sh = S.doc.shots.find(x => x.id === sid); const tr = sh.camera && sh.camera.keys && sh.camera.keys[k]; return tr && tr.length ? XE.evalTrack(tr, S.t) : (sh.camera || {})[k] ?? (k === 'zoom' ? 1 : 0); };
    const sl = h('input', { type: 'range', min: lo, max: hi, step: (hi - lo) / 400, value: get() }); const nb = h('input', { type: 'number', step: k === 'zoom' ? .01 : 1, value: +(+get()).toFixed(3) });
    const set = (v, merge) => edit('镜头运动', () => { const sh = S.doc.shots.find(x => x.id === sid); sh.camera = sh.camera || { x: 0, y: 0, zoom: 1, keys: {} }; sh.camera.keys = sh.camera.keys || {}; const tr = sh.camera.keys[k];
      if (S.rec || (tr && tr.length)) { const T = sh.camera.keys[k] = tr || []; if (!T.length && S.t > 0) T.push([0, sh.camera[k] ?? (k === 'zoom' ? 1 : 0), 'inOut']); const eps = .5 / S.doc.fps; const i = T.findIndex(q => Math.abs(q[0] - S.t) < eps); if (i >= 0) T[i][1] = v; else { T.push([+S.t.toFixed(4), v, 'inOut']); T.sort((a, b) => a[0] - b[0]); } }
      else sh.camera[k] = v; }, { merge: merge ? 'cam' + sid + k : null, fromInspector: true });
    sl.oninput = () => { nb.value = (+sl.value).toFixed(3); set(+sl.value, true); }; nb.onchange = () => set(+nb.value, false);
    const kb = h('button', { class: 'kbtn', title: '在当前时间添加/删除镜头关键帧' }, '◆');
    const upd = () => { const sh = S.doc.shots.find(x => x.id === sid); const tr = sh && sh.camera && sh.camera.keys && sh.camera.keys[k]; const at = tr && tr.some(q => Math.abs(q[0] - S.t) < .5 / S.doc.fps); kb.className = 'kbtn' + (at ? ' on' : tr && tr.length ? ' track' : ''); if (document.activeElement !== nb) nb.value = +(+get()).toFixed(3); if (document.activeElement !== sl) sl.value = get(); };
    kb.onclick = () => { edit('镜头关键帧', () => { const sh = S.doc.shots.find(x => x.id === sid); sh.camera = sh.camera || { x: 0, y: 0, zoom: 1, keys: {} }; sh.camera.keys = sh.camera.keys || {}; const T = sh.camera.keys[k] || []; const eps = .5 / S.doc.fps; const i = T.findIndex(q => Math.abs(q[0] - S.t) < eps);
      if (i >= 0) T.splice(i, 1); else { T.push([+S.t.toFixed(4), get(), 'inOut']); T.sort((a, b) => a[0] - b[0]); } if (T.length) sh.camera.keys[k] = T; else delete sh.camera.keys[k]; }, { fromInspector: true }); upd(); };
    bound.push({ refresh: upd }); upd();
    rows.push(row(lab, h('div', { class: 'ctl' }, sl, nb), kb));
  }
  rows.push(h('div', { class: 'hint' }, '在开头和结尾各打一个 ◆ 关键帧即可做推拉摇移。图层的“景深”越大越远，镜头移动时移动越慢，形成纵深感。'));
  rows.push(h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, ...[['缓慢推近', { zoom: [[0, 1], ['D', 1.08]] }], ['缓慢拉远', { zoom: [[0, 1.08], ['D', 1]] }], ['向右平移', { x: [[0, -60], ['D', 60]] }], ['推近并上移', { zoom: [[0, 1], ['D', 1.12]], y: [[0, 0], ['D', -40]] }], ['清除镜头运动', null]].map(([lab, preset]) =>
    h('button', { class: 'btn small ghost', onclick: () => edit('镜头运动预设', () => { const sh = S.doc.shots.find(x => x.id === sid); sh.camera = { x: 0, y: 0, zoom: 1, ...(sh.camera || {}), keys: {} }; if (preset) for (const [k, tr] of Object.entries(preset)) sh.camera.keys[k] = tr.map(([t, v]) => [t === 'D' ? sh.duration : t, v, 'sineInOut']); }) }, lab))));
  return sec('镜头运动', rows);
}
function cameraAnimPanel() { return h('div', { class: 'empty' }, '选择一个图层后，在这里添加入场、强调、退场动画。镜头的推拉摇移在“属性”页的“镜头运动”中设置。'); }

// ---------------------------------------------------------------- 动画面板
const GROUPS = [['in', '入场'], ['emph', '强调'], ['loop', '循环'], ['out', '退场']];
function animPanel(node) {
  const box = h('div'); const id = node.id; const isGroup = node.type === 'group';
  const add = h('button', { class: 'btn primary small' }, '＋ 添加动画');
  add.onclick = () => popup(add, GROUPS.flatMap(([g, gl]) => [{ label: '— ' + gl + ' —', disabled: true }, ...Object.entries(XE.PRESETS).filter(([k, p]) => p.group === g).map(([k, p]) => ({ label: p.name, action: () => addAnim(id, k) }))]));
  box.append(h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '6px' } }, add, h('span', { class: 'hint' }, '开始时间默认为当前时间')));
  const list = node.anim || [];
  if (!list.length) box.append(h('div', { class: 'hint' }, '还没有动画。常用组合：入场“浮起/弹出/描绘”，强调“脉冲/高亮变色”，退场“淡出”。'));
  list.forEach((a, i) => box.append(animItem(node, a, i, isGroup)));
  // 关键帧列表
  const keys = node.keys || {}; const kbox = [];
  for (const [path, tr] of Object.entries(keys)) {
    const nm = path.startsWith('props.') ? ((XE.component(node.type)?.props.find(p => p.key === path.slice(6)) || {}).label || path) : (XE.BASE_ANIM_NAMES[path] || path);
    kbox.push(h('div', { class: 'anim-item' }, h('div', { class: 'hd' }, h('b', {}, nm), h('button', { class: 'btn small ghost', onclick: () => edit('删除关键帧轨道', () => { delete n(id).keys[path]; }) }, '删除整条')),
      ...tr.map((k, j) => h('div', { class: 'row' }, h('label', {}, '第 ' + (j + 1) + ' 帧'), h('div', { class: 'ctl' },
        h('input', { type: 'number', step: .05, value: k[0], style: { width: '62px' }, title: '时间（秒）', onchange: e => edit('关键帧时间', () => { const T = n(id).keys[path]; T[j][0] = Math.max(0, +e.target.value); T.sort((a, b) => a[0] - b[0]); }) }),
        typeof k[1] === 'number' ? h('input', { type: 'number', step: .01, value: +(+k[1]).toFixed(3), style: { width: '70px' }, title: '数值', onchange: e => edit('关键帧数值', () => { n(id).keys[path][j][1] = +e.target.value; }) }) : h('span', { class: 'small' }, String(k[1]).slice(0, 12)),
        h('select', { title: '从这一帧出发的缓动', onchange: e => edit('关键帧缓动', () => { n(id).keys[path][j][2] = e.target.value; }) }, Object.entries(XE.EASE_NAMES).map(([v, t]) => h('option', { value: v, selected: (k[2] || 'inOut') === v }, t)))),
        h('button', { class: 'kbtn', title: '删除', onclick: () => edit('删除关键帧', () => { const T = n(id).keys[path]; T.splice(j, 1); if (!T.length) delete n(id).keys[path]; }) }, '×')))));
  }
  box.append(sec('关键帧', kbox.length ? kbox : [h('div', { class: 'hint' }, '在属性旁点 ◆ 或开启“◆ 记录关键帧”后修改属性，就会在当前时间记录关键帧。')], false));
  // 沿路径运动
  const paths = []; const wl = l => l.forEach(x => { if (x.id !== id && XE.component(x.type)?.shapePath) paths.push(x); if (x.children) wl(x.children); }); wl(curShot().layers);
  const f = node.follow || {};
  const psel = h('select', { onchange: () => edit('沿路径运动', () => { const x = n(id); if (psel.value) x.follow = { ...(x.follow || {}), path: psel.value, from: x.follow?.from ?? x.start ?? 0 }; else delete x.follow; }) }, [h('option', { value: '' }, '（不跟随）'), ...paths.map(p => h('option', { value: p.id, selected: f.path === p.id }, p.name || p.id))]);
  const frows = [row('轨道图层', h('div', { class: 'ctl' }, psel))];
  if (f.path) {
    const fnum = (k, lab, d) => { const inp = h('input', { type: 'number', step: .05, value: f[k] ?? d }); inp.onchange = () => edit('沿路径运动', () => { n(id).follow[k] = +inp.value; }); return row(lab, h('div', { class: 'ctl' }, inp)); };
    frows.push(fnum('from', '开始（秒）', node.start || 0), fnum('to', '结束（秒）', node.end || curShot().duration));
    frows.push(row('朝向路径', h('div', { class: 'ctl' }, h('input', { type: 'checkbox', checked: !!f.orient, onchange: e => edit('朝向路径', () => { n(id).follow.orient = e.target.checked; }) }), h('span', { class: 'small muted' }, '　循环'), h('input', { type: 'checkbox', checked: !!f.loop, onchange: e => edit('循环运动', () => { n(id).follow.loop = e.target.checked; }) }))));
    frows.push(row('缓动', h('div', { class: 'ctl' }, h('select', { onchange: e => edit('缓动', () => { n(id).follow.ease = e.target.value; }) }, Object.entries(XE.EASE_NAMES).map(([v, t]) => h('option', { value: v, selected: (f.ease || 'inOut') === v }, t))))));
  }
  box.append(sec('沿路径运动', frows, !f.path));
  return box;
}
function addAnim(id, preset) {
  const P = XE.PRESETS[preset]; const node = n(id); const s = curShot();
  let at = +S.t.toFixed(2); if (P.group === 'out' && at < .01) at = Math.max(0, s.duration - P.dur - .2);
  const a = { preset, at, dur: P.group === 'loop' ? 0 : P.dur }; for (const o of P.opts || []) a[o.key] = o.default;
  if (node.type === 'group' && P.group === 'in') a.stagger = .12;
  edit('添加动画：' + P.name, () => { const x = n(id); x.anim = x.anim || []; x.anim.push(a); });
}
function animItem(node, a, i, isGroup) {
  const id = node.id; const P = XE.PRESETS[a.preset] || { name: a.preset, group: 'in', opts: [] };
  const upd = (k, v, merge) => edit('修改动画', () => { const x = n(id); x.anim[i][k] = v; }, { merge: merge ? 'an' + id + i + k : null, fromInspector: true });
  const numIn = (k, lab, d, step = .05) => { const inp = h('input', { type: 'number', step, value: a[k] ?? d, style: { width: '64px' } }); inp.onchange = () => upd(k, +inp.value); return h('span', { class: 'small muted' }, lab, inp); };
  const el = h('div', { class: 'anim-item' },
    h('div', { class: 'hd' }, h('span', { class: 'tag ' + P.group }, { in: '入场', out: '退场', emph: '强调', loop: '循环' }[P.group]), h('b', {}, P.name),
      h('button', { class: 'kbtn', title: '开始时间设为当前时间', onclick: () => upd('at', +S.t.toFixed(2)) }, '⇤'), h('button', { class: 'kbtn', title: '预览这个动画', onclick: () => { import('./state.js').then(m => m.setTime(Math.max(0, (a.at ?? 0) - .2))); import('./stage.js').then(m => { if (!S.playing) m.togglePlay(); }); } }, '▶'),
      h('button', { class: 'kbtn', title: '删除', onclick: () => edit('删除动画', () => { n(id).anim.splice(i, 1); }) }, '×')),
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' } }, numIn('at', '开始 ', 0), numIn('dur', P.group === 'loop' ? '时长(0=到结尾) ' : '时长 ', P.dur),
      h('span', { class: 'small muted' }, '缓动 ', h('select', { onchange: e => upd('ease', e.target.value || undefined) }, [h('option', { value: '' }, '默认'), ...Object.entries(XE.EASE_NAMES).map(([v, t]) => h('option', { value: v, selected: a.ease === v }, t))]))),
    (P.opts || []).length ? h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' } }, ...(P.opts || []).map(o => o.type === 'choice' ? h('span', { class: 'small muted' }, o.label + ' ', h('select', { onchange: e => upd(o.key, e.target.value) }, o.options.map((v, j) => h('option', { value: v, selected: (a[o.key] ?? o.default) === v }, (o.labels || o.options)[j]))))
      : o.type === 'color' ? h('span', { class: 'small muted' }, o.label + ' ', colorControl(a[o.key] ?? o.default, v => upd(o.key, v), palette)) : numIn(o.key, o.label + ' ', o.default, (o.max || 10) > 20 ? 1 : .01))) : null,
    isGroup && P.group !== 'loop' ? h('div', { style: { display: 'flex', gap: '8px', marginTop: '4px' } }, numIn('stagger', '子元素依次间隔 ', 0, .02), h('span', { class: 'small muted' }, '顺序 ', h('select', { onchange: e => upd('order', e.target.value) }, [['forward', '正序'], ['reverse', '倒序'], ['center', '从中间'], ['random', '随机']].map(([v, t]) => h('option', { value: v, selected: (a.order || 'forward') === v }, t))))) : null);
  return el;
}
