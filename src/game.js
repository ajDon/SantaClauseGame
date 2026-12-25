import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { GIFT_PALETTE, Props } from './props.js';
import { SPAWN_Z, World } from './world.js';
import {
  animateBoy, animateSanta, createBoy, createSanta, resetBoy, resetSanta,
} from './characters.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { LANES, MAX_DT, clamp, damp, dampAngle, lerp, pick, rand, randInt } from './utils.js';

// ------------------------------------------------------------------ tuning
const START_SPEED = 15;
const MAX_SPEED = 29.5;
const MAX_GAP = 5.6;
const START_GAP = 4.75;
const GIFT_GAP = 0.085;
const HIT_GAP = 1.9;
const POWER_DURATION = 7;
const JUMP_V = 8.0;
const GRAVITY = -22;
const SLIDE_TIME = 0.8;
const INVULN_TIME = 1.65;
const MENU_SPEED = 5.2;
const MENU_GAP = 4.15;

const STORE_BEST = 'sleighBandit.best';
const STORE_MUTED = 'sleighBandit.muted';

const GIFT_HEX = GIFT_PALETTE.map((g) => g.color);
const SPARK_COLORS = [0xffd66b, 0xfff3c4, 0xffb13b, 0xffffff];
const SNOW_SPARKS = [0xffffff, 0xd6e8ff, 0xa9cdff];

function readStore(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* Storage may be blocked in private mode; the game works without it. */
  }
}

const wait = (seconds) => new Promise((resolve) => window.setTimeout(resolve, seconds * 1000));

