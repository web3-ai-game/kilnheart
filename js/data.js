/* 全部數值只在這裡定義。sim、UI、AI、模型產生器都讀這份。 */
export const SLOT = { L: '輕', M: '中', H: '重' };
export const MAXLV = 12, MAXMK = 3, MKN = ['', 'I', 'II', 'III'];
export const KIND = { kin: '實彈', eng: '能量', exp: '爆破' };
export const TIER = ['', '制式', '精銳', '尖端', '原型', '次世代'];

/* 狀態效果。gauge 類累積到 100 才觸發，觸發後短暫免疫；dot 類照傷害比例持續扣血 */
export const FXN = { burn: '燃燒', acid: '腐蝕', emp: '壓制', root: '鎖足', slow: '緩速' };

/* 射程單位公尺；dmg 為 1 級單發。mode 決定 battle.js 走哪條彈道。t 是品階，fx 為 [效果, 強度] */
const W = (name, jp, size, t, kind, mode, dmg, rate, mag, reload, range, price, desc, x = {}) => ({ name, jp, en: name, size, t, kind, mode, dmg, rate, mag, reload, range, spread: 0, col: [1, .72, .32], price, desc, ...x });
const HOT = [1, .45, .15], ICE = [.45, .85, 1], ACID = [.62, 1, .18], ARC = [.55, .65, 1], VIO = [.8, .5, 1], MEND = [.35, 1, .55], SKY = [.35, .9, 1];
export const WEAPONS = {
  bamboo:  W('RIVET', 'リベット', 'L', 1, 'kin', 'bullet', 22, 10, 60, 3, 90, { g: 0 }, '射程中等，彈道穩。任何人的第一把槍。', { spd: 230, spread: .012 }),
  cracker: W('RATTLER', 'ラトラー', 'L', 1, 'exp', 'rocket', 130, 3, 6, 3.2, 78, { g: 6500 }, '六連裝直射火箭，帶濺射，打扎堆目標。', { spd: 95, spread: .018, splash: 4.5, col: HOT }),
  buck:    W('GRIT', 'グリット', 'L', 1, 'kin', 'bullet', 24, 1.6, 6, 2.6, 48, { g: 8200 }, '十粒鐵砂一次噴出，貼身才有價值。', { pellets: 10, spd: 190, spread: .06 }),
  needle:  W('NEEDLE', 'ニードル', 'L', 1, 'eng', 'ray', 46, 4, 20, 3, 125, { g: 9800 }, '即時命中，一半傷害穿過護盾。', { pierce: .5, col: ICE }),
  glaze:   W('WELDER', 'ウェルダー', 'L', 1, 'eng', 'flame', 44, 10, 40, 2.5, 42, { g: 12000 }, '射程極短，命中後持續燃燒。', { spread: .09, col: HOT, fx: ['burn', .35] }),
  trio:    W('TRIAD', 'トライアド', 'L', 2, 'kin', 'bullet', 48, 9, 30, 3, 128, { g: 24000 }, '每扣一次打三發，輕型裡的長射程主力。', { spd: 300, spread: .005, burst: 3, gap: .38 }),
  lob:     W('LOBBER', 'ロバー', 'L', 2, 'exp', 'mortar', 188, 2, 4, 3.6, 120, { g: 28000 }, '輕型曲射砲，躲在掩體後面也打得到人。', { spd: 44, min: 16, spread: .025, splash: 6, indirect: true, col: HOT }),
  swarm:   W('HORNET', 'ホーネット', 'L', 2, 'exp', 'homing', 82, 7, 8, 4, 118, { g: 36000 }, '八枚小型追蹤彈，專打跑得快的。', { spd: 74, spread: .16, splash: 2.6, col: HOT }),
  spit:    W('VERDIGRIS', '緑青', 'L', 3, 'eng', 'bullet', 44, 5, 25, 3, 72, { k: 120 }, '酸液讓裝甲持續腐蝕，並減半對手的修復。', { spd: 120, spread: .02, col: ACID, fx: ['acid', .45] }),
  bolas:   W('BOLAS', 'ボーラ', 'L', 3, 'kin', 'bullet', 120, 2.2, 8, 3.2, 84, { k: 150 }, '命中累積鎖足，滿了就把對手釘在原地。', { spd: 170, spread: .006, col: ICE, fx: ['root', 17] }),
  static:  W('STATIC', 'スタティック', 'L', 3, 'eng', 'ray', 52, 3.6, 18, 3, 96, { k: 150 }, '累積壓制，對手火力降三成半，技能鎖死。', { col: ARC, fx: ['emp', 6] }),
  stitch:  W('STITCH', 'スティッチ', 'L', 4, 'kin', 'ray', 560, 1, 1, 2.9, 165, { k: 260 }, '輕型掛點唯一的線圈狙擊砲，蓄力半秒。', { charge: .5, pierce: .3, col: VIO }),
  caltrop: W('CALTROP', '撒菱', 'L', 2, 'exp', 'mortar', 240, 2, 4, 4.2, 92, { g: 32000 }, '彈丸落地變成地雷，十四秒內踩到就炸。封牆角、守信標。', { spd: 40, min: 8, spread: .05, splash: 5.5, indirect: true, stick: 14, col: HOT }),
  leech:   W('SIPHON', 'サイフォン', 'L', 3, 'eng', 'ray', 30, 10, 40, 3, 74, { k: 170 }, '連續光束，造成傷害的三成五變成自己的裝甲。', { beam: true, leech: .35, pierce: .2, col: MEND }),
  wisp:    W('WISP', '鬼火', 'L', 4, 'exp', 'homing', 158, 1.6, 3, 4.6, 130, { k: 340 }, '會自己找路的小型巡航彈，繞過掩體追到人。', { spd: 34, spread: .05, splash: 3.5, cruise: true, col: SKY }),

  beads:   W('GRINDER', 'グラインダー', 'M', 1, 'kin', 'bullet', 38, 14, 120, 4.5, 84, { g: 0 }, '六管機砲，起轉 0.7 秒，適合持續壓制。', { spd: 240, spread: .02, spin: .7 }),
  kite:    W('BLOODHOUND', 'ブラッドハウンド', 'M', 1, 'exp', 'homing', 210, 5, 6, 4.5, 135, { g: 16000 }, '鎖定後自動追蹤。對手躲進掩體就落空。', { spd: 64, spread: .12, splash: 4, col: HOT }),
  shard:   W('SHARD', 'シャード', 'M', 1, 'kin', 'bullet', 49, 1.2, 5, 3, 50, { g: 19000 }, '一次十二片。過了五十公尺就散光。', { pellets: 12, spd: 200, spread: .06 }),
  volley:  W('VOLLEY', 'ヴォレー', 'M', 1, 'exp', 'rocket', 150, 7, 14, 5, 72, { g: 23000 }, '兩秒打空十四發，然後乖乖等裝填。', { spd: 100, spread: .032, splash: 4, col: HOT }),
  jade:    W('ARCLIGHT', 'アークライト', 'M', 2, 'eng', 'ray', 44, 10, 40, 3, 102, { g: 42000 }, '連續照射四秒，跟得住就不掉傷害。', { beam: true, pierce: .35, col: ICE }),
  hammer:  W('TRIPHAMMER', 'トリップハンマー', 'M', 2, 'kin', 'bullet', 102, 4, 24, 3.6, 118, { g: 48000 }, '每發都沉，專打武器和腿。部位傷害加倍。', { spd: 270, spread: .007, part: 2 }),
  torch:   W('BLAST FURNACE', '熔鉱炉', 'M', 2, 'eng', 'flame', 71, 10, 50, 2.8, 46, { g: 56000 }, '中型噴火器，燃燒疊得比誰都快。', { spread: .09, col: HOT, fx: ['burn', .4] }),
  quasar:  W('COBALT', 'コバルト', 'M', 2, 'eng', 'rocket', 196, 3.2, 10, 3.4, 78, { g: 64000 }, '電漿團速度快、濺射小，穿透實彈護甲。', { spd: 120, spread: .012, splash: 2.6, col: [.35, .65, 1] }),
  tesla:   W('RAIJIN COIL', '雷神', 'M', 3, 'eng', 'ray', 94, 4, 20, 3.2, 74, { k: 240 }, '電弧會跳到旁邊第二台敵機，並累積壓制。', { col: ARC, chain: 16, fx: ['emp', 5] }),
  blight:  W('BLIGHT', 'ブライト', 'M', 3, 'eng', 'mortar', 190, 2.4, 6, 4.8, 145, { k: 260 }, '越過掩體落下酸雨，濺到的都腐蝕。', { spd: 48, min: 22, spread: .03, splash: 7, indirect: true, col: ACID, fx: ['acid', .5] }),
  gaff:    W('GAFF', 'ギャフ', 'M', 3, 'kin', 'bullet', 445, .9, 3, 3.2, 98, { k: 280 }, '三發重魚叉，兩發就能鎖足。', { spd: 180, spread: .003, col: ICE, fx: ['root', 52] }),
  drill:   W('AUGER', 'オーガー', 'M', 4, 'eng', 'ray', 27, 10, 60, 3.4, 92, { k: 420 }, '對同一台照越久傷害越高，最多翻到兩倍半。', { beam: true, ramp: 2.5, pierce: .4, col: [1, .35, .3] }),
  anvil:   W('ANVIL', '鉄床', 'M', 2, 'exp', 'mortar', 560, 1.5, 3, 4.4, 150, { g: 72000 }, '三連重迫擊砲，拋物線越過牆頭砸下來。', { spd: 46, min: 20, spread: .022, splash: 7.5, indirect: true, col: HOT }),
  ripsaw:  W('RIPSAW', 'リップソー', 'M', 3, 'kin', 'bullet', 258, 1.8, 6, 3.2, 100, { k: 270 }, '圓鋸片打牆會反彈三次，每彈一次傷害加一成五。', { spd: 120, spread: .004, bounce: 3, col: [1, .8, .45] }),
  vortex:  W('MAELSTROM', '渦潮', 'M', 4, 'eng', 'rocket', 420, .8, 2, 4.4, 104, { k: 480 }, '落點產生重力井，把附近敵機從掩體後面拖出來。', { spd: 70, spread: .004, splash: 4, pull: 11, col: VIO }),
  cruise:  W('PATHFINDER', 'パスファインダー', 'M', 4, 'exp', 'homing', 540, .9, 2, 5.2, 170, { k: 560 }, '巡航飛彈。不用看見人，自己沿走道繞過掩體追擊。', { spd: 32, spread: .03, splash: 6, cruise: true, col: SKY }),

  bell:    W('BREACHER', 'ブリーチャー', 'H', 1, 'exp', 'rocket', 1480, .8, 1, 3, 105, { g: 34000 }, '單發大口徑榴彈，濺射六公尺。打不中就等三秒。', { spd: 135, spread: .004, splash: 6, col: HOT }),
  rain:    W('RAINFALL', 'レインフォール', 'H', 1, 'exp', 'mortar', 480, 2.5, 6, 6, 165, { g: 42000 }, '拋物線曲射，越過掩體落下。太近打不到。', { spd: 52, min: 28, spread: .03, splash: 8, indirect: true, col: HOT }),
  tempest: W('TEMPEST', 'テンペスト', 'H', 1, 'kin', 'bullet', 58, 16, 160, 6, 88, { g: 50000 }, '八管重機砲，十秒彈鏈，壓得人抬不起頭。', { spd: 250, spread: .02, spin: .9 }),
  dragon:  W('BLUEDRAKE', '蒼竜', 'H', 2, 'eng', 'rocket', 500, 2, 6, 3, 66, { g: 86000 }, '重型裡彈道最穩、濺射最大，但得走進六十公尺內。', { spd: 85, spread: .02, splash: 5, col: [.35, .75, 1] }),
  pike:    W('PIKE', 'パイク', 'H', 2, 'kin', 'bullet', 276, 2, 12, 4.4, 160, { g: 98000 }, '長管自動砲，遠距離拆武器。部位傷害加倍。', { spd: 340, spread: .003, part: 2 }),
  maw:     W('MAW', '顎', 'H', 2, 'kin', 'bullet', 64, 1, 4, 3.2, 54, { g: 110000 }, '十八片鋼楔，轉角遇到就結束了。', { pellets: 18, spd: 200, spread: .065 }),
  hive:    W('HIVE', 'ハイヴ', 'H', 2, 'exp', 'homing', 215, 8, 12, 6, 142, { g: 126000 }, '十二枚齊射追蹤，逼對手找掩體。', { spd: 66, spread: .16, splash: 4, col: HOT }),
  rail:    W('LONGARC', 'ロングアーク', 'H', 3, 'kin', 'ray', 1950, 1, 1, 4.6, 195, { k: 360 }, '蓄力 0.8 秒即時命中，全圖射程。蓄力會發光。', { charge: .8, pierce: .3, col: VIO }),
  plague:  W('BLACKTIDE', '黒潮', 'H', 3, 'eng', 'rocket', 456, 1.2, 4, 3.4, 86, { k: 420 }, '大團蝕液，落點留傷，重甲最怕它。', { spd: 95, spread: .01, splash: 7, col: ACID, fx: ['acid', .6] }),
  inferno: W('INFERNO', '煉獄', 'H', 3, 'eng', 'flame', 90, 10, 60, 3.2, 48, { k: 420 }, '重型噴火器。走到面前，剩下的交給火。', { spread: .09, col: HOT, fx: ['burn', .45] }),
  null:    W('NULL', '零式', 'H', 4, 'eng', 'ray', 1080, 1, 2, 3.8, 118, { k: 640 }, '兩發命中就進入壓制，火力與技能全啞。', { charge: .35, col: ARC, fx: ['emp', 55] }),
  sunlance:W('SUNLANCE', '天照', 'H', 4, 'eng', 'ray', 37, 10, 50, 4, 116, { k: 720 }, '重型連續光束，照越久越燙。', { beam: true, ramp: 2, pierce: .5, col: [1, .8, .4], fx: ['burn', .12] }),
  frost:   W('COLDSNAP', '氷河', 'H', 3, 'eng', 'flame', 94, 10, 55, 3.2, 50, { k: 440 }, '極低溫噴流。先拖慢，再把對手凍在原地。', { spread: .09, chill: .7, col: ICE, fx: ['root', 3.2] }),
  kiku:    W('CHRYSANTH', '菊', 'H', 4, 'exp', 'mortar', 300, .8, 2, 5.2, 175, { k: 680 }, '母彈在空中炸開，分成七枚子彈覆蓋一整片掩體。', { spd: 50, min: 30, spread: .012, splash: 6.5, indirect: true, split: 7, col: HOT }),
  judge:   W('JUDGEMENT', '審判', 'H', 5, 'exp', 'ballistic', 6600, 1, 1, 7.4, 230, { k: 1180 }, '垂直升空的彈道飛彈，三秒後從正上方砸下。牆擋不住，只能跑。', { spd: 60, min: 30, splash: 12, indirect: true, fall: 3, col: HOT }),
  hound:   W('LONGHUNT', '遠狩', 'H', 5, 'exp', 'homing', 1500, .6, 1, 5.6, 210, { k: 1080 }, '重型巡航飛彈。鎖定後自己規劃路線，繞過每一道牆。', { spd: 36, spread: .01, splash: 8, cruise: true, col: SKY }),
  nova:    W('SUPERNOVA', '超新星', 'H', 5, 'eng', 'rocket', 2150, .7, 2, 4.8, 120, { k: 1240 }, '蓄能一秒射出的電漿恆星，飛過的路徑兩側都會被灼傷。', { spd: 58, spread: 0, splash: 9, charge: 1, aura: 7, col: [.45, .75, 1] }),
};

