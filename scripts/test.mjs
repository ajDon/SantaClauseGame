// Functional + visual test harness. Usage: node scripts/test.mjs [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.argv[2] || 'scripts/out');
fs.mkdirSync(outDir, { recursive: true });
const url = process.env.GAME_URL || 'http://localhost:5173/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const results = [];
const check = (name, cond, extra = '') => {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  — ${extra}` : ''}`);
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ARGS });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 20000 });
await page.waitForTimeout(1200);

// Helper available inside the page: advance gameplay deterministically at 60Hz.
await page.evaluate(() => {
  // Freezing parks the game in a sentinel state so the rAF loop only renders;
  // __step then drives the simulation deterministically at 60 Hz.
  window.__freeze = (on) => {
    const g = window.__game;
    if (on) {
      if (g.state !== '__frozen') { g.__realState = g.state; g.state = '__frozen'; }
    } else if (g.state === '__frozen') {
      g.state = g.__realState || 'playing';
      g.lastTime = performance.now();
    }
  };
  window.__step = (seconds, opts = {}) => {
    const g = window.__game;
    const wasFrozen = g.state === '__frozen';
    if (wasFrozen) g.state = g.__realState || 'playing';
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      g.time += 1 / 60;
      if (g.state === 'playing') {
        if (opts.bot) window.__bot(g);
        g.updatePlaying(1 / 60);
        if (g.state !== 'playing') break;
      } else if (g.state === 'caught') {
        g.updateCaught(1 / 60);
      } else break;
    }
    if (wasFrozen) {
      g.__realState = g.state;
      g.state = '__frozen';
    }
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
  window.__bot = (g) => {
    const sp = g.speed;
    const nextZ = [-Infinity, -Infinity, -Infinity]; // nearest upcoming obstacle per lane
    const blockZ = [-Infinity, -Infinity, -Infinity]; // nearest un-jumpable block per lane
    for (const ob of g.obstacles) {
      if (ob.hit || ob.z > 1.2 || ob.z < -80) continue;
      if (ob.z > nextZ[ob.lane]) nextZ[ob.lane] = ob.z;
      if (ob.type === 'block' && ob.z > blockZ[ob.lane]) blockZ[ob.lane] = ob.z;
    }
    const blockClear = (l) => (blockZ[l] === -Infinity ? 999 : -blockZ[l]);
    // Dodge blocks: move to an adjacent lane that stays block-free for longer.
    if (blockClear(g.targetLane) < 26) {
      const candidates = g.targetLane === 0 ? [0, 1] : g.targetLane === 2 ? [1, 2] : [0, 1, 2];
      let best = g.targetLane;
      let bestClear = blockClear(g.targetLane) + 2;
      for (const l of candidates) {
        if (l !== g.targetLane && blockClear(l) > bestClear) { best = l; bestClear = blockClear(l); }
      }
      if (best !== g.targetLane) g.targetLane = best;
    }
    // Jump / slide the nearest low or high obstacle in the current lane.
    const curZ = nextZ[g.targetLane];
    if (curZ === -Infinity) return;
    let cur = null;
    for (const ob of g.obstacles) {
      if (!ob.hit && ob.lane === g.targetLane && ob.z === curZ) { cur = ob; break; }
    }
    if (!cur) return;
    if (cur.type === 'low' && g.jumpY <= 0.001 && cur.z > -sp * 0.3 && cur.z < -sp * 0.1) g.jump();
    if (cur.type === 'high' && !g.sliding && cur.z > -sp * 0.36 && cur.z < -sp * 0.12) g.slide();
  };
});

// ---------------------------------------------------------------- menu
await page.screenshot({ path: path.join(outDir, '01-menu.png') });
check('boots into menu', await page.evaluate(() => window.__game.state === 'menu'));

