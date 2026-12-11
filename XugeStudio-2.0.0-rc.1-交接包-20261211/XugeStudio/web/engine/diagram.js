// 图解类组件：组合、连线（信息流/资金流）、卡片节点、引线标注、步骤列表。
import { register, num, clamp, clamp01, ease, lerp, pathLength, pathPoint } from './core.js';
import { roundRectPath } from './render.js';
import { arrowHead, strokePartial, path2d } from './shapes.js';
import { drawIcon } from './media.js';
import { layoutText, drawLayout, weightOf } from './text.js';

register({ type: 'group', name: '组合', category: '结构', icon: 'tb:box-multiple', size: [600, 400], container: true, aliases: ['编组', '组'],
  desc: '把多个图层组合成一个整体移动、缩放、做动画。组合上的动画预设可设置“交错间隔”，让子元素依次出场。', props: [], draw() {} });

// ---- 连线
const SIDES = ['auto', 'left', 'right', 'top', 'bottom', 'center'];
function anchor(entry, side, toward, gap) {
  const { state: s, screen } = entry; const P = (x, y) => { const q = screen.transformPoint(new DOMPoint(x, y)); return [q.x, q.y]; };
  const c = P(s.w / 2, s.h / 2);
  const cand = { left: [P(0, s.h / 2), P(-1, s.h / 2)], right: [P(s.w, s.h / 2), P(s.w + 1, s.h / 2)], top: [P(s.w / 2, 0), P(s.w / 2, -1)], bottom: [P(s.w / 2, s.h), P(s.w / 2, s.h + 1)] };
  let pick = side;
  if (!side || side === 'auto') {
    let best = -Infinity;
    for (const k of ['left', 'right', 'top', 'bottom']) { const [p] = cand[k]; const dx = toward[0] - c[0], dy = toward[1] - c[1]; const nx = p[0] - c[0], ny = p[1] - c[1]; const sc = (dx * nx + dy * ny) / (Math.hypot(nx, ny) * Math.hypot(dx, dy) + 1e-6); if (sc > best) { best = sc; pick = k; } }
  }
  if (pick === 'center') return { x: c[0], y: c[1], nx: toward[0] - c[0], ny: toward[1] - c[1], norm: true };
  const [p, q] = cand[pick] || cand.right; let nx = q[0] - p[0], ny = q[1] - p[1]; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
  return { x: p[0] + nx * gap, y: p[1] + ny * gap, nx, ny };
}
function endpoint(env, ref, side, toward, gap) {
  if (Array.isArray(ref) && ref.length >= 2) return { x: num(ref[0]), y: num(ref[1]), nx: toward[0] - num(ref[0]), ny: toward[1] - num(ref[1]), norm: true, free: true };
  const e = ref && env.lookup(ref); if (!e) return null;
  return anchor(e, side, toward, gap);
}
function centerOf(env, ref) { if (Array.isArray(ref)) return [num(ref[0]), num(ref[1])]; const e = ref && env.lookup(ref); if (!e) return null; const q = e.screen.transformPoint(new DOMPoint(e.state.w / 2, e.state.h / 2)); return [q.x, q.y]; }
export function connectorGeometry(p, env) {
  // 自由端点用场景坐标，需要换到屏幕坐标（与其它节点一致，含镜头）
  const toScreen = (pt) => { if (!Array.isArray(pt)) return pt; const m = env.lookup(env.node.id); if (!m) return pt; const q = m.cam.transformPoint(new DOMPoint(num(pt[0]), num(pt[1]))); return [q.x, q.y]; };
  const fromRef = toScreen(p.from), toRef = toScreen(p.to);
  const ca = centerOf(env, fromRef), cb = centerOf(env, toRef); if (!ca || !cb) return null;
  const gap = num(p.gap, 10);
  const A = endpoint(env, fromRef, p.fromSide, cb, gap), B = endpoint(env, toRef, p.toSide, ca, gap); if (!A || !B) return null;
  for (const E of [A, B]) if (E.norm) { const L = Math.hypot(E.nx, E.ny) || 1; E.nx /= L; E.ny /= L; }
  const dist = Math.hypot(B.x - A.x, B.y - A.y); const route = p.route || 'curve'; let d;
  const f = v => v.toFixed(2);
  if (route === 'straight') d = `M${f(A.x)} ${f(A.y)}L${f(B.x)} ${f(B.y)}`;
  else if (route === 'elbow') {
    // 直角走线：先沿出线方向离开图层，再折到终点
    const k = Math.max(24, num(p.radius, 24) * 1.6); const r = Math.min(num(p.radius, 24), dist / 4);
    const A2 = [A.x + A.nx * k, A.y + A.ny * k], B2 = [B.x + B.nx * k, B.y + B.ny * k];
    const hA = Math.abs(A.nx) >= Math.abs(A.ny), hB = Math.abs(B.nx) >= Math.abs(B.ny); let mid;
    if (hA && hB) { if (A.nx * B.nx < 0 && (B.x - A.x) * A.nx > 0) { const mx = (A.x + B.x) / 2; mid = [[mx, A.y], [mx, B.y]]; } else { const ex = A.nx > 0 ? Math.max(A2[0], B2[0]) : Math.min(A2[0], B2[0]); mid = [[ex, A.y], [ex, B.y]]; } }
    else if (!hA && !hB) { if (A.ny * B.ny < 0 && (B.y - A.y) * A.ny > 0) { const my = (A.y + B.y) / 2; mid = [[A.x, my], [B.x, my]]; } else { const ey = A.ny > 0 ? Math.max(A2[1], B2[1]) : Math.min(A2[1], B2[1]); mid = [[A.x, ey], [B.x, ey]]; } }
    else if (hA) mid = [[B.x, A.y]]; else mid = [[A.x, B.y]];
    const pts = [[A.x, A.y], ...mid, [B.x, B.y]];
    d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1]; const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1); const rr = Math.min(r, l1 / 2, l2 / 2);
      if (rr < .5 || l1 < 1e-3 || l2 < 1e-3) { d += `L${f(x1)} ${f(y1)}`; continue; }
      const ax = x1 - (x1 - x0) / l1 * rr, ay = y1 - (y1 - y0) / l1 * rr, bx = x1 + (x2 - x1) / l2 * rr, by = y1 + (y2 - y1) / l2 * rr; d += `L${f(ax)} ${f(ay)}Q${f(x1)} ${f(y1)} ${f(bx)} ${f(by)}`; }
    d += `L${f(B.x)} ${f(B.y)}`;
  } else if (route === 'arc') {
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, bend = num(p.curvature, .35) * dist; let nx = -(B.y - A.y) / (dist || 1), ny = (B.x - A.x) / (dist || 1);
    if (!A.free && !B.free && nx * (A.nx + B.nx) + ny * (A.ny + B.ny) < 0) { nx = -nx; ny = -ny; } // 弧线朝贴边方向鼓出
    d = `M${f(A.x)} ${f(A.y)}Q${f(mx + nx * bend)} ${f(my + ny * bend)} ${f(B.x)} ${f(B.y)}`;
  } else { const k = dist * num(p.curvature, .45); d = `M${f(A.x)} ${f(A.y)}C${f(A.x + A.nx * k)} ${f(A.y + A.ny * k)} ${f(B.x + B.nx * k)} ${f(B.y + B.ny * k)} ${f(B.x)} ${f(B.y)}`; }
  return { d, A, B };
}
const ARROWS = { options: ['none', 'arrow', 'open', 'dot', 'bar'], labels: ['无', '实心箭头', '开口箭头', '圆点', '短横'] };
register({ type: 'connector', name: '连线', category: '图解', icon: 'tb:arrows-right-left', size: [10, 10], fullBox: true, aliases: ['箭头连线', '流向', '信息流', '资金流', '连接线'],
  desc: '连接两个图层（按 ID）或两个坐标点的连线，自动贴边、跟随移动。可曲线/直角/弧线，可流动虚线和“数据包”光点，表现信息流、资金流、信号传输。',
  props: [{ key: 'from', label: '起点（图层ID 或 [x,y]）', type: 'ref', default: '' }, { key: 'to', label: '终点（图层ID 或 [x,y]）', type: 'ref', default: '' },
    { key: 'fromSide', label: '起点贴边', type: 'choice', options: SIDES, labels: ['自动', '左', '右', '上', '下', '中心'], default: 'auto' }, { key: 'toSide', label: '终点贴边', type: 'choice', options: SIDES, labels: ['自动', '左', '右', '上', '下', '中心'], default: 'auto' },
    { key: 'route', label: '走线', type: 'choice', options: ['curve', 'straight', 'elbow', 'arc'], labels: ['曲线', '直线', '直角折线', '弧线'], default: 'curve' },
    { key: 'curvature', label: '弯曲程度', type: 'number', min: -1.5, max: 1.5, default: .45 }, { key: 'gap', label: '与图层间距', type: 'number', min: -100, max: 200, default: 12 },
    { key: 'color', label: '颜色', type: 'color', default: 'accent' }, { key: 'width', label: '线宽', type: 'number', min: .5, max: 40, default: 4 },
    { key: 'dash', label: '虚线', type: 'bool', default: false }, { key: 'flow', label: '虚线流动速度', type: 'number', min: -20, max: 20, default: 1.5 },
    { key: 'arrowStart', label: '起点样式', type: 'choice', ...ARROWS, default: 'none' }, { key: 'arrowEnd', label: '终点样式', type: 'choice', ...ARROWS, default: 'arrow' }, { key: 'arrowSize', label: '箭头大小', type: 'number', min: 4, max: 120, default: 22 },
    { key: 'packets', label: '数据包数量', type: 'int', min: 0, max: 30, default: 0 }, { key: 'packetSpeed', label: '数据包速度（趟/秒）', type: 'number', min: -5, max: 5, default: .5 },
    { key: 'packetSize', label: '数据包大小', type: 'number', min: 2, max: 80, default: 9 }, { key: 'packetColor', label: '数据包颜色', type: 'color', default: 'accent2' }, { key: 'packetIcon', label: '数据包图标（可选）', type: 'icon', default: '' },
    { key: 'label', label: '线上文字', type: 'text', default: '' }, { key: 'labelSize', label: '文字字号', type: 'number', min: 8, max: 120, default: 26 }, { key: 'labelPos', label: '文字位置', type: 'number', min: 0, max: 1, default: .5 }],
  draw(ctx, p, env) {
    const G = connectorGeometry(p, env);
    if (!G) { if (!env.strict) { env.screenSpace(); } return; }
    env.screenSpace(); ctx.shadowColor = 'transparent';
    const col = env.color(p.color || 'accent'), lw = num(p.width, 4), rv = env.reveal, as = num(p.arrowSize, 22);
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (p.dash) { ctx.setLineDash([lw * 2.4, lw * 2.4]); ctx.lineDashOffset = -num(p.flow, 1.5) * env.t * 60; }
    if (rv < 1) { if (rv > .001) strokePartial(ctx, G.d, rv, !!p.dash); } else ctx.stroke(path2d(G.d));
    ctx.setLineDash([]);
    const L = pathLength(G.d);
    if (L > 0 && rv > .02) {
      const end = pathPoint(G.d, rv); if (p.arrowEnd && p.arrowEnd !== 'none') arrowHead(ctx, end.x, end.y, end.angle * Math.PI / 180, as, p.arrowEnd, col, lw);
      if (p.arrowStart && p.arrowStart !== 'none') { const st = pathPoint(G.d, 0); arrowHead(ctx, st.x, st.y, st.angle * Math.PI / 180 + Math.PI, as, p.arrowStart, col, lw); }
      const n = Math.round(num(p.packets, 0));
      if (n > 0 && rv >= 1) {
        const ic = p.packetIcon ? env.assets && env.assets.icon(p.packetIcon) : null; if (p.packetIcon && ic === null) env.need('icon:' + p.packetIcon);
        for (let i = 0; i < n; i++) {
          const u = ((env.t * num(p.packetSpeed, .5) + i / n) % 1 + 1) % 1; const q = pathPoint(G.d, u); const r = num(p.packetSize, 9); const pc = p.packetColor || 'accent2';
          const fade = Math.min(1, u * 8, (1 - u) * 8);
          const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.6); g.addColorStop(0, env.color(pc, .5 * fade)); g.addColorStop(1, env.color(pc, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r * 3.6, 0, Math.PI * 2); ctx.fill();
          if (ic) { ctx.save(); ctx.globalAlpha *= fade; ctx.fillStyle = env.color('panel'); ctx.beginPath(); ctx.arc(q.x, q.y, r * 1.9, 0, Math.PI * 2); ctx.fill(); drawIcon(ctx, ic, q.x - r * 1.25, q.y - r * 1.25, r * 2.5, env.color(pc), null, {}); ctx.restore(); }
          else { ctx.fillStyle = env.color(pc, fade); ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill(); }
        }
      }
      if (p.label) {
        const q = pathPoint(G.d, clamp01(num(p.labelPos, .5))); const fs = num(p.labelSize, 26); ctx.font = env.font(fs, 500); const tw = ctx.measureText(p.label).width;
        const a = clamp01((rv - .5) * 2); ctx.globalAlpha *= a; ctx.fillStyle = env.color('bg', .88); roundRectPath(ctx, q.x - tw / 2 - fs * .5, q.y - fs * .78, tw + fs, fs * 1.56, fs * .78); ctx.fill();
        ctx.strokeStyle = env.color(p.color || 'accent', .55); ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = env.color('text'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.label, q.x, q.y + fs * .04);
      }
    }
  },
  hit(entry, x, y, env) { const G = connectorGeometry(entry.state.props, env); if (!G) return false; const L = pathLength(G.d); const n = Math.max(8, Math.ceil(L / 12)); for (let i = 0; i <= n; i++) { const q = pathPoint(G.d, i / n); if (Math.hypot(q.x - x, q.y - y) < Math.max(14, num(entry.state.props.width, 4) * 2)) return true; } return false; },
  screenBox(entry, env) { const G = connectorGeometry(entry.state.props, env); if (!G) return null; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i <= 24; i++) { const q = pathPoint(G.d, i / 24); x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return [x0 - 6, y0 - 6, x1 + 6, y1 + 6]; },
});

