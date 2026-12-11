// 数据图表：柱状图、折线图、饼图/环形图、时间轴、数轴、表格、函数曲线（安全表达式）。
import { register, num, clamp, clamp01, ease, lerp } from './core.js';
import { roundRectPath } from './render.js';
import { layoutText, drawLayout } from './text.js';

const PALETTE_SEQ = ['accent', 'accent2', 'accent3', 'good', 'warn', 'bad'];
const fmt = (v, d = 0, unit = '') => { const s = Math.abs(v) >= 1e4 ? Number(v.toFixed(d)).toLocaleString('zh-CN', { maximumFractionDigits: d }) : v.toFixed(d); return s + (unit || ''); };
function niceMax(v) { if (v <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))); const m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e; }
const rows = v => (Array.isArray(v) ? v.filter(r => Array.isArray(r)) : []);
const TEXT = (ctx, env, s, x, y, size, color, align = 'center', weight = 500, base = 'middle') => { ctx.fillStyle = color; ctx.font = env.font(size, weight); ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(String(s), x, y); };

register({ type: 'barChart', name: '柱状图', category: '数据图表', icon: 'tb:chart-bar', size: [900, 520], aliases: ['条形图', '柱形图', '数量图表'],
  desc: '柱状/条形图。数据为“名称, 数值, 颜色(可选)”表格。出场时柱子依次生长、数值滚动；“高亮第几项”可打关键帧做强调。',
  props: [{ key: 'data', label: '数据', type: 'table', columns: [{ key: 'label', label: '名称', type: 'text' }, { key: 'value', label: '数值', type: 'number' }, { key: 'color', label: '颜色(可选)', type: 'color' }], default: [['甲', 72], ['乙', 48], ['丙', 31]] },
    { key: 'orientation', label: '方向', type: 'choice', options: ['vertical', 'horizontal'], labels: ['竖向柱', '横向条'], default: 'vertical' },
    { key: 'max', label: '固定最大值（0 自动）', type: 'number', min: 0, max: 1e15, default: 0 }, { key: 'unit', label: '单位', type: 'text', default: '' }, { key: 'decimals', label: '小数位', type: 'int', min: 0, max: 6, default: 0 },
    { key: 'colorMode', label: '配色', type: 'choice', options: ['single', 'palette'], labels: ['统一主色', '依次换色'], default: 'single' }, { key: 'color', label: '主色', type: 'color', default: 'accent' },
    { key: 'highlight', label: '高亮第几项（0 无）', type: 'number', min: 0, max: 100, default: 0 }, { key: 'highlightColor', label: '高亮色', type: 'color', default: 'accent2' },
    { key: 'showValues', label: '显示数值', type: 'bool', default: true }, { key: 'grid', label: '网格线', type: 'bool', default: true }, { key: 'labelSize', label: '标签字号', type: 'number', min: 8, max: 100, default: 26 }, { key: 'radius', label: '柱子圆角', type: 'number', min: 0, max: 60, default: 8 }, { key: 'barWidth', label: '柱宽比例', type: 'number', min: .1, max: 1, default: .62 }],
  draw(ctx, p, env) {
    const data = rows(p.data).map(r => [String(r[0] ?? ''), num(+r[1], 0), r[2]]); if (!data.length) return;
    const vert = p.orientation !== 'horizontal'; const ls = num(p.labelSize, 26); const max = num(p.max, 0) > 0 ? num(p.max, 0) : niceMax(Math.max(...data.map(d => d[1]), 0) * 1.08);
    const padL = vert ? ls * 1.2 : Math.max(...data.map(d => { ctx.font = env.font(ls, 500); return ctx.measureText(d[0]).width; })) + ls * .8;
    const padB = vert ? ls * 2 : ls * .5, padT = vert ? ls * 1.6 : ls * .5, padR = vert ? ls : ls * 4;
    const X0 = padL, Y0 = padT, PW = env.w - padL - padR, PH = env.h - padT - padB;
    if (p.grid !== false) { ctx.strokeStyle = env.color('line', .7); ctx.lineWidth = 1; for (let j = 0; j <= 4; j++) { ctx.beginPath(); if (vert) { const y = Y0 + PH * (1 - j / 4); ctx.moveTo(X0, y); ctx.lineTo(X0 + PW, y); } else { const x = X0 + PW * j / 4; ctx.moveTo(x, Y0); ctx.lineTo(x, Y0 + PH); } ctx.stroke(); } }
    const n = data.length, slot = (vert ? PW : PH) / n, bw = slot * clamp(num(p.barWidth, .62), .1, 1); const hl = Math.round(num(p.highlight, 0));
    data.forEach(([lab, val, c], i) => {
      const prog = env.reveal >= 1 ? 1 : ease('out', clamp01((env.reveal * (1 + n * .18) - i * .18)));
      const v = val * prog; const len = (vert ? PH : PW) * clamp01(v / max);
      let color = c || (p.colorMode === 'palette' ? PALETTE_SEQ[i % PALETTE_SEQ.length] : p.color || 'accent'); let a = 1;
      if (hl > 0) { if (i + 1 === hl) color = p.highlightColor || 'accent2'; else a = .38; }
      const g = vert ? ctx.createLinearGradient(0, Y0 + PH - len, 0, Y0 + PH) : ctx.createLinearGradient(X0, 0, X0 + len, 0);
      g.addColorStop(vert ? 0 : 1, env.color(color, a)); g.addColorStop(vert ? 1 : 0, env.color(color, a * .62)); ctx.fillStyle = g;
      const r = Math.min(num(p.radius, 8), bw / 2, len / 2);
      if (len > .5) { if (vert) { ctx.beginPath(); ctx.roundRect(X0 + slot * i + (slot - bw) / 2, Y0 + PH - len, bw, len, [r, r, 0, 0]); ctx.fill(); } else { ctx.beginPath(); ctx.roundRect(X0, Y0 + slot * i + (slot - bw) / 2, len, bw, [0, r, r, 0]); ctx.fill(); } }
      const lc = env.color('muted', hl > 0 && i + 1 !== hl ? .6 : 1);
      if (vert) TEXT(ctx, env, lab, X0 + slot * (i + .5), Y0 + PH + ls * .95, ls, lc); else TEXT(ctx, env, lab, X0 - ls * .4, Y0 + slot * (i + .5), ls, lc, 'right');
      if (p.showValues !== false && prog > .02) { const vs = fmt(v, num(p.decimals, 0), p.unit); const vc = env.color(color, Math.max(a, .7));
        if (vert) TEXT(ctx, env, vs, X0 + slot * (i + .5), Y0 + PH - len - ls * .7, ls * 1.05, vc, 'center', 700); else TEXT(ctx, env, vs, X0 + len + ls * .4, Y0 + slot * (i + .5), ls * 1.05, vc, 'left', 700); }
    });
    ctx.strokeStyle = env.color('muted', .8); ctx.lineWidth = 2; ctx.beginPath(); if (vert) { ctx.moveTo(X0, Y0 + PH); ctx.lineTo(X0 + PW, Y0 + PH); } else { ctx.moveTo(X0, Y0); ctx.lineTo(X0, Y0 + PH); } ctx.stroke();
  } });

