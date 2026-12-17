// Screenshot a ?debug page and print draw calls / triangles of the last frame plus console errors.
// Usage: node stats.mjs <url> <out.png> [width] [height] [waitMs] [extra JS run before the shot]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [url, out, w = '1280', h = '720', wait = '4000', js = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForTimeout(+wait);
if (js) await page.evaluate(js);
await page.waitForTimeout(300);
const info = await page.evaluate(() => {
  const app = window.__app;
  if (!app) return null;
  const i = app.renderer.renderer.info;
  return { calls: i.render.calls, triangles: i.render.triangles, programs: i.programs?.length, alive: app.run.aliveCount(), enemies: app.run.enemies.length, time: app.run.time };
});
await page.screenshot({ path: out });
console.log(JSON.stringify({ info, logs }, null, 1));
await browser.close();
