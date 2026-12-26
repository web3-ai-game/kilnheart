/* 儲值：價格與訂單狀態一律以伺服器為準。伺服器說沒開放，就老實說沒開放，絕不先給貨 */
import * as S from './save.js';
import { skuOf } from './shop.js';
import { I } from './icons.js';
const C = { enabled: null, sandbox: false }; let asked = false; const cbs = [];
export function catalog(cb) { if (cb) { if (C.enabled !== null) { cb(); return C; } cbs.push(cb); } if (!asked) { asked = true; fetch('api/shop').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => Object.assign(C, { enabled: !!d.enabled, sandbox: !!d.sandbox, skus: d.skus })).catch(() => { C.enabled = false; }).then(() => cbs.splice(0).forEach(f => f())); } return C; }
const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async r => ({ ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) }));
export async function pay(ui, id) {
  const k = skuOf(id); if (!k || !S.skuOpen(ui.s, id)) return; const box = (h, p, btn = '') => ui.modal(`<div class="dlg sm"><button class="cl" data-a="close" aria-label="關閉">${I('x')}</button><h3>${h}</h3><p class="ds">${p}</p><div class="row"><button class="gh" data-a="close">關閉</button>${btn}</div></div>`);
  box(k.name, '正在建立訂單'); let o; try { o = await post('api/order', { sku: id }); } catch { return box('連不上伺服器', '訂單沒有建立，也沒有扣款。'); }
  if (!o.ok) return box(o.error === 'not_configured' ? '儲值尚未開放' : '訂單沒有建立', o.error === 'not_configured' ? '金流還沒接上，現在不會收款，也不會發貨。' : '沒有扣款，稍後再試。');
  const ord = o.order || o; box(`${k.name}　US$${((ord.usd ?? k.usd)/100).toFixed(2)}`, '這是本機沙盒訂單，不會真的收款，只用來驗證發貨流程。', '<button class="cta" id="sbx">模擬付款</button>');
  document.querySelector('#sbx').onclick = async () => { let r; try { r = await post('api/order/pay', { id: ord.id }); } catch { return box('連不上伺服器', '付款狀態不明，沒有發貨。'); } const g = r.ok && S.applyOrder(ui.s, r.order || r, Date.now()); if (!g) return box('付款沒有完成', '沒有發貨。'); ui.refresh(); ui.gain(g, '儲值入帳'); };
}
