// 界面工具：元素创建、对话框、提示、弹出菜单、取色器。
import * as XE from '../engine/index.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v; else if (v === true) e.setAttribute(k, ''); else e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
export function toast(msg, kind = '', ms = 3200) {
  const t = h('div', { class: 'toast ' + kind }, msg); $('#toasts').append(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 320); }, ms);
}
export function status(msg) { $('#status-msg').textContent = msg; }

// 模态框：返回 Promise，按钮 value 作为结果
export function modal({ title, body, buttons = [{ label: '关闭', value: null }], wide = false, onOpen }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    const close = v => { back.remove(); document.removeEventListener('keydown', esc); resolve(v); };
    const esc = e => { if (e.key === 'Escape') close(null); };
    const foot = h('div', { class: 'foot' }, buttons.map(b => h('button', { class: 'btn ' + (b.cls || ''), onclick: async () => { if (b.action) { const r = await b.action(); if (r === false) return; close(r === undefined ? b.value : r); } else close(b.value); } }, b.label)));
    const m = h('div', { class: 'modal' + (wide ? ' wide' : '') }, h('h3', {}, title), h('div', { class: 'body' }, body), buttons.length ? foot : null);
    const back = h('div', { class: 'back', onmousedown: e => { if (e.target === back) close(null); } }, m);
    root.append(back); document.addEventListener('keydown', esc);
    m._close = close; onOpen && onOpen(m, close);
  });
}
export async function confirmBox(title, text, ok = '确定', cls = 'primary') {
  return await modal({ title, body: h('div', {}, text), buttons: [{ label: '取消', value: false }, { label: ok, value: true, cls }] });
}
export async function promptBox(title, label, value = '') {
  const inp = h('input', { type: 'text', value, style: { width: '100%' } });
  const r = await modal({ title, body: h('div', {}, h('div', { class: 'hint' }, label), inp), buttons: [{ label: '取消', value: null }, { label: '确定', cls: 'primary', action: () => inp.value.trim() || false }], onOpen: () => setTimeout(() => { inp.focus(); inp.select(); }, 30) });
  return r;
}
// 弹出菜单
let popupOpen = null;
export function popup(anchor, items) {
  closePopup();
  const r = anchor.getBoundingClientRect(); const box = h('div', { class: 'popup' });
  for (const it of items) {
    if (it === '-') { box.append(h('div', { class: 'msep' })); continue; }
    box.append(h('div', { class: 'mi' + (it.disabled ? ' dis' : ''), onclick: () => { closePopup(); it.action && it.action(); } }, h('span', {}, it.label), it.key ? h('span', { class: 'k' }, it.key) : null));
  }
  $('#popup-root').append(box);
  const bw = box.offsetWidth, bh = box.offsetHeight; let x = r.left, y = r.bottom + 4;
  if (x + bw > innerWidth - 8) x = innerWidth - bw - 8; if (y + bh > innerHeight - 8) y = Math.max(8, r.top - bh - 4);
  box.style.left = x + 'px'; box.style.top = y + 'px'; popupOpen = box;
  setTimeout(() => document.addEventListener('mousedown', outside), 0);
  function outside(e) { if (!box.contains(e.target)) closePopup(); }
  box._outside = outside; return box;
}
export function closePopup() { if (popupOpen) { document.removeEventListener('mousedown', popupOpen._outside); popupOpen.remove(); popupOpen = null; } }

// 颜色控件：风格令牌（主色/辅色…）或自定义色
export function colorControl(value, onChange, palette, allowEmpty = false) {
  const sw = h('div', { class: 'swatch', title: '点击选择颜色' }, h('i')); const lab = h('span', { class: 'muted small' });
  const paint = v => { const tk = XE.tokenId(v); const css = !v || v === 'none' ? 'transparent' : XE.colorCSS(v, palette()); sw.firstChild.style.background = css; lab.textContent = v ? (tk ? XE.TOKENS[tk] : v === 'none' ? '无' : v) : '（默认）'; };
  paint(value);
  sw.onclick = () => {
    const pal = palette(); const box = popup(sw, []); box.innerHTML = ''; box.style.width = '250px';
    box.append(h('div', { class: 'hint' }, '风格色（随风格自动变化）'));
    const grid = h('div', { class: 'tokens' });
    for (const [k, nm] of Object.entries(XE.TOKENS)) grid.append(h('div', { class: 'tk', title: nm, style: { background: pal[k] }, onclick: () => { value = k; paint(k); onChange(k); closePopup(); } }));
    box.append(grid);
    const hex = h('input', { type: 'text', value: XE.tokenId(value) || !value ? '' : value, placeholder: '#RRGGBB', style: { width: '90px' } });
    const native = h('input', { type: 'color', value: (() => { const c = XE.colorRGBA(value || 'accent', pal); return '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); })() });
    native.oninput = () => { hex.value = native.value; value = native.value; paint(value); onChange(value); };
    hex.onchange = () => { if (XE.parseColor(hex.value)) { value = hex.value; paint(value); onChange(value); } };
    box.append(h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', { class: 'muted small' }, '自定义'), native, hex,
      allowEmpty ? h('button', { class: 'btn small ghost', onclick: () => { value = ''; paint(''); onChange(''); closePopup(); } }, '无') : null));
  };
  const wrap = h('div', { class: 'ctl' }, sw, lab); wrap.set = v => { value = v; paint(v); }; return wrap;
}

export function fmtTime(t) { const m = Math.floor(t / 60), s = t - m * 60; return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0'); }
export function debounce(fn, ms) { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; }
export function download(name, text, type = 'application/json') { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
export function pickFiles(accept, multiple = true) {
  return new Promise(res => { const i = h('input', { type: 'file', accept, multiple, style: { display: 'none' } }); i.onchange = () => { res([...i.files]); i.remove(); }; document.body.append(i); i.click(); });
}