export class Game {
  constructor({ loadingText = 'Warming up the sleigh…' } = {}) {
    this.canvas = document.getElementById('game');
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    document.body.classList.toggle('is-touch', this.isTouch);

    // --- Saved state
    this.bestScore = Number.parseInt(readStore(STORE_BEST, '0'), 10);
    if (!Number.isFinite(this.bestScore) || this.bestScore < 0) this.bestScore = 0;
    this.muted = readStore(STORE_MUTED, '0') === '1';

    // --- Core renderer / scene
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.isTouch ? 1.7 : 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setClearColor(0x06081b, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06081b);
    this.scene.fog = new THREE.Fog(0x35296f, 26, 192);

    this.camera = new THREE.PerspectiveCamera(56, 1, 0.1, 1000);
    this.camera.position.set(0, 5.1, 9.8);

    // --- World, characters
    this.props = new Props();
    this.world = new World(this.scene, this.props);
    this.boy = createBoy();
    this.santa = createSanta();
    this.scene.add(this.boy.root, this.santa.root);

    // --- Post processing (bloom gives lanterns, gifts and icicles their glow)
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.pixelRatio);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), this.isTouch ? 0.42 : 0.5, 0.62, 0.82);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // --- UI + audio
    this.ui = new UI(this.isTouch);
    this.ui.setMuted(this.muted);
    this.audio = new AudioEngine(this.muted);

    // --- Gameplay state
    this.state = 'loading';
    this.time = 0;
    this.lastTime = 0;
    this.frameHandle = 0;
    this.loadingDismissed = false;
    this.loadingFrames = 0;
    this.loadingText = loadingText;

    this.obstacles = [];
    this.pickups = [];
    this.bursts = [];

    // Camera state
    this.camPos = new THREE.Vector3(0, 4.6, 9.8);
    this.camLook = new THREE.Vector3(0, 2.0, -5);
    this.camSlideBlend = 0;
    this.camPowerBlend = 0;

    // Player physics / progress (fully initialised by resetRun)
    this.stats = { score: 0, gifts: 0, distance: 0 };
    this.baseSpeed = START_SPEED;
    this.speed = MENU_SPEED;
    this.targetLane = 1;
    this.x = 0;
    this.prevX = 0;
    this.targetX = 0;
    this.laneVel = 0;
    this.jumpY = 0;
    this.vy = 0;
    this.sliding = false;
    this.slideTimer = 0;
    this.gap = MENU_GAP;
    this.invuln = 0;
    this.stumbleTimer = 0;
    this.slowTimer = 0;
    this.powerTimer = 0;
    this.shake = 0;
    this.rows = 0;
    this.rowsSincePower = 0;
    this.nextPowerRow = 7;
    this.prevSpec = [null, null, null];
    this.distanceSinceRow = 0;
    this.nextRowGap = 15;
    this.collectCombo = 0;
    this.comboTimer = 0;
    this.runTime = 0;

    // Santa state
    this.santaX = -0.38;
    this.santaZ = MENU_GAP;
    this.santaPrevX = -0.38;

    // Caught state
    this.catchTimer = 0;
    this.catchShown = false;
    this.caughtReason = 'hit';

    // Input state
    this.swipe = null;

    this.loopBound = this.loop.bind(this);
    this.onResizeBound = this.onResize.bind(this);

    this.bindUI();
    this.bindInput();
    this.onResize();
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('orientationchange', this.onResizeBound);

    this.enterMenu(true);
  }

  // ===================================================================
  //  Boot / lifecycle
  // ===================================================================

  start() {
    this.lastTime = performance.now();
    this.frameHandle = requestAnimationFrame(this.loopBound);
  }

  onResize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const nextRatio = Math.min(window.devicePixelRatio || 1, this.isTouch ? 1.7 : 2);
    if (Math.abs(nextRatio - this.pixelRatio) > 0.01) {
      this.pixelRatio = nextRatio;
      this.renderer.setPixelRatio(nextRatio);
    }
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  loop(now) {
    this.frameHandle = requestAnimationFrame(this.loopBound);
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, MAX_DT);

    if (this.state !== 'paused') this.time += dt;

    switch (this.state) {
      case 'menu':
        this.updateMenu(dt);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'caught':
        this.updateCaught(dt);
        break;
      default:
        break;
    }

    this.composer.render();

    if (!this.loadingDismissed) {
      this.loadingFrames++;
      if (this.loadingFrames >= 2) {
        this.loadingDismissed = true;
        this.ui.dismissLoading();
      }
    }
  }

  // ===================================================================
  //  UI wiring
  // ===================================================================

  bindUI() {
    const on = (id, handler) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', handler);
    };
    on('playBtn', () => this.startRun());
    on('againBtn', () => this.startRun());
    on('restartBtn', () => this.startRun());
    on('resumeBtn', () => this.resumeGame());
    on('pauseBtn', () => this.pauseGame());
    on('soundBtn', () => this.toggleMute());
    on('quitBtn', () => this.enterMenu());
    on('menuBtn', () => this.enterMenu());

    // On-screen touch pad.
    document.querySelectorAll('.touch-btn').forEach((btn) => {
      const action = btn.dataset.action;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.state !== 'playing') return;
        if (action === 'left') this.moveLane(-1);
        else if (action === 'right') this.moveLane(1);
        else if (action === 'jump') this.jump();
        else if (action === 'slide') this.slide();
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  bindInput() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e), { passive: false });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.state !== 'playing') return;
      this.swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is best effort */
      }
    });
    const endSwipe = (e) => {
      const s = this.swipe;
      if (!s || s.id !== e.pointerId) return;
      this.swipe = null;
      if (this.state !== 'playing') return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      const elapsed = Math.max(1, performance.now() - s.t);
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      // Quick flicks or longer swipes both count; tiny jitter is ignored.
      if (Math.max(ax, ay) < 24) return;
      if (ax > ay) {
        this.moveLane(dx > 0 ? 1 : -1);
      } else if (elapsed < 900 || ay > 80) {
        if (dy < 0) this.jump();
        else this.slide();
      }
    };
    this.canvas.addEventListener('pointerup', endSwipe);
    this.canvas.addEventListener('pointercancel', () => {
      this.swipe = null;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('blur', () => {
      if (this.state === 'playing') this.pauseGame();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pauseGame();
    });
  }

  onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;

    if (code === 'KeyM') {
      e.preventDefault();
      this.toggleMute();
      return;
    }

    if (this.state === 'menu') {
      if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.startRun();
      }
      return;
    }

    if (this.state === 'caught') {
      if (!this.catchShown) return;
      if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space' || code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) this.startRun();
      } else if (code === 'Escape') {
        e.preventDefault();
        this.enterMenu();
      }
      return;
    }

    if (this.state === 'paused') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Enter' || code === 'NumpadEnter') {
        e.preventDefault();
        if (!e.repeat) this.resumeGame();
      } else if (code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) this.startRun();
      }
      return;
    }

    if (this.state !== 'playing') return;

    switch (code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        if (!e.repeat) this.moveLane(-1);
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        if (!e.repeat) this.moveLane(1);
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        e.preventDefault();
        if (!e.repeat) this.jump();
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        if (!e.repeat) this.slide();
        break;
      case 'KeyP':
      case 'Escape':
        e.preventDefault();
        if (!e.repeat) this.pauseGame();
        break;
      default:
        break;
    }
  }

  // ===================================================================
  //  Screens & flow
  // ===================================================================

  enterMenu(snap = false) {
    this.state = 'menu';
    this.audio.stopMusic();
    this.ui.setState('menu');
    this.ui.hideTutorial();
    this.ui.hideToast();
    this.clearDynamic();
    this.resetCharacters();
    this.resetRunData();
    this.baseSpeed = START_SPEED;
    this.speed = MENU_SPEED;
    this.gap = MENU_GAP;
    this.boy.root.position.set(0.3, 0, 0);
    this.santaX = -1.2;
    this.santaPrevX = -1.2;
    this.santaZ = MENU_GAP;
    this.santa.root.position.set(this.santaX, 0, this.santaZ);
    this.ui.showStart(this.bestScore);
    if (snap) {
      this.camPos.set(-1.75, 5.0, 10.95);
      this.camLook.set(-1.75, 1.95, -4.5);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }
  }

  startRun() {
    if (this.state === 'playing') return;
    this.audio.ensure();
    this.audio.stopMusic();
    this.state = 'playing';
    this.ui.setState('playing');
    this.ui.hideOverlays();
    this.resetCharacters();
    this.clearDynamic();
    this.resetRunData();
    this.seedRun();

    this.baseSpeed = START_SPEED;
    this.speed = START_SPEED;
    this.gap = START_GAP;
    this.boy.root.position.set(0, 0, 0);
    this.santaX = -1.05;
    this.santaPrevX = -1.05;
    this.santaZ = START_GAP;
    this.santa.root.position.set(this.santaX, 0, this.santaZ);

    // Snap the camera to the runner's opening framing.
    this.camSlideBlend = 0;
    this.camPowerBlend = 0;
    this.camPos.set(0, 5.55, 10.9);
    this.camLook.set(0, 1.55, -10.5);
    this.camera.fov = 57;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.collectCombo = 0;
    this.comboTimer = 0;
    this.runTime = 0;
    this.tutorialShownAt = 0;

    this.refreshHud(true);
    this.ui.showTutorial();
    this.ui.showToast('RUN! Grab the gifts, lose Santa!', 1.35, 'gold');
    this.audio.resumeMusic();
    this.audio.startMusic();
    this.lastTime = performance.now();
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.setState('paused');
    this.swipe = null;
    this.audio.pauseMusic();
    this.ui.showPause();
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.setState('playing');
    this.ui.hidePause();
    this.audio.resumeMusic();
    this.lastTime = performance.now();
  }

  toggleMute() {
    this.muted = !this.muted;
    this.audio.ensure();
    this.audio.setMuted(this.muted);
    this.ui.setMuted(this.muted);
    writeStore(STORE_MUTED, this.muted ? '1' : '0');
    if (!this.muted) this.audio.click();
    if (this.state === 'playing') {
      this.ui.showToast(this.muted ? 'Sound off' : 'Sound on', 0.8, '');
    }
  }

  // ===================================================================
  //  Run setup / reset
  // ===================================================================

  resetCharacters() {
    resetBoy(this.boy);
    resetSanta(this.santa);
    this.santa.root.rotation.set(0, 0, 0);
    this.boy.root.rotation.set(0, 0, 0);
  }

  resetRunData() {
    this.stats = { score: 0, gifts: 0, distance: 0 };
    this.targetLane = 1;
    this.x = 0;
    this.prevX = 0;
    this.targetX = 0;
    this.laneVel = 0;
    this.jumpY = 0;
    this.vy = 0;
    this.sliding = false;
    this.slideTimer = 0;
    this.invuln = 0;
    this.stumbleTimer = 0;
    this.slowTimer = 0;
    this.powerTimer = 0;
    this.shake = 0;
    this.rows = 0;
    this.rowsSincePower = 0;
    this.nextPowerRow = randInt(6, 8);
    this.prevSpec = [null, null, null];
    this.distanceSinceRow = 0;
    this.nextRowGap = 15;
    this.collectCombo = 0;
    this.comboTimer = 0;
    this.runTime = 0;
    this.catchTimer = 0;
    this.catchShown = false;
    this.caughtReason = 'hit';
    this.swipe = null;
    this.camSlideBlend = 0;
    this.camPowerBlend = 0;
  }

  clearDynamic() {
    for (const ob of this.obstacles) this.scene.remove(ob.group);
    for (const p of this.pickups) this.scene.remove(p.group);
    for (const b of this.bursts) this.scene.remove(b.mesh);
    this.obstacles.length = 0;
    this.pickups.length = 0;
    this.bursts.length = 0;
  }

  // ===================================================================
  //  Player actions
  // ===================================================================

  moveLane(dir) {
    if (this.state !== 'playing') return;
    const next = clamp(this.targetLane + dir, 0, 2);
    if (next === this.targetLane) return;
    this.targetLane = next;
    this.audio.lane();
  }

  jump() {
    if (this.state !== 'playing') return;
    if (this.jumpY > 0.001) return;
    this.sliding = false;
    this.slideTimer = 0;
    this.vy = JUMP_V;
    this.jumpY = 0.001;
    this.audio.jump();
  }

  slide() {
    if (this.state !== 'playing') return;
    this.sliding = true;
    this.slideTimer = SLIDE_TIME;
    if (this.jumpY > 0.001) {
      // Fast-fall out of a jump so a late slide still saves you.
      this.vy = Math.min(this.vy, -15);
    }
    this.audio.slide();
  }

  // ===================================================================
  //  Row generation
  // ===================================================================

  computeNextRowGap() {
    const d = clamp(this.stats.distance / 1500, 0, 1);
    const seconds = lerp(0.92, 0.64, d);
    return this.baseSpeed * seconds;
  }

  specCompatible(prev, spec) {
    for (let lane = 0; lane < 3; lane++) {
      const a = prev[lane];
      const b = spec[lane];
      if ((a === 'low' && b === 'high') || (a === 'high' && b === 'low')) return false;
    }
    return true;
  }

  rollObstacleType(d, idx) {
    if (idx < 3) return Math.random() < 0.64 ? 'low' : 'high';
    const wLow = 0.42;
    const wHigh = 0.32;
    const wBlock = 0.14 + 0.16 * d;
    const r = Math.random() * (wLow + wHigh + wBlock);
    if (r < wLow) return 'low';
    if (r < wLow + wHigh) return 'high';
    return 'block';
  }

  rollRowSpec(d, idx) {
    const patterns = [
      ['single', 3.1],
      ['pair', 1.25 + 2.3 * d],
      ['allLow', d > 0.08 ? 0.45 + 0.6 * d : 0],
      ['allHigh', d > 0.24 ? 0.3 + 0.45 * d : 0],
    ];
    let total = 0;
    for (const p of patterns) total += p[1];
    let r = Math.random() * total;
    let pattern = 'single';
    for (const p of patterns) {
      r -= p[1];
      if (r <= 0) {
        pattern = p[0];
        break;
      }
    }

    const spec = [null, null, null];
    if (pattern === 'single') {
      spec[randInt(0, 2)] = this.rollObstacleType(d, idx);
    } else if (pattern === 'pair') {
      const free = randInt(0, 2);
      const types = d > 0.12
        ? ['low', 'low', 'high', 'high', 'block', 'block']
        : ['low', 'low', 'high', 'high', 'block'];
      for (let lane = 0; lane < 3; lane++) {
        if (lane !== free) spec[lane] = pick(types);
      }
    } else if (pattern === 'allLow') {
      spec[0] = spec[1] = spec[2] = 'low';
    } else {
      spec[0] = spec[1] = spec[2] = 'high';
    }
    return spec;
  }

  generateRowSpec() {
    const idx = this.rows;
    this.rows++;
    const prev = this.prevSpec;

    // The opening two rows are a friendly jump-then-slide tutorial.
    if (idx === 0) {
      const spec = [null, 'low', null];
      this.prevSpec = spec;
      return spec;
    }
    if (idx === 1) {
      const spec = [null, 'high', null];
      this.prevSpec = spec;
      return spec;
    }

    const progress = clamp((this.stats.distance - 40 + idx * 15) / 1600, 0, 1);
    for (let attempt = 0; attempt < 18; attempt++) {
      const spec = this.rollRowSpec(progress, idx);
      if (this.specCompatible(prev, spec)) {
        this.prevSpec = spec;
        return spec;
      }
    }

    // Extremely unlikely fallback: find any simple single obstacle that fits.
    for (const lane of [0, 1, 2]) {
      const spec = [null, null, null];
      spec[lane] = 'low';
      if (this.specCompatible(prev, spec)) {
        this.prevSpec = spec;
        return spec;
      }
    }
    const empty = [null, null, null];
    this.prevSpec = empty;
    return empty;
  }

  spawnRowAt(z, spec) {
    const types = ['low', 'high', 'block'];
    for (let lane = 0; lane < 3; lane++) {
      const type = spec[lane];
      if (!type) continue;
      let group;
      if (type === 'low') group = this.props.createLowObstacle();
      else if (type === 'high') group = this.props.createHighObstacle();
      else group = this.props.createBlockObstacle(randInt(0, 1));
      const x = LANES[lane];
      group.position.set(x, 0, z);
      this.scene.add(group);
      this.obstacles.push({
        group, type, lane, x, z, prevZ: z,
        hit: false, cleared: false, knockVy: 0, knockVx: 0, knockSpin: 0,
      });
    }

    // Gift layouts & power-up placement for this row.
    const lowLanes = [];
    const freeLanes = [];
    const openLanes = [];
    for (let lane = 0; lane < 3; lane++) {
      if (spec[lane] === 'low') lowLanes.push(lane);
      if (!spec[lane]) freeLanes.push(lane);
      if (spec[lane] !== 'block') openLanes.push(lane);
    }

    this.rowsSincePower++;
    if (this.rowsSincePower >= this.nextPowerRow) {
      const lane = freeLanes.length ? pick(freeLanes) : pick(openLanes);
      this.spawnPickup('power', lane, z - 2.6, 1.55);
      this.rowsSincePower = 0;
      this.nextPowerRow = randInt(6, 9);
    }

    if (lowLanes.length > 0 && Math.random() < 0.64) {
      // A rainbow gift arc over a jumpable crate: collect it on the way up and down.
      const lane = pick(lowLanes);
      const offsets = [4.3, 2.15, 0, -2.15, -4.3];
      const heights = [1.34, 2.22, 2.72, 2.22, 1.34];
      const start = randInt(0, GIFT_PALETTE.length - 1);
      for (let i = 0; i < offsets.length; i++) {
        this.spawnGift(lane, z + offsets[i], heights[i], (start + i) % GIFT_PALETTE.length);
      }
    } else {
      const lane = pick(freeLanes.length ? freeLanes : openLanes);
      const start = randInt(0, GIFT_PALETTE.length - 1);
      for (let i = 0; i < 4; i++) {
        this.spawnGift(lane, z + 4.6 - i * 2.7, 1.3, (start + i) % GIFT_PALETTE.length);
      }
    }
  }

  spawnPickup(type, lane, z, baseY, colorIndex = null) {
    let group;
    let idx = null;
    if (type === 'power') {
      group = this.props.createPowerPickup();
      group.scale.setScalar(1.02);
    } else {
      idx = colorIndex ?? randInt(0, GIFT_PALETTE.length - 1);
      group = this.props.createGift(idx);
      group.scale.setScalar(1.08);
    }
    const x = LANES[lane];
    group.position.set(x, baseY, z);
    this.scene.add(group);
    const pickup = {
      group, type, lane, x, baseY, z, prevZ: z,
      phase: rand(0, Math.PI * 2), collected: false, colorIndex: idx,
    };
    this.pickups.push(pickup);
    return pickup;
  }

  spawnGift(lane, z, baseY = 1.3, colorIndex = null) {
    return this.spawnPickup('gift', lane, z, baseY, colorIndex);
  }

  seedRun() {
    this.rows = 0;
    this.rowsSincePower = 0;
    this.nextPowerRow = randInt(6, 8);
    this.prevSpec = [null, null, null];

    // Opening trail of presents in the middle lane.
    for (let i = 0; i < 5; i++) {
      this.spawnGift(1, -22 - i * 3.2, 1.3, i % GIFT_PALETTE.length);
    }

    // Pre-fill rows from the starting area into the fog.
    let z = -48;
    let guard = 0;
    while (guard++ < 16) {
      const spec = this.generateRowSpec();
      this.spawnRowAt(z, spec);
      const g = this.computeNextRowGap();
      const nextZ = z - g;
      if (nextZ < SPAWN_Z + g * 0.8) break;
      z = nextZ;
    }
    this.nextRowGap = this.computeNextRowGap();
    this.distanceSinceRow = this.nextRowGap; // stream the next row in right away
  }

  // ===================================================================
  //  HUD helpers
  // ===================================================================

  refreshHud() {
    const gapPct = clamp(this.gap / MAX_GAP, 0, 1) * 100;
    this.ui.updateHud({
      score: this.stats.score,
      gifts: this.stats.gifts,
      distance: this.stats.distance,
      gapPct,
      powerTimer: this.state === 'caught' ? 0 : this.powerTimer,
      powerDuration: POWER_DURATION,
    });
  }

  burst(x, y, z, colors, count, power = 3.2, size = 1) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.props.geo.octa, this.props.sparkMaterial(pick(colors)));
      mesh.position.set(x + rand(-0.25, 0.25), y + rand(-0.15, 0.3), z + rand(-0.2, 0.2));
      mesh.scale.setScalar(rand(0.45, 1.05) * size);
      mesh.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
      this.scene.add(mesh);
      this.bursts.push({
        mesh,
        vx: rand(-1, 1) * power,
        vy: rand(0.45, 1.5) * power,
        vz: rand(-0.6, 1.1) * power,
        rx: rand(-7, 7), ry: rand(-7, 7),
        life: rand(0.34, 0.62), maxLife: 0.62,
      });
    }
  }

  // ===================================================================
  //  Main updates
  // ===================================================================

  updateMenu(dt) {
    this.speed = damp(this.speed, MENU_SPEED, 2.5, dt);
    this.world.update(dt, this.speed, this.time, this.camera);

    // Attract-mode jog down the centre lane.
    this.boy.root.position.set(0.3, 0, 0);
    animateBoy(this.boy, dt, {
      speed: 8.6, time: this.time, laneVel: 0, jumping: false, sliding: false,
      stumble: 0, power: 0, caught: false, blink: false,
    });

    const prevSantaX = this.santaX;
    this.santaX = damp(this.santaX, -1.2, 5, dt);
    this.santaZ = MENU_GAP;
    this.santa.root.position.set(this.santaX, 0, this.santaZ);
    animateSanta(this.santa, dt, {
      speed: 8.4, time: this.time, reach: 0,
      laneVel: dt > 0 ? (this.santaX - prevSantaX) / dt : 0, caught: false,
    });

    this.updateCamera(dt, 'menu');
    this.updateBursts(dt, 0);
  }

  updatePlaying(dt) {
    this.runTime += dt;

    // ---- timers
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.stumbleTimer > 0) this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.collectCombo = 0;
    }
    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) {
        this.slideTimer = 0;
        this.sliding = false;
      }
    }
    if (this.powerTimer > 0) {
      this.powerTimer -= dt;
      if (this.powerTimer <= 0) this.endPower();
    }

    // ---- jump physics
    if (this.jumpY > 0 || this.vy > 0) {
      this.vy += GRAVITY * dt;
      this.jumpY += this.vy * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.vy = 0;
      }
    }

    // ---- lateral lane glide
    this.prevX = this.x;
    this.targetX = LANES[this.targetLane];
    this.x = damp(this.x, this.targetX, 13.5, dt);
    if (Math.abs(this.x - this.targetX) < 0.004) this.x = this.targetX;
    this.laneVel = dt > 0 ? (this.x - this.prevX) / dt : 0;

    // ---- speed keeps climbing the further you run
    this.baseSpeed = Math.min(
      MAX_SPEED,
      START_SPEED + (MAX_SPEED - START_SPEED) * (1 - Math.exp(-this.stats.distance / 1500))
    );
    const slowFactor = this.slowTimer > 0 ? 0.58 : 1;
    const powerFactor = this.powerTimer > 0 ? 1.1 : 1;
    this.speed = this.baseSpeed * slowFactor * powerFactor;
    const dz = this.speed * dt;
    this.stats.distance += dz;

    // ---- Santa slowly closes in unless you keep feeding him gifts
    if (this.powerTimer <= 0) {
      this.gap -= (0.028 + this.baseSpeed * 0.0012) * dt;
    }
    if (this.gap <= 0) {
      this.gap = 0;
      this.refreshHud();
      this.catchUp('tired');
      return;
    }

    // ---- score
    const mult = this.powerTimer > 0 ? 2 : 1;
    this.stats.score += dz * mult;

    // ---- scroll world and stream obstacle rows
    this.moveDynamic(dz, dt);
    this.distanceSinceRow += dz;
    if (this.distanceSinceRow >= this.nextRowGap) {
      this.distanceSinceRow -= this.nextRowGap;
      this.spawnRowAt(SPAWN_Z, this.generateRowSpec());
      this.nextRowGap = this.computeNextRowGap();
    }

    // ---- collisions
    if (this.invuln <= 0) {
      this.checkObstacles();
      if (this.state !== 'playing') return;
    }
    this.checkPickups(dt);

    // ---- environment
    this.world.update(dt, this.speed, this.time, this.camera);
    this.updateBursts(dt, dz);

    // ---- characters
    this.boy.root.position.set(this.x, this.jumpY, 0);
    const blink = this.invuln > 0.65 && Math.floor(this.time * 24) % 2 === 0;
    animateBoy(this.boy, dt, {
      speed: this.speed,
      time: this.time,
      laneVel: this.laneVel,
      jumping: this.jumpY > 0.02,
      sliding: this.sliding,
      stumble: clamp(this.stumbleTimer / 0.5, 0, 1),
      power: this.powerTimer,
      caught: false,
      blink,
    });
    this.updateSanta(dt, false);
    this.updateCamera(dt, 'playing');

    // ---- HUD
    if (this.ui.tutorialOn && (this.runTime > 11 || this.stats.distance > 210 || this.powerTimer > 0)) {
      this.ui.hideTutorial();
    }
    this.refreshHud();
  }

  moveDynamic(dz, dt) {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.prevZ = ob.z;
      ob.z += dz;
      ob.group.position.z = ob.z;
      if (ob.hit) {
        // Knocked obstacles tumble away behind the runner.
        ob.knockVy -= 22 * dt;
        ob.group.position.y += ob.knockVy * dt;
        ob.group.position.x += ob.knockVx * dt;
        ob.group.rotation.x += ob.knockSpin * dt;
        ob.group.rotation.z += ob.knockSpin * 0.7 * dt;
        if (ob.z > 14 || ob.group.position.y < -4) {
          this.scene.remove(ob.group);
          this.obstacles.splice(i, 1);
        }
      } else if (ob.z > 11) {
        this.scene.remove(ob.group);
        this.obstacles.splice(i, 1);
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.prevZ = p.z;
      p.z += dz;
      p.group.position.z = p.z;
      if (p.z > 11) {
        this.scene.remove(p.group);
        this.pickups.splice(i, 1);
      }
    }
  }

  updateBursts(dt, dz) {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        this.bursts.splice(i, 1);
        continue;
      }
      b.vy -= 10.5 * dt;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt + dz * 0.35;
      b.mesh.rotation.x += b.rx * dt;
      b.mesh.rotation.y += b.ry * dt;
      b.mesh.scale.multiplyScalar(Math.pow(0.06, dt));
    }
  }

  // ===================================================================
  //  Collisions & pickups
  // ===================================================================

  checkObstacles() {
    for (const ob of this.obstacles) {
      if (ob.hit || ob.cleared) continue;
      const zT = ob.type === 'high' ? 0.42 : 0.56;
      // Swept test so even a slow frame cannot tunnel through an obstacle.
      if (ob.prevZ > zT || ob.z < -zT) continue;
      const xT = ob.type === 'high' ? 0.95 : 0.9;
      if (Math.abs(this.x - ob.x) > xT) continue;

      let hit = false;
      if (ob.type === 'low') {
        hit = this.jumpY < 0.68;
      } else if (ob.type === 'high') {
        hit = !(this.sliding && this.jumpY < 0.6);
      } else {
        hit = true;
      }

      if (hit) {
        this.onHit(ob);
        if (this.state !== 'playing') return;
      } else {
        ob.cleared = true;
        if (ob.type === 'low' && this.jumpY > 0.68) {
          // Reward a clean leap with a tiny puff of snow at ground level.
          if (Math.random() < 0.65) this.burst(ob.x, 0.25, 0.4, SNOW_SPARKS, 4, 1.9, 0.8);
        }
      }
    }
  }

  onHit(ob) {
    ob.hit = true;
    ob.knockVy = rand(3.6, 5.0);
    ob.knockVx = rand(-2.4, 2.4);
    ob.knockSpin = rand(-5, 5);

    this.gap -= HIT_GAP;
    this.invuln = INVULN_TIME;
    this.stumbleTimer = 0.5;
    this.slowTimer = 0.95;
    this.shake = 0.9;
    this.collectCombo = 0;
    this.comboTimer = 0;

    this.audio.hit();
    this.ui.flash('damage');
    this.burst(ob.x, 1.15, Math.min(ob.z, 0.2), SNOW_SPARKS.concat(GIFT_HEX), 14, 3.4, 1.05);

    if (this.gap <= 0) {
      this.gap = 0;
      this.refreshHud();
      this.catchUp('hit');
      return;
    }

    this.gap = Math.min(this.gap, MAX_GAP);
    if (this.gap < 1.5) {
      this.ui.showToast("Santa's right on your heels! Run!", 1.45, 'danger');
    } else if (ob.type === 'high') {
      this.ui.showToast('Bonk! Slide under candy arches!', 1.15, 'danger');
    } else if (ob.type === 'low') {
      this.ui.showToast('Ouch! Jump over the crates!', 1.15, 'danger');
    } else {
      this.ui.showToast('Oof! Dodge the big ones!', 1.15, 'danger');
    }
  }

  checkPickups(dt) {
    const powerOn = this.powerTimer > 0;
    const playerCenterY = this.jumpY + (this.sliding && this.jumpY < 0.2 ? 0.55 : 1.15);

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];

      // Idle animation.
      if (p.type === 'gift') {
        p.group.rotation.y = this.time * 1.8 + p.phase;
        p.group.rotation.z = Math.sin(this.time * 2.1 + p.phase) * 0.1;
      } else {
        p.group.rotation.y = Math.sin(this.time * 1.9 + p.phase) * 0.62;
        p.group.rotation.z += dt * 0.7;
        for (const child of p.group.children) {
          if (child.userData.isRing) {
            child.rotation.z += dt * 1.4;
            const s = 1 + Math.sin(this.time * 5 + p.phase) * 0.08;
            child.scale.set(s, s, 1);
          } else if (child.userData.orbit) {
            child.position.x = child.userData.orbit * 0.74 * Math.cos(this.time * 2.5 + p.phase);
            child.position.y = child.userData.orbit * 0.74 * Math.sin(this.time * 2.5 + p.phase);
          }
        }
      }

      // Magnet: during Star Cookie Rush, gifts curve across lanes into the boy.
      if (powerOn && p.type === 'gift' && p.z > -16 && p.z < 2.2) {
        const pull = 1 - Math.exp(-8.5 * dt);
        p.x = lerp(p.x, this.x, pull);
        p.baseY = lerp(p.baseY, this.jumpY + 1.1, pull);
        p.group.position.x = p.x;
      }

      p.group.position.y = p.baseY + Math.sin(this.time * 3.1 + p.phase) * 0.12;

      const dx = Math.abs(p.x - this.x);
      const dy = Math.abs(p.baseY - playerCenterY);
      const swept = p.prevZ <= 0.9 && p.z >= -0.9;
      const xLimit = p.type === 'power' ? 1.08 : 0.96;
      const yLimit = p.type === 'power' ? 1.55 : 1.32;
      let collect = swept && dx < xLimit && dy < yLimit;

      // Magnetised gifts that were pulled in slightly late still count.
      if (!collect && powerOn && p.type === 'gift' && p.z > -1.15 && p.z < 1.7 && dx < 0.8) {
        collect = true;
      }

      if (collect) {
        this.scene.remove(p.group);
        this.pickups.splice(i, 1);
        if (p.type === 'power') this.collectPower(p);
        else this.collectGift(p);
      }
    }
  }

  collectGift(p) {
    const mult = this.powerTimer > 0 ? 2 : 1;
    this.stats.gifts += 1;
    this.stats.score += 25 * mult;
    this.gap = Math.min(MAX_GAP, this.gap + GIFT_GAP);
    this.collectCombo += 1;
    this.comboTimer = 2.6;
    this.audio.collect(this.collectCombo - 1);

    const colors = [SPARK_COLORS[0], SPARK_COLORS[1], GIFT_HEX[p.colorIndex]];
    this.burst(p.x, Math.max(0.9, p.baseY), 0.1, colors, 5, 2.2, 0.72);

    if (this.collectCombo > 0 && this.collectCombo % 10 === 0) {
      const bonus = 100 * mult;
      this.stats.score += bonus;
      this.ui.showToast(`${this.collectCombo}-gift streak! +${bonus}`, 1.15, 'gold');
    }
  }

  collectPower(p) {
    this.powerTimer = POWER_DURATION;
    this.gap = Math.min(MAX_GAP, this.gap + 1.35);
    this.stats.score += 75;
    this.audio.power();
    this.ui.flash('gold');
    this.ui.hideTutorial();
    this.ui.showToast('STAR COOKIE! x2 gifts + gift magnet', 1.7, 'gold');
    this.burst(p.x, 1.6, 0.1, SPARK_COLORS, 22, 4.6, 1.05);
  }

  endPower() {
    this.powerTimer = 0;
    if (this.state === 'playing') {
      const pct = this.gap / MAX_GAP;
      if (pct > 0.34) this.ui.showToast('Star Cookie Rush ended', 0.95, '');
    }
  }

  // ===================================================================
  //  Getting caught
  // ===================================================================

  catchUp(reason = 'hit') {
    if (this.state !== 'playing') return;
    this.state = 'caught';
    this.caughtReason = reason;
    this.ui.setState('caught');
    this.catchTimer = 0;
    this.catchShown = false;
    this.gap = 0.95;
    this.powerTimer = 0;
    this.sliding = false;
    this.slideTimer = 0;
    this.swipe = null;
    this.shake = Math.max(this.shake, 0.65);
    this.audio.stopMusic();
    this.audio.caught();
    this.ui.hideTutorial();
    this.ui.hideToast();
    this.refreshHud();
  }

  updateCaught(dt) {
    this.catchTimer += dt;

    // Brake the world to a halt while Santa lunges for the sack.
    this.speed = damp(this.speed, 0, 3.4, dt);
    const dz = this.speed * dt;
    this.moveDynamic(dz, dt);
    this.world.update(dt, this.speed, this.time, this.camera);
    this.updateBursts(dt, dz);

    if (this.jumpY > 0 || this.vy > 0) {
      this.vy += GRAVITY * 1.25 * dt;
      this.jumpY = Math.max(0, this.jumpY + this.vy * dt);
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.vy = 0;
      }
    }

    this.boy.root.position.set(this.x, this.jumpY, 0);

    const prevSantaX = this.santaX;
    this.santaX = damp(this.santaX, this.x, 9, dt);
    this.santaZ = damp(this.santaZ, 1.12, 8, dt);
    this.santa.root.position.set(this.santaX, 0, this.santaZ);
    const santaVel = dt > 0 ? (this.santaX - prevSantaX) / dt : 0;

    animateBoy(this.boy, dt, {
      speed: 0, time: this.time, laneVel: 0, jumping: false, sliding: false,
      stumble: 0, power: 0, caught: true, blink: false,
    });
    animateSanta(this.santa, dt, {
      speed: 0, time: this.time, reach: 1, laneVel: santaVel, caught: true,
    });
    this.updateCamera(dt, 'caught');
    this.refreshHud();

    if (!this.catchShown && this.catchTimer > 0.9) {
      this.catchShown = true;
      this.showCaught();
    }
  }

  showCaught() {
    const scoreInt = Math.floor(this.stats.score);
    const dist = Math.floor(this.stats.distance);
    const isNewBest = scoreInt > this.bestScore;
    if (isNewBest) {
      this.bestScore = scoreInt;
      writeStore(STORE_BEST, this.bestScore);
    }

    let line;
    if (isNewBest) {
      line = `A new personal best! You slipped away with ${this.stats.gifts} gifts before Santa caught you at ${dist} m.`;
    } else if (this.caughtReason === 'tired') {
      line = `Santa didn't even need to grab you — your lead melted away at ${dist} m. Collect more gifts to stay ahead!`;
    } else {
      line = pick([
        `Santa caught up at ${dist} m — but what a haul!`,
        `The big guy got his gifts back at ${dist} m. Time for another getaway!`,
        `So close! ${this.stats.gifts} gifts and ${dist} m before Santa grabbed the sack.`,
      ]);
    }

    this.ui.showCaught({
      score: this.stats.score,
      distance: this.stats.distance,
      gifts: this.stats.gifts,
      best: this.bestScore,
      isNewBest,
      line,
    });
    this.refreshHud();
  }

  // ===================================================================
  //  Santa & camera
  // ===================================================================

  updateSanta(dt) {
    const prevX = this.santaX;
    // Santa trails slightly to the left so the runner stays readable even when he's close.
    const targetX = this.x * 0.88 - 1.05;
    this.santaX = damp(this.santaX, targetX, 6.5, dt);
    const targetZ = clamp(this.gap, 1.0, 6.2);
    this.santaZ = damp(this.santaZ, targetZ, this.invuln > 0 ? 10 : 7, dt);
    const laneVel = dt > 0 ? (this.santaX - prevX) / dt : 0;

    this.santa.root.position.set(this.santaX, 0, this.santaZ);
    const reach = clamp(1 - (this.gap - 0.95) / 1.65, 0, 1);
    animateSanta(this.santa, dt, {
      speed: this.speed, time: this.time, reach, laneVel, caught: false,
    });
  }

  updateCamera(dt, mode, snap = false) {
    const cam = this.camera;
    const mix = (current, target, lambda) => (snap ? target : damp(current, target, lambda, dt));
    this.camRoll = this.camRoll || 0;

    if (mode === 'menu') {
      const wide = cam.aspect > 1.05;
      const shift = wide ? -1.85 : 0;
      const tx = shift + Math.sin(this.time * 0.32) * 0.35;
      const ty = 5.0 + Math.sin(this.time * 0.47) * 0.14;
      const tz = wide ? 10.95 : 11.5;
      this.camPos.x = mix(this.camPos.x, tx, 2.2 * (dt > 0 ? 1 : 0.2));
      this.camPos.y = mix(this.camPos.y, ty, 2.2);
      this.camPos.z = mix(this.camPos.z, tz, 2.2);
      this.camLook.x = mix(this.camLook.x, shift + Math.sin(this.time * 0.3) * 0.28, 2.0);
      this.camLook.y = mix(this.camLook.y, 1.95, 2.0);
      this.camLook.z = mix(this.camLook.z, -4.5, 2.0);
      cam.position.copy(this.camPos);
      cam.lookAt(this.camLook);
      cam.rotation.z = Math.sin(this.time * 0.35) * 0.012;
      cam.fov = mix(cam.fov, wide ? 57 : 60, 2.0);
      cam.updateProjectionMatrix();
      return;
    }

    if (mode === 'playing') {
      this.camSlideBlend = damp(this.camSlideBlend, this.sliding ? 1 : 0, 10, dt);
      this.camPowerBlend = damp(this.camPowerBlend, this.powerTimer > 0 ? 1 : 0, 5, dt);
      const speedN = clamp((this.baseSpeed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1);
      const sB = this.camSlideBlend;
      const pB = this.camPowerBlend;

      const tx = this.x * 0.46;
      const ty = 5.55 + this.jumpY * 0.14 - sB * 0.35;
      const tz = 10.9 + speedN * 0.45 - pB * 0.5;
      this.camPos.x = damp(this.camPos.x, tx, 6.5, dt);
      this.camPos.y = damp(this.camPos.y, ty, 5.5, dt);
      this.camPos.z = damp(this.camPos.z, tz, 3.2, dt);

      const lookX = this.x * 0.62;
      const lookY = 1.55 + this.jumpY * 0.1 - sB * 0.55;
      const lookZ = -10.5 - speedN * 1.2;
      this.camLook.x = damp(this.camLook.x, lookX, 7, dt);
      this.camLook.y = damp(this.camLook.y, lookY, 6, dt);
      this.camLook.z = damp(this.camLook.z, lookZ, 3.2, dt);

      this.shake = Math.max(0, this.shake - dt * 2.4);
      const sh = this.shake * this.shake;
      cam.position.set(
        this.camPos.x + Math.sin(this.time * 97) * 0.3 * sh,
        this.camPos.y + Math.sin(this.time * 123 + 1) * 0.24 * sh,
        this.camPos.z + Math.cos(this.time * 81) * 0.16 * sh
      );
      cam.lookAt(
        this.camLook.x + Math.sin(this.time * 71) * 0.1 * sh,
        this.camLook.y,
        this.camLook.z
      );
      const roll = -clamp(this.laneVel * 0.0075, -0.04, 0.04) + Math.sin(this.time * 64) * 0.012 * sh;
      this.camRoll = dampAngle(this.camRoll, roll, 7, dt);
      cam.rotation.z = this.camRoll;

      const targetFov = 57 + pB * 5.5 + speedN * 2.2 - sB * 0.6;
      cam.fov = damp(cam.fov, targetFov, 4, dt);
      cam.updateProjectionMatrix();
      return;
    }

    // Caught: swing around to a close, dramatic framing of the culprit.
    const portrait = cam.aspect < 0.82;
    const tx = this.x + (portrait ? 1.0 : 2.15);
    const ty = portrait ? 3.05 : 2.8;
    const tz = portrait ? 6.5 : 5.45;
    this.camPos.x = damp(this.camPos.x, tx, 2.5, dt);
    this.camPos.y = damp(this.camPos.y, ty, 2.5, dt);
    this.camPos.z = damp(this.camPos.z, tz, 2.5, dt);
    const lookX = this.x * 0.25;
    const lookY = 1.55 + this.jumpY * 0.25;
    const lookZ = 0.95;
    this.camLook.x = damp(this.camLook.x, lookX, 3, dt);
    this.camLook.y = damp(this.camLook.y, lookY, 3, dt);
    this.camLook.z = damp(this.camLook.z, lookZ, 3, dt);

    this.shake = Math.max(0, this.shake - dt * 1.8);
    const sh = this.shake * this.shake;
    cam.position.set(
      this.camPos.x + Math.sin(this.time * 93) * 0.12 * sh,
      this.camPos.y + Math.sin(this.time * 117 + 1) * 0.1 * sh,
      this.camPos.z
    );
    cam.lookAt(this.camLook);
    this.camRoll = dampAngle(this.camRoll, 0.022, 3, dt);
    cam.rotation.z = this.camRoll;
    cam.fov = damp(cam.fov, 53.5, 3, dt);
    cam.updateProjectionMatrix();
  }
}
