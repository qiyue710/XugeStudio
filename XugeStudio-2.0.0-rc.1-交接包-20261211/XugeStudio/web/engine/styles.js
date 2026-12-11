// 内置风格包：色板、字体、质感。所有组件的“主色/辅色/正文”等颜色令牌都从这里取值。
import { registerStyle } from './core.js';

const S = (id, name, dark, colors, extra = {}) => registerStyle(id, { name, dark, colors, fonts: { heading: 'sans', headingWeight: 900, body: 'sans', bodyWeight: 400, ...(extra.fonts || {}) },
  radius: 22, vignette: dark ? .42 : .12, grain: dark ? .035 : .02, background: { type: 'bgGradient', props: {} }, ...extra });

S('深海蓝', '深海蓝', true, { bg: '#08142a', bg2: '#173061', panel: '#132a52', text: '#f3f6fb', muted: '#9db0cc', accent: '#5cc8ff', accent2: '#ffb35c', accent3: '#9b8cff', good: '#4fd1a5', warn: '#ffd166', bad: '#ff6b6b', line: '#2d4a7a' });
S('石墨', '石墨', true, { bg: '#0f1114', bg2: '#22262e', panel: '#1d2128', text: '#f4f4f5', muted: '#a1a1aa', accent: '#22d3ee', accent2: '#f59e0b', accent3: '#a78bfa', good: '#34d399', warn: '#fbbf24', bad: '#f87171', line: '#3a3f48' });
S('科技紫', '科技紫', true, { bg: '#0c0a1d', bg2: '#251a52', panel: '#1b1540', text: '#f5f3ff', muted: '#a8a0d4', accent: '#8b6cff', accent2: '#00e0b8', accent3: '#ff5ca8', good: '#00e0b8', warn: '#ffc857', bad: '#ff5c7a', line: '#3a2f73' }, { background: { type: 'bgBlobs', props: {} } });
S('森绿', '森绿', true, { bg: '#0b1712', bg2: '#173a2a', panel: '#13301f', text: '#eef6ee', muted: '#9fbaa8', accent: '#7bd389', accent2: '#f2c14e', accent3: '#62b6e8', good: '#7bd389', warn: '#f2c14e', bad: '#ef6f6c', line: '#2a5040' });
S('晨光', '晨光', false, { bg: '#eef1f7', bg2: '#ffffff', panel: '#ffffff', text: '#131722', muted: '#5b6475', accent: '#2f6bff', accent2: '#ff7a45', accent3: '#12b886', good: '#12b886', warn: '#f59f00', bad: '#e03131', line: '#d3d9e4' }, { fonts: { headingWeight: 900 } });
S('纸白', '纸白', false, { bg: '#f0ebdf', bg2: '#fffcf3', panel: '#fffdf7', text: '#1c2c32', muted: '#4f6669', accent: '#16686c', accent2: '#ad513b', accent3: '#3d5a99', good: '#2e7d4f', warn: '#b7791f', bad: '#c0392b', line: '#cfc5b0' }, { fonts: { heading: 'serif', headingWeight: 700 } });
// 1.0 旧版主题（迁移旧工程时保持原貌）
S('深海蓝（旧版）', '深海蓝（旧版）', true, { bg: '#091123', bg2: '#1c3053', panel: '#14264a', text: '#f6f2e8', muted: '#b0bdd1', accent: '#80c9fc', accent2: '#ffc787', accent3: '#b5aff8', good: '#82dfcf', warn: '#ffc787', bad: '#f58a9b', line: '#2d4166' });
S('午夜青', '午夜青', true, { bg: '#07141d', bg2: '#163440', panel: '#10303b', text: '#f5f1df', muted: '#a8bdc1', accent: '#9af1dd', accent2: '#ffad70', accent3: '#7fb7ff', good: '#7ee2a8', warn: '#ffd27a', bad: '#ff7b72', line: '#24505c' });
S('暖砂', '暖砂', true, { bg: '#241b1c', bg2: '#493533', panel: '#3a2a29', text: '#fff3df', muted: '#d5bab1', accent: '#f3cf8f', accent2: '#dc909d', accent3: '#9fc6e8', good: '#9fd8a8', warn: '#f3cf8f', bad: '#e5797a', line: '#5b4542' });
S('苍兰', '苍兰', true, { bg: '#141325', bg2: '#353148', panel: '#24213a', text: '#f2ecfa', muted: '#bcb6d1', accent: '#b5aff8', accent2: '#82dfcf', accent3: '#f7b0c8', good: '#82dfcf', warn: '#f7d08a', bad: '#f58a9b', line: '#45405e' });