/* 系列：每個系列都有輕、中、重三款，行為相同、份量不同。一台機甲裝同系列兩把以上會共鳴 */
export const FAMS = {
  gat: ['速射', 'bamboo', 'beads', 'tempest'], rkt: ['火箭', 'cracker', 'volley', 'bell'], sct: ['霰彈', 'buck', 'shard', 'maw'], bem: ['光束', 'leech', 'jade', 'sunlance'], pre: ['精準', 'trio', 'hammer', 'pike'],
  flm: ['噴焰', 'glaze', 'torch', 'inferno'], msl: ['導彈', 'swarm', 'kite', 'hive'], mor: ['迫擊', 'lob', 'anvil', 'rain'], crz: ['巡航', 'wisp', 'cruise', 'hound'], acd: ['蝕液', 'spit', 'blight', 'plague'],
  arc: ['電弧', 'static', 'tesla', 'null'], cry: ['禁錮', 'bolas', 'gaff', 'frost'], coi: ['線圈', 'stitch', 'drill', 'rail'], pls: ['電漿', 'needle', 'quasar', 'dragon'], exo: ['奇械', 'caltrop', 'ripsaw', 'kiku'], sgl: ['奇點', null, 'vortex', 'nova'], bal: ['彈道', null, null, 'judge'],
};
for (const f in FAMS) for (const id of FAMS[f].slice(1)) if (id) WEAPONS[id].fam ||= f;
/* 共鳴：同系列兩把 +4%、三把 +7%、四把 +10% 全傷害 */
export const RESO = [0, 0, .04, .07, .10];
export const reso = w => { const n = {}; for (const g of w) if (g) { const f = WEAPONS[g.id].fam; n[f] = (n[f]||0)+1; } const [f, c] = Object.entries(n).sort((a, b) => b[1]-a[1])[0] || []; return c > 1 ? { f, n: c, name: FAMS[f][0], v: RESO[Math.min(4, c)] } : null; };

