// 编辑器入口：启动、项目打开/保存/另存/备份、菜单、快捷键、自动保存、拖入导入。
import * as XE from '../engine/index.js';
import { S, on, emit, curShot, findNode, parentOf, edit, select, undo, redo, setShot, setTime, cloneWithNewIds, writeProp } from './state.js';
import { $, h, toast, status, popup, modal, confirmBox, promptBox, download } from './ui.js';
import { api, setToken } from './api.js';
import { initStage, togglePlay, stopPlay, requestDraw } from './stage.js';
import { initPanels, addNode, duplicateSel, deleteSel, importAssets, drawLibrary } from './panels.js';
import { initInspector } from './inspector.js';
import * as D from './dialogs.js';

async function boot() {
  try {
    S.session = await api('/api/session'); setToken(S.session.token);
  } catch (e) { status('无法连接本地服务：' + e.message); return; }
  status('正在载入字体与组件…');
  S.assets = new XE.AssetStore({ assetUrl: k => k.startsWith('builtin:') ? '/library/models/' + k.slice(8) : `/pf/${S.pid}/${k}`,
    framesInfoUrl: k => `/api/frames?pid=${S.pid}&asset=${encodeURIComponent(k)}`, peaksUrl: k => `/api/peaks?pid=${S.pid}&asset=${encodeURIComponent(k)}` });
  await XE.loadFonts('/web/fonts/');
  try { S.lib = await api('/api/library'); const r = await XE.loadExtensions(S.lib.extensions || []); r.filter(x => !x.ok).forEach(x => toast('扩展组件载入失败：' + x.url + ' ' + x.error, 'bad', 8000)); } catch (e) { S.lib = { prefabs: [], examples: [] }; }
  try { S.zh = await (await fetch('/library/icons/zh.json')).json(); } catch (e) { S.zh = {}; }
  for (const s of ['tb', 'pi', 'fc', 'md']) S.assets.loadIconSet(s).catch(() => {});
  initStage(S.assets); initPanels(); initInspector();
  bindUI();
  on('doc', () => { $('#dirty-dot').classList.toggle('on', S.dirty); $('#proj-name').textContent = S.doc ? S.doc.name : '未打开项目'; });
  setInterval(heartbeat, 20000); heartbeat();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) heartbeat(); });
  setInterval(autosave, 30000);
  window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('error', e => api('/api/log', { message: 'window.error ' + (e.message || '') + ' @' + (e.filename || '') + ':' + (e.lineno || '') }).catch(() => {}));
  window.addEventListener('unhandledrejection', e => api('/api/log', { message: 'rejection ' + String(e.reason && e.reason.stack || e.reason) }).catch(() => {}));
  const tools = S.session.tools; const miss = [!tools.ffmpeg && 'FFmpeg（导出视频需要）', !tools.browser && '浏览器内核（导出需要）'].filter(Boolean);
  status(miss.length ? '运行环境缺少：' + miss.join('、') : '就绪');
  $('#status-right').textContent = '叙格动画工作室 ' + S.session.version;
  emit('lib'); D.showHome();
}

// 与本地后台服务的连接：连续两次心跳失败 → 状态栏警告 + 提供“下载应急副本”，避免改动丢失
let beatFails = 0, lostShown = false;
async function heartbeat() {
  try {
    await api('/api/heartbeat', {});
    if (beatFails >= 2) { status('已重新连接本地服务'); toast('已重新连接本地服务', 'ok'); }
    beatFails = 0; lostShown = false;
  } catch (e) {
    if (e.status) return; // 服务在线、只是返回了错误：不算断开
    if (++beatFails >= 2) { status('⚠ 与本地服务的连接已中断，暂时无法保存或导出'); if (!lostShown) { lostShown = true; connectionLost(); } }
  }
}
function rescueDownload() {
  if (!S.doc) return toast('当前没有打开的项目', 'warn');
  download(`${S.doc.name || '工程'}_应急副本.json`, JSON.stringify(S.doc, null, 1)); toast('已保存到“下载”文件夹', 'ok', 5000);
}
function connectionLost() {
  const body = h('div', {},
    h('p', {}, '编辑器与后台服务的连接中断了（后台程序可能被关闭或出错）。恢复之前，保存和导出都无法进行。'),
    h('p', {}, '为避免丢失当前改动：先点“下载应急副本”，当前工程会保存为一个 .json 文件（在“下载”文件夹）。然后关闭这个窗口，重新双击“启动工作室”，打开原来的项目，再用“AI 场景导入 → 打开文件”载入这个副本，导入方式选“替换当前项目的全部镜头”，即可继续。'),
    h('p', { class: 'muted' }, '如果只是电脑刚从休眠中恢复，稍等片刻会自动重新连接，这个提示可以直接关闭。'));
  modal({ title: '与后台服务的连接中断', body, buttons: [{ label: '下载应急副本', cls: 'primary', action: () => { rescueDownload(); return false; } }, { label: '关闭', value: null }] });
}

