// 场景文件（schema 2）：新建、规范化与校验。普通 AI 生成的场景 JSON 也经由这里检查和自动修正。
import { component, componentId, components, defaultProps, presetId, PRESETS, easeId, STYLES, tokenId, parseColor, isNum, clamp, num, BASE_ANIM } from './core.js';
import { transitionId, TRANSITIONS } from './render.js';

export function uid(prefix = 'n') {
  const a = new Uint8Array(5); (globalThis.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => a[i] = Math.random() * 256);
  return prefix + Array.from(a, b => b.toString(36).padStart(2, '0')).join('').slice(0, 8);
}
export function newScene(name = '新项目', style = '深海蓝') {
  return { format: 'xuge-studio', schema: 2, name, fps: 24, width: 1920, height: 1080, style, assets: {}, tracks: { audio: [], captions: [] },
    captionStyle: { enabled: true, size: 44, position: 'bottom', box: true }, shots: [newShot('镜头 1')], meta: { created: new Date().toISOString() } };
}
export function newShot(name = '新镜头', duration = 5) {
  return { id: uid('s'), name, duration, background: null, camera: { x: 0, y: 0, zoom: 1, keys: {} }, transition: { type: 'crossfade', duration: .6 }, layers: [], notes: '' };
}
export function newNode(type, o = {}) {
  const def = component(type); const t = componentId(type) || type;
  const n = { id: uid(t === 'group' ? 'g' : 'n'), type: t, name: def ? def.name : t, x: 960, y: 540, w: def ? def.size[0] : 300, h: def ? def.size[1] : 200, rot: 0, scale: 1, opacity: 1, z: 0, start: 0, end: 0,
    props: defaultProps(t), anim: [], keys: {}, fx: {} };
  if (t === 'group') n.children = [];
  return Object.assign(n, o);
}

const FX_KEYS = { blur: [0, 200], glow: [0, 1], shadow: [0, 1], tint: [0, 1], shadowX: [-200, 200], shadowY: [-200, 200] };
const BLENDS = ['normal', 'screen', 'multiply', 'overlay', 'lighter', 'soft-light', 'color-dodge', 'darken', 'lighten', 'difference'];
const BLEND_ALIAS = { '正常': 'normal', '滤色': 'screen', '正片叠底': 'multiply', '叠加': 'overlay', '变亮': 'lighten', '变暗': 'darken', '柔光': 'soft-light', '相加': 'lighter' };

