// End-to-end check of the built game in headless Chromium.
//
//   npm run e2e            builds, serves dist/ with `vite preview`, runs the flows
//   npm run e2e -- --no-build   reuses an existing dist/
//   npm run e2e -- --shard <name>   runs one shard of e2e/shards.mjs (CI runs them side by side)
//
// Flows: desktop (menu → start → move → level-up card by key → pick → play on,
// tab hidden → paused, Escape → resume, extra info off → no health bar,
// stats screen from the pause (sections, value rows and their details, shot count, wheel scroll, Escape back),
// round counter (reload shown, then a full magazine), the M4A1 swap (30-round counter, weapon row,
// six upgrades), a supply crate (debug P: banner and marker, auto aim breaks it, the loot applies),
// slow frames → lower resolution),
// phone (start by tap, drag the left stick with real touch events through the
// Chrome DevTools Protocol → the survivor moves; swipe the stats screen down to its end), home-screen install (Chrome's
// manifest parser finds the install fields and the icons load), offline play (visit,
// network off, reload, start a run from the service worker's cache), language (English by
// default, the main-menu switch and the settings change it, the choice survives a reload),
// cheats (the panel by mouse, then light taps with real touch events: one step each),
// a slow connection (the menus open, play waits for the characters) and the model lab page.
// Every page must log zero console errors. Exit code 0 only when all pass.
//
// Needs Playwright with its Chromium (preinstalled in the Claude Code cloud
// container; elsewhere: `npm i -D playwright && npx playwright install chromium`).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import { ALL_FLOWS, checkShards, flowEngine, LAYOUT_LABELS, SHARDS } from './shards.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices, webkit } = require('playwright');

/** Two runs side by side each need a port of their own (E2E_PORT). */
const PORT = Number(process.env.E2E_PORT ?? 4317);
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

/**
 * Mean luminance (0..255) of a PNG screenshot: what the player sees there. Reads the 8-bit,
 * non-interlaced RGB or RGBA images that the browsers' screenshots are.
 */
function pngLuminance(png) {
  let p = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  while (p < png.length) {
    const len = png.readUInt32BE(p);
    const type = png.toString('ascii', p + 4, p + 8);
    const data = png.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      const colour = data[9];
      if (depth !== 8 || data[12] !== 0 || (colour !== 2 && colour !== 6)) throw new Error(`png: unsupported depth ${depth} colour ${colour}`);
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  let sum = 0;
  for (let i = 0; i < out.length; i += channels) sum += 0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2];
  return sum / (width * height);
}

