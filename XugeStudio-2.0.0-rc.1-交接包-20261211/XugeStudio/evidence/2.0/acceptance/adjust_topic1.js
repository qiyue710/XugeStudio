// 审片意见 1：镜头4 力线上的光点默认是辅色（红橙），会被误看成“应力集中点”→ 改为与线条同色并缩小
for (const l of doc.shots[3].layers) if (l.type === 'path') { l.props.pulseColor = l.id.startsWith('fl') ? 'accent' : 'good'; l.props.pulseSize = 5; }
log.push('镜头4：16 条力线的光点改为与线条同色、缩小');
// 审片意见 2：镜头6 时间轴文字偏小
const tl = find(5, 'tl'); tl.props.size = 34; tl.h = 420; tl.y = 510; log.push('镜头6：时间轴字号 26→34');
// 审片意见 3：镜头7 引线指向了窗户中心，应指向外圈加强框边缘
const cal = find(6, 'cal'); cal.props.target = ''; cal.x = 900; cal.y = 200; cal.props.tx = -106; cal.props.ty = 111; log.push('镜头7：引线标注改为指向加强框右上缘');
// 审片意见 4：镜头7 结尾时三条要点应全部正常显示
const st = find(6, 'steps'); st.keys['props.active'].push([5.6, 0, 'step']); log.push('镜头7：5.6 秒起三条要点全部恢复正常亮度');
