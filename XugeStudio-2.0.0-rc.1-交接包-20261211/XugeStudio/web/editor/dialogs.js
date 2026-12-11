// 对话框：开始页、新建/打开/恢复、AI 场景导入、导出视频、音轨与字幕、历史版本、帮助。
import * as XE from '../engine/index.js';
import { S, emit, curShot, edit, setShot } from './state.js';
import { $, h, modal, toast, confirmBox, promptBox, fmtTime, pickFiles, download, status } from './ui.js';
import { api, upload } from './api.js';
import { openProject, newProjectFromDoc, saveProject } from './app.js';
import { importAssets } from './panels.js';

// ---------------------------------------------------------------- 开始页
export async function showHome() {
  let data; try { data = await api('/api/projects'); } catch (e) { toast(e.message, 'bad'); return; }
  const grid = h('div', { class: 'proj-grid' });
  for (const p of data.projects) {
    grid.append(h('div', { class: 'proj' + (p.broken ? ' broken' : ''), onclick: () => { close(); openProject(p.pid || null, p.path); } },
      h('b', {}, p.name), h('div', { class: 'muted small' }, p.broken ? '无法读取：' + p.broken : `${p.shots} 个镜头 · ${fmtTime(p.duration || 0)} · ${p.schema === 1 ? '1.0 旧工程（打开时自动转换）' : '2.0'}`),
      h('div', { class: 'muted small' }, '修改于 ' + (p.modified || '')), p.exports && p.exports.length ? h('div', { class: 'small', style: { color: '#7fd1a8' } }, '成片 ' + p.exports.length + ' 部') : null));
  }
  const ex = (S.lib && S.lib.examples || []).filter(e => !e.file.includes('00_'));
  const exGrid = h('div', { class: 'proj-grid' }, ex.map(e => h('div', { class: 'proj', onclick: async () => { close(); const d = await (await fetch('/' + e.file)).json(); await newProjectFromDoc(d, d.name); } }, h('b', {}, e.name), h('div', { class: 'muted small' }, e.desc || '示例'))));
  let close;
  const body = h('div', {},
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' } },
      h('button', { class: 'btn primary', onclick: () => { close(); newProjectDialog(); } }, '＋ 新建项目'),
      h('button', { class: 'btn', onclick: () => { close(); openFolderDialog(); } }, '打开其他位置的项目…'),
      h('button', { class: 'btn', onclick: () => { close(); restoreDialog(); } }, '从备份恢复…'),
      h('button', { class: 'btn ghost', onclick: () => { close(); importWorkbook(); } }, '导入 1.0 分镜工作簿…'),
      h('button', { class: 'btn ghost', onclick: () => { close(); aiImportDialog(true); } }, '用 AI 场景描述新建…')),
    h('h4', {}, '我的项目', h('span', { class: 'muted small' }, '　' + data.dir)), data.projects.length ? grid : h('div', { class: 'empty' }, '还没有项目'),
    ex.length ? [h('h4', {}, '示例工程（以副本打开，可随意修改）'), exGrid] : null);
  await modal({ title: '叙格动画工作室 · 开始', body, wide: true, buttons: S.doc ? [{ label: '关闭', value: null }] : [], onOpen: (m, c) => { close = c; } });
}
export async function newProjectDialog() {
  const name = h('input', { type: 'text', value: '新项目', style: { width: '100%' } });
  const style = h('select', {}, Object.keys(XE.STYLES).map(k => h('option', {}, k)));
  const r = await modal({ title: '新建项目', body: h('div', {}, h('div', { class: 'row' }, h('label', {}, '项目名称'), h('div', { class: 'ctl' }, name), h('span')), h('div', { class: 'row' }, h('label', {}, '风格'), h('div', { class: 'ctl' }, style), h('span')),
    h('div', { class: 'hint' }, '画面 1920×1080、每秒 24 帧。新项目保存在“我的项目”文件夹里，素材会复制进项目，整个文件夹可以直接拷贝迁移。')),
    buttons: [{ label: '取消', value: null }, { label: '创建', cls: 'primary', action: () => name.value.trim() ? { name: name.value.trim(), style: style.value } : false }], onOpen: () => setTimeout(() => { name.focus(); name.select(); }, 30) });
  if (!r) return; const d = XE.newScene(r.name, r.style); await newProjectFromDoc(d, r.name);
}
export async function openFolderDialog() {
  let cur = ''; let close; const list = h('div'); const pathLab = h('div', { class: 'hint' });
  const go = async dir => { try { const r = await api('/api/fs/list?dir=' + encodeURIComponent(dir || '')); cur = r.dir; pathLab.textContent = r.dir || '此电脑'; list.innerHTML = '';
    if (r.parent !== null && r.parent !== undefined) list.append(h('div', { class: 'layer-item', onclick: () => go(r.parent) }, '⬆ 上一级'));
    for (const e of r.entries) list.append(h('div', { class: 'layer-item', onclick: () => e.project ? (close(), openProject(null, e.path)) : go(e.path) }, e.project ? '🎬 ' : '📁 ', h('span', { class: 'nm' }, e.name), e.project ? h('span', { class: 'ty' }, '项目，点击打开') : null)); } catch (e) { toast(e.message, 'bad'); } };
  modal({ title: '打开项目文件夹', body: h('div', {}, pathLab, h('div', { style: { maxHeight: '55vh', overflow: 'auto' } }, list)), onOpen: (m, c) => { close = c; go(S.session.projectsDir); } });
}
export async function restoreDialog() {
  const p = await promptBox('从备份恢复', '备份 ZIP 文件的完整路径（备份默认在项目的 exports/backups 文件夹里）', ''); if (!p) return;
  try { status('正在校验并恢复备份…'); const r = await api('/api/project/restore', { zip: p }); toast('已恢复为新项目：' + r.path, 'ok'); await openProject(r.pid, r.path); } catch (e) { toast('恢复失败：' + e.message, 'bad', 8000); } finally { status('就绪'); }
}
async function importWorkbook() {
  const [f] = await pickFiles('.xlsx', false); if (!f) return;
  try { const r = await upload('/api/import/xlsx?name=' + encodeURIComponent(f.name.replace(/\.xlsx$/i, '')), f); const { doc } = XE.migrateLegacy(r.doc, {}); await newProjectFromDoc(doc, doc.name); toast('已按 1.0 工作簿创建项目', 'ok'); }
  catch (e) { toast('导入失败：' + e.message, 'bad', 8000); }
}

