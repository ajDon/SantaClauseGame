// Staged visual QA shots: close-up obstacles, slide, catch pose, mid-size + phone HUD.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.argv[2] || 'scripts/out');
fs.mkdirSync(outDir, { recursive: true });
const url = process.env.GAME_URL || 'http://localhost:5173/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ARGS });

const helpers = () => {
  window.__freeze = (on) => {
    const g = window.__game;
    if (on) { if (g.state !== '__frozen') { g.__realState = g.state; g.state = '__frozen'; } }
    else if (g.state === '__frozen') { g.state = g.__realState || 'playing'; g.lastTime = performance.now(); }
  };
  window.__step = (seconds) => {
    const g = window.__game;
    const wasFrozen = g.state === '__frozen';
    if (wasFrozen) g.state = g.__realState || 'playing';
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      g.time += 1 / 60;
      if (g.state === 'playing') { g.updatePlaying(1 / 60); if (g.state !== 'playing') break; }
      else if (g.state === 'caught') g.updateCaught(1 / 60);
      else break;
    }
    if (wasFrozen) { g.__realState = g.state; g.state = '__frozen'; }
    return g.state === '__frozen' ? g.__realState : g.state;
  };
  // Invoke a player action while parked in the frozen state.
  window.__act = (name, ...args) => {
    const g = window.__game;
    const wasFrozen = g.state === '__frozen';
    if (wasFrozen) g.state = g.__realState || 'playing';
    g[name](...args);
    if (wasFrozen) g.state = '__frozen';
  };
};

const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
await page.goto(url, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 20000 });
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(outDir, 'v01-menu.png') });
await page.evaluate(helpers);

// ---- close-up slide under an arch
await page.click('#playBtn');
await page.waitForTimeout(400);
const slideInfo = await page.evaluate(() => {
  const g = window.__game;
  window.__freeze(true);
  g.clearDynamic();
  g.stats.score = 7340; g.stats.gifts = 31; g.stats.distance = 964;
  g.targetLane = 1; g.x = 0; g.targetX = 0; g.gap = 3.6; g.invuln = 0; g.powerTimer = 0; g.nextPowerRow = 99;
  g.spawnRowAt(-11, [null, 'high', null]);
  g.spawnRowAt(-27, ['block', 'low', null]);
  g.spawnRowAt(-43, [null, 'block', 'high']);
  for (let i = 0; i < 400; i++) {
    const arch = g.obstacles.find((o) => o.type === 'high' && o.lane === 1 && !o.hit);
    if (arch && arch.z > -g.speed * 0.34) break;
    window.__step(1 / 60);
  }
  window.__act('slide');
  for (let i = 0; i < 60; i++) {
    const arch = g.obstacles.find((o) => o.type === 'high' && o.lane === 1 && !o.hit);
    if (!arch || arch.z > -0.5) break;
    window.__step(1 / 60);
  }
  const arch = g.obstacles.find((o) => o.type === 'high' && o.lane === 1);
  return { archZ: arch && arch.z, sliding: g.sliding, jumpY: g.jumpY, state: g.__realState, gap: g.gap };
});
console.log('SLIDE', JSON.stringify(slideInfo));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, 'v02-slide-arch.png') });

// ---- close-up block obstacles
const blockInfo = await page.evaluate(() => {
  const g = window.__game;
  g.__realState = 'playing';
  window.__freeze(false); g.startRun(); window.__freeze(true);
  g.clearDynamic();
  g.stats.score = 12880; g.stats.gifts = 52; g.stats.distance = 1612;
  g.targetLane = 1; g.x = 0; g.targetX = 0; g.gap = 3.3; g.invuln = 0; g.powerTimer = 0; g.nextPowerRow = 99;
  g.spawnRowAt(-9, ['block', null, 'block']);
  g.spawnRowAt(-26, [null, 'low', 'high']);
  for (let i = 0; i < 400; i++) {
    const blk = g.obstacles.find((o) => o.type === 'block' && o.lane === 0);
    if (blk && blk.z > -5.2) break;
    window.__step(1 / 60);
  }
  return { z: g.obstacles.map((o) => `${o.type}@${o.z.toFixed(1)}`), gap: g.gap };
});
console.log('BLOCKS', JSON.stringify(blockInfo));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, 'v03-blocks.png') });

// ---- catch pose before the results card
const catchInfo = await page.evaluate(() => {
  const g = window.__game;
  window.__freeze(false);
  g.startRun();
  g.stats.score = 4210; g.stats.gifts = 18; g.stats.distance = 512;
  g.clearDynamic();
  g.targetLane = 1; g.x = 0; g.targetX = 0;
  g.catchUp('hit');
  window.__freeze(true);
  window.__step(0.82);
  return { state: g.__realState, timer: g.catchTimer, shown: g.catchShown, santaZ: g.santaZ, santaX: g.santaX};
});
console.log('CATCH', JSON.stringify(catchInfo));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, 'v04-catch-pose.png') });
await page.close();

// ---- mid-size laptop viewport
const lpage = await browser.newPage({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 1 });
lpage.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
await lpage.goto(url, { waitUntil: 'load', timeout: 90000 });
await lpage.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 20000 });
await lpage.waitForTimeout(1500);
await lpage.screenshot({ path: path.join(outDir, 'v05-laptop-menu.png') });
await lpage.click('#playBtn');
await lpage.waitForTimeout(1500);
await lpage.screenshot({ path: path.join(outDir, 'v06-laptop-play.png') });
await lpage.close();

// ---- phone HUD layout checks
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await mctx.newPage();
mp.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
await mp.goto(url, { waitUntil: 'load', timeout: 90000 });
await mp.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 20000 });
await mp.waitForTimeout(1000);
await mp.evaluate(helpers);
await mp.tap('#playBtn');
await mp.waitForTimeout(600);
const metrics = await mp.evaluate(() => {
  const g = window.__game;
  window.__freeze(true);
  g.collectPower({ x: 0, baseY: 1.5 });
  window.__step(0.25);
  const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
  window.__freeze(false);
  return { score: r('hud'), chips: r('gifts'), meter: r('chaseMeter'), power: r('powerHud'), touch: document.querySelector('.touch-controls') ? getComputedStyle(document.querySelector('.touch-controls')).display : 'n/a' };
});
console.log('MOBILE-RECTS', JSON.stringify(metrics));
await mp.waitForTimeout(300);
await mp.screenshot({ path: path.join(outDir, 'v07-mobile-hud.png') });
await mp.close();
await browser.close();
console.log('ERRORS', logs.length ? logs.join('\n') : 'none');