/** Collects console errors and uncaught exceptions of a page. */
function watchErrors(page, into) {
  page.on('console', (m) => {
    if (m.type() === 'error') into.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => into.push(`pageerror: ${e.message}`));
}

const screen = (page) => page.evaluate(() => window.__app.screen);

/** Whether every recording has been decoded by this browser and the wind is blowing (after the first touch). */
async function soundsReady(page) {
  const want = { sounds: 6, loops: 6 };
  const read = () => page.evaluate(() => ({ sounds: window.__audio.samples.size, loops: [...window.__audio.loops.values()].filter((l) => l.source).length, wind: !!window.__audio.loops.get('wind')?.node }));
  let got = await read();
  for (let i = 0; i < 60 && !(got.sounds === want.sounds && got.loops === want.loops && got.wind); i++) {
    await page.waitForTimeout(250);
    got = await read();
  }
  return { ok: got.sounds === want.sounds && got.loops === want.loops && got.wind, detail: JSON.stringify(got) };
}
/**
 * Waits up to `ms` for `fn` (run in the page with `arg`) to hold, and says whether it did. The game
 * writes its HUD and menus on its own frames, and in CI it renders in software, where one frame can
 * take longer than a short fixed pause: a check that slept and then read the page could read it a
 * frame early (the HUD still showing the gun before the switch). Waiting for the state the check
 * expects reads it as soon as it is drawn; a state that never comes still fails the check.
 */
async function until(page, fn, arg = null, ms = 5000) {
  try {
    await page.waitForFunction(fn, arg, { timeout: ms });
    return true;
  } catch {
    return false;
  }
}
/** Mean time between the page's animation frames over `n` frames (ms). */
const frameInterval = (page, n = 30) =>
  page.evaluate(
    (count) =>
      new Promise((done) => {
        const t = [];
        const step = (now) => {
          t.push(now);
          if (t.length <= count) requestAnimationFrame(step);
          else done((t[count] - t[0]) / count);
        };
        requestAnimationFrame(step);
      }),
    n,
  );
/**
 * Waits until the city stands with all its pictures and the graphics side has caught up with the page. In CI
 * the game renders in software: right after loading the page itself runs on, but clicks and frames wait
 * behind seconds of drawing, and a check timed then measures the loading, not the game. (Loading has its own flow.)
 * Reading one pixel returns only when everything asked for before it is drawn, so its time is the wait.
 */
async function settled(page, what) {
  const r = await page.evaluate(async () => {
    const app = window.__app;
    const city = app.systems.find((s) => s.textures && s.cutaway);
    const gl = app.renderer.renderer.getContext();
    const px = new Uint8Array(4);
    const t0 = performance.now();
    const waits = [];
    // Even: the last frames took about the same, so nothing is still being loaded, built or compiled.
    const even = () => {
      const last = waits.slice(-4);
      return last.length === 4 && (Math.max(...last) < 700 || Math.max(...last) < Math.min(...last) * 1.3);
    };
    let done = false;
    while (!done && performance.now() - t0 < 90000) {
      await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
      const t = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // Until the city is whole nothing counts.
      if (!city.textures.complete || city.loading) waits.length = 0;
      waits.push(Math.round(performance.now() - t));
      done = even();
    }
    return { ok: done, s: (performance.now() - t0) / 1000, waits: waits.slice(-8), level: app.quality.level };
  });
  console.log(`info ${what}: settled after ${r.s.toFixed(1)} s, ${r.level} graphics, waits ${r.waits.join(' ')} ms`);
  if (!r.ok) throw new Error(`${what}: the city or the graphics did not settle in 90 s`);
}
/** Notes from now on how long each frame of the page takes, and how far the city's pictures have come. */
const watchFrames = (page) =>
  page.evaluate(() => {
    const notes = [];
    const city = window.__app.systems.find((s) => s.textures && s.cutaway);
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      notes.push(`${Math.round(now - last)}${city?.textures.complete ? '' : `(${city?.textures.copied ?? '-'}+${city?.textures.ready.length ?? '-'})`}/${city?.chunkCount ?? '-'}`);
      last = now;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    window.__frames = notes;
  });
/** Picks the first card of every level-up already earned, until the game is back in play. */
async function settleLevelUps(page) {
  for (let i = 0; i < 10 && (await screen(page)) === 'levelup'; i++) {
    await page.waitForTimeout(400);
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(300);
  }
}
/** Pauses a run in play. An orb on its way may open the cards at any moment, and Escape does nothing there: they are picked first. */
async function pausePlay(page) {
  for (let i = 0; i < 5; i++) {
    await settleLevelUps(page);
    await page.keyboard.press('Escape');
    if (await until(page, () => window.__app.screen === 'paused', null, 2000)) return;
  }
  throw new Error(`Escape did not pause the run: the screen is "${await screen(page)}"`);
}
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
  const version = await page.evaluate(() => {
    const el = document.querySelector('.version');
    const r = el?.getBoundingClientRect();
    return { text: el?.textContent, bottomLeft: !!r && r.left < 80 && r.bottom > window.innerHeight - 60 && r.height > 0 };
  });
  check('desktop: the version label sits small in the bottom-left corner (beta 1.8)', version.text === 'beta 1.8' && version.bottomLeft, `"${version.text}"`);

  await page.click('.menus .btn.primary');
  await page.click('.menu-modes [data-mode="main"]');
  await page.waitForSelector('.menu-characters .character-detail');
  const who = await page.evaluate(() => {
    const art = document.querySelector('.character-portrait img');
    const box = art?.getBoundingClientRect();
    return { name: document.querySelector('.character-name')?.textContent, art: !!art?.complete && art.naturalWidth > 0 && box.height > 80, start: document.querySelector('.character-start')?.textContent, set: document.querySelector('.character-set')?.textContent };
  });
  check('desktop: PLAY opens the characters, the soldier with his picture, his starting gun and the kind of weapons', who.name === 'Soldier' && who.art && who.start === 'Service Pistol' && who.set === 'Modern firearms', JSON.stringify(who));
  await page.click('.menu-characters .btn.primary');
  await page.waitForSelector('.menus .map-card');
  const maps = await page.evaluate(() => {
    const card = document.querySelector('.map-card');
    const art = card?.querySelector('img.map-art');
    const box = art?.getBoundingClientRect();
    return { cards: document.querySelectorAll('.map-card').length, art: !!art?.complete && art.naturalWidth > 0 && box.width > 100 && box.height > 80, name: card?.querySelector('.map-card-name')?.textContent };
  });
  check('desktop: CHOOSE MAP opens the maps, the city card with its picture (0.9v)', maps.cards === 1 && maps.art && maps.name === 'Cinderfall', JSON.stringify(maps));
  await page.click('.menus .map-card');
  await page.waitForFunction(() => window.__app.screen === 'playing');
  check('desktop: the map card begins a run', (await screen(page)) === 'playing');
  await settled(page, 'desktop');
  console.log(`info desktop: one frame every ${(await frameInterval(page)).toFixed(0)} ms on this machine`);

  // Held for 1.5 s of game time, not of the wall clock: in CI a frame can take long enough that a
  // fixed pause covers less play than it seems (the loop runs only so many steps per frame).
  const a = await player(page);
  const t0Move = await page.evaluate(() => window.__app.run.time);
  await page.keyboard.down('KeyD');
  await until(page, (t) => window.__app.run.time >= t + 1.5, t0Move, 15000);
  await page.keyboard.up('KeyD');
  const b = await player(page);
  const heldFor = (await page.evaluate(() => window.__app.run.time)) - t0Move;
  check(
    'desktop: D key moves the survivor',
    Math.hypot(b.x - a.x, b.z - a.z) > 0.5,
    `moved ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)} m in ${heldFor.toFixed(2)} s of play`,
  );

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
  check('desktop: the clock runs after the pick', await until(page, (t) => window.__app.run.time > t, t0));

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
  await until(page, () => window.__app.screen === 'playing' && !!document.querySelector('.hpbar')?.hidden);
  const barAfter = await page.isVisible('.hpbar');
  check(
    'desktop: turning extra info off hides the health bar',
    barBefore && !barAfter && (await screen(page)) === 'playing',
    `before ${barBefore}, after ${barAfter}`,
  );

  // The stats screen from the pause: its sections, the eight values, the five upgrades and the shots counted so far.
  // A zombie in reach first, so auto aim fires and the counters have something to count. It stands on the
  // way the survivor just walked (D moved him toward +x), where nothing can block the line of sight.
  await page.evaluate(() => {
    const run = window.__app.run;
    run.spawnEnemy('walker', run.player.x - 3, run.player.z);
  });
  await until(page, () => window.__app.run.tally.shotsFired > 0, null, 15000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.click('.menus button:has-text("STATS")');
  await page.waitForTimeout(200);
  const stats = await page.evaluate(() => ({
    title: document.querySelector('.menus h2')?.textContent,
    sections: [...document.querySelectorAll('.stats-heading')].map((e) => e.textContent).join(' / '),
    // beta 1.1 (A6): the values are rows, each with its trend against the gun's base.
    blocks: document.querySelectorAll('.menu-stats .stat-line').length,
    trends: [...document.querySelectorAll('.menu-stats .stat-line')].every((e) => ['better', 'worse', 'same'].includes(e.dataset.trend ?? '')),
    upgrades: document.querySelectorAll('.upgrade').length,
    // Only the upgrades taken are listed (V2): as many rows as levels above zero, none at "LV 0".
    owned: Object.values(window.__app.run.player.levels).filter((v) => v > 0).length,
    levelZero: [...document.querySelectorAll('.upgrade-level')].some((e) => /^\D+ 0\//.test(e.textContent ?? '')),
    shown: Number(document.querySelector('[data-tally="shotsFired"] dd')?.textContent?.replace(/,/g, '')),
    shots: window.__app.run.tally.shotsFired,
  }));
  // A tap on a value's row opens its details under it, a second tap closes them (A6).
  await page.click('.menu-stats .stat-line[data-stat="damage"] .stat-line-head');
  const opened = await page.evaluate(() => {
    const line = document.querySelector('.menu-stats .stat-line[data-stat="damage"]');
    const head = line?.querySelector('.stat-line-head');
    const detail = line?.querySelector('.stat-detail');
    return { expanded: head?.getAttribute('aria-expanded'), shown: !!detail && !detail.hidden && detail.getBoundingClientRect().height > 0, rows: detail?.querySelectorAll('dt').length ?? 0 };
  });
  await page.click('.menu-stats .stat-line[data-stat="damage"] .stat-line-head');
  const closed = await page.evaluate(() => {
    const line = document.querySelector('.menu-stats .stat-line[data-stat="damage"]');
    return { expanded: line?.querySelector('.stat-line-head')?.getAttribute('aria-expanded'), hidden: line?.querySelector('.stat-detail')?.hidden };
  });
  check(
    'desktop: a stats row opens its details on a tap and closes on the next (beta 1.1)',
    opened.expanded === 'true' && opened.shown && opened.rows >= 2 && closed.expanded === 'false' && closed.hidden === true,
    `${JSON.stringify(opened)} then ${JSON.stringify(closed)}`,
  );

  // The mouse wheel scrolls the screen down to its last rows.
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, 3000);
  await until(page, () => {
    const el = document.querySelector('.menu-stats');
    return !!el && el.scrollTop >= el.scrollHeight - el.clientHeight - 2;
  });
  const wheel = await statsScroll(page);
  // What the pointer was over, so a wheel that scrolled nothing says where it went.
  const under = await page.evaluate(() => {
    const e = document.elementFromPoint(640, 360);
    return e ? `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} in ${e.closest('[class]')?.parentElement?.className ?? '?'}` : 'nothing';
  });
  check(
    'desktop: the mouse wheel scrolls the stats screen to its end',
    wheel.lastVisible && (wheel.max <= 0 || wheel.top >= wheel.max - 2),
    `scrollTop ${wheel.top} of ${wheel.max}; last upgrade ${wheel.lastVisible ? 'in view' : 'hidden'}; pointer over ${under}, screen ${await screen(page)}`,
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
      // The Glock's values: damage, crit chance (beta 1.1), fire rate, turn speed (beta 1.0), range, magazine, reload,
      // health, dodge (beta 1.1), move speed, pickup range.
      stats.blocks === 11 &&
      stats.trends &&
      stats.upgrades === stats.owned &&
      !stats.levelZero &&
      stats.shots > 0 &&
      stats.shown === stats.shots &&
      backTo === 'PAUSED' &&
      (await screen(page)) === 'playing',
    `${stats.sections}; ${stats.blocks} values, ${stats.upgrades} upgrades of ${stats.owned} owned${stats.levelZero ? ' (an LV 0 row!)' : ''}, ${stats.shown}/${stats.shots} shots; back to ${backTo}`,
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

  // The Assault Rifle taken (as its level-up card does): a full 30-round magazine on the counter,
  // the rifle in the survivor's hands, and the stats screen naming it with every upgrade taken listed,
  // the pistol among them on the belt (U8).
  // A kill a moment ago can have levelled up: pick its card first, so the HUD is the one in play.
  for (let i = 0; i < 3 && (await screen(page)) === 'levelup'; i++) {
    await page.waitForTimeout(400);
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => window.__app.run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 }));
  // The counter matches the rifle's rounds once the HUD has drawn a frame with the rifle in the hands.
  await until(page, () => {
    const p = window.__app.run.player;
    return p.weapon === 'rifle' && document.querySelector('.ammo .ammo-num')?.textContent === `${p.ammo}/${p.stats.magazine}`;
  });
  const rifle = await page.evaluate(() => ({
    counter: document.querySelector('.ammo .ammo-num')?.textContent,
    weapon: window.__app.run.player.stats.weapon,
    ammo: window.__app.run.player.ammo,
    mag: window.__app.run.player.stats.magazine,
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.click('.menus button:has-text("STATS")');
  await page.waitForTimeout(200);
  const rifleStats = await page.evaluate(() => ({
    weapon: document.querySelector('[data-tally="weapon"] dd')?.textContent,
    upgrades: document.querySelectorAll('.upgrade').length,
    owned: Object.values(window.__app.run.player.levels).filter((v) => v > 0).length,
    stowed: document.querySelectorAll('.upgrade.stowed').length,
    pistolSlot: document.querySelector('[data-upgrade="pistol"] .upgrade-slot')?.textContent,
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(
    'desktop: the Assault Rifle fills a 30-round magazine and shows on the stats screen',
    // A zombie still in reach may take a round or two before the counter is read.
    rifle.weapon === 'rifle' &&
      rifle.mag === 30 &&
      rifle.ammo >= rifle.mag - 2 &&
      rifle.counter === `${rifle.ammo}/${rifle.mag}` &&
      rifleStats.weapon === 'Assault Rifle' &&
      rifleStats.upgrades === rifleStats.owned &&
      rifleStats.stowed === 1 &&
      rifleStats.pistolSlot === 'On the belt' &&
      (await screen(page)) === 'playing',
    `counter "${rifle.counter}", weapon "${rifleStats.weapon}", ${rifleStats.upgrades} of ${rifleStats.owned} upgrades (${rifleStats.stowed} put away, pistol "${rifleStats.pistolSlot}")`,
  );

  // Weapon switching (U8): both guns owned, so the corner buttons show. Q puts the rifle away with 15 rounds
  // left and brings the pistol back with the rounds it kept; clicking the rifle button brings it back at 15.
  // A reload cut short by a switch starts over in full when the gun comes back. K (debug) clears the
  // zombies first so auto fire spends no rounds while the counters are read.
  // The XP those zombies drop is taken away too, and a level already earned is picked: a
  // level-up arriving mid-switch would stop the game with the counters half read.
  await page.keyboard.press('KeyK');
  await page.evaluate(() => {
    window.__app.run.orbs.length = 0;
  });
  await settleLevelUps(page);
  await page.evaluate(() => {
    window.__app.run.invulnerable = true;
    window.__app.run.player.ammo = 15;
  });
  await page.waitForTimeout(150);
  const kept = await page.evaluate(() => window.__app.run.player.rounds.pistol);
  const buttons = await page.evaluate(() => ({
    shown: !document.querySelector('.weapons')?.hidden,
    // One button for each gun owned (beta 1.0: the buttons of the guns not owned are there, hidden).
    count: [...document.querySelectorAll('.weapons .weapon-btn')].filter((b) => !b.hidden).length,
    held: document.querySelector('.weapon-btn[aria-pressed="true"]')?.dataset.weapon,
  }));
  await page.keyboard.press('KeyQ');
  await until(page, () => {
    const p = window.__app.run.player;
    const btn = document.querySelector('.weapon-btn[data-weapon="rifle"] .weapon-rounds')?.textContent;
    return p.weapon === 'pistol' && document.querySelector('.ammo .ammo-num')?.textContent === `${p.ammo}/${p.stats.magazine}` && btn === String(p.rounds.rifle);
  });
  const onPistol = await page.evaluate(() => ({
    weapon: window.__app.run.player.weapon,
    mag: window.__app.run.player.stats.magazine,
    counter: document.querySelector('.ammo .ammo-num')?.textContent,
    rifleBtn: document.querySelector('.weapon-btn[data-weapon="rifle"] .weapon-rounds')?.textContent,
  }));
  await page.click('.weapon-btn[data-weapon="rifle"]');
  await until(page, () => {
    const p = window.__app.run.player;
    return p.weapon === 'rifle' && document.querySelector('.ammo .ammo-num')?.textContent === `${p.ammo}/${p.stats.magazine}`;
  });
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
    `screen ${await screen(page)}, buttons ${buttons.shown ? buttons.count : 'hidden'} (${buttons.held}), Q → ${onPistol.weapon} "${onPistol.counter}" ` +
      `(rifle button "${onPistol.rifleBtn}"), click → ${back.weapon} "${back.counter}", ` +
      `reload ${restart.left.toFixed(2)} of ${restart.full.toFixed(2)} s`,
  );

  // A supply crate (debug key P, a few metres away): the banner and the marker show, auto aim breaks it,
  // and walking over the loot applies it: here the damage boost, whose chip shows (every other loot: supplies()).
  await page.evaluate(() => {
    window.__app.run.invulnerable = true;
    window.__app.run.crates.rollKind = () => 'damage';
  });
  await page.keyboard.press('KeyK');
  await page.keyboard.press('KeyP');
  await until(page, () => !document.querySelector('.crate-marker')?.hidden && (document.querySelector('.banner')?.textContent ?? '') !== '');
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
    run.player.x = run.player.prevX = l.x;
    run.player.z = run.player.prevZ = l.z;
    return { kind: l.kind };
  });
  await page.waitForTimeout(400);
  const took = await page.evaluate(() => {
    const run = window.__app.run;
    return {
      left: run.loot.length,
      screen: window.__app.screen,
      toast: document.querySelector('.loot-toast')?.textContent,
      chips: [...document.querySelectorAll('.boost')].filter((e) => !e.hidden).map((e) => e.dataset.boost),
    };
  });
  check(
    'desktop: auto aim breaks the crate and walking over its loot applies it',
    broke && loot?.kind === 'damage' && took.left === 0 && took.chips.includes('damage') && (took.toast ?? '').length > 0,
    `broke ${broke}, loot ${loot?.kind}, toast "${took.toast}", chips [${took.chips.join(', ')}], screen ${took.screen}`,
  );
  if ((await screen(page)) === 'levelup') {
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => {
    window.__app.run.invulnerable = false;
  });

  // 0.8v: the reroll under the cards (X2), the dual pistols' two round counts (X7), and the
  // Runner, the Exploder and the Tank drawn in their own crowds (X4–X6). God mode keeps the
  // survivor up while it is read.
  await page.keyboard.press('KeyK');
  await page.evaluate(() => {
    window.__app.run.orbs.length = 0;
    window.__app.run.invulnerable = true;
  });
  await settleLevelUps(page);
  await page.evaluate(() => window.__app.run.cheatLevel(1));
  await page.waitForFunction(() => window.__app.screen === 'levelup', null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  const rerollBefore = await page.evaluate(() => ({
    left: window.__app.run.rerollsLeft,
    shown: !!document.querySelector('.levelup .reroll') && document.querySelector('.levelup .reroll').offsetHeight > 0,
    count: document.querySelector('.levelup .reroll-count')?.textContent,
  }));
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(250);
  const rerollAfter = await page.evaluate(() => ({
    left: window.__app.run.rerollsLeft,
    count: document.querySelector('.levelup .reroll-count')?.textContent,
    screen: window.__app.screen,
    cards: document.querySelectorAll('.levelup .card').length,
  }));
  check(
    'desktop: the reroll button under the cards deals new cards and counts down (R key)',
    rerollBefore.shown && rerollBefore.left === 3 && rerollAfter.left === 2 && rerollAfter.screen === 'levelup' && rerollAfter.cards >= 1 &&
      (rerollAfter.count ?? '').includes('2') && (rerollBefore.count ?? '').includes('3'),
    `before ${rerollBefore.left} "${rerollBefore.count}", after ${rerollAfter.left} "${rerollAfter.count}", ${rerollAfter.cards} cards`,
  );
  await settleLevelUps(page);

  await page.evaluate(() => {
    const run = window.__app.run;
    run.switchWeapon('pistol');
    run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
    const p = run.player;
    run.spawnEnemy('walker', p.x + 5, p.z);
    run.spawnEnemy('walker', p.x - 6, p.z);
  });
  // Until the left pistol has fired and its count is drawn (a kill may level up on the way: pick it).
  for (let i = 0; i < 4; i++) {
    await settleLevelUps(page);
    const fired = await until(page, () => {
      const o = window.__app.run.player.offhand;
      const shown = document.querySelector('.ammo-left .ammo-num')?.textContent;
      return window.__app.screen === 'playing' && o.ammo < 17 && o.reloadLeft === 0 && shown === `${o.ammo}/17`;
    });
    if (fired) break;
  }
  const dual = await page.evaluate(() => {
    const p = window.__app.run.player;
    const left = document.querySelector('.ammo-left');
    return {
      row: !!document.querySelector('.ammo-row.dual'),
      leftShown: !!left && !left.hidden && left.offsetWidth > 0,
      leftText: left?.querySelector('.ammo-num')?.textContent,
      offAmmo: p.offhand.ammo,
      offReload: p.offhand.reloadLeft,
      mag: p.stats.magazine,
    };
  });
  check(
    'desktop: the dual pistols show a round count for each pistol, and the left one fires',
    dual.row && dual.leftShown && dual.mag === 17 && (dual.offAmmo < dual.mag || dual.offReload > 0) &&
      (dual.leftText === `${dual.offAmmo}/${dual.mag}` || dual.offReload > 0),
    `row ${dual.row}, left "${dual.leftText}", left rounds ${dual.offAmmo}/${dual.mag}`,
  );

  await page.keyboard.press('KeyK');
  await page.evaluate(() => {
    const run = window.__app.run;
    run.orbs.length = 0;
    const p = run.player;
    run.spawnEnemy('runner', p.x + 11, p.z + 3);
    run.spawnEnemy('exploder', p.x - 11, p.z + 3);
    run.spawnEnemy('tank', p.x, p.z + 12);
  });
  await until(page, () => {
    const a = window.__gameView.actors;
    return !!a && [a.runners, a.exploders, a.tanks].every((t) => t.crowd.count > 0);
  });
  const crowds = await page.evaluate(() => {
    const a = window.__gameView.actors;
    return a ? { runners: a.runners.crowd.count, exploders: a.exploders.crowd.count, tanks: a.tanks.crowd.count } : null;
  });
  check(
    'desktop: the Runner, the Exploder and the Tank are drawn in their own crowds',
    crowds !== null && crowds.runners >= 1 && crowds.exploders >= 1 && crowds.tanks >= 1,
    JSON.stringify(crowds),
  );
  await page.keyboard.press('KeyK');
  await page.evaluate(() => {
    window.__app.run.orbs.length = 0;
    window.__app.run.invulnerable = false;
  });
  await settleLevelUps(page);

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
  await page.tap('.menu-modes [data-mode="main"]');
  await page.tap('.menu-characters .btn.primary');
  await page.waitForSelector('.menus .map-card');
  await page.tap('.menus .map-card');
  await page.waitForFunction(() => window.__app.screen === 'playing');
  check('phone: tapping start, then the map, begins a run', (await screen(page)) === 'playing');
  await settled(page, 'phone');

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
    await page.tap('.menu-modes [data-mode="main"]');
    await page.tap('.menu-characters .btn.primary');
    await page.waitForSelector('.menus .map-card');
    await page.tap('.menus .map-card');
    await page.waitForTimeout(500);
    t0 = await page.evaluate(() => window.__app.run.time);
    await page.waitForTimeout(2500);
    t1 = await page.evaluate(() => window.__app.run.time);
    playing = (await screen(page)) === 'playing';
  }
  const sounds = playing ? await soundsReady(page) : { ok: false, detail: 'no run' };
  check('offline: the recorded sounds load from the cache', sounds.ok, sounds.detail);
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
  // The city's signs, road words and graffiti are pictures, one set for each language.
  const signs = { en: 0, tr: 0 };
  page.on('request', (r) => {
    const m = /\/(?:fronts|marks|stains)-(en|tr)_/.exec(r.url());
    if (m) signs[m[1]]++;
  });
  const allSigns = async (lang) => {
    for (let k = 0; k < 100 && signs[lang] < 6; k++) await page.waitForTimeout(100);
    return `${signs.en} English, ${signs.tr} Turkish pictures`;
  };
  await page.goto(`${BASE}?debug&seed=3`);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  const primary = () => page.textContent('.menus .btn.primary');
  const htmlLang = () => page.evaluate(() => document.documentElement.lang);
  const first = await primary();
  check('language: opens in English by default', first === 'PLAY' && (await htmlLang()) === 'en', `"${first}"`);
  const english = await allSigns('en');
  check('language: only the English signs of the city are fetched', signs.en === 6 && signs.tr === 0, english);
  await page.click('.lang-switch [data-key="lang:tr"]');
  const switched = await primary();
  check('language: the main-menu switch turns the menu Turkish', switched === 'OYNA' && (await htmlLang()) === 'tr', `"${switched}"`);
  const turkish = await allSigns('tr');
  check('language: the signs of the city turn Turkish with it', signs.en === 6 && signs.tr === 6, turkish);
  await page.reload();
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  const kept = await primary();
  check('language: the choice survives a reload', kept === 'OYNA', `"${kept}"`);
  await page.click('.menus nav.actions button:has-text("AYARLAR")');
  await page.click('[data-key="settings-lang:en"]');
  const heading = await page.textContent('.menus h2');
  check('language: the settings switch back to English at once', heading === 'SETTINGS', `"${heading}"`);
  check('language: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/** A slow connection: the menu is there at once, play waits for the characters, then they are drawn everywhere. */
async function loading(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route('**/*.snm*', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(`${BASE}?debug&seed=3`);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 60000 });
  await page.click('.menus .btn.primary');
  await page.click('.menu-modes [data-mode="main"]');
  const line = () => page.textContent('.loading');
  await page.waitForFunction(() => /\d+%/.test(document.querySelector('.loading')?.textContent ?? ''), null, { timeout: 15000 });
  const before = await page.evaluate(() => !!document.querySelector('.character-portrait img'));
  check('loading: the menus open before the characters have come, and say how far they are', !before, `"${(await line()).trim()}"`);
  await page.click('.menus .btn.primary');
  await page.waitForSelector('.map-card');
  await page.evaluate(() => window.__app.newRun(3));
  await page.waitForTimeout(1500);
  const held = await page.evaluate(() => ({ screen: window.__app.screen, time: window.__app.run.time }));
  check('loading: play waits for the characters', held.screen === 'playing' && held.time === 0, JSON.stringify(held));
  release();
  await page.waitForSelector('#app[data-cast="1"]', { timeout: 60000 });
  await page.waitForFunction(() => window.__app.run.time > 0.2, null, { timeout: 30000 });
  const drawn = await page.evaluate(() => window.__gameView.actors?.soldier.body.count);
  check('loading: they come, the soldier is drawn and play begins', drawn === 1, `drawn ${drawn}`);
  check('loading: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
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

/**
 * Where screenshots go (`--shots <dir>`); none are taken without it. The CI e2e job uploads them.
 */
const SHOTS = (() => {
  const i = process.argv.indexOf('--shots');
  return i >= 0 ? process.argv[i + 1] : null;
})();

/**
 * Layout of the open screen (V1). Every control and heading must lie inside the
 * screen's scrollable area: above its top or past its sides nothing can reach
 * it (the bug of the settings' language row on phones, which a centred flex
 * item pushed above the top). Controls fully in view at the scroll position
 * now must also take a tap at their centre (nothing laid over them, the sticky
 * Back strip aside, which rows scroll under on purpose).
 */
const layoutReport = (page, sel) =>
  page.evaluate((sel) => {
    const sc = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0 && !e.closest('[hidden]'));
    if (!sc) return { missing: true };
    const sr = sc.getBoundingClientRect();
    const sticky = [...sc.querySelectorAll('nav.actions')].find((n) => getComputedStyle(n).position === 'sticky');
    const stickyTop = sticky ? sticky.getBoundingClientRect().top : Infinity;
    const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 24);
    const outside = [];
    const covered = [];
    for (const el of sc.querySelectorAll('button, input, output, h1, h2, .row-label')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const y0 = r.top - sr.top + sc.scrollTop;
      const y1 = r.bottom - sr.top + sc.scrollTop;
      if (y0 < -1 || y1 > sc.scrollHeight + 1 || r.left < sr.left - 1 || r.right > sr.left + sc.clientWidth + 1) {
        outside.push(`${name(el)} [${Math.round(r.left - sr.left)},${Math.round(y0)}]`);
      }
      const inView = r.top >= sr.top && r.bottom <= sr.bottom && r.left >= sr.left && r.right <= sr.right;
      const underStrip = sticky && !sticky.contains(el) && r.bottom > stickyTop;
      if (!inView || underStrip || !el.matches('button, input')) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(hit === el || el.contains(hit))) covered.push(`${name(el)} under ${hit ? name(hit) : 'nothing'}`);
    }
    // What sticks out past the right, widest first (for the log when the screen is too wide).
    // Past the content edge, where the screen's own end padding then adds the scroll.
    const contentRight = sr.left + sc.clientWidth - parseFloat(getComputedStyle(sc).paddingRight);
    const wide = [...sc.querySelectorAll('*')]
      .map((el) => ({ el, right: el.getBoundingClientRect().right - contentRight }))
      .filter((x) => x.right > 1)
      .sort((a, b) => b.right - a.right)
      .slice(0, 3)
      .map((x) => `${x.el.tagName.toLowerCase()}.${[...x.el.classList].join('.')} +${Math.round(x.right)}px`);
    return {
      missing: false,
      outside,
      covered,
      wide,
      hOverflow: sc.scrollWidth - sc.clientWidth,
      top: Math.round(sc.scrollTop),
      max: sc.scrollHeight - sc.clientHeight,
    };
  }, sel);

/**
 * Whether the end of the open screen is in view: its last content row above
 * the sticky Back strip (if any) and its last button inside the screen.
 */
const endReport = (page, sel) =>
  page.evaluate((sel) => {
    const sc = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0 && !e.closest('[hidden]'));
    const sr = sc.getBoundingClientRect();
    const sticky = [...sc.querySelectorAll('nav.actions')].find((n) => getComputedStyle(n).position === 'sticky');
    const content = [...sc.querySelectorAll('.row, .hint, .upgrade, .stats > div, .card, .gun-tile, .character-tile, .character-info p, .wiki-p, .wiki-note, .ach-row, .challenge-tile, .slot-card, .run-tally > div, .mode-card, .map-card, .map-options-open')].filter(
      (e) => e.getClientRects().length > 0 && !(sticky && sticky.contains(e)),
    );
    const last = content.at(-1);
    const button = [...sc.querySelectorAll('button')].filter((e) => e.getClientRects().length > 0).at(-1);
    const limit = sticky ? sticky.getBoundingClientRect().top + 1 : sr.bottom + 1;
    const lastIn = !last || (last.getBoundingClientRect().top >= sr.top - 1 && last.getBoundingClientRect().bottom <= limit);
    const b = button?.getBoundingClientRect();
    const buttonIn = !!b && b.top >= sr.top - 1 && b.bottom <= sr.bottom + 1;
    return { lastIn, buttonIn, top: Math.round(sc.scrollTop), max: sc.scrollHeight - sc.clientHeight };
  }, sel);

/**
 * Scrolls the open screen to its end the way a player would: thumb swipes
 * (real touch events through the DevTools Protocol) on a Chromium touch
 * screen, the Page Down key in mobile WebKit (Playwright drives no touch
 * moves or wheel there), the mouse wheel elsewhere. Never by setting scrollTop.
 * As many swipes as the screen needs; it gives up once two in a row move nothing.
 */
async function scrollToEnd(page, cdp, sel, keys = false) {
  const vp = page.viewportSize();
  const x = Math.round(vp.width * 0.3);
  let last = -1;
  for (let stuck = 0; stuck < 2; ) {
    const r = await endReport(page, sel);
    if (r.max <= 0 || r.top >= r.max - 1) return;
    stuck = r.top > last ? 0 : stuck + 1;
    last = r.top;
    if (cdp) {
      const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 7 }] });
      const y0 = Math.round(vp.height * 0.8);
      await touch('touchStart', y0);
      for (let k = 1; k <= 10; k++) {
        await touch('touchMove', y0 - k * Math.round(vp.height * 0.055));
        await page.waitForTimeout(16);
      }
      await touch('touchEnd');
    } else if (keys) {
      // The focus sits on the screen's first action (the menus put it there); Page Down scrolls its scroll box.
      await page.keyboard.press('PageDown');
    } else {
      await page.mouse.move(x, Math.round(vp.height * 0.5));
      await page.mouse.wheel(0, vp.height);
    }
    await page.waitForTimeout(300);
  }
}

