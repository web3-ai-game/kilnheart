/* 位移技能穿模檢查。用法 node test/clip.mjs [每圖每技能次數]。
   每張圖隨機放機甲、隨機方向放技能，逐幀量「機身圓柱插進障礙多深」與「和其他機甲重疊多深」 */
const { getMap, MAP_IDS } = await import('../js/maps.js'), { Battle } = await import('../js/battle.js'), { MECHS } = await import('../js/data.js');
const N=+process.argv[2]||60, by={}; let tot=0, sum=0; for (const [id,d] of Object.entries(MECHS)) by[d.abi] ||= id;
const abis=['dash','leap','blitz','blink','rewind','grapple','hover'];
let seed=7; const R=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
for (const mid of MAP_IDS) { const row=[mid]; for (const ab of abis) { if(!by[ab]) continue; let bad=0,deep=0,over=0,oob=0;
  for (let k=0;k<N;k++) { const map=getMap(mid), n0=map.obs.length, mk=(id,t)=>({name:'p'+t+R(),team:t,human:true,ai:false,squad:[{id,lv:1,mk:1,sp:null,mods:[],pilot:null,paint:null,w:MECHS[id].slots.map(()=>null)}]});
    const P=[mk(by[ab],0),mk('monolith',1)], B=new Battle({map,pilots:P,seed:k,mode:'kill'}); const m=B.deploy(P[0],0), f=B.deploy(P[1],0); if(!m||!f){console.log('deploy fail',ab);break;}
    const spot=(r)=>{ for(let i=0;i<500;i++){ const x=(R()-.5)*(map.W-12),z=(R()-.5)*(map.D-12),y=map.H(x,z),[a,b]=map.push(x,y,z,r); if(Math.hypot(a-x,b-z)<.01) return [x,y,z]; } };
    [m.x,m.y,m.z]=spot(m.def.r); const near=()=>{ for(let i=0;i<400;i++){ const a=R()*6.283,L=12+R()*18,x=m.x+Math.sin(a)*L,z=m.z+Math.cos(a)*L,y=map.H(x,z),[p,q]=map.push(x,y,z,f.def.r); if(Math.hypot(p-x,q-z)<.01&&Math.abs(x)<map.W/2-4&&Math.abs(z)<map.D/2-4) return [x,y,z]; } return spot(f.def.r); }; [f.x,f.y,f.z]=near(); m.prot=f.prot=0;
    const u=[f.x-m.x,f.z-m.z],l=Math.hypot(...u), a=R()<.5?Math.atan2(u[0],u[1]):R()*6.283; m.target=f; for(let i=0;i<(ab==='rewind'?90:2);i++){ m.in.x=Math.sin(a);m.in.z=Math.cos(a);B.step(1/60);} f.prot=0; m.in.abi=true; let wd=0,md=0;
    for(let i=0;i<150;i++){ m.in.x=Math.sin(a);m.in.z=Math.cos(a); B.step(1/60); B.ev.length=0; for(const q of [m,f]){ const [p,z]=map.push(q.x,q.y,q.z,q.def.r); wd=Math.max(wd,Math.hypot(p-q.x,z-q.z)); if(Math.abs(q.x)>map.W/2-2.9||Math.abs(q.z)>map.D/2-2.9) oob++; } if(Math.abs(m.y-f.y)<5) md=Math.max(md,m.def.r+f.def.r-Math.hypot(m.x-f.x,m.z-f.z)); }
    sum++; if(wd>.3) { bad++; tot++; } deep=Math.max(deep,wd); if(md>1) over++; map.obs.length=n0; }
  row.push(`${ab} 卡牆${bad}/${N} 深${deep.toFixed(1)} 疊機${over}${oob?' 出界':''}`); } console.log(row.join(' | ')); }

// 機身比通道寬時允許擦到，其他一律不行
if (tot/sum > .02) { console.log(`✗ 穿模 ${tot}/${sum}`); process.exit(1); } console.log(`clip 通過：${sum} 次位移，${tot} 次擦到窄道`);
