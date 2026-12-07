// Renders the built card (docs/) on phone profiles, exercises it, and saves screenshots to tools/shots/.
//   cd tools && node shoot.mjs            (then: ../.venv/bin/python verify.py)
// Exit code 1 if any check fails. WebKit stands in for iPhone Safari, Chromium for Android Chrome.
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit, chromium, devices } from 'playwright';

const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const SHOTS = fileURLToPath(new URL('./shots/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json',
  '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const CARD = JSON.parse(await readFile(fileURLToPath(new URL('../card.json', import.meta.url)), 'utf8'));
const KEYS = CARD.rows.flat().map((l) => l.key);   // the order of the codes, and of a swipe

const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/card\//, '/');
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(DOCS, p));
  if (!file.startsWith(DOCS)) { res.writeHead(403).end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body); }
  catch { res.writeHead(404).end('not found'); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = `http://localhost:${server.address().port}/card/`;   // localhost counts as secure, so the service worker runs

await rm(SHOTS, { recursive: true, force: true }); await mkdir(SHOTS, { recursive: true });
const fails = [], notes = [];
const check = (ok, what) => { (ok ? notes : fails).push((ok ? 'ok   ' : 'FAIL ') + what); };

async function open(engine, device, scheme, name, extra = {}) {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ ...devices[device], colorScheme: scheme, ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => errors.push('request failed: ' + r.url()));
  return { browser, ctx, page, errors, name };
}
async function layout(page) {
  return page.evaluate(() => {
    const qr = document.querySelector('.slide.is-active .qr').getBoundingClientRect();
    const picks = document.querySelector('.picks').getBoundingClientRect();
    return { w: innerWidth, h: innerHeight, scroll: document.scrollingElement.scrollHeight, qr: Math.round(qr.width),
      qrTop: Math.round(qr.top), picksBottom: Math.round(picks.bottom),
      fonts: document.fonts.check('600 20px Fraunces') && document.fonts.check('600 14px Inter'),
      active: document.querySelector('.slide.is-active').id, selected: document.querySelector('.pick[aria-selected="true"]').id };
  });
}
async function settle(page) { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(350); }

