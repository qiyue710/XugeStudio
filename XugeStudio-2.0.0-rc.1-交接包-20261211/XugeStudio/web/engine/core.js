// 叙格动画工作室 2.0 画面引擎核心：时间求值、关键帧、动画预设、镜头景深、转场与合成。
// 预览与导出共用本文件，保证所见即所得。
export const VERSION = '2.0.0-rc.1';

// ---------------------------------------------------------------- 数学工具
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const clamp01 = v => clamp(v, 0, 1);
export const lerp = (a, b, u) => a + (b - a) * u;
export const isNum = v => typeof v === 'number' && Number.isFinite(v);
export const num = (v, d = 0) => (isNum(v) ? v : d);
export function rng(seed) { // mulberry32，确定性随机，导出逐帧一致
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------------------------------------------------------- 缓动
const c1 = 1.70158, c3 = c1 + 1;
function bounceOut(x) { const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + .75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + .9375; return n * (x -= 2.625 / d) * x + .984375; }
export const EASES = {
  linear: x => x,
  in: x => x * x * x,
  out: x => 1 - Math.pow(1 - x, 3),
  inOut: x => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  smooth: x => x * x * (3 - 2 * x),
  sineInOut: x => -(Math.cos(Math.PI * x) - 1) / 2,
  quintOut: x => 1 - Math.pow(1 - x, 5),
  expoOut: x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  expoInOut: x => (x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2),
  backOut: x => 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2),
  backIn: x => c3 * x * x * x - c1 * x * x,
  backInOut: x => { const c2 = c1 * 1.525; return x < .5 ? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2 : (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2; },
  elastic: x => (x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - .75) * (2 * Math.PI) / 3) + 1),
  bounce: bounceOut,
  step: x => (x < 1 ? 0 : 1),
};
export const EASE_NAMES = { linear: '线性', in: '缓入', out: '缓出', inOut: '缓入缓出', smooth: '平滑', sineInOut: '正弦缓动', quintOut: '强缓出',
  expoOut: '急停', expoInOut: '急起急停', backOut: '回弹', backIn: '蓄力', backInOut: '蓄力回弹', elastic: '弹性', bounce: '弹跳', step: '阶跃' };
const EASE_ALIAS = Object.fromEntries(Object.entries(EASE_NAMES).map(([k, v]) => [v, k]));
Object.assign(EASE_ALIAS, { '快出': 'out', 'easeIn': 'in', 'easeOut': 'out', 'easeInOut': 'inOut', 'ease': 'inOut', 'hold': 'step', '保持': 'step' });
export function easeId(name) { if (!name) return null; if (EASES[name]) return name; return EASE_ALIAS[name] || null; }
export function ease(name, x) { const f = EASES[easeId(name) || 'inOut']; return f(clamp01(x)); }

// ---------------------------------------------------------------- 颜色
const NAMED = { white: '#ffffff', black: '#000000', red: '#e5484d', green: '#30a46c', blue: '#3e63dd', yellow: '#f5d90a', orange: '#f76808', transparent: '#00000000', '白': '#ffffff', '黑': '#000000', '透明': '#00000000' };
const colorCache = new Map();
export function parseColor(c) {
  if (Array.isArray(c)) return c;
  if (typeof c !== 'string') return null;
  let s = c.trim();
  if (colorCache.has(s)) return colorCache.get(s);
  let out = null;
  if (NAMED[s.toLowerCase?.()] || NAMED[s]) s = NAMED[s.toLowerCase()] || NAMED[s];
  let m;
  if ((m = /^#([0-9a-f]{3,8})$/i.exec(s))) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map(x => x + x).join('');
    if (h.length === 6 || h.length === 8) out = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  } else if ((m = /^rgba?\(([^)]+)\)$/i.exec(s))) {
    const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) out = [p[0], p[1], p[2], p.length > 3 && Number.isFinite(p[3]) ? p[3] : 1];
  }
  colorCache.set(s, out); return out;
}
export const rgba = (r, g, b, a = 1) => `rgba(${Math.round(clamp(r, 0, 255))},${Math.round(clamp(g, 0, 255))},${Math.round(clamp(b, 0, 255))},${+clamp01(a).toFixed(4)})`;
export function mixRGB(a, b, u) { return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)]; }