/* slots 是相對軀幹樞紐的掛點座標（公尺），朝 -Z 為正前方。res 為天生抗性 */
const M = (name, jp, cls, t, hp, speed, turn, r, h, legs, hip, abi, price, slots, desc, x = {}) => ({ name, jp, en: name, cls, t, hp, speed, turn, r, h, legs, hip, abi, price, slots, desc, res: {}, ...x });
export const MECHS = {
  finch:   M('KESTREL', 'ケストレル', '輕型', 1, 19400, 16, 3.6, 2.0, 6.4, 'bird', 3.5, 'dash', { g: 0 }, [['L', -1.75, .5, 0], ['L', 1.75, .5, 0]], '鳥足偵察機。最快也最薄，靠瞬步搶點和脫身。', { out: 1.28 }),
  spider:  M('TSUCHIGUMO', '土蜘蛛', '輕型', 1, 18800, 14, 3.2, 2.6, 5.6, 'quad', 2.9, 'leap', { g: 18000 }, [['L', -1.7, .5, -.2], ['L', 1.7, .5, -.2], ['L', 0, 1.9, .3]], '四足機。跳上高台再砸下來，落地震傷周圍。'),
  jackal:  M('JACKAL', 'ジャッカル', '輕型', 2, 15800, 15, 3.4, 2.2, 6.6, 'bird', 3.6, 'snare', { g: 46000 }, [['L', -1.8, .55, 0], ['L', 1.8, .55, 0], ['M', 0, 2.4, .3]], '圍獵機。撒網把落單的敵機釘住，隊友來收。'),
  wraith:  M('KAGEROU', '陽炎', '輕型', 3, 16200, 14.5, 3.4, 2.1, 6.8, 'biped', 3.7, 'phase', { k: 300 }, [['L', -1.8, .5, 0], ['L', 1.8, .5, 0], ['L', -.8, 2.1, .2], ['L', .8, 2.1, .2]], '相位期間不可鎖定、不受傷、速度加倍。進場比撤退難。'),
  wasp:    M('VESPA', 'ヴェスパ', '輕型', 4, 17400, 14, 3.3, 2.3, 6.6, 'bird', 3.6, 'hover', { k: 520 }, [['M', -1.95, .6, 0], ['M', 1.95, .6, 0]], '噴射升空四秒半，從掩體上方開火。'),

  mirage:  M('MIRAGE', 'ミラージュ', '輕型', 5, 17800, 15.5, 3.6, 2.2, 6.9, 'bird', 3.8, 'blink', { k: 1480 }, [['M', -1.95, .6, 0], ['M', 1.95, .6, 0], ['L', 0, 2.2, .2]], '次世代偵察機。朝前方二十四公尺閃現，牆也穿得過去。'),
  kitsune: M('KITSUNE', '九尾', '輕型', 5, 17200, 14.5, 3.4, 2.2, 7.0, 'biped', 3.8, 'mark', { k: 1560 }, [['L', -1.9, .6, 0], ['L', 1.9, .6, 0], ['M', -.95, 2.3, .2], ['M', .95, 2.3, .2]], '獵標機。標記的目標隔牆可見，全隊打他傷害加三成。', { out: .84 }),

  lion:    M('WARDEN', 'ウォーデン', '中型', 1, 23200, 11, 2.6, 2.5, 7.2, 'biped', 3.6, 'shield', { g: 0 }, [['M', -2.35, .7, 0], ['M', 2.35, .7, 0]], '正面展盾，頂著火力推進。'),
  drum:    M('SLEDGE', 'スレッジ', '中型', 1, 27800, 10, 2.4, 2.7, 7.0, 'biped', 3.4, 'shock', { g: 26000 }, [['M', -2.5, .6, 0], ['M', 2.5, .6, 0], ['L', 0, 2.55, .2]], '近戰壓迫者。震開並拖慢身邊敵機。', { res: { kin: .08 } }),
  heron:   M('LONGBOW', 'ロングボウ', '中型', 1, 18300, 12, 2.6, 2.2, 9.0, 'bird', 5.4, 'cloak', { g: 34000 }, [['H', 2.45, .35, 0], ['L', -1.7, .5, 0]], '長腿狙擊機。隱形換位，再開下一槍。'),
  harrier: M('HAYATE', '疾風', '中型', 2, 20800, 12.5, 2.8, 2.4, 7.2, 'bird', 3.9, 'salvo', { g: 68000 }, [['M', -2.1, .6, 0], ['M', 2.1, .6, 0], ['L', 0, 2.2, .1]], '機身內建十二管火箭艙，不佔武器掛點。'),
  forge:   M('KAGUTSUCHI', '火具土', '中型', 2, 27200, 10.5, 2.4, 2.7, 7.4, 'biped', 3.6, 'burn', { g: 92000 }, [['M', -2.5, .6, 0], ['M', 2.5, .6, 0], ['M', 0, 2.7, .3]], '敞開爐門往人堆裡走，十八公尺內全燒。', { res: { eng: .12 } }),
  volt:    M('RAIDEN', '雷電', '中型', 3, 24600, 11.5, 2.6, 2.5, 7.4, 'biped', 3.8, 'emp', { k: 460 }, [['M', -2.35, .7, 0], ['M', 2.35, .7, 0], ['L', -.9, 2.5, .2], ['L', .9, 2.5, .2]], '一次脈衝讓三十公尺內的敵機壓制四秒。', { res: { eng: .1 } }),
  aegis:   M('CUPOLA', 'キューポラ', '中型', 3, 25800, 9.5, 2.3, 2.8, 6.4, 'quad', 3.1, 'dome', { k: 540 }, [['H', 0, 3.15, .2], ['L', -2.1, .6, 0], ['L', 2.1, .6, 0]], '撐開能量穹頂，罩住十二公尺內的隊友。'),
  raptor:  M('RAPTOR', 'ラプター', '中型', 4, 24200, 13.5, 3.0, 2.4, 7.4, 'bird', 4.0, 'drain', { k: 760 }, [['L', -2.1, .6, 0], ['L', 2.1, .6, 0], ['H', 0, 3.05, .3]], '開啟後把造成傷害的四成變成自己的裝甲。'),
  ouro:    M('OUROBOROS', 'ウロボロス', '中型', 5, 23800, 12.5, 2.8, 2.5, 7.6, 'biped', 3.9, 'rewind', { k: 1680 }, [['H', -3, .7, 0], ['H', 3, .7, 0]], '把自己倒回五秒前的位置和裝甲。衝進去，打完，當沒發生過。'),
  manti:   M('MANTICORE', 'マンティコア', '中型', 5, 25600, 11.5, 2.6, 2.7, 7.0, 'quad', 3.4, 'drone', { k: 1820 }, [['M', -2.3, .7, 0], ['M', 2.3, .7, 0], ['H', 0, 2.4, .3]], '放出兩架浮游砲，自動追著最近的敵機打十秒。'),
  pali:    M('PALISADE', 'パリセイド', '中型', 5, 28400, 11, 2.5, 2.7, 7.6, 'biped', 3.8, 'wall', { k: 1760 }, [['H', 0, 2.85, .3], ['L', -2.4, .7, 0], ['L', 2.4, .7, 0]], '在面前立起一道能量牆。沒有掩體，就自己造一道。', { res: { eng: .06 } }),

  candle:  M('SMELTER', 'スメルター', '重型', 1, 31600, 9.5, 2.1, 2.9, 8.2, 'biped', 4.0, 'drive', { g: 62000 }, [['M', -2.8, .5, 0], ['M', 2.8, .5, 0], ['H', 0, 4, .1]], '過載期間射速與裝填加快六成。'),
  turtle:  M('GENBU', '玄武', '重型', 1, 39600, 7.5, 1.7, 3.3, 6.8, 'quad', 3.0, 'siege', { g: 90000 }, [['H', -3.7, 1.2, 0], ['H', 3.7, 1.2, 0]], '固守時不能走，但減傷六成並持續修復。', { res: { exp: .1 } }),
  bison:   M('MINOTAUR', 'ミノタウロス', '重型', 2, 42000, 8.5, 1.9, 3.1, 7.6, 'biped', 3.8, 'blitz', { g: 138000 }, [['M', -2.9, .7, 0], ['M', 2.9, .7, 0], ['H', 0, 3.85, .15]], '低頭撞過去，撞上的那台會被鎖足。', { res: { kin: .12 } }),
  hydra:   M('OROCHI', '大蛇', '重型', 2, 34800, 8, 1.8, 3.1, 8.0, 'tri', 4.0, 'overwatch', { g: 178000 }, [['H', -3.2, .2, -.8], ['H', 3.2, .2, -.8], ['H', 0, 3.9, .4]], '三門重砲。架砲後射程與傷害提升，但走不動。'),
  ding:    M('YATAGARASU', '八咫烏', '重型', 3, 42800, 7.5, 1.7, 3.4, 8.6, 'tri', 4.2, 'ward', { k: 780 }, [['H', -2.9, .2, -.9], ['H', 2.9, .2, -.9], ['L', -1.25, 2.5, -.6], ['L', 1.25, 2.5, -.6]], '修復力場照顧身邊友軍，是陣地的中心。'),
  reaver:  M('ASURA', '阿修羅', '重型', 4, 38600, 9.5, 2.1, 3.0, 8.4, 'biped', 4.2, 'overload', { k: 980 }, [['H', -3.3, .2, 0], ['H', 3.3, .2, 0], ['M', 0, 3.3, .4]], '燒掉自己一成裝甲，換七秒傷害加五成。'),
  monolith:M('MONOLITH', 'モノリス', '重型', 4, 50000, 6.5, 1.5, 3.7, 8.4, 'quad', 3.8, 'rally', { k: 1280 }, [['H', -4.1, 1.1, 0], ['H', 4.1, 1.1, 0], ['M', -1.3, 3.5, .2], ['M', 1.3, 3.5, .2]], '四掛點移動要塞。號令期間全隊傷害加兩成。', { res: { kin: .08, exp: .08 } }),
  kraken:  M('KRAKEN', 'クラーケン', '重型', 5, 45000, 8.5, 1.9, 3.3, 8.2, 'tri', 4.1, 'grapple', { k: 2100 }, [['H', -3.4, .8, 0], ['H', 3.4, .8, 0], ['M', 0, 2.9, .3]], '射出磁力錨，把三十四公尺內的敵機拖到面前。躲在牆後也沒用。'),
  obsid:   M('OBSIDIAN', 'オブシディアン', '重型', 5, 47000, 8, 1.9, 3.3, 8.4, 'biped', 4.2, 'mirror', { k: 2200 }, [['H', -3.5, .8, 0], ['H', 3.5, .8, 0]], '鏡面裝甲展開四秒，減傷六成並把三成傷害彈回開火的人。', { res: { eng: .1 } }),
  zenith:  M('ZENITH', 'ゼニス', '重型', 5, 49000, 9, 2.0, 3.1, 8.8, 'bird', 4.6, 'orbital', { k: 2400 }, [['M', -2.8, .8, 0], ['M', 2.8, .8, 0], ['M', -1.2, 3.0, .2], ['M', 1.2, 3.0, .2]], '指定目標腳下，一秒半後軌道砲從天而降。'),
};

