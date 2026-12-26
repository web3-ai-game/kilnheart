/* 把 data.js 的尺寸交給 Blender：node tools/dump_spec.mjs */
import { writeFileSync } from 'node:fs'; import { MECHS, WEAPONS, WINGS } from '../js/data.js';
const pick = (o, k) => Object.fromEntries(k.map(x => [x, o[x]]));
writeFileSync(new URL('./src/spec.json', import.meta.url), JSON.stringify({ mechs: Object.fromEntries(Object.entries(MECHS).map(([i, d]) => [i, { ...pick(d, ['r', 'h', 'legs', 'hip', 'slots', 'cls', 't', 'abi']), k: d.k || 1 }])), guns: Object.fromEntries([...Object.entries(WEAPONS), ...Object.entries(WINGS).map(([i, d]) => ['w_'+i, { size: 'M', t: d.t, col: d.col }])].map(([i, d]) => [i, pick(d, ['size', 'mode', 'kind', 'mag', 'range', 'pellets', 'spin', 'charge', 'beam', 't', 'col'])])) }));