register({ type: 'lineChart', name: '折线图', category: '数据图表', icon: 'tb:chart-line', size: [1000, 520], aliases: ['趋势图', '曲线图'],
  desc: '折线/面积图，可多条系列。数据每行为“横轴标签, 系列1数值, 系列2数值…”。出场时从左到右描出。',
  props: [{ key: 'data', label: '数据（标签, 数值…）', type: 'table', columns: [{ key: 'x', label: '横轴', type: 'text' }, { key: 'v1', label: '系列1', type: 'number' }, { key: 'v2', label: '系列2', type: 'number' }], default: [['1月', 12, 8], ['2月', 18, 11], ['3月', 15, 16], ['4月', 26, 19], ['5月', 31, 22]] },
    { key: 'names', label: '系列名称（每行一个）', type: 'lines', default: ['系列一', '系列二'] }, { key: 'min', label: '纵轴最小值', type: 'number', min: -1e15, max: 1e15, default: 0 }, { key: 'max', label: '纵轴最大值（0 自动）', type: 'number', min: 0, max: 1e15, default: 0 },
    { key: 'unit', label: '单位', type: 'text', default: '' }, { key: 'smooth', label: '平滑', type: 'bool', default: true }, { key: 'area', label: '面积填充', type: 'bool', default: true }, { key: 'points', label: '数据点', type: 'bool', default: true },
    { key: 'endLabel', label: '末端数值', type: 'bool', default: true }, { key: 'legend', label: '图例', type: 'bool', default: true }, { key: 'labelSize', label: '标签字号', type: 'number', min: 8, max: 80, default: 24 }, { key: 'width', label: '线宽', type: 'number', min: 1, max: 20, default: 5 }],
  draw(ctx, p, env) {
    const data = rows(p.data); if (data.length < 2) return; const ns = Math.max(1, ...data.map(r => r.length - 1)); const ls = num(p.labelSize, 24);
    const vals = data.flatMap(r => r.slice(1).map(Number).filter(Number.isFinite)); const lo = num(p.min, 0); const hi = num(p.max, 0) > lo ? num(p.max, 0) : niceMax(Math.max(...vals, lo + 1) * 1.08);
    const X0 = ls * 3, Y0 = ls * (p.legend !== false ? 2.4 : 1), PW = env.w - X0 - ls * (p.endLabel !== false ? 4 : 1.2), PH = env.h - Y0 - ls * 2;
    ctx.strokeStyle = env.color('line', .7); ctx.lineWidth = 1;
    for (let j = 0; j <= 4; j++) { const y = Y0 + PH * (1 - j / 4); ctx.beginPath(); ctx.moveTo(X0, y); ctx.lineTo(X0 + PW, y); ctx.stroke(); TEXT(ctx, env, fmt(lerp(lo, hi, j / 4), hi - lo < 10 ? 1 : 0), X0 - ls * .4, y, ls * .85, env.color('muted'), 'right', 400); }
    const xs = i => X0 + PW * i / (data.length - 1), ys = v => Y0 + PH * (1 - clamp01((v - lo) / (hi - lo)));
    const step = Math.ceil(data.length / 10); data.forEach((r, i) => { if (i % step === 0 || i === data.length - 1) TEXT(ctx, env, r[0], xs(i), Y0 + PH + ls * .95, ls * .9, env.color('muted'), 'center', 400); });
    const clipX = X0 + PW * env.reveal;
    for (let s = 0; s < ns; s++) {
      const pts = data.map((r, i) => [xs(i), ys(num(+r[s + 1], NaN))]).filter(q => Number.isFinite(q[1])); if (pts.length < 2) continue;
      const col = PALETTE_SEQ[s % PALETTE_SEQ.length];
      const path = new Path2D(); path.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) { if (p.smooth !== false) { const a = pts[i - 1], b = pts[i], mx = (a[0] + b[0]) / 2; path.bezierCurveTo(mx, a[1], mx, b[1], b[0], b[1]); } else path.lineTo(pts[i][0], pts[i][1]); }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, clipX + 2, env.h); ctx.clip();
      if (p.area !== false) { const ap = new Path2D(path); ap.lineTo(pts[pts.length - 1][0], Y0 + PH); ap.lineTo(pts[0][0], Y0 + PH); ap.closePath(); const g = ctx.createLinearGradient(0, Y0, 0, Y0 + PH); g.addColorStop(0, env.color(col, .32)); g.addColorStop(1, env.color(col, 0)); ctx.fillStyle = g; ctx.fill(ap); }
      ctx.strokeStyle = env.color(col); ctx.lineWidth = num(p.width, 5); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(path);
      if (p.points !== false) for (const q of pts) { if (q[0] > clipX) continue; ctx.fillStyle = env.color('bg'); ctx.beginPath(); ctx.arc(q[0], q[1], num(p.width, 5) * 1.3, 0, 7); ctx.fill(); ctx.strokeStyle = env.color(col); ctx.lineWidth = num(p.width, 5) * .7; ctx.stroke(); }
      ctx.restore();
      if (p.endLabel !== false && env.reveal > .97) { const q = pts[pts.length - 1]; const raw = data[data.length - 1][s + 1]; TEXT(ctx, env, fmt(+raw, Number.isInteger(+raw) ? 0 : 1, p.unit), q[0] + ls * .5, q[1], ls * 1.05, env.color(col), 'left', 700); }
    }
    if (p.legend !== false) { const names = Array.isArray(p.names) ? p.names : String(p.names || '').split('\n'); let x = X0; for (let s = 0; s < ns; s++) { const col = env.color(PALETTE_SEQ[s % PALETTE_SEQ.length]); ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, ls * .5, ls * 1.2, ls * .42, ls * .2); ctx.fill(); const nm = names[s] || '系列' + (s + 1); TEXT(ctx, env, nm, x + ls * 1.5, ls * .72, ls * .9, env.color('text'), 'left', 500); ctx.font = env.font(ls * .9, 500); x += ls * 2.4 + ctx.measureText(nm).width; } }
  } });

