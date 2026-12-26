/* 連線負載量測。兩段，兩種模式各半：
   一、完整賽程流量：不開網路，用真的房間編碼整場，統計每人每秒下行（含 WebSocket 與 TCP/IP 標頭）。
   二、20 個房間同時跑，每房 2 名真人連線；伺服器在獨立行程，量每 tick 耗時與實收流量。
   用法 node test/net_load.mjs [房間數] [秒數] */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from '../net/server.mjs';
import { Room, MODE_IDS } from '../net/room.mjs';
import { makeBot } from '../js/ai.js';
import { rng } from '../js/math.js';
import { HZ, EVERY } from '../js/wire.js';

const SELF = fileURLToPath(import.meta.url), LIMIT = 25, q = (a, k) => a[Math.min(a.length-1, Math.floor(a.length*k))], num = (a, b) => a-b;
if (process.argv[2] === 'server') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kilnload-')), big = [9999, 6e5], s = await createServer({ port: 0, data: dir, limits: { pair: big, acct: big, ip: big, reg: big, regAll: big, conns: 500 }, match: { wait: 60000, ready: 200 } }); s.hub.match = () => {};          // 這裡自己配房，固定每房 2 人
  /* 每 tick 同時記 CPU 時間（含收發封包）。經過時間會被同機其他程式搶走，判斷跟不跟得上要看 CPU 時間與實際 Hz */
  const cpu = [], use = () => { const u = process.threadCpuUsage(); return (u.user+u.system)/1000; }; let was = use(); s.hub.cost.push = function (v) { const u = use(); cpu.push(u-was); was = u; return Array.prototype.push.call(this, v); };
  process.on('message', async m => { if (m === 'open') { const L = s.hub.q; s.hub.q = []; for (let i = 0; i+1 < L.length; i += 2) s.hub.rooms.add(new Room(s.hub, [L[i], L[i+1]], MODE_IDS[(i >> 1) % MODE_IDS.length])); } if (m === 'mark') { s.hub.cost.length = cpu.length = 0; s.hub.steps = 0; globalThis.mark = [performance.now(), process.cpuUsage()]; } if (m === 'read') { const c = [...s.hub.cost].sort(num), w = performance.now()-globalThis.mark[0], u = process.cpuUsage(globalThis.mark[1]); process.send({ rooms: s.hub.rooms.size, p50: q(c, .5), p99: q(c, .99), max: c.at(-1), c50: q(cpu.sort(num), .5), c99: q(cpu, .99), cmax: cpu.at(-1), hz: s.hub.steps/w*1000, cpu: (u.user+u.system)/1000/w }); } if (m === 'stop') { await s.close(); await fs.rm(dir, { recursive: true }); process.exit(0); } }); process.send({ port: s.port });
} else {
  /* 一：AI 坐在真人位子上打滿整場，封包內容和真人對戰相同 */
  const flow = []; for (let g = 0; g < 6; g++) {
    const r = rng(g*31+7), rank = [100, 600, 1200][g%3], sec = [], hub = { opt: { ready: 1e9, grace: 1e9, idle: 0, pick: 1e9 }, count: g, rooms: new Set(), wake() {}, store: { edit: async () => ({}) } }, L = Array.from({ length: 6 }, (_, i) => { const conn = { json() {}, send(b) { const t = room.tick/HZ|0; if (!i) sec[t] = (sec[t] || 0)+b.length+4+40; } }; return { name: 'p'+i, r: rank, squad: makeBot(r, 0, 6+rank/60, rank, new Set()).squad, acc: { conn, room: null, d: { save: {} } } }; }); let room = { tick: 0 }; room = new Room(hub, L, MODE_IDS[g % MODE_IDS.length]); room.begin();
    while (!room.B.over) room.step(1e9); const a = sec.map(b => b/1024).sort(num); flow.push({ mode: room.mode, avg: a.reduce((x, y) => x+y, 0)/a.length, p99: q(a, .99), max: a.at(-1), t: room.B.t });
  }
  const top = Math.max(...flow.map(f => f.max)); console.log(`整場流量（每種模式 3 場）：${MODE_IDS.map(m => { const L = flow.filter(f => f.mode === m), a = k => L.reduce((n, f) => n+f[k], 0)/L.length; return `${m} 每人下行平均 ${a('avg').toFixed(1)} KB/s、最忙的一秒 ${Math.max(...L.map(f => f.max)).toFixed(1)} KB/s、平均 ${a('t').toFixed(0)} 秒`; }).join('；')}`);

  const N = +(process.argv[2] || 20), T = +(process.argv[3] || 15), child = fork(SELF, ['server']), msg = () => new Promise(r => child.once('message', r)), { port } = await msg(), C = [];
  class WS extends WebSocket { constructor(u) { super(u, { headers: { origin: 'http://localhost' } }); this.binaryType = 'arraybuffer'; } }
  const join = i => new Promise((ok, no) => { const w = new WS(`ws://127.0.0.1:${port}/`), c = { w, n: 0, gaps: [], last: 0, seq: 0 }; w.onerror = no; w.onopen = () => w.send(JSON.stringify({ i: 1, m: 'register', a: { name: `l${i}_${crypto.randomBytes(3).toString('hex')}`, pass: crypto.randomBytes(8).toString('hex') } })); w.onmessage = e => { if (typeof e.data !== 'string') { const t = performance.now(); c.n += e.data.byteLength+4+40; if (c.last) c.gaps.push(t-c.last); c.last = t; return; } const d = JSON.parse(e.data); if (d.err) no(new Error(d.err)); if (d.i === 1) w.send('{"i":2,"m":"queue"}'); if (d.i === 2) ok(c); if (d.ev === 'start') w.send('{"i":3,"m":"ready"}'); }; });
  for (let i = 0; i < N*2; i += 8) C.push(...await Promise.all(Array.from({ length: Math.min(8, N*2-i) }, (_, k) => join(i+k)))); child.send('open');
  /* 真人輸入：亂走加全開火，30 Hz */
  let k = 0; const drive = setInterval(() => { k++; for (const [i, c] of C.entries()) { if (k % 90 === i % 90) c.w.send(new Uint8Array([3, (k/90|0) % 3])); const a = k/60+i, b = new Uint8Array(14), v = new DataView(b.buffer); b[0] = 1; v.setUint16(1, c.seq = (c.seq+2) & 65535); v.setInt8(3, Math.sin(a)*120); v.setInt8(4, Math.cos(a)*120); b[5] = 15 | 64; v.setInt16(8, Math.sin(a)*3000); v.setInt16(10, 200); v.setInt16(12, Math.cos(a)*3000); c.w.send(b); } }, 33);
  await new Promise(r => setTimeout(r, 6000)); for (const c of C) { c.n = 0; c.gaps.length = 0; } child.send('mark'); const t0 = performance.now(); await new Promise(r => setTimeout(r, T*1000)); const s = (performance.now()-t0)/1000, KB = C.map(c => c.n/1024/s), gaps = C.flatMap(c => c.gaps).sort(num); child.send('read'); const m = await msg(); clearInterval(drive);
  console.log(`${m.rooms} 房 ${C.length} 名真人連線 ${T} 秒：每 tick CPU 時間 p50 ${m.c50.toFixed(2)} / p99 ${m.c99.toFixed(2)} / 最大 ${m.cmax.toFixed(2)} ms、經過時間 p50 ${m.p50.toFixed(2)} / p99 ${m.p99.toFixed(2)} / 最大 ${m.max.toFixed(2)} ms（預算 ${(1000/HZ).toFixed(1)}）、實際 ${m.hz.toFixed(1)} Hz、CPU ${(m.cpu*100).toFixed(0)}% 單核；每人下行平均 ${(KB.reduce((a, b) => a+b, 0)/KB.length).toFixed(1)}、最高 ${Math.max(...KB).toFixed(1)} KB/s；快照間隔 p50 ${q(gaps, .5).toFixed(0)} / p99 ${q(gaps, .99).toFixed(0)} ms（應為 ${(1000/HZ*EVERY).toFixed(0)}）`);
  child.send('stop'); await new Promise(r => child.on('exit', r)); for (const c of C) c.w.close(); assert.equal(m.rooms, N); assert(top < LIMIT && Math.max(...KB) < LIMIT, '下行超過 25 KB/s'); assert(m.c99 < 1000/HZ && m.hz > HZ*.97, '伺服器跟不上 60 Hz'); process.exit(0);
}
