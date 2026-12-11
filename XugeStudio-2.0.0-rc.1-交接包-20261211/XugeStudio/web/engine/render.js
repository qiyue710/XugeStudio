// 场景渲染：节点树、效果隔离、遮罩、跟随路径、景深视差、转场与字幕。
import { clamp, clamp01, lerp, num, isNum, ease, evalNode, localMatrix, evalCamera, cameraMatrix, component, styleOf,
  colorCSS, colorRGBA, rgba, takeBuffer, giveBuffer, presetId, PRESETS, rng, hashStr, pathPoint } from './core.js';

export const TRANSITIONS = { cut: '切换', fade: '经底色过渡', fadeIn: '从底色淡入', crossfade: '叠化', wipe: '擦除', slide: '推移', zoom: '缩放穿越', blur: '模糊叠化', iris: '圆形展开' };
const TRANS_ALIAS = Object.fromEntries(Object.entries(TRANSITIONS).map(([k, v]) => [v, k]));
Object.assign(TRANS_ALIAS, { '淡入': 'fadeIn', '淡入淡出': 'fade', '切': 'cut', '溶解': 'crossfade', '推': 'slide' });
export const transitionId = n => (TRANSITIONS[n] ? n : TRANS_ALIAS[n] || 'cut');

export function shotStarts(doc) { const r = []; let acc = 0; for (const s of doc.shots) { r.push(acc); acc += num(s.duration, 5); } return r; }
export function totalDuration(doc) { return doc.shots.reduce((a, s) => a + num(s.duration, 5), 0); }
export function totalFrames(doc) { const fps = doc.fps || 24; return doc.shots.reduce((a, s) => a + Math.max(1, Math.round(num(s.duration, 5) * fps)), 0); }
// 帧号 → 镜头与镜头内时间（按镜头取整帧数，避免累计误差）
export function frameToShot(doc, frame) {
  const fps = doc.fps || 24; let f = frame;
  for (let i = 0; i < doc.shots.length; i++) { const n = Math.max(1, Math.round(num(doc.shots[i].duration, 5) * fps)); if (f < n) return { index: i, t: f / fps, global: frame / fps }; f -= n; }
  const i = doc.shots.length - 1; return { index: i, t: Math.max(0, num(doc.shots[i].duration, 5) - 1 / fps), global: frame / fps };
}
export function timeToShot(doc, time) {
  let acc = 0;
  for (let i = 0; i < doc.shots.length; i++) { const d = num(doc.shots[i].duration, 5); if (time < acc + d || i === doc.shots.length - 1) return { index: i, t: clamp(time - acc, 0, d), global: time }; acc += d; }
  return { index: 0, t: 0, global: 0 };
}

function walkNodes(list, fn, parent = null) { for (const n of list || []) { fn(n, parent); if (n.children) walkNodes(n.children, fn, n); } }
export function findNode(list, id) { let r = null; walkNodes(list, n => { if (!r && n.id === id) r = n; }); return r; }

export class Renderer {
  constructor(opts = {}) {
    this.assets = opts.assets || null; this.strict = !!opts.strict; this.quality = opts.quality || 'final';
    this.missing = new Set(); this.errors = [];
  }
  // 渲染某一时刻（全片时间轴，秒）或帧号
  renderFrame(ctx, doc, at, { byFrame = false, captions = true, overlay = true, noTransition = false } = {}) {
    const info = byFrame ? frameToShot(doc, at) : timeToShot(doc, at);
    this.missing.clear(); this.errors.length = 0;
    const W = doc.width || 1920, H = doc.height || 1080, cw = ctx.canvas.width, ch = ctx.canvas.height;
    const k = cw / W;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
    const shot = doc.shots[info.index];
    const tr = shot.transition || {}; const ttype = transitionId(tr.type); const tdur = clamp(num(tr.duration, .6), 0, num(shot.duration, 5) * .9);
    if (info.index > 0 && ttype !== 'cut' && info.t < tdur && tdur > 0 && !noTransition) {
      const p = clamp01(info.t / tdur); const prev = doc.shots[info.index - 1];
      const A = takeBuffer(cw, ch), B = takeBuffer(cw, ch);
      this.renderShot(A.getContext('2d'), doc, prev, num(prev.duration, 5), k, overlay);
      this.renderShot(B.getContext('2d'), doc, shot, info.t, k, overlay);
      this.composeTransition(ctx, A, B, ttype, ease(tr.ease || 'inOut', p), tr, styleOf(doc, shot), cw, ch);
      giveBuffer(A); giveBuffer(B);
    } else this.renderShot(ctx, doc, shot, info.t, k, overlay);
    if (captions) this.drawCaptions(ctx, doc, info.global, k);
    ctx.restore();
    return { index: info.index, t: info.t, missing: [...this.missing], errors: [...this.errors] };
  }

