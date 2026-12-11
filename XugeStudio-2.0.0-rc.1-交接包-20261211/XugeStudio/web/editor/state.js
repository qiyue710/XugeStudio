// 编辑器状态、事件、撤销重做与关键帧写入规则。
import * as XE from '../engine/index.js';

export const S = { doc: null, pid: null, path: null, sha: null, dirty: false, shot: 0, sel: [], t: 0, playing: false, undo: [], redo: [], session: null, lib: null, zh: null,
  assets: null, rec: false, clip: null, lastMerge: null, readonly: false };
const bus = new Map();
export const on = (ev, fn) => { (bus.get(ev) || bus.set(ev, []).get(ev)).push(fn); };
export const emit = (ev, ...a) => { for (const fn of bus.get(ev) || []) { try { fn(...a); } catch (e) { console.error(ev, e); } } };

export const curShot = () => (S.doc ? S.doc.shots[S.shot] : null);
export function walk(list, fn, parent = null) { for (const n of list || []) { if (fn(n, parent) === false) return false; if (n.children && walk(n.children, fn, n) === false) return false; } }
export function findNode(id, list) { let r = null; walk(list || (curShot() || {}).layers, n => { if (n.id === id) { r = n; return false; } }); return r; }
export function parentOf(id, list) {
  const root = list || (curShot() || {}).layers || []; let r = null;
  const rec = (arr, parent) => { arr.forEach((n, i) => { if (r) return; if (n.id === id) r = { parent, list: arr, index: i }; else if (n.children) rec(n.children, n); }); };
  rec(root, null); return r;
}
export const selNodes = () => S.sel.map(id => findNode(id)).filter(Boolean);
export const palette = () => XE.styleOf(S.doc, curShot()).colors;

// 修改文档：自动记录撤销；merge 相同键的连续修改（拖动滑块）合并为一步
export function edit(label, fn, opts = {}) {
  if (!S.doc || S.readonly) return;
  const now = Date.now();
  const merging = opts.merge && S.lastMerge && S.lastMerge.key === opts.merge && now - S.lastMerge.t < 900;
  if (!merging) { S.undo.push({ label, doc: JSON.stringify(S.doc), shot: S.shot, sel: [...S.sel] }); if (S.undo.length > 120) S.undo.shift(); S.redo = []; }
  S.lastMerge = opts.merge ? { key: opts.merge, t: now } : null;
  fn(S.doc);
  if (S.shot >= S.doc.shots.length) S.shot = Math.max(0, S.doc.shots.length - 1); // 删除末尾镜头后保持索引有效
  S.dirty = true; emit('doc', label, opts);
}
export function undo() {
  const u = S.undo.pop(); if (!u) return false;
  S.redo.push({ label: u.label, doc: JSON.stringify(S.doc), shot: S.shot, sel: [...S.sel] });
  S.doc = JSON.parse(u.doc); S.shot = Math.min(u.shot, S.doc.shots.length - 1); S.sel = u.sel.filter(id => findNode(id)); S.dirty = true; S.lastMerge = null;
  emit('doc', '撤销：' + u.label, { structural: true }); emit('sel'); return u.label;
}
export function redo() {
  const r = S.redo.pop(); if (!r) return false;
  S.undo.push({ label: r.label, doc: JSON.stringify(S.doc), shot: S.shot, sel: [...S.sel] });
  S.doc = JSON.parse(r.doc); S.shot = Math.min(r.shot, S.doc.shots.length - 1); S.sel = r.sel.filter(id => findNode(id)); S.dirty = true; S.lastMerge = null;
  emit('doc', '重做：' + r.label, { structural: true }); emit('sel'); return r.label;
}
export function select(ids, add = false) { ids = (Array.isArray(ids) ? ids : [ids]).filter(Boolean); S.sel = add ? [...new Set([...S.sel, ...ids])] : ids; emit('sel'); }
export function setShot(i) { if (!S.doc) return; S.shot = Math.max(0, Math.min(S.doc.shots.length - 1, i)); S.sel = []; S.t = Math.min(S.t, curShot().duration); emit('shot'); emit('sel'); emit('time'); }
export function setTime(t) { const s = curShot(); if (!s) return; S.t = Math.max(0, Math.min(s.duration, t)); emit('time'); }
export const shotStart = i => S.doc.shots.slice(0, i).reduce((a, s) => a + s.duration, 0);
export const globalTime = () => shotStart(S.shot) + S.t;