/** The device shapes every screen is laid out on (V1): phones and tablets both ways, desktops, a small phone. */
const LAYOUT_DEVICES = {
  chromium: [
    ['Pixel 7', devices['Pixel 7']],
    ['Pixel 7 landscape', devices['Pixel 7 landscape']],
    ['iPhone SE (Chromium)', { ...devices['iPhone SE'], defaultBrowserType: undefined }],
    ['iPhone 13 (Chromium)', { ...devices['iPhone 13'], defaultBrowserType: undefined }],
    ['iPhone 13 landscape (Chromium)', { ...devices['iPhone 13 landscape'], defaultBrowserType: undefined }],
    ['iPad Pro 11 (Chromium)', { ...devices['iPad Pro 11'], defaultBrowserType: undefined }],
    ['Desktop 1280x720', { viewport: { width: 1280, height: 720 } }],
    ['Desktop 1440x900', { viewport: { width: 1440, height: 900 } }],
  ],
  webkit: [
    ['iPhone SE', devices['iPhone SE']],
    ['iPhone 13', devices['iPhone 13']],
    ['iPhone 13 landscape', devices['iPhone 13 landscape']],
    ['iPad Pro 11', devices['iPad Pro 11']],
    ['iPad Pro 11 landscape', devices['iPad Pro 11 landscape']],
  ],
};

const MENU_SCREEN = '.menus .screen';
/** A screen's own way back, in its strip of actions: another button may hold the word too. */
const BACK = '.menus nav.actions button:has-text("BACK")';
/** How many screens the layout flow looks at: one that is skipped is a failure too. */
const LAYOUT_SCREENS = 31;

/**
 * Every screen on every device shape (V1): the main menu, the way to a run
 * (its two kinds, the challenges, the characters, the maps and their options),
 * the saves, the career, the settings (from the menu and from the pause), the pause menu, the stats, the
 * cheats, the level-up cards, the result, and the menu with a run to go on with. Each must start inside its
 * scroll area, overflow no side, take taps where it shows, and scroll to its
 * end.
 */