// 风格色板令牌（中英文均可）
export const TOKENS = { bg: '背景', bg2: '背景2', panel: '面板', text: '正文', muted: '次要', accent: '主色', accent2: '辅色', accent3: '第三色', good: '正向', warn: '警示', bad: '负向', line: '线条' };
const TOKEN_ALIAS = Object.fromEntries(Object.entries(TOKENS).map(([k, v]) => [v, k]));
Object.assign(TOKEN_ALIAS, { '主题主色': 'accent', '主题辅色': 'accent2', '正文色': 'text', '次要文字': 'muted', '象牙白': 'text', '灰蓝': 'muted', '强调': 'accent', '高亮': 'accent2' });
export function tokenId(c) { if (typeof c !== 'string') return null; const s = c.trim(); if (TOKENS[s]) return s; return TOKEN_ALIAS[s] || null; }
export function colorRGBA(c, palette, fallback = 'text') {
  if (c === undefined || c === null || c === '') c = fallback;
  const tk = tokenId(c);
  if (tk) return parseColor(palette[tk]) || [255, 255, 255, 1];
  return parseColor(c) || parseColor(palette[fallback] || '#ffffff') || [255, 255, 255, 1];
}
export function colorCSS(c, palette, alpha = 1, fallback) { const v = colorRGBA(c, palette, fallback); return rgba(v[0], v[1], v[2], v[3] * alpha); }
export function isColorValue(v) { return typeof v === 'string' && (!!tokenId(v) || !!parseColor(v)); }

// ---------------------------------------------------------------- 组件注册与扩展
const registry = new Map();
const aliasMap = new Map();
export function register(def) {
  if (!def || !def.type || typeof def.draw !== 'function') throw new Error('组件定义需要 type 与 draw');
  def.props = (def.props || []).map(p => ({ anim: ['number', 'int', 'color'].includes(p.type), ...p }));
  def.size = def.size || [400, 240];
  def.category = def.category || '其他';
  registry.set(def.type, def); defCache.delete(def.type);
  for (const a of [def.name, ...(def.aliases || [])]) if (a) aliasMap.set(a, def.type);
  return def;
}
export const component = type => registry.get(type) || registry.get(aliasMap.get(type));
export const componentId = type => (registry.has(type) ? type : aliasMap.get(type) || null);
export const components = () => [...registry.values()];
const defCache = new Map();
function defaultsOf(type) { let d = defCache.get(type); if (!d) { d = defaultProps(type); defCache.set(type, d); } return d; }
export function defaultProps(type) {
  const d = component(type); const o = {};
  if (d) for (const p of d.props) o[p.key] = structuredClone(p.default);
  return o;
}

// ---------------------------------------------------------------- 风格（色板 + 字体 + 质感参数）
export const STYLES = {};
export function registerStyle(id, s) { STYLES[id] = { id, ...s }; }
export function styleOf(doc, shot) { return STYLES[(shot && shot.style) || (doc && doc.style)] || STYLES['深海蓝'] || Object.values(STYLES)[0]; }

// ---------------------------------------------------------------- 关键帧
function interpValue(a, b, u) {
  if (isNum(a) && isNum(b)) return lerp(a, b, u);
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every(isNum) && b.every(isNum)) return a.map((v, i) => lerp(v, b[i], u));
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every(Array.isArray)) return a.map((v, i) => interpValue(v, b[i], u));
  return u < 1 ? a : b; // 文字、开关等：阶跃
}
export function keyColor(v, palette) { return typeof v === 'string' ? colorRGBA(v, palette) : null; }
// keys: [[t, value, ease?], ...]；ease 作用于从该关键帧出发的那一段
export function evalTrack(track, t, palette, isColor) {
  if (!Array.isArray(track) || !track.length) return undefined;
  const ks = track.filter(k => Array.isArray(k) && k.length >= 2 && isNum(k[0])).slice().sort((a, b) => a[0] - b[0]);
  if (!ks.length) return undefined;
  if (t <= ks[0][0]) return ks[0][1];
  if (t >= ks[ks.length - 1][0]) return ks[ks.length - 1][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const u = ease(a[2] || 'inOut', (t - a[0]) / Math.max(1e-6, b[0] - a[0]));
      if (isColor) { const ca = keyColor(a[1], palette), cb = keyColor(b[1], palette); if (ca && cb) { const m = mixRGB(ca, cb, u); return rgba(...m); } }
      return interpValue(a[1], b[1], u);
    }
  }
  return ks[ks.length - 1][1];
}

