/* 會改動存檔的動作白名單。單機在瀏覽器跑、登入後在伺服器跑，用的是同一張表。
   參數逐個驗證：id 必須真的存在於目錄（只認自有屬性，擋 constructor 之類），uid 必須是自己倉庫裡的。
   儲值入帳（applyOrder）與戰後結算（settle）刻意不在這裡：前者要金流後端直接通知，後者只有伺服器房間能呼叫。 */
import * as S from './save.js';
import { MECHS, WEAPONS, PILOTS, WINGS, SPEC } from './data.js';
import { CRATES, kindOf, paintOf } from './shop.js';

const has = (o, k) => (typeof k === 'string' || typeof k === 'number') && Object.hasOwn(o, k), int = (a, b) => v => Number.isInteger(v) && v >= a && v <= b, opt = f => (v, s) => v === null || f(v, s);
const item = v => typeof v === 'string' && !!kindOf(v), mech = v => typeof v === 'string' && has(MECHS, v), myMech = (v, s) => typeof v === 'string' && has(s.mechs, v), gun = (v, s) => has(s.guns, v), mod = (v, s) => has(s.mods, v), pilot = (v, s) => typeof v === 'string' && has(PILOTS, v) && has(s.pilots, v), wing = (v, s) => typeof v === 'string' && has(WINGS, v) && has(s.wings, v);
const kind = v => v === 'mech' || v === 'gun', ref = (v, s, a) => a[0] === 'mech' ? myMech(v, s) : gun(v, s), slot = int(0, 3), paint = v => typeof v === 'string' && !!paintOf(v), uid = f => opt((v, s) => Number.isInteger(+v) && f(v, s));
/* 試裝單：w 每格與 wing 都是 id、null（卸下）或 ''（維持原樣；JSON 傳不了 undefined） */
const build = b => !!b && typeof b === 'object' && !Array.isArray(b) && Object.keys(b).every(k => k === 'w' || k === 'paint' || k === 'wing') && (b.w === undefined || Array.isArray(b.w) && b.w.length <= 4 && b.w.every(x => x == null || x === '' || typeof x === 'string' && has(WEAPONS, x))) && (b.paint == null || paint(b.paint)) && (b.wing == null || b.wing === '' || typeof b.wing === 'string' && has(WINGS, b.wing));
const plain = b => ({ w: Array.from(b.w || [], x => x === '' ? undefined : x), paint: b.paint || undefined, wing: b.wing === '' ? undefined : b.wing });

/* 名稱 → [參數檢查, 執行]。執行失敗回傳 false，存檔不變 */
const ACTS = {
  buy: [[item], s => id => S.buy(s, id)], craft: [[item], s => id => S.craft(s, id)], buyBuild: [[mech, build], s => (m, b) => S.buyBuild(s, m, plain(b))],
  equip: [[myMech, slot, uid(gun)], s => (m, i, u) => S.equip(s, m, i, u && +u)], equipMod: [[myMech, slot, uid(mod)], s => (m, i, u) => S.equipMod(s, m, i, u && +u)], upMod: [[mod], s => u => S.upMod(s, u)], scrapMod: [[mod], s => u => S.scrapMod(s, u)],
  assignPilot: [[myMech, opt(pilot)], s => (m, p) => S.assignPilot(s, m, p)], upPilot: [[pilot], s => p => S.upPilot(s, p)], assignWing: [[myMech, opt(wing)], s => (m, p) => S.assignWing(s, m, p)], upWing: [[wing], s => p => S.upWing(s, p)], setPaint: [[myMech, paint], s => (m, p) => S.setPaint(s, m, p)],
  setBay: [[int(0, 2), myMech], s => (i, m) => S.setBay(s, i, m)], setCol: [[myMech], s => id => S.setCol(s, id)], openBay: [[], s => () => S.openBay(s)],
  upgrade: [[kind, ref], (s, now) => (k, r) => S.upgrade(s, k, r, now)], rush: [[int(0, S.QUEUES-1)], (s, now) => i => S.rush(s, i, now)], setSpec: [[kind, ref, (v, s, a) => typeof v === 'string' && has(SPEC[a[0]], v)], s => (k, r, x) => S.setSpec(s, k, r, x)],
  openCrate: [[v => typeof v === 'string' && has(CRATES, v), v => v === 1 || v === 10, v => typeof v === 'boolean'], (s, now, rnd) => (id, n, free) => S.openCrate(s, id, { n, free, now, rnd })],
  claimTask: [[int(0, 9)], (s, now, rnd) => i => S.claimTask(s, i, rnd)], claimLogin: [[], (s, now, rnd) => () => S.claimLogin(s, now, rnd)], claimPass: [[int(1, 99), v => v === 'free' || v === 'prem'], (s, now, rnd) => (t, k) => S.claimPass(s, t, k, rnd)],
  claimAll: [[], (s, now, rnd) => () => { const g = S.claimable(s).flatMap(([t, k]) => S.claimPass(s, t, k, rnd) || []); return g.length ? g : false; }],
  buyPass: [[], s => () => S.buyPass(s)], buyDeal: [[int(0, 9)], s => i => S.buyDeal(s, i)], claimCard: [[], (s, now) => () => S.claimCard(s, now)],
  tick: [[], () => () => true],                                     // 完工與換日在 runAct 一開始就做了
  prefs: [[p => !!p && typeof p === 'object' && Object.entries(p).every(([k, v]) => k === 'name' ? cleanName(v) !== null : (k === 'sens' || k === 'vol') && Number.isFinite(v) && v >= 0 && v <= 3)], s => p => { Object.assign(s, p); if (p.name !== undefined) s.name = cleanName(p.name); return true; }],
};
export const ACT_NAMES = Object.keys(ACTS);
export const cleanName = v => { if (typeof v !== 'string') return null; const t = v.normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim(); return t.length >= 1 && t.length <= 14 ? t : null; };

/* 直接改 s。回傳 { r, tick, error }：r 是 save.js 的回傳值，tick 是這次順便完工或換季的東西。
   error 時呼叫端必須丟掉 s（伺服器跑在副本上，本機模式先自己備份） */
export function runAct(s, name, args, now, rnd) {
  if (typeof name !== 'string' || !Object.hasOwn(ACTS, name)) return { error: 'unknown_act' }; const [chk, run] = ACTS[name];
  if (!Array.isArray(args) || args.length !== chk.length) return { error: 'bad_args' };
  try { const t = S.tick(s, now, rnd); if (!chk.every((f, i) => f(args[i], s, args))) return { error: 'bad_args' }; const r = run(s, now, rnd)(...args); return { r: r === undefined ? true : r, tick: t.done.length || t.season ? t : null }; } catch { return { error: 'failed' }; }
}