// 1. iPhone 15, light: every code, plus the enlarged view and the interactions.
{
  const s = await open(webkit, 'iPhone 15', 'light', 'iphone15-light');
  for (const k of KEYS) {
    await s.page.goto(BASE + '#' + k); await settle(s.page);
    const L = await layout(s.page);
    check(L.active === 's-' + k && L.selected === 't-' + k, `iPhone 15: #${k} opens on its code`);
    await s.page.screenshot({ path: SHOTS + `iphone15-light-${k}.png` });
    if (k === 'linkedin') {
      check(L.scroll <= L.h, `iPhone 15: no scrolling (page ${L.scroll} px, screen ${L.h} px)`);
      check(L.fonts, 'iPhone 15: Fraunces and Inter loaded');
      notes.push(`info iPhone 15 portrait: code ${L.qr} px wide on a ${L.w} x ${L.h} screen`);
    }
  }
  await s.page.goto(BASE); await settle(s.page);
  await s.page.tap('#t-plant'); await s.page.waitForTimeout(100);
  check((await layout(s.page)).active === 's-plant', 'iPhone 15: tapping PLANT shows the PLANT code');
  await s.page.tap('.slide.is-active .qrbtn'); await s.page.waitForTimeout(300);
  check(await s.page.isVisible('#big'), 'iPhone 15: tapping the code enlarges it');
  check((await s.page.textContent('.big__u')) === 'debjyoti.org/plant', 'iPhone 15: enlarged view names debjyoti.org/plant');
  check((await s.page.textContent('.big__who')) === CARD.name, 'iPhone 15: enlarged view carries the name');
  await s.page.screenshot({ path: SHOTS + 'iphone15-light-big-plant.png' });
  await s.page.tap('#big'); await s.page.waitForTimeout(150);
  check(!(await s.page.isVisible('#big')), 'iPhone 15: tapping again closes the enlarged view');
  const next = KEYS[KEYS.indexOf('plant') + 1];
  await s.page.focus('#t-plant'); await s.page.keyboard.press('ArrowRight');
  check((await layout(s.page)).active === 's-' + next, `keyboard: ArrowRight moves plant -> ${next}`);
  await s.page.keyboard.press('End');
  check((await layout(s.page)).active === 's-' + KEYS.at(-1), 'keyboard: End goes to the last code');
  check(s.errors.length === 0, 'iPhone 15: no console errors' + (s.errors.length ? ': ' + s.errors.join(' | ') : ''));
  await s.browser.close();
}
// 2. iPhone 15, dark.
{
  const s = await open(webkit, 'iPhone 15', 'dark', 'iphone15-dark');
  for (const k of ['linkedin', 'contact', 'mistill-code']) { await s.page.goto(BASE + '#' + k); await settle(s.page); await s.page.screenshot({ path: SHOTS + `iphone15-dark-${k}.png` }); }
  await s.page.tap('.slide.is-active .qrbtn'); await s.page.waitForTimeout(300);
  await s.page.screenshot({ path: SHOTS + 'iphone15-dark-big-mistill-code.png' });
  check(s.errors.length === 0, 'iPhone 15 dark: no console errors' + (s.errors.length ? ': ' + s.errors.join(' | ') : ''));
  await s.browser.close();
}
// 3. Small and sideways iPhones, a big one.
// Home-screen app sizes: the screen less the status bar, no browser bars (Playwright cannot add the safe-area insets).
const APP = (d, w, h) => ({ viewport: { width: w, height: h }, screen: { width: w, height: h } });
for (const [device, label, extra] of [['iPhone SE', 'iphonese', {}], ['iPhone 15 landscape', 'iphone15-landscape', {}], ['iPhone 15 Pro Max', 'iphone15promax', {}],
  ['iPhone 15', 'iphone15-app', APP('iPhone 15', 393, 798)], ['iPhone 15 Pro Max', 'iphone15promax-app', APP('iPhone 15 Pro Max', 430, 878)],
  ['iPhone SE (3rd gen)', 'iphonese3-app', { ...devices['iPhone 15'], ...APP('', 375, 647) }]]) {
  if (!devices[device] && !extra.viewport) { notes.push(`info no Playwright profile for ${device}`); continue; }
  const s = await open(webkit, devices[device] ? device : 'iPhone 15', 'light', label, extra);
  await s.page.goto(BASE); await settle(s.page);
  const L = await layout(s.page);
  check(L.scroll <= L.h + 1, `${label}: no scrolling (page ${L.scroll} px, screen ${L.h} px)`);
  notes.push(`info ${label}: code ${L.qr} px wide on a ${L.w} x ${L.h} screen`);
  await s.page.screenshot({ path: SHOTS + `${label}-linkedin.png` });
  await s.browser.close();
}
// 4. Android (Chromium): dark, a swipe, then offline after the first visit.
{
  const s = await open(chromium, 'Pixel 7', 'dark', 'pixel7-dark');
  await s.page.goto(BASE); await settle(s.page);
  await s.page.screenshot({ path: SHOTS + 'pixel7-dark-linkedin.png' });
  const swipe = (dx) => s.page.evaluate((dx) => {
    const el = document.querySelector('.stage'), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const t = (cx) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(x)], changedTouches: [t(x)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(x + dx)], bubbles: true }));
  }, dx);
  await swipe(-120); check((await layout(s.page)).active === 's-' + KEYS[1], `Android: swipe left goes ${KEYS[0]} -> ${KEYS[1]}`);
  await swipe(120); await swipe(120); check((await layout(s.page)).active === 's-' + KEYS[0], 'Android: swipe right stops at the first code (no wrap-around)');
  await swipe(-40); check((await layout(s.page)).active === 's-' + KEYS[0], 'Android: a 40 px brush does not change the code');
  await s.page.tap('#t-' + KEYS[0]);
  const sw = await s.page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  check(sw, 'Android: service worker installed');
  await s.page.reload(); await s.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 5000 });
  await s.ctx.setOffline(true);
  await s.page.goto(BASE); await settle(s.page);
  const off = await s.page.evaluate(() => ({ codes: document.querySelectorAll('.slide .qr').length, fonts: document.fonts.check('600 20px Fraunces') }));
  check(off.codes === KEYS.length && off.fonts, `offline: card opens with all ${off.codes} codes and its fonts`);
  await s.page.screenshot({ path: SHOTS + 'pixel7-dark-offline.png' });
  const manifest = await s.page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  check(manifest.display === 'standalone' && manifest.short_name === 'Card', 'offline: manifest served from the saved copy');
  const errs = s.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
  check(errs.length === 0, 'Android: no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await s.browser.close();
}
// 5. No JavaScript: every code still there, one under another.
{
  const s = await open(webkit, 'iPhone 15', 'light', 'nojs', { javaScriptEnabled: false });
  await s.page.goto(BASE); await s.page.waitForTimeout(300);
  const shown = await s.page.evaluate(() => [...document.querySelectorAll('.slide')].filter((e) => e.getBoundingClientRect().height > 0).length);
  check(shown === KEYS.length, `no JavaScript: all ${shown} codes visible`);
  await s.page.screenshot({ path: SHOTS + 'nojs-full.png', fullPage: true });
  await s.browser.close();
}

server.close();
console.log(notes.concat(fails).join('\n'));
console.log(fails.length ? `\n${fails.length} check(s) FAILED` : `\nall ${notes.filter((n) => n.startsWith('ok')).length} checks passed`);
process.exit(fails.length ? 1 : 0);