// ------------------------------------------------------- start + controls
await page.click('#playBtn');
await page.waitForTimeout(300);
check('play button starts run', await page.evaluate(() => window.__game.state === 'playing'));
check('start overlay hidden', await page.evaluate(() => document.getElementById('startScreen').hidden));
check('tutorial shown', await page.evaluate(() => document.getElementById('tutorial').classList.contains('show')));

// Keyboard lane switching
await page.keyboard.press('ArrowRight');
let v = await page.evaluate(() => window.__game.targetLane);
check('ArrowRight moves lane right', v === 2, `targetLane=${v}`);
await page.keyboard.press('KeyD');
v = await page.evaluate(() => window.__game.targetLane);
check('D clamps at right lane', v === 2, `targetLane=${v}`);
await page.keyboard.press('KeyA');
await page.keyboard.press('KeyA');
v = await page.evaluate(() => window.__game.targetLane);
check('A moves left twice', v === 0, `targetLane=${v}`);
await page.keyboard.press('ArrowRight');

// Jump & slide
await page.keyboard.press('Space');
let j = await page.evaluate(() => ({ vy: window.__game.vy, y: window.__game.jumpY }));
check('Space starts a jump', j.vy > 5 && j.y > 0, JSON.stringify(j));
await page.evaluate(() => { window.__freeze(true); window.__step(0.25); });
j = await page.evaluate(() => window.__game.jumpY);
check('jump reaches apex height', j > 1.0, `jumpY=${j.toFixed(2)}`);
await page.evaluate(() => window.__freeze(false));
await page.waitForTimeout(900);
await page.keyboard.press('KeyS');
let sl = await page.evaluate(() => window.__game.sliding);
check('S starts a slide', sl === true);
await page.waitForTimeout(1100);

// ------------------------------------------------------------- autoplay
await page.evaluate(() => window.__freeze(true));
await page.evaluate(() => window.__step(0.6, { bot: true }));
await page.waitForTimeout(200);
await page.evaluate(() => window.__freeze(false));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, '02-play.png') });

// Freeze and simulate a bot run to verify fairness / long-run stability.
const sim = await page.evaluate(() => {
  window.__freeze(true);
  const g = window.__game;
  const log = [];
  let hits = 0;
  const origHit = g.onHit.bind(g);
  g.onHit = (ob) => { hits++; origHit(ob); };
  let deaths = 0;
  let totalDist = 0;
  let totalGifts = 0;
  let maxDist = 0;
  const startDist = g.stats.distance;
  // Play up to 420 simulated seconds, restarting if needed.
  let st = 'playing';
  for (let chunk = 0; chunk < 420 && deaths < 4; chunk++) {
    st = window.__step(1, { bot: true });
    if (st !== 'playing') {
      deaths++;
      totalDist += g.stats.distance;
      totalGifts += g.stats.gifts;
      maxDist = Math.max(maxDist, g.stats.distance);
      log.push(`died at ${g.stats.distance.toFixed(0)}m, score ${g.stats.score.toFixed(0)}, gifts ${g.stats.gifts}, reason ${g.caughtReason}, hits ${hits}`);
      window.__freeze(false);
      g.startRun();
      window.__freeze(true);
      g.onHit = (ob) => { hits++; origHit(ob); };
      st = 'playing';
    }
  }
  const finalDist = g.stats.distance;
  const out = {
    alive: st === 'playing', deaths, hits,
    dist: finalDist, totalDist: totalDist + finalDist, maxDist: Math.max(maxDist, finalDist),
    score: g.stats.score, gifts: g.stats.gifts, totalGifts: totalGifts + g.stats.gifts, gap: g.gap,
    speed: g.speed, rows: g.rows, obstacles: g.obstacles.length, pickups: g.pickups.length,
    log, startDist,
  };
  window.__freeze(false);
  return out;
});
console.log('SIM', JSON.stringify(sim));
// The bot only dodges and never chases star cookies, so an occasional "tired" catch at high speed is expected.
check('autoplay bot survives long run', sim.maxDist > 5000 && sim.deaths <= 1 && sim.totalDist > 8000, `maxDist=${sim.maxDist.toFixed(0)}m total=${sim.totalDist.toFixed(0)}m hits=${sim.hits} deaths=${sim.deaths}`);
check('gifts collected during run', sim.totalGifts > 20, `gifts=${sim.totalGifts}`);