  composeTransition(ctx, A, B, type, p, tr, style, cw, ch) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dir = tr.dir || 'left';
    switch (type) {
      case 'fade': {
        const col = colorCSS(tr.color || 'bg', style.colors);
        if (p < .5) { ctx.drawImage(A, 0, 0); ctx.fillStyle = col; ctx.globalAlpha = p * 2; ctx.fillRect(0, 0, cw, ch); }
        else { ctx.drawImage(B, 0, 0); ctx.fillStyle = col; ctx.globalAlpha = (1 - p) * 2; ctx.fillRect(0, 0, cw, ch); }
        ctx.globalAlpha = 1; break; }
      case 'fadeIn': { ctx.drawImage(B, 0, 0); ctx.fillStyle = colorCSS(tr.color || 'bg', style.colors); ctx.globalAlpha = 1 - p; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1; break; }
      case 'wipe': {
        ctx.drawImage(A, 0, 0); ctx.save(); ctx.beginPath();
        if (dir === 'right') ctx.rect(cw * (1 - p), 0, cw * p, ch); else if (dir === 'up') ctx.rect(0, ch * (1 - p), cw, ch * p); else if (dir === 'down') ctx.rect(0, 0, cw, ch * p); else ctx.rect(0, 0, cw * p, ch);
        ctx.clip(); ctx.drawImage(B, 0, 0); ctx.restore();
        // 柔和分界光
        break; }
      case 'slide': {
        const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir] || [-1, 0];
        ctx.drawImage(A, dx * cw * p, dy * ch * p); ctx.drawImage(B, -dx * cw * (1 - p), -dy * ch * (1 - p)); break; }
      case 'zoom': {
        const sA = 1 + p * .6, sB = .7 + .3 * p;
        ctx.globalAlpha = 1; ctx.drawImage(A, cw / 2 - cw * sA / 2, ch / 2 - ch * sA / 2, cw * sA, ch * sA);
        ctx.globalAlpha = p; ctx.drawImage(B, cw / 2 - cw * sB / 2, ch / 2 - ch * sB / 2, cw * sB, ch * sB); ctx.globalAlpha = 1; break; }
      case 'blur': {
        const b = Math.sin(Math.PI * p) * 16 * cw / 1920;
        ctx.filter = `blur(${b.toFixed(2)}px)`; ctx.drawImage(A, 0, 0); ctx.globalAlpha = p; ctx.drawImage(B, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; break; }
      case 'iris': {
        ctx.drawImage(A, 0, 0); ctx.save(); ctx.beginPath(); ctx.arc(cw / 2, ch / 2, Math.hypot(cw, ch) / 2 * p, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(B, 0, 0); ctx.restore(); break; }
      default: { ctx.drawImage(A, 0, 0); ctx.globalAlpha = p; ctx.drawImage(B, 0, 0); ctx.globalAlpha = 1; }
    }
  }

  // 计算镜头内所有节点在 t 时刻的状态与矩阵
  layout(doc, shot, t) {
    const style = styleOf(doc, shot), pal = style.colors, W = doc.width || 1920, H = doc.height || 1080;
    const cam = evalCamera(shot, t);
    const map = new Map(); const maskIds = new Set();
    walkNodes(shot.layers, n => { if (n.mask) maskIds.add(n.mask); });
    const visit = (list, parentScene, parentScreen, topZ, fixed, extra) => {
      const order = [...(list || [])];
      // 跟随路径的节点放到后面求值
      order.sort((a, b) => (a.follow && a.follow.path ? 1 : 0) - (b.follow && b.follow.path ? 1 : 0));
      for (const n of order) {
        const ex = extra && extra.get(n.id);
        const st = evalNode(n.hidden && maskIds.has(n.id) ? { ...n, hidden: false } : n, t, shot, pal, ex);
        if (n.follow && n.follow.path) this.applyFollow(n, st, map, t, shot);
        const z = parentScene ? topZ : st.z, isFixed = parentScene ? fixed : !!n.fixed;
        const lm = localMatrix(st, n);
        const scene = parentScene ? parentScene.multiply(lm) : lm;
        const camM = isFixed ? new DOMMatrix() : cameraMatrix(cam, z, W, H);
        const screen = parentScreen ? parentScreen.multiply(lm) : camM.multiply(lm);
        const entry = { node: n, state: st, scene, screen, z, fixed: isFixed, cam: camM };
        map.set(n.id, entry);
        if (n.children && n.children.length) {
          const stag = this.staggerFor(n, shot);
          visit(n.children, scene, screen, z, isFixed, stag);
        }
      }
    };
    visit(shot.layers, null, null, 0, false, null);
    return { style, pal, cam, map, maskIds, W, H };
  }

