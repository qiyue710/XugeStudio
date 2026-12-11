// 实时三维：在 WebGL2 中直接渲染 GLB 模型（PBR 金属/粗糙度材质、三点布光、环境反射、拆解、剖切、透视、部件高亮）。
// Windows 上由显卡实时计算；导出与预览共用同一套着色器。
import { register, num, clamp, clamp01, ease, colorRGBA, lerp } from './core.js';

let GL = null, glCanvas = null, PROG = null; const models = new Map(); const pending = new Set();
export const pendingGL = () => [...pending];
function ctxGL() {
  if (GL && !GL.isContextLost()) return GL;
  glCanvas = document.createElement('canvas'); glCanvas.width = 4; glCanvas.height = 4;
  GL = glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!GL) throw new Error('当前环境不支持 WebGL2，无法实时绘制三维模型');
  models.clear(); PROG = null;
  glCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); models.clear(); PROG = null; });
  return GL;
}
const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform mat4 uModel, uView, uProj; uniform mat3 uNM; out vec3 vW; out vec3 vN; out vec2 vUv;
void main(){ vec4 w=uModel*vec4(aPos,1.); vW=w.xyz; vN=uNM*aNor; vUv=aUv; gl_Position=uProj*uView*w; }`;
const FS = `#version 300 es
precision highp float; in vec3 vW; in vec3 vN; in vec2 vUv; out vec4 o;
uniform vec3 uCam; uniform vec4 uBase; uniform float uMetal, uRough; uniform vec3 uEmis; uniform int uHasTex, uHasN; uniform sampler2D uTex;
uniform vec3 uLDir[3]; uniform vec3 uLCol[3]; uniform vec3 uSky, uGround; uniform float uExposure; uniform vec4 uHi;
uniform vec4 uClip; uniform int uClipOn; uniform vec3 uCap; uniform float uXray; uniform vec3 uXcol; uniform float uAlpha;
vec3 envC(vec3 r,float ro){ float y=r.y; vec3 hor=mix(uGround,uSky,.55); vec3 c=y>0.?mix(hor,uSky*1.25,pow(clamp(y,0.,1.),.6)):mix(hor,uGround*.3,pow(clamp(-y,0.,1.),.5));
  float s1=smoothstep(.93-ro*.55,1.,dot(r,normalize(vec3(.55,.62,.55)))); float s2=smoothstep(.9-ro*.55,1.,dot(r,normalize(vec3(-.75,.25,-.35))));
  float s3=smoothstep(.97-ro*.4,1.,dot(r,normalize(vec3(0.,1.,.12)))); return c+vec3(1.)*s1*2.4*(1.-ro)+vec3(.75,.88,1.)*s2*1.3*(1.-ro)+vec3(1.)*s3*1.6*(1.-ro); }
