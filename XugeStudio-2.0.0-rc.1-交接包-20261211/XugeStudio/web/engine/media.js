// 素材类组件：图片、矢量图、图标、视频、音频波形、三维底片。
import { register, num, clamp, clamp01, ease, pathLength, takeBuffer, giveBuffer } from './core.js';
import { roundRectPath } from './render.js';

function loadingBox(ctx, env, msg) {
  if (env.strict) return;
  ctx.save(); ctx.fillStyle = env.color('panel', .5); ctx.fillRect(0, 0, env.w, env.h); ctx.strokeStyle = env.color('muted', .6); ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeRect(1, 1, env.w - 2, env.h - 2);
  ctx.fillStyle = env.color('muted'); ctx.font = env.font(Math.max(14, Math.min(28, env.h * .1)), 500); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(msg, env.w / 2, env.h / 2); ctx.restore();
}
export function fitRect(iw, ih, w, h, fit, fx = .5, fy = .5) {
  if (fit === 'stretch') return [0, 0, w, h];
  const z = (fit === 'cover' ? Math.max : Math.min)(w / iw, h / ih); const a = iw * z, b = ih * z;
  return [(w - a) * fx, (h - b) * fy, a, b];
}
function drawFramed(ctx, img, p, env, iw, ih) {
  const [x, y, a, b] = fitRect(iw, ih, env.w, env.h, p.fit || 'contain', num(p.focusX, .5), num(p.focusY, .5));
  ctx.save();
  const r = num(p.radius, 0);
  if (r > 0 || p.fit === 'cover') { roundRectPath(ctx, 0, 0, env.w, env.h, r); ctx.clip(); }
  if (env.reveal < 1) { ctx.beginPath(); ctx.rect(0, 0, env.w * ease('inOut', env.reveal), env.h); ctx.clip(); }
  ctx.drawImage(img, x, y, a, b);
  ctx.restore();
  if (p.border) { ctx.shadowColor = 'transparent'; ctx.strokeStyle = env.color(p.borderColor || 'text', .9); ctx.lineWidth = num(p.borderWidth, 3); roundRectPath(ctx, ctx.lineWidth / 2, ctx.lineWidth / 2, env.w - ctx.lineWidth, env.h - ctx.lineWidth, Math.max(0, r - ctx.lineWidth / 2)); ctx.stroke(); }
}
const FRAME_PROPS = [
  { key: 'fit', label: '适配方式', type: 'choice', options: ['contain', 'cover', 'stretch'], labels: ['完整显示', '铺满裁切', '拉伸'], default: 'contain' },
  { key: 'focusX', label: '裁切焦点（横）', type: 'number', min: 0, max: 1, default: .5 }, { key: 'focusY', label: '裁切焦点（纵）', type: 'number', min: 0, max: 1, default: .5 },
  { key: 'radius', label: '圆角', type: 'number', min: 0, max: 1000, default: 0 },
  { key: 'border', label: '边框', type: 'bool', default: false }, { key: 'borderColor', label: '边框颜色', type: 'color', default: 'text' }, { key: 'borderWidth', label: '边框宽度', type: 'number', min: .5, max: 40, default: 3 },
];

register({ type: 'image', name: '图片', category: '素材', icon: 'tb:photo', size: [640, 400], aliases: ['图像', '照片', 'ComfyUI图片'],
  desc: '导入的位图（PNG/JPG/WebP），包括 ComfyUI 生成的图片。', props: [{ key: 'asset', label: '图片素材', type: 'asset', kind: 'image', default: '' }, ...FRAME_PROPS],
  draw(ctx, p, env) {
    if (!p.asset) return loadingBox(ctx, env, '请选择图片素材');
    const img = env.assets && env.assets.image(p.asset);
    if (!img) { env.need('img:' + p.asset); return loadingBox(ctx, env, env.assets && env.assets.error('img:' + p.asset) ? '图片无法读取' : '加载中…'); }
    drawFramed(ctx, img, p, env, img.width || img.naturalWidth, img.height || img.naturalHeight);
  } });

