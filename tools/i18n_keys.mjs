/* 從原始碼抽出所有會顯示的中文，產生字典鍵；npm 套件不需要，用 node 內建的 acorn
   node --expose-internals --no-warnings tools/i18n_keys.mjs [--missing] */
import { createRequire } from 'node:module'; import { readFileSync, readdirSync } from 'node:fs';
const acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn'), HAN = /[\u3400-\u9fff]/, dir = new URL('../js/', import.meta.url), SKIP = /^(dict|i18n|sheet|world_|world3|r3|fx|warfx|mechrig|gunrig|look|clean|mechview|audio|math)/;
export const norm = s => s.replace(/&nbsp;/g, ' ').replace(/\s*\n\s*/g, ' ').trim().replace(/\d[\d,.]*/g, m => /[.,]$/.test(m) ? '#'+m.at(-1) : '#');
const out = new Map(), add = (s, f) => { s = norm(s).replace(/(\u0001|#)(?=\u0001)/g, '').replace(/\u0001/g, '*'); if (HAN.test(s) && !out.has(s)) out.set(s, f); };
const text = (s, f) => { if (/<[a-z/]/i.test(s)) { for (const m of s.matchAll(/(?:title|aria-label|placeholder)="([^"]*)"/g)) add(m[1], f); s.replace(/<[^>]*>?/g, '\n\u0002').split('\u0002').forEach(x => add(x, f)); } else add(s, f); };
const walk = (n, f) => {
  if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(x => walk(x, f));
  if (n.type === 'Literal') { if (typeof n.value === 'string') text(n.value, f); return; } if (n.type === 'TemplateLiteral') { text(n.quasis.map(q => q.value.cooked).join('\u0001'), f); return walk(n.expressions, f); }
  if (n.type === 'ImportDeclaration' || n.type === 'NewExpression' && n.callee.name === 'Error' || n.type === 'CallExpression' && n.callee.object?.name === 'console') return; for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k], f);
};
for (const f of readdirSync(dir)) if (f.endsWith('.js') && !SKIP.test(f)) try { walk(acorn.parse(readFileSync(new URL(f, dir), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }), f); } catch (e) { e.message = f+' '+e.message; throw e; }
text(readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), 'index.html');
for (const L of Object.values(JSON.parse(readFileSync(new URL('../voice/manifest.json', import.meta.url), 'utf8')))) for (const a of Object.values(L)) for (const x of a) add(x[0], 'voice');
export const keys = out;
if (process.argv[1]?.endsWith('i18n_keys.mjs')) { let D = {}; try { D = (await import('../js/dict.js')).D; } catch { /* 還沒有字典 */ } const miss = process.argv.includes('--missing'); for (const [k, f] of out) if (!miss || !D[k]) console.log(`${f}\t${k}`); }
