// 浏览器端素材仓库：图片、矢量图、图标、视频帧、音频峰值、三维模型。
// 预览时缺什么先画占位并异步加载；导出时先补齐再出帧（不允许缺帧）。
export class AssetStore {
  constructor(opts = {}) {
    this.url = opts.assetUrl || (k => k);            // 项目素材 → URL
    this.iconUrl = opts.iconUrl || (s => `/library/icons/${s}.json`);
    this.framesInfoUrl = opts.framesInfoUrl || null; // 视频帧清单
    this.peaksUrl = opts.peaksUrl || null;
    this.onChange = opts.onChange || (() => {});
    this.images = new Map(); this.loading = new Map(); this.errors = new Map();
    this.iconSets = new Map(); this.iconPaths = new Map();
    this.frameInfo = new Map(); this.frameLRU = new Map(); this.peakData = new Map(); this.models = new Map();
    this.maxFrames = opts.maxFrames || 360;
  }
  _load(id, fn) {
    if (this.loading.has(id)) return this.loading.get(id);
    const p = fn().then(v => { this.loading.delete(id); this.errors.delete(id); this.onChange(id); return v; }, e => { this.loading.delete(id); this.errors.set(id, String(e && e.message || e)); this.onChange(id); throw e; });
    this.loading.set(id, p); return p;
  }
  error(id) { return this.errors.get(id); }
  async _bitmap(url) {
    const r = await fetch(url); if (!r.ok) throw new Error('无法读取素材（' + r.status + '）');
    const b = await r.blob();
    if ((b.type || '').includes('svg') || url.toLowerCase().split('?')[0].endsWith('.svg')) {
      const u = URL.createObjectURL(b); const img = new Image(); img.src = u; await img.decode(); img._svg = true; return img;
    }
    return await createImageBitmap(b);
  }
  image(key) { // 普通图片与 SVG
    const v = this.images.get(key); if (v) return v;
    if (!this.loading.has('img:' + key) && !this.errors.has('img:' + key)) this._load('img:' + key, async () => { const bm = await this._bitmap(this.url(key)); this.images.set(key, bm); return bm; }).catch(() => {});
    return null;
  }
  plate(path) { // 三维底片（项目内 cache 路径）
    const v = this.images.get('plate:' + path); if (v) return v;
    if (!this.loading.has('plate:' + path) && !this.errors.has('plate:' + path)) this._load('plate:' + path, async () => { const bm = await this._bitmap(this.url(path)); this.images.set('plate:' + path, bm); this._trim(); return bm; }).catch(() => {});
    return null;
  }
  icon(id) { // "tb:building-bank"
    if (this.iconPaths.has(id)) return this.iconPaths.get(id);
    const [set, name] = String(id).split(':');
    const data = this.iconSets.get(set);
    if (data) {
      const ic = data.icons[name]; if (!ic) { this.iconPaths.set(id, false); return false; }
      const v = { vb: ic[0], els: ic[1].map(e => ({ d: e[0], path: new Path2D(e[0]), o: e[1] || {} })) }; this.iconPaths.set(id, v); return v;
    }
    if (!this.loading.has('iconset:' + set) && !this.errors.has('iconset:' + set)) this._load('iconset:' + set, async () => { const r = await fetch(this.iconUrl(set)); if (!r.ok) throw new Error('图标库缺失：' + set); this.iconSets.set(set, await r.json()); }).catch(() => {});
    return null;
  }
  iconSet(set) { return this.iconSets.get(set) || null; }
  async loadIconSet(set) { if (!this.iconSets.has(set)) await this._load('iconset:' + set, async () => { const r = await fetch(this.iconUrl(set)); if (!r.ok) throw new Error('图标库缺失：' + set); this.iconSets.set(set, await r.json()); }); return this.iconSets.get(set); }
  frames(key) { // 视频帧清单 {count,fps,width,height,base}
    const v = this.frameInfo.get(key); if (v) return v;
    if (this.framesInfoUrl && !this.loading.has('frames:' + key) && !this.errors.has('frames:' + key)) this._load('frames:' + key, async () => {
      for (let i = 0; i < 600; i++) { const r = await fetch(this.framesInfoUrl(key)); const j = await r.json(); if (j.ready) { this.frameInfo.set(key, j); return j; } if (j.error) throw new Error(j.error); await new Promise(z => setTimeout(z, 400)); }
      throw new Error('视频帧准备超时');
    }).catch(() => {});
    return null;
  }
  frame(key, i) {
    const info = this.frameInfo.get(key); if (!info) { this.frames(key); return null; }
    const idx = Math.max(0, Math.min(info.count - 1, i | 0)); const id = key + '#' + idx;
    const v = this.frameLRU.get(id); if (v) { this.frameLRU.delete(id); this.frameLRU.set(id, v); return v; }
    if (!this.loading.has('frame:' + id)) this._load('frame:' + id, async () => { const bm = await this._bitmap(info.base + String(idx + 1).padStart(6, '0') + '.jpg'); this.frameLRU.set(id, bm); this._trim(); return bm; }).catch(() => {});
    return null;
  }
  _trim() { while (this.frameLRU.size > this.maxFrames) { const [k, v] = this.frameLRU.entries().next().value; this.frameLRU.delete(k); v && v.close && v.close(); } }
  peaks(key) {
    const v = this.peakData.get(key); if (v) return v;
    if (this.peaksUrl && !this.loading.has('peaks:' + key) && !this.errors.has('peaks:' + key)) this._load('peaks:' + key, async () => {
      const r = await fetch(this.peaksUrl(key)); if (!r.ok) throw new Error('音频解析失败'); const j = await r.json(); if (j.error) throw new Error(j.error);
      const bin = atob(j.data); const arr = new Int8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = (bin.charCodeAt(i) << 24) >> 24;
      const v = { rate: j.rate, kind: j.kind, data: arr, duration: j.duration }; this.peakData.set(key, v); return v;
    }).catch(() => {});
    return null;
  }
  model(key) {
    const v = this.models.get(key); if (v) return v;
    if (!this.loading.has('glb:' + key) && !this.errors.has('glb:' + key)) this._load('glb:' + key, async () => { const r = await fetch(this.url(key)); if (!r.ok) throw new Error('模型读取失败'); const buf = await r.arrayBuffer(); this.models.set(key, buf); return buf; }).catch(() => {});
    return null;
  }
  pending() { return this.loading.size; }
  async settle(timeoutMs = 60000) { // 等待所有已发起的加载
    const t0 = Date.now();
    while (this.loading.size) { if (Date.now() - t0 > timeoutMs) throw new Error('素材加载超时'); await Promise.allSettled([...this.loading.values()]); }
  }
}

// 字体：思源黑体 / 思源宋体（随程序附带，离线可用）
export async function loadFonts(base = '/web/fonts/') {
  const list = [['XS Sans', 'NotoSansSC-Regular.otf', 400], ['XS Sans', 'NotoSansSC-Medium.otf', 500], ['XS Sans', 'NotoSansSC-Bold.otf', 700], ['XS Sans', 'NotoSansSC-Black.otf', 900], ['XS Serif', 'NotoSerifSC-Bold.otf', 700]];
  const faces = list.map(([fam, file, w]) => new FontFace(fam, `url("${base}${file}")`, { weight: String(w) }));
  await Promise.all(faces.map(async f => { try { await f.load(); document.fonts.add(f); } catch (e) { console.warn('字体加载失败', f.family, e); } }));
  await document.fonts.ready;
  return faces.filter(f => f.status === 'loaded').length;
}