register({ type: 'svg', name: '矢量图', category: '素材', icon: 'tb:vector', size: [500, 500], aliases: ['SVG', '矢量素材'], isolate: true,
  desc: '导入的 SVG 矢量图，按输出分辨率清晰绘制；可整体改色（适合单色图标与插画剪影）。',
  props: [{ key: 'asset', label: '矢量素材', type: 'asset', kind: 'image', default: '' }, { key: 'tint', label: '整体改色', type: 'bool', default: false }, { key: 'color', label: '改色颜色', type: 'color', default: 'accent' }, ...FRAME_PROPS.slice(0, 1)],
  draw(ctx, p, env) {
    if (!p.asset) return loadingBox(ctx, env, '请选择 SVG 素材');
    const img = env.assets && env.assets.image(p.asset);
    if (!img) { env.need('img:' + p.asset); return loadingBox(ctx, env, '加载中…'); }
    const iw = img.naturalWidth || img.width || 100, ih = img.naturalHeight || img.height || 100;
    const [x, y, a, b] = fitRect(iw, ih, env.w, env.h, p.fit || 'contain');
    ctx.save(); if (env.reveal < 1) { ctx.beginPath(); ctx.rect(0, 0, env.w * env.reveal, env.h); ctx.clip(); }
    if (p.tint) {
      const m = ctx.getTransform(); const sc = Math.hypot(m.a, m.b) || 1; const bw = Math.max(1, Math.ceil(a * sc)), bh = Math.max(1, Math.ceil(b * sc));
      const buf = takeBuffer(bw, bh); const g = buf.getContext('2d'); g.drawImage(img, 0, 0, bw, bh); g.globalCompositeOperation = 'source-in'; g.fillStyle = env.color(p.color || 'accent'); g.fillRect(0, 0, bw, bh);
      ctx.drawImage(buf, 0, 0, bw, bh, x, y, a, b); giveBuffer(buf);
    } else ctx.drawImage(img, x, y, a, b);
    ctx.restore();
  } });