  staggerFor(group, shot) {
    const out = new Map(); const kids = group.children || [];
    for (const a of group.anim || []) {
      if (!a || !(a.stagger > 0)) continue;
      const id = presetId(a.preset); if (!PRESETS[id]) continue;
      const n = kids.length; let order = kids.map((_, i) => i);
      if (a.order === 'reverse' || a.order === '倒序') order = order.reverse();
      else if (a.order === 'center' || a.order === '从中间') order = kids.map((_, i) => Math.abs(i - (n - 1) / 2)).map(v => Math.round(v * 2));
      else if (a.order === 'random' || a.order === '随机') { const r = rng(hashStr(group.id || 'g')); order = order.map(i => [r(), i]).sort((x, y) => x[0] - y[0]).map((x, j) => x[1]); const inv = []; order.forEach((ix, j) => inv[ix] = j); order = inv; }
      const base = num(a.at, num(group.start, 0));
      kids.forEach((c, i) => {
        const list = out.get(c.id) || []; const { stagger, order: _o, ...rest } = a;
        list.push({ ...rest, preset: id, at: base + order[i] * a.stagger }); out.set(c.id, list);
      });
    }
    return out.size ? out : null;
  }

  applyFollow(n, st, map, t, shot) {
    const f = n.follow; const target = map.get(f.path); if (!target) return;
    const def = component(target.node.type); if (!def || !def.shapePath) return;
    const d = def.shapePath(target.state.props, target.state.w, target.state.h); if (!d) return;
    const from = num(f.from, num(n.start, 0)), to = num(f.to, num(n.end, 0) > 0 ? n.end : shot.duration);
    let u = ease(f.ease || 'inOut', (t - from) / Math.max(.001, to - from));
    if (f.loop) u = (((t - from) / Math.max(.001, to - from)) % 1 + 1) % 1;
    u = clamp01(u * num(f.span, 1) + num(f.offset, 0));
    const p = pathPoint(d, u); const q = target.scene.transformPoint(new DOMPoint(p.x, p.y));
    st.x = q.x + num(f.dx, 0); st.y = q.y + num(f.dy, 0);
    if (f.orient) { const p2 = target.scene.transformPoint(new DOMPoint(p.x + Math.cos(p.angle * Math.PI / 180), p.y + Math.sin(p.angle * Math.PI / 180))); st.rot += Math.atan2(p2.y - q.y, p2.x - q.x) * 180 / Math.PI; }
  }

  renderShot(ctx, doc, shot, t, k, overlay = true) {
    const L = this.layout(doc, shot, t); const { style, W, H, cam } = L;
    const base = new DOMMatrix([k, 0, 0, k, 0, 0]);
    ctx.save();
    // 背景（远景，轻微视差）
    const bg = shot.background || style.background || { type: 'bgGradient', props: {} };
    const bdef = component(bg.type) || component('bgGradient');
    if (bdef) {
      const bz = num(bg.z, 8); const m = base.multiply(cameraMatrix(cam, bz, W, H));
      ctx.setTransform(m); const pad = .12;
      const env = this.env(doc, shot, style, { node: { id: '_bg', type: bg.type }, state: { w: W * (1 + 2 * pad), h: H * (1 + 2 * pad), u: t / Math.max(.001, shot.duration), life: t, reveal: 1, props: { ...bdef.props.reduce((o, p) => (o[p.key] = p.default, o), {}), ...(bg.props || {}) } } }, t, k);
      ctx.translate(-W * pad, -H * pad);
      try { bdef.draw(ctx, env.p, env); } catch (e) { this.fail(e, '背景'); }
    }
    // 图层
    for (const n of shot.layers || []) this.drawNode(ctx, n, L, base, doc, shot, t, k);
    // 风格层：暗角与胶片颗粒
    if (overlay) this.drawOverlays(ctx, bg.props || {}, style, W, H, base, t, doc);
    ctx.restore();
    return L;
  }