// ---------------------------------------------------------------- AI 场景导入
export async function aiImportDialog(asNew = false) {
  const ta = h('textarea', { rows: 14, spellcheck: false, placeholder: '把普通 AI 按《AI 场景规范》生成的 JSON 粘贴到这里，或点“打开文件”。' });
  const res = h('div'); let checked = null;
  const mode = h('select', {}, [h('option', { value: 'new', selected: asNew || !S.doc }, '作为新项目'), ...(S.doc ? [h('option', { value: 'append' }, '追加到当前项目末尾'), h('option', { value: 'replace' }, '替换当前项目的全部镜头')] : [])]);
  const iconExists = id => { const [s, nm] = id.split(':'); const d = S.assets.iconSet(s); return d ? !!d.icons[nm] : undefined; };
  const suggest = id => { const nm = id.split(':')[1] || ''; for (const s of ['tb', 'pi', 'md']) { const d = S.assets.iconSet(s); if (!d) continue; const hit = Object.keys(d.icons).find(k => k === nm || k.startsWith(nm) || nm.startsWith(k)); if (hit) return s + ':' + hit; } return null; };
  const check = async () => {
    for (const s of ['tb', 'pi', 'md', 'fc']) await S.assets.loadIconSet(s).catch(() => {});
    let txt = ta.value.trim(); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(txt); if (m) txt = m[1];
    const r = XE.validateScene(txt, { iconExists, iconSuggest: suggest, assetsOptional: false });
    res.innerHTML = '';
    if (!r.doc) { res.append(...r.issues.map(i => h('div', { class: 'issue error' }, i.msg))); checked = null; return; }
    if (r.legacy) { const mm = XE.migrateLegacy(r.doc, {}); r.doc = mm.doc; }
    const err = r.issues.filter(i => i.level === 'error'), fix = r.issues.filter(i => i.level === 'fix'), warn = r.issues.filter(i => i.level === 'warn');
    const dur = r.doc.shots.reduce((a, s) => a + s.duration, 0);
    res.append(h('div', { class: 'hint' }, `解析成功：${r.doc.shots.length} 个镜头，共 ${fmtTime(dur)}。错误 ${err.length} 项，已自动修正 ${fix.length} 项，提示 ${warn.length} 项。`));
    for (const i of [...err, ...fix, ...warn].slice(0, 200)) res.append(h('div', { class: 'issue ' + i.level }, h('b', {}, { error: '错误　', fix: '已修正　', warn: '提示　' }[i.level]), i.where + '：' + i.msg));
    if (err.length) res.append(h('div', { class: 'hint' }, '有错误的场景仍可导入：缺失的素材请在“我的素材”里导入后重新选择；未知组件会显示为占位框。也可以把上面的错误原文发给 AI，请它修改后再粘贴。'));
    checked = r;
  };
  const copyBtn = h('button', { class: 'btn small', onclick: async () => { try { const t = await buildAISpec(); await copyText(t); toast(`已复制《AI 场景规范》（${Math.round(t.length / 1000)} 千字，含全部组件，扩展组件也已收录）。粘贴给任意聊天 AI，再附上你的分镜即可`, 'ok', 6000); } catch (e) { toast('复制失败：' + e.message, 'bad'); } } }, '复制给 AI 的说明书');
  const saveBtn = h('button', { class: 'btn small ghost', onclick: async () => { const t = await buildAISpec(); download('AI场景规范.md', t, 'text/markdown'); } }, '另存说明书');
  const fileBtn = h('button', { class: 'btn small ghost', onclick: async () => { const [f] = await pickFiles('.json,.txt', false); if (f) { ta.value = await f.text(); check(); } } }, '打开文件');
  const body = h('div', {}, h('div', { class: 'hint' }, '做法：① 点“复制给 AI 的说明书”，粘贴到任意聊天 AI（不需要付费 API）；② 再把你的分镜/讲稿发给它，请它“按说明书输出场景 JSON”；③ 把 AI 的回答粘贴到下面，点“检查”。'),
    h('div', { style: { display: 'flex', gap: '6px', marginBottom: '6px' } }, copyBtn, saveBtn, fileBtn, h('button', { class: 'btn small', onclick: check }, '检查'), h('span', { class: 'grow' }), h('span', { class: 'muted small' }, '导入方式 '), mode), ta, res);
  await modal({ title: 'AI 场景导入', body, wide: true, buttons: [{ label: '取消', value: null }, { label: '导入', cls: 'primary', action: async () => {
    if (!checked) await check(); if (!checked) return false;
    const doc = checked.doc;
    if (mode.value === 'new' || !S.doc) await newProjectFromDoc(doc, doc.name);
    else if (mode.value === 'append') { const base = S.doc.shots.length; edit('追加 AI 场景', d => { for (const [k, v] of Object.entries(doc.assets || {})) d.assets[k] = d.assets[k] || v; d.shots.push(...doc.shots); }, { structural: true }); setShot(base); }
    else { edit('替换为 AI 场景', d => { d.shots = doc.shots; d.style = doc.style; d.tracks = doc.tracks; Object.assign(d.assets, doc.assets || {}); }, { structural: true }); setShot(0); }
    toast('已导入 AI 场景', 'ok'); return true; } }] });
}

