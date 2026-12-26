/* tools/src/rig.json（Blender 產出）→ js/mechrig.js：腿部連桿與出廠三色 */
import { readFileSync, writeFileSync } from 'node:fs';
const J = JSON.parse(readFileSync(new URL('./src/rig.json', import.meta.url))), r = v => +v.toFixed(4);
const f = v => Array.isArray(v) ? v.map(f) : typeof v === 'number' ? r(v) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, f(x)])) : v;
writeFileSync(new URL('../js/mechrig.js', import.meta.url), '/* 自動產生：tools/gen_rig.mjs。leg 是連桿長度與落腳點，pal 是出廠三色（線性），hex 供介面色票 */\nexport const MECHRIG = {\n'+Object.entries(J).map(([k, v]) => `  ${k}: ${JSON.stringify(f(v))},`).join('\n')+'\n};\n'); console.log(Object.keys(J).length, '台');