// 图标：来自内置图标库（Tabler / Phosphor / Material / Flat Color），矢量绘制、可改色
export function drawIcon(ctx, ic, x, y, size, color, color2, opts = {}) {
  const [vx, vy, vw, vh] = ic.vb; const s = size / Math.max(vw, vh);
  ctx.save(); ctx.translate(x + (size - vw * s) / 2, y + (size - vh * s) / 2); ctx.scale(s, s); ctx.translate(-vx, -vy);
  const rv = opts.reveal ?? 1; const recolor = opts.recolor;
  for (const e of ic.els) {
    const o = e.o; const alpha = o.o !== undefined ? o.o : 1;
    const ownFill = typeof o.f === 'string' && o.f !== 'c'; const ownStroke = typeof o.s === 'string';
    const fillCol = ownFill && !recolor ? o.f : (alpha < .5 && color2 ? color2 : color);
    if (o.f !== 0) { ctx.globalAlpha = (opts.alpha ?? 1) * (alpha < .5 && color2 ? Math.min(1, alpha * 3) : alpha) * (o.s ? clamp01((rv - .5) * 2) : Math.min(1, rv * 1.6)); ctx.fillStyle = fillCol; ctx.fill(e.path, o.r === 'e' ? 'evenodd' : 'nonzero'); }
    if (o.s) {
      ctx.globalAlpha = (opts.alpha ?? 1) * alpha; ctx.strokeStyle = ownStroke && !recolor ? o.s : color; ctx.lineWidth = (o.w || 1) * (opts.strokeScale || 1); ctx.lineCap = o.lc || 'butt'; ctx.lineJoin = o.lj || 'miter';
      if (rv < 1) { const L = pathLength(e.d); if (L > 0) { ctx.setLineDash([L * rv, L * 2]); ctx.lineDashOffset = 0; } }
      if (rv > .001) ctx.stroke(e.path); ctx.setLineDash([]);
    }
  }
  ctx.restore();
}
register({ type: 'icon', name: '图标', category: '素材', icon: 'tb:icons', size: [200, 200], aliases: ['符号', '图示'], isolate: true,
  desc: '内置约 2 万个开源图标（可中文搜索）。可改颜色、加圆形/圆角底座。图标名写法如 tb:building-bank、pi:bank-duotone、fc:money-transfer、md:satellite-alt。',
  props: [{ key: 'icon', label: '图标', type: 'icon', default: 'tb:star' }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, { key: 'color2', label: '双色图标第二色', type: 'color', default: '' },
    { key: 'strokeScale', label: '线条粗细倍数', type: 'number', min: .2, max: 4, default: 1 }, { key: 'recolor', label: '彩色图标也改色', type: 'bool', default: false },
    { key: 'badge', label: '底座', type: 'choice', options: ['none', 'circle', 'rounded', 'ring'], labels: ['无', '圆形', '圆角方形', '圆环'], default: 'none' },
    { key: 'badgeColor', label: '底座颜色', type: 'color', default: 'panel' }, { key: 'badgeOpacity', label: '底座不透明度', type: 'number', min: 0, max: 1, default: 1 }, { key: 'padding', label: '内边距', type: 'number', min: 0, max: .45, default: .22 }],
  draw(ctx, p, env) {
    const ic = env.assets && env.assets.icon(p.icon || 'tb:star');
    if (ic === null) { env.need('icon:' + (p.icon || 'tb:star')); return loadingBox(ctx, env, '…'); }
    const size = Math.min(env.w, env.h); const ox = (env.w - size) / 2, oy = (env.h - size) / 2;
    const hasBadge = p.badge && p.badge !== 'none'; const pad = hasBadge ? clamp(num(p.padding, .22), 0, .45) : 0;
    if (hasBadge) {
      const a = num(p.badgeOpacity, 1) * Math.min(1, env.reveal * 2.5);
      ctx.save(); const sc = env.reveal < 1 ? ease('backOut', Math.min(1, env.reveal * 1.6)) : 1; ctx.translate(env.w / 2, env.h / 2); ctx.scale(sc, sc); ctx.translate(-env.w / 2, -env.h / 2);
      if (p.badge === 'ring') { ctx.strokeStyle = env.color(p.badgeColor || 'panel', a); ctx.lineWidth = size * .05; ctx.beginPath(); ctx.arc(env.w / 2, env.h / 2, size / 2 - size * .025, 0, Math.PI * 2); ctx.stroke(); }
      else { ctx.fillStyle = env.color(p.badgeColor || 'panel', a); if (p.badge === 'circle') { ctx.beginPath(); ctx.arc(env.w / 2, env.h / 2, size / 2, 0, Math.PI * 2); ctx.fill(); } else { roundRectPath(ctx, ox, oy, size, size, size * .24); ctx.fill(); } }
      ctx.restore(); ctx.shadowColor = 'transparent';
    }
    if (ic === false) return loadingBox(ctx, env, '图标不存在');
    const inner = size * (1 - 2 * pad);
    drawIcon(ctx, ic, ox + size * pad, oy + size * pad, inner, env.color(p.color || 'accent'), p.color2 ? env.color(p.color2) : null, { reveal: env.reveal, strokeScale: num(p.strokeScale, 1), recolor: !!p.recolor, alpha: ctx.globalAlpha });
  } });