// ---------------------------------------------------------------- 项目
export async function openProject(pid, path) {
  if (S.dirty && S.doc && !await confirmBox('切换项目', '当前项目有未保存的修改，切换前要放弃这些修改吗？（也可以先取消，保存后再打开）', '放弃修改并打开', 'danger')) return;
  stopPlay();
  let r; try { status('正在打开项目…'); r = await api('/api/project?' + (pid ? 'pid=' + pid : 'path=' + encodeURIComponent(path))); } catch (e) { toast('打开失败：' + e.message, 'bad', 8000); status('就绪'); return; }
  S.pid = r.pid; S.path = r.path; S.sha = r.sha; let doc = r.doc; let notes = [];
  if (r.recoveredFrom) notes.push(`主文件损坏（${r.error}），已从“${r.recoveredFrom}”恢复；保存后修复。`);
  if (r.legacy) { const m = XE.migrateLegacy(doc, { plates: r.plates || {} }); doc = m.doc; notes.push('这是 1.0 旧工程，已转换为 2.0 格式（保存后生效，原文件会保留为历史版本）。', ...m.report); }
  if (r.autosave && await confirmBox('发现自动保存', `检测到 ${r.autosave.time} 的自动保存，比上次手动保存更新（可能是上次程序意外关闭）。要恢复吗？`, '恢复自动保存')) { try { doc = (await api('/api/project/autosave/load', { pid: S.pid })).doc; notes.push('已恢复自动保存的内容（尚未正式保存）。'); r.legacy = true; } catch (e) { toast(e.message, 'bad'); } }
  for (const s of ['tb', 'pi', 'md', 'fc']) await S.assets.loadIconSet(s).catch(() => {});
  const v = XE.validateScene(doc, { assetsOptional: true, iconExists: id => { const [a, b] = id.split(':'); const d = S.assets.iconSet(a); return d ? !!d.icons[b] : undefined; } });
  S.doc = v.doc; S.shot = 0; S.t = 0; S.sel = []; S.undo = []; S.redo = []; S.dirty = !!(r.legacy || r.recoveredFrom);
  if (r.missing && r.missing.length) notes.push('缺失素材：' + r.missing.join('，') + '。请重新导入同名文件。');
  emit('doc', '打开', { structural: true }); emit('shot'); emit('sel'); emit('assets');
  status('已打开：' + S.path); document.title = S.doc.name + ' - 叙格动画工作室';
  const fixes = v.issues.filter(i => i.level !== 'warn');
  if (notes.length || fixes.length) toast([...notes, ...(fixes.length ? [`打开时自动修正了 ${fixes.length} 处参数`] : [])].join('\n'), notes.length ? '' : 'ok', 9000);
}
export async function newProjectFromDoc(doc, name) {
  try { const v = XE.validateScene(doc, { assetsOptional: true }); const r = await api('/api/project/new', { name, doc: v.doc }); S.dirty = false; await openProject(r.pid, r.path); toast('已创建项目：' + r.path, 'ok'); }
  catch (e) { toast('创建失败：' + e.message, 'bad', 8000); }
}
export async function saveProject(force = false) {
  if (!S.doc) return false;
  try { status('正在保存…'); const r = await api('/api/project/save', { pid: S.pid, doc: S.doc, baseSha: S.sha, force }); S.sha = r.sha; S.dirty = false; emit('saved'); $('#dirty-dot').classList.remove('on'); status('已保存 ' + new Date().toLocaleTimeString()); return true; }
  catch (e) {
    if (e.status === 409 && e.data && e.data.conflict) { const c = await D.conflictDialog(); if (c === 'force') return saveProject(true); if (c === 'saveas') return saveAs(); status('未保存'); return false; }
    toast('保存失败：' + e.message, 'bad', 10000); status('保存失败'); return false;
  }
}
async function autosave() { if (S.doc && S.dirty && S.pid) { try { await api('/api/project/autosave', { pid: S.pid, doc: S.doc, baseSha: S.sha }); $('#status-right').textContent = '自动保存 ' + new Date().toLocaleTimeString(); } catch (e) { } } }
async function saveAs() {
  if (!S.doc) return; const name = await promptBox('另存为新项目', '新项目名称（素材、三维缓存会一起复制并逐一校验）', S.doc.name + ' 副本'); if (!name) return;
  try { status('正在复制项目…'); const r = await api('/api/project/saveas', { pid: S.pid, doc: S.doc, name }); S.dirty = false; await openProject(r.pid, r.path); toast('已另存为：' + r.path, 'ok'); } catch (e) { toast('另存失败：' + e.message, 'bad', 8000); } finally { status('就绪'); }
}
async function backup() {
  if (!S.doc) return; if (S.dirty && !await saveProject()) return;
  try { status('正在打包备份…'); const r = await api('/api/project/backup', { pid: S.pid, doc: S.doc }); toast('备份完成：' + r.zip, 'ok', 8000); } catch (e) { toast('备份失败：' + e.message, 'bad', 8000); } finally { status('就绪'); }
}

