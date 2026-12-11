// 扩展组件示例：数字/文字徽章。说明见 extensions/说明.md。
// 扩展文件放进 extensions 文件夹即可自动载入，不需要修改核心程序；它和内置组件一样出现在素材库、AI 说明书与校验里。
import { register } from '/web/engine/core.js';

register({
  type: 'badge', name: '徽章', category: '图解', icon: 'tb:circle-number-1', size: [120, 120], aliases: ['数字徽章', '序号'],
  desc: '圆形或圆角方形徽章，中间是数字或短文字。常用于步骤序号、标注编号、数量提示。（扩展组件示例）',
  props: [
    { key: 'text', label: '文字', type: 'text', default: '1' },
    { key: 'shape', label: '形状', type: 'choice', options: ['circle', 'rounded'], labels: ['圆形', '圆角方形'], default: 'circle' },
    { key: 'fill', label: '底色', type: 'color', default: 'accent' },
    { key: 'color', label: '文字颜色', type: 'color', default: 'bg' },
    { key: 'ring', label: '外环', type: 'bool', default: true },
  ],
  draw(ctx, p, env) {
    const s = Math.min(env.w, env.h), cx = env.w / 2, cy = env.h / 2, k = env.reveal < 1 ? Math.max(0, env.reveal) : 1;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
    if (p.ring) { ctx.strokeStyle = env.color(p.fill || 'accent', .35); ctx.lineWidth = s * .06; ctx.beginPath(); ctx.arc(0, 0, s * .47, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = env.color(p.fill || 'accent'); ctx.beginPath();
    if (p.shape === 'rounded') ctx.roundRect(-s * .4, -s * .4, s * .8, s * .8, s * .18); else ctx.arc(0, 0, s * .4, 0, Math.PI * 2);
    ctx.fill(); ctx.shadowColor = 'transparent';
    const t = String(p.text ?? ''); ctx.fillStyle = env.color(p.color || 'bg'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let fs = s * (t.length <= 1 ? .46 : t.length === 2 ? .38 : .28); ctx.font = env.font(fs, 900); ctx.fillText(t, 0, s * .02);
    ctx.restore();
  },
});