// ---------------------------------------------------------------- 动画预设
const dirVec = d => ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], '左': [-1, 0], '右': [1, 0], '上': [0, -1], '下': [0, 1] }[d] || [-1, 0]);
const wipeClip = (d, e) => { // 返回局部 0..1 裁剪框
  switch (d) { case 'right': case '右': return [1 - e, 0, 1, 1]; case 'up': case '上': return [0, 1 - e, 1, 1]; case 'down': case '下': return [0, 0, 1, e]; case 'center': case '中心': return [.5 - e / 2, 0, .5 + e / 2, 1]; default: return [0, 0, e, 1]; }
};
const OPT_DIR = { key: 'dir', label: '方向', type: 'choice', options: ['left', 'right', 'up', 'down'], labels: ['从左', '从右', '从上', '从下'], default: 'left' };
export const PRESETS = {
  // 入场：在 at 之前不可见
  fadeIn: { name: '淡入', group: 'in', dur: .6, ease: 'out', apply(s, e) { s.opacity *= e; } },
  rise: { name: '浮起', group: 'in', dur: .7, ease: 'out', opts: [{ key: 'dist', label: '距离', type: 'number', min: 0, max: 600, default: 40 }],
    apply(s, e, o) { if (o.fade !== 0) s.opacity *= Math.min(1, e * num(o.fade, 1.6)); s.y += num(o.dist, 40) * (1 - e); } },
  grow: { name: '放大浮现', group: 'in', dur: .7, ease: 'out', opts: [{ key: 'from', label: '起始比例', type: 'number', min: 0, max: 3, default: .85 }],
    apply(s, e, o) { s.scale *= lerp(num(o.from, .85), 1, e); s.opacity *= e; } },
  slideIn: { name: '滑入', group: 'in', dur: .7, ease: 'quintOut', opts: [OPT_DIR, { key: 'dist', label: '距离', type: 'number', min: 0, max: 2400, default: 160 }],
    apply(s, e, o) { const [dx, dy] = dirVec(o.dir); const d = num(o.dist, 160) * (1 - e); s.x += dx * d; s.y += dy * d; s.opacity *= Math.min(1, e * 2.5); } },
  popIn: { name: '弹出', group: 'in', dur: .55, ease: 'backOut', apply(s, e, o, u) { s.scale *= Math.max(0, e); s.opacity *= Math.min(1, u * 4); } },
  zoomIn: { name: '放大进入', group: 'in', dur: .8, ease: 'expoOut', apply(s, e) { s.scale *= lerp(1.35, 1, e); s.opacity *= e; } },
  blurIn: { name: '模糊进入', group: 'in', dur: .8, ease: 'out', apply(s, e) { s.blur += (1 - e) * 18; s.opacity *= e; } },
  drawOn: { name: '描绘', group: 'in', dur: 1.2, ease: 'inOut', apply(s, e) { s.reveal *= e; } },
  typewriter: { name: '打字', group: 'in', dur: 1.5, ease: 'linear', apply(s, e) { s.reveal *= e; s.cursor = e < 1; } },
  wipeIn: { name: '擦除显现', group: 'in', dur: .8, ease: 'inOut', opts: [{ ...OPT_DIR, options: ['left', 'right', 'up', 'down', 'center'], labels: ['从左', '从右', '从下', '从上', '从中心'] }],
    apply(s, e, o) { s.clip = wipeClip(o.dir, e); } },
  flipIn: { name: '翻转进入', group: 'in', dur: .6, ease: 'backOut', apply(s, e, o, u) { s.sx *= Math.max(.001, e); s.opacity *= Math.min(1, u * 3); } },
  dropIn: { name: '落下', group: 'in', dur: .9, ease: 'bounce', opts: [{ key: 'dist', label: '高度', type: 'number', min: 0, max: 1200, default: 220 }],
    apply(s, e, o, u) { s.y -= num(o.dist, 220) * (1 - e); s.opacity *= Math.min(1, u * 5); } },
  spinIn: { name: '旋入', group: 'in', dur: .8, ease: 'backOut', apply(s, e, o, u) { s.rot += (1 - e) * -120; s.scale *= Math.max(0, e); s.opacity *= Math.min(1, u * 3); } },
  // 强调：只在时间窗内起作用
  pulse: { name: '脉冲', group: 'emph', dur: .6, ease: 'linear', opts: [{ key: 'amp', label: '幅度', type: 'number', min: 0, max: 1, default: .12 }],
    apply(s, e, o, u) { s.scale *= 1 + num(o.amp, .12) * Math.sin(Math.PI * u); } },
  shake: { name: '抖动', group: 'emph', dur: .5, ease: 'linear', opts: [{ key: 'amp', label: '幅度', type: 'number', min: 0, max: 200, default: 14 }],
    apply(s, e, o, u) { s.x += num(o.amp, 14) * Math.sin(u * Math.PI * 10) * (1 - u); } },
  wiggle: { name: '摆动', group: 'emph', dur: .8, ease: 'linear', opts: [{ key: 'amp', label: '角度', type: 'number', min: 0, max: 90, default: 8 }],
    apply(s, e, o, u) { s.rot += num(o.amp, 8) * Math.sin(u * Math.PI * 6) * (1 - u); } },
  bounce: { name: '跳动', group: 'emph', dur: .8, ease: 'linear', opts: [{ key: 'amp', label: '高度', type: 'number', min: 0, max: 400, default: 30 }],
    apply(s, e, o, u) { s.y -= num(o.amp, 30) * Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u * .6); } },
  flash: { name: '发光闪烁', group: 'emph', dur: .8, ease: 'linear', apply(s, e, o, u) { s.glow += .9 * Math.sin(Math.PI * u); } },
  highlight: { name: '高亮变色', group: 'emph', dur: 1, ease: 'linear', opts: [{ key: 'color', label: '颜色', type: 'color', default: 'accent2' }],
    apply(s, e, o, u) { s.tint = Math.max(s.tint, .85 * Math.sin(Math.PI * u)); s.tintColor = o.color || 'accent2'; } },
  // 循环：时间窗内持续（dur 默认到镜头结束）
  breathe: { name: '呼吸', group: 'loop', dur: 0, opts: [{ key: 'amp', label: '幅度', type: 'number', min: 0, max: .5, default: .04 }, { key: 'period', label: '周期/秒', type: 'number', min: .2, max: 20, default: 2.4 }],
    apply(s, e, o, u, lt) { s.scale *= 1 + num(o.amp, .04) * Math.sin(2 * Math.PI * lt / num(o.period, 2.4)); } },
  float: { name: '漂浮', group: 'loop', dur: 0, opts: [{ key: 'amp', label: '幅度', type: 'number', min: 0, max: 200, default: 10 }, { key: 'period', label: '周期/秒', type: 'number', min: .2, max: 20, default: 3 }],
    apply(s, e, o, u, lt) { s.y += num(o.amp, 10) * Math.sin(2 * Math.PI * lt / num(o.period, 3)); } },
  spin: { name: '持续旋转', group: 'loop', dur: 0, opts: [{ key: 'period', label: '一圈/秒', type: 'number', min: .1, max: 120, default: 6 }],
    apply(s, e, o, u, lt) { s.rot += 360 * lt / num(o.period, 6); } },
  blink: { name: '闪烁', group: 'loop', dur: 0, opts: [{ key: 'period', label: '周期/秒', type: 'number', min: .1, max: 10, default: 1 }],
    apply(s, e, o, u, lt) { s.opacity *= .35 + .65 * (.5 + .5 * Math.cos(2 * Math.PI * lt / num(o.period, 1))); } },
  // 退场：在 at+dur 之后不可见
  fadeOut: { name: '淡出', group: 'out', dur: .5, ease: 'in', apply(s, e) { s.opacity *= 1 - e; } },
  sink: { name: '下沉消失', group: 'out', dur: .6, ease: 'in', apply(s, e) { s.opacity *= 1 - e; s.y += 40 * e; } },
  slideOut: { name: '滑出', group: 'out', dur: .6, ease: 'in', opts: [{ ...OPT_DIR, default: 'right', labels: ['向左', '向右', '向上', '向下'] }, { key: 'dist', label: '距离', type: 'number', min: 0, max: 2400, default: 160 }],
    apply(s, e, o) { const [dx, dy] = dirVec(o.dir || 'right'); const d = num(o.dist, 160) * e; s.x += dx * d; s.y += dy * d; s.opacity *= 1 - Math.max(0, e * 2 - 1); } },
  popOut: { name: '缩小消失', group: 'out', dur: .45, ease: 'backIn', apply(s, e, o, u) { s.scale *= Math.max(0, 1 - e); s.opacity *= 1 - Math.max(0, u * 3 - 2); } },
  zoomOut: { name: '放大消失', group: 'out', dur: .6, ease: 'in', apply(s, e) { s.scale *= 1 + .35 * e; s.opacity *= 1 - e; } },
  blurOut: { name: '模糊消失', group: 'out', dur: .6, ease: 'in', apply(s, e) { s.blur += e * 18; s.opacity *= 1 - e; } },
  wipeOut: { name: '擦除消失', group: 'out', dur: .7, ease: 'inOut', opts: [{ ...OPT_DIR, labels: ['向左', '向右', '向上', '向下'] }],
    apply(s, e, o) { s.clip = wipeClip(o.dir, 1 - e); } },
};
const PRESET_ALIAS = new Map(Object.entries(PRESETS).map(([k, v]) => [v.name, k]));
[['淡入淡出', 'fadeIn'], ['出现', 'fadeIn'], ['弹入', 'popIn'], ['飞入', 'slideIn'], ['描边', 'drawOn'], ['绘制', 'drawOn'], ['生长', 'drawOn'], ['打字机', 'typewriter'], ['放大', 'zoomIn'], ['消失', 'fadeOut'], ['强调', 'pulse'], ['旋转', 'spin'], ['展开', 'wipeIn']].forEach(([a, b]) => PRESET_ALIAS.set(a, b));
export const presetId = n => (PRESETS[n] ? n : PRESET_ALIAS.get(n) || null);

