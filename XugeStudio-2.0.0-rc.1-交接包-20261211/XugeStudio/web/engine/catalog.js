// 根据当前组件注册表（含扩展组件）生成《组件目录》与《AI 场景规范》，保证说明书与软件能力一致。
import { components, PRESETS, EASE_NAMES, TOKENS, STYLES, BASE_ANIM_NAMES, VERSION } from './core.js';
import { TRANSITIONS } from './render.js';

const TYPE = { number: '数值', int: '整数', color: '颜色', bool: '开关', choice: '选项', text: '文字', longtext: '多行文字', lines: '文字列表', points: '控制点[[x,y],…]（0～1）', table: '表格[[…],…]', grid: '单元格[[…],…]', icon: '图标名', asset: '素材', ref: '图层id 或 [x,y]', json: 'JSON' };
const fmtV = v => (v === null || v === undefined ? '无' : typeof v === 'string' ? (v === '' ? '空' : v) : JSON.stringify(v));
function propLine(p) {
  let extra = '';
  if (p.type === 'choice') extra = '可选 ' + p.options.map((o, i) => (p.labels && p.labels[i] !== undefined && String(p.labels[i]) !== String(o) ? `${o}（${p.labels[i]}）` : String(o))).join(' / ');
  else if ((p.type === 'number' || p.type === 'int') && p.min !== undefined) extra = `${p.min}～${p.max}`;
  else if (p.type === 'table' || p.type === 'grid') extra = p.columns ? '每行：' + p.columns.map(c => c.label).join('、') : '';
  else if (p.type === 'asset') extra = { image: '图片', video: '视频', audio: '声音', model: 'GLB 模型' }[p.kind] || '';
  return `- \`${p.key}\`（${p.label}，${TYPE[p.type] || p.type}，默认 ${fmtV(p.default)}${extra ? '，' + extra : ''}${p.anim ? '，可动画' : ''}）`;
}
export function catalogMarkdown() {
  const out = []; const cats = new Map();
  for (const c of components()) { if (c.background || c.type === 'plate3d') continue; (cats.get(c.category) || cats.set(c.category, []).get(c.category)).push(c); }
  for (const [cat, list] of cats) {
    out.push(`### ${cat}`);
    for (const c of list) {
      out.push(`#### \`${c.type}\` ${c.name}${c.aliases && c.aliases.length ? '（也写作：' + c.aliases.join('、') + '）' : ''}`);
      out.push(`${c.desc || ''} 默认尺寸 ${c.size[0]}×${c.size[1]}。`);
      const ps = c.props.filter(p => !p.hidden); if (ps.length) out.push(ps.map(propLine).join('\n')); else out.push('（无参数）');
      out.push('');
    }
  }
  out.push('### 背景（镜头的 background.type）');
  for (const c of components().filter(x => x.background)) { out.push(`#### \`${c.type}\` ${c.name}`); out.push(c.desc || ''); out.push(c.props.filter(p => !p.hidden).map(propLine).join('\n')); out.push(''); }
  return out.join('\n');
}
export function presetsMarkdown() {
  const g = { in: '入场', emph: '强调', loop: '循环', out: '退场' }; const lines = [];
  for (const k of ['in', 'emph', 'loop', 'out']) {
    lines.push(`- **${g[k]}**：` + Object.entries(PRESETS).filter(([, p]) => p.group === k).map(([id, p]) => `\`${id}\`（${p.name}${p.dur ? '，默认 ' + p.dur + ' 秒' : ''}${(p.opts || []).length ? '；选项 ' + p.opts.map(o => `${o.key}=${o.type === 'choice' ? o.options.join('|') : fmtV(o.default)}`).join('，') : ''}）`).join('、'));
  }
  return lines.join('\n');
}
export function buildSpec(template, zh, example) {
  const icons = Object.entries(zh || {}).slice(0, 220).map(([k, v]) => `${k}：${v.slice(0, 2).join(' ')}`).join('；');
  const map = {
    VERSION, STYLES: Object.keys(STYLES).map(s => '`' + s + '`').join('、'),
    BACKGROUNDS: components().filter(c => c.background).map(c => `\`${c.type}\`（${c.name}）`).join('、'),
    TRANSITIONS: Object.entries(TRANSITIONS).map(([k, v]) => `\`${k}\`（${v}）`).join('、'),
    PRESETS: presetsMarkdown(), BASEANIM: Object.entries(BASE_ANIM_NAMES).map(([k, v]) => `\`${k}\`（${v}）`).join('、'),
    EASES: Object.entries(EASE_NAMES).map(([k, v]) => `\`${k}\`（${v}）`).join('、'), TOKENS: Object.entries(TOKENS).map(([k, v]) => `\`${k}\`（${v}）`).join('、'),
    ICONS: icons, COMPONENTS: catalogMarkdown(), EXAMPLE: JSON.stringify(example || {}, null, 1),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in map ? map[k] : m));
}