  env(doc, shot, style, entry, t, k, L) {
    const r = this; const pal = style.colors; const st = entry.state;
    return {
      w: st.w, h: st.h, t, life: num(st.life, t), u: num(st.u, 0), reveal: num(st.reveal, 1), cursor: !!st.cursor, p: st.props || {}, state: st,
      node: entry.node, shot, doc, style, pal, k, strict: r.strict, quality: r.quality, assets: r.assets, layout: L,
      color: (c, a = 1, fb) => colorCSS(c, pal, a, fb), rgbaOf: (c, fb) => colorRGBA(c, pal, fb),
      font: (size, weight = 400, family) => `${weight} ${Math.max(1, size).toFixed(2)}px ${family === 'serif' ? '"XS Serif","Noto Serif CJK SC",serif' : family === 'mono' ? '"XS Sans",ui-monospace,monospace' : '"XS Sans","Noto Sans CJK SC","Microsoft YaHei",sans-serif'}`,
      need: key => r.missing.add(key),
      rng: seed => rng(seed),
      // 连线等需要其他节点在屏幕上的位置
      lookup: id => (L ? L.map.get(id) : null),
    };
  }

  fail(e, where) {
    const msg = (where ? where + '：' : '') + (e && e.message ? e.message : String(e));
    this.errors.push(msg);
    if (this.strict) throw new Error(msg);
  }

  drawNode(ctx, n, L, base, doc, shot, t, k) {
    const entry = L.map.get(n.id); if (!entry) return;
    const st = entry.state;
    if (!st.visible || st.opacity <= .001 || L.maskIds.has(n.id) || (st.clip && (st.clip[2] <= st.clip[0] || st.clip[3] <= st.clip[1]))) return;
    const def = component(n.type);
    if (!def && n.type !== 'group') { this.fail(new Error('未注册的组件类型 ' + n.type), n.name || n.id); return this.placeholder(ctx, base.multiply(entry.screen), st, '未知组件：' + n.type); }
    const isGroup = n.type === 'group' || (def && def.container);
    const camDof = L.cam.dof > 0 && !entry.fixed ? L.cam.dof * Math.abs(entry.z - L.cam.focus) * 6 : 0;
    const blur = st.blur + camDof;
    const fx = n.fx || {}; const blend = fx.blend && fx.blend !== 'normal' ? fx.blend : null;
    const isolate = blur > .05 || st.glow > .01 || st.tint > .01 || n.mask || (isGroup && (st.opacity < .999 || blend || st.shadow > .01)) || (def && def.isolate && st.shadow > .01);
    const dev = base.multiply(entry.screen);
    const drawContent = (g, m) => {
      g.setTransform(m);
      if (st.clip) { const c = st.clip; g.beginPath(); g.rect(c[0] * st.w, c[1] * st.h, (c[2] - c[0]) * st.w, (c[3] - c[1]) * st.h); g.clip(); }
      if (isGroup) {
        for (const c of n.children || []) this.drawNode(g, c, L, m.multiply(entry.screen.inverse()), doc, shot, t, k);
        if (def && def.draw && n.type !== 'group') { g.setTransform(m); def.draw(g, st.props, this.env(doc, shot, L.style, entry, t, k, L)); }
      } else {
        const env = this.env(doc, shot, L.style, entry, t, k, L);
        const toDev = m.multiply(entry.screen.inverse()); // 屏幕逻辑坐标 → 设备像素
        env.screenSpace = (mm) => { g.setTransform(mm ? toDev.multiply(mm) : toDev); };
        env.toLocal = (x, y) => { const q = entry.screen.inverse().transformPoint(new DOMPoint(x, y)); return [q.x, q.y]; };
        env.base = base;
        try { def.draw(g, env.p, env); } catch (e) { this.fail(e, n.name || n.id); if (!this.strict) this.placeholder(g, m, st, '绘制出错'); }
      }
    };
    ctx.save();
    if (!isolate) {
      ctx.globalAlpha *= st.opacity;
      if (blend) ctx.globalCompositeOperation = blend;
      if (st.shadow > .01) this.setShadow(ctx, st.shadow, k, n.fx);
      drawContent(ctx, dev);
      ctx.restore(); return;
    }
    // 隔离绘制：在包围盒大小的缓冲里画，再整体加效果
    const pad = (blur * 3 + st.glow * 60 + st.shadow * 60 + 8) * k;
    const box = this.deviceBox(dev, st, ctx.canvas.width, ctx.canvas.height, pad, n);
    if (!box) { ctx.restore(); return; }
    const buf = takeBuffer(box.w, box.h); const g = buf.getContext('2d');
    const shifted = new DOMMatrix([1, 0, 0, 1, -box.x, -box.y]).multiply(dev);
    if (n.mask) this.applyMask(g, n, L, base, box);
    drawContent(g, shifted);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (st.tint > .01) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = colorCSS(st.tintColor, L.pal, st.tint); g.fillRect(0, 0, box.w, box.h); g.globalCompositeOperation = 'source-over'; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha *= st.opacity;
    if (blend) ctx.globalCompositeOperation = blend;
    if (st.glow > .01) {
      const gc = colorRGBA(fx.glowColor || n.props?.color || 'accent', L.pal);
      ctx.save(); ctx.shadowColor = rgba(gc[0], gc[1], gc[2], clamp01(st.glow) * .9); ctx.shadowBlur = (12 + 46 * st.glow) * k; ctx.globalCompositeOperation = blend || 'lighter';
      ctx.globalAlpha *= Math.min(1, st.glow); ctx.drawImage(buf, 0, 0, box.w, box.h, box.x, box.y, box.w, box.h); ctx.restore();
    }
    if (st.shadow > .01) this.setShadow(ctx, st.shadow, k, n.fx);
    if (blur > .05) ctx.filter = `blur(${(blur * k).toFixed(2)}px)`;
    ctx.drawImage(buf, 0, 0, box.w, box.h, box.x, box.y, box.w, box.h);
    giveBuffer(buf);
    ctx.restore();
  }

