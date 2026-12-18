// End-to-end check of the built game in headless Chromium.
//
//   npm run e2e            builds, serves dist/ with `vite preview`, runs the flows
//   npm run e2e -- --no-build   reuses an existing dist/
//
// Flows: desktop (menu → start → move → level-up card by key → pick → play on,
// tab hidden → paused, Escape → resume, extra info off → no health bar,
// stats screen from the pause (sections, value blocks, shot count, wheel scroll, Escape back),
// round counter (reload shown, then a full magazine), the M4A1 swap (30-round counter, weapon row,
// six upgrades), a supply crate (debug P: banner and marker, auto aim breaks it, the loot applies),
// slow frames → lower resolution),
// phone (start by tap, drag the left stick with real touch events through the
// Chrome DevTools Protocol → the survivor moves; swipe the stats screen down to its end), home-screen install (Chrome's
// manifest parser finds the install fields and the icons load), offline play (visit,
// network off, reload, start a run from the service worker's cache), language (English by
// default, the main-menu switch and the settings change it, the choice survives a reload)
// and the model lab page.
// Every page must log zero console errors. Exit code 0 only when all pass.
//
// Needs Playwright with its Chromium (preinstalled in the Claude Code cloud
// container; elsewhere: `npm i -D playwright && npx playwright install chromium`).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const PORT = 4317;
const BASE = `http://localhost:${PORT}/Game/`;
const CHROMIUM_ARGS = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'];

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function waitForServer(url, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/** Collects console errors and uncaught exceptions of a page. */
function watchErrors(page, into) {
  page.on('console', (m) => {
    if (m.type() === 'error') into.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => into.push(`pageerror: ${e.message}`));
}

const screen = (page) => page.evaluate(() => window.__app.screen);
/** Scroll state of the open stats screen: how far it is scrolled, and whether its last upgrade row sits above the Back bar. */
const statsScroll = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.menu-stats');
    const last = [...document.querySelectorAll('.menu-stats .upgrade')].pop();
    const back = document.querySelector('.menu-stats .actions');
    if (!el || !last || !back) return { top: -1, max: -1, lastVisible: false };
    const r = last.getBoundingClientRect();
    return {
      top: Math.round(el.scrollTop),
      max: el.scrollHeight - el.clientHeight,
      lastVisible: r.top >= 0 && r.bottom <= back.getBoundingClientRect().top + 1,
    };
  });
const player = (page) => page.evaluate(() => ({ x: window.__app.run.player.x, z: window.__app.run.player.z }));