float Dg(float h,float a){ float a2=a*a; float d=h*h*(a2-1.)+1.; return a2/(3.14159*d*d); }
float Gs(float v,float l,float a){ float k=(a+1.)*(a+1.)/8.; return (v/(v*(1.-k)+k))*(l/(l*(1.-k)+k)); }
vec3 Fs(float c,vec3 f){ return f+(1.-f)*pow(1.-c,5.); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  if(uClipOn==1 && dot(vW,uClip.xyz)>uClip.w) discard;
  vec3 N=normalize(vN); if(uHasN==0) N=normalize(cross(dFdx(vW),dFdy(vW)));
  vec3 V=normalize(uCam-vW);
  if(!gl_FrontFacing){ if(uClipOn==1){ float sh=.72+.28*abs(dot(normalize(uClip.xyz),V)); vec3 c=pow(aces(uCap*sh*uExposure),vec3(1./2.2)); o=vec4(c,1.); return; } N=-N; }
  vec4 b=uBase; if(uHasTex==1){ vec4 t=texture(uTex,vUv); b*=vec4(pow(t.rgb,vec3(2.2)),t.a); }
  float ro=clamp(uRough,.045,1.), me=clamp(uMetal,0.,1.), a=ro*ro; vec3 F0=mix(vec3(.04),b.rgb,me); float NoV=max(dot(N,V),1e-4); vec3 col=vec3(0.);
  for(int i=0;i<3;i++){ vec3 L=normalize(-uLDir[i]); vec3 H=normalize(L+V); float NoL=max(dot(N,L),0.), NoH=max(dot(N,H),0.), VoH=max(dot(V,H),0.);
    vec3 F=Fs(VoH,F0); vec3 sp=Dg(NoH,a)*Gs(NoV,NoL,a)*F/(4.*NoV*NoL+1e-4); vec3 kd=(1.-F)*(1.-me); col+=(kd*b.rgb/3.14159+sp)*uLCol[i]*NoL; }
  vec3 Fr=Fs(NoV,F0); vec3 R=reflect(-V,N);
  col+=mix(uGround,uSky,N.y*.5+.5)*b.rgb*(1.-me)*.85 + envC(R,ro)*Fr*(me*.85+.22)*(1.-ro*.5);
  col+=uEmis+uHi.rgb*uHi.a*(.55+.45*Fr.r);
  col=pow(aces(col*uExposure),vec3(1./2.2));
  if(uXray>0.){ float rim=pow(1.-NoV,1.6); vec3 xc=mix(col,uXcol,.65)*(.12+rim*1.1); float al=clamp((.08+rim)*uXray,0.,1.); o=vec4(xc*al,al); return; }
  o=vec4(col*b.a*uAlpha,b.a*uAlpha);
}`;
function program(gl) {
  if (PROG) return PROG;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('着色器编译失败：' + gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('着色器链接失败：' + gl.getProgramInfoLog(p));
  const U = {}; for (const n of ['uModel', 'uView', 'uProj', 'uNM', 'uCam', 'uBase', 'uMetal', 'uRough', 'uEmis', 'uHasTex', 'uHasN', 'uTex', 'uSky', 'uGround', 'uExposure', 'uHi', 'uClip', 'uClipOn', 'uCap', 'uXray', 'uXcol', 'uAlpha']) U[n] = gl.getUniformLocation(p, n);
  U.uLDir = gl.getUniformLocation(p, 'uLDir'); U.uLCol = gl.getUniformLocation(p, 'uLCol');
  PROG = { p, U }; return PROG;
}
// ---- 矩阵工具（列主序 Float32Array(16)）
const M = {
  id: () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) { const [x, y, z, w] = q; const m = new Float32Array(16);
    m[0] = (1 - 2 * (y * y + z * z)) * s[0]; m[1] = 2 * (x * y + z * w) * s[0]; m[2] = 2 * (x * z - y * w) * s[0];
    m[4] = 2 * (x * y - z * w) * s[1]; m[5] = (1 - 2 * (x * x + z * z)) * s[1]; m[6] = 2 * (y * z + x * w) * s[1];
    m[8] = 2 * (x * z + y * w) * s[2]; m[9] = 2 * (y * z - x * w) * s[2]; m[10] = (1 - 2 * (x * x + y * y)) * s[2]; m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1; return m; },
  persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), m = new Float32Array(16); m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m; },
  look(e, c, u) { const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x); const m = M.id(); m[0] = x[0]; m[4] = x[1]; m[8] = x[2]; m[1] = y[0]; m[5] = y[1]; m[9] = y[2]; m[2] = z[0]; m[6] = z[1]; m[10] = z[2]; m[12] = -dot(x, e); m[13] = -dot(y, e); m[14] = -dot(z, e); return m; },
  pt(m, p) { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w]; },
  nm(m) { // 法线矩阵：左上 3×3 的逆转置
    const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10]; const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g; const det = a * A + b * B + c * C || 1;
    return new Float32Array([A / det, B / det, C / det, -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det, (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det]); },
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---- GLB 解析与上传
function parseGLB(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('不是有效的 GLB 模型文件');
  let off = 12, json = null, bin = null;
  while (off + 8 <= dv.byteLength) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); const body = buf.slice(off + 8, off + 8 + len); if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(body)); else if (type === 0x004E4942) bin = body; off += 8 + len; }
  if (!json) throw new Error('GLB 缺少 JSON 数据'); return { json, bin };
}
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }; const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor(j, bin, i) {
  const a = j.accessors[i]; const bv = j.bufferViews[a.bufferView]; const T = CT[a.componentType]; const n = NC[a.type]; const stride = bv.byteStride || 0; const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  if (!stride || stride === n * T.BYTES_PER_ELEMENT) return new T(bin, base, a.count * n);
  const out = new T(a.count * n), src = new DataView(bin); const get = { 5126: 'getFloat32', 5123: 'getUint16', 5125: 'getUint32', 5121: 'getUint8', 5122: 'getInt16', 5120: 'getInt8' }[a.componentType];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = src[get](base + k * stride + c * T.BYTES_PER_ELEMENT, true);
  return out;
}
function buildModel(gl, key, buf) {
  const { json: j, bin } = parseGLB(buf); const parts = []; let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const textures = new Map();
  const tex = (ti) => { if (textures.has(ti)) return textures.get(ti); const t = gl.createTexture(); const rec = { t, ready: false }; textures.set(ti, rec);
    const img = j.images[j.textures[ti].source]; const bv = j.bufferViews[img.bufferView]; const blob = new Blob([new Uint8Array(bin, bv.byteOffset || 0, bv.byteLength)], { type: img.mimeType || 'image/png' });
    const pr = createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none' }).then(bm => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); rec.ready = true; }).finally(() => pending.delete(pr));
    pending.add(pr); return rec; };
  const visit = (ni, parent) => {
    const nd = j.nodes[ni]; const local = nd.matrix ? new Float32Array(nd.matrix) : M.trs(nd.translation, nd.rotation, nd.scale); const world = M.mul(parent, local);
    if (nd.mesh !== undefined) {
      const prims = [];
      for (const pr of j.meshes[nd.mesh].primitives) {
        if (pr.mode !== undefined && pr.mode !== 4) continue;
        const pos = accessor(j, bin, pr.attributes.POSITION); const nor = pr.attributes.NORMAL !== undefined ? accessor(j, bin, pr.attributes.NORMAL) : null; const uv = pr.attributes.TEXCOORD_0 !== undefined ? accessor(j, bin, pr.attributes.TEXCOORD_0) : null;
        for (let k = 0; k < pos.length; k += 3) { const w = M.pt(world, [pos[k], pos[k + 1], pos[k + 2]]); for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], w[c]); mx[c] = Math.max(mx[c], w[c]); } }
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        const vb = (data, loc, n) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
        vb(pos, 0, 3); if (nor) vb(nor, 1, 3); else gl.disableVertexAttribArray(1); if (uv) vb(uv, 2, 2); else gl.disableVertexAttribArray(2);
        let count = pos.length / 3, itype = null;
        if (pr.indices !== undefined) { const idx = accessor(j, bin, pr.indices); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); const data = idx instanceof Uint8Array ? new Uint16Array(idx) : idx; gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW); count = idx.length; itype = data instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; }
        gl.bindVertexArray(null);
        const m = j.materials && pr.material !== undefined ? j.materials[pr.material] : {}; const pbr = m.pbrMetallicRoughness || {};
        prims.push({ vao, count, itype, hasN: !!nor, base: pbr.baseColorFactor || [.8, .8, .8, 1], metal: pbr.metallicFactor ?? 1, rough: pbr.roughnessFactor ?? 1, emis: m.emissiveFactor || [0, 0, 0], tex: pbr.baseColorTexture && j.textures ? tex(pbr.baseColorTexture.index) : null, double: !!m.doubleSided, blend: m.alphaMode === 'BLEND' });
      }
      parts.push({ name: nd.name || ('部件' + ni), world, prims });
    }
    for (const c of nd.children || []) visit(c, world);
  };
  const scene = j.scenes ? j.scenes[j.scene || 0] : { nodes: j.nodes.map((_, i) => i) };
  for (const ni of scene.nodes) visit(ni, M.id());
  if (!parts.length) throw new Error('模型中没有可显示的网格');
  const center = mn.map((v, i) => (v + mx[i]) / 2); const radius = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1;
  const m = { key, parts, min: mn, max: mx, center, radius }; models.set(key, m); return m;
}
export function modelParts(buf) { try { const { json: j } = parseGLB(buf); return j.nodes.filter(n => n.mesh !== undefined).map((n, i) => n.name || '部件' + i); } catch (e) { return []; } }

const RIGS = {
  warmCool: { l: [[[-.55, -.62, -.56], [3.1, 2.75, 2.35]], [[.75, -.2, .62], [.75, 1.0, 1.35]], [[.3, .55, .9], [1.0, 1.25, 1.55]]], sky: [.32, .38, .46], ground: [.08, .07, .07] },
  softbox: { l: [[[-.2, -.9, -.4], [2.6, 2.55, 2.45]], [[.85, -.25, -.3], [.8, .82, .85]], [[.2, .4, .9], [.9, .95, 1.0]]], sky: [.45, .47, .5], ground: [.12, .12, .13] },
  rim: { l: [[[-.5, -.35, -.75], [1.4, 1.3, 1.2]], [[.6, -.3, .9], [2.4, 2.6, 3.0]], [[-.8, -.1, .7], [1.6, 1.5, 1.4]]], sky: [.18, .2, .26], ground: [.04, .04, .05] },
  studio: { l: [[[-.5, -.7, -.5], [2.6, 2.6, 2.6]], [[.7, -.2, -.4], [.9, .9, .95]], [[.1, -.3, .95], [1.4, 1.4, 1.5]]], sky: [.38, .4, .43], ground: [.1, .1, .1] },
};
const MATS = { aluminum: [[.91, .92, .93], 1, .32], steel: [[.62, .64, .66], 1, .28], copper: [[.95, .64, .54], 1, .3], gold: [[1, .78, .34], 1, .26], ceramic: [[.93, .92, .9], 0, .22], clay: [[.78, .77, .75], 0, .92], plastic: [[.8, .8, .8], 0, .42] };
const s2l = c => Math.pow(c / 255, 2.2);

register({ type: 'model3d', name: '实时三维模型', category: '三维', icon: 'tb:cube', size: [900, 680], isolate: false, aliases: ['三维模型', '3D模型', '模型'],
  desc: '直接渲染 GLB 三维模型：环绕镜头、拆解爆炸图、剖切看内部、透视外壳、部件高亮、材质替换与三种布光。参数都可打关键帧。显卡上实时计算。',
  props: [{ key: 'asset', label: '模型素材（GLB）', type: 'asset', kind: 'model', default: 'builtin:coupling.glb' },
    { key: 'yaw', label: '水平角度', type: 'number', min: -3600, max: 3600, default: 28 }, { key: 'pitch', label: '俯仰角度', type: 'number', min: -89, max: 89, default: 18 },
    { key: 'spin', label: '出场期间环绕角度', type: 'number', min: -3600, max: 3600, default: 24 }, { key: 'rotateSpeed', label: '持续自转（度/秒）', type: 'number', min: -720, max: 720, default: 0 },
    { key: 'distance', label: '镜头距离', type: 'number', min: .2, max: 10, default: 1 }, { key: 'fov', label: '视角（度）', type: 'number', min: 8, max: 90, default: 30 },
    { key: 'panX', label: '画面横移', type: 'number', min: -2, max: 2, default: 0 }, { key: 'panY', label: '画面竖移', type: 'number', min: -2, max: 2, default: 0 },
    { key: 'rig', label: '布光', type: 'choice', options: ['warmCool', 'softbox', 'rim', 'studio'], labels: ['冷暖轮廓', '柔光棚', '侧逆光', '标准三点'], default: 'warmCool' },
    { key: 'material', label: '材质', type: 'choice', options: ['original', 'aluminum', 'steel', 'copper', 'gold', 'ceramic', 'clay', 'plastic', 'tint'], labels: ['原材质', '拉丝铝', '钢', '铜', '金', '陶瓷', '白模（黏土）', '塑料', '按颜色着色'], default: 'original' },
    { key: 'tint', label: '着色颜色', type: 'color', default: 'accent' }, { key: 'exposure', label: '曝光', type: 'number', min: .1, max: 4, default: 1 },
    { key: 'explode', label: '拆解程度', type: 'number', min: 0, max: 6, default: 0 }, { key: 'axis', label: '拆解方向（Blender 轴）', type: 'choice', options: ['X', 'Y', 'Z'], labels: ['X', 'Y', 'Z（竖直）'], default: 'Z' },
    { key: 'parts', label: '部件位移（部件名, 位移）', type: 'table', columns: [{ key: 'name', label: '部件名', type: 'text' }, { key: 'd', label: '位移', type: 'number' }], default: [] },
    { key: 'highlight', label: '高亮部件名', type: 'text', default: '' }, { key: 'highlightColor', label: '高亮颜色', type: 'color', default: 'accent2' }, { key: 'highlightAmount', label: '高亮强度', type: 'number', min: 0, max: 1, default: 0 },
    { key: 'cut', label: '剖切', type: 'choice', options: ['none', 'x', 'y', 'z'], labels: ['不剖切', '沿 X', '沿竖直方向', '沿前后方向'], default: 'none' }, { key: 'cutPos', label: '剖切位置', type: 'number', min: -1.2, max: 1.2, default: 0 }, { key: 'capColor', label: '剖面颜色', type: 'color', default: 'accent2' },
    { key: 'xray', label: '外壳透视', type: 'number', min: 0, max: 1, default: 0 }, { key: 'solidParts', label: '透视时保持实体的部件（逗号分隔）', type: 'text', default: '' },
    { key: 'shadow', label: '地面阴影', type: 'bool', default: true }, { key: 'legacyTiming', label: '旧版节奏', type: 'bool', default: false, hidden: true }],
  defaults() { const o = {}; for (const p of this.props) o[p.key] = structuredClone(p.default); return o; },
  draw(ctx, p, env) {
    if (!p.asset) return;
    const url = p.asset;
    let gl; try { gl = ctxGL(); } catch (e) { if (env.strict) throw e; ctx.fillStyle = env.color('muted'); ctx.font = env.font(22, 500); ctx.textAlign = 'center'; ctx.fillText(e.message, env.w / 2, env.h / 2); return; }
    let model = models.get(url);
    if (!model) {
      const buf = env.assets && env.assets.model(url);
      if (!buf) { env.need('glb:' + url); if (!env.strict) { ctx.fillStyle = env.color('muted'); ctx.font = env.font(22, 500); ctx.textAlign = 'center'; ctx.fillText('三维模型加载中…', env.w / 2, env.h / 2); } return; }
      model = buildModel(gl, url, buf);
    }
    const m = ctx.getTransform(); const sx = Math.hypot(m.a, m.b), sy = Math.hypot(m.c, m.d);
    let W = Math.max(8, Math.round(env.w * sx)), H = Math.max(8, Math.round(env.h * sy)); const cap = env.quality === 'preview' ? 1400 : 2600; const f = Math.min(1, cap / Math.max(W, H)); W = Math.round(W * f); H = Math.round(H * f);
    if (glCanvas.width !== W || glCanvas.height !== H) { glCanvas.width = W; glCanvas.height = H; }
    const P = program(gl); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(P.p);
    // 拆解位移（Blender 轴 → glTF 轴：X→X，Y→−Z，Z→Y）
    const axisV = { X: [1, 0, 0], Y: [0, 0, -1], Z: [0, 1, 0] }[p.axis || 'Z'] || [0, 1, 0];
    const offsets = new Map((Array.isArray(p.parts) ? p.parts : []).filter(Array.isArray).map(r => [String(r[0]), num(+r[1], 0)]));
    const maxOff = Math.max(0, ...[...offsets.values()].map(Math.abs));
    let explode = num(p.explode, 0); if (p.legacyTiming) explode = ease('smooth', (env.u - .12) / .7) * num(p.explode, 1);
    const frameR = model.radius + maxOff * Math.max(1, num(p.explode, 0)) * .75;
    const norm = 1 / frameR; const c = model.center;
    let yaw = num(p.yaw, 28) + num(p.spin, 0) * (p.legacyTiming ? ease('smooth', env.u) : ease('inOut', env.u)) + num(p.rotateSpeed, 0) * env.life; const pitch = clamp(num(p.pitch, 18), -89, 89);
    const fov = num(p.fov, 30) * Math.PI / 180; const dist = 1 / Math.sin(fov / 2) * num(p.distance, 1) * 1.04;
    const yr = yaw * Math.PI / 180, pr = pitch * Math.PI / 180; const eye = [dist * Math.cos(pr) * Math.sin(yr), dist * Math.sin(pr), dist * Math.cos(pr) * Math.cos(yr)];
    const target = [0, 0, 0]; const view0 = M.look(eye, target, [0, 1, 0]);
    // 画面平移：在视图空间移动
    const view = M.mul(M.trs([-num(p.panX, 0), -num(p.panY, 0), 0]), view0);
    const proj = M.persp(fov, W / H, Math.max(.01, dist - 3), dist + 3);
    gl.uniformMatrix4fv(P.U.uView, false, view); gl.uniformMatrix4fv(P.U.uProj, false, proj); gl.uniform3fv(P.U.uCam, eye);
    const rig = RIGS[p.rig] || RIGS.warmCool; const camRot = [view0[0], view0[4], view0[8], view0[1], view0[5], view0[9], view0[2], view0[6], view0[10]];
    const toWorld = v => norm3([camRot[0] * v[0] + camRot[3] * v[1] + camRot[6] * v[2], camRot[1] * v[0] + camRot[4] * v[1] + camRot[7] * v[2], camRot[2] * v[0] + camRot[5] * v[1] + camRot[8] * v[2]]);
    const ld = [], lc = []; for (const [d, col] of rig.l) { ld.push(...toWorld(d)); lc.push(...col); }
    gl.uniform3fv(P.U.uLDir, ld); gl.uniform3fv(P.U.uLCol, lc); gl.uniform3fv(P.U.uSky, rig.sky); gl.uniform3fv(P.U.uGround, rig.ground); gl.uniform1f(P.U.uExposure, num(p.exposure, 1));
    const hc = colorRGBA(p.highlightColor || 'accent2', env.pal); gl.uniform3f(P.U.uXcol, s2l(hc[0]), s2l(hc[1]), s2l(hc[2]));
    const cutAxis = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[p.cut]; const capc = colorRGBA(p.capColor || 'accent2', env.pal);
    gl.uniform1i(P.U.uClipOn, cutAxis ? 1 : 0); if (cutAxis) gl.uniform4f(P.U.uClip, cutAxis[0], cutAxis[1], cutAxis[2], num(p.cutPos, 0) * model.radius * norm); gl.uniform3f(P.U.uCap, s2l(capc[0]), s2l(capc[1]), s2l(capc[2]));
    const tint = colorRGBA(p.tint || 'accent', env.pal); const xr = clamp01(num(p.xray, 0)); const solid = new Set(String(p.solidParts || '').split(/[,，]/).map(s => s.trim()).filter(Boolean));
    const drawPart = (part, xray) => {
      const off = offsets.get(part.name) || 0; const d = off * explode * norm;
      const modelM = M.mul(M.trs([axisV[0] * d - c[0] * norm, axisV[1] * d - c[1] * norm, axisV[2] * d - c[2] * norm], [0, 0, 0, 1], [norm, norm, norm]), part.world);
      gl.uniformMatrix4fv(P.U.uModel, false, modelM); gl.uniformMatrix3fv(P.U.uNM, false, M.nm(modelM));
      const hi = p.highlight && (p.highlight === part.name || String(p.highlight).split(/[,，]/).map(s => s.trim()).includes(part.name)) ? clamp01(num(p.highlightAmount, 0)) : 0;
      gl.uniform4f(P.U.uHi, s2l(hc[0]), s2l(hc[1]), s2l(hc[2]), hi * 1.2); gl.uniform1f(P.U.uXray, xray ? xr : 0); gl.uniform1f(P.U.uAlpha, 1);
      for (const pm of part.prims) {
        let base = pm.base, metal = pm.metal, rough = pm.rough; const mo = MATS[p.material];
        if (mo) { base = [...mo[0], 1]; metal = mo[1]; rough = mo[2]; } else if (p.material === 'tint') { base = [s2l(tint[0]), s2l(tint[1]), s2l(tint[2]), 1]; metal = .1; rough = .45; }
        gl.uniform4fv(P.U.uBase, base); gl.uniform1f(P.U.uMetal, metal); gl.uniform1f(P.U.uRough, rough); gl.uniform3fv(P.U.uEmis, pm.emis);
        const ht = pm.tex && pm.tex.ready && !mo && p.material !== 'tint'; gl.uniform1i(P.U.uHasTex, ht ? 1 : 0); if (ht) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pm.tex.t); gl.uniform1i(P.U.uTex, 0); }
        gl.uniform1i(P.U.uHasN, pm.hasN ? 1 : 0);
        gl.bindVertexArray(pm.vao); if (pm.itype) gl.drawElements(gl.TRIANGLES, pm.count, pm.itype, 0); else gl.drawArrays(gl.TRIANGLES, 0, pm.count);
      }
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    for (const part of model.parts) if (xr <= 0 || solid.has(part.name)) drawPart(part, false);
    if (xr > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); for (const part of model.parts) if (!solid.has(part.name)) drawPart(part, true); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindVertexArray(null);
    // 地面接触阴影（二维柔影）
    if (p.shadow !== false) {
      const vp = M.mul(proj, view); const yb = (model.min[1] - c[1]) * norm; const r0 = Math.max(model.max[0] - model.min[0], model.max[2] - model.min[2]) * norm * .62;
      const pc = M.pt(vp, [0, yb, 0]), px = M.pt(vp, [r0, yb, 0]), pz = M.pt(vp, [0, yb, r0]);
      const toL = q => [(q[0] * .5 + .5) * env.w, (1 - (q[1] * .5 + .5)) * env.h]; const [cx, cy] = toL(pc); const ax = Math.hypot(...sub2(toL(px), [cx, cy])), az = Math.max(ax * .12, Math.hypot(...sub2(toL(pz), [cx, cy])));
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, Math.min(1, az / Math.max(1, ax))); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ax * 1.1); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(.55, 'rgba(0,0,0,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, ax * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.drawImage(glCanvas, 0, 0, W, H, 0, 0, env.w, env.h);
  } });
const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }; const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
globalThis.__XE_model3d = null;
import('./core.js').then(c => { globalThis.__XE_model3d = c.component('model3d'); });
