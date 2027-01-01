#!/usr/bin/env node
/* Per-game size budget gate (council/Mistral): <=1.5MB gz target, <=5MB absolute.
   Raw on-disk size is the proxy checked here; warns over target, fails over cap.
   Also verifies manifest sizeKB metadata is present and roughly current. */
import fs from 'node:fs'; import path from 'node:path';
const TARGET_KB = 1536, CAP_KB = 5120;
const manifest = JSON.parse(fs.readFileSync('arcade/games.json', 'utf8'));
let fail = 0;
for (const g of manifest.games) {
  let total = 0;
  const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f);
    fs.statSync(p).isDirectory() ? walk(p) : total += fs.statSync(p).size; } };
  walk(g.slug);
  const kb = Math.round(total / 1024);
  if (kb > CAP_KB) { console.log(`FAIL ${g.slug} ${kb}KB > cap ${CAP_KB}KB`); fail++; }
  else if (kb > TARGET_KB) console.log(`warn ${g.slug} ${kb}KB > target ${TARGET_KB}KB`);
  if (!g.sizeKB) { console.log(`FAIL ${g.slug} missing sizeKB metadata`); fail++; }
  else if (Math.abs(g.sizeKB - kb) > Math.max(64, kb * 0.5))
    console.log(`warn ${g.slug} sizeKB stale: manifest ${g.sizeKB} vs actual ${kb}`);
  for (const k of ['session','players','input','save','offline','tags','mood'])
    if (g[k] === undefined) { console.log(`FAIL ${g.slug} missing metadata ${k}`); fail++; }
}
console.log(fail ? `size-budget: ${fail} failures` : `size-budget: ok (${manifest.games.length} games, target ${TARGET_KB}KB, cap ${CAP_KB}KB)`);
process.exit(fail ? 1 : 0);