export const ABILITIES = {
  dash:   { name: '瞬步', cd: 6, dur: .38, desc: '朝移動方向衝刺' },
  leap:   { name: '躍襲', cd: 10, dur: 0, desc: '跳躍，落地震傷 14 公尺內敵機' },
  snare:  { name: '撒網', cd: 15, dur: 0, desc: '鎖足前方 30 公尺內敵機 1.8 秒' },
  phase:  { name: '相位', cd: 17, dur: 2.6, desc: '2.6 秒不可鎖定、不受傷、速度加倍，期間不能開火' },
  hover:  { name: '升空', cd: 12, dur: 4.5, desc: '噴射升空 4.5 秒，可在空中移動開火' },
  shield: { name: '展盾', cd: 14, dur: 6, desc: '正面護盾減傷 80%，持續 6 秒' },
  shock:  { name: '震地', cd: 13, dur: 0, desc: '震波傷害 24 公尺內敵機並緩速' },
  cloak:  { name: '隱形', cd: 16, dur: 6, desc: '6 秒內無法被鎖定，開火不解除' },
  salvo:  { name: '齊射', cd: 13, dur: 1.2, desc: '對目標射出 12 枚內建火箭' },
  burn:   { name: '開爐', cd: 16, dur: 6, desc: '18 公尺內敵機持續燃燒，持續 6 秒' },
  emp:    { name: '斷電', cd: 19, dur: 0, desc: '壓制 30 公尺內敵機 4 秒' },
  dome:   { name: '穹頂', cd: 19, dur: 8, desc: '12 公尺能量罩替隊友吸收傷害，持續 8 秒' },
  drain:  { name: '噬甲', cd: 17, dur: 6, desc: '造成傷害的 40% 轉為裝甲，持續 6 秒' },
  drive:  { name: '過載', cd: 17, dur: 6, desc: '射速與裝填 +60%，持續 6 秒' },
  siege:  { name: '固守', cd: 18, dur: 7, desc: '停步，減傷 60%，每秒修復 3%' },
  blitz:  { name: '衝撞', cd: 13, dur: 1.1, desc: '直線衝撞，重創並鎖足撞到的敵機' },
  overwatch: { name: '架砲', cd: 16, dur: 7, desc: '移動減七成，射程 +25%，傷害 +30%' },
  ward:   { name: '維修場', cd: 18, dur: 6, desc: '26 公尺內友軍每秒修復 3% 並修好武器' },
  overload: { name: '燃血', cd: 18, dur: 7, desc: '扣 10% 裝甲，傷害 +50%，持續 7 秒' },
  rally:  { name: '號令', cd: 20, dur: 8, desc: '全隊傷害 +20%，持續 8 秒' },
  blink:  { name: '閃現', cd: 11, dur: 0, desc: '瞬移到前方 24 公尺，可穿牆' },
  mark:   { name: '獵標', cd: 15, dur: 0, desc: '標記最近的敵機 8 秒，隔牆可見，全隊對他傷害 +30%' },
  rewind: { name: '回溯', cd: 18, dur: 0, desc: '回到 5 秒前的位置與裝甲' },
  drone:  { name: '浮游砲', cd: 19, dur: 10, desc: '兩架子機自動攻擊最近的敵機，持續 10 秒' },
  wall:   { name: '能量牆', cd: 17, dur: 8, desc: '面前立起 14 公尺寬的牆，擋子彈也擋機甲，持續 8 秒' },
  grapple:{ name: '磁力錨', cd: 16, dur: 0, desc: '把 34 公尺內最近的敵機拖到面前並鎖足' },
  mirror: { name: '鏡面', cd: 17, dur: 4, desc: '減傷 60%，並把來襲傷害的三成彈回去，持續 4 秒' },
  orbital:{ name: '軌道砲', cd: 19, dur: 0, desc: '1.5 秒後轟擊目標位置，範圍 10 公尺' },
  quake:  { name: '山崩', cd: 14, dur: 2.1, desc: '連踏三次地面，每次重創並緩速 36 公尺內敵機' },
  breath: { name: '龍息', cd: 16, dur: 4, desc: '噴出 46 公尺長的烈焰，掃到的敵機持續燃燒' },
  sunfall:{ name: '日墜', cd: 18, dur: 0, desc: '五道光柱依序砸向最近的敵機，每道範圍 9 公尺' },
};
/* 巨像：不佔出擊位，戰鬥中充能滿了才召喚，每場一次。k 是相對一般機甲的放大倍率（模型、武器、槍口距離都乘它），out 是武器傷害倍率。
   放在 MECHS 裡共用升級、模組、塗裝與戰鬥流程，但不進 MECH_IDS，抽獎與隨機配裝不會碰到 */