// ---------------------------------------------------------------- 菜单与快捷键
function bindUI() {
  $('#btn-undo').onclick = () => { const l = undo(); l ? status(l) : toast('没有可撤销的操作'); };
  $('#btn-redo').onclick = () => { const l = redo(); l ? status(l) : toast('没有可重做的操作'); };
  $('#btn-play').onclick = togglePlay; $('#btn-start').onclick = () => setTime(0);
  $('#rec-keys').onchange = e => { S.rec = e.target.checked; };
  $('#btn-export').onclick = async () => { if (S.dirty) await saveProject(); D.exportDialog(); };
  $('#btn-ai').onclick = () => D.aiImportDialog(false); $('#btn-audio').onclick = () => D.audioDialog(); $('#btn-help').onclick = () => D.helpDialog();
  document.querySelectorAll('.mbtn').forEach(b => b.onclick = () => popup(b, menus()[b.dataset.menu]));
  document.addEventListener('keydown', keys);
  // 拖入文件导入
  let dragN = 0; const dz = $('#dropzone');
  window.addEventListener('dragenter', e => { if (e.dataTransfer.types.includes('Files')) { dragN++; dz.style.display = 'grid'; e.preventDefault(); } });
  window.addEventListener('dragleave', e => { if (e.dataTransfer.types.includes('Files')) { dragN = Math.max(0, dragN - 1); if (!dragN) dz.style.display = 'none'; } });
  window.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); dragN = 0; dz.style.display = 'none'; const keys = await importAssets(null, [...e.dataTransfer.files]); for (const k of keys) { const m = S.doc.assets[k]; if (!m) continue; if (m.kind === 'image') addNode(k.endsWith('.svg') ? 'svg' : 'image', { asset: k }); else if (m.kind === 'video') addNode('video', { asset: k }); else if (m.kind === 'model') addNode('model3d', { asset: k }); else if (m.kind === 'audio') D.addAudioTrack(k); } });
}
function menus() {
  const has = !!S.doc;
  return {
    project: [{ label: '开始页 / 项目列表…', action: D.showHome }, { label: '新建项目…', action: D.newProjectDialog }, { label: '打开其他位置…', action: D.openFolderDialog }, '-',
      { label: '保存', key: 'Ctrl+S', action: () => saveProject(), disabled: !has }, { label: '另存为新项目…', action: saveAs, disabled: !has }, { label: '备份为 ZIP', action: backup, disabled: !has }, { label: '从备份恢复…', action: D.restoreDialog },
      { label: '历史版本…', action: D.historyDialog, disabled: !has }, '-', { label: '项目设置…', action: D.settingsDialog, disabled: !has }, { label: '导出场景 JSON（给 AI 修改）', action: () => download(S.doc.name + '.json', JSON.stringify(S.doc, null, 1)), disabled: !has },
      { label: '打开项目文件夹', action: () => api('/api/open', { path: S.path }).catch(e => toast(e.message, 'bad')), disabled: !has }, '-', { label: '退出程序', action: quit }],
    edit: [{ label: '撤销', key: 'Ctrl+Z', action: () => undo() }, { label: '重做', key: 'Ctrl+Y', action: () => redo() }, '-', { label: '复制图层', key: 'Ctrl+C', action: copySel }, { label: '粘贴图层', key: 'Ctrl+V', action: paste }, { label: '原位复制', key: 'Ctrl+D', action: duplicateSel },
      { label: '删除', key: 'Delete', action: deleteSel }, { label: '全选', key: 'Ctrl+A', action: () => select(curShot().layers.map(l => l.id)) }, '-', { label: '复制当前镜头', action: () => $('#btn-dup-shot').click() }],
    insert: [...['text', 'card', 'icon', 'connector', 'callout', 'steps', 'rect', 'path', 'barChart', 'lineChart', 'pieChart', 'counter', 'timeline', 'model3d'].map(t => { const d = XE.component(t); return { label: d ? d.name : t, action: () => addNode(t, {}, { focusProps: true }) }; }), '-', { label: '导入素材…', action: () => importAssets() }, { label: '更多组件（素材库）', action: () => { document.querySelector('#tabs button[data-tab=library]').click(); } }],
  };
}
async function quit() { if (S.dirty && !await confirmBox('退出', '有未保存的修改。确定不保存就退出吗？', '不保存，退出', 'danger')) return; S.dirty = false; await api('/api/shutdown', {}).catch(() => {}); window.close(); setTimeout(() => { document.body.innerHTML = '<div style="padding:40px;font-size:18px">程序已退出，可以关闭此窗口。</div>'; }, 300); }
function copySel() { const nodes = S.sel.map(findNode).filter(Boolean); if (!nodes.length) return; S.clip = structuredClone(nodes); toast(`已复制 ${nodes.length} 个图层`); }
function paste() { if (!S.clip || !S.doc) return; const added = S.clip.map(cloneWithNewIds); added.forEach(n => { n.x += 24; n.y += 24; }); edit('粘贴图层', () => { curShot().layers.push(...added); }, { structural: true }); select(added.map(n => n.id)); }
function keys(e) {
  const tag = (e.target.tagName || '').toLowerCase(); const typing = ['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); return; }
  if (typing) return;
  if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); const l = undo(); if (l) status(l); return; }
  if (ctrl && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); const l = redo(); if (l) status(l); return; }
  if (!S.doc) return;
  if (e.key === ' ') { e.preventDefault(); togglePlay(); return; }
  if (ctrl && e.key.toLowerCase() === 'c') { copySel(); return; } if (ctrl && e.key.toLowerCase() === 'v') { paste(); return; } if (ctrl && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); select(curShot().layers.map(l => l.id)); return; }
  if (ctrl && e.key.toLowerCase() === 'g') { e.preventDefault(); const b = [...document.querySelectorAll('#tab-layers button')].find(x => x.textContent === (e.shiftKey ? '取消组合' : '组合')); if (b) b.click(); else toast('请在“图层”页使用组合'); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { deleteSel(); return; }
  if (e.key === 'Home') { setTime(0); return; } if (e.key === 'End') { setTime(curShot().duration); return; }
  if (e.key === ',' || e.key === '.') { setTime(S.t + (e.key === '.' ? 1 : -1) / S.doc.fps); return; }
  if (e.key.startsWith('Arrow') && S.sel.length) { e.preventDefault(); const d = e.shiftKey ? 10 : 1; const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
    edit('微移', () => { for (const id of S.sel) { const n = findNode(id); if (!n || n.locked) continue; writeProp(n, 'x', n.x + dx); writeProp(n, 'y', n.y + dy); } }, { merge: 'nudge' }); return; }
  if (e.key === 'Escape') select([]);
}
window.__xuge = { S, api, saveProject, openProject }; // 供自动化测试读取状态
boot();