register({ type: 'pieChart', name: '饼图/环形图', category: '数据图表', icon: 'tb:chart-pie', size: [620, 520], aliases: ['饼图', '环形图', '占比图'],
  desc: '占比图。数据为“名称, 数值, 颜色(可选)”。出场时扇区依次扫出；可高亮某一项并外移。',
  props: [{ key: 'data', label: '数据', type: 'table', columns: [{ key: 'label', label: '名称', type: 'text' }, { key: 'value', label: '数值', type: 'number' }, { key: 'color', label: '颜色(可选)', type: 'color' }], default: [['长间隔', 80], ['短间隔', 20]] },
    { key: 'donut', label: '中空比例', type: 'number', min: 0, max: .92, default: .58 }, { key: 'start', label: '起始角', type: 'number', min: -360, max: 360, default: -90 },
    { key: 'labels', label: '标签', type: 'choice', options: ['outside', 'legend', 'none'], labels: ['外侧标注', '右侧图例', '无'], default: 'outside' }, { key: 'percent', label: '显示百分比', type: 'bool', default: true },
    { key: 'highlight', label: '高亮第几项（0 无）', type: 'number', min: 0, max: 100, default: 0 }, { key: 'center', label: '中心文字', type: 'text', default: '' }, { key: 'labelSize', label: '标签字号', type: 'number', min: 8, max: 80, default: 26 }, { key: 'gap', label: '扇区间隙', type: 'number', min: 0, max: 20, default: 3 }],
  draw(ctx, p, env) {
    const data = rows(p.data).map(r => [String(r[0] ?? ''), Math.max(0, num(+r[1], 0)), r[2]]); const tot = data.reduce((a, d) => a + d[1], 0); if (!tot) return;
    const ls = num(p.labelSize, 26); const legend = p.labels === 'legend'; const R = Math.min(legend ? env.w * .3 : env.w / 2 - ls * 3.2, env.h / 2 - (p.labels === 'outside' ? ls * 1.6 : 4)); const cx = legend ? R + 6 : env.w / 2, cy = env.h / 2;
    const inner = R * clamp(num(p.donut, .58), 0, .92); let a = num(p.start, -90) * Math.PI / 180; const sweep = Math.PI * 2 * ease('inOut', env.reveal); const hl = Math.round(num(p.highlight, 0));
    data.forEach(([lab, v, c], i) => {
      const da = v / tot * Math.PI * 2; const vis = Math.max(0, Math.min(da, sweep - (a - num(p.start, -90) * Math.PI / 180))); const col = c || PALETTE_SEQ[i % PALETTE_SEQ.length];
      if (vis > 0) {
        const mid = a + da / 2, off = hl === i + 1 ? R * .07 : 0, ox = Math.cos(mid) * off, oy = Math.sin(mid) * off; const g = num(p.gap, 3) / R / 2;
        ctx.fillStyle = env.color(col, hl > 0 && hl !== i + 1 ? .45 : 1); ctx.beginPath(); ctx.arc(cx + ox, cy + oy, R, a + g, a + vis - g); if (inner > 0) ctx.arc(cx + ox, cy + oy, inner, a + vis - g, a + g, true); else ctx.lineTo(cx + ox, cy + oy); ctx.closePath(); ctx.fill();
        if (vis >= da - 1e-6 && p.labels === 'outside') { const lx = cx + Math.cos(mid) * (R + ls * 1.1), ly = cy + Math.sin(mid) * (R + ls * 1.1); const al = Math.cos(mid) > .2 ? 'left' : Math.cos(mid) < -.2 ? 'right' : 'center';
          TEXT(ctx, env, lab, lx, ly - ls * .5, ls, env.color('text'), al, 500); if (p.percent !== false) TEXT(ctx, env, (v / tot * 100).toFixed(v / tot * 100 < 10 ? 1 : 0) + '%', lx, ly + ls * .6, ls * 1.1, env.color(col), al, 900); }
      }
      if (legend) { const ly = cy - (data.length - 1) * ls * .9 + i * ls * 1.8; const lx = cx + R + ls * 1.5; ctx.fillStyle = env.color(col); ctx.beginPath(); ctx.roundRect(lx, ly - ls * .35, ls * .7, ls * .7, ls * .16); ctx.fill(); TEXT(ctx, env, lab + (p.percent !== false ? '  ' + (v / tot * 100).toFixed(0) + '%' : ''), lx + ls * 1.1, ly, ls, env.color('text'), 'left', 500); }
      a += da;
    });
    if (p.center && inner > 0) TEXT(ctx, env, p.center, cx, cy, Math.min(inner * .5, ls * 2), env.color('text'), 'center', 900);
  } });