export const COLS = {
  daidara:  M('DAIDARA', 'ダイダラ', '巨像', 2, 92000, 8, 1.5, 4.3, 13.2, 'biped', 6.15, 'quake', { g: 0 }, [['H', -5.25, 1.35, 0], ['H', 5.25, 1.35, 0], ['M', -2.1, 6.1, .15], ['M', 2.1, 6.1, .15]], '礦區開山機改成的巨像。一腳踏下去，整條街的敵機都站不穩。', { res: { kin: .08 }, k: 1.5, out: 1.45 }),
  tiamat:   M('TIAMAT', 'ティアマト', '巨像', 5, 124000, 9.5, 1.6, 4.6, 11.4, 'quad', 5.4, 'breath', { k: 2800 }, [['H', -5.1, 1.35, 0], ['H', 5.1, 1.35, 0], ['H', 0, 5.1, .9]], '四足龍形巨像。三門重砲開路，張口就是四十六公尺長的火。', { res: { eng: .12, exp: .08 }, k: 1.5, out: 1.5 }),
  hyperion: M('HYPERION', 'ヒュペリオン', '巨像', 5, 112000, 9, 1.8, 4.2, 13.6, 'biped', 6.9, 'sunfall', { k: 3400 }, [['H', -5.4, 1.5, 0], ['H', 5.4, 1.5, 0], ['M', -2.1, 5.9, .3], ['M', 2.1, 5.9, .3]], '背負日輪的巨像。五道光柱從天上點名，躲在牆後也一樣。', { res: { eng: .1 }, k: 1.5, out: 1.55 }),
};
export const COL_IDS = Object.keys(COLS);
/* 機型代號：KH 輕型、KM 中型、KX 重型、KT 巨像 */
const CODE = { finch: 'KH-01', spider: 'KH-02', jackal: 'KH-03', wraith: 'KH-04', wasp: 'KH-05', lion: 'KM-11', drum: 'KM-12', heron: 'KM-13', harrier: 'KM-14', forge: 'KM-15', volt: 'KM-16', aegis: 'KM-17', raptor: 'KM-18', candle: 'KX-21', turtle: 'KX-22', bison: 'KX-23', hydra: 'KX-24', ding: 'KX-25', reaver: 'KX-26', monolith: 'KX-27', mirage: 'KH-06/II', kitsune: 'KH-07/II', ouro: 'KM-19/II', manti: 'KM-20/II', pali: 'KM-21/II', kraken: 'KX-28/II', obsid: 'KX-29/II', zenith: 'KX-30/II' };
for (const k in CODE) MECHS[k].code = CODE[k];
export const MECH_IDS = Object.keys(MECHS), WEAPON_IDS = Object.keys(WEAPONS);