// ---- 卡片节点：流程图、系统结构、对比栏的基本单元
register({ type: 'card', name: '卡片节点', category: '图解', icon: 'tb:id-badge-2', size: [420, 150], aliases: ['节点', '流程节点', '信息卡'],
  desc: '圆角卡片：图标 + 标题 + 说明，可选强调色条。流程图、系统结构、对比说明的基本单元，可被“连线”连接。',
  props: [{ key: 'title', label: '标题', type: 'text', default: '标题' }, { key: 'subtitle', label: '说明', type: 'longtext', default: '' }, { key: 'icon', label: '图标', type: 'icon', default: '' },
    { key: 'layout', label: '排列', type: 'choice', options: ['row', 'column'], labels: ['图标在左', '图标在上'], default: 'row' },
    { key: 'iconColor', label: '图标颜色', type: 'color', default: 'accent' }, { key: 'iconBadge', label: '图标底座', type: 'bool', default: true },
    { key: 'fill', label: '卡片颜色', type: 'color', default: 'panel' }, { key: 'fillOpacity', label: '卡片不透明度', type: 'number', min: 0, max: 1, default: .92 },
    { key: 'border', label: '边框颜色', type: 'color', default: 'line' }, { key: 'borderWidth', label: '边框宽度', type: 'number', min: 0, max: 20, default: 1.5 },
    { key: 'radius', label: '圆角', type: 'number', min: 0, max: 200, default: 22 }, { key: 'accentBar', label: '强调色条', type: 'choice', options: ['none', 'left', 'top'], labels: ['无', '左侧', '顶部'], default: 'none' },
    { key: 'accent', label: '强调色', type: 'color', default: 'accent' }, { key: 'titleSize', label: '标题字号', type: 'number', min: 8, max: 200, default: 40 }, { key: 'subSize', label: '说明字号', type: 'number', min: 8, max: 120, default: 27 },
    { key: 'titleColor', label: '标题颜色', type: 'color', default: 'text' }, { key: 'subColor', label: '说明颜色', type: 'color', default: 'muted' }, { key: 'align', label: '文字对齐', type: 'choice', options: ['left', 'center'], labels: ['左', '中'], default: 'left' }],
  shapePath: (p, w, h) => { const r = Math.min(num(p.radius, 22), w / 2, h / 2); return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; },
  draw(ctx, p, env) {
    const W = env.w, H = env.h, r = Math.min(num(p.radius, 22), W / 2, H / 2), rv = env.reveal;
    const boxA = clamp01(rv * 2.2);
    ctx.save(); ctx.globalAlpha *= boxA; roundRectPath(ctx, 0, 0, W, H, r); ctx.fillStyle = env.color(p.fill || 'panel', num(p.fillOpacity, .92)); ctx.fill(); ctx.restore();
    ctx.shadowColor = 'transparent';
    if (num(p.borderWidth, 1.5) > 0 && p.border !== 'none') { ctx.save(); ctx.globalAlpha *= boxA; roundRectPath(ctx, .75, .75, W - 1.5, H - 1.5, r); ctx.strokeStyle = env.color(p.border || 'line'); ctx.lineWidth = num(p.borderWidth, 1.5); ctx.stroke(); ctx.restore(); }
    if (p.accentBar && p.accentBar !== 'none') { ctx.save(); roundRectPath(ctx, 0, 0, W, H, r); ctx.clip(); ctx.fillStyle = env.color(p.accent || 'accent'); if (p.accentBar === 'left') ctx.fillRect(0, 0, Math.max(5, W * .018), H * clamp01(rv * 1.5)); else ctx.fillRect(0, 0, W * clamp01(rv * 1.5), Math.max(5, H * .035)); ctx.restore(); }
    const pad = Math.min(W, H) * .16 + 6; const hasIcon = !!p.icon; const col = p.layout === 'column';
    let tx = pad, ty = pad, tw = W - pad * 2, th = H - pad * 2;
    if (hasIcon) {
      const ic = env.assets && env.assets.icon(p.icon); if (ic === null) env.need('icon:' + p.icon);
      const isz = col ? Math.min(H * .38, W * .4) : Math.min(H - pad * 2, W * .3); const ix = col ? (W - isz) / 2 : pad, iy = col ? pad * .8 : (H - isz) / 2;
      const ia = clamp01((rv - .15) * 2.5);
      if (ia > 0) {
        if (p.iconBadge !== false) { ctx.fillStyle = env.color(p.iconColor || 'accent', .16 * ia); ctx.beginPath(); ctx.arc(ix + isz / 2, iy + isz / 2, isz / 2, 0, Math.PI * 2); ctx.fill(); }
        if (ic) drawIcon(ctx, ic, ix + isz * (p.iconBadge !== false ? .2 : 0), iy + isz * (p.iconBadge !== false ? .2 : 0), isz * (p.iconBadge !== false ? .6 : 1), env.color(p.iconColor || 'accent'), null, { reveal: ia, alpha: ctx.globalAlpha });
      }
      if (col) { ty = iy + isz + pad * .45; th = H - ty - pad * .6; } else { tx = ix + isz + pad * .7; tw = W - tx - pad; }
    }
    const ta = clamp01((rv - .3) * 2.2); if (ta <= 0) return;
    const align = col || p.align === 'center' ? 'center' : 'left';
    const tS = num(p.titleSize, 40), sS = num(p.subSize, 27);
    const LT = layoutText(ctx, p.title || '', { size: tS, weight: 700, fontFn: (s, w) => env.font(s, w), maxWidth: tw, maxHeight: th * (p.subtitle ? .55 : 1), autoFit: true, minSize: 10, lineHeight: 1.25 });
    const LS = p.subtitle ? layoutText(ctx, p.subtitle, { size: sS, weight: 400, fontFn: (s, w) => env.font(s, w), maxWidth: tw, maxHeight: th - LT.lines.length * LT.lineH - sS * .3, autoFit: true, minSize: 9, lineHeight: 1.4 }) : null;
    const total = LT.lines.length * LT.lineH + (LS ? LS.lines.length * LS.lineH + sS * .3 : 0);
    let y = ty + (col ? 0 : (th - total) / 2);
    ctx.save(); ctx.translate(tx, y); ctx.globalAlpha *= ta;
    drawLayout(ctx, LT, { boxW: tw, boxH: LT.lines.length * LT.lineH, align, valign: 'top', reveal: 1, color: env.color(p.titleColor || 'text'), markA: env.color('accent'), markB: env.color('accent2'), muted: env.color('muted'), alpha: ctx.globalAlpha });
    if (LS) { ctx.translate(0, LT.lines.length * LT.lineH + sS * .3); drawLayout(ctx, LS, { boxW: tw, boxH: LS.lines.length * LS.lineH, align, valign: 'top', reveal: 1, color: env.color(p.subColor || 'muted'), markA: env.color('accent'), markB: env.color('accent2'), muted: env.color('muted'), alpha: ctx.globalAlpha }); }
    ctx.restore();
  } });

