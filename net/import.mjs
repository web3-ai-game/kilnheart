/* 本機存檔帶上來（每個帳號一次）。內容完全由玩家控制，所以不修補，而是從零重建：只抄認得的欄位、每格驗證、最後套上限。
   抄不到的（特價清單、任務清單、月卡、訂單）一律由伺服器重新產生或歸零。 */
import * as S from '../js/save.js';
import { MECHS, WEAPONS, MODULES, PILOTS, WINGS, SPEC, SPEC_LV, MAXLV, MAXMK, upMins, vetAt } from '../js/data.js';
import { PAINTS, CRATES, PASS, SKUS, FRAG_NEED, dayOf, seasonOf, kindOf, paintOf } from '../js/shop.js';
import { cleanName } from '../js/acts.js';

/* 超過就截掉。數字抓「認真玩一兩個月」的量級，真的存檔碰不到，灌水的也佔不到太多便宜 */
export const CAP = { g: 300000, k: 2000, p: 5000, r: 1050, xp: vetAt(30), games: 3000, mk: 2, guns: 60, mods: 60, frag: FRAG_NEED-1 };
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : [], has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k), int = (v, lo, hi, d = lo) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : d;
const ents = (o, ok, max) => Object.fromEntries(Object.entries(obj(o)).filter(([k, v]) => ok(k, obj(v))).slice(0, max)), uid = k => /^[1-9]\d{0,5}$/.test(k), day = (v, now) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && v <= dayOf(now) ? v : '', ints = (v, lo, hi) => [...new Set(arr(v).filter(x => Number.isInteger(x) && x >= lo && x <= hi))];

export function importSave(o, now, rnd) {
  if (!o || typeof o !== 'object' || Array.isArray(o) || (o.v !== 1 && o.v !== 2)) return null; const f = S.fresh(), today = dayOf(now), lvl = q => { const lv = int(q.lv, 1, MAXLV), mk = int(q.mk, 1, Math.min(MAXMK, CAP.mk)); return { lv, mk }; }, sp = (kind, q, l) => has(SPEC[kind], q.sp) && (l.lv >= SPEC_LV || l.mk > 1) ? q.sp : null;
  const guns = ents(o.guns, (k, g) => uid(k) && has(WEAPONS, g.id), CAP.guns), mods = ents(o.mods, (k, m) => uid(k) && has(MODULES, m.id), CAP.mods), mechs = ents(o.mechs, k => has(MECHS, k), 99), pilots = ents(o.pilots, k => has(PILOTS, k), 99), wings = ents(o.wings, k => has(WINGS, k), 99);
  for (const k in guns) { const l = lvl(guns[k]); guns[k] = { id: guns[k].id, ...l, sp: sp('gun', guns[k], l) }; } for (const k in mods) mods[k] = { id: mods[k].id, lv: int(mods[k].lv, 1, 99) }; for (const k in pilots) pilots[k] = { lv: int(pilots[k].lv, 1, 99) }; for (const k in wings) wings[k] = { lv: int(wings[k].lv, 1, 99) };
  for (const k in mechs) { const m = mechs[k], l = lvl(m); mechs[k] = { ...l, sp: sp('mech', m, l), paint: typeof m.paint === 'string' && paintOf(m.paint) ? m.paint : 'primer', pilot: has(pilots, m.pilot) ? m.pilot : null, wing: has(wings, m.wing) ? m.wing : null, w: arr(m.w).slice(0, 4), mods: arr(m.mods).slice(0, 4) }; }
  const s = S.migrate({ v: o.v, name: cleanName(o.name) || f.name, g: o.g, k: o.k, p: o.p, r: o.r, xp: int(o.xp, 0, 1e9, int(o.games, 0, 3000)*140), games: o.games, wins: o.wins, run: int(o.run, -99, 99, 0), uid: 1, bay3: o.bay3 === true, guns, mods, mechs, pilots, wings, paints: arr(o.paints).filter(p => has(PAINTS, p)), col: has(mechs, o.col) ? o.col : null, bays: arr(o.bays).slice(0, 3).map(b => has(mechs, b) ? b : null),
    frag: Object.fromEntries(Object.entries(obj(o.frag)).filter(([k, n]) => kindOf(k) && n > 0).map(([k, n]) => [k, int(n, 0, CAP.frag)])), freeDay: day(o.freeDay, now), starter: o.starter === true, topped: Object.fromEntries(SKUS.filter(k => obj(o.topped)[k.id] === true).map(k => [k.id, true])), pity: Object.fromEntries(Object.keys(CRATES).filter(k => obj(o.pity)[k] > 0).map(k => [k, int(obj(o.pity)[k], 0, CRATES[k].pity-1)])),
    login: { day: day(obj(o.login).day, now), n: int(obj(o.login).n, 0, 7) } });
  s.sens = Number.isFinite(o.sens) ? Math.min(3, Math.max(.1, o.sens)) : f.sens; s.vol = Number.isFinite(o.vol) ? Math.min(1, Math.max(0, o.vol)) : f.vol; if (['auto', 'low', 'mid', 'high'].includes(o.quality)) s.quality = o.quality;
  /* 工坊：目標等級由現在的等級推算，不採信檔案裡寫的 */
  s.jobs = []; for (const j of arr(o.jobs).slice(0, S.QUEUES)) { const kind = obj(j).kind, ref = String(obj(j).ref), q = kind === 'mech' && has(s.mechs, ref) ? s.mechs[ref] : kind === 'gun' && has(s.guns, ref) ? s.guns[ref] : null; if (!q || !Number.isFinite(j.end) || S.jobOf(s, kind, ref) || (q.lv >= MAXLV && q.mk >= CAP.mk)) continue; const len = upMins(q.lv, q.mk)*6e4, end = Math.min(now+len, Math.max(now, j.end)); s.jobs.push({ kind, ref: kind === 'mech' ? ref : +ref, id: kind === 'mech' ? ref : q.id, to: q.lv >= MAXLV ? { lv: 1, mk: q.mk+1 } : { lv: q.lv+1, mk: q.mk }, start: end-len, end }); }
  /* 本季通行證：沒領的先領完，免得帶一疊未領獎勵繞過下面的上限 */
  const p = obj(o.pass), season = seasonOf(today); if (p.season === season) { s.pass = { season, xp: int(p.xp, 0, PASS.xp*PASS.tiers), prem: p.prem === true, free: ints(p.free, 1, PASS.tiers), paid: ints(p.paid, 1, PASS.tiers) }; for (const [t, k] of S.claimable(s)) S.claimPass(s, t, k, rnd); }
  const d = obj(o.daily), q = obj(o.deal); S.tick(s, now, rnd); if (d.day === today) { s.daily.got = ints(d.got, 0, 2); for (const [k, v] of Object.entries(obj(d.st))) if (/^(games|wins|kills|caps|dmg|heal|ups)$/.test(k)) s.daily.st[k] = int(v, 0, 1e6); } if (q.day === today) s.deal.got = ints(q.got, 0, 2);
  for (const k of ['g', 'k', 'p', 'r', 'xp', 'games']) s[k] = Math.min(s[k], CAP[k]); s.wins = Math.min(s.wins, s.games); return s;
}
