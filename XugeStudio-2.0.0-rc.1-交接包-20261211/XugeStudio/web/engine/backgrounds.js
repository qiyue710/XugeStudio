// 背景：渐变、网格、星空、光斑、点阵、纯色、图片、视频，以及 1.0 旧版背景。
import { register, num, clamp, clamp01, rng, parseColor, rgba, mixRGB } from './core.js';
import { pyRandom } from './science.js';
import { fitRect } from './media.js';

const BG = '背景';
function base(ctx, env, p) {
  const W = env.w, H = env.h; ctx.fillStyle = env.color(p.color1 || 'bg'); ctx.fillRect(0, 0, W, H);
  const cx = W * num(p.cx, .7), cy = H * num(p.cy, .36), drift = num(p.drift, 1);
  const dx = Math.sin(env.t * .13) * W * .02 * drift, dy = Math.cos(env.t * .11) * H * .02 * drift;
  const g = ctx.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, Math.max(W, H) * num(p.radius, .85));
  g.addColorStop(0, env.color(p.color2 || 'bg2')); g.addColorStop(.6, env.color(p.color1 || 'bg', .55)); g.addColorStop(1, env.color(p.color1 || 'bg', 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const glow = num(p.glow, .12);
  if (glow > 0) { const gx = W * num(p.gx, .2) - dx, gy = H * num(p.gy, .85) - dy; const r = Math.max(W, H) * .55; const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, r); gg.addColorStop(0, env.color(p.glowColor || 'accent', glow)); gg.addColorStop(1, env.color(p.glowColor || 'accent', 0)); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H); }
}
const BASE_PROPS = [{ key: 'color1', label: '底色', type: 'color', default: 'bg' }, { key: 'color2', label: '光区颜色', type: 'color', default: 'bg2' }, { key: 'cx', label: '光区位置（横）', type: 'number', min: -.5, max: 1.5, default: .7 }, { key: 'cy', label: '光区位置（纵）', type: 'number', min: -.5, max: 1.5, default: .36 },
  { key: 'glow', label: '辅助光强度', type: 'number', min: 0, max: 1, default: .12 }, { key: 'glowColor', label: '辅助光颜色', type: 'color', default: 'accent' }, { key: 'drift', label: '缓慢漂移', type: 'number', min: 0, max: 5, default: 1 },
  { key: 'vignette', label: '暗角', type: 'number', min: 0, max: 1, default: .35 }, { key: 'grain', label: '胶片颗粒', type: 'number', min: 0, max: .3, default: .03 }];

register({ type: 'bgGradient', name: '渐变背景', category: BG, icon: 'tb:background', background: true, desc: '底色 + 柔和光区 + 辅助色光，缓慢漂移，适合大多数镜头。', props: BASE_PROPS, draw(ctx, p, env) { base(ctx, env, p); } });

register({ type: 'bgGrid', name: '网格背景', category: BG, icon: 'tb:grid-4x4', background: true, desc: '科技感网格，可选交点十字与透视地面。',
  props: [...BASE_PROPS, { key: 'spacing', label: '网格间距', type: 'number', min: 10, max: 400, default: 80 }, { key: 'lineOpacity', label: '线条不透明度', type: 'number', min: 0, max: 1, default: .08 }, { key: 'crosses', label: '交点十字', type: 'bool', default: true }, { key: 'perspective', label: '透视地面', type: 'bool', default: false }],
  draw(ctx, p, env) {
    base(ctx, env, p); const W = env.w, H = env.h, s = num(p.spacing, 80), a = num(p.lineOpacity, .08); ctx.strokeStyle = env.color('muted', a); ctx.lineWidth = 1;
    if (p.perspective) { const hz = H * .52; for (let i = -24; i <= 24; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * s * .5, hz); ctx.lineTo(W / 2 + i * s * 6, H); ctx.stroke(); } for (let j = 1; j < 30; j++) { const y = hz + (H - hz) * Math.pow(j / 30, 2.2); ctx.globalAlpha = clamp01(j / 8); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); } ctx.globalAlpha = 1; return; }
    const ox = (env.t * 4) % s; for (let x = -s + ox; x < W + s; x += s) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += s) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    if (p.crosses !== false) { ctx.strokeStyle = env.color('muted', a * 3); for (let x = -s + ox; x < W + s; x += s * 4) for (let y = s * 2; y < H; y += s * 3) { ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke(); } }
  } });