// Freeze for a controlled action screenshot: next obstacle approach with a jump.
const action = await page.evaluate(() => {
  const g = window.__game;
  window.__freeze(false);
  if (g.state !== 'playing') g.startRun();
  window.__freeze(true);
  // Clear existing dynamic objects for a clean staged shot, keep running world.
  g.clearDynamic();
  g.stats.score = 4820; g.stats.gifts = 14; g.stats.distance = 642;
  g.nextPowerRow = 99;
  g.targetLane = 1; g.x = 0; g.targetX = 0;
  g.gap = 4.2; g.invuln = 0; g.jumpY = 0; g.vy = 0; g.sliding = false; g.powerTimer = 0;
  g.rows = 0; g.prevSpec = [null, null, null];
  g.spawnRowAt(-8.5, [null, 'low', null]);
  g.spawnRowAt(-24, ['block', null, 'high']);
  g.spawnRowAt(-40, [null, 'high', 'low']);
  for (let i = 0; i < 8; i++) window.__step(1 / 60, {});
  // run until crate is 3.6m ahead, then jump
  for (let i = 0; i < 200; i++) {
    const crate = g.obstacles.find((o) => o.type === 'low' && o.lane === 1 && !o.hit);
    if (crate && crate.z > -3.9) break;
    window.__step(1 / 60, {});
  }
  window.__act('jump');
  for (let i = 0; i < 60; i++) {
    const crate = g.obstacles.find((o) => o.type === 'low' && o.lane === 1 && !o.hit);
    if (crate && crate.z > -1.1) break;
    window.__step(1 / 60, {});
  }
  return { jumpY: g.jumpY, obZ: g.obstacles.map((o) => `${o.type}@${o.z.toFixed(1)}`), state: g.state };
});
console.log('ACTION', JSON.stringify(action));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, '03-jump-action.png') });
await page.evaluate(() => window.__freeze(false));

// --------------------------------------------------------- power-up flow
const power = await page.evaluate(() => {
  const g = window.__game;
  window.__freeze(false);
  if (g.state !== 'playing') g.startRun();
  window.__freeze(true);
  g.clearDynamic();
  g.targetLane = 1; g.x = 0; g.targetX = 0; g.jumpY = 0; g.vy = 0; g.sliding = false; g.invuln = 0; g.gap = 4.4;
  g.spawnPickup('power', 1, -14, 1.5);
  g.spawnRowAt(-26, ['block', null, 'block']);
  g.spawnGift(1, -27.5, 1.3, 0); g.spawnGift(1, -30, 1.3, 1); g.spawnGift(1, -33, 1.3, 2);
  for (let i = 0; i < 200; i++) {
    const p = g.pickups.find((q) => q.type === 'power');
    if (!p) break;
    if (p.z > -5.5) break;
    window.__step(1 / 60, {});
  }
  return { power: g.powerTimer, z: (g.pickups.find((q) => q.type === 'power') || {}).z };
});
console.log('POWER-APPROACH', JSON.stringify(power));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, '04-power-approach.png') });

const powerOn = await page.evaluate(() => {
  const g = window.__game;
  window.__step(0.6, {});
  window.__step(0.7, {});
  return { power: g.powerTimer, hudHidden: document.getElementById('powerHud').hidden, multHidden: document.getElementById('multBadge').hidden, toast: document.getElementById('toast').textContent, gap: g.gap };
});
console.log('POWER-ON', JSON.stringify(powerOn));
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, '05-power-active.png') });
check('power-up activates rush mode', powerOn.power > 4 && !powerOn.hudHidden && !powerOn.multHidden, JSON.stringify(powerOn));