register({ type: 'timeline', name: '时间轴', category: '数据图表', icon: 'tb:timeline', size: [1500, 360], aliases: ['时间线', '历程', '年表'],
  desc: '历史演变、发展历程。事件为“时间, 标题, 说明(可选)”。主线先画出，事件依次出现；“当前事件”可打关键帧推进。',
  props: [{ key: 'events', label: '事件', type: 'table', columns: [{ key: 'time', label: '时间', type: 'text' }, { key: 'title', label: '标题', type: 'text' }, { key: 'desc', label: '说明', type: 'text' }], default: [['1969', '阿帕网', '四个节点'], ['1983', 'TCP/IP', '统一协议'], ['1991', '万维网', '网页诞生'], ['2007', '智能手机', '移动互联']] },
    { key: 'active', label: '当前事件（0 无）', type: 'number', min: 0, max: 100, default: 0 }, { key: 'color', label: '主色', type: 'color', default: 'accent' }, { key: 'size', label: '字号', type: 'number', min: 8, max: 80, default: 28 }, { key: 'alternate', label: '上下交错', type: 'bool', default: true }],
  draw(ctx, p, env) {
    const ev = rows(p.events); const n = ev.length; if (!n) return; const fs = num(p.size, 28); const y = env.h / 2; const col = env.color(p.color || 'accent'); const act = num(p.active, 0);
    const x0 = fs, x1 = env.w - fs; const lineP = clamp01(env.reveal * 1.6);
    ctx.strokeStyle = env.color('line'); ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(lerp(x0, x1, lineP), y); ctx.stroke();
    if (act > 0) { ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(lerp(x0, x1, clamp01((act - .5) / n) * lineP), y); ctx.stroke(); }
    ev.forEach((e, i) => {
      const x = lerp(x0, x1, (i + .5) / n); const app = env.reveal >= 1 ? 1 : clamp01((env.reveal * (n + 2) - i - 1) / 1.2); if (app <= 0) return; const k = ease('backOut', app);
      const on = act > 0 && Math.abs(act - (i + 1)) < .5, past = act > 0 && i + 1 < act - .5; const up = p.alternate !== false ? i % 2 === 0 : true;
      ctx.fillStyle = on || past ? col : env.color('bg'); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, fs * .42 * k * (on ? 1.3 : 1), 0, 7); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.globalAlpha *= clamp01(app * 1.5) * (act > 0 && !on ? .55 : 1);
      const dy = up ? -1 : 1; ctx.strokeStyle = env.color('line'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + dy * fs * .7); ctx.lineTo(x, y + dy * fs * 1.6); ctx.stroke();
      TEXT(ctx, env, e[0], x, y + dy * fs * 2.2, fs * 1.05, col, 'center', 900);
      TEXT(ctx, env, e[1] ?? '', x, y + dy * fs * 3.35, fs, env.color('text'), 'center', 700);
      if (e[2]) TEXT(ctx, env, e[2], x, y + dy * fs * 4.35, fs * .78, env.color('muted'), 'center', 400);
      ctx.restore();
    });
  } });