// ---------------------------------------------------------------- 节点求值
export const BASE_ANIM = ['x', 'y', 'w', 'h', 'rot', 'scale', 'sx', 'sy', 'opacity', 'z', 'reveal', 'blur', 'glow', 'shadow', 'tint'];
export const BASE_ANIM_NAMES = { x: '水平位置', y: '垂直位置', w: '宽度', h: '高度', rot: '旋转', scale: '缩放', sx: '横向缩放', sy: '纵向缩放', opacity: '不透明度', z: '景深', reveal: '显现进度', blur: '模糊', glow: '发光', shadow: '阴影', tint: '着色强度' };
export function nodeEnd(node, shot) { const e = num(node.end, 0); return e > 0 ? Math.min(e, shot.duration) : shot.duration; }

// extraAnims：组合交错动画分配给子元素的虚拟预设
export function evalNode(node, t, shot, palette, extraAnims) {
  const fx = node.fx || {};
  const s = { x: num(node.x, 960), y: num(node.y, 540), w: Math.max(1, num(node.w, 200)), h: Math.max(1, num(node.h, 120)), rot: num(node.rot, 0),
    scale: num(node.scale, 1), sx: num(node.sx, 1), sy: num(node.sy, 1), opacity: clamp01(num(node.opacity, 1)), z: num(node.z, 0),
    reveal: 1, blur: num(fx.blur, 0), glow: num(fx.glow, 0), shadow: num(fx.shadow, 0), tint: num(fx.tint, 0), tintColor: fx.tintColor || 'accent2',
    clip: null, cursor: false, visible: true, props: { ...defaultsOf(node.type), ...(node.props || {}) } };
  const start = num(node.start, 0), end = nodeEnd(node, shot);
  if (node.hidden || t < start || t > end || (t === end && end < shot.duration)) { s.visible = false; return s; }
  // 关键帧
  const keys = node.keys || {};
  const def = component(node.type);
  for (const path in keys) {
    const isColor = path.startsWith('props.') && def && def.props.some(p => p.key === path.slice(6) && p.type === 'color') || path === 'tintColor';
    const v = evalTrack(keys[path], t, palette, isColor);
    if (v === undefined) continue;
    if (path.startsWith('props.')) s.props[path.slice(6)] = v; else if (path in s) s[path] = v;
  }
  s.opacity = clamp01(s.opacity);
  // 动画预设
  const anims = extraAnims ? [...(node.anim || []), ...extraAnims] : (node.anim || []);
  for (const a of anims) {
    if (!a || a.stagger) continue; // 交错预设由组合分配给子元素
    const id = presetId(a.preset); const P = PRESETS[id]; if (!P) continue;
    const at = num(a.at, P.group === 'in' ? start : P.group === 'out' ? end - P.dur : start);
    let dur = num(a.dur, P.dur); if (P.group === 'loop' && !(dur > 0)) dur = Math.max(.001, end - at);
    dur = Math.max(.001, dur);
    const raw = (t - at) / dur;
    if (P.group === 'emph' && (raw < 0 || raw > 1)) continue;
    if (P.group === 'loop' && (raw < 0 || raw > 1)) continue;
    if (P.group === 'out' && raw < 0) continue;
    if (P.group === 'in' && raw > 1) continue;
    const u = clamp01(raw); const e = ease(a.ease || P.ease || 'out', u);
    P.apply(s, e, a, u, t - at);
  }
  s.opacity = clamp01(s.opacity); s.reveal = clamp01(s.reveal); s.tint = clamp01(s.tint);
  s.u = clamp01((t - start) / Math.max(.001, end - start)); s.life = t - start;
  return s;
}

