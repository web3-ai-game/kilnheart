/* WebSocket 伺服器端（RFC 6455），只用 Node 內建模組。不協商壓縮：封包已經是緊湊的二進位，壓了省不到多少，卻要多吃記憶體與 CPU。 */
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', utf8 = new TextDecoder('utf-8', { fatal: true });
export function refuse(socket, code, text) { if (socket.writable) socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); setTimeout(() => socket.destroy(), 1000).unref(); }

/* 握手。格式不符就回 400 並回傳 null */
export function accept(req, socket, head, opt) {
  const key = req.headers['sec-websocket-key'] || ''; if (req.method !== 'GET' || (req.headers.upgrade || '').toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || !/^[A-Za-z0-9+/]{22}==$/.test(key)) { refuse(socket, 400, 'Bad Request'); return null; }
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(key+GUID).digest('base64')}\r\n\r\n`);
  return new Conn(socket, head, opt);
}

/* 事件：message(data, isBinary)、close(code)。max 可隨登入狀態調整 */
export class Conn extends EventEmitter {
  constructor(socket, head, { max = 1024, backlog = 512*1024 } = {}) {
    super(); this.k = socket; this.max = max; this.backlog = backlog; this.buf = []; this.have = 0; this.parts = null; this.partLen = 0; this.partOp = 0; this.open = true; this.code = 1006; this.seen = Date.now(); this.out = 0;
    socket.setTimeout(0); socket.setNoDelay(true); socket.on('data', d => this.feed(d)); socket.on('error', () => this.drop()); socket.on('close', () => this.done()); socket.on('end', () => this.drop()); if (head?.length) queueMicrotask(() => this.feed(head));
  }
  feed(d) {
    if (!this.open) return; this.seen = Date.now(); this.buf.push(d); this.have += d.length;
    try { while (this.open && this.frame()); } catch { this.close(1002); }
  }
  /* 前 n 個位元組；分段收到時才合併，合併後只留一塊 */
  peek(n) { if (this.have < n) return null; if (this.buf[0].length < n) this.buf = [Buffer.concat(this.buf)]; return this.buf[0]; }
  skip(n) { this.have -= n; const b = this.buf[0].subarray(n); if (b.length) this.buf[0] = b; else this.buf.shift(); }
  frame() {
    let b = this.peek(2); if (!b) return false; const fin = b[0] & 128, op = b[0] & 15, len7 = b[1] & 127; if (b[0] & 112 || !(b[1] & 128)) { this.close(1002); return false; }            // RSV 必須為 0；客戶端一定要遮罩
    const ctl = op >= 8; if (ctl ? !fin || len7 > 125 || op > 10 : op > 2) { this.close(1002); return false; } let h = 2, n = len7; if (len7 === 126) { b = this.peek(4); if (!b) return false; n = b.readUInt16BE(2); h = 4; } else if (len7 === 127) { b = this.peek(10); if (!b) return false; if (b.readUInt32BE(2)) { this.close(1009); return false; } n = b.readUInt32BE(6); h = 10; }
    if (!ctl && n+this.partLen > this.max) { this.close(1009); return false; } b = this.peek(h+4+n); if (!b) return false;
    const mask = b.subarray(h, h+4), p = Buffer.allocUnsafe(n), o = h+4; for (let i = 0; i < n; i++) p[i] = b[o+i] ^ mask[i & 3]; this.skip(o+n);
    if (op === 8) { this.close(n >= 2 ? 1000 : 1005); return false; } if (op === 9) { this.write(10, p); return true; } if (op === 10) return true;
    if (op === 0 ? !this.parts : this.parts) { this.close(1002); return false; } if (op) { this.parts = []; this.partOp = op; this.partLen = 0; } this.parts.push(p); this.partLen += n; if (this.parts.length > 64) { this.close(1009); return false; }
    if (fin) { const all = this.parts.length > 1 ? Buffer.concat(this.parts) : this.parts[0], bin = this.partOp === 2; this.parts = null; this.partLen = 0; let m = all; if (!bin) try { m = utf8.decode(all); } catch { this.close(1007); return false; } this.emit('message', m, bin); } return true;
  }
  write(op, p) {
    if (!this.open || !this.k.writable) return false; if (this.k.writableLength > this.backlog) { this.drop(); return false; }                                                      // 收不動的客戶端直接斷，讓它重連
    const n = p.length, h = Buffer.allocUnsafe(n < 126 ? 2 : n < 65536 ? 4 : 10); h[0] = 128 | op; if (n < 126) h[1] = n; else if (n < 65536) { h[1] = 126; h.writeUInt16BE(n, 2); } else { h[1] = 127; h.writeUInt32BE(0, 2); h.writeUInt32BE(n, 6); }
    this.out += h.length+n; this.k.cork(); this.k.write(h); this.k.write(p); this.k.uncork(); return true;
  }
  /* 位元組會留在送出佇列裡，呼叫端之後不可再改同一塊緩衝 */
  send(data) { return typeof data === 'string' ? this.write(1, Buffer.from(data)) : this.write(2, data); }
  json(o) { return this.send(JSON.stringify(o)); }
  ping() { this.write(9, Buffer.alloc(0)); }
  close(code = 1000, why = '') {
    if (!this.open) return; this.code = code; if (code !== 1005 && code !== 1006) { const w = Buffer.from(why).subarray(0, 120), p = Buffer.alloc(2+w.length); p.writeUInt16BE(code, 0); w.copy(p, 2); this.write(8, p); } this.open = false; this.k.end(); setTimeout(() => this.k.destroy(), 1500).unref(); this.done();
  }
  drop() { this.open = false; this.k.destroy(); this.done(); }
  done() { this.open = false; this.buf = []; this.have = 0; if (this.over) return; this.over = true; this.emit('close', this.code); }
}
