/* 平民模擬：不花一塊錢，真的走 settle、任務、簽到、免費箱與通行證免費線，把錢全花在升級上，看幾場到 MK II／MK III。
   用法：node test/grind.mjs [每天場數=8]。升級次序：主力機與它的武器輪流升，鈾晶不拿去加速，只留給改型。 */
import { pathToFileURL } from 'node:url';
import { rng } from '../js/math.js';
const root = process.env.GRIND_ROOT ? pathToFileURL(process.env.GRIND_ROOT+'/').href : new URL('../js/', import.meta.url).href, S = await import(root+'save.js'), P = await import(root+'shop.js'), D = await import(root+'data.js');
export function grind(per = 8, days = 120, wr = .5, seed = 5) {
  const s = S.fresh(), r = rng(seed), st = { dmg: 42000, kills: 2, caps: 1, heal: 0 }, T0 = new Date(2026, 11, 25, 9).getTime(), out = {}, mark = (n, v) => { if (v && !out[n]) out[n] = games; }; let games = 0, w = 0;
  const parts = () => [['mech', 'lion'], ...s.mechs.lion.w.map(u => ['gun', u])], at = (k, u) => k === 'mech' ? s.mechs[u] : s.guns[u], pw = o => (o.mk-1)*12+o.lv;
  const spend = t => { for (let go = true; go;) { go = false; for (const [k, u] of parts().sort((a, b) => pw(at(...a))-pw(at(...b)))) if (S.upgrade(s, k, u, t)) { go = true; break; } } };
  for (let d = 0; d < days && !out['全身 MK III']; d++) for (let i = 0; i < per; i++) {
    const t = T0+d*864e5+i*9*6e4; S.tick(s, t, r); if (!i) { S.claimLogin(s, t, r); S.openCrate(s, 'scav', { free: true, now: t, rnd: r }); }
    const win = r() < wr; w += win; S.settle(s, st, { win }, t, r); games++; for (let q = 0; q < 3; q++) S.claimTask(s, q, r); for (const [a, b] of S.claimable(s)) S.claimPass(s, a, b, r); spend(t);
    mark('主機 MK II', s.mechs.lion.mk > 1); mark('主機 MK III', s.mechs.lion.mk > 2); mark('全身 MK II', parts().every(p => at(...p).mk > 1)); mark('全身 MK III', parts().every(p => at(...p).mk > 2));
  }
  return { out, games, days: Math.ceil(games/per), g: s.g, k: s.k, lv: D.vetOf?.(s.xp).lv };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) for (const per of process.argv[2] ? [+process.argv[2]] : [4, 8, 15]) console.log(`每天 ${per} 場`, JSON.stringify(grind(per)));