Object.assign(MECHS, COLS); for (const [i, k] of COL_IDS.entries()) MECHS[k].code = `KT-0${i+1}`;

/* ---------- 養成 ----------
   加成鍵：hp spd cd dmg reload range spread gauge regen part gain；kin/eng/exp 是抗性；dK/dE/dX 是該類傷害 */
export const BONUS = { hp: '裝甲', spd: '速度', cd: '技能冷卻', dmg: '全傷害', reload: '裝填', range: '射程', spread: '散布', gauge: '抗壓制與鎖足', regen: '每秒修復', part: '部位耐久', gain: '戰利', kin: '實彈抗性', eng: '能量抗性', exp: '爆破抗性', dK: '實彈傷害', dE: '能量傷害', dX: '爆破傷害', rate: '射速', mag: '彈匣' };
const MINUS = { cd: 1, reload: 1, spread: 1 };
export const bonusText = b => Object.entries(b).map(([k, v]) => `${BONUS[k]} ${!!MINUS[k] === v > 0 ? '−' : '+'}${+(Math.abs(v)*100).toFixed(k === 'regen' ? 2 : 1)}%`).join('、');
export const pctOf = (b, lv) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v*(1+.16*(lv-1))]));

/* 專精：6 級選路線，之後可付費重選 */
export const SPEC_LV = 6;
export const SPEC = {
  mech: { A: { name: '突擊', b: { dmg: .10, hp: -.05 } }, B: { name: '重裝', b: { hp: .13, spd: -.06, part: .2 } }, C: { name: '機動', b: { spd: .10, cd: .12 } } },
  gun: { A: { name: '速射', b: { rate: .12, dmg: -.02 } }, B: { name: '重彈', b: { dmg: .12, mag: -.12 } }, C: { name: '長管', b: { range: .15, spread: .3 } } },
};
export const MOD_SLOTS = { 輕型: 2, 中型: 3, 重型: 4, 巨像: 4 }, MODMAX = 8, PILOTMAX = 10;
export const MODULES = {
  plate:  { name: '附加裝甲', t: 1, b: { hp: .055 } }, boost: { name: '伺服增壓', t: 1, b: { spd: .035 } }, loader: { name: '快速供彈', t: 1, b: { reload: .07 } }, gyro: { name: '穩定陀螺', t: 1, b: { spread: .15, range: .03 } },
  reflex: { name: '反應甲', t: 2, b: { kin: .06 } }, insul: { name: '絕緣塗層', t: 2, b: { eng: .06 } }, flak: { name: '防爆內襯', t: 2, b: { exp: .06 } }, brace: { name: '武器護架', t: 2, b: { part: .28 } },
  nanite: { name: '修復蟲群', t: 3, b: { regen: .0022 } }, capac: { name: '技能電容', t: 3, b: { cd: .08 } }, ground: { name: '接地網', t: 3, b: { gauge: .28 } }, reactor: { name: '超臨界爐心', t: 4, b: { dmg: .05 } },
};
export const PILOTS = {
  rook:  { name: 'ROOK', role: '新兵', t: 1, b: { reload: .04 }, line: '還在學，但不怕死。' }, dara: { name: 'DARA', role: '焊工', t: 1, b: { hp: .035 }, line: '她開的機甲，焊縫是自己補的。' }, piet: { name: 'PIET', role: '補給兵', t: 1, b: { gain: .08 }, line: '戰場上沒有垃圾，只有沒撿的零件。' },
  sable: { name: 'SABLE', role: '狙擊手', t: 2, b: { range: .05, dK: .04 }, line: '她只數命中，不數擊發。' }, oxley: { name: 'OXLEY', role: '爆破手', t: 2, b: { dX: .07 }, line: '兩根手指換來的經驗。' }, ines: { name: 'INES', role: '電磁技師', t: 2, b: { dE: .07 }, line: '聽得出線圈快燒掉的聲音。' }, grom: { name: 'GROM', role: '破障手', t: 2, b: { kin: .04, hp: .03 }, line: '門是給別人用的。' },
  vesna: { name: 'VESNA', role: '王牌斥候', t: 3, b: { spd: .06, cd: .06 }, line: '三十一次出擊，沒讓人看清過機號。' }, tan: { name: 'KENJI', role: '砲術長', t: 3, b: { dmg: .05, spread: .1 }, line: '算彈道不用紙。' }, mirek: { name: 'MIREK', role: '拆解者', t: 3, b: { dK: .07, part: .2 }, line: '先拆槍，再拆人。' },
  null0: { name: 'REI-0', role: '實驗駕駛', t: 4, b: { cd: .10, gauge: .3, dE: .06 }, line: '檔案只剩編號。' }, hale: { name: 'COL. HALE', role: '戰團長', t: 4, b: { dmg: .07, hp: .05 }, line: '最後一個撤離輻射帶的人。' },
};
export const MODULE_IDS = Object.keys(MODULES), PILOT_IDS = Object.keys(PILOTS);

/* ---------- 伴機 ----------
   每種一架，跟駕駛員一樣指派給一台機甲，巨像也能帶。b 是常駐加成；主動效果自動觸發，每 cd 秒一次。
   v 是效果強度，每級 +7%（wingK）。觸發規則在 battle.js 的 stepWing，介面說明直接讀這裡的數字 */