// ---------------------------------------------------------------- 导出视频
export async function exportDialog() {
  if (!S.doc) return toast('请先打开项目');
  const v = XE.validateScene(S.doc, { assetsOptional: false });
  const errs = v.issues.filter(i => i.level === 'error');
  const nm = h('input', { type: 'text', value: S.doc.name + '-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''), style: { width: '100%' } });
  const res = h('select', {}, [['1080', '1080p（1920×1080）成片'], ['720', '720p（1280×720）'], ['540', '540p（960×540）快速检查']].map(([v, t]) => h('option', { value: v }, t)));
  const q = h('select', {}, [['final', '成片质量（较慢）'], ['preview', '快速预览（较快、文件较大）']].map(([v, t]) => h('option', { value: v }, t)));
  const range = h('select', {}, [h('option', { value: 'all' }, `全片（${S.doc.shots.length} 个镜头，${fmtTime(S.doc.shots.reduce((a, s) => a + s.duration, 0))}）`), h('option', { value: 'shot' }, `仅当前镜头「${curShot().name}」`)]);
  const prog = h('div', { class: 'progress' }, h('i')); const msg = h('div', { class: 'hint' }, errs.length ? '' : '导出在后台进行，期间可以继续编辑（导出的是点击时的版本）。');
  const err = errs.length ? h('div', {}, h('div', { class: 'issue error' }, `场景有 ${errs.length} 处错误，需要先修正：`), ...errs.slice(0, 8).map(e => h('div', { class: 'issue error' }, e.where + '：' + e.msg))) : null;
  let job = null, timer = null, closeFn;
  const start = async () => {
    if (errs.length) return false; if (job) return false;
    const opts = { name: nm.value.trim(), height: +res.value, quality: q.value }; if (range.value === 'shot') { opts.fromShot = S.shot; opts.toShot = S.shot; }
    try { job = await api('/api/export', { pid: S.pid, doc: v.doc, options: opts }); } catch (e) { msg.textContent = '无法开始：' + e.message; return false; }
    timer = setInterval(async () => { try { const j = await api('/api/job?id=' + job.id); prog.firstChild.style.width = j.progress + '%'; msg.textContent = j.message;
      if (['done', 'failed', 'cancelled'].includes(j.state)) { clearInterval(timer); timer = null; job = null;
        if (j.state === 'done') { msg.innerHTML = ''; msg.append('已完成：' + j.result.name + '　用时 ' + j.elapsed + ' 秒　', h('button', { class: 'btn small', onclick: () => api('/api/open', { path: j.result.file.replace(/[\\/][^\\/]+$/, '') }).catch(e => toast(e.message, 'bad')) }, '打开所在文件夹')); toast('导出完成：' + j.result.name, 'ok', 6000); }
        else if (j.state === 'failed') { msg.textContent = j.message; toast(j.message, 'bad', 8000); } } } catch (e) { } }, 700);
    return false;
  };
  await modal({ title: '导出视频', body: h('div', {}, err, h('div', { class: 'row' }, h('label', {}, '文件名'), h('div', { class: 'ctl' }, nm), h('span', { class: 'muted small' }, '.mp4')),
    h('div', { class: 'row' }, h('label', {}, '画面'), h('div', { class: 'ctl' }, res), h('span')), h('div', { class: 'row' }, h('label', {}, '质量'), h('div', { class: 'ctl' }, q), h('span')), h('div', { class: 'row' }, h('label', {}, '范围'), h('div', { class: 'ctl' }, range), h('span')),
    h('div', { class: 'hint' }, '成片保存在项目的 exports 文件夹；有字幕时同时生成同名 .srt 字幕文件。不会覆盖已有同名成片。'), prog, msg),
    buttons: [{ label: '取消导出', action: async () => { if (job) { await api('/api/job/cancel', { id: job.id }); msg.textContent = '正在取消…'; return false; } return true; } }, { label: '开始导出', cls: 'primary', action: start }, { label: '关闭', value: null }], onOpen: (m, c) => { closeFn = c; } });
  if (timer) { /* 对话框关闭后继续在状态栏显示进度 */ const id = job && job.id; const t2 = setInterval(async () => { if (!id) return clearInterval(t2); try { const j = await api('/api/job?id=' + id); status('导出：' + j.message); if (['done', 'failed', 'cancelled'].includes(j.state)) { clearInterval(t2); clearInterval(timer); if (j.state === 'done') toast('导出完成：' + j.result.name, 'ok', 8000); } } catch (e) { clearInterval(t2); } }, 1500); }
}

// ---------------------------------------------------------------- 音轨与字幕
export function addAudioTrack(key) { edit('加入音轨', d => { d.tracks.audio.push({ id: XE.uid('a'), asset: key, start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: .5, label: (d.assets[key] || {}).name || '音轨' }); }); toast('已加入音轨，可在“音轨与字幕”里调整开始时间与音量', 'ok'); }
export async function audioDialog() {
  if (!S.doc) return toast('请先打开项目');
  const body = h('div'); const render = () => {
    body.innerHTML = ''; const d = S.doc;
    body.append(h('h4', {}, '音轨（旁白、配乐、音效）'), h('div', { class: 'hint' }, '时间均为全片时间（秒）。“素材起点”可跳过声音开头的空白。'));
    const tb = h('table', { class: 'grid' }, h('tr', {}, ...['声音', '开始', '素材起点', '音量', '淡入', '淡出', ''].map(t => h('td', { class: 'muted small' }, t))));
    d.tracks.audio.forEach((a, i) => { const num = (k, step = .1) => { const inp = h('input', { type: 'number', step, value: a[k] ?? 0 }); inp.onchange = () => edit('修改音轨', dd => { dd.tracks.audio[i][k] = +inp.value; }); return h('td', {}, inp); };
      tb.append(h('tr', {}, h('td', {}, (d.assets[a.asset] || {}).name || a.asset), num('start'), num('offset'), num('volume', .05), num('fadeIn'), num('fadeOut'), h('td', { class: 'del', onclick: () => { edit('删除音轨', dd => { dd.tracks.audio.splice(i, 1); }); render(); } }, '×'))); });
    body.append(tb, h('div', { style: { display: 'flex', gap: '6px', margin: '6px 0 14px' } }, h('button', { class: 'btn small', onclick: async () => { const ks = await importAssets('audio'); ks.forEach(addAudioTrack); render(); } }, '导入声音并加入音轨'),
      ...Object.entries(d.assets).filter(([k, m]) => m.kind === 'audio' && !d.tracks.audio.some(a => a.asset === k)).map(([k, m]) => h('button', { class: 'btn small ghost', onclick: () => { addAudioTrack(k); render(); } }, '＋ ' + m.name))));
    body.append(h('h4', {}, '字幕'));
    const cs = d.captionStyle || {};
    body.append(h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } }, h('label', {}, h('input', { type: 'checkbox', checked: cs.enabled !== false, onchange: e => edit('字幕显示', dd => { dd.captionStyle.enabled = e.target.checked; }) }), ' 在画面中显示（烧录）'),
      h('span', { class: 'muted small' }, '字号'), (() => { const i = h('input', { type: 'number', value: cs.size || 44, style: { width: '64px' } }); i.onchange = () => edit('字幕字号', dd => { dd.captionStyle.size = +i.value; }); return i; })(),
      h('label', {}, h('input', { type: 'checkbox', checked: cs.box !== false, onchange: e => edit('字幕底框', dd => { dd.captionStyle.box = e.target.checked; }) }), ' 半透明底框'),
      h('select', { onchange: e => edit('字幕位置', dd => { dd.captionStyle.position = e.target.value; }) }, [h('option', { value: 'bottom', selected: cs.position !== 'top' }, '底部'), h('option', { value: 'top', selected: cs.position === 'top' }, '顶部')])));
    const ct = h('table', { class: 'grid' }, h('tr', {}, ...['开始', '结束', '文字', ''].map(t => h('td', { class: 'muted small' }, t))));
    d.tracks.captions.forEach((c, i) => { const num = k => { const inp = h('input', { type: 'number', step: .1, value: c[k], style: { width: '70px' } }); inp.onchange = () => edit('修改字幕', dd => { dd.tracks.captions[i][k] = +inp.value; dd.tracks.captions.sort((a, b) => a.start - b.start); }); return h('td', {}, inp); };
      const tx = h('input', { type: 'text', value: c.text }); tx.onchange = () => edit('修改字幕', dd => { dd.tracks.captions[i].text = tx.value; });
      ct.append(h('tr', {}, num('start'), num('end'), h('td', {}, tx), h('td', { class: 'del', onclick: () => { edit('删除字幕', dd => { dd.tracks.captions.splice(i, 1); }); render(); } }, '×'))); });
    body.append(ct, h('div', { style: { display: 'flex', gap: '6px', margin: '6px 0' } },
      h('button', { class: 'btn small', onclick: () => { const t0 = S.doc.shots.slice(0, S.shot).reduce((a, s) => a + s.duration, 0) + S.t; edit('添加字幕', dd => { dd.tracks.captions.push({ start: +t0.toFixed(2), end: +(t0 + 2.5).toFixed(2), text: '新字幕' }); dd.tracks.captions.sort((a, b) => a.start - b.start); }); render(); } }, '＋ 在当前时间添加'),
      h('button', { class: 'btn small ghost', onclick: async () => { const [f] = await pickFiles('.srt', false); if (!f) return; const caps = parseSRT(await f.text()); edit('导入字幕', dd => { dd.tracks.captions = caps; }); render(); toast(`已导入 ${caps.length} 条字幕`, 'ok'); } }, '导入 SRT'),
      h('button', { class: 'btn small ghost', onclick: () => { autoCaptions(); render(); } }, '按镜头备注自动生成'),
      h('button', { class: 'btn small ghost', onclick: () => download(S.doc.name + '.srt', toSRT(S.doc.tracks.captions), 'text/plain') }, '另存 SRT')));
  };
  render(); await modal({ title: '音轨与字幕', body, wide: true });
}
function parseSRT(t) { const out = []; for (const b of t.replace(/\r/g, '').split(/\n\s*\n/)) { const m = /(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)\s*\n([\s\S]*)/.exec(b); if (!m) continue; const ts = (a, b2, c, d) => +a * 3600 + +b2 * 60 + +c + +d / 1000; out.push({ start: ts(m[1], m[2], m[3], m[4]), end: ts(m[5], m[6], m[7], m[8]), text: m[9].trim() }); } return out; }
function toSRT(caps) { const ts = t => { const ms = Math.round(t * 1000); const hh = Math.floor(ms / 3600000), mm = Math.floor(ms / 60000) % 60, ss = Math.floor(ms / 1000) % 60; return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; }; return caps.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`).join('\n'); }
function autoCaptions() {
  const caps = []; let t0 = 0;
  for (const s of S.doc.shots) { const txt = (s.notes || '').trim(); if (txt) { const parts = txt.split(/(?<=[。！？!?；;])\s*/).map(x => x.trim()).filter(Boolean); const total = parts.reduce((a, p) => a + p.length, 0) || 1; let t = t0 + .2; const span = s.duration - .4;
    for (const p of parts) { const d = Math.max(.8, span * p.length / total); caps.push({ start: +t.toFixed(2), end: +Math.min(t0 + s.duration - .05, t + d).toFixed(2), text: p }); t += d; } } t0 += s.duration; }
  if (!caps.length) return toast('镜头备注里没有文字。可在每个镜头的“备注/旁白”中写讲稿。');
  edit('自动生成字幕', d => { d.tracks.captions = caps; }); toast(`已按镜头备注生成 ${caps.length} 条字幕（按字数分配时长，可再微调）`, 'ok', 5000);
}

// ---------------------------------------------------------------- 其他
export async function historyDialog() {
  const r = await api('/api/project/history?pid=' + S.pid); const list = h('div');
  if (!r.items.length) list.append(h('div', { class: 'empty' }, '还没有历史版本。每次保存都会自动保留上一版（最多 30 份）。'));
  let close; for (const it of r.items) list.append(h('div', { class: 'asset-item' }, h('div', { class: 'nm' }, it.time), h('button', { class: 'btn small', onclick: async () => { const d = await api('/api/project/history/load', { pid: S.pid, file: it.file }); const v = XE.validateScene(d.doc); edit('恢复历史版本', dd => { Object.keys(dd).forEach(k => delete dd[k]); Object.assign(dd, v.doc); }, { structural: true }); setShot(0); toast('已载入该版本（保存后生效，可撤销）', 'ok'); close(); } }, '载入此版本')));
  await modal({ title: '历史版本', body: list, onOpen: (m, c) => { close = c; } });
}
export async function settingsDialog() {
  const d = S.doc; const nm = h('input', { type: 'text', value: d.name }); const fps = h('select', {}, [24, 25, 30, 50, 60].map(v => h('option', { selected: d.fps === v }, v)));
  const st = h('select', {}, Object.keys(XE.STYLES).map(k => h('option', { selected: d.style === k }, k)));
  const r = await modal({ title: '项目设置', body: h('div', {}, h('div', { class: 'row' }, h('label', {}, '项目名称'), h('div', { class: 'ctl' }, nm), h('span')), h('div', { class: 'row' }, h('label', {}, '帧率'), h('div', { class: 'ctl' }, fps), h('span')), h('div', { class: 'row' }, h('label', {}, '风格'), h('div', { class: 'ctl' }, st), h('span'))),
    buttons: [{ label: '取消', value: null }, { label: '确定', cls: 'primary', value: true }] });
  if (r) edit('项目设置', dd => { dd.name = nm.value.trim() || dd.name; dd.fps = +fps.value; dd.style = st.value; });
}
export async function helpDialog() {
  const k = (a, b) => h('div', { class: 'row' }, h('label', {}, h('kbd', {}, a)), h('div', {}, b), h('span'));
  await modal({ title: '帮助', wide: true, body: h('div', {},
    h('p', {}, '完整的中文使用说明在程序目录的 ', h('b', {}, 'docs/使用说明.html'), '；给 AI 的说明书在 ', h('b', {}, 'docs/AI场景规范.md'), '。'),
    h('h4', {}, '制作流程'), h('ol', {}, h('li', {}, '新建项目，选一个风格。'), h('li', {}, '每个镜头讲一件事：在“素材库”添加文字、卡片、图标、连线、图表、三维模型等。'), h('li', {}, '在“动画”页给图层加入场/强调/退场动画；需要精细控制时在属性旁点 ◆ 打关键帧。'), h('li', {}, '在“属性”页（不选图层时）设置镜头运动、背景与转场。'), h('li', {}, '“音轨与字幕”里加入旁白和字幕，最后“导出视频”。')),
    h('h4', {}, '快捷键'), k('空格', '播放 / 暂停'), k('Ctrl+S', '保存'), k('Ctrl+Z / Ctrl+Y', '撤销 / 重做'), k('Ctrl+C / Ctrl+V', '复制 / 粘贴图层'), k('Ctrl+D', '原位复制图层'), k('Delete', '删除选中图层'), k('Ctrl+G / Ctrl+Shift+G', '组合 / 取消组合'), k('方向键（+Shift）', '微移 1 像素（10 像素）'), k(', 和 .', '前后一帧'), k('Home', '回到镜头开头'), k('Alt+点击 / 双击', '选中组合内部的图层'), k('Shift+拖动角点', '等比缩放；旋转时按 15° 吸附'),
    h('h4', {}, '版本'), h('p', { class: 'muted' }, '叙格动画工作室 ' + XE.VERSION + '　引擎 ' + (S.session ? S.session.engine : '')) ) });
}
export async function conflictDialog() {
  return await modal({ title: '项目文件已被修改', body: h('div', {}, '磁盘上的项目文件在你打开之后被其他窗口或程序修改过。'), buttons: [{ label: '取消', value: null }, { label: '另存为新项目', value: 'saveas' }, { label: '覆盖磁盘上的版本', value: 'force', cls: 'danger' }] });
}

// 由当前组件库（含扩展组件）实时生成说明书
export async function buildAISpec() {
  const [tpl, zh, ex] = await Promise.all([fetch('/docs/AI场景规范模板.md').then(r => r.text()), fetch('/library/icons/zh.json').then(r => r.json()), fetch('/docs/ai_example.json').then(r => r.json())]);
  const { buildSpec } = await import('../engine/catalog.js'); return buildSpec(tpl, zh, ex);
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch (e) { const ta = h('textarea', {}, t); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); } }
