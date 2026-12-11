// 1.0 旧工程（schema 1，画布 1600×900，12 种固定组件）→ 2.0 场景（schema 2，画布 1920×1080）。
// 迁移后画面与 1.0 成片保持一致：同一配色、位置、镜头推拉、入场方式与组件外观。
import { uid } from './scene.js';
import { parseColor, mixRGB } from './core.js';

const S = 1.2; // 1600 → 1920
const THEME = t => (t === '深海蓝' ? '深海蓝（旧版）' : t); // 2.0 的“深海蓝”是重新设计的新色板，旧工程使用原色板
const EASE = { '缓入缓出': 'smooth', '线性': 'linear', '快出': 'out' };
const sm = x => x * x * (3 - 2 * x);
const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

export function migrateLegacy(old, opts = {}) {
  const plates = opts.plates || {}; const report = [];
  const doc = { format: 'xuge-studio', schema: 2, name: old.name || '旧工程', fps: old.fps || 24, width: 1920, height: 1080, style: THEME((old.shots && old.shots[0] && old.shots[0].theme) || '午夜青'),
    assets: {}, tracks: { audio: [], captions: [] }, captionStyle: { enabled: true, size: 44, position: 'bottom', box: true }, shots: [], meta: { migratedFrom: 'schema1', migratedAt: new Date().toISOString(), plateDevices: old.plateDevices || {} } };
  for (const [k, v] of Object.entries(old.assets || {})) doc.assets[k] = { name: v.name, kind: v.kind === 'model' ? 'model' : v.kind === 'audio' ? 'audio' : 'image' };
  if (old.audio) doc.tracks.audio.push({ id: uid('a'), asset: old.audio, start: old.audioStart || 0, offset: 0, volume: old.audioVolume ?? 1, fadeIn: 0, fadeOut: 0, label: '音轨' });
  (old.shots || []).forEach((s, si) => {
    const dur = s.duration || 5; const tdur = Math.min(.5, dur * .35);
    const shot = { id: s.id || uid('s'), name: s.name || `镜头 ${si + 1}`, duration: dur, style: THEME(s.theme), background: { type: 'bgLegacy', props: { kind: s.bg || '渐变', vignette: 0, grain: 0 }, z: 1e6 },
      camera: { x: 0, y: 0, zoom: 1, keys: (s.camX || s.camY || (s.zoom ?? 1) !== 1) ? { x: [[0, 0, 'smooth'], [dur, (s.camX || 0) * S]], y: [[0, 0, 'smooth'], [dur, (s.camY || 0) * S]], zoom: [[0, 1, 'smooth'], [dur, s.zoom ?? 1]] } : {} },
      transition: { type: s.transition === '叠化' ? 'crossfade' : s.transition === '淡入' ? 'fadeIn' : 'cut', duration: tdur, ease: 'smooth' }, layers: [], notes: '' };
    if (si === 0 && s.transition === '叠化') shot.transition.type = 'cut';
    for (const l of s.layers || []) {
      const n = convertLayer(l, s, doc, plates, report);
      if (n) shot.layers.push(n);
    }
    doc.shots.push(shot);
  });
  return { doc, report };
}