// 规范化 + 校验。返回 { doc, issues }；issues: {level:'error'|'warn'|'fix', where, msg}
// opts.iconExists(id) → true/false/undefined（未知时跳过检查）；opts.fix=false 时只报告不修改
export function validateScene(input, opts = {}) {
  const issues = []; const fix = opts.fix !== false;
  const add = (level, where, msg) => issues.push({ level, where, msg });
  let doc;
  try { doc = typeof input === 'string' ? JSON.parse(input) : structuredClone(input); }
  catch (e) { add('error', '文件', 'JSON 格式错误：' + (e.message || e) + '。常见原因：多了或少了逗号、引号不是英文半角、注释不允许出现在 JSON 中。'); return { doc: null, issues }; }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { add('error', '文件', '最外层必须是一个对象 {…}'); return { doc: null, issues }; }
  if (doc.schema === 1 && Array.isArray(doc.shots) && doc.shots.some(s => s.layers && s.layers.some(l => l.kind))) { add('warn', '文件', '这是 1.0 版工程，已按旧版迁移规则转换'); return { doc, issues, legacy: true }; }
  doc.format = 'xuge-studio'; doc.schema = 2;
  if (typeof doc.name !== 'string' || !doc.name.trim()) { doc.name = '未命名项目'; add('fix', '项目', '缺少项目名称，已设为“未命名项目”'); }
  if (![12, 15, 24, 25, 30, 48, 50, 60].includes(doc.fps)) { if (doc.fps !== undefined) add('fix', '项目', `帧率 ${doc.fps} 不支持，已改为 24`); doc.fps = 24; }
  doc.width = 1920; doc.height = 1080;
  if (!STYLES[doc.style]) { if (doc.style) add('fix', '项目', `未知风格“${doc.style}”，已改为“深海蓝”。可用：${Object.keys(STYLES).join('、')}`); doc.style = '深海蓝'; }
  if (!doc.assets || typeof doc.assets !== 'object' || Array.isArray(doc.assets)) doc.assets = {};
  doc.tracks = doc.tracks && typeof doc.tracks === 'object' ? doc.tracks : {};
  doc.tracks.audio = Array.isArray(doc.tracks.audio) ? doc.tracks.audio : []; doc.tracks.captions = Array.isArray(doc.tracks.captions) ? doc.tracks.captions : [];
  doc.captionStyle = { enabled: true, size: 44, position: 'bottom', box: true, ...(doc.captionStyle || {}) };
  if (!Array.isArray(doc.shots) || !doc.shots.length) { add('error', '项目', '至少需要一个镜头（shots 数组）'); doc.shots = []; }
  doc.meta = doc.meta && typeof doc.meta === 'object' ? doc.meta : {};
  // 音轨与字幕
  doc.tracks.audio = doc.tracks.audio.filter((a, i) => {
    const w = `音轨 ${i + 1}`; if (!a || typeof a.asset !== 'string') { add('warn', w, '缺少声音素材，已移除'); return false; }
    if (!doc.assets[a.asset]) add(opts.assetsOptional ? 'warn' : 'error', w, `声音素材“${a.asset}”不在素材表中，请先导入`);
    a.id = a.id || uid('a'); a.start = clampNum(a.start, 0, 36000, 0, w, '开始时间', add); a.offset = clampNum(a.offset, 0, 36000, 0, w, '素材起点', add);
    a.volume = clampNum(a.volume, 0, 4, 1, w, '音量', add); a.fadeIn = clampNum(a.fadeIn, 0, 60, 0, w, '淡入', add); a.fadeOut = clampNum(a.fadeOut, 0, 60, 0, w, '淡出', add);
    if (a.duration !== undefined && a.duration !== null) a.duration = clampNum(a.duration, .05, 36000, undefined, w, '时长', add);
    return true;
  });
  doc.tracks.captions = doc.tracks.captions.filter((c, i) => { if (!c || typeof c.text !== 'string' || !isNum(c.start) || !isNum(c.end) || c.end <= c.start) { add('warn', `字幕 ${i + 1}`, '字幕需要 start < end 和 text，已移除'); return false; } return true; }).sort((a, b) => a.start - b.start);
  const shotIds = new Set();
  doc.shots.forEach((s, si) => {
    const w0 = `镜头 ${si + 1}「${(s && s.name) || ''}」`;
    if (!s || typeof s !== 'object') { add('error', w0, '镜头必须是对象'); return; }
    if (!s.id || shotIds.has(s.id)) { s.id = uid('s'); } shotIds.add(s.id);
    s.name = typeof s.name === 'string' && s.name.trim() ? s.name : `镜头 ${si + 1}`;
    s.duration = clampNum(s.duration, .2, 600, 5, w0, '时长', add);
    if (s.style && !STYLES[s.style]) { add('fix', w0, `未知风格“${s.style}”，已改用项目风格`); delete s.style; }
    if (s.background) {
      if (typeof s.background === 'string') s.background = { type: s.background, props: {} };
      const bt = componentId(s.background.type); const bd = bt && component(bt);
      if (!bd || !bd.background) { add('fix', w0, `未知背景“${s.background.type}”，已改为渐变背景`); s.background = { type: 'bgGradient', props: {} }; }
      else { s.background.type = bt; s.background.props = checkProps(bd, s.background.props || {}, w0 + ' › 背景', add, doc, null, opts, fix); }
    } else s.background = null;
    s.camera = s.camera && typeof s.camera === 'object' ? s.camera : {};
    for (const [k, lo, hi, d] of [['x', -20000, 20000, 0], ['y', -20000, 20000, 0], ['zoom', .05, 20, 1], ['rot', -720, 720, 0], ['focus', -10, 100, 0], ['dof', 0, 10, 0], ['shake', 0, 10, 0]]) s.camera[k] = clampNum(s.camera[k], lo, hi, d, w0 + ' › 镜头运动', k, add);
    s.camera.keys = checkKeys(s.camera.keys, w0 + ' › 镜头运动', add, ['x', 'y', 'zoom', 'rot', 'focus', 'dof', 'shake'], null, s.duration);
    s.transition = s.transition && typeof s.transition === 'object' ? s.transition : { type: typeof s.transition === 'string' ? s.transition : 'cut' };
    const tt = transitionId(s.transition.type); if (s.transition.type && !TRANSITIONS[s.transition.type] && tt === 'cut' && !['cut', '切换'].includes(s.transition.type)) add('fix', w0, `未知转场“${s.transition.type}”，已改为切换。可用：${Object.values(TRANSITIONS).join('、')}`);
    s.transition.type = tt; s.transition.duration = clampNum(s.transition.duration, 0, Math.min(10, s.duration * .9), .6, w0, '转场时长', add);
    if (!Array.isArray(s.layers)) s.layers = [];
    const ids = new Map(); const all = [];
    const walk = (list, depth) => list.forEach(n => { if (n && typeof n === 'object') { all.push(n); if (Array.isArray(n.children)) walk(n.children, depth + 1); } });
    walk(s.layers, 0);
    for (const n of all) { if (!n.id || typeof n.id !== 'string' || ids.has(n.id)) { const old = n.id; n.id = uid('n'); if (old) add('warn', w0, `图层 ID “${old}” 重复，已改为 ${n.id}（引用它的连线可能需要检查）`); } ids.set(n.id, n); }
    let count = 0;
    const checkList = (list, path) => list.filter(n => {
      if (!n || typeof n !== 'object') { add('warn', path, '图层不是对象，已移除'); return false; }
      count++;
      const w = `${path} › ${n.name ? '「' + n.name + '」' : n.id}`;
      const t = componentId(n.type);
      if (!t) { add('error', w, `未知组件类型“${n.type}”。可用类型见《组件目录》，例如：${components().filter(c => !c.background).slice(0, 12).map(c => c.type).join('、')}…`); return !fix; }
      n.type = t; const def = component(t);
      if (typeof n.name !== 'string' || !n.name) n.name = def.name;
      const sz = def.size || [300, 200];
      n.x = clampNum(n.x, -20000, 20000, 960, w, 'x', add); n.y = clampNum(n.y, -20000, 20000, 540, w, 'y', add);
      n.w = clampNum(n.w, 1, 20000, sz[0], w, '宽 w', add); n.h = clampNum(n.h, 1, 20000, sz[1], w, '高 h', add);
      n.rot = clampNum(n.rot, -3600, 3600, 0, w, '旋转', add); n.scale = clampNum(n.scale, 0, 100, 1, w, '缩放', add);
      if (n.sx !== undefined) n.sx = clampNum(n.sx, -100, 100, 1, w, '横向缩放', add); if (n.sy !== undefined) n.sy = clampNum(n.sy, -100, 100, 1, w, '纵向缩放', add);
      n.opacity = clampNum(n.opacity, 0, 1, 1, w, '不透明度', add); n.z = clampNum(n.z, -.9, 100, 0, w, '景深 z', add);
      n.start = clampNum(n.start, 0, s.duration, 0, w, '出现时间 start', add); n.end = clampNum(n.end, 0, 100000, 0, w, '消失时间 end', add);
      if (n.end > 0 && n.end <= n.start) { add('fix', w, `消失时间 ${n.end} 不晚于出现时间 ${n.start}，已改为持续到镜头结束`); n.end = 0; }
      if (Array.isArray(n.anchor)) n.anchor = [clamp(num(n.anchor[0], .5), -2, 3), clamp(num(n.anchor[1], .5), -2, 3)]; else delete n.anchor;
      n.props = checkProps(def, n.props || {}, w, add, doc, ids, opts, fix);
      n.fx = n.fx && typeof n.fx === 'object' ? n.fx : {};
      for (const k of Object.keys(n.fx)) {
        if (FX_KEYS[k]) n.fx[k] = clampNum(n.fx[k], FX_KEYS[k][0], FX_KEYS[k][1], 0, w, '效果 ' + k, add);
        else if (k === 'blend') { const b = BLEND_ALIAS[n.fx.blend] || n.fx.blend; if (!BLENDS.includes(b)) { add('fix', w, `未知混合模式“${n.fx.blend}”，已改为正常`); n.fx.blend = 'normal'; } else n.fx.blend = b; }
        else if (k === 'glowColor' || k === 'tintColor') { if (!validColor(n.fx[k])) { add('fix', w, `效果颜色“${n.fx[k]}”无效，已删除`); delete n.fx[k]; } }
        else { add('warn', w, `未知效果参数“${k}”，已忽略`); delete n.fx[k]; }
      }
      n.anim = (Array.isArray(n.anim) ? n.anim : n.anim ? [n.anim] : []).filter((a, i) => {
        if (typeof a === 'string') a = n.anim[i] = { preset: a };
        const id = presetId(a && a.preset);
        if (!id) { add('warn', w, `未知动画预设“${a && a.preset}”，已移除。可用：${Object.values(PRESETS).map(p => p.name).join('、')}`); return false; }
        a.preset = id; if (a.at !== undefined) a.at = clampNum(a.at, -10, 100000, 0, w, '动画开始 at', add); if (a.dur !== undefined) a.dur = clampNum(a.dur, 0, 100000, PRESETS[id].dur, w, '动画时长 dur', add);
        if (a.ease !== undefined && !easeId(a.ease)) { add('fix', w, `未知缓动“${a.ease}”，已删除`); delete a.ease; } else if (a.ease) a.ease = easeId(a.ease);
        if (a.stagger !== undefined) a.stagger = clampNum(a.stagger, 0, 30, 0, w, '交错间隔', add);
        return true;
      });
      const propKeys = def.props.filter(p => p.anim !== false && ['number', 'int', 'color'].includes(p.type)).map(p => 'props.' + p.key);
      n.keys = checkKeys(n.keys, w, add, [...BASE_ANIM, 'tintColor', ...propKeys], def, null);
      if (n.mask !== undefined && n.mask !== null && n.mask !== '') { if (!ids.has(n.mask)) { add('fix', w, `遮罩引用的图层“${n.mask}”不存在，已取消遮罩`); delete n.mask; } else if (!component(ids.get(n.mask).type)?.shapePath) { add('warn', w, `遮罩图层“${n.mask}”不是形状类组件，遮罩无效`); } } else delete n.mask;
      if (n.follow) { if (!n.follow.path || !ids.has(n.follow.path)) { add('fix', w, `沿路径运动引用的“${n.follow.path}”不存在，已取消`); delete n.follow; } else if (!component(ids.get(n.follow.path).type)?.shapePath) { add('fix', w, '沿路径运动只能跟随路径/形状类图层，已取消'); delete n.follow; } else if (n.follow.ease) n.follow.ease = easeId(n.follow.ease) || 'inOut'; }
      if (t === 'group') { n.children = checkList(Array.isArray(n.children) ? n.children : [], w); }
      else if (n.children) { add('warn', w, '只有“组合”可以包含子图层，已移除 children'); delete n.children; }
      return true;
    });
    s.layers = checkList(s.layers, w0);
    if (count > 400) add('warn', w0, `镜头内图层较多（${count} 个），预览可能变慢`);
  });
  const errors = issues.filter(i => i.level === 'error').length;
  return { doc, issues, errors };
}
function validColor(c) { return typeof c === 'string' && (!!tokenId(c) || !!parseColor(c) || c === 'none' || c === ''); }
function clampNum(v, lo, hi, d, where, label, add) {
  if (v === undefined || v === null || v === '') return d;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v)) v = +v;
  if (!isNum(v)) { add('fix', where, `${label} 不是数字（${JSON.stringify(v)}），已改为 ${d}`); return d; }
  if (v < lo || v > hi) { const c = clamp(v, lo, hi); add('fix', where, `${label} ${v} 超出范围 ${lo}～${hi}，已改为 ${c}`); return c; }
  return v;
}
function checkKeys(keys, where, add, allowed, def, dur) {
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return {};
  const out = {};
  for (const [k, tr] of Object.entries(keys)) {
    const kk = k.startsWith('p.') ? 'props.' + k.slice(2) : k;
    if (!allowed.includes(kk)) { add('warn', where, `属性“${k}”不能做关键帧动画，已忽略`); continue; }
    if (!Array.isArray(tr)) { add('warn', where, `关键帧“${k}”格式应为 [[时间, 数值, 缓动], …]，已忽略`); continue; }
    const list = tr.filter(q => Array.isArray(q) && q.length >= 2 && isNum(+q[0])).map(q => { const r = [+q[0], typeof q[1] === 'string' && Number.isFinite(+q[1]) && !kk.endsWith('olor') ? +q[1] : q[1]]; if (q[2]) { const e = easeId(q[2]); if (e) r.push(e); else add('fix', where, `关键帧缓动“${q[2]}”未知，已改为缓入缓出`); } return r; });
    if (list.length !== tr.length) add('fix', where, `关键帧“${k}”中有格式错误的项，已移除`);
    if (list.length) out[kk] = list.sort((a, b) => a[0] - b[0]);
  }
  return out;
}
function checkProps(def, props, where, add, doc, ids, opts, fix) {
  const out = {}; const known = new Set(def.props.map(p => p.key));
  for (const k of Object.keys(props)) if (!known.has(k)) add('warn', where, `组件“${def.name}”没有参数“${k}”，已忽略`);
  for (const p of def.props) {
    let v = props[p.key];
    if (v === undefined) { out[p.key] = structuredClone(p.default); continue; }
    const label = `${p.label}（${p.key}）`;
    switch (p.type) {
      case 'number': case 'int': {
        if (v === null && p.default === null) { out[p.key] = null; break; }
        if (typeof v === 'string' && Number.isFinite(+v)) v = +v;
        if (!isNum(v)) { add('fix', where, `${label} 应为数字，已改为默认值 ${p.default}`); v = p.default; }
        else { if (p.type === 'int') v = Math.round(v); const lo = p.min ?? -Infinity, hi = p.max ?? Infinity; if (v < lo || v > hi) { const c = clamp(v, lo, hi); add('fix', where, `${label} ${v} 超出范围 ${lo}～${hi}，已改为 ${c}`); v = c; } }
        out[p.key] = v; break; }
      case 'color': if (!validColor(v)) { add('fix', where, `${label} 颜色“${v}”无效，已改为 ${p.default}。可用 #RRGGBB 或主色/辅色/正文/次要等`); v = p.default; } out[p.key] = v; break;
      case 'bool': out[p.key] = typeof v === 'boolean' ? v : (v === 'true' || v === 1 || v === '是') ? true : (v === 'false' || v === 0 || v === '否') ? false : (add('fix', where, `${label} 应为 true/false，已改为 ${p.default}`), p.default); break;
      case 'choice': {
        const opts2 = p.options; let ok = opts2.includes(v);
        if (!ok && p.labels) { const i = p.labels.indexOf(v); if (i >= 0) { v = opts2[i]; ok = true; } }
        if (!ok && typeof v === 'string' && opts2.includes(+v)) { v = +v; ok = true; }
        if (!ok) { add('fix', where, `${label} 不支持“${v}”，已改为“${(p.labels || opts2)[opts2.indexOf(p.default)] ?? p.default}”。可选：${(p.labels || opts2).join('、')}`); v = p.default; }
        out[p.key] = v; break; }
      case 'text': case 'longtext': out[p.key] = typeof v === 'string' ? v.slice(0, 20000) : (typeof v === 'number' ? String(v) : (add('fix', where, `${label} 应为文字`), String(p.default ?? ''))); break;
      case 'lines': out[p.key] = Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split('\n') : (add('fix', where, `${label} 应为文字数组`), p.default); break;
      case 'points': out[p.key] = Array.isArray(v) && v.every(q => Array.isArray(q) && q.length >= 2 && isNum(+q[0]) && isNum(+q[1])) ? v.map(q => [+q[0], +q[1]]) : (add('fix', where, `${label} 应为 [[x,y],…]（0–1 之间），已改为默认`), structuredClone(p.default)); break;
      case 'table': case 'grid': out[p.key] = Array.isArray(v) ? v.filter(r => Array.isArray(r)).slice(0, 2000) : (add('fix', where, `${label} 应为二维数组 [[…],[…]]，已改为默认`), structuredClone(p.default)); break;
      case 'icon': {
        if (v && typeof v === 'string' && !/^(tb|pi|fc|md):[a-z0-9-]+$/.test(v)) { add('fix', where, `${label} 图标名“${v}”格式应为 tb:名称（例如 tb:building-bank），已清空`); v = ''; }
        else if (v && opts.iconExists) { const ex = opts.iconExists(v); if (ex === false) { const sug = opts.iconSuggest ? opts.iconSuggest(v) : null; add(fix && sug ? 'fix' : 'error', where, `图标“${v}”不存在${sug ? '，已改为相近的“' + sug + '”' : '，请在图标库中搜索正确名称'}`); if (fix && sug) v = sug; } }
        out[p.key] = v || ''; break; }
      case 'asset': {
        if (v && typeof v === 'string') { const meta = doc.assets[v]; if (!meta && !v.startsWith('builtin:')) add(opts.assetsOptional ? 'warn' : 'error', where, `${label} 素材“${v}”未导入。请在“我的素材”中导入后再选择`); }
        out[p.key] = typeof v === 'string' ? v : ''; break; }
      case 'ref': {
        if (Array.isArray(v)) { if (v.length >= 2 && isNum(+v[0]) && isNum(+v[1])) out[p.key] = [+v[0], +v[1]]; else { add('fix', where, `${label} 坐标格式应为 [x, y]`); out[p.key] = ''; } break; }
        if (v && ids && !ids.has(v)) add('error', where, `${label} 引用的图层 ID “${v}” 在本镜头中不存在`);
        out[p.key] = typeof v === 'string' ? v : ''; break; }
      default: out[p.key] = v;
    }
  }
  return out;
}

// 只做规范化（导出前、渲染页加载时）
export function normalizeScene(doc, opts = {}) { const r = validateScene(doc, { ...opts, assetsOptional: true }); return r.doc; }