// ---- 引线标注：文字 + 指向目标点的引线
register({ type: 'callout', name: '引线标注', category: '图解', icon: 'tb:message-circle-2', size: [360, 90], overflow: true, aliases: ['标注', '注释', '指示线'],
  desc: '一段说明文字，带一条指向目标的引线和端点圆点。目标可以是另一个图层（ID）或相对本框的偏移点。出场时圆点→引线→文字依次出现。',
  props: [{ key: 'text', label: '文字', type: 'longtext', default: '标注说明' }, { key: 'size', label: '字号', type: 'number', min: 8, max: 160, default: 30 },
    { key: 'target', label: '指向图层 ID（可选）', type: 'ref', default: '' }, { key: 'tx', label: '目标点 X（相对本框）', type: 'number', min: -4000, max: 4000, default: -160 }, { key: 'ty', label: '目标点 Y（相对本框）', type: 'number', min: -4000, max: 4000, default: 120 },
    { key: 'elbow', label: '折线引线', type: 'bool', default: true }, { key: 'color', label: '引线颜色', type: 'color', default: 'accent' }, { key: 'textColor', label: '文字颜色', type: 'color', default: 'text' },
    { key: 'width', label: '引线宽度', type: 'number', min: .5, max: 20, default: 2.5 }, { key: 'dot', label: '端点圆点', type: 'bool', default: true }, { key: 'align', label: '文字对齐', type: 'choice', options: ['left', 'right', 'center'], labels: ['左', '右', '中'], default: 'left' }],
  draw(ctx, p, env) {
    const W = env.w, H = env.h, rv = env.reveal;
    let tx = num(p.tx, -160), ty = num(p.ty, 120);
    if (p.target) { const e = env.lookup(p.target); if (e && env.toLocal) { const c = e.screen.transformPoint(new DOMPoint(e.state.w / 2, e.state.h / 2)); [tx, ty] = env.toLocal(c.x, c.y); } }
    const sx = tx < W / 2 ? 0 : W, sy = H / 2; // 从靠近目标的一侧出线
    const col = env.color(p.color || 'accent'); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = num(p.width, 2.5); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const dotP = clamp01(rv * 4), lineP = clamp01((rv - .15) * 2), textP = clamp01((rv - .55) * 2.4);
    if (p.dot !== false && dotP > 0) { const r = 7 * ease('backOut', dotP); ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fill(); ctx.save(); ctx.globalAlpha *= .3; ctx.beginPath(); ctx.arc(tx, ty, r * 2.4, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    if (lineP > 0) { const mid = p.elbow !== false ? [sx + (tx < W / 2 ? -1 : 1) * Math.min(80, Math.abs(tx - sx) * .4), sy] : null; const pts = mid ? [[tx, ty], [mid[0], mid[1]], [sx, sy]] : [[tx, ty], [sx, sy]];
      const d = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(''); if (lineP < 1) strokePartial(ctx, d, lineP, false); else ctx.stroke(new Path2D(d)); }
    if (textP > 0) {
      const L = layoutText(ctx, p.text || '', { size: num(p.size, 30), weight: 500, fontFn: (s, w) => env.font(s, w), maxWidth: W - 24, maxHeight: H, autoFit: true, minSize: 9, lineHeight: 1.3 });
      ctx.save(); ctx.translate(12, 0); ctx.globalAlpha *= textP;
      drawLayout(ctx, L, { boxW: W - 24, boxH: H, align: p.align === 'right' ? 'right' : p.align === 'center' ? 'center' : (tx < W / 2 ? 'left' : 'right'), valign: 'middle', reveal: 1, color: env.color(p.textColor || 'text'), markA: env.color('accent'), markB: env.color('accent2'), muted: env.color('muted'), alpha: ctx.globalAlpha });
      ctx.restore();
    }
  } });

// ---- 步骤列表
register({ type: 'steps', name: '步骤列表', category: '图解', icon: 'tb:list-numbers', size: [760, 480], aliases: ['步骤', '流程步骤', '要点列表'],
  desc: '编号步骤或要点列表，可依次出现，并用“当前步骤”高亮讲到哪一步（可打关键帧）。',
  props: [{ key: 'items', label: '条目（每行一条）', type: 'lines', default: ['第一步', '第二步', '第三步'] }, { key: 'direction', label: '方向', type: 'choice', options: ['vertical', 'horizontal'], labels: ['竖排', '横排'], default: 'vertical' },
    { key: 'marker', label: '序号样式', type: 'choice', options: ['number', 'dot', 'check', 'none'], labels: ['数字', '圆点', '对勾', '无'], default: 'number' },
    { key: 'active', label: '当前步骤（0 不高亮）', type: 'number', min: 0, max: 100, default: 0 }, { key: 'size', label: '字号', type: 'number', min: 8, max: 120, default: 36 },
    { key: 'color', label: '强调色', type: 'color', default: 'accent' }, { key: 'textColor', label: '文字颜色', type: 'color', default: 'text' }, { key: 'dimInactive', label: '非当前项变暗', type: 'bool', default: true }, { key: 'connect', label: '序号连线', type: 'bool', default: true }],
  draw(ctx, p, env) {
    const items = (Array.isArray(p.items) ? p.items : String(p.items || '').split('\n')).filter(x => String(x).trim()); const n = items.length; if (!n) return;
    const vert = p.direction !== 'horizontal'; const size = num(p.size, 36); const act = num(p.active, 0); const col = env.color(p.color || 'accent');
    const cell = vert ? env.h / n : env.w / n; const mr = Math.min(size * .72, cell * .34);
    for (let i = 0; i < n; i++) {
      const app = env.reveal >= 1 ? 1 : clamp01((env.reveal * (n + 1.5) - i) / 1.5); if (app <= 0) continue; const e = ease('out', app);
      const cx = vert ? mr + 2 : cell * (i + .5), cy = vert ? cell * (i + .5) : mr + 2;
      const isAct = act > 0 && Math.abs(act - (i + 1)) < .5; const dim = act > 0 && p.dimInactive !== false && !isAct ? .38 : 1;
      if (p.connect !== false && i < n - 1 && env.reveal > 0) { const nx = vert ? cx : cell * (i + 1.5), ny = vert ? cell * (i + 1.5) : cy; const seg = env.reveal >= 1 ? 1 : clamp01((env.reveal * (n + 1.5) - i - 1) / 1.5);
        if (seg > 0) { ctx.strokeStyle = env.color('line'); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx + (vert ? 0 : mr * 1.2), cy + (vert ? mr * 1.2 : 0)); ctx.lineTo(lerp(cx + (vert ? 0 : mr * 1.2), nx - (vert ? 0 : mr * 1.2), seg), lerp(cy + (vert ? mr * 1.2 : 0), ny - (vert ? mr * 1.2 : 0), seg)); ctx.stroke(); } }
      ctx.save(); ctx.globalAlpha *= e * dim;
      if (p.marker !== 'none') {
        const r = mr * (p.marker === 'dot' ? .4 : 1) * (isAct ? 1.12 : 1);
        ctx.fillStyle = isAct || p.marker === 'dot' ? col : env.color(p.color || 'accent', .18); ctx.beginPath(); ctx.arc(cx, cy, r * ease('backOut', app), 0, Math.PI * 2); ctx.fill();
        if (p.marker === 'number') { ctx.fillStyle = isAct ? env.color('bg') : col; ctx.font = env.font(r * 1.05, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), cx, cy + r * .05); }
        if (p.marker === 'check') { ctx.strokeStyle = isAct ? env.color('bg') : col; ctx.lineWidth = r * .22; ctx.beginPath(); ctx.moveTo(cx - r * .42, cy); ctx.lineTo(cx - r * .1, cy + r * .32); ctx.lineTo(cx + r * .45, cy - r * .35); ctx.stroke(); }
      }
      const tx = vert ? mr * 2 + size * .6 : cell * i + cell * .08, ty = vert ? cell * i : mr * 2 + size * .5, tw = vert ? env.w - tx : cell * .84, th = vert ? cell : env.h - ty;
      const L = layoutText(ctx, String(items[i]), { size: size * (isAct ? 1.04 : 1), weight: isAct ? 700 : 500, fontFn: (s, w) => env.font(s, w), maxWidth: tw, maxHeight: th, autoFit: true, minSize: 9, lineHeight: 1.3 });
      ctx.translate(tx + (1 - e) * 24, ty);
      drawLayout(ctx, L, { boxW: tw, boxH: th, align: vert ? 'left' : 'center', valign: vert ? 'middle' : 'top', reveal: 1, color: env.color(p.textColor || 'text'), markA: col, markB: env.color('accent2'), muted: env.color('muted'), alpha: ctx.globalAlpha });
      ctx.restore();
    }
  } });
