/* 連線的介面：帳號、帶存檔、配對、斷線遮罩。通訊與存檔都在 net.js，這裡只有畫面與流程。
   伺服器沒開也不影響單機：所有失敗都落回本機模式，並用一句話說明。 */
import { errText } from './net.js';
import { MODES } from './battle.js';
import { FN } from './data.js';
import * as S from './save.js';

const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export class Online {
  constructor(app) {
    this.app = app; const n = app.net; this.q = null;
    n.on('done', t => app.ui?.finished(t)); n.on('queue', d => { this.q = d; this.queueText(); });
    n.on('start', d => { this.q = null; app.fightNet(d); });
    n.on('drop', () => this.mask(true)); n.on('up', () => this.mask(false));
    n.on('error', c => { this.mask(false); if (this.q) { this.q = null; app.ui.modal(''); } app.ui?.toast(errText(c)); });
    n.on('kick', () => { this.mask(false); this.q = null; if (app.B) app.quit(); app.net.apply(S.load()); app.ui.reset(); app.ui.screen('title'); app.ui.toast('這個帳號在別處登入了'); });
  }
  get on() { return this.app.net.in; }
  mask(v) { let e = $('#drop'); if (v && !e) { e = document.createElement('div'); e.id = 'drop'; e.innerHTML = '<div><i></i><b>連線中斷，正在重新連線</b><span>你的機甲先由 AI 接手</span></div>'; document.body.append(e); } if (!v) e?.remove(); }

  /* ---------- 帳號 ---------- */
  /* full：指揮官頁面才放綁定鍵 */
  badge(full = false) { const g = full && this.on ? { 1: '<button class="gh gg" data-a="gbind">綁定 Google</button>', 2: '<small>已綁定 Google</small>' }[this.app.net.google] || '' : ''; return this.on ? `<div class="acc"><span><small>已登入</small><b data-raw>${esc(this.app.net.name)}</b></span>${g}<button class="gh" data-a="logout">登出</button></div>` : `<div class="acc"><span><b>連線對戰</b><small>登入後與真人同場，機庫存在伺服器</small></span><button class="cta sm" data-a="signin">登入</button></div>`; }
  form(reg = false, msg = '') {
    this.app.ui.modal(`<form class="dlg sm login" autocomplete="on"><button type="button" class="cl" data-a="close" aria-label="關閉">✕</button><h3>${reg ? '建立帳號' : '登入'}</h3><label>帳號<input type="text" name="username" minlength="3" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false" required></label><label>密碼<input type="password" name="password" minlength="8" maxlength="72" autocomplete="${reg ? 'new-password' : 'current-password'}" required></label><p class="er" role="alert">${msg}</p><div class="row"><button type="button" class="gh" data-a="${reg ? 'signin' : 'signup'}">${reg ? '已有帳號' : '建立帳號'}</button><button class="cta">${reg ? '建立並登入' : '登入'}</button></div><button type="button" class="gh gg" data-a="google" hidden>使用 Google 登入</button></form>`);
    { const b = $('.login .gg'); this.app.net.call('ginfo').then(r => { b.hidden = !r.on; }, () => { /* 連不上就不顯示，帳密那邊會說明 */ }); }
    const f = $('.login'); f.elements.username.focus(); f.onsubmit = async e => {
      e.preventDefault(); if (this.busy) return; this.busy = true; const b = f.querySelector('.cta'), er = f.querySelector('.er'); b.disabled = true; er.textContent = '';
      try { await this.app.net[reg ? 'register' : 'login'](f.elements.username.value.trim(), f.elements.password.value); this.welcome(); } catch (x) { if (f.isConnected) er.textContent = errText(x); this.app.snd.play('no'); } finally { this.busy = false; b.disabled = false; }
    };
  }
  /* ---------- Google ---------- */
  async google(link) { if (this.busy) return; this.busy = true; try { location.assign(await this.app.net.googleUrl(link)); } catch (e) { this.app.ui.toast(errText(e)); this.app.snd.play('no'); } finally { this.busy = false; } }
  /* 從 Google 跳回來。back 是 net.googleBack() 的結果，等標題畫面好了才叫 */
  async returned(back) {
    const { ui, net } = this.app; if (back.error) { if (back.error !== 'cancel') ui.toast(errText(back.error)); return; }
    try {
      if (back.link) { if (!this.on) throw new Error('bad_token'); await net.googleLink(back.token); ui.toast('已綁定 Google，下次可以直接用 Google 登入'); return; }
      if (this.on) return; const r = await net.googleLogin(back.token); if (r.ticket) this.naming(r.ticket); else this.welcome();
    } catch (e) { ui.toast(errText(e.code ? e : e.message)); }
  }
  naming(ticket) {
    this.app.ui.modal(`<form class="dlg sm login"><button type="button" class="cl" data-a="close" aria-label="關閉">✕</button><h3>取一個名字</h3><p class="ds">第一次用 Google 登入，這個名字會顯示給其他玩家。</p><label>名字<input type="text" name="username" minlength="3" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" required></label><p class="er" role="alert"></p><div class="row"><button class="cta">建立並登入</button></div></form>`);
    const f = $('.login'); f.elements.username.focus(); f.onsubmit = async e => {
      e.preventDefault(); if (this.busy) return; this.busy = true; const b = f.querySelector('.cta'), er = f.querySelector('.er'); b.disabled = true; er.textContent = '';
      try { await this.app.net.googleName(ticket, f.elements.username.value.trim()); this.welcome(); } catch (x) { if (f.isConnected) er.textContent = x.code === 'taken' ? '這個名字有人用了。如果是你的舊帳號，先用密碼登入，再點左上角頭像綁定 Google' : errText(x); this.app.snd.play('no'); } finally { this.busy = false; b.disabled = false; }
    };
  }
  /* 第一次登入：問要不要把這台裝置的進度帶上去，只問一次 */
  welcome() {
    const { ui, net } = this.app; ui.reset(); if (!net.canClaim) { ui.modal(''); ui.screen('hangar'); return; } const l = S.load();
    ui.modal(`<div class="dlg sm"><h3>帶上這台裝置的進度？</h3><p class="ds">這台裝置有 ${Object.keys(l.mechs).length} 台機甲、${Object.keys(l.guns).length} 把武器。帶進帳號只有這一次機會，資源有上限。</p><div class="row"><button class="gh" data-a="claim" data-v="0">從頭開始</button><button class="cta" data-a="claim" data-v="1">帶進帳號</button></div></div>`);
  }
  async claim(yes) { const { ui, net } = this.app; try { await net.claim(yes ? S.load() : null); } catch (e) { ui.toast(errText(e)); return; } ui.reset(); ui.modal(''); ui.screen('hangar'); }

  /* ---------- 配對 ---------- */
  async queue(mode) {
    const { ui, net } = this.app; this.q = { mode, n: 1, left: null }; ui.modal(`<div class="dlg sm que"><div class="rad"><i></i><i></i><i></i></div><h3>配對中</h3><p class="ds" id="qt"></p><div class="row"><button class="gh w" data-a="unq">取消</button></div></div>`); this.queueText();
    try { await net.queue(MODES[mode] ? mode : null); } catch (e) { this.q = null; ui.modal(''); ui.toast(errText(e)); }
  }
  queueText() { const e = $('#qt'), q = this.q; if (!e || !q) return; e.textContent = `${MODES[q.mode]?.name || '兩種模式都可以'}　${q.fire >= 0 ? `火力 ${FN[q.fire]} 級　` : ''}已有 ${q.n || 1} 人${q.left > 0 ? `　${Math.ceil(q.left)} 秒後由 AI 補滿` : ''}`; }
  async unqueue() { this.q = null; this.app.ui.modal(''); try { await this.app.net.cancel(); } catch { /* 已經開打或斷線，另有事件處理 */ } }

  /* 回傳 true 代表這個按鍵由這裡處理 */
  act(a, v) {
    const { snd, ui, net } = this.app; switch (a) {
      case 'signin': case 'signup': snd.play('ui'); this.form(a === 'signup'); return true;
      case 'logout': snd.play('back'); net.logout().then(() => { ui.reset(); ui.modal(''); ui.screen('title'); }); return true;
      case 'google': snd.play('ui'); this.google(false); return true; case 'gbind': snd.play('ui'); this.google(true); return true;
      case 'claim': snd.play('tick'); this.claim(v === '1'); return true; case 'unq': snd.play('back'); this.unqueue(); return true;
    } return false;
  }
}