register({ type: 'bgStars', name: '星空背景', category: BG, icon: 'tb:stars', background: true, desc: '深空星点，轻微闪烁与漂移。适合宇宙、卫星、物理主题。',
  props: [...BASE_PROPS, { key: 'count', label: '星点数', type: 'int', min: 0, max: 3000, default: 360 }, { key: 'twinkle', label: '闪烁', type: 'number', min: 0, max: 1, default: .4 }, { key: 'seed', label: '随机种子', type: 'int', min: 0, max: 99999, default: 5 }],
  draw(ctx, p, env) { base(ctx, env, p); const r = rng(num(p.seed, 5) + 11); const W = env.w, H = env.h, tw = num(p.twinkle, .4);
    for (let i = 0; i < clamp(Math.round(num(p.count, 360)), 0, 3000); i++) { const x = r() * W, y = r() * H, s = .4 + r() * r() * 2.2, a = .15 + r() * .6, ph = r() * 6.28, f = .5 + r() * 2; ctx.fillStyle = env.color('text', a * (1 - tw * .5 + tw * .5 * Math.sin(env.t * f + ph))); ctx.beginPath(); ctx.arc(x + env.t * 1.5 * s, y, s, 0, Math.PI * 2); ctx.fill(); } } });

register({ type: 'bgBlobs', name: '光斑背景', category: BG, icon: 'tb:circles', background: true, desc: '几团柔和的彩色光斑缓慢流动，现代感强，适合标题与概念镜头。',
  props: [...BASE_PROPS, { key: 'intensity', label: '光斑强度', type: 'number', min: 0, max: 1, default: .32 }, { key: 'speed', label: '流动速度', type: 'number', min: 0, max: 5, default: 1 }],
  draw(ctx, p, env) { base(ctx, env, { ...p, glow: 0 }); const W = env.w, H = env.h, k = num(p.intensity, .32), sp = num(p.speed, 1);
    const blobs = [['accent', .25, .3, .42, 0], ['accent2', .78, .72, .36, 2.1], ['accent3', .65, .2, .3, 4.2], ['accent', .15, .85, .3, 1.3]];
    ctx.globalCompositeOperation = 'lighter';
    for (const [c, x, y, r, ph] of blobs) { const bx = W * (x + .06 * Math.sin(env.t * .17 * sp + ph)), by = H * (y + .07 * Math.cos(env.t * .13 * sp + ph)); const R = Math.max(W, H) * r; const g = ctx.createRadialGradient(bx, by, 0, bx, by, R); g.addColorStop(0, env.color(c, k)); g.addColorStop(1, env.color(c, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    ctx.globalCompositeOperation = 'source-over'; } });

register({ type: 'bgDots', name: '点阵背景', category: BG, icon: 'tb:grid-dots', background: true, desc: '规则点阵，向四周渐隐，简洁的信息图背景。',
  props: [...BASE_PROPS, { key: 'spacing', label: '点距', type: 'number', min: 8, max: 200, default: 36 }, { key: 'dot', label: '点大小', type: 'number', min: .5, max: 10, default: 1.6 }, { key: 'dotOpacity', label: '点不透明度', type: 'number', min: 0, max: 1, default: .22 }],
  draw(ctx, p, env) { base(ctx, env, p); const W = env.w, H = env.h, s = num(p.spacing, 36), d = num(p.dot, 1.6), a = num(p.dotOpacity, .22);
    for (let y = s / 2; y < H; y += s) for (let x = s / 2; x < W; x += s) { const f = 1 - Math.min(1, Math.hypot((x - W / 2) / W, (y - H / 2) / H) * 1.6); if (f <= 0) continue; ctx.fillStyle = env.color('muted', a * f); ctx.fillRect(x - d / 2, y - d / 2, d, d); } } });

register({ type: 'bgSolid', name: '纯色背景', category: BG, icon: 'tb:square-filled', background: true, desc: '单一颜色。', props: [{ key: 'color1', label: '颜色', type: 'color', default: 'bg' }, { key: 'vignette', label: '暗角', type: 'number', min: 0, max: 1, default: 0 }, { key: 'grain', label: '胶片颗粒', type: 'number', min: 0, max: .3, default: 0 }],
  draw(ctx, p, env) { ctx.fillStyle = env.color(p.color1 || 'bg'); ctx.fillRect(0, 0, env.w, env.h); } });

register({ type: 'bgImage', name: '图片背景', category: BG, icon: 'tb:photo', background: true, desc: '以一张图片（如 ComfyUI 生成的场景图）铺满背景，可压暗、模糊，突出前景图形。',
  props: [{ key: 'asset', label: '图片素材', type: 'asset', kind: 'image', default: '' }, { key: 'darken', label: '压暗', type: 'number', min: 0, max: 1, default: .35 }, { key: 'blur', label: '模糊', type: 'number', min: 0, max: 60, default: 0 }, { key: 'zoom', label: '缓慢推进', type: 'number', min: 0, max: .5, default: .04 }, { key: 'vignette', label: '暗角', type: 'number', min: 0, max: 1, default: .4 }, { key: 'grain', label: '胶片颗粒', type: 'number', min: 0, max: .3, default: .02 }],
  draw(ctx, p, env) { ctx.fillStyle = env.color('bg'); ctx.fillRect(0, 0, env.w, env.h); if (!p.asset) return; const img = env.assets && env.assets.image(p.asset); if (!img) { env.need('img:' + p.asset); return; }
    const z = 1 + num(p.zoom, .04) * env.u; const [x, y, a, b] = fitRect(img.width || img.naturalWidth, img.height || img.naturalHeight, env.w, env.h, 'cover');
    ctx.save(); if (num(p.blur, 0) > 0) ctx.filter = `blur(${(num(p.blur, 0) * env.k).toFixed(1)}px)`; ctx.translate(env.w / 2, env.h / 2); ctx.scale(z, z); ctx.translate(-env.w / 2, -env.h / 2); ctx.drawImage(img, x, y, a, b); ctx.restore();
    if (num(p.darken, .35) > 0) { ctx.fillStyle = env.color('bg', num(p.darken, .35)); ctx.fillRect(0, 0, env.w, env.h); } } });

register({ type: 'bgVideo', name: '视频背景', category: BG, icon: 'tb:movie', background: true, desc: '以视频片段（如 ComfyUI 生成的视频）作背景，可压暗。',
  props: [{ key: 'asset', label: '视频素材', type: 'asset', kind: 'video', default: '' }, { key: 'trim', label: '起点/秒', type: 'number', min: 0, max: 36000, default: 0 }, { key: 'speed', label: '速度', type: 'number', min: .05, max: 8, default: 1 }, { key: 'darken', label: '压暗', type: 'number', min: 0, max: 1, default: .35 }, { key: 'vignette', label: '暗角', type: 'number', min: 0, max: 1, default: .4 }, { key: 'grain', label: '胶片颗粒', type: 'number', min: 0, max: .3, default: .02 }],
  draw(ctx, p, env) { ctx.fillStyle = env.color('bg'); ctx.fillRect(0, 0, env.w, env.h); if (!p.asset) return; const info = env.assets && env.assets.frames(p.asset); if (!info) { env.need('frames:' + p.asset); return; }
    let tt = num(p.trim, 0) + env.t * num(p.speed, 1); const dur = info.count / info.fps; tt = tt % dur; const i = Math.floor(tt * info.fps); const img = env.assets.frame(p.asset, i); if (!img) { env.need('frame:' + p.asset + ':' + i); return; }
    const [x, y, a, b] = fitRect(img.width, img.height, env.w, env.h, 'cover'); ctx.drawImage(img, x, y, a, b); if (num(p.darken, .35) > 0) { ctx.fillStyle = env.color('bg', num(p.darken, .35)); ctx.fillRect(0, 0, env.w, env.h); } } });

// 1.0 旧版背景（渐变/星尘/精密网格/素色），在 1600×900 坐标中原样绘制
let legacyStars = null;
register({ type: 'bgLegacy', name: '旧版背景', category: BG, icon: 'tb:history', background: true, desc: '1.0 版工程的背景样式，迁移时自动使用。',
  props: [{ key: 'kind', label: '样式', type: 'choice', options: ['渐变', '星尘', '精密网格', '素色'], labels: ['渐变', '星尘', '精密网格', '素色'], default: '渐变' }, { key: 'vignette', label: '暗角', type: 'number', min: 0, max: 1, default: 0 }, { key: 'grain', label: '胶片颗粒', type: 'number', min: 0, max: .3, default: 0 }],
  draw(ctx, p, env) {
    const c0 = env.color('bg'), c1 = env.color('bg2'), c4 = env.color('text'), c5 = env.color('muted');
    ctx.fillStyle = c0; ctx.fillRect(0, 0, env.w, env.h);
    const s = (env.w / 1.24) / 1600; ctx.save(); ctx.translate((env.w - 1600 * s) / 2, (env.h - 900 * s) / 2); ctx.scale(s, s);
    const W = 1600, H = 900; const kind = p.kind || '渐变';
    if (kind !== '素色') {
      const a = parseColor(c0), b = parseColor(c1); const m = mixRGB(a, b, .42);
      const g = ctx.createRadialGradient(W * .72, H * .38, 0, W * .72, H * .38, W * .88); g.addColorStop(0, c1); g.addColorStop(.58, rgba(m[0], m[1], m[2], 1)); g.addColorStop(1, c0);
      ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
      const ca = (c, al) => { const x = parseColor(c); return rgba(x[0], x[1], x[2], al); };
      if (kind === '精密网格') { ctx.lineWidth = 1; ctx.strokeStyle = ca(c5, .07); for (let x = 0; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        ctx.strokeStyle = ca(c5, .24); for (let x = 128; x < W; x += 256) for (let y = 120; y < H; y += 192) { ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.stroke(); } }
      if (kind === '星尘') { if (!legacyStars) { const r = pyRandom(55285); legacyStars = []; for (let i = 0; i < 245; i++) { const x = r() * W, y = r() * H, rr = .4 + (1.8 - .4) * r(), al = .13 + (.6 - .13) * r(); legacyStars.push([x, y, rr, al]); } }
        for (const [x, y, rr, al] of legacyStars) { ctx.fillStyle = ca(c4, al); ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); } }
    }
    ctx.restore();
  } });