async function desktop(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}?debug&seed=5`);
  await page.waitForSelector('#app[data-ready="1"]');
  check('desktop: main menu shows', await page.isVisible('.menus h1.title'));

  await page.click('.menus .btn.primary');
  await page.waitForFunction(() => window.__app.screen === 'playing');
  check('desktop: start button begins a run', (await screen(page)) === 'playing');

  const a = await player(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyD');
  const b = await player(page);
  check('desktop: D key moves the survivor', Math.hypot(b.x - a.x, b.z - a.z) > 0.5, `moved ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)} m`);

  // G (debug) grants exactly one level: the cards open.
  const level0 = await page.evaluate(() => window.__app.run.player.xp.level);
  await page.keyboard.press('KeyG');
  await page.waitForFunction(() => window.__app.screen === 'levelup', null, { timeout: 5000 }).catch(() => {});
  const cards = await page.$$eval('.levelup:not([hidden]) button.card', (els) => els.length);
  check('desktop: a level-up deals cards', (await screen(page)) === 'levelup' && cards >= 1, `${cards} cards`);
  await page.waitForTimeout(500); // the cards ignore input for their first 300 ms
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => window.__app.screen === 'playing', null, { timeout: 5000 }).catch(() => {});
  const level1 = await page.evaluate(() => window.__app.run.player.xp.level);
  check('desktop: key 1 picks a card and play goes on', (await screen(page)) === 'playing' && level1 === level0 + 1);

  const t0 = await page.evaluate(() => window.__app.run.time);
  await page.waitForTimeout(1000);
  const t1 = await page.evaluate(() => window.__app.run.time);
  check('desktop: the clock runs after the pick', t1 > t0);

  // Tab hidden (phone locked, tab switched): the game pauses itself.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  const pausedTime = await page.evaluate(() => window.__app.run.time);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(800);
  const stillTime = await page.evaluate(() => window.__app.run.time);
  check(
    'desktop: hiding the tab pauses, and it stays paused on return',
    (await screen(page)) === 'paused' && (await page.isVisible('.menus .menu-panel h2')) && stillTime === pausedTime,
  );

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('desktop: Escape resumes from the pause menu', (await screen(page)) === 'playing');

  // Extra info off in the settings: the health bar under the survivor goes away.
  const barBefore = await page.isVisible('.hpbar');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.click('.menus button:has-text("SETTINGS")');
  await page.click('[role="switch"][aria-label="Extra info"]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const barAfter = await page.isVisible('.hpbar');
  check(
    'desktop: turning extra info off hides the health bar',
    barBefore && !barAfter && (await screen(page)) === 'playing',
    `before ${barBefore}, after ${barAfter}`,
  );

  // The stats screen from the pause: its sections, the eight values, the five upgrades and the shots counted so far.
  // A zombie in reach first, so auto aim fires and the counters have something to count.
  await page.evaluate(() => {
    const run = window.__app.run;
    run.spawnEnemy('walker', run.player.x + 5, run.player.z);
  });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.click('.menus button:has-text("STATS")');
  await page.waitForTimeout(200);
  const stats = await page.evaluate(() => ({
    title: document.querySelector('.menus h2')?.textContent,
    sections: [...document.querySelectorAll('.stats-heading')].map((e) => e.textContent).join(' / '),
    blocks: document.querySelectorAll('.stat-block').length,
    upgrades: document.querySelectorAll('.upgrade').length,
    shown: Number(document.querySelector('[data-tally="shotsFired"] dd')?.textContent?.replace(/,/g, '')),
    shots: window.__app.run.tally.shotsFired,
  }));
  // The mouse wheel scrolls the screen down to its last rows.
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, 3000);
  await page.waitForTimeout(400);
  const wheel = await statsScroll(page);
  check(
    'desktop: the mouse wheel scrolls the stats screen to its end',
    wheel.top > 0 && wheel.lastVisible,
    `scrollTop ${wheel.top} of ${wheel.max}; last upgrade ${wheel.lastVisible ? 'in view' : 'hidden'}`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const backTo = await page.evaluate(() => document.querySelector('.menus h2')?.textContent);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(
    'desktop: the stats screen opens from the pause, and Escape backs out to it',
    stats.title === 'STATS' &&
      stats.sections === 'This run / Values / Upgrades' &&
      stats.blocks === 8 &&
      stats.upgrades === 5 &&
      stats.shots > 0 &&
      stats.shown === stats.shots &&
      backTo === 'PAUSED' &&
      (await screen(page)) === 'playing',
    `${stats.sections}; ${stats.blocks} values, ${stats.upgrades} upgrades, ${stats.shown}/${stats.shots} shots; back to ${backTo}`,
  );

  // The round counter under the survivor: it counts down, shows the reload, then is full again.
  await page.evaluate(() => {
    const run = window.__app.run;
    run.spawnEnemy('walker', run.player.x + 5, run.player.z + 1);
    run.player.ammo = 2;
  });
  await page.waitForFunction(() => document.querySelector('.ammo')?.classList.contains('reloading'), null, { timeout: 20000 });
  const reloading = await page.evaluate(() => document.querySelector('.ammo .ammo-num')?.textContent);
  await page.waitForFunction(() => !document.querySelector('.ammo')?.classList.contains('reloading'), null, { timeout: 20000 });
  const refilled = await page.evaluate(() => ({
    shown: document.querySelector('.ammo .ammo-num')?.textContent,
    ammo: window.__app.run.player.ammo,
    mag: window.__app.run.player.stats.magazine,
  }));
  check(
    'desktop: the round counter shows the reload, then a full magazine',
    reloading === 'RELOADING' && refilled.shown === `${refilled.ammo}/${refilled.mag}` && refilled.ammo >= refilled.mag - 2,
    `reloading "${reloading}", then "${refilled.shown}"`,
  );

  // The M4A1 Carbine taken (as its level-up card does): a full 30-round magazine on the counter,
  // the rifle in the survivor's hands, and the stats screen naming it with six upgrades listed,
  // the pistol among them on the belt (U8).
  await page.evaluate(() => window.__app.run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 }));
  await page.waitForTimeout(300);
  const rifle = await page.evaluate(() => ({
    counter: document.querySelector('.ammo .ammo-num')?.textContent,
    weapon: window.__app.run.player.stats.weapon,
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.click('.menus button:has-text("STATS")');
  await page.waitForTimeout(200);
  const rifleStats = await page.evaluate(() => ({
    weapon: document.querySelector('[data-tally="weapon"] dd')?.textContent,
    upgrades: document.querySelectorAll('.upgrade').length,
    stowed: document.querySelectorAll('.upgrade.stowed').length,
    pistolSlot: document.querySelector('[data-upgrade="pistol"] .upgrade-slot')?.textContent,
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(
    'desktop: the M4A1 Carbine fills a 30-round magazine and shows on the stats screen',
    rifle.weapon === 'rifle' &&
      rifle.counter === '30/30' &&
      rifleStats.weapon === 'M4A1 Carbine' &&
      rifleStats.upgrades === 6 &&
      rifleStats.stowed === 1 &&
      rifleStats.pistolSlot === 'On the belt' &&
      (await screen(page)) === 'playing',
    `counter "${rifle.counter}", weapon "${rifleStats.weapon}", ${rifleStats.upgrades} upgrades (${rifleStats.stowed} put away, pistol "${rifleStats.pistolSlot}")`,
  );

  // Weapon switching (U8): both guns owned, so the corner buttons show. Q puts the rifle away with 15 rounds
  // left and brings the pistol back with the rounds it kept; clicking the rifle button brings it back at 15.
  // A reload cut short by a switch starts over in full when the gun comes back. K (debug) clears the
  // zombies first so auto fire spends no rounds while the counters are read.
  await page.keyboard.press('KeyK');
  await page.evaluate(() => {
    window.__app.run.invulnerable = true;
    window.__app.run.player.ammo = 15;
  });
  await page.waitForTimeout(150);
  const kept = await page.evaluate(() => window.__app.run.player.rounds.pistol);
  const buttons = await page.evaluate(() => ({
    shown: !document.querySelector('.weapons')?.hidden,
    count: document.querySelectorAll('.weapons .weapon-btn').length,
    held: document.querySelector('.weapon-btn[aria-pressed="true"]')?.dataset.weapon,
  }));
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(250);
  const onPistol = await page.evaluate(() => ({
    weapon: window.__app.run.player.weapon,
    mag: window.__app.run.player.stats.magazine,
    counter: document.querySelector('.ammo .ammo-num')?.textContent,
    rifleBtn: document.querySelector('.weapon-btn[data-weapon="rifle"] .weapon-rounds')?.textContent,
  }));
  await page.click('.weapon-btn[data-weapon="rifle"]');
  await page.waitForTimeout(250);
  const back = await page.evaluate(() => ({
    weapon: window.__app.run.player.weapon,
    counter: document.querySelector('.ammo .ammo-num')?.textContent,
  }));
  await page.evaluate(() => {
    const p = window.__app.run.player;
    p.ammo = 0;
    p.reloadLeft = p.stats.reloadSec * 0.2;
  });
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(150);
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(100);
  const restart = await page.evaluate(() => {
    const p = window.__app.run.player;
    return { weapon: p.weapon, left: p.reloadLeft, full: p.stats.reloadSec };
  });
  check(
    'desktop: Q and the corner buttons switch guns, each keeps its rounds, a cut-short reload starts over',
    buttons.shown && buttons.count === 2 && buttons.held === 'rifle' &&
      onPistol.weapon === 'pistol' && onPistol.counter === `${kept}/${onPistol.mag}` && onPistol.rifleBtn === '15' &&
      back.weapon === 'rifle' && back.counter === '15/30' &&
      restart.weapon === 'rifle' && restart.left > restart.full * 0.8,
    `buttons ${buttons.shown ? buttons.count : 'hidden'} (${buttons.held}), Q → ${onPistol.weapon} "${onPistol.counter}" ` +
      `(rifle button "${onPistol.rifleBtn}"), click → ${back.weapon} "${back.counter}", ` +
      `reload ${restart.left.toFixed(2)} of ${restart.full.toFixed(2)} s`,
  );

  // A supply crate (debug key P, a few metres away): the banner and the marker show, auto aim breaks it,
  // and walking over the loot applies it (health, a level, or a timed boost chip).
  await page.evaluate(() => {
    window.__app.run.invulnerable = true;
  });
  await page.keyboard.press('KeyK');
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(250);
  const drop = await page.evaluate(() => ({
    marker: !document.querySelector('.crate-marker')?.hidden,
    dist: document.querySelector('.crate-dist')?.textContent,
    banner: document.querySelector('.banner')?.textContent,
    tone: document.querySelector('.banner')?.dataset.tone,
  }));
  check(
    'desktop: a supply crate drop shows its banner and a marker with the distance',
    drop.marker && drop.banner === 'SUPPLY DROP' && drop.tone === 'supply' && /^\d+ m$/.test(drop.dist ?? ''),
    `banner "${drop.banner}" (${drop.tone}), marker ${drop.marker ? `"${drop.dist}"` : 'hidden'}`,
  );
  let broke = true;
  try {
    await page.waitForFunction(() => window.__app.run.crate === null && window.__app.run.loot.length > 0, null, { timeout: 20000 });
  } catch {
    broke = false;
  }
  const loot = await page.evaluate(() => {
    const run = window.__app.run;
    const l = run.loot[0];
    if (!l) return null;
    run.player.hp = Math.round(run.player.maxHp / 2);
    const before = { hp: run.player.hp, level: run.player.xp.level };
    run.player.x = run.player.prevX = l.x;
    run.player.z = run.player.prevZ = l.z;
    return { kind: l.kind, before };
  });
  await page.waitForTimeout(400);
  const took = await page.evaluate(() => {
    const run = window.__app.run;
    return {
      left: run.loot.length,
      hp: run.player.hp,
      pending: run.pendingLevels,
      screen: window.__app.screen,
      toast: document.querySelector('.loot-toast')?.textContent,
      chips: [...document.querySelectorAll('.boost')].filter((e) => !e.hidden).map((e) => e.dataset.boost),
    };
  });
  const applied =
    loot !== null &&
    (loot.kind === 'heal'
      ? took.hp > loot.before.hp
      : loot.kind === 'xp'
        ? took.screen === 'levelup' || took.pending > 0
        : took.chips.includes(loot.kind));
  check(
    'desktop: auto aim breaks the crate and walking over its loot applies it',
    broke && loot !== null && took.left === 0 && applied && (took.toast ?? '').length > 0,
    `broke ${broke}, loot ${loot?.kind}, toast "${took.toast}", chips [${took.chips.join(', ')}], screen ${took.screen}`,
  );
  if ((await screen(page)) === 'levelup') {
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => {
    window.__app.run.invulnerable = false;
  });

  // Slow frames (busy main thread) lower the render resolution under 'auto' quality.
  await page.evaluate(() => {
    const spin = () => {
      const t = performance.now();
      while (performance.now() - t < 40);
      window.__spin = requestAnimationFrame(spin);
    };
    window.__spin = requestAnimationFrame(spin);
  });
  await page.waitForTimeout(6000);
  await page.evaluate(() => cancelAnimationFrame(window.__spin));
  const scale = await page.evaluate(() => window.__app.renderer.resolutionScale);
  check('desktop: slow frames lower the resolution (auto quality)', scale < 1, `scale ${scale.toFixed(2)}`);

  check('desktop: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function phone(browser) {
  const errors = [];
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}?debug&seed=5`);
  await page.waitForSelector('#app[data-ready="1"]');
  await page.tap('.menus .btn.primary');
  await page.waitForFunction(() => window.__app.screen === 'playing');
  check('phone: tapping start begins a run', (await screen(page)) === 'playing');

  // Drag the left half of the screen upward like a thumb, with real touch events.
  const cdp = await ctx.newCDPSession(page);
  const vp = page.viewportSize();
  const x0 = Math.round(vp.width * 0.25);
  const y0 = Math.round(vp.height * 0.7);
  const touch = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const a = await player(page);
  await touch('touchStart', x0, y0);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', x0, y0 - i * 6);
    await page.waitForTimeout(30);
  }
  const stickShown = await page.evaluate(() => {
    const s = document.querySelector('.stick.move');
    return !!s && !s.hidden;
  });
  await page.waitForTimeout(1500);
  const device = await page.evaluate(() => document.querySelector('.ui')?.getAttribute('data-device'));
  await touch('touchEnd');
  const b = await player(page);
  const moved = Math.hypot(b.x - a.x, b.z - a.z);
  check('phone: the touch stick appears under the thumb', stickShown && device === 'touch', `device ${device}`);
  check('phone: dragging the stick moves the survivor', moved > 0.5, `moved ${moved.toFixed(2)} m`);
  const c = await player(page);
  await page.waitForTimeout(500);
  const d = await player(page);
  check('phone: releasing the stick stops the survivor', Math.hypot(d.x - c.x, d.z - c.z) < 0.05);

  // The stats screen is taller than the phone: a thumb swipe must scroll it down to its last rows.
  await page.tap('.pause-btn');
  await page.waitForFunction(() => !!document.querySelector('.menus button'));
  await page.tap('.menus button:has-text("STATS")');
  await page.waitForSelector('.menu-stats');
  const sx = Math.round(vp.width * 0.5);
  for (let swipe = 0; swipe < 8; swipe++) {
    const top = Math.round(vp.height * 0.75);
    await touch('touchStart', sx, top);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', sx, top - i * 30);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd');
    await page.waitForTimeout(250);
  }
  const swiped = await statsScroll(page);
  check(
    'phone: swiping scrolls the stats screen to its end',
    swiped.top > 0 && swiped.lastVisible,
    `scrollTop ${swiped.top} of ${swiped.max}; last upgrade ${swiped.lastVisible ? 'in view' : 'hidden'}`,
  );

  check('phone: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/** Status and content type of a URL as the page itself fetches it (the browser's own network path). */