// ------------------------------------------------------- pause / mute
await page.evaluate(() => window.__freeze(false));
await page.waitForTimeout(150);
await page.keyboard.press('KeyP');
await page.waitForTimeout(350);
v = await page.evaluate(() => ({ state: window.__game.state, hidden: document.getElementById('pauseScreen').hidden }));
check('P pauses the game', v.state === 'paused' && v.hidden === false, JSON.stringify(v));
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(outDir, '06-pause.png') });
const pausedAt = await page.evaluate(() => window.__game.stats.distance);
await page.waitForTimeout(500);
const stillAt = await page.evaluate(() => window.__game.stats.distance);
check('distance frozen while paused', pausedAt === stillAt);
await page.click('#resumeBtn');
await page.waitForTimeout(300);
check('resume button continues run', await page.evaluate(() => window.__game.state === 'playing'));

await page.evaluate(() => { window.__freeze(true); });
await page.keyboard.press('KeyM');
v = await page.evaluate(() => ({ muted: window.__game.muted, cls: document.getElementById('soundBtn').classList.contains('muted') }));
check('M mutes and updates button', v.muted === true && v.cls === true, JSON.stringify(v));
await page.keyboard.press('KeyM');
check('M unmutes', await page.evaluate(() => window.__game.muted === false));

// ------------------------------------------------- collision + caught flow
const caught = await page.evaluate(() => {
  const g = window.__game;
  g.powerTimer = 0; g.clearDynamic(); g.invuln = 0; g.jumpY = 0; g.vy = 0; g.sliding = false;
  g.targetLane = 1; g.x = 0; g.targetX = 0; g.gap = 3.0; g.stumbleTimer = 0; g.slowTimer = 0;
  g.spawnRowAt(-9, [null, 'low', null]);
  let hitFrame = -1; let gapBefore = g.gap, gapAfterHit = null;
  for (let i = 0; i < 90; i++) {
    window.__step(1 / 60);
    const hit = g.obstacles.find((o) => o.hit);
    if (hit && hitFrame < 0) { hitFrame = i; gapAfterHit = g.gap; break; }
  }
  const invuln = g.invuln;
  // Now let the lead drain to zero to trigger the caught sequence.
  g.invuln = 0; g.clearDynamic();
  g.gap = 0.01;
  let stateAfterDrain = 'playing';
  for (let i = 0; i < 40 && stateAfterDrain === 'playing'; i++) stateAfterDrain = window.__step(1 / 60);
  const reason = g.caughtReason;
  // Step catch animation until the results card is due.
  for (let i = 0; i < 90; i++) { g.time += 1 / 60; g.updateCaught(1 / 60); }
  return { hitFrame, gapBefore, gapAfterHit, invuln, stateAfterDrain, reason, cardHidden: document.getElementById('caughtScreen').hidden, best: g.bestScore };
});
console.log('CAUGHT', JSON.stringify(caught));
check('obstacle collision damages lead', caught.hitFrame >= 0 && caught.gapAfterHit < caught.gapBefore - 1.5, JSON.stringify(caught));
check('invulnerability granted after hit', caught.invuln > 1);
check('empty lead triggers caught sequence', caught.stateAfterDrain === 'caught' && caught.reason === 'tired');
check('caught results card appears', caught.cardHidden === false);
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(outDir, '07-caught.png') });
check('best score persisted', await page.evaluate(() => {
  const best = Number(localStorage.getItem('sleighBandit.best') || '0');
  return best > 0 && best === window.__game.bestScore;
}));

// ------------------------------------------------------------ restart
await page.evaluate(() => window.__freeze(false));
await page.click('#againBtn');
await page.waitForTimeout(350);
v = await page.evaluate(() => ({ state: window.__game.state, dist: window.__game.stats.distance, caughtHidden: document.getElementById('caughtScreen').hidden }));
check('Run Again restarts cleanly', v.state === 'playing' && v.caughtHidden && v.dist < 30, JSON.stringify(v));