const wg = (name, jp, code, t, role, col, cd, price, b, o, line) => ({ name, jp, code, t, tier: t, role, col, cd, price, b, line, ...o });
export const WINGS = {
  wren:    wg('WREN', 'レン', 'KE-01', 1, '維修', [.35, 1, .55], 9, { g: 9000 }, { hp: .015 }, { v: .012 }, '兩支焊臂，一顆不會累的眼睛。'),
  tern:    wg('TERN', 'ターン', 'KE-02', 1, '點射', [1, .66, .25], 1.6, { g: 16000 }, { dmg: .015 }, { v: 26, n: 3, range: 85, kind: 'kin' }, '你開火，它跟著補槍。'),
  halcyon: wg('HALCYON', 'ハルシオン', 'KE-03', 2, '補彈', [1, .8, .3], 17, { g: 42000 }, { reload: .045 }, { v: 1 }, '打空的那一刻，它已經把彈匣推進去了。'),
  argus:   wg('ARGUS', 'アーガス', 'KE-04', 2, '標記', [1, .28, .2], 16, { g: 52000 }, { range: .03 }, { v: 3, range: 110 }, '被它盯住的裝甲，哪裡薄全隊都看得見。'),
  eider:   wg('EIDER', 'アイダー', 'KE-05', 3, '護罩', [.35, .75, 1], 20, { k: 280 }, { kin: .025, eng: .025 }, { v: .045, dur: 6 }, '四片發射板張開，先替你挨這一輪。'),
  shrike:  wg('SHRIKE', 'シュライク', 'KE-06', 3, '飛彈', [1, .42, .15], 8, { k: 320 }, { dX: .04 }, { v: 115, n: 4, range: 120, kind: 'exp', fly: .7 }, '鎖定、離架、換下一個目標。'),
  petrel:  wg('PETREL', 'ペトレル', 'KE-07', 4, '電弧', [.6, .55, 1], 6.5, { k: 620 }, { dE: .04, gauge: .1 }, { v: 560, n: 3, range: 60, kind: 'eng', emp: 26 }, '暴風來之前，海鳥會先到。'),
  seraph:  wg('SERAPH', 'セラフ', 'KE-08', 4, '急救', [1, .86, .5], 60, { k: 780 }, { hp: .03, cd: .04 }, { v: .12 }, '倒下之前，它會先接住你一次。'),
};
export const WING_IDS = Object.keys(WINGS), WINGMAX = 10, wingK = lv => 1+.07*(lv-1), wingCost = lv => ({ p: Math.round(30*Math.pow(1.5, lv-1)) });
/* 主動效果的說明，數字跟著等級變 */
const n1 = x => +x.toFixed(1), WTEXT = {
  wren: (w, k) => `每 ${w.cd} 秒修復 ${n1(w.v*k*100)}% 裝甲`, tern: (w, k) => `每 ${w.cd} 秒對鎖定的敵機打 ${w.n} 發，每發 ${Math.round(w.v*k)} 傷害`, halcyon: (w, k) => `每 ${n1(w.cd/k)} 秒把一把裝填中的武器立刻補滿`, argus: (w, k) => `每 ${w.cd} 秒標記鎖定的敵機 ${n1(w.v*k)} 秒，被標記的機體多受 30% 傷害`,
  eider: (w, k) => `裝甲低於 75% 又挨打時張開護罩，吸收 ${n1(w.v*k*100)}% 裝甲的傷害，間隔 ${w.cd} 秒`, shrike: (w, k) => `每 ${w.cd} 秒射出 ${w.n} 枚追蹤飛彈，每枚 ${Math.round(w.v*k)} 傷害`, petrel: (w, k) => `每 ${w.cd} 秒電擊 ${w.range} m 內最多 ${w.n} 台敵機，各 ${Math.round(w.v*k)} 傷害並累積電磁壓制`, seraph: (w, k) => `裝甲低於 30% 時立刻修復 ${n1(w.v*k*100)}% 並清除異常狀態，間隔 ${w.cd} 秒`,
};
export const wingText = (id, lv = 1) => WTEXT[id](WINGS[id], wingK(lv));

/* 等級是一條 36 階的長曲線：每次改型等級歸一，但戰力接續往上，不會變弱 */
/* 改型獎勵：到 MK II／III 除了等級曲線，外觀換裝之外再加一份固定加成 */
export const MKB = { mech: [null, null, { hp: .06, cd: .08, spd: .02 }, { hp: .12, cd: .16, spd: .04, dmg: .06 }], gun: [null, null, { reload: .06, range: .04 }, { reload: .12, range: .08, dmg: .05 }] };
export const step = (lv, mk = 1) => (mk-1)*MAXLV+lv-1;
export const power = (lv, mk = 1) => Math.pow(1.045, step(lv, mk));
const BASE = { 輕型: 900, 中型: 1250, 重型: 1800, 巨像: 2600, L: 520, M: 800, H: 1200 }, baseOf = (kind, id) => BASE[kind === 'mech' ? MECHS[id].cls : WEAPONS[id].size]*(1+.25*((kind === 'mech' ? MECHS : WEAPONS)[id].t-1));
export const upCost = (kind, id, lv, mk = 1) => Math.round(baseOf(kind, id)*Math.pow(1.24, lv-1)*[1, 2.6, 6][mk-1]/10)*10;
export const mkCost = (kind, id, mk = 1) => ({ g: upCost(kind, id, MAXLV, mk), k: (kind === 'mech' ? 80 : 40)*mk });
/* 工坊工時（分鐘）。前三級即時，之後排進工坊 */
export const upMins = (lv, mk = 1) => mk === 1 ? [0, 0, 0, 1, 3, 8, 15, 30, 45, 60, 90, 120][lv-1] : Math.round([5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 240][lv-1]*(mk-1));
export const rushCost = ms => ms <= 0 ? 0 : Math.max(1, Math.ceil(ms/60000/5));
export const specCost = (kind, id, again) => again ? { k: 30 } : { g: upCost(kind, id, 6) };
export const modCost = lv => ({ p: Math.round(20*Math.pow(1.55, lv-1)) }), pilotCost = lv => ({ p: Math.round(25*Math.pow(1.5, lv-1)) });
const plus = (a, b) => { const o = { ...a }; for (const k in b) o[k] = (o[k]||0)+b[k]; return o; };
export const gunBonus = g => plus(g.sp ? SPEC.gun[g.sp].b : {}, MKB.gun[g.mk || 1] || {});
export const dps = (w, b = {}) => { const mag = w.mag*(1+(b.mag||0)), t = mag/(w.rate*(1+(b.rate||0)))*(w.burst ? 1+w.gap*w.rate/w.burst : 1); return w.dmg*(1+(b.dmg||0))*(w.pellets || 1)*mag/(t+w.reload*(1-(b.reload||0))+(w.charge || 0))*(w.ramp ? (1+w.ramp)/2 : 1)*(w.split ? w.split*.55 : 1)*(w.fx && FXN[w.fx[0]] && /burn|acid/.test(w.fx[0]) ? 1+w.fx[1] : 1); };

