/* 全螢幕與隱藏網址列。Android 進場時自動全螢幕；iPhone 的瀏覽器多半不給網頁全螢幕，只能從主畫面開啟，所以改成提示。 */
const root = globalThis.document?.documentElement, req = root?.requestFullscreen || root?.webkitRequestFullscreen, touch = () => matchMedia('(pointer: coarse)').matches;
const ios = () => /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
export const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches && !isFull();
export const canFull = () => !!req && !installed();
export const hint = () => ios() && touch() && !installed();
/* auto：跟著玩家點按自動進入，只給 Android 類手機。iPad 往下滑會跳出全螢幕，跟拖曳操作衝突，留給設定裡手動開 */
export async function full(auto = false) {
  if (!canFull() || auto && (isFull() || !touch() || ios())) return;
  try { if (isFull()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); else await req.call(root, { navigationUI: 'hide' }); } catch { /* 瀏覽器不給就維持原樣 */ }
}