const fetchedBy = (page, url) =>
  page.evaluate(async (u) => {
    const r = await fetch(u, { cache: 'no-store' });
    return `${r.status} ${r.headers.get('content-type')}`;
  }, url);

/** Home-screen install: Chrome's own manifest parser (DevTools Protocol) and the icon files. */
async function install(browser) {
  const errors = [];
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  const cdp = await ctx.newCDPSession(page);
  const man = await cdp.send('Page.getAppManifest');
  const parsed = man.manifest ?? {};
  check(
    'install: Chrome reads the manifest without errors',
    man.url === `${BASE}manifest.webmanifest` && man.errors.length === 0,
    man.errors.map((e) => e.message).join(' | '),
  );
  check(
    'install: it opens full screen at the game page',
    parsed.display === 'kFullscreen' && parsed.startUrl === BASE && parsed.scope === BASE,
    `${parsed.display} ${parsed.startUrl}`,
  );
  // Chrome's install criteria (web.dev "install criteria"): a name, a start URL, a non-browser
  // display, no prefer_related_applications, and loadable 192 px and 512 px icons. Checked
  // field by field because Page.getInstallabilityErrors answers [] even for a page with no
  // manifest in headless Chromium here, so it proves nothing on its own.
  const icons = parsed.icons ?? [];
  const iconStatus = [];
  for (const size of ['192x192', '512x512']) {
    const icon = icons.find((i) => i.sizes === size && i.type === 'image/png');
    iconStatus.push(`${size} ${icon ? await fetchedBy(page, icon.url) : 'missing'}`);
  }
  check(
    'install: Chrome finds a name and loadable 192 px and 512 px PNG icons',
    !!parsed.name && parsed.preferRelatedApplications !== true && iconStatus.every((s) => / 200 image\/png$/.test(s)),
    iconStatus.join(', '),
  );
  const touchIcon = await page.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]')?.href ?? '');
  const touchIconStatus = touchIcon ? await fetchedBy(page, touchIcon) : 'missing';
  check('install: the iOS home-screen icon loads', touchIconStatus === '200 image/png', `${touchIconStatus} ${touchIcon}`);
  check('install: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/** Offline play: visit once, cut the network, reload, and play from the service worker's cache. */
async function offline(browser) {
  const errors = [];
  const workerWarnings = [];
  const failed = [];
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  page.on('console', (m) => {
    if (m.type() === 'warning' && /city worker/i.test(m.text())) workerWarnings.push(m.text());
  });
  await page.goto(`${BASE}?debug&seed=5`);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  // The worker registers after the page has loaded, caches the game, then takes control of the page.
  const cached = await page
    .evaluate(async () => {
      // A missing or broken worker never becomes ready: give up after 30 s instead of hanging.
      const ready = (async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
        }
      })();
      const late = new Promise((_, no) => setTimeout(() => no(new Error('no worker took over within 30 s')), 30000));
      await Promise.race([ready, late]);
      const keys = (await caches.keys()).filter((k) => k.startsWith('son-nobet-'));
      const entries = keys.length === 1 ? (await (await caches.open(keys[0])).keys()).length : 0;
      return { keys: keys.length, entries };
    })
    .catch((e) => ({ keys: 0, entries: 0, error: String(e) }));
  check(
    'offline: the first visit caches the game and the worker takes over',
    cached.keys === 1 && cached.entries > 10,
    `${cached.keys} cache, ${cached.entries} files${cached.error ? ` — ${cached.error}` : ''}`,
  );

  await ctx.setOffline(true);
  page.on('requestfailed', (r) => failed.push(r.url()));
  const opened = await page
    .reload()
    .then(() => page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 }))
    .then(() => true)
    .catch(() => false);
  check('offline: with the network off, the game page opens', opened);
  let playing = false;
  let t0 = 0;
  let t1 = 0;
  if (opened) {
    await page.tap('.menus .btn.primary');
    await page.waitForTimeout(500);
    t0 = await page.evaluate(() => window.__app.run.time);
    await page.waitForTimeout(2500);
    t1 = await page.evaluate(() => window.__app.run.time);
    playing = (await screen(page)) === 'playing';
  }
  check('offline: a run starts and the clock runs', playing && t1 > t0, `t ${t0.toFixed(1)} → ${t1.toFixed(1)}`);
  check(
    'offline: nothing failed to load and the city worker started',
    failed.length === 0 && workerWarnings.length === 0,
    [...failed.slice(0, 3), ...workerWarnings.slice(0, 2)].join(' | '),
  );
  check('offline: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function language(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}?debug&seed=3`);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  const primary = () => page.textContent('.menus .btn.primary');
  const htmlLang = () => page.evaluate(() => document.documentElement.lang);
  const first = await primary();
  check('language: opens in English by default', first === 'PLAY' && (await htmlLang()) === 'en', `"${first}"`);
  await page.click('.lang-switch [data-key="lang:tr"]');
  const switched = await primary();
  check('language: the main-menu switch turns the menu Turkish', switched === 'BAŞLA' && (await htmlLang()) === 'tr', `"${switched}"`);
  await page.reload();
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  const kept = await primary();
  check('language: the choice survives a reload', kept === 'BAŞLA', `"${kept}"`);
  await page.click('.menus nav.actions button:nth-child(3)');
  await page.click('[data-key="settings-lang:en"]');
  const heading = await page.textContent('.menus h2');
  check('language: the settings switch back to English at once', heading === 'SETTINGS', `"${heading}"`);
  check('language: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function lab(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}lab.html?model=survivor&anim=run&still`);
  const ready = await page
    .waitForSelector('[data-ready="1"]', { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  check('lab: the model page draws', ready);
  check('lab: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function main() {
  if (!process.argv.includes('--no-build')) {
    console.log('building…');
    const b = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
    if (b.status !== 0) process.exit(b.status ?? 1);
  }
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });
  let code = 1;
  try {
    if (!(await waitForServer(BASE, 20000))) throw new Error(`vite preview did not answer on ${BASE}`);
    const browser = await chromium.launch({ args: CHROMIUM_ARGS });
    try {
      await desktop(browser);
      await phone(browser);
      await install(browser);
      await offline(browser);
      await language(browser);
      await lab(browser);
    } finally {
      await browser.close();
    }
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    code = failed.length === 0 ? 0 : 1;
  } catch (e) {
    console.error(e);
    code = 1;
  } finally {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  process.exit(code);
}

main();
