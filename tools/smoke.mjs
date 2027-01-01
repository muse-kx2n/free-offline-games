#!/usr/bin/env node
/* Quality gate: manifest single source, stub gate, link/asset integrity,
   absolute-path ban, boot.js + cache-bust presence, JS syntax.
   Usage: node tools/smoke.mjs [--boot http://127.0.0.1:8931]  (boot needs puppeteer-core + CHROME env) */
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const root = process.cwd();
const fail = []; const ok = m => console.log('ok  ' + m);
const manifest = JSON.parse(fs.readFileSync('arcade/games.json', 'utf8'));
const slugs = manifest.games.map(g => g.slug);
if (manifest.count !== slugs.length) fail.push(`manifest count ${manifest.count} != ${slugs.length}`);
if (new Set(slugs).size !== slugs.length) fail.push('duplicate slugs');
const passport = fs.readFileSync('arcade/passport.js', 'utf8');
const pGames = [...passport.match(/GAMES\s*=\s*\[([\s\S]*?)\]/)[1].matchAll(/"([a-z0-9-]+)"/g)].map(m => m[1]);
if (JSON.stringify([...pGames].sort()) !== JSON.stringify([...slugs].sort()))
  fail.push(`passport games (${pGames.length}) != manifest (${slugs.length})`);
else ok(`manifest = passport = ${slugs.length} games`);
const hub = fs.readFileSync('arcade/index.html', 'utf8');
if (!hub.includes('"count": ' + slugs.length) && !hub.includes('"count":' + slugs.length))
  fail.push('hub embedded manifest count drift');
if (/href="\//.test(hub)) fail.push('hub has absolute href (breaks APK/subpath)');
if (!fs.existsSync('404.html')) fail.push('missing 404.html (SPA fallback masks broken assets)');
if (!fs.existsSync('arcade/boot.js')) fail.push('missing arcade/boot.js');
for (const g of manifest.games) {
  const dir = path.join(root, g.slug), idx = path.join(dir, 'index.html');
  if (!fs.existsSync(idx)) { fail.push(`${g.slug}: missing index.html`); continue; }
  const html = fs.readFileSync(idx, 'utf8');
  const total = fs.readdirSync(dir).reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0);
  if (total < 3000) fail.push(`${g.slug}: STUB (${total}B < 3000B) — demote to Lab/remove from hub`);
  if (!html.includes('arcade/boot.js?v=')) fail.push(`${g.slug}: no boot.js cache-busted tag`);
  if (!html.includes('arcade/passport.js?v=')) fail.push(`${g.slug}: no passport.js include (medals would not register)`);
  const gameCode = fs.readdirSync(dir).filter(f=>/\.(js|html)$/.test(f)).map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('');
  if (!gameCode.includes('submitResult')) fail.push(`${g.slug}: no Passport submitResult hook`);
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const ref = m[1].split('?')[0];
    if (/^(https?:|data:|mailto:)/.test(ref)) { fail.push(`${g.slug}: external ref ${ref}`); continue; }
    if (ref.startsWith('/')) { fail.push(`${g.slug}: absolute ref ${ref}`); continue; }
    if (!fs.existsSync(path.resolve(dir, ref))) fail.push(`${g.slug}: broken ref ${ref}`);
  }
  const icon = path.join('arcade', g.icon);
  if (!fs.existsSync(icon)) fail.push(`${g.slug}: missing icon ${icon}`);
}
ok('asset/link/stub/boot checks done');
// JS syntax
let jsCount = 0;
for (const d of [...slugs, 'arcade']) {
  for (const f of fs.readdirSync(d).filter(f => f.endsWith('.js'))) {
    try { execFileSync('node', ['--check', path.join(d, f)], {stdio: 'pipe'}); jsCount++; }
    catch (e) { fail.push(`syntax: ${d}/${f}`); }
  }
}
ok(`${jsCount} JS files parse`);
// optional headless boot: every game, console errors + __gameBootOk + tap
const bootIdx = process.argv.indexOf('--boot');
if (bootIdx > -1) {
  const base = process.argv[bootIdx + 1];
  const puppeteer = (await import('puppeteer-core')).default;
  const browser = await puppeteer.launch({executablePath: process.env.CHROME, args: ['--no-sandbox']});
  for (const g of manifest.games) {
    const page = await browser.newPage();
    await page.setViewport({width: 412, height: 915, isMobile: true, hasTouch: true});
    const errs = [];
    page.on('pageerror', e => errs.push(String(e).slice(0, 160)));
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
    try {
      await page.goto(`${base}/${g.slug}/`, {waitUntil: 'domcontentloaded', timeout: 20000});
      await new Promise(r => setTimeout(r, 1600));
      await page.touchscreen.tap(206, 450);
      await new Promise(r => setTimeout(r, 700));
      const bootOk = await page.evaluate(() => !!window.__gameBootOk);
      if (!bootOk) fail.push(`${g.slug}: __gameBootOk not set`);
      if (errs.length) fail.push(`${g.slug}: console errors: ${errs[0]}`);
      else ok(`boot ${g.slug}`);
    } catch (e) { fail.push(`${g.slug}: boot nav ${e.message.slice(0, 120)}`); }
    await page.close();
  }
  await browser.close();
}
if (fail.length) { console.error('\nQUALITY GATE FAILED:\n' + fail.map(f => '✗ ' + f).join('\n')); process.exit(1); }
console.log('\nQUALITY GATE PASSED — ' + slugs.length + ' games');
