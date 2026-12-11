// 中文排版：断行（含避头尾）、行内强调、自动缩放、逐字/打字/逐行显现。
import { clamp, clamp01, num, ease, register, lerp } from './core.js';
import { roundRectPath } from './render.js';

const NO_START = new Set('，。、；：？！）》」』】〕〉”’,.;:?!)]}%…—～·');
const NO_END = new Set('（《「『【〔〈“‘([{');
const isCJK = ch => /[⺀-鿿豈-﫿＀-￯　-〿]/.test(ch);

// 行内标记：**主色强调**  ==辅色强调==  ~~次要文字~~
export function parseRich(text) {
  const out = []; let i = 0; const s = String(text ?? '');
  let cur = { t: '', mark: null }; const stack = [];
  const flush = () => { if (cur.t) out.push(cur); cur = { t: '', mark: stack[stack.length - 1] || null }; };
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    const m = two === '**' ? 'a' : two === '==' ? 'b' : two === '~~' ? 'm' : null;
    if (m) { flush(); if (stack[stack.length - 1] === m) stack.pop(); else stack.push(m); cur.mark = stack[stack.length - 1] || null; i += 2; continue; }
    cur.t += s[i]; i++;
  }
  flush(); return out;
}

const widthCache = new Map();
function charW(ctx, font, ch) {
  const key = font + '\u0001' + ch; let w = widthCache.get(key);
  if (w === undefined) { ctx.font = font; w = ctx.measureText(ch).width; if (widthCache.size > 60000) widthCache.clear(); widthCache.set(key, w); }
  return w;
}

// 返回 {lines:[{glyphs:[{ch,x,w,mark}],width}], size, lineH}
export function layoutText(ctx, text, o) {
  const runs = parseRich(text); const glyphs = [];
  for (const r of runs) for (const ch of Array.from(r.t)) glyphs.push({ ch, mark: r.mark });
  const fit = (size) => {
    const font = o.fontFn(size, o.weight), boldFont = o.fontFn(size, Math.max(o.weight, 700));
    const ls = (o.letterSpacing || 0) * size; const maxW = o.maxWidth > 0 ? o.maxWidth : Infinity;
    const lines = []; let line = [], x = 0, lastBreak = -1;
    const push = () => { while (line.length && line[line.length - 1].ch === ' ') line.pop(); const w = line.length ? line[line.length - 1].x + line[line.length - 1].w : 0; lines.push({ glyphs: line, width: w }); line = []; x = 0; lastBreak = -1; };
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      if (g.ch === '\n') { push(); continue; }
      const f = g.mark && g.mark !== 'm' ? boldFont : font;
      const w = charW(ctx, f, g.ch);
      if (!line.length && g.ch === ' ') continue;
      if (x + w > maxW && line.length) {
        // 找可断点
        let cut = line.length;
        if (!isCJK(g.ch) && g.ch !== ' ' && lastBreak >= 0) cut = lastBreak + 1;
        // 避头：标点不出现在行首，把上一字带到下一行
        if (NO_START.has(g.ch) && cut === line.length && line.length > 1) cut = line.length - 1;
        while (cut > 1 && NO_END.has(line[cut - 1].ch)) cut--;
        const carry = line.slice(cut); line = line.slice(0, cut); push();
        for (const c of carry) { c.x = x; line.push(c); x += c.w + ls; if (c.ch === ' ' || isCJK(c.ch)) lastBreak = line.length - 1; }
      }
      line.push({ ...g, x, w, font: f }); x += w + ls;
      if (g.ch === ' ' || isCJK(g.ch) || g.ch === '-' || g.ch === '/') lastBreak = line.length - 1;
    }
    if (line.length || !lines.length) push();
    return { lines, size, lineH: size * (o.lineHeight || 1.35) };
  };
  let size = o.size;
  let L = fit(size);
  if (o.autoFit && o.maxHeight > 0) {
    for (let k = 0; k < 40; k++) {
      const tooTall = L.lines.length * L.lineH > o.maxHeight + .5;
      const tooWide = o.maxWidth > 0 && L.lines.some(l => l.width > o.maxWidth + .5);
      if ((!tooTall && !tooWide) || size <= o.minSize) break;
      size = Math.max(o.minSize, size * .93); L = fit(size);
    }
  }
  return L;
}