function convertLayer(l, s, doc, plates, report) {
  const dur = s.duration || 5; const p = l.p || {}; const ease = EASE[l.ease] || 'smooth';
  const n = { id: l.id || uid('n'), type: l.kind, name: l.name || l.kind, x: l.x * S, y: l.y * S, w: l.w * S, h: l.h * S, rot: l.rot || 0, scale: 1, opacity: l.opacity ?? 1, z: 0, start: l.start || 0, end: l.end || 0,
    hidden: l.visible === false, props: {}, anim: [], keys: {}, fx: {} };
  const depth = l.depth ?? 1; if (depth <= 1e-6) n.fixed = true; else n.z = 1 / depth - 1;
  if (l.blend === '滤色') n.fx.blend = 'screen'; else if (l.blend === '正片叠底') n.fx.blend = 'multiply';
  const color = l.color || '主题主色'; const glow = l.glow ?? .24;
  // 入场
  const end = l.end ? Math.min(dur, l.end) : dur; const life = Math.max(.001, end - (l.start || 0));
  const D = Math.min(.7, Math.max(.16, life * .28)); const at = (l.start || 0) - .035;
  if (l.intro === '淡入') n.anim.push({ preset: 'fadeIn', at, dur: D, ease: 'out' });
  else if (l.intro === '浮起') n.anim.push({ preset: 'fadeIn', at, dur: D, ease: 'out' }, { preset: 'rise', at, dur: D, ease: 'out', dist: 36 * S, fade: 0 });
  else if (l.intro === '展开') n.anim.push({ preset: 'grow', at, dur: D, ease: 'out', from: .85 });
  // 关键帧（旧版：所有段使用图层的缓动；首帧时间 > 0 时从初始状态出发）
  const ks = (l.keys || []).slice().sort((a, b) => a.t - b.t);
  if (ks.length) {
    const base = { t: 0, x: l.x, y: l.y, scale: 1, rot: l.rot || 0, opacity: l.opacity ?? 1 };
    const seq = (ks[0].t > 0 ? [base] : []).concat(ks);
    for (const prop of ['x', 'y', 'scale', 'rot', 'opacity']) {
      const k = prop; n.keys[k] = seq.map(q => [q.t, (prop === 'x' || prop === 'y') ? q[prop] * S : q[prop], ease]);
    }
  }
  if (l.follow) n.follow = { path: l.follow, from: l.start || 0, to: end, ease, orient: !!l.orient, dx: (l.x - 800) * S, dy: (l.y - 450) * S };
  switch (l.kind) {
    case 'text': n.props = { text: p.text ?? '', size: (p.size || 62) * S, weight: p.weight === '粗体' ? 700 : 400, family: 'sans', color, align: { '左': 'left', '中': 'center', '右': 'right' }[p.align] || 'left', valign: 'middle', lineHeight: 1.3, letterSpacing: 0, autoFit: true, revealMode: 'fade', rule: !!p.rule, unit: S }; break;
    case 'shape': n.type = 'orb'; n.props = { geometry: p.geometry || '球体', material: p.material || '釉面', light: p.light ?? -42, detail: p.detail ?? .5, color, glow }; break;
    case 'path': {
      const pc = parseColor(color) ? mixRGB(parseColor(color), [255, 252, 232, 1], .76) : null;
      n.props = { points: p.points || [], smooth: p.smooth !== false, closed: false, d: '', stroke: color, strokeWidth: (p.stroke || 5) * S, trackOpacity: .19, fill: 'none', fillOpacity: 0, dash: false, flow: 0, arrowEnd: 'none', arrowSize: 26,
        pulses: p.pulses || 0, pulseSpeed: (p.speed ?? 1.3) / life, pulseSize: Math.max(2.5, (p.stroke || 5) * .84) * S, pulseColor: pc ? hex(pc) : 'accent2' };
      if (p.draw !== false) n.anim.push({ preset: 'drawOn', at: l.start || 0, dur: life / 2.15, ease: 'out' });
      if (glow > 0) n.fx.glow = glow * .35; break; }
    case 'particles': n.props = { count: p.count ?? 64, speed: p.speed ?? 1, angle: p.angle ?? -20, seed: p.seed ?? 7, streak: p.streak ?? .6, size: 1, color, glow, unit: S }; break;
    case 'wave': n.props = { cycles: p.cycles ?? 2.5, gain: p.gain ?? .68, speed: p.speed ?? 1.8, harmonic: p.harmonic ?? .2, phase: p.phase ?? 0, stroke: p.stroke ?? 4, envelope: p.envelope || '平直', grid: p.grid !== false, color, dot: true, second: false, glow, unit: S }; break;
    case 'trace': n.type = 'waveform'; n.props = { asset: p.asset || '', mode: p.mode === '整段包络' ? 'envelope' : 'scroll', window: p.window ?? .4, offset: p.offset ?? 0, gain: p.gain ?? 1.8, color, fillOpacity: .58, grid: p.grid !== false, playhead: true, sync: true }; break;
    case 'orbit': n.props = { bodies: p.bodies || [], tilt: p.tilt ?? .42, turns: p.turns ?? .65, core: p.core ?? .11, color, labelSize: 17, glow, unit: S }; break;
    case 'graph': n.props = { nodes: p.nodes || [], edges: p.edges || [], layout: p.layout || '横向', radius: p.radius ?? 1, color, glow, unit: S }; break;
    case 'bars': n.props = { values: p.values || [], unit: p.unit || '', cap: p.cap || 0, color, glow, sizeK: S }; break;
    case 'optics': n.props = { n1: p.n1 ?? 1.5, n2: p.n2 ?? 1, a0: p.a0 ?? 24, a1: p.a1 ?? 58, color, glow, unit: S }; break;
    case 'image': n.props = { asset: p.asset || '', fit: p.fit === '铺满' ? 'cover' : 'contain', focusX: .5, focusY: .5, radius: 0, border: !!p.border, borderColor: color, borderWidth: 2 * S }; break;
    case 'model': {
      const pl = plates[l.id];
      const model = { asset: p.asset || '', parts: p.parts || [], axis: p.axis || 'Z', spread: p.spread ?? 1, camera: p.camera ?? 28, orbit: p.orbit ?? 24, elev: p.elev ?? 22, rig: p.rig || '冷暖轮廓', surface: p.surface || '原材质' };
      if (pl) { n.type = 'plate3d'; n.props = { dir: pl.dir, frames: pl.frames, fps: pl.fps || doc.fps, model: null, fit: 'contain' }; }
      else { n.type = 'model3d'; n.props = legacyModelProps(model); report.push(`镜头「${s.name}」的三维图层「${l.name}」没有可用底片，已改用实时三维绘制`); }
      break; }
    default: report.push(`未知旧版组件 ${l.kind}，已跳过`); return null;
  }
  return n;
}

export function legacyModelProps(m) {
  return { asset: m.asset, yaw: (m.camera ?? 28), spin: m.orbit ?? 24, pitch: m.elev ?? 22, distance: 1, fov: 30, rig: { '冷暖轮廓': 'warmCool', '柔光棚': 'softbox', '侧逆光': 'rim' }[m.rig] || 'warmCool',
    material: { '原材质': 'original', '拉丝铝': 'aluminum', '陶瓷': 'ceramic', '铜': 'copper' }[m.surface] || 'original',
    explode: m.spread ?? 1, axis: m.axis || 'Z', parts: (m.parts || []).map(([name, d]) => [name, d]), exposure: 1, shadow: true, legacyTiming: true };
}