register({ type: 'video', name: '视频', category: '素材', icon: 'tb:movie', size: [960, 540], aliases: ['视频片段', 'ComfyUI视频'],
  desc: '导入的视频片段（含 ComfyUI 生成的视频），逐帧精确对位。可裁切起点、变速、循环。声音默认静音，可在属性中开启。',
  props: [{ key: 'asset', label: '视频素材', type: 'asset', kind: 'video', default: '' }, { key: 'trim', label: '从素材第几秒开始', type: 'number', min: 0, max: 36000, default: 0 },
    { key: 'speed', label: '播放速度', type: 'number', min: .05, max: 8, default: 1 }, { key: 'loop', label: '循环', type: 'bool', default: true },
    { key: 'audio', label: '使用视频原声', type: 'bool', default: false }, { key: 'volume', label: '原声音量', type: 'number', min: 0, max: 2, default: 1 }, ...FRAME_PROPS],
  draw(ctx, p, env) {
    if (!p.asset) return loadingBox(ctx, env, '请选择视频素材');
    const info = env.assets && env.assets.frames(p.asset);
    if (!info) { env.need('frames:' + p.asset); return loadingBox(ctx, env, '视频帧准备中…'); }
    let tt = num(p.trim, 0) + env.life * num(p.speed, 1); const dur = info.count / info.fps;
    if (tt >= dur) tt = p.loop !== false ? tt % dur : dur - 1 / info.fps;
    const i = Math.floor(tt * info.fps + 1e-6); const img = env.assets.frame(p.asset, i);
    if (!img) { env.need('frame:' + p.asset + ':' + i); return loadingBox(ctx, env, '加载中…'); }
    drawFramed(ctx, img, p, env, img.width, img.height);
  } });

// 音频波形 / 示波（取代旧版“音频示波”）
register({ type: 'waveform', name: '音频波形', category: '素材', icon: 'tb:wave-sine', size: [1100, 320], aliases: ['音频示波', '示波', '声波'],
  desc: '把声音素材画成波形：滚动示波、整段包络或柱状频谱感。用于声音、振动类解释。',
  props: [{ key: 'asset', label: '声音素材', type: 'asset', kind: 'audio', default: '' }, { key: 'mode', label: '绘制方式', type: 'choice', options: ['scroll', 'envelope', 'bars'], labels: ['滚动示波', '整段包络', '柱状'], default: 'scroll' },
    { key: 'window', label: '显示范围/秒', type: 'number', min: .005, max: 600, default: .4 }, { key: 'offset', label: '素材起点/秒', type: 'number', min: 0, max: 36000, default: 0 },
    { key: 'gain', label: '显示增益', type: 'number', min: .05, max: 20, default: 1.8 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, { key: 'fillOpacity', label: '填充不透明度', type: 'number', min: 0, max: 1, default: .55 },
    { key: 'grid', label: '基线与刻度', type: 'bool', default: true }, { key: 'playhead', label: '播放指针', type: 'bool', default: true }, { key: 'sync', label: '跟随时间滚动', type: 'bool', default: true }],
  draw(ctx, p, env) {
    if (!p.asset) return loadingBox(ctx, env, '请选择声音素材');
    const pk = env.assets && env.assets.peaks(p.asset);
    if (!pk) { env.need('peaks:' + p.asset); return loadingBox(ctx, env, '解析声音…'); }
    const W = env.w, H = env.h, mid = H / 2, col = env.color(p.color || 'accent');
    const rate = pk.rate, n = pk.kind === 'samples' ? pk.data.length : pk.data.length / 2;
    const span = Math.max(4, Math.round(rate * num(p.window, .4))); const origin = Math.round(rate * num(p.offset, 0));
    let left;
    if (p.mode === 'envelope') left = origin; else left = origin + (p.sync !== false ? Math.round(rate * env.life) : 0) - Math.floor(span / 2);
    if (p.grid !== false) { ctx.strokeStyle = env.color('muted', .16); ctx.lineWidth = 1; for (let j = 0; j <= 8; j++) { ctx.beginPath(); ctx.moveTo(W * j / 8, H * .08); ctx.lineTo(W * j / 8, H * .92); ctx.stroke(); } ctx.strokeStyle = env.color('muted', .4); ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke(); }
    const bins = Math.max(2, Math.min(p.mode === 'bars' ? 96 : 480, span)); const g = num(p.gain, 1.8);
    const vis = Math.floor(bins * (env.reveal < 1 ? env.reveal : 1));
    const top = [], bot = [];
    for (let i = 0; i < vis; i++) {
      const a = left + Math.floor(i * span / bins), b = left + Math.max(Math.floor((i + 1) * span / bins), Math.floor(i * span / bins) + 1);
      let mn = Infinity, mx = -Infinity; // 与 1.0 相同：单样本区间上下沿重合，只显示一条线
      for (let j = Math.max(0, a); j < Math.min(n, b); j++) { if (pk.kind === 'samples') { const v = pk.data[j]; if (v < mn) mn = v; if (v > mx) mx = v; } else { const lo = pk.data[j * 2], hi = pk.data[j * 2 + 1]; if (lo < mn) mn = lo; if (hi > mx) mx = hi; } }
      if (mn === Infinity) { mn = 0; mx = 0; }
      const x = W * i / (bins - 1); top.push([x, mid - clamp(mx / 127 * g, -1, 1) * H * .45]); bot.push([x, mid - clamp(mn / 127 * g, -1, 1) * H * .45]);
    }
    if (p.mode === 'bars') { const bw = W / bins * .62; ctx.fillStyle = col; for (let i = 0; i < top.length; i++) { const h = Math.max(2, bot[i][1] - top[i][1]); ctx.beginPath(); ctx.roundRect(top[i][0] - bw / 2, mid - h / 2, bw, h, bw / 2); ctx.fill(); } }
    else if (top.length > 1) {
      ctx.beginPath(); top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]); ctx.closePath();
      ctx.fillStyle = env.color(p.color || 'accent', num(p.fillOpacity, .55)); ctx.fill();
      ctx.beginPath(); top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
    }
    if (p.playhead !== false) { const pos = p.mode === 'envelope' ? (env.life * rate) / span : .5; if (pos >= 0 && pos <= 1) { ctx.strokeStyle = env.color('accent2', .75); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W * pos, H * .03); ctx.lineTo(W * pos, H * .97); ctx.stroke(); } }
  } });

