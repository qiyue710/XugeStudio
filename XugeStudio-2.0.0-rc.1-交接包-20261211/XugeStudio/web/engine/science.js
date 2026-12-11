// 科学与机制类组件（含 1.0 旧版组件的忠实移植）：波形、轨道、粒子场、折射界面、关系网络、立体图形、数量图。
// unit：绝对尺寸倍率；旧工程迁移时为 1.2（旧画布 1600×900 → 新画布 1920×1080）。
import { register, num, clamp, clamp01, ease, lerp, parseColor, rgba, mixRGB } from './core.js';
import { layoutText, drawLayout } from './text.js';

// Python random.Random(seed) 的 MT19937 移植，保证旧工程的粒子与星点位置一致
export function pyRandom(seed) {
  const mt = new Uint32Array(624); let mti = 625;
  const init = s => { mt[0] = s >>> 0; for (mti = 1; mti < 624; mti++) { const p = mt[mti - 1] ^ (mt[mti - 1] >>> 30); mt[mti] = (((((p & 0xffff0000) >>> 16) * 1812433253) << 16) + (p & 0x0000ffff) * 1812433253 + mti) >>> 0; } };
  const key = []; let a = Math.abs(Math.floor(seed)); do { key.push(a % 4294967296 >>> 0); a = Math.floor(a / 4294967296); } while (a > 0);
  init(19650218); let i = 1, j = 0;
  for (let k = Math.max(624, key.length); k; k--) { const p = mt[i - 1] ^ (mt[i - 1] >>> 30); mt[i] = ((mt[i] ^ (((((p & 0xffff0000) >>> 16) * 1664525) << 16) + ((p & 0x0000ffff) * 1664525))) + key[j] + j) >>> 0; i++; j++; if (i >= 624) { mt[0] = mt[623]; i = 1; } if (j >= key.length) j = 0; }
  for (let k = 623; k; k--) { const p = mt[i - 1] ^ (mt[i - 1] >>> 30); mt[i] = ((mt[i] ^ (((((p & 0xffff0000) >>> 16) * 1566083941) << 16) + (p & 0x0000ffff) * 1566083941)) - i) >>> 0; i++; if (i >= 624) { mt[0] = mt[623]; i = 1; } }
  mt[0] = 0x80000000;
  const gen = () => { let y; if (mti >= 624) { for (let k = 0; k < 624; k++) { y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff); mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); } mti = 0; }
    y = mt[mti++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18; return y >>> 0; };
  return () => { const a = gen() >>> 5, b = gen() >>> 6; return (a * 67108864 + b) / 9007199254740992; };
}
const tintC = (a, b, u) => { const x = parseColor(a) || [255, 255, 255, 1], y = parseColor(b) || [0, 0, 0, 1]; const m = mixRGB(x, y, u); return rgba(m[0], m[1], m[2], 1); };
const withA = (c, a) => { const x = parseColor(c) || [255, 255, 255, 1]; return rgba(x[0], x[1], x[2], clamp01(a)); };
export function halo(ctx, x, y, r, c, a) { if (r <= 0 || a <= 0) return; const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(.01, r)); g.addColorStop(0, withA(c, a)); g.addColorStop(.36, withA(c, a * .42)); g.addColorStop(1, withA(c, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function strokePath(ctx, path, c, width, glow) { if (glow > 0) for (const [rad, a] of [[4, .045], [2.1, .12]]) { ctx.strokeStyle = withA(c, a * glow); ctx.lineWidth = width * rad + 2; ctx.stroke(path); } ctx.strokeStyle = c; ctx.lineWidth = width; ctx.stroke(path); }
const U = { key: 'unit', label: '尺寸倍率', type: 'number', min: .2, max: 5, default: 1, hidden: true };
const GLOW = { key: 'glow', label: '光晕', type: 'number', min: 0, max: 1, default: .24 };
const pal = env => ({ c0: env.color('bg'), c1: env.color('bg2'), c2: env.color('accent'), c3: env.color('accent2'), c4: env.color('text'), c5: env.color('muted') });

register({ type: 'wave', name: '波形曲线', category: '科学机制', icon: 'tb:wave-sine', size: [1100, 420], aliases: ['波形', '正弦波', '波动'],
  desc: '可调周期、振幅、相位、谐波与包络的波形，可叠加第二列波演示干涉与拍频。“时间周期”控制波的移动。',
  props: [{ key: 'cycles', label: '空间周期', type: 'number', min: .15, max: 40, default: 2.5 }, { key: 'gain', label: '振幅', type: 'number', min: 0, max: 1, default: .68 }, { key: 'speed', label: '时间周期', type: 'number', min: -30, max: 30, default: 1.8 },
    { key: 'harmonic', label: '二次谐波', type: 'number', min: 0, max: 1, default: .2 }, { key: 'phase', label: '相位（度）', type: 'number', min: -360, max: 360, default: 0 }, { key: 'stroke', label: '线宽', type: 'number', min: 1, max: 30, default: 4 },
    { key: 'envelope', label: '包络', type: 'choice', options: ['平直', '脉冲'], labels: ['平直', '脉冲'], default: '平直' }, { key: 'grid', label: '参考网格', type: 'bool', default: true },
    { key: 'color', label: '颜色', type: 'color', default: 'accent' }, { key: 'dot', label: '移动光点', type: 'bool', default: true },
    { key: 'second', label: '叠加第二列波', type: 'bool', default: false }, { key: 'cycles2', label: '第二列空间周期', type: 'number', min: .15, max: 40, default: 2.7 }, { key: 'speed2', label: '第二列时间周期', type: 'number', min: -30, max: 30, default: 1.8 }, { key: 'parts', label: '同时显示两列分量', type: 'bool', default: true }, GLOW, U],
  draw(ctx, p, env) {
    const w = env.w, h = env.h, mid = h / 2, u = env.u, P = pal(env), c = env.color(p.color || 'accent'), g = num(p.glow, .24), k = num(p.unit, 1);
    if (p.grid !== false) { ctx.lineWidth = 1; for (let j = 0; j < 9; j++) { ctx.strokeStyle = withA(P.c5, .12); ctx.beginPath(); ctx.moveTo(w * j / 8, h * .1); ctx.lineTo(w * j / 8, h * .9); ctx.stroke(); } for (let j = 0; j < 3; j++) { ctx.strokeStyle = withA(P.c5, j === 1 ? .18 : .1); ctx.beginPath(); ctx.moveTo(0, h * (j + 1) / 4); ctx.lineTo(w, h * (j + 1) / 4); ctx.stroke(); } }
    const H1 = num(p.harmonic, .2);
    const f1 = (x, cy, sp, ph) => { const a = 2 * Math.PI * (x * cy - u * sp) + ph * Math.PI / 180; const e = p.envelope === '脉冲' ? Math.exp(-(((x - (.18 + .64 * u)) / .2) ** 2)) : 1; return e * (Math.sin(a) + H1 * Math.sin(2 * a + .7)) / (1 + H1); };
    const gain = num(p.gain, .68), lim = Math.round(240 * env.reveal);
    const curve = (fn, amp) => { const pts = []; for (let i = 0; i <= lim; i++) { const x = i / 240; pts.push([x * w, mid - h * .45 * amp * fn(x)]); } return pts; };
    const two = !!p.second;
    const main = two ? x => (f1(x, num(p.cycles, 2.5), num(p.speed, 1.8), num(p.phase, 0)) + f1(x, num(p.cycles2, 2.7), num(p.speed2, 1.8), 0)) / 2 : x => f1(x, num(p.cycles, 2.5), num(p.speed, 1.8), num(p.phase, 0));
    if (two && p.parts !== false) for (const [cy, sp, ph, col] of [[num(p.cycles, 2.5), num(p.speed, 1.8), num(p.phase, 0), P.c5], [num(p.cycles2, 2.7), num(p.speed2, 1.8), 0, P.c3]]) { const pts = curve(x => f1(x, cy, sp, ph), gain * .5); if (pts.length < 2) continue; const pa = new Path2D(); pts.forEach(([x, y], i) => (i ? pa.lineTo(x, y) : pa.moveTo(x, y))); ctx.strokeStyle = withA(col, .45); ctx.lineWidth = Math.max(1, num(p.stroke, 4) * .5) * k; ctx.stroke(pa); }
    const pts = curve(main, gain); if (pts.length < 2) return;
    const path = new Path2D(); pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    const area = new Path2D(path); area.lineTo(pts[pts.length - 1][0], mid); area.lineTo(0, mid); area.closePath();
    const gr = ctx.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, withA(c, .24)); gr.addColorStop(.5, withA(c, .035)); gr.addColorStop(1, withA(c, .19)); ctx.fillStyle = gr; ctx.fill(area);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; strokePath(ctx, path, c, num(p.stroke, 4) * k, g);
    if (p.dot !== false && env.reveal >= 1) { const [x, y] = pts[Math.round((.2 + .65 * u) * 240)]; halo(ctx, x, y, 23 * k, c, .42 * g); ctx.fillStyle = P.c4; ctx.beginPath(); ctx.arc(x, y, 4.5 * k, 0, Math.PI * 2); ctx.fill(); }
  } });

register({ type: 'orbit', name: '轨道', category: '科学机制', icon: 'tb:planet', size: [760, 490], aliases: ['公转', '行星轨道', '卫星轨道'],
  desc: '中心体与多个轨道体的倾斜投影公转（行星、卫星、电子壳层示意）。轨道体为“名称, 半径比, 速度, 起始角”。',
  props: [{ key: 'bodies', label: '轨道体', type: 'table', columns: [{ key: 'name', label: '名称', type: 'text' }, { key: 'r', label: '半径比', type: 'number' }, { key: 'speed', label: '速度', type: 'number' }, { key: 'phase', label: '起始角', type: 'number' }], default: [['内圈', .54, 1.3, 0], ['外圈', .92, .72, 145]] },
    { key: 'tilt', label: '投影扁率', type: 'number', min: .12, max: 1, default: .42 }, { key: 'turns', label: '公转圈数', type: 'number', min: 0, max: 40, default: .65 }, { key: 'core', label: '中心体大小', type: 'number', min: .02, max: .5, default: .11 },
    { key: 'color', label: '颜色', type: 'color', default: 'accent' }, { key: 'labelSize', label: '标签字号', type: 'number', min: 6, max: 80, default: 17 }, GLOW, U],
  draw(ctx, p, env) {
    const w = env.w, h = env.h, P = pal(env), c = env.color(p.color || 'accent'), g = num(p.glow, .24), k = num(p.unit, 1), u = env.u;
    const cx = w / 2, cy = h / 2, tilt = num(p.tilt, .42), radius = Math.min(w * .45, h * .45 / Math.max(tilt, .35)); const front = [];
    (Array.isArray(p.bodies) ? p.bodies : []).forEach((b, i) => {
      const [name, r, speed, phase] = [String(b[0] ?? ''), num(+b[1], .5), num(+b[2], 1), num(+b[3], 0)]; const rx = radius * r, ry = rx * tilt; const cc = i % 2 === 0 ? c : P.c3;
      ctx.strokeStyle = withA(cc, .4); ctx.lineWidth = 1.8 * k; ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(.1, rx), Math.max(.1, ry), 0, 0, Math.PI * 2); ctx.stroke();
      const a = phase * Math.PI / 180 + u * num(p.turns, .65) * speed * Math.PI * 2;
      ctx.strokeStyle = withA(cc, .54); ctx.lineWidth = 3 * k; ctx.lineCap = 'round'; ctx.beginPath(); for (let q = 0; q < 55; q++) { const x = cx + rx * Math.cos(a - q * .014), y = cy + ry * Math.sin(a - q * .014); q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
      front.push([cy + ry * Math.sin(a), cx + rx * Math.cos(a), cc, name]);
    });
    const size = radius * num(p.core, .11) * 2;
    const blob = (x, y, r, cc) => { halo(ctx, x, y, r * 2.1, cc, g * .31); const gr = ctx.createRadialGradient(x - r * .29, y - r * .4, 0, x - r * .29, y - r * .4, r * 1.7); gr.addColorStop(0, tintC(cc, '#fff9e0', .9)); gr.addColorStop(.35, cc); gr.addColorStop(1, tintC(cc, P.c0, .88)); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
    const sorted = front.slice().sort((a, b) => a[0] - b[0]);
    for (const [y, x, cc] of sorted) if (y < cy) blob(x, y, Math.max(5, size * .18), cc);
    blob(cx, cy, Math.max(5, size * .52), P.c3);
    for (const [y, x, cc, name] of sorted) { if (y >= cy) blob(x, y, Math.max(5, size * .18), cc); if (name) { ctx.fillStyle = P.c4; ctx.font = env.font(num(p.labelSize, 17) * k, 400); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, x, y + size * .22 + 2 * k + 15 * k); } }
  } });

register({ type: 'particles', name: '粒子场', category: '科学机制', icon: 'tb:grain', size: [1320, 620], aliases: ['粒子', '微粒', '气流'],
  desc: '朝一个方向漂移的粒子群，可表现气流、电流、分子运动、氛围尘埃。',
  props: [{ key: 'count', label: '粒子数', type: 'int', min: 1, max: 2000, default: 64 }, { key: 'speed', label: '漂移速度', type: 'number', min: 0, max: 40, default: 1 }, { key: 'angle', label: '流向角度', type: 'number', min: -180, max: 180, default: -20 },
    { key: 'seed', label: '随机种子', type: 'int', min: 0, max: 99999, default: 7 }, { key: 'streak', label: '尾迹长度', type: 'number', min: 0, max: 6, default: .6 }, { key: 'size', label: '粒子大小倍数', type: 'number', min: .1, max: 10, default: 1 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, GLOW, U],
  draw(ctx, p, env) {
    const w = env.w, h = env.h, c = env.color(p.color || 'accent'), g = num(p.glow, .24), k = num(p.unit, 1) * num(p.size, 1);
    const key = num(p.seed, 7) + ':' + num(p.count, 64); let pts = this._c.get(key);
    if (!pts) { const r = pyRandom(num(p.seed, 7)); pts = []; for (let i = 0; i < clamp(Math.round(num(p.count, 64)), 1, 2000); i++) pts.push([r(), r(), .2 + .8 * r(), r()]); this._c.set(key, pts); }
    const a = num(p.angle, -20) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), sp = num(p.speed, 1), t = env.t, st = num(p.streak, .6);
    const vis = env.reveal >= 1 ? pts.length : Math.floor(pts.length * env.reveal);
    for (let i = 0; i < vis; i++) { const [x0, y0, z, kk] = pts[i];
      const x = (((x0 + dx * sp * t * .059 * z) % 1) + 1) % 1 * w, y = (((y0 + dy * sp * t * .085 * z) % 1) + 1) % 1 * h; const alpha = .18 + .65 * z, r = (1 + 2.1 * z) * k;
      if (kk > .83 && g) halo(ctx, x, y, r * 6, c, .25 * g);
      if (st) { ctx.strokeStyle = withA(c, .25 * z); ctx.lineWidth = r * .7; ctx.beginPath(); ctx.moveTo(x - dx * 15 * z * st * k, y - dy * 15 * z * st * k); ctx.lineTo(x, y); ctx.stroke(); }
      ctx.fillStyle = withA(c, alpha); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  }, _c: new Map() });

register({ type: 'optics', name: '折射界面', category: '科学机制', icon: 'tb:prism-light', size: [900, 510], aliases: ['折射', '光的折射', '全反射'],
  desc: '光线在两种介质界面的入射、反射、折射与全反射，按斯涅尔定律实时计算，入射角从初始角变到结束角。',
  props: [{ key: 'n1', label: '入射折射率', type: 'number', min: .1, max: 5, default: 1.5 }, { key: 'n2', label: '出射折射率', type: 'number', min: .1, max: 5, default: 1 }, { key: 'a0', label: '初始角', type: 'number', min: 0, max: 89, default: 24 }, { key: 'a1', label: '结束角', type: 'number', min: 0, max: 89, default: 58 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, GLOW, U],
  draw(ctx, p, env) {
    const w = env.w, h = env.h, P = pal(env), c = env.color(p.color || 'accent'), g = num(p.glow, .24), k = num(p.unit, 1);
    const cx = w * .5, cy = h * .49, a = lerp(num(p.a0, 24), num(p.a1, 58), ease('smooth', env.u)), rad = a * Math.PI / 180; const ratio = num(p.n1, 1.5) * Math.sin(rad) / num(p.n2, 1); const r = Math.min(w * .37, h * .405);
    const gr = ctx.createLinearGradient(0, cy, 0, h); gr.addColorStop(0, withA(c, .23)); gr.addColorStop(1, withA(c, .03)); ctx.fillStyle = gr; ctx.fillRect(0, cy, w, h - cy);
    ctx.strokeStyle = withA(c, .61); ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();
    ctx.strokeStyle = withA(P.c5, .42); ctx.lineWidth = 1.5 * k; for (let j = 0; j < 14; j++) { ctx.beginPath(); ctx.moveTo(cx, h * .07 + j * h * .064); ctx.lineTo(cx, h * .07 + j * h * .064 + h * .027); ctx.stroke(); }
    const ray = (ang, xd, yd, col) => { const e = [cx + xd * r * Math.sin(ang), cy + yd * r * Math.cos(ang)]; const pa = new Path2D(); pa.moveTo(cx, cy); pa.lineTo(e[0], e[1]); ctx.lineCap = 'round'; strokePath(ctx, pa, col, 4 * k, g); halo(ctx, cx + (e[0] - cx) * .63, cy + (e[1] - cy) * .63, 10 * k, col, .5 * g); };
    ray(rad, -1, 1, P.c3);
    if (Math.abs(num(p.n1, 1.5) - num(p.n2, 1)) > 1e-7) ray(rad, 1, 1, tintC(P.c3, P.c0, .35));
    if (ratio <= 1) ray(Math.asin(Math.max(-1, ratio)), 1, -1, c);
    halo(ctx, cx, cy, 24 * k, P.c4, .4 * g); ctx.fillStyle = P.c4; ctx.beginPath(); ctx.arc(cx, cy, 4 * k, 0, Math.PI * 2); ctx.fill();
    const lab = (x, y, ww, hh, s, size, col, bold, align) => { ctx.fillStyle = col; ctx.font = env.font(size * k, bold ? 700 : 400); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, align === 'right' ? x + ww : x, y + hh / 2); };
    lab(8 * k, 4 * k, w * .42, 35 * k, `n₂  ${num(p.n2, 1).toFixed(2)}`, 20, P.c5); lab(8 * k, h - 39 * k, w * .42, 35 * k, `n₁  ${num(p.n1, 1.5).toFixed(2)}`, 20, P.c5);
    lab(w * .5, h - 40 * k, w * .49, 36 * k, (ratio > 1 ? '全反射' : '入射') + `  ${a.toFixed(1)}°`, 21, P.c4, true, 'right');
  } });

// 关系网络：自动分层（含环的强连通分量合并）
function graphPos(nodes, edges) {
  const adj = new Map(nodes.map(n => [n, []])); for (const [a, b] of edges) if (adj.has(a)) adj.get(a).push(b);
  const index = new Map(), low = new Map(), stack = [], active = new Set(), groups = [];
  const visit = v => { index.set(v, index.size); low.set(v, index.get(v)); stack.push(v); active.add(v);
    for (const z of adj.get(v) || []) { if (!index.has(z)) { visit(z); low.set(v, Math.min(low.get(v), low.get(z))); } else if (active.has(z)) low.set(v, Math.min(low.get(v), index.get(z))); }
    if (low.get(v) === index.get(v)) { const comp = []; for (;;) { const z = stack.pop(); active.delete(z); comp.push(z); if (z === v) break; } groups.push(comp); } };
  for (const n of nodes) if (!index.has(n)) visit(n);
  const gi = new Map(); groups.forEach((g, i) => g.forEach(n => gi.set(n, i))); const ranks = groups.map(() => 0);
  for (let it = 0; it < groups.length; it++) for (const [a, b] of edges) { if (gi.has(a) && gi.has(b) && gi.get(a) !== gi.get(b)) ranks[gi.get(b)] = Math.max(ranks[gi.get(b)], ranks[gi.get(a)] + 1); }
  const by = new Map(); for (const n of nodes) { const r = ranks[gi.get(n)]; if (!by.has(r)) by.set(r, []); by.get(r).push(n); }
  const keys = [...by.keys()].sort((a, b) => a - b); const pos = new Map();
  keys.forEach((r, i) => { const grp = by.get(r); grp.forEach((n, j) => pos.set(n, [(i + .5) / keys.length, (j + 1) / (grp.length + 1)])); });
  return pos;
}
register({ type: 'graph', name: '关系网络', category: '科学机制', icon: 'tb:affiliate', size: [1060, 450], aliases: ['网络图', '流程网络', '节点图'],
  desc: '节点与有向连线，自动分层排布；连线按“阶段”依次点亮并有光点流动。适合流程、依赖、网络拓扑。',
  props: [{ key: 'nodes', label: '节点（标识, 标签）', type: 'table', columns: [{ key: 'id', label: '标识', type: 'text' }, { key: 'label', label: '标签', type: 'text' }], default: [['a', '输入'], ['b', '处理'], ['c', '输出']] },
    { key: 'edges', label: '连线（起点, 终点, 阶段）', type: 'table', columns: [{ key: 'a', label: '起点', type: 'text' }, { key: 'b', label: '终点', type: 'text' }, { key: 'stage', label: '阶段', type: 'number' }], default: [['a', 'b', 1], ['b', 'c', 2]] },
    { key: 'layout', label: '排列方向', type: 'choice', options: ['横向', '纵向'], labels: ['横向', '纵向'], default: '横向' }, { key: 'radius', label: '节点大小', type: 'number', min: .3, max: 3, default: 1 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, GLOW, U],
  draw(ctx, p, env) {
    const w = env.w, h = env.h, P = pal(env), c = env.color(p.color || 'accent'), g = num(p.glow, .24), k = num(p.unit, 1), u = env.u * env.reveal, t = env.t;
    const nodes = (p.nodes || []).filter(Array.isArray).map(n => [String(n[0]), String(n[1] ?? '')]); const ids = nodes.map(n => n[0]);
    const edges = (p.edges || []).filter(e => Array.isArray(e) && ids.includes(String(e[0])) && ids.includes(String(e[1]))).map(e => [String(e[0]), String(e[1]), num(+e[2], 1)]);
    const pos = graphPos(ids, edges); const vert = p.layout === '纵向'; const pt = new Map(); for (const [n, [x, y]] of pos) pt.set(n, vert ? [y * w, x * h] : [x * w, y * h]);
    const stages = Math.max(1, ...edges.map(e => e[2])); const c2 = P.c3;
    const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [a, b, stage] of edges) {
      const [x, y] = pt.get(a), [x2, y2] = pt.get(b); let d;
      if (a === b) d = `M${x} ${y}C${x + 75 * k} ${y - 85 * k} ${x - 75 * k} ${y - 85 * k} ${x} ${y}`; else if (vert) d = `M${x} ${y}C${x} ${(y + y2) / 2} ${x2} ${(y + y2) / 2} ${x2} ${y2}`; else d = `M${x} ${y}C${(x + x2) / 2} ${y} ${(x + x2) / 2} ${y2} ${x2} ${y2}`;
      const pa = new Path2D(d); probe.setAttribute('d', d); const L = probe.getTotalLength();
      ctx.lineCap = 'round'; strokePath(ctx, pa, withA(P.c5, .38), 2 * k, 0);
      const prog = clamp01(u * (stages + 1) - stage + 1);
      if (prog > 0) { ctx.save(); ctx.setLineDash([L * prog, L * 2]); strokePath(ctx, pa, withA(c, .85), 3 * k, 1.5 * g); ctx.restore();
        const q = probe.getPointAtLength(L * (prog >= 1 ? ((prog * .72 + t * .35) % 1) : prog)); halo(ctx, q.x, q.y, 12 * k, c2, .8 * g); ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(q.x, q.y, 3.4 * k, 0, Math.PI * 2); ctx.fill(); }
      const tip = probe.getPointAtLength(L * .67), bef = probe.getPointAtLength(L * .65); const ang = Math.atan2(tip.y - bef.y, tip.x - bef.x);
      ctx.strokeStyle = withA(c, .78); ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(tip.x - 9 * k * Math.cos(ang - .46), tip.y - 9 * k * Math.sin(ang - .46)); ctx.lineTo(tip.x, tip.y); ctx.lineTo(tip.x - 9 * k * Math.cos(ang + .46), tip.y - 9 * k * Math.sin(ang + .46)); ctx.stroke();
    }
    nodes.forEach(([key, txt], i) => {
      const [x, y] = pt.get(key); const r = Math.min(26 * k, Math.max(10 * k, h * .075)) * num(p.radius, 1); const cc = i % 3 !== 1 ? c : c2;
      halo(ctx, x, y, r * 2.1, cc, .42 * g); const gr = ctx.createRadialGradient(x - r * .36, y - r * .4, 0, x - r * .36, y - r * .4, r * 1.7); gr.addColorStop(0, tintC(cc, '#faffed', .5)); gr.addColorStop(.33, cc); gr.addColorStop(1, tintC(cc, P.c0, .84));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = withA(cc, .76); ctx.lineWidth = 1.7 * k; ctx.stroke();
      const fs = Math.min(28 * k, Math.max(14 * k, h * .085)); ctx.fillStyle = P.c4; ctx.font = env.font(fs, 700); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const maxw = w / Math.max(4, nodes.length); let s = fs; while (s > 8 && (ctx.font = env.font(s, 700), ctx.measureText(txt).width > maxw)) s *= .92; ctx.fillText(txt, x, y + r + 5 * k + Math.min(50 * k, h * .16) / 2);
    });
  } });

register({ type: 'orb', name: '立体图形', category: '科学机制', icon: 'tb:sphere', size: [240, 240], aliases: ['球体', '立体', '几何体'],
  desc: '带受光方向的立体感图形（球、圆环、圆盘、六边形、圆角板、菱形、矩形），可选釉面、拉丝金属、哑光、发光、纯色质感。',
  props: [{ key: 'geometry', label: '形态', type: 'choice', options: ['球体', '圆环', '圆盘', '六边形', '圆角板', '菱形', '矩形'], labels: ['球体', '圆环', '圆盘', '六边形', '圆角板', '菱形', '矩形'], default: '球体' },
    { key: 'material', label: '表面', type: 'choice', options: ['釉面', '拉丝金属', '哑光', '发光', '纯色'], labels: ['釉面', '拉丝金属', '哑光', '发光', '纯色'], default: '釉面' },
    { key: 'light', label: '主光方向', type: 'number', min: -180, max: 180, default: -42 }, { key: 'detail', label: '纹理强度', type: 'number', min: 0, max: 1, default: .5 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, GLOW],
  shapePath(p, w, h) { return `M0 0H${w}V${h}H0Z`; },
  draw(ctx, p, env) {
    const c = env.color(p.color || 'accent'), g = num(p.glow, .24), angle = num(p.light, -42), detail = num(p.detail, .5), m = p.material || '釉面', geo = p.geometry || '球体';
    ctx.save(); ctx.scale(env.w / 300, env.h / 300); const cx = 150, cy = 150, r = 130; const az = angle * Math.PI / 180, lx = 150 + Math.cos(az) * 53, ly = 113 + Math.sin(az) * 52;
    let palS = [[0, tintC(c, '#fff9df', .89)], [.16, tintC(c, '#f7ffe7', .56)], [.43, c], [.8, tintC(c, '#0b1822', .71)], [1, tintC(c, '#0b111c', .89)]];
    if (m === '拉丝金属') palS = [[0, '#fff8df'], [.18, tintC(c, '#e3eced', .7)], [.37, tintC(c, '#263f45', .42)], [.55, tintC(c, '#e9d7b0', .75)], [.82, tintC(c, '#2b383d', .78)], [1, tintC(c, '#d0d7cf', .43)]];
    if (m === '哑光') palS = [[0, tintC(c, '#f7efdd', .25)], [.6, c], [1, tintC(c, '#182b33', .62)]];
    if (m === '发光') palS = [[0, '#fffadd'], [.34, tintC(c, '#fff7ce', .52)], [.72, c], [1, tintC(c, '#152336', .38)]];
    if (g) halo(ctx, cx, cy, 152, c, .18 * g);
    const shape = new Path2D();
    if (geo === '球体' || geo === '圆盘' || geo === '圆环') { shape.arc(cx, cy, r, 0, Math.PI * 2); if (geo === '圆环') { shape.moveTo(cx + r * .69, cy); shape.arc(cx, cy, r * .69, 0, Math.PI * 2, true); } }
    else if (geo === '矩形') shape.rect(0, 0, 300, 300); else if (geo === '圆角板') shape.roundRect(10, 26, 280, 248, 24);
    else { const sides = geo === '菱形' ? 4 : 6; for (let i = 0; i < sides; i++) { const a = -Math.PI / 2 + 2 * Math.PI * i / sides; i ? shape.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)) : shape.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } shape.closePath(); }
    if (m === '纯色') { ctx.fillStyle = c; ctx.fill(shape, 'evenodd'); ctx.restore(); return; }
    let gr; if (geo === '球体') { gr = ctx.createRadialGradient(lx, ly, 0, lx, ly, 210); } else gr = ctx.createLinearGradient(25, 5, 245, 298);
    for (const [at, col] of palS) gr.addColorStop(at, col); ctx.fillStyle = gr; ctx.fill(shape, 'evenodd');
    ctx.save(); ctx.clip(shape, 'evenodd');
    if (geo === '球体' && (m === '釉面' || m === '拉丝金属')) { ctx.translate(lx - 12, ly - 11); ctx.rotate(angle * .48 * Math.PI / 180); ctx.fillStyle = withA('#fffee9', .24 * detail); ctx.beginPath(); ctx.ellipse(0, 0, 36, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = withA('#fffbe3', .35 * detail); ctx.beginPath(); ctx.ellipse(0, -10, 22, 3, 0, 0, Math.PI * 2); ctx.fill(); }
    else if (m === '拉丝金属') { ctx.strokeStyle = withA('#ecf4e9', .05 * detail); ctx.lineWidth = .9; for (let i = 0; i < 300; i += 3) { ctx.beginPath(); ctx.moveTo(-10, i); ctx.lineTo(310, i + 14); ctx.stroke(); } }
    ctx.restore(); ctx.strokeStyle = withA('#e8f8e8', .25); ctx.lineWidth = 1.6; ctx.stroke(shape); ctx.restore();
  } });

// 旧版“数量图”原样移植（新工程建议使用“柱状图”）
register({ type: 'bars', name: '数量图（旧版样式）', category: '数据图表', icon: 'tb:chart-bar-off', size: [850, 400], aliases: ['数量图'],
  desc: '1.0 版的横向数量图，保留用于旧工程。',
  props: [{ key: 'values', label: '名称与数值', type: 'table', columns: [{ key: 'n', label: '名称', type: 'text' }, { key: 'v', label: '数值', type: 'number' }], default: [['甲', 72], ['乙', 48], ['丙', 31]] }, { key: 'unit', label: '单位', type: 'text', default: '' }, { key: 'cap', label: '固定量程（0 自动）', type: 'number', min: 0, max: 1e12, default: 0 }, { key: 'color', label: '颜色', type: 'color', default: 'accent' }, GLOW, { ...U, key: 'sizeK' }],
  draw(ctx, p, env) {
    const w = env.w, h = env.h, P = pal(env), c = env.color(p.color || 'accent'), k = num(p.sizeK, 1), u = env.u;
    const rowsV = (p.values || []).filter(Array.isArray).map(r => [String(r[0] ?? ''), num(+r[1], 0)]); const cap = Math.max(1e-8, num(p.cap, 0), ...rowsV.map(r => r[1]));
    const rh = h / Math.max(1, rowsV.length), x0 = w * .27, gutter = w * .21, avail = w - x0 - gutter;
    ctx.strokeStyle = withA(P.c5, .14); ctx.lineWidth = 1; for (let j = 0; j < 5; j++) { const x = x0 + avail * j / 4; ctx.beginPath(); ctx.moveTo(x, h * .02); ctx.lineTo(x, h * .97); ctx.stroke(); }
    const label = (x, y, ww, hh, s, size, col, bold, align) => { let sz = size; ctx.font = env.font(sz, bold ? 700 : 400); while (sz > 8 && ctx.measureText(s).width > ww) { sz *= .92; ctx.font = env.font(sz, bold ? 700 : 400); } ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, align === 'right' ? x + ww : x, y + hh / 2); };
    rowsV.forEach(([name, value], i) => {
      const y = (i + .5) * rh, prog = ease('out', u * 1.8 - i * .045) * env.reveal, length = avail * value / cap * prog, barh = Math.min(31 * k, rh * .29), cc = i % 2 === 0 ? c : P.c3;
      label(0, y - rh * .36, x0 - 19 * k, rh * .72, name, Math.min(27 * k, rh * .38), P.c4, false, 'right');
      const gr = ctx.createLinearGradient(x0, 0, x0 + Math.max(1, length), 0); gr.addColorStop(0, tintC(cc, P.c0, .5)); gr.addColorStop(1, cc); ctx.fillStyle = gr; ctx.beginPath(); ctx.roundRect(x0, y - barh / 2, Math.max(0, length), barh, barh * .19); ctx.fill();
      if (length > 2) { ctx.strokeStyle = withA(P.c4, .65); ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(x0 + length, y - barh / 2); ctx.lineTo(x0 + length, y + barh / 2); ctx.stroke(); }
      const v = value * prog; const txt = (value === Math.round(value) ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })) + (p.unit || '');
      label(x0 + length + 11 * k, y - rh * .38, gutter - 13 * k, rh * .76, txt, Math.min(23 * k, rh * .34), cc, true, 'left');
    });
  } });
