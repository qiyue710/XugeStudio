// 预览画布：渲染、选择框、拖动/缩放/旋转、安全框、播放。
import * as XE from '../engine/index.js';
import { S, on, emit, curShot, findNode, parentOf, edit, select, setTime, setShot, writeProp, globalTime, shotStart } from './state.js';
import { $, fmtTime } from './ui.js';

let cv, ctx, ov, octx, box, renderer, need = true, drag = null, hoverHandle = null, guides = [];
const W = 1920, H = 1080;
export const getRenderer = () => renderer;
export function requestDraw() { need = true; }

export function initStage(assets) {
  cv = $('#stage'); ctx = cv.getContext('2d', { alpha: false }); ov = $('#overlay'); octx = ov.getContext('2d'); box = $('#stage-box');
  renderer = new XE.Renderer({ assets, strict: false, quality: 'preview' });
  const fit = () => { const wrap = $('#stage-wrap'); const ww = wrap.clientWidth - 28, wh = wrap.clientHeight - 28; let w = ww, hh = ww * 9 / 16; if (hh > wh) { hh = wh; w = wh * 16 / 9; } box.style.width = Math.floor(w) + 'px'; box.style.height = Math.floor(hh) + 'px'; need = true; };
  new ResizeObserver(fit).observe($('#stage-wrap')); fit();
  ov.addEventListener('mousedown', down); window.addEventListener('mousemove', move); window.addEventListener('mouseup', up); ov.addEventListener('dblclick', dbl);
  ov.addEventListener('mousemove', hover);
  for (const ev of ['doc', 'sel', 'time', 'shot']) on(ev, () => { need = true; });
  $('#preview-q').onchange = () => { need = true; }; $('#safe-area').onchange = () => { need = true; };
  requestAnimationFrame(loop);
}

let lastTs = 0;
function loop(ts) {
  const dt = lastTs ? Math.min(.1, (ts - lastTs) / 1000) : 0; lastTs = ts;
  if (S.playing && S.doc) advance(dt);
  if (need || S.playing) { need = false; draw(); }
  requestAnimationFrame(loop);
}
function advance(dt) {
  const s = curShot(); let t = S.t + dt;
  if (t >= s.duration) {
    if ($('#play-scope').value === 'all' && S.shot < S.doc.shots.length - 1) { const over = t - s.duration; S.shot++; S.t = Math.min(over, curShot().duration); S.sel = []; emit('shot'); emit('sel'); emit('time'); return; }
    S.t = s.duration; stopPlay(); emit('time'); return;
  }
  S.t = t; emit('time');
}
export function togglePlay() { if (!S.doc) return; if (S.playing) stopPlay(); else { if (S.t >= curShot().duration - 1e-3) S.t = 0; S.playing = true; lastTs = 0; $('#btn-play').textContent = '❚❚'; emit('play', true); startAudio(); } }
export function stopPlay() { S.playing = false; $('#btn-play').textContent = '▶'; emit('play', false); stopAudio(); }
// 预览时播放音轨（旁白/配乐）；导出时由 FFmpeg 精确混音（含淡入淡出与音量）
const audios = new Map(); let audioTimers = [];
function startAudio() {
  stopAudio(); if (!S.doc || !S.pid) return; const g0 = globalTime();
  for (const a of (S.doc.tracks && S.doc.tracks.audio) || []) {
    let el = audios.get(a.id); const url = `/pf/${S.pid}/${a.asset}`;
    if (!el || el._url !== url) { el = new Audio(url); el._url = url; el.preload = 'auto'; audios.set(a.id, el); }
    el.volume = Math.max(0, Math.min(1, a.volume ?? 1)); const start = a.start || 0, off = a.offset || 0;
    const go = () => { if (!S.playing) return; const g = globalTime(); const pos = off + Math.max(0, g - start); if (a.duration && g - start > a.duration) return; try { el.currentTime = pos; const pr = el.play(); pr && pr.catch(() => {}); } catch (e) { } };
    if (g0 >= start) go(); else audioTimers.push(setTimeout(go, (start - g0) * 1000));
  }
}
function stopAudio() { audioTimers.forEach(clearTimeout); audioTimers = []; for (const el of audios.values()) { try { el.pause(); } catch (e) { } } }

