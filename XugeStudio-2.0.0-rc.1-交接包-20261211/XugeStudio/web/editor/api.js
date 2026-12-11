// 本地服务接口（只在本机，写操作带会话令牌）
let TOKEN = '';
export function setToken(t) { TOKEN = t; }
export async function api(path, body, opts = {}) {
  const init = body === undefined ? { method: 'GET' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Xuge-Token': TOKEN }, body: JSON.stringify(body) };
  let r;
  try { r = await fetch(path, init); } catch (e) { throw new Error('无法连接本地服务（程序可能已关闭）'); }
  let j = null; try { j = await r.json(); } catch (e) { j = null; }
  if (!r.ok) { const err = new Error((j && j.error) || ('请求失败 ' + r.status)); err.status = r.status; err.data = j; throw err; }
  return j;
}
export async function upload(path, blob, onProgress) {
  return await new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(); x.open('POST', path); x.setRequestHeader('X-Xuge-Token', TOKEN);
    x.upload.onprogress = e => onProgress && e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch (e) { } if (x.status >= 200 && x.status < 300) resolve(j); else reject(new Error((j && j.error) || ('上传失败 ' + x.status))); };
    x.onerror = () => reject(new Error('上传中断')); x.send(blob);
  });
}
