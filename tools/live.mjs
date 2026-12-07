// Checks the published card at https://debjyoti.org/card/: every code, then offline after one visit.
import { webkit, chromium, devices } from 'playwright';
import { readFile } from 'node:fs/promises';
const BASE = process.argv[2] || 'https://debjyoti.org/card/';
const CARD = JSON.parse(await readFile(new URL('../card.json', import.meta.url), 'utf8'));
const KEYS = CARD.rows.flat().map((l) => l.key);
const out = [];
{ const b = await webkit.launch(); const c = await b.newContext({ ...devices['iPhone 15'], viewport: { width: 393, height: 798 } });
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  for (const k of KEYS) { await p.goto(BASE + '#' + k, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250);
    await p.screenshot({ path: `shots/live/live-${k}.png` }); }
  out.push(`WebKit iPhone: ${KEYS.length} screenshots, page errors: ${errs.length}`); await b.close(); }
{ const b = await chromium.launch(); const c = await b.newContext({ ...devices['Pixel 7'] }); const p = await c.newPage();
  await p.goto(BASE, { waitUntil: 'networkidle' });
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload(); await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  await c.setOffline(true); await p.goto(BASE); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => ({ codes: document.querySelectorAll('.slide .qr').length, fonts: document.fonts.check('600 20px Fraunces'), v: document.querySelector('meta[name="card-version"]').content }));
  await p.screenshot({ path: 'shots/live/live-offline-linkedin.png' });
  out.push(`Chromium offline from debjyoti.org: ${r.codes} codes, fonts ${r.fonts ? 'loaded' : 'MISSING'}, version ${r.v}`); await b.close(); }
console.log(out.join('\n'));