function draw() {
  const msg = $('#stage-msg');
  if (!S.doc) { msg.style.display = 'grid'; msg.textContent = '打开或新建一个项目开始制作'; ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  msg.style.display = 'none';
  const dpr = devicePixelRatio || 1, q = +$('#preview-q').value || .75; const cw = Math.max(320, Math.min(1920, Math.round(box.clientWidth * dpr * q))), ch = Math.round(cw * 9 / 16);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const ow = Math.round(box.clientWidth * dpr), oh = Math.round(box.clientHeight * dpr); if (ov.width !== ow || ov.height !== oh) { ov.width = ow; ov.height = oh; }
  try { renderer.renderFrame(ctx, S.doc, globalTime(), { noTransition: !S.playing }); } catch (e) { console.error(e); } // 暂停编辑时只显示当前镜头，播放时显示转场
  $('#time-label').textContent = fmtTime(S.t) + ' / ' + fmtTime(curShot().duration);
  drawOverlay();
}

function drawOverlay() {
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, ov.width, ov.height); const k = ov.width / W; octx.setTransform(k, 0, 0, k, 0, 0);
  if ($('#safe-area').checked) { octx.strokeStyle = 'rgba(255,255,255,.28)'; octx.setLineDash([12, 10]); octx.lineWidth = 2 / k; octx.strokeRect(W * .05, H * .05, W * .9, H * .9); octx.strokeRect(W * .1, H * .1, W * .8, H * .8); octx.setLineDash([]); }
  for (const g of guides) { octx.strokeStyle = '#ff5ca8'; octx.lineWidth = 1.5 / k; octx.beginPath(); if (g.x !== undefined) { octx.moveTo(g.x, 0); octx.lineTo(g.x, H); } else { octx.moveTo(0, g.y); octx.lineTo(W, g.y); } octx.stroke(); }
  if (S.playing) return;
  const single = S.sel.length === 1;
  for (const id of S.sel) {
    const c = renderer.corners(S.doc, S.shot, S.t, id); if (!c) continue;
    octx.strokeStyle = '#4ea8ff'; octx.lineWidth = 2 / k; octx.beginPath(); c.pts.forEach(([x, y], i) => (i ? octx.lineTo(x, y) : octx.moveTo(x, y))); octx.closePath(); octx.stroke();
    if (!c.entry.state.visible) { octx.setLineDash([6 / k, 6 / k]); octx.strokeStyle = 'rgba(255,200,90,.9)'; octx.stroke(); octx.setLineDash([]); }
    if (single && c.entry.node.type === 'path' && !(c.entry.state.props.d || '').trim()) { // 路径控制点：可拖动；双击路径附近加点；Alt+点击删点
      for (const [px, py] of pathPoints(c.entry)) { octx.fillStyle = '#ffd166'; octx.strokeStyle = '#6b5520'; octx.lineWidth = 1.5 / k; octx.beginPath(); octx.arc(px, py, 7 / k, 0, 7); octx.fill(); octx.stroke(); }
    }
    if (single && !c.screenSpace) for (const hd of handles(c.pts)) { octx.fillStyle = hd.kind === 'rot' ? '#ffd166' : '#fff'; octx.strokeStyle = '#2a6fcf'; octx.lineWidth = 1.5 / k; octx.beginPath(); if (hd.kind === 'rot') octx.arc(hd.x, hd.y, 7 / k, 0, 7); else octx.rect(hd.x - 5 / k, hd.y - 5 / k, 10 / k, 10 / k); octx.fill(); octx.stroke(); }
  }
}
function handles(pts) {
  const [a, b, c, d] = pts; const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const list = [{ kind: 'nw', p: a, fx: 0, fy: 0 }, { kind: 'ne', p: b, fx: 1, fy: 0 }, { kind: 'se', p: c, fx: 1, fy: 1 }, { kind: 'sw', p: d, fx: 0, fy: 1 },
    { kind: 'n', p: mid(a, b), fx: .5, fy: 0 }, { kind: 'e', p: mid(b, c), fx: 1, fy: .5 }, { kind: 's', p: mid(c, d), fx: .5, fy: 1 }, { kind: 'w', p: mid(d, a), fx: 0, fy: .5 }];
  const top = mid(a, b), cen = mid(a, c); const vx = top[0] - cen[0], vy = top[1] - cen[1], L = Math.hypot(vx, vy) || 1; const k = ov.width / W;
  list.push({ kind: 'rot', p: [top[0] + vx / L * 34 / k, top[1] + vy / L * 34 / k] });
  return list.map(x => ({ ...x, x: x.p[0], y: x.p[1] }));
}