  setShadow(ctx, amount, k, fx = {}) {
    const a = clamp01(amount);
    ctx.shadowColor = rgba(0, 0, 0, .55 * a + .1); ctx.shadowBlur = (10 + 40 * a) * k;
    ctx.shadowOffsetX = num(fx.shadowX, 0) * k; ctx.shadowOffsetY = num(fx.shadowY, 6 + 18 * a) * k;
  }

  deviceBox(dev, st, cw, ch, pad, n) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = n && (n.type === 'group' || (component(n.type) || {}).overflow) ? Math.max(st.w, st.h) * 2 : 0;
    for (const [x, y] of [[-grow, -grow], [st.w + grow, -grow], [st.w + grow, st.h + grow], [-grow, st.h + grow]]) {
      const p = dev.transformPoint(new DOMPoint(x, y)); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    if (n && (n.type === 'group' || (component(n.type) || {}).fullBox)) { x0 = 0; y0 = 0; x1 = cw; y1 = ch; } // 组合与屏幕空间组件可能超出外框
    x0 = Math.floor(Math.max(0, x0 - pad)); y0 = Math.floor(Math.max(0, y0 - pad)); x1 = Math.ceil(Math.min(cw, x1 + pad)); y1 = Math.ceil(Math.min(ch, y1 + pad));
    if (x1 - x0 < 1 || y1 - y0 < 1) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  applyMask(g, n, L, base, box) {
    const me = L.map.get(n.mask); if (!me) return;
    const def = component(me.node.type); if (!def || !def.shapePath) return;
    const d = def.shapePath(me.state.props, me.state.w, me.state.h); if (!d) return;
    const m = new DOMMatrix([1, 0, 0, 1, -box.x, -box.y]).multiply(base).multiply(me.screen);
    g.setTransform(m); const path = new Path2D(d);
    if (n.maskInvert) { const big = new Path2D(); big.addPath(path); g.setTransform(1, 0, 0, 1, 0, 0); const r = new Path2D(); r.rect(0, 0, box.w, box.h); const comb = new Path2D(); comb.addPath(r); comb.addPath(path, m); g.clip(comb, 'evenodd'); }
    else g.clip(path);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  placeholder(ctx, m, st, msg) {
    ctx.save(); ctx.setTransform(m); ctx.strokeStyle = 'rgba(255,140,90,.85)'; ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeRect(0, 0, st.w, st.h);
    ctx.fillStyle = 'rgba(255,170,120,.95)'; ctx.font = '500 26px "XS Sans",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(msg, st.w / 2, st.h / 2); ctx.restore();
  }

  drawOverlays(ctx, bgp, style, W, H, base, t, doc) {
    const vig = num(bgp.vignette, num(style.vignette, .35)), grain = num(bgp.grain, num(style.grain, 0));
    ctx.setTransform(base);
    if (vig > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, Math.hypot(W, H) * .62);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(vig * .55).toFixed(3)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (grain > 0) {
      const tile = grainTile(Math.floor(t * (doc.fps || 24)) % 8);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp01(grain); ctx.globalCompositeOperation = 'overlay';
      const pat = ctx.createPattern(tile, 'repeat'); ctx.fillStyle = pat; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore();
    }
  }

  drawCaptions(ctx, doc, time, k) {
    const cs = doc.captionStyle || {}; if (cs.enabled === false) return;
    const caps = (doc.tracks && doc.tracks.captions) || []; const cur = caps.find(c => time >= c.start && time < c.end); if (!cur || !cur.text) return;
    const W = doc.width || 1920, H = doc.height || 1080; const style = styleOf(doc, null);
    const size = num(cs.size, 44), fade = clamp01(Math.min((time - cur.start) / .15, (cur.end - time) / .15));
    ctx.save(); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.globalAlpha = fade;
    ctx.font = `${cs.weight || 500} ${size}px "XS Sans","Noto Sans CJK SC",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lines = String(cur.text).split('\n'); const lh = size * 1.42; const maxW = Math.max(...lines.map(l => ctx.measureText(l).width));
    const y0 = cs.position === 'top' ? H * .1 : H - num(cs.margin, 70) - lh * lines.length;
    if (cs.box !== false) { ctx.fillStyle = `rgba(0,0,0,${num(cs.boxOpacity, .55)})`; const pw = maxW + size * 1.1, ph = lh * lines.length + size * .4; roundRectPath(ctx, W / 2 - pw / 2, y0 - size * .2, pw, ph, size * .3); ctx.fill(); }
    ctx.fillStyle = cs.color || '#ffffff';
    if (cs.box === false) { ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 8 * k; ctx.lineWidth = size * .12; ctx.strokeStyle = 'rgba(0,0,0,.65)'; lines.forEach((l, i) => ctx.strokeText(l, W / 2, y0 + lh * (i + .5))); }
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + lh * (i + .5)));
    ctx.restore();
  }

  // 编辑器：命中测试与包围框
  hitTest(doc, shotIndex, t, x, y, deep = false) {
    const shot = doc.shots[shotIndex]; const L = this.layout(doc, shot, t);
    const test = (list) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const n = list[i]; const e = L.map.get(n.id); if (!e || n.locked) continue;
        if (!e.state.visible && !(n.hidden && L.maskIds.has(n.id))) continue;
        if (L.maskIds.has(n.id)) continue;
        if (n.children && n.children.length) { const r = test(n.children); if (r) return deep ? r : n.id; continue; }
        const def = component(n.type);
        if (def && def.hit) { if (def.hit(e, x, y, this.env(doc, shot, L.style, e, t, 1, L))) return n.id; continue; }
        const p = e.screen.inverse().transformPoint(new DOMPoint(x, y));
        if (p.x >= 0 && p.y >= 0 && p.x <= e.state.w && p.y <= e.state.h) return n.id;
      }
      return null;
    };
    return test(shot.layers || []);
  }
  corners(doc, shotIndex, t, id) {
    const shot = doc.shots[shotIndex]; const L = this.layout(doc, shot, t); const e = L.map.get(id); if (!e) return null;
    const def = component(e.node.type);
    if (def && def.screenBox) { const b = def.screenBox(e, this.env(doc, shot, L.style, e, t, 1, L)); if (b) return { pts: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], entry: e, screenSpace: true }; }
    const pts = [[0, 0], [e.state.w, 0], [e.state.w, e.state.h], [0, e.state.h]].map(([a, b]) => { const p = e.screen.transformPoint(new DOMPoint(a, b)); return [p.x, p.y]; });
    return { pts, entry: e };
  }
}

export function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

const grainCache = [];
function grainTile(i) {
  if (grainCache[i]) return grainCache[i];
  const s = 256; const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(s, s) : Object.assign(document.createElement('canvas'), { width: s, height: s });
  const g = c.getContext('2d'); const im = g.createImageData(s, s); const r = rng(9137 + i * 101);
  for (let p = 0; p < s * s; p++) { const v = 128 + (r() - .5) * 120; im.data[p * 4] = im.data[p * 4 + 1] = im.data[p * 4 + 2] = v; im.data[p * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); grainCache[i] = c; return c;
}