// 绘制已排版文本。mode: chars 逐字浮现 / typewriter 打字 / lines 逐行升起 / fade 整体淡入 / words 逐词
export function drawLayout(ctx, L, o) {
  const total = L.lines.reduce((a, l) => a + l.glyphs.length, 0);
  const H = L.lines.length * L.lineH; const reveal = clamp01(num(o.reveal, 1)); const mode = o.mode || 'chars';
  let y0 = o.valign === 'bottom' ? o.boxH - H : o.valign === 'middle' ? (o.boxH - H) / 2 : 0;
  ctx.textBaseline = 'alphabetic';
  let idx = 0; let cursorPos = null;
  const spread = Math.max(3, Math.min(18, total * .25));
  const marks = [];
  if (o.markStyle && o.markStyle !== 'color') {
    L.lines.forEach((line, li) => {
      const x0 = o.align === 'center' ? (o.boxW - line.width) / 2 : o.align === 'right' ? o.boxW - line.width : 0;
      const base = y0 + li * L.lineH + L.lineH * .5 + L.size * .36; let seg = null;
      for (const g of line.glyphs) { if (g.mark === 'a' || g.mark === 'b') { if (!seg || seg.mark !== g.mark) { seg && marks.push(seg); seg = { mark: g.mark, x: x0 + g.x, x2: x0 + g.x + g.w, y: base, li }; } else seg.x2 = x0 + g.x + g.w; } else if (seg) { marks.push(seg); seg = null; } }
      if (seg) marks.push(seg);
    });
    if (o.drawMarks && marks.length) o.drawMarks(marks);
  }
  L.lines.forEach((line, li) => {
    const x0 = o.align === 'center' ? (o.boxW - line.width) / 2 : o.align === 'right' ? o.boxW - line.width : 0;
    const base = y0 + li * L.lineH + L.lineH * .5 + L.size * .36;
    let lineAlpha = 1, lineDy = 0;
    if (mode === 'lines' && reveal < 1) { const p = clamp01(reveal * (L.lines.length + 1.2) - li); const e = ease('out', p); lineAlpha = e; lineDy = (1 - e) * L.lineH * .6; }
    if (mode === 'fade' && reveal < 1) lineAlpha = reveal;
    for (const g of line.glyphs) {
      let a = lineAlpha, dy = lineDy, sc = 1;
      if (reveal < 1) {
        if (mode === 'typewriter') { if (idx >= Math.floor(reveal * total + 1e-6)) { a = 0; } }
        else if (mode === 'chars') { const p = clamp01((reveal * (total + spread) - idx) / spread); const e = ease('out', p); a *= e; dy += (1 - e) * L.size * .45; }
        else if (mode === 'words') { const p = clamp01((reveal * (total + spread) - idx) / spread); a *= p; }
      }
      if (a > .003) {
        ctx.globalAlpha = o.alpha * a; ctx.font = g.font;
        ctx.fillStyle = g.mark === 'a' ? o.markA : g.mark === 'b' ? o.markB : g.mark === 'm' ? o.muted : o.color;
        if (g.mark && o.markStyle && o.markStyle !== 'color') ctx.fillStyle = o.color;
        if (o.stroke > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = o.stroke; ctx.strokeStyle = o.strokeColor; ctx.strokeText(g.ch, x0 + g.x, base + dy); }
        ctx.fillText(g.ch, x0 + g.x, base + dy);
        cursorPos = { x: x0 + g.x + g.w, y: base };
      }
      idx++;
    }
    if (!line.glyphs.length && idx === 0) cursorPos = { x: x0, y: base };
  });
  ctx.globalAlpha = o.alpha;
  return { marks, cursorPos, height: H, y0 };
}