function pathPoints(entry) { const st = entry.state; return (st.props.points || []).map(q => { const p = entry.screen.transformPoint(new DOMPoint(q[0] * st.w, q[1] * st.h)); return [p.x, p.y]; }); }
function pathPointAt(x, y) {
  if (S.sel.length !== 1) return null; const n = findNode(S.sel[0]); if (!n || n.type !== 'path' || (n.props.d || '').trim()) return null;
  const { e } = entryOf(n.id); const k = ov.width / W; const pts = pathPoints(e); const i = pts.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 10 / k); return i >= 0 ? { i, e, n } : null;
}
const toLogical = e => { const r = ov.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
function handleAt(x, y) {
  if (S.sel.length !== 1) return null; const c = renderer.corners(S.doc, S.shot, S.t, S.sel[0]); if (!c || c.screenSpace) return null; const k = ov.width / W; const tol = 9 / k;
  return handles(c.pts).find(hd => Math.hypot(hd.x - x, hd.y - y) < tol) || null;
}
const CURS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', rot: 'grab' };
function hover(e) { if (drag || !S.doc) return; const [x, y] = toLogical(e); const hd = handleAt(x, y); ov.style.cursor = hd ? CURS[hd.kind] : (renderer.hitTest(S.doc, S.shot, S.t, x, y) ? 'move' : 'default'); }

function entryOf(id) { const L = renderer.layout(S.doc, curShot(), S.t); return { L, e: L.map.get(id) }; }
function parentScreen(id, L) { const p = parentOf(id); if (p && p.parent) return L.map.get(p.parent.id).screen; return L.map.get(id).cam; }
function parentScene(id, L) { const p = parentOf(id); if (p && p.parent) return L.map.get(p.parent.id).scene; return new DOMMatrix(); }

function down(e) {
  if (!S.doc || e.button !== 0) return; ov.focus && ov.focus();
  const [x, y] = toLogical(e); const hd = handleAt(x, y);
  if (S.playing) { import('./stage.js').then(m => m.stopPlay()); }
  const pp = pathPointAt(x, y);
  if (pp) {
    if (e.altKey) { if ((pp.n.props.points || []).length > 2) edit('删除路径点', () => { findNode(pp.n.id).props.points.splice(pp.i, 1); }); return; }
    drag = { mode: 'point', id: pp.n.id, i: pp.i, inv: pp.e.screen.inverse(), w: pp.e.state.w, h: pp.e.state.h, start: [x, y], moved: false }; return;
  }
  if (hd) { const id = S.sel[0]; const n = findNode(id); const { L, e: en } = entryOf(id); drag = { mode: hd.kind === 'rot' ? 'rot' : 'resize', hd, id, start: [x, y], n0: structuredClone(n), en, L, moved: false }; return; }
  const id = renderer.hitTest(S.doc, S.shot, S.t, x, y, e.altKey);
  if (!id) { if (!e.shiftKey) select([]); drag = { mode: 'none' }; return; }
  if (e.shiftKey) { select(S.sel.includes(id) ? S.sel.filter(s => s !== id) : [...S.sel, id]); } else if (!S.sel.includes(id)) select([id]);
  const L = renderer.layout(S.doc, curShot(), S.t);
  const items = S.sel.map(sid => { const n = findNode(sid); return n && !n.locked && n.type !== 'connector' ? { id: sid, n0: { x: n.x, y: n.y }, inv: parentScreen(sid, L).inverse() } : null; }).filter(Boolean);
  drag = { mode: 'move', start: [x, y], items, moved: false };
}
function move(e) {
  if (!drag || drag.mode === 'none' || !S.doc) return;
  const [x, y] = toLogical(e); const dx = x - drag.start[0], dy = y - drag.start[1];
  if (!drag.moved && Math.hypot(dx, dy) < 2) return; drag.moved = true;
  if (drag.mode === 'point') {
    const q = drag.inv.transformPoint(new DOMPoint(x, y)); const nx = Math.round(q.x / drag.w * 1000) / 1000, ny = Math.round(q.y / drag.h * 1000) / 1000;
    edit('移动路径点', () => { const n = findNode(drag.id); n.props.points = (n.props.points || []).map((p, j) => (j === drag.i ? [nx, ny] : p)); }, { merge: 'pt' + drag.id + drag.i + drag.start.join() }); return;
  }
  if (drag.mode === 'move') {
    guides = []; let sx = 0, sy = 0;
    if (drag.items.length === 1 && !e.altKey) { // 吸附：画面中心、三分线
      const it = drag.items[0]; const c = renderer.corners(S.doc, S.shot, S.t, it.id);
      if (c) { const cx = c.pts.reduce((a, p) => a + p[0], 0) / 4 + (dx - (drag.lastDx || 0)), cy = c.pts.reduce((a, p) => a + p[1], 0) / 4 + (dy - (drag.lastDy || 0));
        for (const gx of [W / 2, W / 3, W * 2 / 3]) if (Math.abs(cx - gx) < 10) { sx = gx - cx; guides.push({ x: gx }); break; }
        for (const gy of [H / 2, H / 3, H * 2 / 3]) if (Math.abs(cy - gy) < 10) { sy = gy - cy; guides.push({ y: gy }); break; } }
    }
    const fdx = dx + sx, fdy = dy + sy; drag.lastDx = fdx; drag.lastDy = fdy;
    edit('移动', () => {
      for (const it of drag.items) {
        const n = findNode(it.id); const p0 = it.inv.transformPoint(new DOMPoint(drag.start[0], drag.start[1])), p1 = it.inv.transformPoint(new DOMPoint(drag.start[0] + fdx, drag.start[1] + fdy));
        writeProp(n, 'x', Math.round((it.n0.x + p1.x - p0.x) * 10) / 10); writeProp(n, 'y', Math.round((it.n0.y + p1.y - p0.y) * 10) / 10);
      }
    }, { merge: 'drag' + drag.start.join() });
  } else if (drag.mode === 'rot') {
    const c = renderer.corners(S.doc, S.shot, S.t, drag.id); const pts = c.pts; const cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2;
    const a0 = Math.atan2(drag.start[1] - cy, drag.start[0] - cx), a1 = Math.atan2(y - cy, x - cx); let r = drag.n0.rot + (a1 - a0) * 180 / Math.PI;
    if (e.shiftKey) r = Math.round(r / 15) * 15;
    edit('旋转', () => writeProp(findNode(drag.id), 'rot', Math.round(r * 10) / 10), { merge: 'rot' + drag.start.join() });
  } else if (drag.mode === 'resize') {
    const n0 = drag.n0, en = drag.en, L = drag.L; const hd = drag.hd; const st = en.state;
    const loc = en.screen.inverse().transformPoint(new DOMPoint(x, y)); // 盒内坐标
    const ox = 1 - hd.fx, oy = 1 - hd.fy; let w = st.w, hh = st.h;
    if (hd.fx !== .5) w = Math.max(4, (hd.fx === 1 ? loc.x - ox * st.w : ox * st.w - loc.x));
    if (hd.fy !== .5) hh = Math.max(4, (hd.fy === 1 ? loc.y - oy * st.h : oy * st.h - loc.y));
    if (e.shiftKey && hd.fx !== .5 && hd.fy !== .5) { const r = Math.max(w / st.w, hh / st.h); w = st.w * r; hh = st.h * r; }
    const ps = parentScene(drag.id, L); const lmOld = XE.localMatrix(st, n0); const oppOld = ps.multiply(lmOld).transformPoint(new DOMPoint(ox * st.w, oy * st.h));
    const stNew = { ...st, w, h: hh }; const oppNew = ps.multiply(XE.localMatrix(stNew, n0)).transformPoint(new DOMPoint(ox * w, oy * hh));
    const inv = ps.inverse(); const a = inv.transformPoint(oppOld), b = inv.transformPoint(oppNew);
    edit('缩放尺寸', () => { const n = findNode(drag.id); writeProp(n, 'w', Math.round(w)); writeProp(n, 'h', Math.round(hh)); writeProp(n, 'x', Math.round((st.x + a.x - b.x) * 10) / 10); writeProp(n, 'y', Math.round((st.y + a.y - b.y) * 10) / 10); }, { merge: 'rs' + drag.start.join() });
  }
}
function up() { if (drag) { drag = null; guides = []; need = true; } }
function dbl(e) {
  const [x, y] = toLogical(e);
  if (S.sel.length === 1) { const n = findNode(S.sel[0]); if (n && n.type === 'path' && !(n.props.d || '').trim()) {
    const { e: en } = entryOf(n.id); const pts = pathPoints(en); let best = -1, bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1; const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)); const d = Math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay)); if (d < bd) { bd = d; best = i; } }
    if (best >= 0 && bd < 60) { const q = en.screen.inverse().transformPoint(new DOMPoint(x, y)); edit('添加路径点', () => { findNode(n.id).props.points.splice(best + 1, 0, [Math.round(q.x / en.state.w * 1000) / 1000, Math.round(q.y / en.state.h * 1000) / 1000]); }); return; } } } const id = renderer.hitTest(S.doc, S.shot, S.t, x, y, true); if (id) { select([id]); emit('focus-text', id); }
}