// ---- 属性读写（含关键帧规则）
const FX_KEY = { 'fx.glow': 'glow', 'fx.shadow': 'shadow', 'fx.blur': 'blur', 'fx.tint': 'tint' };
export const keyPath = path => FX_KEY[path] || path;
export function getDeep(o, path) { return path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o); }
export function setDeep(o, path, v) { const ks = path.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null || typeof a[ks[i]] !== 'object') a[ks[i]] = {}; a = a[ks[i]]; } a[ks[ks.length - 1]] = v; }
export function animatable(node, path) {
  const kp = keyPath(path);
  if (XE.BASE_ANIM.includes(kp)) return true;
  if (kp.startsWith('props.')) { const d = XE.component(node.type); const p = d && d.props.find(q => q.key === kp.slice(6)); return !!(p && p.anim !== false && ['number', 'int', 'color'].includes(p.type)); }
  return false;
}
export function hasTrack(node, path) { const t = node.keys && node.keys[keyPath(path)]; return !!(t && t.length); }
export function keyAt(node, path, t) { const tr = node.keys && node.keys[keyPath(path)]; if (!tr) return -1; const eps = .5 / (S.doc.fps || 24); return tr.findIndex(k => Math.abs(k[0] - t) < eps); }
// 节点在当前时间的“显示值”（有关键帧时取插值结果）
export function liveValue(node, path) {
  const kp = keyPath(path);
  if (hasTrack(node, path)) { const st = XE.evalNode({ ...node, anim: [], hidden: false, start: 0, end: 0 }, S.t, curShot(), palette()); if (kp.startsWith('props.')) return st.props[kp.slice(6)]; return st[kp]; }
  return getDeep(node, path);
}
export function writeProp(node, path, value) {
  const kp = keyPath(path);
  if (animatable(node, path) && (S.rec || hasTrack(node, path))) {
    node.keys = node.keys || {}; let tr = node.keys[kp];
    if (!tr || !tr.length) { const old = getDeep(node, path); tr = node.keys[kp] = []; if (S.t > 1e-6 && old !== undefined) tr.push([0, old, 'inOut']); }
    const i = keyAt(node, path, S.t);
    if (i >= 0) tr[i][1] = value; else { tr.push([+S.t.toFixed(4), value, 'inOut']); tr.sort((a, b) => a[0] - b[0]); }
    if (!hasTrackBase(node, path)) setDeep(node, path, value);
  } else setDeep(node, path, value);
}
function hasTrackBase(node, path) { return getDeep(node, path) !== undefined; }
export function toggleKey(node, path) {
  const kp = keyPath(path); node.keys = node.keys || {}; const tr = node.keys[kp] || [];
  const i = keyAt(node, path, S.t);
  if (i >= 0) { tr.splice(i, 1); if (!tr.length) delete node.keys[kp]; }
  else { const v = liveValue(node, path); tr.push([+S.t.toFixed(4), v, 'inOut']); tr.sort((a, b) => a[0] - b[0]); node.keys[kp] = tr; }
}
export function cloneWithNewIds(n) {
  const c = structuredClone(n); const map = new Map();
  walk([c], x => { const old = x.id; x.id = XE.uid(x.type === 'group' ? 'g' : 'n'); map.set(old, x.id); });
  walk([c], x => { if (x.props) { for (const k of ['from', 'to', 'target']) if (typeof x.props[k] === 'string' && map.has(x.props[k])) x.props[k] = map.get(x.props[k]); } if (x.mask && map.has(x.mask)) x.mask = map.get(x.mask); if (x.follow && map.has(x.follow.path)) x.follow.path = map.get(x.follow.path); });
  return c;
}