const WEIGHTS = { '常规': 400, '中等': 500, '粗体': 700, '特粗': 900 };
const ALIGN = { '左': 'left', '中': 'center', '右': 'right', left: 'left', center: 'center', right: 'right' };
export const weightOf = w => (typeof w === 'number' ? w : WEIGHTS[w] || 700);
export const alignOf = a => ALIGN[a] || 'left';

register({
  type: 'text', name: '文字', category: '文字', icon: 'tb:typography', size: [1000, 160], aliases: ['标题', '正文', 'title', 'label'],
  desc: '标题、正文与说明文字。支持自动换行、自动缩放和行内强调：**主色**、==辅色==、~~次要~~。',
  props: [
    { key: 'text', label: '文字内容', type: 'longtext', default: '在这里输入文字' },
    { key: 'size', label: '字号', type: 'number', min: 8, max: 400, default: 64 },
    { key: 'weight', label: '字重', type: 'choice', options: [400, 500, 700, 900], labels: ['常规', '中等', '粗体', '特粗'], default: 700 },
    { key: 'family', label: '字体', type: 'choice', options: ['sans', 'serif'], labels: ['黑体（思源黑体）', '宋体（思源宋体）'], default: 'sans' },
    { key: 'color', label: '颜色', type: 'color', default: 'text' },
    { key: 'align', label: '水平对齐', type: 'choice', options: ['left', 'center', 'right'], labels: ['左', '中', '右'], default: 'left' },
    { key: 'valign', label: '垂直对齐', type: 'choice', options: ['top', 'middle', 'bottom'], labels: ['上', '中', '下'], default: 'middle' },
    { key: 'lineHeight', label: '行高', type: 'number', min: .8, max: 3, step: .05, default: 1.35 },
    { key: 'letterSpacing', label: '字距', type: 'number', min: -.2, max: 1, step: .01, default: 0 },
    { key: 'autoFit', label: '放不下时自动缩小', type: 'bool', default: true },
    { key: 'markColor', label: '强调色（**）', type: 'color', default: 'accent' },
    { key: 'markColor2', label: '强调色（==）', type: 'color', default: 'accent2' },
    { key: 'markStyle', label: '强调样式', type: 'choice', options: ['color', 'marker', 'underline'], labels: ['变色', '荧光笔', '下划线'], default: 'color' },
    { key: 'revealMode', label: '显现方式', type: 'choice', options: ['chars', 'typewriter', 'lines', 'words', 'fade'], labels: ['逐字浮现', '打字', '逐行升起', '逐词', '整体淡入'], default: 'chars' },
    { key: 'box', label: '底框', type: 'choice', options: ['none', 'pill', 'card', 'bar'], labels: ['无', '胶囊', '卡片', '左侧竖条'], default: 'none' },
    { key: 'boxColor', label: '底框颜色', type: 'color', default: 'panel' },
    { key: 'boxOpacity', label: '底框不透明度', type: 'number', min: 0, max: 1, default: .85 },
    { key: 'stroke', label: '描边宽度', type: 'number', min: 0, max: 30, default: 0 },
    { key: 'strokeColor', label: '描边颜色', type: 'color', default: 'bg' },
    { key: 'rule', label: '标题引导短线', type: 'bool', default: false },
    { key: 'ruleColor', label: '短线颜色（空=同文字）', type: 'color', default: '' },
    { key: 'unit', label: '尺寸倍率', type: 'number', min: .2, max: 5, default: 1, hidden: true },
  ],
  draw(ctx, p, env) {
    if (p.rule) { // 旧版“引导短线”：顶部一小段强调线，文字区相应下移
      const k = num(p.unit, 1); ctx.strokeStyle = env.color(p.ruleColor || p.color || 'text'); ctx.lineWidth = 3 * k; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(1, env.h * .12); ctx.lineTo(1 + (Math.min(env.w * .13, 68 * k) - 1) * (env.reveal < 1 ? ease('out', Math.min(1, env.reveal * 2)) : 1), env.h * .12); ctx.stroke();
      const top = env.h * .18; ctx.translate(0, top); env = { ...env, h: env.h - top };
    }
    const fam = p.family === 'serif' ? 'serif' : 'sans';
    const pad = p.box && p.box !== 'none' ? (p.box === 'bar' ? num(p.size, 64) * .7 : num(p.size, 64) * .55) : 0;
    const padY = p.box && p.box !== 'none' ? num(p.size, 64) * .32 : 0;
    const L = layoutText(ctx, p.text, { size: num(p.size, 64), weight: weightOf(p.weight), fontFn: (s, w) => env.font(s, w, fam), maxWidth: env.w - pad * 2, maxHeight: env.h - padY * 2,
      lineHeight: num(p.lineHeight, 1.35), letterSpacing: num(p.letterSpacing, 0), autoFit: p.autoFit !== false, minSize: 10 });
    const align = alignOf(p.align);
    if (p.box && p.box !== 'none') {
      const H = L.lines.length * L.lineH + padY * 2; const Wd = Math.max(...L.lines.map(l => l.width)) + pad * 2;
      const bw = p.box === 'card' ? env.w : Math.min(env.w, Wd); const bx = align === 'center' ? (env.w - bw) / 2 : align === 'right' ? env.w - bw : 0;
      const by = p.valign === 'bottom' ? env.h - H : p.valign === 'top' ? 0 : (env.h - H) / 2;
      const a = clamp01(num(p.boxOpacity, .85)) * (env.reveal < 1 && p.revealMode !== 'typewriter' ? ease('out', Math.min(1, env.reveal * 3)) : 1);
      ctx.fillStyle = env.color(p.boxColor || 'panel', a);
      if (p.box === 'bar') { ctx.fillRect(bx, by, bw, H); ctx.fillStyle = env.color(p.markColor || 'accent'); ctx.fillRect(bx, by, Math.max(4, L.size * .12), H); }
      else { roundRectPath(ctx, bx, by, bw * (p.box === 'pill' && env.reveal < 1 ? ease('out', Math.min(1, env.reveal * 2)) : 1), H, p.box === 'pill' ? H / 2 : Math.min(24, H * .25)); ctx.fill(); }
      ctx.shadowColor = 'transparent';
    }
    ctx.save(); ctx.translate(pad, padY);
    const res = drawLayout(ctx, L, { boxW: env.w - pad * 2, boxH: env.h - padY * 2, align, valign: p.valign || 'middle', reveal: env.reveal, mode: env.cursor ? 'typewriter' : (p.revealMode || 'chars'),
      color: env.color(p.color || 'text'), markA: env.color(p.markColor || 'accent'), markB: env.color(p.markColor2 || 'accent2'), muted: env.color('muted'), alpha: ctx.globalAlpha,
      markStyle: p.markStyle, stroke: num(p.stroke, 0), strokeColor: env.color(p.strokeColor || 'bg'),
      drawMarks: marks => { // 荧光笔/下划线：先画在文字底下，随显现进度展开
        for (const m of marks) {
          ctx.fillStyle = env.color(m.mark === 'a' ? (p.markColor || 'accent') : (p.markColor2 || 'accent2'), p.markStyle === 'marker' ? .36 : .95);
          const grow = env.reveal < 1 ? clamp01(env.reveal * 1.6 - .3) : 1;
          if (p.markStyle === 'marker') ctx.fillRect(m.x - L.size * .06, m.y - L.size * .52, (m.x2 - m.x + L.size * .12) * grow, L.size * .66);
          else ctx.fillRect(m.x, m.y + L.size * .14, (m.x2 - m.x) * grow, Math.max(3, L.size * .08));
        }
      } });
    if (env.cursor && res.cursorPos && Math.floor(env.t * 2.4) % 2 === 0) { ctx.fillStyle = env.color(p.markColor || 'accent'); ctx.fillRect(res.cursorPos.x + 3, res.cursorPos.y - L.size * .82, Math.max(2, L.size * .07), L.size * .95); }
    ctx.restore();
  },
});