// 节点在场景坐标中的局部矩阵（不含镜头）
export function localMatrix(s, node) {
  const ax = Array.isArray(node.anchor) ? num(node.anchor[0], .5) : .5, ay = Array.isArray(node.anchor) ? num(node.anchor[1], .5) : .5;
  return new DOMMatrix().translateSelf(s.x, s.y).rotateSelf(s.rot).scaleSelf(s.scale * s.sx, s.scale * s.sy).translateSelf(-ax * s.w, -ay * s.h);
}

// ---------------------------------------------------------------- 镜头（含景深视差）
export function evalCamera(shot, t) {
  const c = shot.camera || {};
  const cam = { x: num(c.x, 0), y: num(c.y, 0), zoom: num(c.zoom, 1), rot: num(c.rot, 0), focus: num(c.focus, 0), dof: num(c.dof, 0), shake: num(c.shake, 0) };
  const keys = c.keys || {};
  for (const k of ['x', 'y', 'zoom', 'rot', 'focus', 'dof', 'shake']) { const v = evalTrack(keys[k], t); if (isNum(v)) cam[k] = v; }
  if (cam.shake > 0) { // 确定性手持晃动
    const n = (f, p) => Math.sin(t * f + p) * .6 + Math.sin(t * f * 2.13 + p * 1.7) * .4;
    cam.x += cam.shake * 6 * n(5.1, 1.3); cam.y += cam.shake * 6 * n(4.3, 2.9); cam.rot += cam.shake * .25 * n(3.7, .4);
  }
  cam.zoom = clamp(cam.zoom, .05, 20);
  return cam;
}
export function cameraMatrix(cam, z, W, H) {
  const f = 1 / Math.max(.05, 1 + z); // z=0 正常；z>0 更远、移动更慢；z<0 前景、移动更快
  const zoom = 1 + (cam.zoom - 1) * f;
  return new DOMMatrix().translateSelf(W / 2, H / 2).rotateSelf(cam.rot * Math.min(1, f)).scaleSelf(zoom, zoom).translateSelf(-W / 2 - cam.x * f, -H / 2 - cam.y * f);
}