async function layouts(browser, engine, only = null) {
  for (const [label, device] of LAYOUT_DEVICES[engine]) {
    if (only && !only.includes(label)) continue;
    const errors = [];
    const ctx = await browser.newContext({ ...device });
    const page = await ctx.newPage();
    watchErrors(page, errors);
    const cdp = engine === 'chromium' && device.hasTouch ? await ctx.newCDPSession(page) : null;
    const problems = [];
    const seen = [];
    /** `beforeEnd` runs after the screen's top is checked and before it is scrolled to its end (the wiki's jump). */
    const examine = async (name, sel = MENU_SCREEN, beforeEnd = null) => {
      await page.waitForTimeout(250);
      const r = await layoutReport(page, sel);
      if (r.missing) {
        problems.push(`${name}: no screen`);
        return;
      }
      seen.push(name);
      if (r.outside.length) problems.push(`${name}: out of reach ${r.outside.slice(0, 3).join('; ')}`);
      if (r.covered.length) problems.push(`${name}: covered ${r.covered.slice(0, 3).join('; ')}`);
      if (r.hOverflow > 1) problems.push(`${name}: ${r.hOverflow}px too wide (${r.wide.join(', ')})`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${engine}-${label.replace(/\W+/g, '_')}-${name}-top.png` });
      if (beforeEnd) await beforeEnd();
      await scrollToEnd(page, cdp, sel, engine === 'webkit' && !!device.isMobile);
      const end = await endReport(page, sel);
      if (!end.lastIn || !end.buttonIn || (end.max > 0 && end.top < end.max - 2)) {
        problems.push(`${name}: end not reached (scrollTop ${end.top}/${end.max}, last row ${end.lastIn}, last button ${end.buttonIn})`);
      }
      const after = await layoutReport(page, sel);
      if (after.covered.length) problems.push(`${name} (end): covered ${after.covered.slice(0, 3).join('; ')}`);
      if (SHOTS && end.max > 0) await page.screenshot({ path: `${SHOTS}/${engine}-${label.replace(/\W+/g, '_')}-${name}-end.png` });
    };
    const press = async (text) => {
      await page.click(text === 'BACK' ? BACK : `.menus button:has-text("${text}")`);
      await page.waitForTimeout(150);
    };

    try {
      // One achievement is there already: with none, there is nothing to reset.
      await page.addInitScript(() => {
        const key = 'son-nobet.achievements.v1';
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ unlocked: { reportIn: 1_760_000_000_000 } }));
      });
      await page.goto(`${BASE}?debug&seed=5`);
      await page.waitForSelector('#app[data-ready="1"]', { timeout: 30000 });
      await settled(page, `layout (${engine}, ${label})`);
      await examine('main');
      await page.click('.slot-button');
      await examine('saves');
      await page.click('.slot-erase');
      await examine('save-erase');
      await press('KEEP IT');
      await press('BACK');
      await press('CAREER');
      await page.waitForSelector('.menu-achievements');
      await examine('achievements');
      await press('RESET ACHIEVEMENTS');
      await examine('achievements-reset');
      await press('KEEP THEM');
      await press('BACK');
      await press('PLAY');
      await page.waitForSelector('.menu-modes');
      await examine('modes');
      await page.click('[data-mode="challenges"]');
      await page.waitForSelector('.menu-challenges');
      await examine('challenges');
      await page.click('[data-challenge="gunRace"]');
      await page.waitForSelector('.menu-challenge');
      await examine('challenge');
      await press('BACK');
      await press('BACK');
      await page.click('[data-mode="main"]');
      await page.waitForSelector('.menu-characters');
      await examine('characters');
      await page.click('.menu-characters .btn.primary');
      await page.waitForSelector('.menu-maps');
      await examine('maps');
      // The map's options at their longest: every loot's rarity open, and crates that are not the usual ones.
      await page.click('.map-options-open');
      await page.click('[data-key="crates:rarities"]');
      await page.click('[data-option="crate-rate"] .up');
      await examine('map-options');
      await page.click('[data-key="crates:reset"]');
      await press('BACK');
      await press('BACK');
      await press('BACK');
      await press('BACK');
      await press('SETTINGS');
      await examine('settings');
      await press('BACK');
      // The in-game wiki (beta 1.2): the spoiler warning, then the wiki; its end is reached the way a reader goes
      // there, by the last entry of the contents (a jump that must move the screen), then a scroll.
      await press('WIKI');
      await examine('wiki-warning');
      await page.click('[data-key="wiki:open"]');
      await page.waitForSelector('.menu-wiki .wiki', { timeout: 20000 });
      await examine('wiki', MENU_SCREEN, async () => {
        const before = await page.evaluate(() => document.querySelector('.menu-wiki')?.scrollTop ?? -1);
        await page.click('.wiki-toc-link >> nth=-1');
        await page.waitForTimeout(250);
        const after = await page.evaluate(() => document.querySelector('.menu-wiki')?.scrollTop ?? -1);
        if (!(after > before)) problems.push(`wiki: the last contents entry did not move the screen (${before} → ${after})`);
      });
      // The wiki's own "Back to the contents" buttons also hold the word: the Back of its action strip, by place.
      await page.click('.menu-wiki nav.actions button');
      await page.waitForSelector('.menu-main');
      await page.evaluate(() => window.__app.newRun(5));
      await page.evaluate(() => window.__app.pause());
      await examine('pause');
      await press('STATS');
      await examine('stats');
      await press('BACK');
      await press('SETTINGS');
      await page.click('.menus [role="radio"]:has-text("Yes")');
      await examine('settings-pause');
      await press('BACK');
      await press('CHEATS');
      await examine('cheats');
      await press('+ GET');
      await examine('cheat-guns');
      // The swap question (beta 1.0, Z3): the M4A1 fills the empty heavy slot, then the shotgun asks to take its place.
      await page.click('.gun-tile[data-gun="rifle"]');
      await page.waitForTimeout(150);
      await page.click('.gun-tile[data-gun="shotgun"]');
      await page.waitForSelector('.menu-cheat-swap [data-key="swap:no"]');
      await examine('cheat-swap');
      await page.click('[data-key="swap:no"]');
      await page.waitForSelector('.menu-cheat-guns');
      await press('BACK');
      // The Attachments cheat list (beta 1.1).
      await page.click('.cheat-attachments-open');
      await page.waitForSelector('.menu-cheat-attachments');
      await examine('cheat-attachments');
      await press('BACK');
      // The Loot cheat list, behind the Game group.
      await page.click('[data-key="cheat-group:game"]');
      await page.click('.cheat-loot-open');
      await page.waitForSelector('.menu-cheat-loot');
      await examine('cheat-loot');
      await press('BACK');
      await press('BACK');
      await page.evaluate(() => {
        window.__app.run.cheatLevel(1);
        window.__app.resume();
      });
      await page.waitForFunction(() => window.__app.screen === 'levelup', null, { timeout: 5000 });
      await examine('levelup', '.levelup.screen');
      // The same question on the cards: a shotgun card for the M4A1's slot, tapped once the cards take taps.
      await page.evaluate(() => {
        const app = window.__app;
        app.run.choices = [{ kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' }, ...app.run.choices.slice(1)];
        app.systems.find((sys) => sys && sys.levelUp && sys.menus).onScreen('levelup');
      });
      await page.waitForTimeout(450);
      await page.click('.levelup button.card >> nth=0');
      await page.waitForSelector('.levelup .swap-confirm:not([hidden]) [data-key="swap:yes"]');
      await examine('levelup-swap', '.levelup.screen');
      await page.evaluate(() => {
        const app = window.__app;
        app.chooseCard(0);
      });
      await page.waitForTimeout(100);
      await page.evaluate(() => {
        const app = window.__app;
        // Whatever else the levels left to answer.
        while (app.screen === 'levelup') app.chooseCard(0);
        app.openMap();
      });
      await page.waitForFunction(() => window.__app.screen === 'map', null, { timeout: 5000 });
      await examine('city-map', '.city-map.screen');
      await page.click('.city-map-close');
      await page.evaluate(() => {
        const app = window.__app;
        app.run.invulnerable = false;
        app.run.player.hp = 0;
      });
      await page.waitForFunction(() => window.__app.screen === 'result', null, { timeout: 5000 });
      await examine('result');
      // A run left unfinished: the menu's way back into it, the career's numbers, and the question before a new run.
      await page.evaluate(() => {
        window.__app.newRun(6);
        window.__app.pause();
        window.__app.toMenu();
      });
      await page.waitForSelector('.menu-main .continue');
      await examine('main-continue');
      await press('CAREER');
      await page.click('[data-key="career:stats"]');
      await page.waitForSelector('.menu-totals');
      await examine('statistics');
      await press('RESET STATISTICS');
      await examine('statistics-reset');
      await press('KEEP THEM');
      await press('BACK');
      await page.click('.slot-button');
      await examine('saves-run');
      await press('BACK');
      await press('PLAY');
      await page.click('[data-mode="main"]');
      await page.click('.menu-characters .btn.primary');
      await page.click('.map-card');
      await page.waitForSelector('.menu-replace');
      await examine('replace');
    } catch (e) {
      // Where it stopped, what the click waited for, and how fast the page draws: one line alone never told why.
      const pace = await Promise.race([frameInterval(page, 3).then((ms) => `${Math.round(ms)} ms a frame`), new Promise((r) => setTimeout(() => r('no 3 frames in 15 s'), 15000))]).catch(() => 'page gone');
      problems.push(`flow stopped after ${seen.at(-1)} (${pace}): ${String(e.message ?? e).replace(/\s+/g, ' ').slice(0, 900)}`);
    }
    check(
      `layout (${engine}, ${label}): every screen starts in reach, fits, takes taps and scrolls to its end`,
      problems.length === 0 && seen.length === LAYOUT_SCREENS,
      problems.length ? problems.slice(0, 4).join(' | ') : `${seen.length} screens`,
    );
    check(`layout (${engine}, ${label}): no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
}

/**
 * The cheats (V3) end to end on a desktop: off by default with no way in; Yes
 * in the settings brings the pause menu's Cheats button; the panel's + and −
 * change the run (damage, the rifle, god mode, the endless magazine, a level);
 * No takes every cheat out of force and the button away.
 */
async function cheats(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}?debug&seed=9`);
  await page.waitForSelector('#app[data-ready="1"]');
  const pauseButtons = () => page.$$eval('.menus nav.actions button', (els) => els.map((e) => e.textContent));
  const run = (fn) => page.evaluate(fn);

  await page.click('.menus .btn.primary');
  await page.click('.menu-modes [data-mode="main"]');
  await page.click('.menu-characters .btn.primary');
  await page.click('.menus .map-card');
  await page.waitForFunction(() => window.__app.screen === 'playing');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const offButtons = await pauseButtons();
  check('cheats: off by default, the pause menu has no Cheats button', !offButtons.includes('CHEATS'), offButtons.join(' | '));

  await page.click('.menus button:has-text("SETTINGS")');
  const lastRow = await page.$$eval('.settings .row-label', (els) => els.at(-1)?.textContent);
  await page.click('.menus [role="radio"]:has-text("Yes")');
  await page.click(BACK);
  await page.waitForTimeout(150);
  const onButtons = await pauseButtons();
  check(
    'cheats: the settings end with Cheats Yes/No; Yes brings the Cheats button to the pause menu',
    lastRow === 'Cheats' && onButtons.join('|') === 'RESUME|STATS|SETTINGS|CHEATS|WIKI|SAVE AND QUIT',
    `last row "${lastRow}"; ${onButtons.join(' | ')}`,
  );

  await page.click('.menus button:has-text("CHEATS")');
  const base = await run(() => window.__app.run.player.stats.damage);
  await page.click('[data-cheat="damage"] .step-btn.up');
  await page.click('[data-cheat="damage"] .step-btn.up');
  const up = await run(() => ({ pct: window.__app.run.cheats.damagePct, dmg: window.__app.run.player.stats.damage }));
  const upText = await page.textContent('[data-cheat="damage"] .step-value');
  await page.click('[data-cheat="damage"] .step-btn.down');
  await page.click('[data-cheat="damage"] .step-btn.down');
  await page.click('[data-cheat="damage"] .step-btn.down');
  const down = await run(() => window.__app.run.cheats.damagePct);
  const downText = await page.textContent('[data-cheat="damage"] .step-value');
  await page.click('[data-cheat="damage"] .step-btn.up');
  check(
    'cheats: damage + adds 50% a press, − takes it back and below zero',
    up.pct === 1 && Math.abs(up.dmg - base * 2) < 1e-9 && upText === '+100%' && down === -0.5 && downText === '\u221250%',
    `+2: ${up.pct} ("${upText}"), damage ${base} → ${up.dmg}; −3: ${down} ("${downText}")`,
  );

  // Holding a + keeps adding (Y3): the first step comes HOLD_REPEAT.delaySec (0.4 s) after the press, then 8 a
  // second, and none after the release. The press's and each step's time is taken in the page, so the check
  // reads the pacing itself: on the CI machine, which draws the game in software, a long frame can hold a timer back,
  // and a fixed wall-clock window would count the machine's speed instead of the button's behaviour.
  const held0 = await run(() => window.__app.run.cheats.damagePct);
  await run(() => {
    const out = document.querySelector('[data-cheat="damage"] .step-value');
    window.__holdTimes = [];
    window.addEventListener('pointerdown', () => (window.__holdFrom = performance.now()), { capture: true, once: true });
    window.__holdObserver = new MutationObserver(() => window.__holdTimes.push(performance.now()));
    window.__holdObserver.observe(out, { childList: true, characterData: true, subtree: true });
  });
  await page.hover('[data-cheat="damage"] .step-btn.up');
  await page.mouse.down();
  const repeated = await until(page, () => window.__holdTimes.length >= 6, null, 15000);
  await page.mouse.up();
  const releasedAt = await run(() => window.__holdTimes.length);
  await page.waitForTimeout(600);
  const hold = await run(() => {
    window.__holdObserver.disconnect();
    const t = window.__holdTimes;
    return { count: t.length, gaps: t.map((v, i) => Math.round(v - (t[i - 1] ?? window.__holdFrom))) };
  });
  const held = await run(() => window.__app.run.cheats.damagePct);
  const steps = Math.round((held - held0) / 0.5);
  // Back to where it was, so the play below is the same as before (a bigger damage kills, and levels, faster).
  for (let i = 0; i < steps; i++) await page.click('[data-cheat="damage"] .step-btn.down');
  const restored = await run(() => window.__app.run.cheats.damagePct);
  // A step comes with the first frame at or after its time, so one gap may fall short of the schedule by the frame the
  // step before it came late; from the press on, no step comes early. The schedule is the game's own (HOLD_REPEAT in
  // balance.ts, nextDelayMs in hold-repeat.ts): 0.4 s before the first step, then 8 a second, then 16 a second once
  // 1.5 s have gone by.
  const HOLD = { delaySec: 0.4, rate: 8, fastAfterSec: 1.5, fastRate: 16 };
  let scheduled = 0;
  const expected = hold.gaps.map(() => {
    const d = scheduled <= 0 ? HOLD.delaySec * 1000 : scheduled >= HOLD.fastAfterSec * 1000 ? 1000 / HOLD.fastRate : 1000 / HOLD.rate;
    scheduled += d;
    return d;
  });
  const sum = (list, n) => list.slice(0, n + 1).reduce((a, b) => a + b, 0);
  const paced = hold.gaps.length > 0 && hold.gaps.every((_, i) => sum(hold.gaps, i) >= sum(expected, i) - 10);
  check(
    'cheats: holding + keeps adding, a step at a time (0.9v)',
    repeated && paced && hold.count === releasedAt && steps === hold.count && Math.abs(restored - held0) < 1e-9,
    `${steps} steps, gaps ${hold.gaps.join('/')} ms (at least ${expected.map((e) => Math.round(e)).join('/')}); ${hold.count - releasedAt} after the release; back to ${restored}`,
  );

  // The groups open and close (Y4): the Game group's speed, a zombie's stat, the Runners' stealth.
  const gameHead = '[data-key="cheat-group:game"]';
  const closed = await page.getAttribute(gameHead, 'aria-expanded');
  await page.click(gameHead);
  const opened = await page.getAttribute(gameHead, 'aria-expanded');
  await page.click('[data-key="cheat-speed:2"]');
  const speed = await run(() => window.__app.run.cheats.gameSpeed);
  await page.click('[data-key="cheat-speed:1"]');
  await page.click('[data-key="cheat-group:zombies"]');
  await page.click('[data-key="cheat-group:zombie:walker"]');
  await page.click('[data-cheat="walker:hp"] .step-btn.up');
  await page.click('[data-key="cheat-group:zombie:runner"]');
  await page.click('[data-cheat="runner:stealth"] [role="switch"]');
  const zombies = await run(() => ({ hp: window.__app.run.cheats.enemies.walker.hp, stealth: window.__app.run.cheats.runnerStealth }));
  await page.click('[data-cheat="runner:stealth"] [role="switch"]');
  await page.click('[data-cheat="walker:hp"] .step-btn.down');
  check(
    'cheats: the Game and Zombies groups open; game speed 2×, a walker’s health and the Runners’ stealth take effect (0.9v)',
    closed === 'false' && opened === 'true' && speed === 2 && Math.abs(zombies.hp - 0.25) < 1e-9 && zombies.stealth === true,
    `game ${closed}→${opened}, speed ${speed}, walker health ${zombies.hp}, stealth ${zombies.stealth}`,
  );

  // The Guns row opens the list of guns (W2): the pistol is owned and faded, the M4A1 is got at level 1 (the heavy slot
  // is empty, so no swap question); the combat shotgun (beta 1.0) and the four guns of beta 1.2 are listed to get.
  await page.click('[data-cheat="guns"] button');
  const tiles = await page.$$eval('.gun-tile', (els) =>
    els.map((e) => ({ gun: e.dataset.gun, disabled: e.disabled, state: e.querySelector('.gun-tile-state')?.textContent })),
  );
  await page.click('.gun-tile[data-gun="rifle"]');
  const got = await run(() => ({ level: window.__app.run.player.levels.rifle, weapon: window.__app.run.player.weapon }));
  const rifleTile = await page.$eval('.gun-tile[data-gun="rifle"]', (e) => ({ disabled: e.disabled, state: e.querySelector('.gun-tile-state')?.textContent }));
  check(
    'cheats: the Guns list gets the M4A1 at level 1; an owned gun is faded, marked Owned and takes no tap',
    JSON.stringify(tiles) ===
      JSON.stringify([
        { gun: 'pistol', disabled: true, state: 'Owned' },
        { gun: 'rifle', disabled: false, state: 'Get' },
        { gun: 'shotgun', disabled: false, state: 'Get' },
        { gun: 'sniper', disabled: false, state: 'Get' },
        { gun: 'minigun', disabled: false, state: 'Get' },
        { gun: 'rocket', disabled: false, state: 'Get' },
        { gun: 'flamethrower', disabled: false, state: 'Get' },
      ]) &&
      got.level === 1 &&
      got.weapon === 'rifle' &&
      rifleTile.disabled &&
      rifleTile.state === 'Owned',
    `${JSON.stringify(tiles)} → rifle level ${got.level}, in hands ${got.weapon}, tile ${JSON.stringify(rifleTile)}`,
  );
  await page.click(BACK);
  await page.waitForTimeout(150);
  await page.click('[data-cheat="godMode"] [role="switch"]');
  await page.click('[data-cheat="infiniteAmmo"] [role="switch"]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  // The count is read as the walkers appear: read in a later call, a first shot in between would not count.
  const shots0 = await run(() => {
    const r = window.__app.run;
    for (let i = 0; i < 6; i++) r.spawnEnemy('walker', r.player.x + 1.5 + i * 0.4, r.player.z + 0.5);
    return r.tally.shotsFired;
  });
  await page.waitForTimeout(4000);
  const play = await run(() => {
    const r = window.__app.run;
    return {
      weapon: r.player.weapon,
      ammo: r.player.ammo,
      mag: r.player.stats.magazine,
      reloadLeft: r.player.reloadLeft,
      shots: r.tally.shotsFired,
      hp: r.player.hp,
      maxHp: r.player.maxHp,
      counter: document.querySelector('.ammo .ammo-num')?.textContent,
    };
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cheats-rifle-in-play.png` });
  check(
    'cheats: the rifle comes to the hands; with the endless magazine it never reloads; god mode keeps the health full',
    play.weapon === 'rifle' && play.ammo === play.mag && play.reloadLeft === 0 && play.shots > shots0 && play.hp === play.maxHp,
    `${play.weapon}, counter "${play.counter}", ${play.shots - shots0} shots, health ${play.hp}/${play.maxHp}`,
  );

  // The walkers killed above may have earned a level: pick its cards before pausing.
  await pausePlay(page);
  await page.click('.menus button:has-text("CHEATS")');
  const lv0 = await run(() => window.__app.run.player.xp.level);
  await page.click('[data-cheat="level"] .step-btn.up');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const lv = await run(() => ({ level: window.__app.run.player.xp.level, screen: window.__app.screen }));
  check(
    'cheats: the level + earns a level, and its cards come when play goes on',
    lv.level === lv0 + 1 && lv.screen === 'levelup',
    `level ${lv0} → ${lv.level}, screen ${lv.screen}`,
  );
  await page.waitForTimeout(400);
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(300);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.click('.menus button:has-text("SETTINGS")');
  await page.click('.menus [role="radio"]:has-text("No")');
  await page.click(BACK);
  await page.waitForTimeout(150);
  const after = await pauseButtons();
  const reset = await run(() => {
    const r = window.__app.run;
    return { cheats: { ...r.cheats }, god: r.invulnerable, weapon: r.player.weapon };
  });
  check(
    'cheats: No takes every cheat out of force and the Cheats button away; guns and levels stay',
    !after.includes('CHEATS') &&
      reset.cheats.damagePct === 0 &&
      !reset.cheats.infiniteAmmo &&
      !reset.god &&
      reset.weapon === 'rifle',
    `${after.join(' | ')}; ${JSON.stringify(reset)}`,
  );
  const kept = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('son-nobet.settings.v1') ?? '{}');
    return s.cheats;
  });
  check('cheats: the setting is kept in storage', kept === false, `stored ${kept}`);
  check('cheats: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * Light taps on the cheat panel's + and − with real touch events, on a phone:
 * each is exactly one step. Eren: "çok hafif başlangıç dokunuşunu yaptığında
 * bile 2, 3 veya dört adımlık ilerleme veya gerileme yapıyor". Tried with the
 * game drawing behind the panel and with it stopped, each on a slowed processor
 * too: only a page with little to do, as a fast phone has it, runs a timer
 * between a tap's release and its click, which used to make two steps of a tap.
 * Then a finger held still repeats, one that slides off the button stops it,
 * and one that starts a scroll on the button changes nothing.
 */
async function cheatTaps(browser) {
  const errors = [];
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}?debug&seed=9`);
  await page.waitForSelector('#app[data-ready="1"]');
  await page.evaluate(() => {
    window.__app.settings.update({ cheats: true });
    window.__app.newRun(9);
  });
  await page.waitForFunction(() => window.__app.screen === 'playing' && window.__app.run.time > 0);
  await page.tap('.pause-btn');
  await page.tap('.menus button:has-text("CHEATS")');
  await page.waitForSelector('.menu-cheats');
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y, id: 1 }] : [] });
  const centre = (dir) =>
    page.$eval(`[data-cheat="damage"] .step-btn.${dir}`, (b) => {
      const r = b.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    });
  /** The damage cheat in steps of 50%. */
  const value = () => page.evaluate(() => Math.round(window.__app.run.cheats.damagePct / 0.5));
  /**
   * The same once the page has answered what was sent to it (a timer waits behind input). No frame is asked for:
   * with the game stopped the page must draw nothing, or the browser keeps timers back until the click has gone by.
   */
  const settled = async () => {
    await page.waitForTimeout(200);
    await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
    return value();
  };

  await page.$eval('[data-cheat="damage"]', (row) => row.scrollIntoView({ block: 'center' }));
  const at = { up: await centre('up'), down: await centre('down') };
  const wrong = [];
  let taps = 0;
  for (const drawing of [true, false]) {
    if (!drawing) await page.evaluate(() => window.__app.stop());
    for (const rate of [1, 6]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      let before = await settled();
      for (const dir of ['up', 'down']) {
        for (const ms of [30, 60, 120, 200]) {
          // The release is sent on time, not when the page has answered the press: a finger does not wait for it.
          const press = touch('touchStart', at[dir]);
          await page.waitForTimeout(ms);
          await Promise.all([press, touch('touchEnd')]);
          const after = await settled();
          taps++;
          if (after - before !== (dir === 'up' ? 1 : -1)) wrong.push(`${dir}, ${ms} ms, cpu ${rate}x, ${drawing ? 'drawing' : 'free'}: ${after - before}`);
          before = after;
        }
      }
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  await page.evaluate(() => window.__app.start());
  check('cheat taps: a light tap is exactly one step, on a slowed page and on a free one', wrong.length === 0, `${wrong.length} of ${taps} taps wrong${wrong.map((w) => ` | ${w}`).join('')}`);

  /** Holds + until it has stepped three times. */
  const holdUp = async () => {
    const from = await value();
    await touch('touchStart', at.up);
    return until(page, (v) => Math.round(window.__app.run.cheats.damagePct / 0.5) >= v, from + 3, 15000);
  };
  const held = await holdUp();
  await touch('touchEnd');
  const letGo = await settled();
  await page.waitForTimeout(600);
  const later = await value();
  check('cheat taps: a finger held still keeps stepping, and nothing comes after it lets go', held && letGo === later, `${letGo} at the release, ${later} after it`);

  const heldAgain = await holdUp();
  await touch('touchMove', { x: at.up.x - 30, y: at.up.y });
  await touch('touchMove', { x: at.up.x - 60, y: at.up.y });
  const off = await settled();
  await page.waitForTimeout(600);
  const stillOff = await value();
  await touch('touchEnd');
  const afterOff = await settled();
  check('cheat taps: sliding off the button ends the hold', heldAgain && off === stillOff && stillOff === afterOff, `${off} as it left, ${stillOff} later, ${afterOff} after the release`);

  // A real finger moves on whatever the page is doing: the moves are sent on time, not each when the last is answered.
  // Waiting for the answers, a slow machine held the finger still on the button longer than a hold takes.
  const scrolls = [];
  for (const rate of [1, 6]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.$eval('[data-cheat="damage"]', (row) => row.scrollIntoView({ block: 'center' }));
    const before = await settled();
    const from = await centre('up');
    const top = () => page.$eval('.menu-cheats', (m) => Math.round(m.scrollTop));
    const top0 = await top();
    const sent = [touch('touchStart', from)];
    for (let i = 1; i <= 10; i++) {
      await page.waitForTimeout(16);
      sent.push(touch('touchMove', { x: from.x, y: from.y - i * 12 }));
    }
    sent.push(touch('touchEnd'));
    await Promise.all(sent);
    scrolls.push({ rate, px: (await until(page, (y) => document.querySelector('.menu-cheats').scrollTop > y, top0)) ? (await top()) - top0 : 0, steps: (await settled()) - before });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  check('cheat taps: a scroll that starts on a button changes nothing, on a slowed page too', scrolls.every((r) => r.px > 0 && r.steps === 0), JSON.stringify(scrolls));

  check('cheat taps: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * The guns of beta 1.0 in a real browser (Chromium, and WebKit on an iPad as
 * Eren plays): the military drum gives the M4A1 100 rounds; the Guns cheat
 * asks before the combat shotgun takes the M4A1's slot (No keeps it, Yes
 * swaps); the shotgun then fires in play, reloads shell by shell with the
 * count showing as the shells go in; the stats show its pellets and the turn
 * speed, and the drum rests while the M4A1 is gone. No console errors (the
 * new models and sounds build and draw).
 */
async function guns(browser, engine) {
  const errors = [];
  const device = engine === 'webkit' ? devices['iPad Pro 11 landscape'] : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...device });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  const run = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${BASE}?debug&seed=7`);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 30000 });
  await watchFrames(page);
  await run(() => {
    const app = window.__app;
    app.settings.update({ cheats: true });
    app.newRun(7);
  });
  await until(page, () => window.__app.screen === 'playing');
  await settled(page, `guns (${engine})`);

  // The military drum (Z4): the M4A1 at level 1, then the legendary attachment.
  const drum = await run(() => {
    const r = window.__app.run;
    r.cheatGun('rifle');
    r.applyUpgrade({ kind: 'attachment', id: 'militaryDrum' });
    return { mag: r.player.stats.magazine, ammo: r.player.ammo };
  });
  // The first long gun brings its model and pictures to the graphics card: seconds, in software.
  await settled(page, `guns (${engine}), the M4A1 in hand`);
  // Play goes on meanwhile and the soldier may have fired: the counter shows what is left of the 100.
  const drumShown = await until(page, () => document.querySelector('.ammo .ammo-num')?.textContent === `${window.__app.run.player.ammo}/100`, null, 30000);
  drum.counter = await page.textContent('.ammo .ammo-num');
  console.log(`info guns (${engine}): frames, ms (pictures copied + waiting)/blocks: ${await run(() => `${window.__frames.slice(0, 24).join(' ')} … ${window.__frames.slice(-12).join(' ')}; ${window.__app.quality.level}`)}`);
  check(`guns (${engine}): the military drum gives the M4A1 100 rounds, on the counter too`, drumShown && drum.mag === 100 && drum.ammo === 100, JSON.stringify(drum));

  // The Guns cheat asks before the shotgun takes the M4A1's slot (Z3).
  await run(() => window.__app.pause());
  await until(page, () => window.__app.screen === 'paused');
  await page.click('.menus button:has-text("CHEATS")');
  const sounds = await soundsReady(page);
  check(`guns (${engine}): the first touch brings in every recorded sound`, sounds.ok, sounds.detail);
  await page.click('[data-cheat="guns"] button');
  await page.click('.gun-tile[data-gun="shotgun"]');
  const asked = await until(page, () => !!document.querySelector('.menu-cheat-swap [data-key="swap:yes"]'));
  const question = await run(() => ({
    text: document.querySelector('.menu-cheat-swap .swap-question')?.textContent,
    rows: [...document.querySelectorAll('.menu-cheat-swap .swap-table tbody tr')].map((tr) => `${tr.dataset.row}:${tr.dataset.trend}`),
  }));
  await page.click('[data-key="swap:no"]');
  const kept = await run(() => ({ rifle: window.__app.run.player.levels.rifle, shotgun: window.__app.run.player.levels.shotgun }));
  await page.click('.gun-tile[data-gun="shotgun"]');
  await page.click('[data-key="swap:yes"]');
  const swapped = await run(() => {
    const p = window.__app.run.player;
    return { rifle: p.levels.rifle, shotgun: p.levels.shotgun, weapon: p.weapon, ammo: p.ammo, mag: p.stats.magazine };
  });
  check(
    `guns (${engine}): the Guns cheat asks before the shotgun takes the M4A1's slot, with the comparison; No keeps it, Yes swaps`,
    asked &&
      question.text === 'Take the Combat Shotgun and throw away the Assault Rifle?' &&
      question.rows.join(',') === 'damagePerShot:up,pellets:up,fireRate:down,magazine:down,range:down,turnSpeed:up,moveSpeed:up' &&
      kept.rifle === 1 && kept.shotgun === 0 &&
      swapped.rifle === 0 && swapped.shotgun === 1 && swapped.weapon === 'shotgun' && swapped.ammo === 8 && swapped.mag === 8,
    `${JSON.stringify(question)}; after No ${JSON.stringify(kept)}; after Yes ${JSON.stringify(swapped)}`,
  );

  // The stats: pellets, the shell load time and the turn speed; the drum rests while the M4A1 is gone (Q2).
  await page.click(BACK);
  await page.click(BACK);
  await page.click('.menus button:has-text("STATS")');
  const stats = await run(() => ({
    keys: [...document.querySelectorAll('.menu-stats [data-stat]')].map((e) => e.dataset.stat),
    drumResting: document.querySelector('.menu-stats [data-attachment="militaryDrum"]')?.classList.contains('resting'),
  }));
  check(
    `guns (${engine}): the stats list the pellets, the shell load time and the turn speed, and the drum resting`,
    stats.keys.includes('pellets') && stats.keys.includes('shellTime') && stats.keys.includes('turnSpeed') && !stats.keys.includes('reloadTime') && stats.drumResting === true,
    JSON.stringify(stats),
  );

  // Eren's screen recording (A7): picking another gun in the list sent the screen back to the top and left the
  // phone's picker beside a list that was no longer there. Now the screen stays where it was scrolled to and the
  // list is the same element, with only the values changed. Scrolled the way a player does (scrollToEnd), the
  // gun picked with the real select (selectOption does not scroll the page).
  await scrollToEnd(page, null, '.menu-stats', engine === 'webkit');
  const beforePick = await run(() => {
    const sc = document.querySelector('.menu-stats');
    const sel = document.querySelector('.menu-stats .gun-select');
    if (sel) sel.dataset.e2eMark = 'kept';
    return { top: Math.round(sc?.scrollTop ?? -1), max: sc ? sc.scrollHeight - sc.clientHeight : -1, gun: sel?.value };
  });
  await page.selectOption('.menu-stats .gun-select', 'pistol');
  await page.waitForTimeout(300);
  const afterPick = await run(() => {
    const sc = document.querySelector('.menu-stats');
    const sel = document.querySelector('.menu-stats .gun-select');
    return {
      top: Math.round(sc?.scrollTop ?? -1),
      max: sc ? sc.scrollHeight - sc.clientHeight : -1,
      kept: sel?.dataset.e2eMark === 'kept',
      gun: sel?.value,
      keys: [...document.querySelectorAll('.menu-stats [data-stat]')].map((e) => e.dataset.stat),
    };
  });
  check(
    `guns (${engine}): picking another gun in the stats keeps the screen where it was and the same list (A7)`,
    beforePick.gun === 'shotgun' &&
      afterPick.gun === 'pistol' &&
      afterPick.kept &&
      // Where it was: the same scroll, unless the pistol's shorter list (no pellet row) leaves less to scroll, when the
      // browser keeps it at the new end. Never back at the top (the bug in the recording).
      afterPick.top > 0 &&
      Math.abs(afterPick.top - Math.min(beforePick.top, afterPick.max)) <= 1 &&
      !afterPick.keys.includes('pellets') &&
      afterPick.keys.includes('reloadTime'),
    `before ${JSON.stringify(beforePick)}; after ${JSON.stringify(afterPick)}`,
  );
  await page.click(BACK);
  await page.click('.menus button:has-text("RESUME")');
  await until(page, () => window.__app.screen === 'playing');

  // In play: walkers ahead; one shell left, so the first shot empties the tube and the shells go back in one by one,
  // the count showing as soon as one is in.
  // The shot count is read as the walkers appear: read in a later call, that one shot could already be in it.
  const shots0 = await run(() => {
    const r = window.__app.run;
    r.player.ammo = 1;
    r.player.rounds.shotgun = 1;
    for (let i = 0; i < 5; i++) r.spawnEnemy('walker', r.player.x + (i - 2) * 0.8, r.player.z - 4.5);
    return r.tally.shotsFired;
  });
  const loadingSeen = await until(page, () => {
    const a = document.querySelector('.ammo');
    return a?.classList.contains('reloading') && /^LOADING$/.test(a.querySelector('.ammo-num')?.textContent ?? '');
  }, null, 8000);
  const countWhileLoading = await until(page, () => {
    const a = document.querySelector('.ammo');
    return a?.classList.contains('reloading') && /^[1-7]\/8$/.test(a.querySelector('.ammo-num')?.textContent ?? '');
  }, null, 8000);
  const after = await run(() => ({ shots: window.__app.run.tally.shotsFired, dealt: window.__app.run.tally.damageDealt, hits: window.__app.run.tally.hits }));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/guns-${engine}-shotgun-in-play.png` });
  check(
    `guns (${engine}): the shotgun fires in play and reloads shell by shell, the count showing as the shells go in`,
    after.shots > shots0 && loadingSeen && countWhileLoading,
    `${after.shots - shots0} shots, ${after.hits} hits, ${Math.round(after.dealt)} damage; LOADING ${loadingSeen}, count while loading ${countWhileLoading}`,
  );

  // The Attachments cheat (beta 1.1): the Speedloader halves the shotgun's shell time and its tile turns to owned;
  // the Revive brings the soldier back at zero health with 50 health and its shield.
  await run(() => window.__app.pause());
  await until(page, () => window.__app.screen === 'paused');
  await page.click('.menus button:has-text("CHEATS")');
  await page.click('.cheat-attachments-open');
  await page.waitForSelector('.menu-cheat-attachments');
  const shell0 = await run(() => window.__app.run.player.stats.reloadSec);
  await page.click('.attachment-tile[data-attachment="speedloader"]');
  await page.click('.attachment-tile[data-attachment="revive"]');
  await page.waitForTimeout(150);
  const fitted = await run(() => ({
    speedloader: window.__app.run.player.attachments.speedloader,
    revive: window.__app.run.player.attachments.revive,
    shell: window.__app.run.player.stats.reloadSec,
    tiles: [...document.querySelectorAll('.attachment-tile')].map((e) => `${e.dataset.attachment}:${e.classList.contains('owned') ? 'owned' : e.classList.contains('locked') ? 'locked' : 'get'}`),
  }));
  await page.click(BACK);
  await page.click(BACK);
  await page.click('.menus button:has-text("RESUME")');
  await until(page, () => window.__app.screen === 'playing');
  // One health left and a ring of walkers close by: the shotgun kills one a shot, so another strikes first
  // (a dodge only delays it). god mode was never switched on in this run; invulnerable stays false.
  await run(() => {
    const r = window.__app.run;
    r.invulnerable = false;
    r.player.iframes = 0;
    r.player.hp = 1;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      r.spawnEnemy('walker', r.player.x + Math.cos(a) * 0.8, r.player.z + Math.sin(a) * 0.8);
    }
  });
  const revived = await until(page, () => window.__app.run.player.reviveUsed === true, null, 10000);
  const afterRevive = await run(() => ({
    screen: window.__app.screen,
    hp: window.__app.run.player.hp,
    shield: window.__app.run.player.reviveShield,
    banner: document.querySelector('.banner')?.textContent ?? '',
  }));
  check(
    `guns (${engine}): the Attachments cheat fits the Speedloader (half the shell time) and the Revive, which brings the soldier back once`,
    fitted.speedloader === true &&
      fitted.revive === true &&
      Math.abs(fitted.shell - shell0 * 0.5) < 1e-9 &&
      fitted.tiles.includes('speedloader:owned') &&
      fitted.tiles.includes('revive:owned') &&
      revived &&
      afterRevive.screen === 'playing' &&
      afterRevive.hp > 0 &&
      afterRevive.banner.includes('REVIVED'),
    `shell ${shell0} → ${fitted.shell}; ${fitted.tiles.join(', ')}; revived ${revived} ${JSON.stringify(afterRevive)}`,
  );
  check(`guns (${engine}): no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * The guns of beta 1.2 in a real browser (Chromium, and WebKit on an iPad as
 * Eren plays): the Guns cheat lists all seven guns; each of the four new heavy
 * guns is got from it, the swap question asked when the heavy slot is taken;
 * the stats show each gun's own rows; and each fires in play at walkers ahead
 * and hurts them: the sniper's round goes through more than one, the rocket
 * bursts among several and its Napalm leaves fire, the flamethrower's flames
 * set them burning and its counter reads in litres. No console errors (the
 * models, the hose, the rockets and the flames build and draw).
 */