register({ type: 'numberLine', name: '数轴/刻度尺', category: '数据图表', icon: 'tb:ruler-2', size: [1200, 200], aliases: ['数轴', '刻度', '标尺'],
  desc: '带刻度的数轴，可放标记点和一个可动的指针（“指针数值”可打关键帧）。适合比例、温度、长度、概率等。',
  props: [{ key: 'min', label: '最小值', type: 'number', min: -1e12, max: 1e12, default: 0 }, { key: 'max', label: '最大值', type: 'number', min: -1e12, max: 1e12, default: 10 },
    { key: 'step', label: '刻度间隔', type: 'number', min: 0, max: 1e12, default: 1 }, { key: 'labelEvery', label: '每几格标数字', type: 'int', min: 1, max: 1000, default: 1 }, { key: 'unit', label: '单位', type: 'text', default: '' },
    { key: 'markers', label: '标记（数值, 文字, 颜色）', type: 'table', columns: [{ key: 'v', label: '数值', type: 'number' }, { key: 'label', label: '文字', type: 'text' }, { key: 'color', label: '颜色', type: 'color' }], default: [] },
    { key: 'ranges', label: '区段（起, 止, 颜色）', type: 'table', columns: [{ key: 'a', label: '起', type: 'number' }, { key: 'b', label: '止', type: 'number' }, { key: 'color', label: '颜色', type: 'color' }], default: [] },
    { key: 'pointer', label: '指针数值（空则不显示）', type: 'number', min: -1e12, max: 1e12, default: null }, { key: 'size', label: '字号', type: 'number', min: 8, max: 80, default: 24 }, { key: 'color', label: '主色', type: 'color', default: 'accent' }],
  draw(ctx, p, env) {
    const lo = num(p.min, 0), hi = num(p.max, 10); if (hi <= lo) return; const fs = num(p.size, 24); const y = env.h * .5; const x0 = fs, x1 = env.w - fs; const X = v => lerp(x0, x1, (v - lo) / (hi - lo)); const rv = env.reveal;
    for (const r of rows(p.ranges)) { const a = clamp(num(+r[0], lo), lo, hi), b = clamp(num(+r[1], hi), lo, hi); ctx.fillStyle = env.color(r[2] || 'accent', .9); ctx.beginPath(); ctx.roundRect(X(a), y - fs * .3, (X(b) - X(a)) * clamp01(rv * 1.3), fs * .6, fs * .3); ctx.fill(); }
    ctx.strokeStyle = env.color('muted'); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(lerp(x0, x1, clamp01(rv * 1.5)), y); ctx.stroke();
    const st = num(p.step, 1); if (st > 0) { const cnt = Math.min(2000, Math.floor((hi - lo) / st + 1e-9)); const every = Math.max(1, Math.round(num(p.labelEvery, 1)));
      for (let i = 0; i <= cnt; i++) { const v = lo + i * st; const x = X(v); if (x > lerp(x0, x1, clamp01(rv * 1.5)) + 1) break; const major = i % every === 0; ctx.beginPath(); ctx.moveTo(x, y - (major ? fs * .45 : fs * .25)); ctx.lineTo(x, y + (major ? fs * .45 : fs * .25)); ctx.lineWidth = major ? 2.5 : 1.5; ctx.stroke();
        if (major) TEXT(ctx, env, +v.toFixed(6) + (i === cnt && p.unit ? ' ' + p.unit : ''), x, y + fs * 1.25, fs * .9, env.color('muted'), 'center', 400); } }
    for (const m of rows(p.markers)) { const v = num(+m[0], NaN); if (!Number.isFinite(v)) continue; const x = X(v); const c = env.color(m[2] || 'accent2'); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, fs * .32, 0, 7); ctx.fill(); if (m[1]) TEXT(ctx, env, m[1], x, y - fs * 1.15, fs, c, 'center', 700); }
    if (p.pointer !== null && p.pointer !== undefined && p.pointer !== '' && rv > .6) { const v = clamp(num(+p.pointer, lo), lo, hi); const x = X(v); const c = env.color(p.color || 'accent');
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y - fs * .55); ctx.lineTo(x - fs * .5, y - fs * 1.35); ctx.lineTo(x + fs * .5, y - fs * 1.35); ctx.closePath(); ctx.fill(); ctx.strokeStyle = env.color('text'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - fs * .55); ctx.lineTo(x, y + fs * .55); ctx.stroke(); }
  } });