// ---------------------------------------------------------------- 画布缓冲池
const pool = [];
export function takeBuffer(w, h) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  let b = pool.findIndex(c => c.width >= w && c.height >= h && c.width <= w * 2 && c.height <= h * 2);
  let c = b >= 0 ? pool.splice(b, 1)[0] : (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
  g.shadowColor = 'transparent'; g.clearRect(0, 0, c.width, c.height);
  return c;
}
export function giveBuffer(c) { if (pool.length < 24) pool.push(c); }

// ---------------------------------------------------------------- 路径长度（描绘动画用）
const lenCache = new Map(); let svgProbe = null;
export function pathLength(d) {
  if (lenCache.has(d)) return lenCache.get(d);
  let L = 0;
  try {
    if (typeof document !== 'undefined') {
      if (!svgProbe) { svgProbe = document.createElementNS('http://www.w3.org/2000/svg', 'path'); }
      svgProbe.setAttribute('d', d); L = svgProbe.getTotalLength();
    }
  } catch (e) { L = 0; }
  if (lenCache.size > 6000) lenCache.clear();
  lenCache.set(d, L); return L;
}
export function pathPoint(d, u) { // 沿路径取点（局部坐标）
  pathLength(d); svgProbe.setAttribute('d', d); const L = svgProbe.getTotalLength();
  const p = svgProbe.getPointAtLength(clamp01(u) * L); const q = svgProbe.getPointAtLength(clamp01(u + .002) * L), r = svgProbe.getPointAtLength(clamp01(u - .002) * L);
  return { x: p.x, y: p.y, angle: Math.atan2(q.y - r.y, q.x - r.x) * 180 / Math.PI };
}