// 三维底片：Blender 预渲染的透明 PNG 序列（旧工程与高质量离线渲染路径）
register({ type: 'plate3d', name: '三维底片', category: '三维', icon: 'tb:box', size: [800, 600], aliases: ['底片序列'],
  desc: '播放 Blender 预先渲染好的透明 PNG 序列。没有底片时改用实时三维绘制同一模型。',
  props: [{ key: 'dir', label: '底片目录', type: 'text', default: '' }, { key: 'frames', label: '帧数', type: 'int', min: 1, max: 100000, default: 1 }, { key: 'fps', label: '帧率', type: 'number', min: 1, max: 120, default: 24 },
    { key: 'model', label: '备用：实时模型参数', type: 'json', default: null }, { key: 'fit', label: '适配', type: 'choice', options: ['contain', 'cover'], labels: ['完整', '铺满'], default: 'contain' }],
  draw(ctx, p, env) {
    const n = Math.max(1, Math.round(num(p.frames, 1)));
    if (p.dir) {
      const f = Math.max(1, Math.min(n, Math.floor(env.life * num(p.fps, 24) + 1e-5) + 1));
      const path = p.dir.replace(/\/$/, '') + '/' + String(f).padStart(4, '0') + '.png';
      const img = env.assets && env.assets.plate(path);
      if (img) { const [x, y, a, b] = fitRect(img.width, img.height, env.w, env.h, p.fit || 'contain'); ctx.drawImage(img, x, y, a, b); return; }
      if (!(env.assets && env.assets.error('plate:' + path))) { env.need('plate:' + path); if (!env.strict) return loadingBox(ctx, env, '底片加载中…'); return; }
    }
    if (p.model && p.model.asset) { const m3 = env.componentOf ? env.componentOf('model3d') : null; const def = globalThis.__XE_model3d; if (def) return def.draw(ctx, { ...def.defaults(), ...p.model }, env); }
    loadingBox(ctx, env, '三维底片缺失');
  } });