register({ type: 'table', name: '表格', category: '数据图表', icon: 'tb:table', size: [1000, 420], aliases: ['数据表', '对比表'],
  desc: '数据/对比表格，首行可作表头。逐行出现，可高亮某一行或某一列（可打关键帧）。',
  props: [{ key: 'rows', label: '单元格（每行一组）', type: 'grid', default: [['方案', '速度', '成本'], ['A', '快', '高'], ['B', '中', '低']] }, { key: 'header', label: '首行为表头', type: 'bool', default: true },
    { key: 'size', label: '字号', type: 'number', min: 8, max: 80, default: 28 }, { key: 'highlightRow', label: '高亮第几行（0 无）', type: 'number', min: 0, max: 200, default: 0 }, { key: 'highlightCol', label: '高亮第几列（0 无）', type: 'number', min: 0, max: 50, default: 0 },
    { key: 'color', label: '强调色', type: 'color', default: 'accent' }, { key: 'stripe', label: '隔行底色', type: 'bool', default: true }],
  draw(ctx, p, env) {
    const R = rows(p.rows); const nr = R.length; if (!nr) return; const nc = Math.max(...R.map(r => r.length)); const rh = env.h / nr, cw = env.w / nc; const fs = Math.min(num(p.size, 28), rh * .5); const hr = Math.round(num(p.highlightRow, 0)), hc = Math.round(num(p.highlightCol, 0));
    R.forEach((r, i) => {
      const app = env.reveal >= 1 ? 1 : clamp01((env.reveal * (nr + 1) - i) / 1.2); if (app <= 0) return; ctx.save(); ctx.globalAlpha *= app; ctx.translate(0, (1 - ease('out', app)) * 16);
      const head = p.header !== false && i === 0;
      if (head) { ctx.fillStyle = env.color(p.color || 'accent', .9); ctx.beginPath(); ctx.roundRect(0, 0, env.w, rh, [12, 12, 0, 0]); ctx.fill(); }
      else if (p.stripe !== false && i % 2 === 0) { ctx.fillStyle = env.color('panel', .7); ctx.fillRect(0, rh * i, env.w, rh); }
      if (hr === i + 1) { ctx.fillStyle = env.color('accent2', .25); ctx.fillRect(0, rh * i, env.w, rh); ctx.fillStyle = env.color('accent2'); ctx.fillRect(0, rh * i, 6, rh); }
      for (let j = 0; j < nc; j++) { if (hc === j + 1 && !head) { ctx.fillStyle = env.color('accent', .14); ctx.fillRect(cw * j, rh * i, cw, rh); }
        TEXT(ctx, env, r[j] ?? '', cw * (j + .5), rh * (i + .5), fs, head ? env.color('bg') : env.color(j === 0 ? 'text' : 'text', j === 0 ? 1 : .92), 'center', head || j === 0 ? 700 : 400); }
      ctx.restore();
    });
  } });