// 数字滚动：显现进度从 from 走到 to
register({
  type: 'counter', name: '数字滚动', category: '文字', icon: 'tb:number', size: [600, 220], aliases: ['数字', '计数器'],
  desc: '数值从“起始值”滚动到“目标值”。配合“描绘”动画即可计数；也可对目标值打关键帧。',
  props: [
    { key: 'from', label: '起始值', type: 'number', min: -1e12, max: 1e12, default: 0 },
    { key: 'to', label: '目标值', type: 'number', min: -1e12, max: 1e12, default: 100 },
    { key: 'decimals', label: '小数位', type: 'int', min: 0, max: 6, default: 0 },
    { key: 'prefix', label: '前缀', type: 'text', default: '' },
    { key: 'suffix', label: '后缀', type: 'text', default: '%' },
    { key: 'thousands', label: '千位分隔', type: 'bool', default: true },
    { key: 'size', label: '字号', type: 'number', min: 10, max: 600, default: 160 },
    { key: 'weight', label: '字重', type: 'choice', options: [400, 500, 700, 900], labels: ['常规', '中等', '粗体', '特粗'], default: 900 },
    { key: 'color', label: '颜色', type: 'color', default: 'accent' },
    { key: 'suffixScale', label: '前后缀相对大小', type: 'number', min: .2, max: 1.5, default: .5 },
    { key: 'align', label: '对齐', type: 'choice', options: ['left', 'center', 'right'], labels: ['左', '中', '右'], default: 'left' },
  ],
  draw(ctx, p, env) {
    const v = lerp(num(p.from, 0), num(p.to, 0), env.reveal);
    let s = Math.abs(v).toFixed(clamp(Math.round(num(p.decimals, 0)), 0, 6));
    if (p.thousands !== false) { const [a, b] = s.split('.'); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : ''); }
    if (v < 0) s = '−' + s;
    let size = num(p.size, 160); const w = weightOf(p.weight); const sc = num(p.suffixScale, .5);
    const measure = sz => { ctx.font = env.font(sz, w); const dw = Math.max(...'0123456789'.split('').map(d => ctx.measureText(d).width));
      let tot = 0; for (const ch of s) tot += /\d/.test(ch) ? dw : ctx.measureText(ch).width; ctx.font = env.font(sz * sc, w);
      return { dw, tot: tot + (p.prefix ? ctx.measureText(p.prefix).width + sz * .06 : 0) + (p.suffix ? ctx.measureText(p.suffix).width + sz * .06 : 0) }; };
    let m = measure(size); if (m.tot > env.w) { size *= env.w / m.tot; m = measure(size); } if (size > env.h * 1.05) { size = env.h * 1.05; m = measure(size); }
    let x = p.align === 'center' ? (env.w - m.tot) / 2 : p.align === 'right' ? env.w - m.tot : 0; const base = env.h / 2 + size * .36;
    ctx.fillStyle = env.color(p.color || 'accent'); ctx.textBaseline = 'alphabetic';
    if (p.prefix) { ctx.font = env.font(size * sc, w); ctx.fillText(p.prefix, x, base); x += ctx.measureText(p.prefix).width + size * .06; }
    ctx.font = env.font(size, w);
    for (const ch of s) { if (/\d/.test(ch)) { const cw = ctx.measureText(ch).width; ctx.fillText(ch, x + (m.dw - cw) / 2, base); x += m.dw; } else { ctx.fillText(ch, x, base); x += ctx.measureText(ch).width; } }
    if (p.suffix) { ctx.font = env.font(size * sc, w); ctx.fillText(p.suffix, x + size * .06, base); }
  },
});