// pause → quit to menu
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.click('#quitBtn');
await page.waitForTimeout(400);
v = await page.evaluate(() => ({ state: window.__game.state, menuHidden: document.getElementById('startScreen').hidden, dyn: window.__game.obstacles.length + window.__game.pickups.length, bestMenu: document.getElementById('bestScoreMenu').textContent }));
check('quit returns to menu and clears run objects', v.state === 'menu' && v.menuHidden === false && v.dyn === 0, JSON.stringify(v));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(outDir, '08-menu-after.png') });

check('no console/page errors on desktop', errors.length === 0, errors.slice(0, 3).join(' | '));

// Close the heavy desktop scene so software WebGL has room for the phone passes.
await page.close();

// ----------------------------------------------------------- mobile pass
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await mctx.newPage();
const merrors = [];
mp.on('console', (m) => { if (m.type() === 'error') merrors.push(m.text()); });
mp.on('pageerror', (e) => merrors.push(`PAGEERROR: ${e.message}`));
await mp.goto(url, { waitUntil: 'load', timeout: 90000 });
await mp.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 20000 });
await mp.waitForTimeout(1500);
await mp.screenshot({ path: path.join(outDir, '09-mobile-menu.png') });
await mp.tap('#playBtn');
await mp.waitForTimeout(2500);
const mtouch = await mp.evaluate(() => ({
  touch: window.__game.isTouch,
  controlsDisplay: getComputedStyle(document.getElementById('touchControls')).display,
  state: window.__game.state,
}));
check('mobile detected as touch and controls shown', mtouch.touch && mtouch.controlsDisplay === 'flex' && mtouch.state === 'playing', JSON.stringify(mtouch));
await mp.screenshot({ path: path.join(outDir, '10-mobile-play.png') });

// On-screen buttons
await mp.tap('[data-action="left"]');
await mp.waitForTimeout(120);
v = await mp.evaluate(() => window.__game.targetLane);
check('touch left button switches lane', v === 0, `targetLane=${v}`);
await mp.tap('[data-action="jump"]');
await mp.waitForTimeout(80);
v = await mp.evaluate(() => window.__game.vy > 0 || window.__game.jumpY > 0);
check('touch jump button jumps', v === true);
await mp.waitForTimeout(900);
await mp.tap('[data-action="right"]');
await mp.waitForTimeout(100);
check('touch right button switches lane', (await mp.evaluate(() => window.__game.targetLane)) === 1);

// Swipe gesture on canvas (pointer events)
const swiped = await mp.evaluate(() => {
  const c = document.getElementById('game');
  const g = window.__game;
  const send = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, button: 0, isPrimary: true }));
  send('pointerdown', 200, 500);
  send('pointerup', 300, 505);
  const laneAfterRight = g.targetLane;
  send('pointerdown', 220, 520);
  send('pointerup', 222, 400);
  const jumped = g.vy > 0 || g.jumpY > 0;
  return { laneAfterRight, jumped };
});
check('swipe right switches lane', swiped.laneAfterRight === 2, JSON.stringify(swiped));
check('swipe up jumps', swiped.jumped === true, JSON.stringify(swiped));

// Mobile pause + resume
await mp.tap('#pauseBtn');
await mp.waitForTimeout(400);
await mp.screenshot({ path: path.join(outDir, '11-mobile-pause.png') });
check('mobile pause works', await mp.evaluate(() => window.__game.state === 'paused'));
check('no console/page errors on mobile', merrors.length === 0, merrors.slice(0, 3).join(' | '));

// Landscape phone
const lctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const lp = await lctx.newPage();
await mp.close();
await lp.goto(url, { waitUntil: 'load', timeout: 90000 });
await lp.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 20000 });
await lp.waitForTimeout(1500);
await lp.screenshot({ path: path.join(outDir, '12-landscape-menu.png') });
await lp.tap('#playBtn');
await lp.waitForTimeout(2000);
await lp.screenshot({ path: path.join(outDir, '13-landscape-play.png') });

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:', failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
