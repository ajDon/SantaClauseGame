// Quick visual smoke test: loads the game in real Chrome, captures screenshots
// and reports console/page errors. Usage: node scripts/shot.mjs [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.argv[2] || 'scripts/out');
fs.mkdirSync(outDir, { recursive: true });
const url = process.env.GAME_URL || 'http://localhost:5173/';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-sandbox',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(2500);

const info = await page.evaluate(() => {
  const g = window.__game;
  return {
    hasGame: !!g,
    state: g?.state,
    renderer: g?.renderer?.info?.render,
    bodyState: document.body.dataset.state,
    loadingDone: document.getElementById('loading')?.classList.contains('done'),
  };
});
console.log('BOOT', JSON.stringify(info));

await page.screenshot({ path: path.join(outDir, '01-menu.png') });

// Start the run
await page.click('#playBtn');
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(outDir, '02-play-start.png') });

await page.waitForTimeout(2600);
await page.screenshot({ path: path.join(outDir, '03-play-later.png') });

const state = await page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state, score: g.stats.score, dist: g.stats.distance, gifts: g.stats.gifts,
    gap: g.gap, speed: g.speed, obstacles: g.obstacles.length, pickups: g.pickups.length,
    rows: g.rows, drawCalls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles,
  };
});
console.log('PLAY', JSON.stringify(state));

console.log('LOGS', logs.length ? '\n' + logs.join('\n') : 'none');
await browser.close();