/* 把等級、專精、模組、駕駛員合成一份加成表，戰鬥與介面共用 */
export function total(e) {
  const o = {}, add = b => { for (const k in b) o[k] = (o[k]||0)+b[k]; }, rs = reso(e.w || []); if (rs) add({ dmg: rs.v }); add(MECHS[e.id].res); add(MKB.mech[e.mk || 1] || {}); if (e.sp) add(SPEC.mech[e.sp].b);
  for (const m of e.mods || []) if (m && MODULES[m.id]) add(pctOf(MODULES[m.id].b, m.lv)); if (e.pilot && PILOTS[e.pilot.id]) add(pctOf(PILOTS[e.pilot.id].b, e.pilot.lv)); if (e.wing && WINGS[e.wing.id]) add(pctOf(WINGS[e.wing.id].b, e.wing.lv));
  for (const k of ['kin', 'eng', 'exp']) if (o[k]) o[k] = Math.min(.6, o[k]); for (const k of ['cd', 'reload', 'spread', 'gauge']) if (o[k]) o[k] = Math.min(.6, o[k]); return o;
}
export const dKey = { kin: 'dK', eng: 'dE', exp: 'dX' };
export const isCol = id => !!COLS[id];
export const gunScore = (g, t = {}) => dps(WEAPONS[g.id], gunBonus(g))*power(g.lv, g.mk)*(1+(t.dmg||0)+(t[dKey[WEAPONS[g.id].kind]]||0));
/* 戰力看的不只每秒傷害：射程、追蹤、曲射、濺射、控場都有價值，否則換上好武器數字反而會掉 */
export const worth = (g, t) => { const w = WEAPONS[g.id]; return gunScore(g, t)*Math.pow(w.range/90, .25)*(w.cruise || w.mode === 'ballistic' ? 1.6 : w.mode === 'homing' ? 1.3 : w.indirect ? 1.25 : w.pellets || w.mode === 'ray' ? 1.1 : 1)*(1+(w.splash || 0)*.02)*(w.fx?.[0] === 'emp' ? 1.25 : w.fx?.[0] === 'root' ? 1.2 : 1)*(1+.15*(w.t-1)); };
/* 單一數字的戰力，配裝與配對都看它 */
export function score(e) { const t = total(e), hp = MECHS[e.id].hp*power(e.lv, e.mk)*(1+(t.hp||0))*(1+((t.kin||0)+(t.eng||0)+(t.exp||0))/3), f = e.w.reduce((a, g) => a+(g ? worth(g, t) : 0), 0)*(MECHS[e.id].out || 1); return Math.round(Math.sqrt(hp*Math.max(f, 1))*(1+(t.spd||0)*.6+(t.cd||0)*.3)*(e.wing && WINGS[e.wing.id] ? 1.01+.012*WINGS[e.wing.id].t*wingK(e.wing.lv) : 1)/4); }

/* 三個出戰位。第三位要用廢鋼開 */
export const BAYS = 3, BAY3_COST = 15000;
/* 火力分級：真人配對、AI 補位與 AI 的手感都看這一級。每級門檻約差 1.5 倍；
   以最強那台為主（六成），塞一台弱機進編隊壓不低火力 */
export const FIRE = [0, 900, 1400, 2100, 3100, 4600, 6800, 10000], FN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export const fireOf = sq => { const v = sq.map(score); return v.length ? Math.round(.6*Math.max(...v)+.4*v.reduce((a, b) => a+b, 0)/v.length) : 0; };
export const leagueOf = f => { let i = FIRE.length-1; while (i && f < FIRE[i]) i--; return i; };
export const RANKS = ['拾荒', '民兵', '軍士', '精銳', '王牌', '戰團', '傳奇'];
export const rankOf = r => ({ i: Math.min(RANKS.length-1, Math.floor(r/300)), name: RANKS[Math.min(RANKS.length-1, Math.floor(r/300))], sub: 3-Math.min(2, Math.floor(r%300/100)) });
/* 無限殺戮不限出擊次數，擊毀獎勵算到第 8 台為止，免得刷場洗貨幣 */
/* 指揮官等級：只看打了多少，不看花了多少，永不重置。每級廢鋼與零件 +2%（51 級封頂 +100%），每級送一份，逢 5 送箱、逢 10 送一份夠改型的大禮。
   經驗需求逐級變多，60 級後固定，所以永遠有下一級 */
export const VET = { base: 160, inc: 40, flat: 60, per: .02, cap: 1 };
const vetSum = l => { const n = Math.min(l-1, VET.flat); return n*VET.base+VET.inc*n*(n-1)/2+Math.max(0, l-1-VET.flat)*(VET.base+VET.inc*VET.flat); };
export const vetAt = vetSum;
export function vetOf(xp) { xp = Math.max(0, xp || 0); const F = vetSum(VET.flat+1), u = VET.base+VET.inc*VET.flat; let lv = 1; if (xp >= F) lv = VET.flat+1+Math.floor((xp-F)/u); else while (xp >= vetSum(lv+1)) lv++; return { lv, v: Math.floor(xp-vetSum(lv)), n: vetSum(lv+1)-vetSum(lv), bonus: vetUp(lv) }; }
export const vetUp = lv => Math.min(VET.cap, Math.round((lv-1)*VET.per*100)/100);
export const vetGift = lv => { const l = Math.min(lv, 60); return lv % 10 === 0 ? [{ give: 'g', n: 30000+l*2000 }, { give: 'k', n: 120 }, { give: 'crate', id: 'zero', n: 1 }] : lv % 5 === 0 ? [{ give: 'g', n: 8000+l*600 }, { give: 'k', n: 40 }, { give: 'crate', id: 'strike', n: 1 }] : [{ give: 'g', n: 3000+l*400 }, { give: 'p', n: 20+l*3 }]; };
/* 打一場，工坊裡正在做的升級就縮短這麼多分鐘 */
export const shopCut = lv => 10+Math.min(20, Math.floor(lv/2));
/* 今日連戰：同一天打越多場送越多，數量再乘上等級加成 */
export const RUNS = [[3, [{ give: 'g', n: 5000 }]], [6, [{ give: 'k', n: 10 }]], [10, [{ give: 'g', n: 12000 }, { give: 'p', n: 40 }]], [15, [{ give: 'k', n: 20 }]], [20, [{ give: 'crate', id: 'strike', n: 1 }, { give: 'g', n: 20000 }]]];
export const boost = (list, b) => list.map(x => x.give === 'g' || x.give === 'p' ? { ...x, n: Math.round(x.n*(1+b)) } : { ...x });
export function reward(st, win, draw, gain = 0, prem = false) {
  st = { ...st, kills: Math.min(st.kills, 8) };
  const m = (win ? 1.5 : draw ? 1.15 : 1)*(1+gain)*(prem ? 1.5 : 1), g = Math.round((1600+Math.min(st.dmg, 90000)*.06+st.kills*480+st.caps*440)*m/10)*10;
  return { g, k: (win ? 8 : 3)+st.kills*2+st.caps, p: Math.round((win ? 14 : 8)+st.kills*2), xp: (win ? 120 : 70)+st.kills*15+st.caps*15, r: win ? 28 : draw ? 4 : -16 };
}