// ---- 安全数学表达式（不执行任意代码）
const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, log: Math.log10, ln: Math.log, pow: Math.pow, min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh };
const exprCache = new Map();
export function compileExpr(src) {
  if (exprCache.has(src)) return exprCache.get(src);
  const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replace(/²/g, '^2').replace(/³/g, '^3').replace(/−/g, '-'); let i = 0;
  const peek = () => { while (s[i] === ' ') i++; return s[i]; };
  const err = m => { throw new Error('表达式错误：' + m + '（' + src + '）'); };
  const prim = () => {
    const c = peek();
    if (c === '(') { i++; const v = add(); if (peek() !== ')') err('缺少右括号'); i++; return v; }
    if (c === '-') { i++; const v = pow(); return e => -v(e); }
    if (c === '+') { i++; return pow(); }
    let m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if (m) { i += m[0].length; const v = parseFloat(m[0]); return () => v; }
    m = /^[a-zA-Z_]\w*/.exec(s.slice(i)); if (m) { i += m[0].length; const id = m[0];
      if (peek() === '(') { const f = FN[id]; if (!f) err('不支持的函数 ' + id); i++; const args = []; if (peek() !== ')') { args.push(add()); while (peek() === ',') { i++; args.push(add()); } } if (peek() !== ')') err('缺少右括号'); i++; return e => f(...args.map(a => a(e))); }
      if (id === 'pi') return () => Math.PI; if (id === 'e') return () => Math.E; return e => (id in e ? e[id] : err('未知变量 ' + id)); }
    err('无法识别 “' + (c || '结尾') + '”');
  };
  const pow = () => { const a = prim(); if (peek() === '^') { i++; const b = unary(); return e => Math.pow(a(e), b(e)); } return a; };
  const unary = () => { if (peek() === '-') { i++; const v = unary(); return e => -v(e); } return pow(); };
  const mul = () => { let a = unary(); for (;;) { const c = peek(); if (c === '*' || c === '/' || c === '%') { i++; const b = unary(), x = a; a = c === '*' ? e => x(e) * b(e) : c === '/' ? e => x(e) / b(e) : e => x(e) % b(e); } else if (c && /[a-zA-Z(\d]/.test(c)) { const b = unary(), x = a; a = e => x(e) * b(e); } else return a; } };
  const add = () => { let a = mul(); for (;;) { const c = peek(); if (c === '+' || c === '-') { i++; const b = mul(), x = a; a = c === '+' ? e => x(e) + b(e) : e => x(e) - b(e); } else return a; } };
  const f = add(); if (i < s.length && peek() !== undefined) err('多余的字符 “' + s.slice(i) + '”');
  exprCache.set(src, f); return f;
}
register({ type: 'plot', name: '函数曲线', category: '数据图表', icon: 'tb:math-function', size: [1000, 600], aliases: ['函数图像', '坐标系', '曲线'],
  desc: '在坐标系中画出数学函数 y=f(x,t)，t 默认为镜头时间，可做动态曲线（如行波 sin(2*pi*(x-t))）。只支持数学表达式，安全不执行代码。',
  props: [{ key: 'funcs', label: '函数（表达式, 颜色, 名称）', type: 'table', columns: [{ key: 'f', label: 'y =', type: 'text' }, { key: 'color', label: '颜色', type: 'color' }, { key: 'name', label: '名称', type: 'text' }], default: [['sin(x - t)', 'accent', 'sin'], ['0.5*cos(2*x)', 'accent2', '']] },
    { key: 'xMin', label: 'x 最小', type: 'number', min: -1e6, max: 1e6, default: -6.3 }, { key: 'xMax', label: 'x 最大', type: 'number', min: -1e6, max: 1e6, default: 6.3 }, { key: 'yMin', label: 'y 最小', type: 'number', min: -1e6, max: 1e6, default: -1.5 }, { key: 'yMax', label: 'y 最大', type: 'number', min: -1e6, max: 1e6, default: 1.5 },
    { key: 'param', label: '参数 t（空则用时间）', type: 'number', min: -1e6, max: 1e6, default: null }, { key: 'speed', label: '时间倍速', type: 'number', min: -100, max: 100, default: 1 },
    { key: 'grid', label: '网格', type: 'bool', default: true }, { key: 'axes', label: '坐标轴', type: 'bool', default: true }, { key: 'width', label: '线宽', type: 'number', min: .5, max: 20, default: 5 }, { key: 'labels', label: '刻度数字', type: 'bool', default: true }, { key: 'size', label: '字号', type: 'number', min: 8, max: 60, default: 20 }],
  draw(ctx, p, env) {
    const x0 = num(p.xMin, -6.3), x1 = num(p.xMax, 6.3), y0 = num(p.yMin, -1.5), y1 = num(p.yMax, 1.5); if (x1 <= x0 || y1 <= y0) return;
    const W = env.w, H = env.h, X = x => (x - x0) / (x1 - x0) * W, Y = y => H - (y - y0) / (y1 - y0) * H; const fs = num(p.size, 20);
    const tv = p.param !== null && p.param !== undefined && p.param !== '' ? num(+p.param, 0) : env.life * num(p.speed, 1);
    const tick = r => { const raw = r / 8; const e = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };
    const tx = tick(x1 - x0), ty = tick(y1 - y0);
    if (p.grid !== false) { ctx.strokeStyle = env.color('line', .55); ctx.lineWidth = 1; for (let x = Math.ceil(x0 / tx) * tx; x <= x1; x += tx) { ctx.beginPath(); ctx.moveTo(X(x), 0); ctx.lineTo(X(x), H); ctx.stroke(); } for (let y = Math.ceil(y0 / ty) * ty; y <= y1; y += ty) { ctx.beginPath(); ctx.moveTo(0, Y(y)); ctx.lineTo(W, Y(y)); ctx.stroke(); } }
    if (p.axes !== false) { ctx.strokeStyle = env.color('muted'); ctx.lineWidth = 2.5; if (y0 <= 0 && y1 >= 0) { ctx.beginPath(); ctx.moveTo(0, Y(0)); ctx.lineTo(W, Y(0)); ctx.stroke(); } if (x0 <= 0 && x1 >= 0) { ctx.beginPath(); ctx.moveTo(X(0), 0); ctx.lineTo(X(0), H); ctx.stroke(); }
      if (p.labels !== false) { for (let x = Math.ceil(x0 / tx) * tx; x <= x1 + 1e-9; x += tx) if (Math.abs(x) > 1e-9) TEXT(ctx, env, +x.toFixed(4), X(x), clamp(Y(0), 0, H - fs) + fs * .9, fs, env.color('muted'), 'center', 400); for (let y = Math.ceil(y0 / ty) * ty; y <= y1 + 1e-9; y += ty) if (Math.abs(y) > 1e-9) TEXT(ctx, env, +y.toFixed(4), clamp(X(0), fs * 2, W) - fs * .5, Y(y), fs, env.color('muted'), 'right', 400); } }
    rows(p.funcs).forEach((f, k) => {
      let fn; try { fn = compileExpr(f[0]); } catch (e) { if (env.strict) throw e; TEXT(ctx, env, e.message, 10, 20 + k * fs * 1.4, fs, env.color('bad'), 'left'); return; }
      ctx.strokeStyle = env.color(f[1] || PALETTE_SEQ[k % PALETTE_SEQ.length]); ctx.lineWidth = num(p.width, 5); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const N = Math.max(60, Math.round(W / 3)); const lim = Math.round(N * env.reveal); ctx.beginPath(); let pen = false;
      for (let i = 0; i <= lim; i++) { const x = lerp(x0, x1, i / N); let y; try { y = fn({ x, t: tv }); } catch (e) { y = NaN; } const py = Y(y); if (!Number.isFinite(py) || py < -H || py > 2 * H) { pen = false; continue; } pen ? ctx.lineTo(X(x), py) : ctx.moveTo(X(x), py); pen = true; }
      ctx.stroke();
      if (f[2] && env.reveal >= 1) { let y; try { y = fn({ x: x1 - (x1 - x0) * .04, t: tv }); } catch (e) { y = 0; } TEXT(ctx, env, f[2], W - fs * .4, clamp(Y(y) - fs, fs, H - fs), fs * 1.1, ctx.strokeStyle, 'right', 700); }
    });
  } });
