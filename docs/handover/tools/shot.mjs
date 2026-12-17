// Screenshot one page with headless Chromium (software WebGL) and print console errors/warnings.
// Usage: node shot.mjs <url> <out.png> [width] [height] [waitMs] [mobile device name, e.g. "Pixel 7"]
// Needs Playwright with its Chromium (preinstalled in the Claude Code cloud container).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const [url, out, w = '1280', h = '720', wait = '2500', mobile] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const ctx = mobile ? await browser.newContext({ ...devices[mobile] }) : await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
console.log(JSON.stringify(logs, null, 1));
await browser.close();