async function arsenal(browser, engine) {
  const errors = [];
  const device = engine === 'webkit' ? devices['iPad Pro 11 landscape'] : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...device });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  const run = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${BASE}?debug&seed=11`);
  await page.waitForSelector('#app[data-ready="1"]', { timeout: 30000 });
  await run(() => {
    const app = window.__app;
    app.settings.update({ cheats: true });
    app.newRun(11);
  });
  await until(page, () => window.__app.screen === 'playing');
  await run(() => {
    window.__app.run.invulnerable = true;
  });

  /** Opens the Guns list from play. */
  const openGuns = async () => {
    await run(() => window.__app.pause());
    await until(page, () => window.__app.screen === 'paused');
    await page.click('.menus button:has-text("CHEATS")');
    await page.click('[data-cheat="guns"] button');
    await page.waitForSelector('.gun-tile');
  };
  /** Back from the Guns list (or the stats) to the pause menu, then on to play. */
  const resume = async (backs) => {
    for (let i = 0; i < backs; i++) await page.click(BACK);
    await page.click('.menus button:has-text("RESUME")');
    await until(page, () => window.__app.screen === 'playing');
  };

  await openGuns();
  const tiles = await page.$$eval('.gun-tile', (els) => els.map((e) => `${e.dataset.gun}:${e.disabled ? 'owned' : 'get'}`));
  check(
    `arsenal (${engine}): the Guns cheat lists all seven guns, the pistol owned`,
    tiles.join(',') === 'pistol:owned,rifle:get,shotgun:get,sniper:get,minigun:get,rocket:get,flamethrower:get',
    tiles.join(','),
  );

  const OWN_ROWS = {
    sniper: { has: ['pierce', 'magazine', 'reloadTime'], not: ['blastRadius', 'tank'] },
    minigun: { has: ['magazine', 'reloadTime'], not: ['pierce', 'blastRadius', 'tank'] },
    rocket: { has: ['blastRadius', 'magazine'], not: ['pierce', 'tank'] },
    flamethrower: { has: ['tank', 'burn', 'refuelTime'], not: ['magazine', 'reloadTime', 'pierce'] },
  };
  let first = true;
  for (const gun of ['sniper', 'minigun', 'rocket', 'flamethrower']) {
    if (!first) await openGuns();
    const before = await run(() => ['sniper', 'minigun', 'rocket', 'flamethrower', 'rifle', 'shotgun'].find((g) => window.__app.run.player.levels[g] > 0) ?? null);
    await page.click(`.gun-tile[data-gun="${gun}"]`);
    let asked = false;
    if (before) {
      asked = await until(page, () => !!document.querySelector('.menu-cheat-swap [data-key="swap:yes"]'));
      await page.click('[data-key="swap:yes"]');
    }
    const got = await run((g) => {
      const p = window.__app.run.player;
      return { level: p.levels[g], weapon: p.weapon, ammo: p.ammo, mag: p.stats.magazine };
    }, gun);
    check(
      `arsenal (${engine}): the ${gun} is got at level 1 into the hands${before ? `, after the question to throw away the ${before}` : ''}`,
      got.level === 1 && got.weapon === gun && got.ammo === got.mag && (before === null || asked),
      `${JSON.stringify(got)}${before ? `, asked ${asked}` : ''}`,
    );
    first = false;
    // The stats: the gun's own rows.
    await page.click(BACK);
    await page.click(BACK);
    await page.click('.menus button:has-text("STATS")');
    await page.waitForSelector('.menu-stats [data-stat]');
    const keys = await page.$$eval('.menu-stats [data-stat]', (els) => els.map((e) => e.dataset.stat));
    const want = OWN_ROWS[gun];
    check(
      `arsenal (${engine}): the stats show the ${gun}'s own rows`,
      want.has.every((k) => keys.includes(k)) && want.not.every((k) => !keys.includes(k)),
      keys.join(','),
    );
    if (gun === 'rocket') {
      // The Napalm Rocket from the Attachments cheat: the rocket's bursts leave fire.
      await page.click(BACK);
      await page.click('.menus button:has-text("CHEATS")');
      await page.click('.cheat-attachments-open');
      await page.waitForSelector('.menu-cheat-attachments');
      await page.click('.attachment-tile[data-attachment="napalm"]');
      await page.waitForTimeout(150);
      await page.click(BACK);
      await resume(1);
    } else {
      await resume(1);
    }

    // Walkers ahead in a file within the gun's reach, the nearest a little under half its range out: one round
    // through the file passes them all. The last gun's rounds, bursts and fire are cleared first, so only this
    // gun can hurt them (a napalm fire left by the rockets would).
    // The shot count is read in the same task as the walkers appear: a gun that fires on the next frame (the
    // sniper's first round can take two of them at once) is counted, not missed.
    const { ids, shots0, time0 } = await run(() => {
      const r = window.__app.run;
      const p = r.player;
      r.enemies.length = 0;
      r.bullets.length = 0;
      r.fires.length = 0;
      const range = p.stats.range;
      const first = Math.min(4, range * 0.45);
      const gap = Math.min(0.9, (range * 0.9 - first) / 3);
      const out = [];
      for (let i = 0; i < 4; i++) {
        const e = r.spawnEnemy('walker', p.x, p.z - first - i * gap, { emerge: 0 });
        e.speed = 0;
        out.push(e.id);
      }
      return { ids: out, shots0: r.tally.shotsFired, time0: r.time };
    });
    // The windows are in game time, not on the clock: the CI machine draws in software and its frames come
    // slower on a busy runner (a 6 s clock window once held two frames' worth of play). A clock cap stops a run
    // that does not advance at all.
    const playedSince = () => run(() => window.__app.run.time);
    const seen = { hurt: 0, burning: 0, fire: false, litres: '', states: new Set() };
    const end = Date.now() + 60000;
    while (Date.now() < end && (await playedSince()) - time0 < 6) {
      const s = await run((list) => {
        const r = window.__app.run;
        const alive = r.enemies.filter((e) => list.includes(e.id));
        return {
          hurt: list.length - alive.filter((e) => e.hp >= e.maxHp).length,
          burning: alive.filter((e) => e.burnLeft > 0).length,
          fire: r.fires.some((f) => f.alive),
          litres: document.querySelector('.ammo .ammo-num')?.textContent ?? '',
          shots: r.tally.shotsFired,
          state: r.state,
        };
      }, ids);
      seen.states.add(s.state);
      seen.hurt = Math.max(seen.hurt, s.hurt);
      seen.burning = Math.max(seen.burning, s.burning);
      seen.fire ||= s.fire;
      if (/L$/.test(s.litres)) seen.litres = s.litres;
      const done =
        s.shots > shots0 &&
        seen.hurt >= 2 &&
        (gun !== 'rocket' || seen.fire) &&
        (gun !== 'flamethrower' || (seen.burning > 0 && seen.litres !== ''));
      if (done) break;
      await page.waitForTimeout(150);
    }
    const shots = (await run(() => window.__app.run.tally.shotsFired)) - shots0;
    // What the run looked like at the end, for a failure's message: whether it kept playing, the gun's load, the walkers' health.
    const after = await run((list) => {
      const r = window.__app.run;
      const p = r.player;
      return {
        ammo: `${p.ammo}/${p.stats.magazine}`,
        walkers: list.map((id) => {
          const e = r.enemies.find((x) => x.id === id);
          return e ? `${Math.round(e.hp)}/${Math.round(e.maxHp)}` : 'gone';
        }),
      };
    }, ids);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/arsenal-${engine}-${gun}.png` });
    const extra = { sniper: '', minigun: '', rocket: ' and its Napalm leaves fire', flamethrower: ', sets them burning and counts its tank in litres' }[gun];
    check(
      `arsenal (${engine}): the ${gun} fires in play and hurts more than one walker of a file${extra}`,
      shots > 0 &&
        seen.hurt >= 2 &&
        (gun !== 'rocket' || seen.fire) &&
        (gun !== 'flamethrower' || (seen.burning > 0 && seen.litres !== '')),
      `${shots} shots, ${seen.hurt} walkers hurt, ${seen.burning} burning, fire ${seen.fire}, counter "${seen.litres}"` +
        `; states ${[...seen.states].join('/')}, load ${after.ammo}, walkers ${after.walkers.join(' ')}`,
    );
    // And it keeps on: the gun goes on firing (reloading or refilling when it must) until the whole file is down,
    // so a gun that stops after its first shot is caught.
    const downBy = Date.now() + 90000;
    let down = null;
    while (Date.now() < downBy && (await playedSince()) - time0 < 18) {
      down = await run((list) => {
        const r = window.__app.run;
        const p = r.player;
        return {
          left: r.enemies.filter((e) => list.includes(e.id) && e.alive).length,
          shots: r.tally.shotsFired,
          state: r.state,
          ammo: `${p.ammo}/${p.stats.magazine}`,
          played: r.time,
        };
      }, ids);
      if (down.left === 0 || down.state !== 'playing') break;
      await page.waitForTimeout(150);
    }
    check(
      `arsenal (${engine}): the ${gun} keeps firing until the whole file is down`,
      down !== null && down.left === 0,
      down
        ? `${down.left} left, ${down.shots - shots0} shots in ${(down.played - time0).toFixed(1)} s of play, state ${down.state}, load ${down.ammo}`
        : 'no reading',
    );
    // In his hands is the model that was loaded before play began: nothing is built for it during the fight.
    const held = await run((g) => {
      const a = window.__gameView.actors;
      return a.soldier.gun.visible && a.soldier.gun.geometry === a.cast.guns.gun(g);
    }, gun);
    check(`arsenal (${engine}): the soldier holds the ${gun}'s own loaded model`, held);
  }
  check(`arsenal (${engine}): no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/** Opens the game with `window.__app` in reach on a page of its own, on its main menu, its characters loaded. */
async function openGame(browser, size, errors) {
  const ctx = await browser.newContext(size);
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(`${BASE}?debug&seed=7`);
  await page.waitForSelector('#app[data-cast="1"]', { timeout: 60000 });
  return { ctx, page };
}

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/**
 * A challenge from the menu to its end: PLAY, its rules read, START, the gun
 * race's next gun and the count under the clock, the rules again from the pause
 * menu, and TRY AGAIN, which starts the same challenge over.
 */
async function challenges(browser) {
  const errors = [];
  const { ctx, page } = await openGame(browser, PHONE, errors);
  await page.tap('.menus .btn.primary');
  await page.tap('.menu-modes [data-mode="challenges"]');
  const listed = await page.evaluate(() => document.querySelectorAll('.challenge-tile').length);
  await page.tap('[data-challenge="gunRace"]');
  const rules = await page.evaluate(() => document.querySelectorAll('.challenge-rules li').length);
  check('challenges: PLAY leads to seven challenges, and one opens with its rules', listed === 7 && rules === 6, `${listed} listed, ${rules} rules`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/challenge-rules.png` });
  await page.tap('.menu-challenge .btn.primary');
  await until(page, () => window.__app.screen === 'playing' && window.__app.run.time > 0.1, null, 15000);
  const began = await page.evaluate(() => ({
    challenge: window.__app.run.challenge,
    banner: document.querySelector('.banner')?.hidden ? null : document.querySelector('.banner')?.textContent,
    race: document.querySelector('.race')?.textContent,
  }));
  check('challenges: START plays it, its name on the banner and the race under the clock', began.challenge === 'gunRace' && began.banner === 'Arms Race' && began.race === 'GUN 1/725 to go', JSON.stringify(began));
  await page.evaluate(() => {
    const run = window.__app.run;
    run.invulnerable = true;
    for (let i = 0; i < 27; i++) {
      const e = run.spawnEnemy('walker', run.player.x + 14, run.player.z + (i % 9));
      run.damageEnemy(e, 1e5, 0, 1, 0);
    }
  });
  const moved = await until(page, () => document.querySelector('.race')?.textContent === 'GUN 2/733 to go', null, 10000);
  const second = await page.evaluate(() => ({ weapon: window.__app.run.player.weapon, race: document.querySelector('.race')?.textContent }));
  check('challenges: enough kills turn the gun into the next one, and spare kills count', moved && second.weapon === 'rifle', JSON.stringify(second));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/challenge-race.png` });
  await page.tap('.pause-btn');
  await page.tap('.menu-pause button:has-text("RULES")');
  const again = await page.evaluate(() => ({
    rules: document.querySelectorAll('.challenge-rules li').length,
    start: [...document.querySelectorAll('.menu-challenge .actions button')].map((b) => b.textContent),
  }));
  await page.tap('.menu-challenge .btn.primary');
  await page.tap('.menu-pause .btn.primary');
  check('challenges: the pause menu shows the rules again, with only a way back', again.rules === 6 && again.start.join() === 'BACK', JSON.stringify(again));
  await page.evaluate(() => {
    const run = window.__app.run;
    run.invulnerable = false;
    run.player.stats.dodge = 0;
    run.player.hp = 0.01;
    const e = run.spawnEnemy('walker', run.player.x, run.player.z + 0.8);
    e.emerge = 0;
  });
  await page.waitForSelector('.menu-result', { timeout: 30000 });
  const over = await page.textContent('.result-challenge');
  await page.tap('.menu-result .btn.primary');
  await until(page, () => window.__app.screen === 'playing', null, 10000);
  const retried = await page.evaluate(() => ({ challenge: window.__app.run.challenge, step: window.__app.run.raceStep }));
  check('challenges: the result names it, and TRY AGAIN starts the same one over', over === 'Arms Race' && retried.challenge === 'gunRace' && retried.step === 0, `"${over}", ${JSON.stringify(retried)}`);
  check('challenges: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * The map of the city: the small button on a phone, the M key on a desktop.
 * The game stands still under it, the sheet is drawn, and the survivor's arrow
 * lies on it where they stand.
 */
async function cityMap(browser) {
  for (const [name, device] of [['phone', PHONE], ['desktop', { viewport: { width: 1280, height: 720 } }]]) {
    const errors = [];
    const { ctx, page } = await openGame(browser, device, errors);
    await page.evaluate(() => {
      window.__app.newRun(7);
      window.__app.run.spawning = false;
    });
    await until(page, () => window.__app.screen === 'playing' && window.__app.run.time > 0.1, null, 15000);
    const button = await page.evaluate(() => {
      const [tap, face] = [document.querySelector('.map-btn'), document.querySelector('.map-btn-face')].map((e) => e.getBoundingClientRect());
      return { tap: Math.min(tap.width, tap.height), face: face.width, key: getComputedStyle(document.querySelector('.map-key')).display !== 'none' };
    });
    const touch = name === 'phone';
    check(`map (${name}): its button is small to see and wide to touch, and names its key only where there is one`, button.tap >= 44 && button.face <= 30 && button.key === !touch, JSON.stringify(button));
    if (touch) await page.tap('.map-btn');
    else await page.keyboard.press('m');
    await until(page, () => window.__app.screen === 'map');
    const at = await page.evaluate(() => window.__app.run.time);
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => {
      const canvas = document.querySelector('.city-map-canvas');
      const inks = new Set();
      const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < px.length; i += 4 * 97) inks.add((px[i] >> 3) * 1024 + (px[i + 1] >> 3) * 32 + (px[i + 2] >> 3));
      const [sheet, here] = [canvas, document.querySelector('.city-map-marks [data-mark="here"]')].map((e) => e.getBoundingClientRect());
      const p = window.__app.run.player;
      // 360 m of city with 14 m of paper round it, from -160 m on.
      const off = (v, from, size, z) => Math.abs((v - from) / size - (z + 160 + 14) / 388) * 388;
      return {
        time: window.__app.run.time,
        inks: inks.size,
        off: Math.max(off(here.left + here.width / 2, sheet.left, sheet.width, p.x), off(here.top + here.height / 2, sheet.top, sheet.height, p.z)),
        rows: [...document.querySelectorAll('.city-map-legend li')].map((li) => li.textContent),
      };
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/city-map-${name}.png` });
    check(`map (${name}): it is drawn, the survivor lies on it where they stand, and the game waits`, seen.inks > 12 && seen.off < 3 && seen.time === at, JSON.stringify(seen));
    check(`map (${name}): it says where the camp and its crates are`, ['You', 'Army camp', 'Checkpoint'].every((r) => seen.rows.includes(r)) && seen.rows.filter((r) => r.startsWith('Crate: ')).length === 2, seen.rows.join(', '));
    if (touch) await page.tap('.city-map-close');
    else await page.keyboard.press('m');
    const back = await until(page, (t) => window.__app.screen === 'playing' && window.__app.run.time > t, at, 15000);
    check(`map (${name}): the run goes on when it is folded again`, back);
    check(`map (${name}): no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
}

/**
 * The crates of a custom run: set on the map's options, kept, and in force in
 * the run; then every loot that is more than a boost, taken off the ground:
 * the freeze, the magnet, the level-up, and a gun, refused and taken.
 */
async function supplies(browser) {
  const errors = [];
  const { ctx, page } = await openGame(browser, PHONE, errors);
  await page.tap('.menus .btn.primary');
  await page.tap('.menu-modes [data-mode="main"]');
  await page.tap('.menu-characters .btn.primary');
  await page.tap('.menus .map-options-open');
  await page.tap('[data-key="crates:rate:up"]');
  const hidden = await page.evaluate(() => document.querySelector('#crates-rarities').hidden);
  await page.tap('[data-key="crates:rarities"]');
  await page.tap('[data-key="crates:gun:up"]');
  await page.waitForTimeout(100);
  const set = await page.evaluate(() => ({
    rate: document.querySelector('[data-option="crate-rate"] .step-value')?.textContent,
    gun: document.querySelector('[data-option="loot-gun"] .step-value')?.textContent,
    note: !document.querySelector('.crates-custom').hidden,
  }));
  check('supplies: a tap moves a crate setting one step, the rarities behind their toggle, and the run is said to earn nothing', hidden && set.rate === '×1.5' && set.gun === 'Very rare' && set.note, JSON.stringify(set));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/crate-options.png` });
  await page.tap('.menu-map-options .btn.primary');
  await page.tap('.menus .map-card');
  await until(page, () => window.__app.screen === 'playing' && window.__app.run.time > 0.1, null, 15000);
  const inRun = await page.evaluate(() => ({ rate: window.__app.run.crateSettings.rate, gun: window.__app.run.crateSettings.rarity.gun }));
  check('supplies: the run is played with them', inRun.rate === 1.5 && inRun.gun === 'veryRare', JSON.stringify(inRun));

  /** Leaves loot under the survivor and waits until it is taken or asks. */
  const take = async (kind, gun = null) => {
    await page.evaluate(
      ([k, g]) => {
        const run = window.__app.run;
        run.invulnerable = true;
        run.spawning = false;
        run.dropLoot(k, run.player.x, run.player.z, g);
      },
      [kind, gun],
    );
  };
  // The freeze: a zombie on its way stands still while the clock runs on.
  await page.evaluate(() => {
    const run = window.__app.run;
    const e = run.spawnEnemy('runner', run.player.x + 9, run.player.z + 9);
    e.emerge = 0;
    window.__e = e;
  });
  await take('freeze');
  await until(page, () => window.__app.run.boosts.freeze > 0);
  const cold = await page.evaluate(() => ({ x: window.__e.x, z: window.__e.z, hp: window.__e.hp, time: window.__app.run.time }));
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/freeze.png` });
  const still = await page.evaluate((c) => ({ moved: Math.hypot(window.__e.x - c.x, window.__e.z - c.z), time: window.__app.run.time - c.time, alive: window.__e.alive, chip: !document.querySelector('.boost[data-boost="freeze"]').hidden }), cold);
  check('supplies: the freeze stops the zombies while the clock runs on', (!still.alive || still.moved < 0.6) && still.time > 0.1 && still.chip, JSON.stringify(still));
  await page.evaluate(() => {
    const run = window.__app.run;
    run.damageEnemy(window.__e, 1e6, 0, 1, 0);
    run.boosts.freeze = 0;
  });

  // The magnet: orbs all over the map come to the survivor, whatever stands between.
  await settleLevelUps(page);
  const far = await page.evaluate(() => {
    const run = window.__app.run;
    for (const o of run.orbs) o.alive = false;
    const p = run.player;
    for (let i = 0; i < 12; i++) {
      const x = p.x + Math.sin(i) * 40;
      const z = p.z + Math.cos(i) * 40;
      run.orbs.push({ id: run.nextOrbId++, x, z, prevX: x, prevZ: z, value: 0.1, vx: 0, vz: 0, magnet: false, vacuum: false, alive: true, age: 0 });
    }
    return run.orbs.filter((o) => o.alive).length;
  });
  await take('magnet');
  const all = await until(page, () => window.__app.run.orbs.every((o) => !o.alive), null, 20000);
  check('supplies: the magnet brings every orb from 40 m away', far === 12 && all, `${far} orbs out, all in: ${all}`);

  // The level-up opens the cards.
  await settleLevelUps(page);
  await take('levelUp');
  const cards = await until(page, () => window.__app.screen === 'levelup', null, 8000);
  check('supplies: the level-up opens the cards', cards);
  await settleLevelUps(page);

  // A gun for a full slot asks first; no leaves it lying, yes puts it in the hands.
  await page.evaluate(() => window.__app.run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 }));
  await take('gun', 'sniper');
  const asked = await until(page, () => window.__app.screen === 'offer', null, 8000);
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/gun-offer.png` });
  await page.tap('[data-key="swap:no"]');
  await until(page, () => window.__app.screen === 'playing');
  const refused = await page.evaluate(() => ({ rifle: window.__app.run.player.levels.rifle, lying: window.__app.run.loot.length }));
  check('supplies: a gun for a full slot asks first, and no leaves it lying', asked && refused.rifle === 1 && refused.lying === 1, JSON.stringify(refused));
  await page.evaluate(() => {
    const run = window.__app.run;
    run.loot.length = 0;
    run.dropLoot('gun', run.player.x, run.player.z, 'sniper');
  });
  await until(page, () => window.__app.screen === 'offer', null, 8000);
  await page.waitForTimeout(400);
  await page.tap('[data-key="swap:yes"]');
  await until(page, () => window.__app.screen === 'playing');
  const taken = await page.evaluate(() => ({ weapon: window.__app.run.player.weapon, rifle: window.__app.run.player.levels.rifle, lying: window.__app.run.loot.length }));
  check('supplies: yes puts it in the hands in place of the old one', taken.weapon === 'sniper' && taken.rifle === 0 && taken.lying === 0, JSON.stringify(taken));
  check('supplies: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * Achievements: earned in play with a notice, listed, kept over a reload; a run
 * with Cheats on earns none and says so; the reset asks first and clears them.
 */
async function achievements(browser) {
  const errors = [];
  const { ctx, page } = await openGame(browser, PHONE, errors);
  const earned = () => page.evaluate(() => [...document.querySelectorAll('.ach-row.earned')].map((e) => e.dataset.achievement));
  const openList = () => page.tap('.menu-main button:has-text("CAREER")');
  const start = async (seed) => {
    await page.evaluate((s) => window.__app.newRun(s), seed);
    await until(page, () => window.__app.screen === 'playing' && window.__app.run.time > 0.1, null, 15000);
  };
  await openList();
  const none = await earned();
  check('achievements: the main menu lists fifty, none earned, none with its picture', none.length === 0 && (await page.locator('.ach-row').count()) === 50, `${none.length} earned`);
  await page.tap('.menu-achievements .btn.primary');
  await start(3);
  const notice = await until(page, () => document.querySelector('.ach-notice.show')?.textContent.includes('Reporting for Duty'), null, 8000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/achievement-notice.png` });
  check('achievements: starting a run earns the first one, with a notice', notice);
  await page.evaluate(() => window.__app.toMenu());
  await page.reload();
  await page.waitForSelector('#app[data-cast="1"]', { timeout: 60000 });
  await openList();
  const kept = await earned();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/achievements.png` });
  check('achievements: it is in the list, and still there after a reload', kept.join() === 'reportIn', kept.join());
  await page.tap('.menu-achievements .btn.primary');

  // Cheats on: the run says it earns nothing, and a first kill earns nothing.
  await start(4);
  await page.tap('.pause-btn');
  const before = await page.evaluate(() => document.querySelector('.menu-pause').textContent);
  await page.tap('.menu-pause button:has-text("SETTINGS")');
  await page.tap('[data-key="settings-cheats:yes"]');
  await page.tap('.menu-settings .btn.primary');
  await page.tap('.menu-pause .btn.primary');
  await page.evaluate(() => {
    const run = window.__app.run;
    const e = run.spawnEnemy('walker', run.player.x + 9, run.player.z);
    run.damageEnemy(e, 1e5, 0, 1, 0);
  });
  await page.waitForTimeout(600);
  await page.tap('.pause-btn');
  const after = await page.evaluate(() => document.querySelector('.menu-pause').textContent);
  await page.evaluate(() => window.__app.toMenu());
  await openList();
  const still = await earned();
  const says = 'this run earns no achievements';
  check('achievements: a run with Cheats on says so and earns none', !before.includes(says) && after.includes(says) && still.join() === 'reportIn', still.join());

  // The reset asks first: KEEP leaves them, ERASE clears them.
  await page.tap('.menu-achievements button:has-text("RESET ACHIEVEMENTS")');
  await page.tap('button:has-text("KEEP THEM")');
  const keptOn = await earned();
  await page.tap('.menu-achievements button:has-text("RESET ACHIEVEMENTS")');
  await page.tap('button:has-text("ERASE THEM")');
  const cleared = await earned();
  check('achievements: the reset asks first, then clears the list', keptOn.length === 1 && cleared.length === 0, `${keptOn.length} → ${cleared.length}`);
  check('achievements: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * The three saves: a run left with SAVE AND QUIT, or by a page that is closed,
 * goes on where it was, also after a reload; a new one asks before it takes its
 * place; another save knows nothing of it; the statistics add up and reset
 * alone; and the camera zoom moves the camera and is kept.
 */
async function saves(browser) {
  const errors = [];
  const { ctx, page } = await openGame(browser, PHONE, errors);
  const state = () =>
    page.evaluate(() => {
      const { run, screen } = window.__app;
      return { screen, seed: run.map.seed, kills: run.kills, time: Math.round(run.time), hp: Math.round(run.player.hp) };
    });
  const reload = async () => {
    await page.reload();
    await page.waitForSelector('#app[data-cast="1"]', { timeout: 60000 });
  };
  await page.evaluate(() => window.__app.newRun(11));
  await until(page, () => window.__app.screen === 'playing' && window.__app.run.time > 0.1, null, 15000);
  await page.evaluate(() => {
    const { run } = window.__app;
    run.spawning = false;
    for (let i = 0; i < 3; i++) run.killEnemy(run.spawnEnemy('walker', run.player.x + 30, run.player.z), 1, 0);
    run.player.hp = 61;
  });
  await page.waitForTimeout(400);
  await page.tap('.pause-btn');
  const left = await state();
  await page.tap('.menu-pause button:has-text("SAVE AND QUIT")');
  await reload();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/saves-continue.png` });
  await page.tap('.menu-main .continue');
  const back = await state();
  check('saves: CONTINUE opens the run paused, just as it was left, after a reload', JSON.stringify(back) === JSON.stringify(left) && back.screen === 'paused', JSON.stringify([left, back]));

  // Closed in the middle of play: nothing pressed, the page just goes away.
  await page.tap('.menu-pause .btn.primary');
  await page.evaluate(() => {
    const { run } = window.__app;
    run.killEnemy(run.spawnEnemy('walker', run.player.x + 30, run.player.z), 1, 0);
  });
  await page.waitForTimeout(300);
  await reload();
  await page.tap('.menu-main .continue');
  const closed = await state();
  check('saves: a page closed in the middle of play loses nothing', closed.kills === 4 && closed.seed === left.seed, JSON.stringify(closed));
  await page.tap('.menu-pause button:has-text("SAVE AND QUIT")');

  // A new run asks first.
  await page.tap('.menu-main button:has-text("PLAY")');
  await page.tap('[data-mode="main"]');
  await page.tap('.menu-characters .btn.primary');
  await page.tap('.map-card');
  const asked = await page.locator('.menu-replace').count();
  await page.tap('.menu-replace .btn.primary');
  const onMaps = await page.locator('.menu-maps').count();
  check('saves: a new run asks before it takes the unfinished one’s place', asked === 1 && onMaps === 1, `${asked} ${onMaps}`);
  for (let i = 0; i < 3; i++) await page.click(BACK);

  // The numbers of all runs, and another save without them.
  const total = async (key) => page.textContent(`[data-total="${key}"] dd`);
  await page.tap('.menu-main button:has-text("CAREER")');
  await page.tap('[data-key="career:stats"]');
  const mine = [await total('runs'), await total('kills')];
  await page.click(BACK);
  await page.tap('.slot-button');
  await page.tap('[data-key="slot:2"]');
  const other = await page.evaluate(() => [document.querySelector('.slot-button').textContent, document.querySelectorAll('.continue').length]);
  await page.tap('.menu-main button:has-text("CAREER")');
  const none = await page.locator('.ach-row.earned').count();
  await page.click(BACK);
  check('saves: the statistics count the run once; a second save starts empty', mine.join() === '1,4' && other.join() === 'Save 2,0' && none === 0, JSON.stringify([mine, other, none]));

  await page.tap('.slot-button');
  await page.tap('[data-key="slot:1"]');
  await page.tap('.menu-main button:has-text("CAREER")');
  await page.tap('[data-key="career:stats"]');
  await page.tap('button:has-text("RESET STATISTICS")');
  await page.tap('button:has-text("RESET THEM")');
  await page.waitForTimeout(100);
  const reset = await page.locator('[data-total]').count();
  await page.tap('[data-key="career:achievements"]');
  const kept = await page.locator('.ach-row.earned').count();
  await page.click(BACK);
  check('saves: the statistics reset alone; achievements and the run stay', reset === 0 && kept > 0 && (await page.locator('.continue').count()) === 1, `${reset} ${kept}`);

  // The camera: the city shows while the slider moves, and the choice is kept.
  await page.tap('.menu-main button:has-text("SETTINGS")');
  const distance = () => page.evaluate(() => window.__app.cameraRig.distance);
  const usual = await distance();
  await page.locator('[data-key="settings-zoom"]').fill('150');
  const seen = await page.evaluate(() => getComputedStyle(document.querySelector('.menus')).backgroundImage);
  const near = await distance();
  await reload();
  const still = await distance();
  check('zoom: 150% brings the camera closer, shows the city meanwhile, and is kept', seen === 'none' && Math.abs(usual / near - 1.5) < 0.01 && still === near, `${usual} ${near} ${still} ${seen.slice(0, 40)}`);
  check('saves: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/**
 * The night (Y7), in a real WebGL context (Chromium, and WebKit as on Eren's
 * iPhone and iPad): chosen on the map's options, it starts a night run; the
 * patched shaders compile with no error; the ground ahead of the soldier, in the
 * cone, is drawn clearly brighter than the same distance behind him; and the
 * auto aim leaves a zombie in the dark behind him alone.
 */
async function night(browser, engine) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  // ?debug exposes the game as window.__app, which the checks below read.
  await page.goto(`${BASE}?debug&seed=5`);
  await page.waitForSelector('.menus h1.title');
  await page.click('.menus .btn.primary');
  await page.click('.menu-modes [data-mode="main"]');
  await page.click('.menu-characters .btn.primary');
  await page.waitForSelector('.menus .map-options-open');
  await page.click('.menus .map-options-open');
  await page.click('[data-key="map-time:night"]');
  const hint = await page.textContent('[data-hint="time"]');
  check(`night (${engine}): the map's options pick the night and say what it does`, (await page.getAttribute('[data-key="map-time:night"]', 'aria-checked')) === 'true' && !!hint && hint.includes('30'), `"${hint}"`);
  // back to the maps, then the card starts the run
  await page.click(BACK);
  await page.waitForSelector('.menus .map-card');
  await page.click('.menus .map-card');
  const started = await until(page, () => window.__app.screen === 'playing' && window.__app.run.timeOfDay === 'night', null, 10000);
  const startState = await page.evaluate(() => ({
    screen: window.__app.screen,
    time: window.__app.run.timeOfDay,
    stored: JSON.parse(localStorage.getItem('son-nobet.settings.v1') ?? '{}').timeOfDay,
  }));
  check(`night (${engine}): the run is played at night`, started, JSON.stringify(startState));
  // The measure below is of the cone, not of the city's lamps: street lamps and fires light their own pools at night,
  // as they should, so where the soldier stands decides how many of the spots behind him fall in one. The soldier is moved to the
  // walkable spot nearest the start that has no lamp or fire within 22 m (a street lamp's light reaches 13 m, its pool
  // 6.5 m), so every spot measured, 9 m out at most, is out of any lamp's reach and only the cone can light it.
  const placed = await page.evaluate(() => {
    const app = window.__app;
    const r = app.run;
    const p = r.player;
    const lights = [];
    for (let cx = -8; cx <= 8; cx++) for (let cz = -8; cz <= 8; cz++) for (const l of r.map.chunk(cx, cz).lights) if (l.on) lights.push(l);
    const clear = (x, z) => lights.every((l) => Math.hypot(l.x - x, l.z - z) > 22);
    let best = null;
    for (let x = -150; x <= 190; x += 2) {
      for (let z = -150; z <= 190; z += 2) {
        if (!r.map.isWalkable(x, z) || !clear(x, z)) continue;
        const d = Math.hypot(x - p.x, z - p.z);
        if (!best || d < best.d) best = { x, z, d };
      }
    }
    if (!best) return { found: false, lights: lights.length };
    p.x = p.prevX = best.x;
    p.z = p.prevZ = best.z;
    app.cameraRig.snap(best.x, best.z);
    return { found: true, x: best.x, z: best.z, moved: Math.round(best.d), lights: lights.length };
  });
  check(`night (${engine}): a spot clear of every lamp is found for the measure`, placed.found, JSON.stringify(placed));
  // Let a few frames draw, then hold still: pause freezes the run and its drawn heading.
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await until(page, () => window.__app.screen === 'paused');
  await page.waitForTimeout(500);
  // What the player sees: screenshots of the ground ahead of the soldier and behind him, with the pause menu hidden for
  // the moment (it is only drawn over the canvas; the paused scene below stays still). Several spots each way and
  // their median, so one spot that falls on a street lamp's pool of light (which shines in the dark, as lamps do)
  // or on a dark roof decides nothing.
  const spots = await page.evaluate(() => {
    const app = window.__app;
    const p = app.run.player;
    const cam = app.cameraRig.camera;
    const rect = app.renderer.renderer.domElement.getBoundingClientRect();
    const V = cam.position.constructor;
    const at = (deg, dist) => {
      const h = p.facing + (deg * Math.PI) / 180;
      const v = new V(p.x + Math.sin(h) * dist, 0, p.z + Math.cos(h) * dist).project(cam);
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    };
    document.querySelector('.menus').style.visibility = 'hidden';
    const ahead = [];
    const behind = [];
    for (const dist of [5, 8]) for (const deg of [-25, 0, 25]) ahead.push(at(deg, dist));
    for (const dist of [6, 9]) for (const deg of [130, 155, 180, 205, 230]) behind.push(at(deg, dist));
    return { ahead, behind };
  });
  await page.waitForTimeout(300);
  const shot = async (c) => pngLuminance(await page.screenshot({ clip: { x: c.x - 10, y: c.y - 10, width: 20, height: 20 } }));
  const median = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const aheadL = [];
  const behindL = [];
  for (const c of spots.ahead) aheadL.push(await shot(c));
  for (const c of spots.behind) behindL.push(await shot(c));
  await page.evaluate(() => {
    document.querySelector('.menus').style.visibility = '';
  });
  const light = { ahead: median(aheadL), behind: median(behindL) };
  check(
    `night (${engine}): the cone ahead is lit and behind the soldier it is dark`,
    light.ahead > 2.5 * Math.max(1, light.behind),
    `median ahead ${light.ahead.toFixed(1)} [${aheadL.map((v) => v.toFixed(0)).join(' ')}], behind ${light.behind.toFixed(1)} [${behindL.map((v) => v.toFixed(0)).join(' ')}]`,
  );
  // What the GPU was given, for when the dark does not show: the night's strength in the view, and in each
  // compiled program whether the night's code is there and what its strength uniform holds.
  const vision = await page.evaluate(() => {
    const app = window.__app;
    const view = app.systems.find((s) => s.night);
    const r = app.renderer.renderer;
    const gl = r.getContext();
    const programs = r.info.programs ?? [];
    let patched = 0;
    const onValues = new Set();
    for (const prog of programs) {
      const shaders = gl.getAttachedShaders(prog.program) ?? [];
      const src = shaders.map((sh) => gl.getShaderSource(sh) ?? '').join('\n');
      if (!src.includes('visionLight')) continue;
      patched++;
      const loc = gl.getUniformLocation(prog.program, 'uVisionOn');
      onValues.add(loc ? String(gl.getUniform(prog.program, loc)) : 'no location');
    }
    return {
      strength: view?.night?.strength,
      programs: programs.length,
      patched,
      uVisionOn: [...onValues].join('/'),
      webgl2: r.capabilities.isWebGL2,
      renderer: gl.getParameter(gl.RENDERER),
    };
  });
  console.log(`info night (${engine}): ${JSON.stringify(vision)}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${engine}-night.png` });
  await page.keyboard.press('Escape');
  await until(page, () => window.__app.screen === 'playing');
  const aim = await page.evaluate(() => {
    const r = window.__app.run;
    const p = r.player;
    r.enemies.length = 0;
    const back = r.spawnEnemy('walker', p.x - Math.sin(p.facing) * 7, p.z - Math.cos(p.facing) * 7);
    back.speed = 0;
    return back.id;
  });
  await page.waitForTimeout(300);
  const target = await page.evaluate(() => window.__app.run.target?.id ?? null);
  check(`night (${engine}): the auto aim leaves a zombie in the dark behind alone`, target !== aim, `target ${target}`);
  check(`night (${engine}): no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

/** Runs one flow (an id from shards.mjs) in its engine's browser. */
function runFlow(flow, browser) {
  const [name, engine, label] = flow.split(':');
  switch (name) {
    case 'desktop':
      return desktop(browser);
    case 'phone':
      return phone(browser);
    case 'install':
      return install(browser);
    case 'offline':
      return offline(browser);
    case 'language':
      return language(browser);
    case 'cheats':
      return cheats(browser);
    case 'cheatTaps':
      return cheatTaps(browser);
    case 'challenges':
      return challenges(browser);
    case 'supplies':
      return supplies(browser);
    case 'achievements':
      return achievements(browser);
    case 'saves':
      return saves(browser);
    case 'cityMap':
      return cityMap(browser);
    case 'loading':
      return loading(browser);
    case 'lab':
      return lab(browser);
    case 'night':
      return night(browser, engine);
    case 'guns':
      return guns(browser, engine);
    case 'arsenal':
      return arsenal(browser, engine);
    case 'layout':
      return layouts(browser, engine, [label]);
    default:
      throw new Error(`unknown flow "${flow}"`);
  }
}

/**
 * The flows to run: one shard's (`--shard <name>`, as CI runs them side by
 * side), the ones named by `--flow <a,b>`, or every flow in order, the WebKit
 * ones only with `--webkit`.
 */
function flowsToRun() {
  checkShards();
  for (const engine of ['chromium', 'webkit']) {
    const labels = LAYOUT_DEVICES[engine].map(([label]) => label);
    if (labels.join('|') !== LAYOUT_LABELS[engine].join('|')) throw new Error(`shards.mjs lists other ${engine} layout devices than run.mjs`);
  }
  const i = process.argv.indexOf('--shard');
  if (i >= 0) {
    const name = process.argv[i + 1];
    if (!SHARDS[name]) throw new Error(`no shard "${name}"; shards: ${Object.keys(SHARDS).join(', ')}`);
    return SHARDS[name];
  }
  const f = process.argv.indexOf('--flow');
  if (f >= 0) {
    const names = process.argv[f + 1]?.split(',') ?? [];
    const wrong = names.filter((n) => !ALL_FLOWS.includes(n));
    if (names.length === 0 || wrong.length > 0) throw new Error(`no flow "${wrong.join(', ')}"; flows: ${ALL_FLOWS.join(', ')}`);
    return names;
  }
  const withWebkit = process.argv.includes('--webkit');
  return ALL_FLOWS.filter((f) => withWebkit || flowEngine(f) === 'chromium');
}

async function main() {
  const flows = flowsToRun();
  if (!process.argv.includes('--no-build')) {
    console.log('building…');
    const b = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
    if (b.status !== 0) process.exit(b.status ?? 1);
  }
  // Only reads dist/, so another preview of the project may run beside it.
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore', detached: true });
  let code = 1;
  try {
    if (!(await waitForServer(BASE, 20000))) throw new Error(`vite preview did not answer on ${BASE}`);
    // Each engine's browser is opened only if a flow needs it: WebKit, the engine of Safari on iPhone and iPad,
    // needs Playwright's WebKit build.
    for (const engine of ['chromium', 'webkit']) {
      const mine = flows.filter((f) => flowEngine(f) === engine);
      if (mine.length === 0) continue;
      const browser = engine === 'chromium' ? await chromium.launch({ args: CHROMIUM_ARGS }) : await webkit.launch();
      try {
        for (const flow of mine) {
          const t0 = Date.now();
          await runFlow(flow, browser);
          console.log(`     (${flow}: ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        }
      } finally {
        await browser.close();
      }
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
