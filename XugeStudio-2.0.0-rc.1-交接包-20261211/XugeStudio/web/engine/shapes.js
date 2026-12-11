// 基础图形：矩形、圆、多边形、线条、粗箭头、圆弧、自由路径、括号、方格阵列。
import { register, num, clamp, clamp01, ease, pathLength, rng, lerp } from './core.js';

const p2d = new Map();
export function path2d(d) { let p = p2d.get(d); if (!p) { p = new Path2D(d); if (p2d.size > 3000) p2d.clear(); p2d.set(d, p); } return p; }
const f2 = v => +(+v).toFixed(2);
export function rectD(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `M${f2(x)} ${f2(y)}H${f2(x + w)}V${f2(y + h)}H${f2(x)}Z`;
  return `M${f2(x + r)} ${f2(y)}H${f2(x + w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(x + w)} ${f2(y + r)}V${f2(y + h - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(x + w - r)} ${f2(y + h)}H${f2(x + r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(x)} ${f2(y + h - r)}V${f2(y + r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(x + r)} ${f2(y)}Z`;
}
export function ellipseD(cx, cy, rx, ry) { return `M${f2(cx - rx)} ${f2(cy)}A${f2(rx)} ${f2(ry)} 0 1 0 ${f2(cx + rx)} ${f2(cy)}A${f2(rx)} ${f2(ry)} 0 1 0 ${f2(cx - rx)} ${f2(cy)}Z`; }
export function polyD(pts, closed = true) { return pts.map((p, i) => (i ? 'L' : 'M') + f2(p[0]) + ' ' + f2(p[1])).join('') + (closed ? 'Z' : ''); }
export function smoothD(pts, closed = false, tension = 1) { // Catmull-Rom → 贝塞尔
  if (pts.length < 3) return polyD(pts, closed);
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${f2(P[1][0])} ${f2(P[1][1])}`;
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]]; const t = tension / 6;
    d += `C${f2(p1[0] + (p2[0] - p0[0]) * t)} ${f2(p1[1] + (p2[1] - p0[1]) * t)} ${f2(p2[0] - (p3[0] - p1[0]) * t)} ${f2(p2[1] - (p3[1] - p1[1]) * t)} ${f2(p2[0])} ${f2(p2[1])}`;
  }
  return d + (closed ? 'Z' : '');
}

// 通用填充/描边参数
export const PAINT = (fill = 'accent', stroke = 'none') => [
  { key: 'fill', label: '填充色', type: 'color', default: fill },
  { key: 'fillType', label: '填充方式', type: 'choice', options: ['solid', 'linear', 'radial', 'none'], labels: ['纯色', '线性渐变', '径向渐变', '无填充'], default: 'solid' },
  { key: 'fill2', label: '渐变第二色', type: 'color', default: 'accent3' },
  { key: 'gradAngle', label: '渐变角度', type: 'number', min: -180, max: 180, default: 90 },
  { key: 'fillOpacity', label: '填充不透明度', type: 'number', min: 0, max: 1, default: 1 },
  { key: 'stroke', label: '描边色', type: 'color', default: stroke },
  { key: 'strokeWidth', label: '描边宽度', type: 'number', min: 0, max: 80, default: 0 },
  { key: 'dash', label: '虚线', type: 'bool', default: false },
  { key: 'flow', label: '虚线流动速度', type: 'number', min: -20, max: 20, default: 0 },
];
function fillStyle(ctx, p, env, w, h) {
  const a = clamp01(num(p.fillOpacity, 1));
  if (p.fillType === 'linear' || p.fillType === 'radial') {
    let g;
    if (p.fillType === 'radial') g = ctx.createRadialGradient(w * .38, h * .32, 0, w / 2, h / 2, Math.max(w, h) * .62);
    else { const ang = num(p.gradAngle, 90) * Math.PI / 180, cx = w / 2, cy = h / 2, r = (Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * h) / 2; g = ctx.createLinearGradient(cx - Math.cos(ang) * r, cy - Math.sin(ang) * r, cx + Math.cos(ang) * r, cy + Math.sin(ang) * r); }
    g.addColorStop(0, env.color(p.fill, a)); g.addColorStop(1, env.color(p.fill2 || 'accent3', a)); return g;
  }
  return env.color(p.fill, a);
}
// 统一绘制：描绘进度 reveal → 描边逐段画出，填充随后淡入；无描边时自左向右擦出
export function paintPath(ctx, d, p, env, w, h, closed = true) {
  const path = path2d(d); const rv = env.reveal;
  const hasStroke = p.stroke && p.stroke !== 'none' && num(p.strokeWidth, 0) > 0;
  const hasFill = p.fillType !== 'none' && p.fill && p.fill !== 'none' && closed;
  if (hasFill) {
    const fa = hasStroke ? clamp01((rv - .55) / .45) : 1;
    if (fa > 0) {
      ctx.save();
      if (!hasStroke && rv < 1) { ctx.beginPath(); ctx.rect(-w, -h, w * (1 + 2 * rv), h * 3); ctx.clip(); }
      ctx.globalAlpha *= fa; ctx.fillStyle = fillStyle(ctx, p, env, w, h); ctx.fill(path, p.evenodd ? 'evenodd' : 'nonzero'); ctx.restore();
      ctx.shadowColor = 'transparent';
    }
  }
  if (hasStroke) {
    ctx.save(); ctx.strokeStyle = env.color(p.stroke); ctx.lineWidth = num(p.strokeWidth, 2); ctx.lineCap = p.cap || 'round'; ctx.lineJoin = 'round';
    if (p.dash) { ctx.setLineDash([num(p.dashLen, ctx.lineWidth * 3), num(p.dashGap, ctx.lineWidth * 2.2)]); ctx.lineDashOffset = -num(p.flow, 0) * env.t * 60; }
    if (rv < 1) { if (rv > .001) strokePartial(ctx, d, rv, !!p.dash); } else ctx.stroke(path);
    ctx.restore();
  }
}
// 只画出路径的前 u 部分；虚线时用采样折线保持虚线图案
const probeEl = () => (strokePartial._p || (strokePartial._p = document.createElementNS('http://www.w3.org/2000/svg', 'path')));
export function strokePartial(ctx, d, u, dashed) {
  const L = pathLength(d); if (!(L > 0)) return;
  if (!dashed) { const dash = ctx.getLineDash(); ctx.setLineDash([L * u, L * 2]); ctx.lineDashOffset = 0; ctx.stroke(path2d(d)); ctx.setLineDash(dash); return; }
  const pr = probeEl(); pr.setAttribute('d', d); const n = Math.max(2, Math.ceil(L * u / 5)); ctx.beginPath();
  for (let i = 0; i <= n; i++) { const q = pr.getPointAtLength(L * u * i / n); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
  ctx.stroke();
}

register({ type: 'rect', name: '矩形', category: '基础图形', icon: 'tb:square', size: [420, 260], aliases: ['圆角矩形', '方块', '面板'],
  desc: '矩形与圆角矩形，可做面板、色块、底框。', props: [{ key: 'radius', label: '圆角', type: 'number', min: 0, max: 2000, default: 24 }, ...PAINT('panel')],
  shapePath: (p, w, h) => rectD(0, 0, w, h, num(p.radius, 24)),
  draw(ctx, p, env) { paintPath(ctx, rectD(0, 0, env.w, env.h, num(p.radius, 24)), p, env, env.w, env.h); } });

register({ type: 'ellipse', name: '圆形', category: '基础图形', icon: 'tb:circle', size: [260, 260], aliases: ['圆', '椭圆'],
  desc: '圆与椭圆。', props: PAINT('accent'),
  shapePath: (p, w, h) => ellipseD(w / 2, h / 2, w / 2, h / 2),
  draw(ctx, p, env) { paintPath(ctx, ellipseD(env.w / 2, env.h / 2, env.w / 2, env.h / 2), p, env, env.w, env.h); } });

function polygonPts(p, w, h) {
  const n = clamp(Math.round(num(p.sides, 6)), 3, 64), star = !!p.star, inner = clamp(num(p.inner, .5), .05, 1);
  const pts = []; const m = star ? n * 2 : n; const rot = num(p.angle, 0) * Math.PI / 180 - Math.PI / 2;
  for (let i = 0; i < m; i++) { const r = star && i % 2 ? inner : 1; const a = rot + i * 2 * Math.PI / m; pts.push([w / 2 + Math.cos(a) * w / 2 * r, h / 2 + Math.sin(a) * h / 2 * r]); }
  return pts;
}
register({ type: 'polygon', name: '多边形', category: '基础图形', icon: 'tb:hexagon', size: [260, 260], aliases: ['星形', '六边形', '三角形'],
  desc: '正多边形与星形（三角形、六边形、五角星等）。',
  props: [{ key: 'sides', label: '边数', type: 'int', min: 3, max: 64, default: 6 }, { key: 'star', label: '星形', type: 'bool', default: false }, { key: 'inner', label: '星形内径', type: 'number', min: .05, max: 1, default: .5 }, { key: 'angle', label: '起始角度', type: 'number', min: -180, max: 180, default: 0 }, ...PAINT('accent')],
  shapePath: (p, w, h) => polyD(polygonPts(p, w, h)),
  draw(ctx, p, env) { paintPath(ctx, polyD(polygonPts(p, env.w, env.h)), p, env, env.w, env.h); } });

// 箭头头部
export function arrowHead(ctx, x, y, ang, size, style, color, width) {
  if (!style || style === 'none') return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);
  if (style === 'arrow') { ctx.beginPath(); ctx.moveTo(size * .35, 0); ctx.lineTo(-size * .75, -size * .55); ctx.lineTo(-size * .45, 0); ctx.lineTo(-size * .75, size * .55); ctx.closePath(); ctx.fill(); }
  else if (style === 'open') { ctx.beginPath(); ctx.moveTo(-size * .8, -size * .6); ctx.lineTo(0, 0); ctx.lineTo(-size * .8, size * .6); ctx.stroke(); }
  else if (style === 'dot') { ctx.beginPath(); ctx.arc(0, 0, size * .42, 0, Math.PI * 2); ctx.fill(); }
  else if (style === 'bar') { ctx.beginPath(); ctx.moveTo(0, -size * .6); ctx.lineTo(0, size * .6); ctx.stroke(); }
  ctx.restore();
}
const ARROWS = { options: ['none', 'arrow', 'open', 'dot', 'bar'], labels: ['无', '实心箭头', '开口箭头', '圆点', '短横'] };

register({ type: 'line', name: '直线', category: '基础图形', icon: 'tb:line', size: [500, 40], aliases: ['线条', '箭头线'],
  desc: '从框的左端画到右端的直线，可加箭头、虚线与流动效果。旋转图层即可改变方向。',
  props: [{ key: 'color', label: '颜色', type: 'color', default: 'accent' }, { key: 'width', label: '线宽', type: 'number', min: .5, max: 80, default: 5 },
    { key: 'arrowStart', label: '起点样式', type: 'choice', ...ARROWS, default: 'none' }, { key: 'arrowEnd', label: '终点样式', type: 'choice', ...ARROWS, default: 'arrow' },
    { key: 'arrowSize', label: '箭头大小', type: 'number', min: 4, max: 200, default: 26 }, { key: 'dash', label: '虚线', type: 'bool', default: false }, { key: 'flow', label: '流动速度', type: 'number', min: -20, max: 20, default: 0 }],
  shapePath: (p, w, h) => `M0 ${h / 2}L${w} ${h / 2}`,
  draw(ctx, p, env) {
    const y = env.h / 2, len = env.w * env.reveal; const col = env.color(p.color || 'accent'); const lw = num(p.width, 5); const as = num(p.arrowSize, 26);
    const s0 = p.arrowStart && p.arrowStart !== 'none' ? as * .35 : 0, s1 = p.arrowEnd && p.arrowEnd !== 'none' ? as * .35 : 0;
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
    if (p.dash) { ctx.setLineDash([lw * 3, lw * 2.4]); ctx.lineDashOffset = -num(p.flow, 0) * env.t * 60; }
    ctx.beginPath(); ctx.moveTo(s0, y); ctx.lineTo(Math.max(s0, len - (env.reveal >= 1 ? s1 : 0)), y); ctx.stroke(); ctx.setLineDash([]);
    arrowHead(ctx, 0, y, Math.PI, as, p.arrowStart, col, lw); if (len > 1) arrowHead(ctx, len, y, 0, as, p.arrowEnd, col, lw);
  } });

register({ type: 'arrow', name: '粗箭头', category: '基础图形', icon: 'tb:arrow-big-right', size: [420, 180], aliases: ['大箭头', '方向箭头'],
  desc: '实心粗箭头，常用于表示流向、因果与步骤推进。',
  props: [{ key: 'head', label: '箭头头部比例', type: 'number', min: .1, max: .9, default: .38 }, { key: 'shaft', label: '箭身粗细', type: 'number', min: .1, max: 1, default: .46 }, { key: 'double', label: '双向', type: 'bool', default: false }, { key: 'radius', label: '圆角', type: 'number', min: 0, max: 60, default: 6 }, ...PAINT('accent')],
  shapePath(p, w, h) {
    const hl = w * clamp(num(p.head, .38), .1, .9) * (p.double ? .5 : 1), sh = h * clamp(num(p.shaft, .46), .1, 1) / 2, c = h / 2;
    if (p.double) return polyD([[0, c], [hl, 0], [hl, c - sh], [w - hl, c - sh], [w - hl, 0], [w, c], [w - hl, h], [w - hl, c + sh], [hl, c + sh], [hl, h]]);
    return polyD([[0, c - sh], [w - hl, c - sh], [w - hl, 0], [w, c], [w - hl, h], [w - hl, c + sh], [0, c + sh]]);
  },
  draw(ctx, p, env) { const d = this.shapePath(p, env.w, env.h); ctx.save(); if (env.reveal < 1) { ctx.beginPath(); ctx.rect(0, -10, env.w * env.reveal, env.h + 20); ctx.clip(); }
    ctx.lineJoin = 'round'; paintPath(ctx, d, { ...p, stroke: p.stroke !== 'none' ? p.stroke : 'none' }, { ...env, reveal: 1 }, env.w, env.h); ctx.restore(); } });

register({ type: 'arc', name: '圆弧/进度环', category: '基础图形', icon: 'tb:chart-donut', size: [300, 300], aliases: ['进度环', '圆环', '扇形'],
  desc: '圆弧、圆环与进度环。“显现进度”或对“结束角”打关键帧即可做环形进度动画。',
  props: [{ key: 'start', label: '起始角', type: 'number', min: -720, max: 720, default: -90 }, { key: 'end', label: '结束角', type: 'number', min: -720, max: 720, default: 270 },
    { key: 'thickness', label: '环宽（0 为扇形）', type: 'number', min: 0, max: 1, default: .16 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' },
    { key: 'track', label: '底环颜色', type: 'color', default: 'line' }, { key: 'trackOpacity', label: '底环不透明度', type: 'number', min: 0, max: 1, default: .5 }, { key: 'round', label: '圆头', type: 'bool', default: true },
    { key: 'label', label: '中心文字', type: 'text', default: '' }, { key: 'labelSize', label: '中心字号', type: 'number', min: 8, max: 300, default: 64 }],
  draw(ctx, p, env) {
    const r = Math.min(env.w, env.h) / 2, cx = env.w / 2, cy = env.h / 2, th = clamp(num(p.thickness, .16), 0, 1) * r;
    const a0 = num(p.start, -90) * Math.PI / 180, a1 = lerp(num(p.start, -90), num(p.end, 270), env.reveal) * Math.PI / 180;
    if (th > 0) {
      ctx.lineWidth = th; ctx.lineCap = p.round !== false ? 'round' : 'butt';
      if (num(p.trackOpacity, .5) > 0) { ctx.strokeStyle = env.color(p.track || 'line', num(p.trackOpacity, .5)); ctx.beginPath(); ctx.arc(cx, cy, r - th / 2, 0, Math.PI * 2); ctx.stroke(); }
      if (Math.abs(a1 - a0) > .001) { ctx.strokeStyle = env.color(p.color || 'accent'); ctx.beginPath(); ctx.arc(cx, cy, r - th / 2, a0, a1, a1 < a0); ctx.stroke(); }
    } else { ctx.fillStyle = env.color(p.color || 'accent'); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a0, a1, a1 < a0); ctx.closePath(); ctx.fill(); }
    if (p.label) { ctx.fillStyle = env.color('text'); ctx.font = env.font(num(p.labelSize, 64), 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.label, cx, cy + num(p.labelSize, 64) * .04); }
  } });

// 自由路径：控制点为框内 0–1 坐标，也可直接写 SVG 路径（框内像素坐标）
function pathD(p, w, h) {
  if (p.d && typeof p.d === 'string' && p.d.trim()) return p.d;
  const pts = (Array.isArray(p.points) ? p.points : []).filter(q => Array.isArray(q) && q.length >= 2).map(q => [num(q[0]) * w, num(q[1]) * h]);
  if (pts.length < 2) return `M0 ${h / 2}L${w} ${h / 2}`;
  return p.smooth !== false ? smoothD(pts, !!p.closed) : polyD(pts, !!p.closed);
}
register({ type: 'path', name: '路径/轨迹', category: '基础图形', icon: 'tb:route', size: [800, 360], aliases: ['轨迹', '曲线', '路线'],
  desc: '自由曲线或折线，可描绘、流动、带光点，也可作为其他图层“沿路径运动”的轨道。控制点使用框内 0–1 坐标。',
  props: [{ key: 'points', label: '控制点', type: 'points', default: [[0, .8], [.33, .2], [.66, .7], [1, .25]] }, { key: 'smooth', label: '平滑曲线', type: 'bool', default: true }, { key: 'closed', label: '闭合', type: 'bool', default: false },
    { key: 'd', label: 'SVG 路径（可选，优先）', type: 'text', default: '' },
    { key: 'stroke', label: '线条颜色', type: 'color', default: 'accent' }, { key: 'strokeWidth', label: '线宽', type: 'number', min: 0, max: 80, default: 6 },
    { key: 'trackOpacity', label: '底轨不透明度', type: 'number', min: 0, max: 1, default: .18 }, { key: 'fill', label: '填充色（闭合时）', type: 'color', default: 'none' }, { key: 'fillOpacity', label: '填充不透明度', type: 'number', min: 0, max: 1, default: .25 },
    { key: 'dash', label: '虚线', type: 'bool', default: false }, { key: 'flow', label: '虚线流动速度', type: 'number', min: -20, max: 20, default: 0 },
    { key: 'arrowEnd', label: '终点样式', type: 'choice', ...ARROWS, default: 'none' }, { key: 'arrowSize', label: '箭头大小', type: 'number', min: 4, max: 200, default: 26 },
    { key: 'pulses', label: '光点数量', type: 'int', min: 0, max: 40, default: 0 }, { key: 'pulseSpeed', label: '光点速度（圈/秒）', type: 'number', min: -5, max: 5, default: .25 }, { key: 'pulseSize', label: '光点大小', type: 'number', min: 1, max: 60, default: 8 }, { key: 'pulseColor', label: '光点颜色', type: 'color', default: 'accent2' }],
  shapePath: (p, w, h) => pathD(p, w, h),
  draw(ctx, p, env) {
    const d = pathD(p, env.w, env.h); const path = path2d(d); const L = pathLength(d); const lw = num(p.strokeWidth, 6); const col = env.color(p.stroke || 'accent');
    if (p.closed && p.fill && p.fill !== 'none') { ctx.save(); ctx.globalAlpha *= num(p.fillOpacity, .25) * clamp01((env.reveal - .5) / .5); ctx.fillStyle = env.color(p.fill); ctx.fill(path); ctx.restore(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (num(p.trackOpacity, .18) > 0 && lw > 0) { ctx.save(); ctx.strokeStyle = env.color(p.stroke || 'accent', num(p.trackOpacity, .18)); ctx.lineWidth = Math.max(1, lw * .5); ctx.stroke(path); ctx.restore(); }
    if (lw > 0) {
      ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw;
      if (p.dash) { ctx.setLineDash([lw * 2.6, lw * 2.2]); ctx.lineDashOffset = -num(p.flow, 0) * env.t * 60; }
      if (env.reveal < 1) { if (env.reveal > .001) strokePartial(ctx, d, env.reveal, !!p.dash); } else ctx.stroke(path);
      ctx.restore();
    }
    if (env.reveal > .02 && (p.arrowEnd && p.arrowEnd !== 'none' || num(p.pulses, 0) > 0)) {
      const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path'); probe.setAttribute('d', d);
      const at = u => { const a = probe.getPointAtLength(clamp01(u) * L), b = probe.getPointAtLength(clamp01(u + .003) * L), c = probe.getPointAtLength(clamp01(u - .003) * L); return [a.x, a.y, Math.atan2(b.y - c.y, b.x - c.x)]; };
      if (p.arrowEnd && p.arrowEnd !== 'none') { const [x, y, a] = at(env.reveal); arrowHead(ctx, x, y, a, num(p.arrowSize, 26), p.arrowEnd, col, lw); }
      const n = Math.round(num(p.pulses, 0));
      for (let i = 0; i < n; i++) {
        let u = ((env.t * num(p.pulseSpeed, .25) + i / n) % 1 + 1) % 1; u *= env.reveal; const [x, y] = at(u); const r = num(p.pulseSize, 8); const pc = env.color(p.pulseColor || 'accent2');
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4); g.addColorStop(0, env.color(p.pulseColor || 'accent2', .55)); g.addColorStop(1, env.color(p.pulseColor || 'accent2', 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  } });

register({ type: 'bracket', name: '括号', category: '基础图形', icon: 'tb:brackets', size: [80, 400], aliases: ['大括号', '花括号'],
  desc: '大括号/方括号，用于把多项归为一组或标注范围。默认竖向开口朝左，旋转可改方向。',
  props: [{ key: 'style', label: '样式', type: 'choice', options: ['curly', 'square'], labels: ['花括号', '方括号'], default: 'curly' }, { key: 'color', label: '颜色', type: 'color', default: 'muted' }, { key: 'width', label: '线宽', type: 'number', min: .5, max: 40, default: 4 }],
  shapePath(p, w, h) { if (p.style === 'square') return `M0 0H${w}V${h}H0`; const m = h / 2; return `M0 0C${w * .5} 0 ${w * .5} ${h * .08} ${w * .5} ${h * .2}V${m - h * .08}C${w * .5} ${m - h * .02} ${w * .75} ${m} ${w} ${m}C${w * .75} ${m} ${w * .5} ${m + h * .02} ${w * .5} ${m + h * .08}V${h * .8}C${w * .5} ${h * .92} ${w * .5} ${h} 0 ${h}`; },
  draw(ctx, p, env) { paintPath(ctx, this.shapePath(p, env.w, env.h), { stroke: p.color || 'muted', strokeWidth: num(p.width, 4), fillType: 'none' }, env, env.w, env.h, false); } });

// 方格阵列：华夫饼图、存储块、像素、座位……
function cellColors(p, n) {
  const out = new Array(n).fill(null);
  for (const row of Array.isArray(p.cells) ? p.cells : []) {
    if (!Array.isArray(row) || row.length < 2) continue; const [sel, col] = row; const parts = String(sel).split(',');
    for (const part of parts) { const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part); if (!m) continue; const a = +m[1], b = m[2] !== undefined ? +m[2] : a; for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) out[i] = col; }
  }
  return out;
}
register({ type: 'cellGrid', name: '方格阵列', category: '数据图表', icon: 'tb:grid-dots', size: [640, 400], aliases: ['华夫饼图', '方格', '存储块', '格子'],
  desc: '行列方格。可按“数量”自动涂色（百分比/华夫饼图），或按编号区间指定颜色（如磁盘数据块、座位、像素）。编号从 0 开始，按行排列。',
  props: [{ key: 'rows', label: '行数', type: 'int', min: 1, max: 100, default: 10 }, { key: 'cols', label: '列数', type: 'int', min: 1, max: 100, default: 16 },
    { key: 'gap', label: '间隙比例', type: 'number', min: 0, max: .8, default: .18 }, { key: 'radius', label: '圆角比例', type: 'number', min: 0, max: .5, default: .18 }, { key: 'shape', label: '形状', type: 'choice', options: ['square', 'circle'], labels: ['方块', '圆点'], default: 'square' },
    { key: 'base', label: '底色', type: 'color', default: 'line' }, { key: 'baseOpacity', label: '底色不透明度', type: 'number', min: 0, max: 1, default: .55 },
    { key: 'value', label: '自动涂色数量', type: 'number', min: 0, max: 10000, default: 0 }, { key: 'valueColor', label: '涂色颜色', type: 'color', default: 'accent' },
    { key: 'cells', label: '指定颜色（编号区间, 颜色）', type: 'table', columns: [{ key: 'sel', label: '编号如 0-15,20', type: 'text' }, { key: 'color', label: '颜色', type: 'color' }], default: [] },
    { key: 'order', label: '显现顺序', type: 'choice', options: ['row', 'col', 'random', 'center'], labels: ['逐行', '逐列', '随机', '由中心'], default: 'row' },
    { key: 'labels', label: '格内编号', type: 'bool', default: false }],
  draw(ctx, p, env) {
    const R = clamp(Math.round(num(p.rows, 10)), 1, 100), C = clamp(Math.round(num(p.cols, 16)), 1, 100), n = R * C;
    const cell = Math.min(env.w / C, env.h / R), gap = cell * clamp(num(p.gap, .18), 0, .8), s = cell - gap; const ox = (env.w - cell * C) / 2 + gap / 2, oy = (env.h - cell * R) / 2 + gap / 2;
    const cols = cellColors(p, n); const val = num(p.value, 0); const r = rng(77);
    const rank = new Array(n); for (let i = 0; i < n; i++) { const rr = Math.floor(i / C), cc = i % C; rank[i] = p.order === 'col' ? cc * R + rr : p.order === 'random' ? r() * n : p.order === 'center' ? Math.hypot(rr - (R - 1) / 2, cc - (C - 1) / 2) * 10 : i; }
    const maxRank = Math.max(...rank, 1);
    for (let i = 0; i < n; i++) {
      const rr = Math.floor(i / C), cc = i % C; const x = ox + cc * cell, y = oy + rr * cell;
      const appear = env.reveal >= 1 ? 1 : clamp01((env.reveal * 1.25 - rank[i] / maxRank) * 8);
      if (appear <= 0) continue;
      let color = cols[i] || (i < Math.floor(val) ? p.valueColor || 'accent' : null); let a = 1;
      if (!color) { color = p.base || 'line'; a = num(p.baseOpacity, .55); }
      if (i === Math.floor(val) && val % 1 > 0 && !cols[i]) { ctx.fillStyle = env.color(p.base || 'line', num(p.baseOpacity, .55) * appear); this._cell(ctx, p, x, y, s); color = p.valueColor || 'accent'; a = val % 1; }
      ctx.fillStyle = env.color(color, a * appear); this._cell(ctx, p, x + s * (1 - appear) / 2, y + s * (1 - appear) / 2, s * appear);
      if (p.labels && s > 14) { ctx.fillStyle = env.color('text', .8 * appear); ctx.font = env.font(s * .36, 500); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i), x + s / 2, y + s / 2); }
    }
  },
  _cell(ctx, p, x, y, s) { if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); ctx.fill(); } else { const rr = s * clamp(num(p.radius, .18), 0, .5); ctx.beginPath(); ctx.roundRect(x, y, s, s, rr); ctx.fill(); } },
});
