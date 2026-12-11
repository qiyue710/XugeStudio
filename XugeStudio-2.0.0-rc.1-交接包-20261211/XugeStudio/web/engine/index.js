// 引擎入口：加载全部内置组件与风格，导出统一接口。扩展组件放在 extensions/ 目录，启动时自动载入。
export * from './core.js';
export * from './render.js';
export { AssetStore, loadFonts } from './assets.js';
import './styles.js';
import './text.js';
import './shapes.js';
import './media.js';
import './diagram.js';
import './charts.js';
import './science.js';
import './backgrounds.js';
import './model3d.js';
export { compileExpr } from './charts.js';
export { parseRich } from './text.js';
export { migrateLegacy } from './migrate.js';
export { normalizeScene, validateScene, newScene, newShot, newNode, uid } from './scene.js';

// 载入扩展组件（extensions/*.js），每个文件调用 register() 注册新组件
export async function loadExtensions(list) {
  const out = [];
  for (const url of list || []) { try { await import(url); out.push({ url, ok: true }); } catch (e) { out.push({ url, ok: false, error: String(e && e.message || e) }); } }
  return out;
}
