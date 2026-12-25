import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, damp, dampAngle, lerp } from './utils.js';

const std = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...extra });

function part(parent, geometry, material, position = [0, 0, 0], options = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  if (options.scale) mesh.scale.set(...(Array.isArray(options.scale) ? options.scale : [options.scale, options.scale, options.scale]));
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? false;
  parent.add(mesh);
  return mesh;
}

const rbox = (w, h, d, radius = 0.08, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, radius);
const capsule = (radius, mid, seg = 10) => new THREE.CapsuleGeometry(radius, mid, 5, seg);

// =====================================================================
//  THE BOY — a cheerful thief in a blue parka with a sack of loot
// =====================================================================

export function createBoy() {
  const M = {
    jacket: std(0x2379ea, { roughness: 0.7 }),
    jacketDark: std(0x1554b4, { roughness: 0.75 }),
    jeans: std(0x26365f, { roughness: 0.85 }),
    skin: std(0xf3bb91, { roughness: 0.72 }),
    skinShade: std(0xe9a37b, { roughness: 0.75 }),
    blush: std(0xf08f86, { roughness: 0.8 }),
    hair: std(0x4a2a1c, { roughness: 0.9 }),
    beanie: std(0xffcf3f, { roughness: 0.78 }),
    beanieBand: std(0xf2b62d, { roughness: 0.82 }),
    fur: std(0xf5f1e8, { roughness: 0.95 }),
    scarf: std(0xffd23f, { roughness: 0.82 }),
    boot: std(0x4b2c1b, { roughness: 0.8 }),
    sole: std(0x1d1512, { roughness: 0.9 }),
    sack: std(0x7c1c30, { roughness: 0.98 }),
    sackPatch: std(0xb08a5c, { roughness: 0.95 }),
    gold: std(0xffc94d, { roughness: 0.34, metalness: 0.45, emissive: 0x8a5200, emissiveIntensity: 0.3 }),
    green: std(0x2ed08b, { roughness: 0.45, emissive: 0x0b7a4d, emissiveIntensity: 0.25 }),
    orange: std(0xff9b45, { roughness: 0.45, emissive: 0x9c4300, emissiveIntensity: 0.22 }),
    pink: std(0xff5d8f, { roughness: 0.5 }),
    eyeWhite: std(0xffffff, { roughness: 0.4 }),
    eyeDark: std(0x1d1b25, { roughness: 0.35 }),
    mouth: std(0x7e3b32, { roughness: 0.8 }),
  };

  const root = new THREE.Group();
  root.name = 'Boy';
  const body = new THREE.Group();
  root.add(body);

  // ---- Legs
  const legs = {};
  for (const [name, sx] of [['left', -1], ['right', 1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.19, 1.0, 0);
    part(pivot, capsule(0.128, 0.46), M.jeans, [0, -0.3, 0]);
    part(pivot, rbox(0.24, 0.26, 0.39, 0.09, 3), M.boot, [0, -0.84, -0.075]);
    part(pivot, rbox(0.255, 0.075, 0.405, 0.035, 2), M.sole, [0, -0.955, -0.075]);
    part(pivot, new THREE.TorusGeometry(0.11, 0.035, 6, 12), M.scarf, [0, -0.68, 0], { rotation: [Math.PI / 2, 0, 0] });
    body.add(pivot);
    legs[name] = pivot;
  }

  // ---- Hips, torso and parka details
  part(body, rbox(0.6, 0.3, 0.4, 0.13, 3), M.jeans, [0, 0.99, 0]);
  part(body, rbox(0.68, 0.78, 0.44, 0.17, 4), M.jacket, [0, 1.41, 0]);
  part(body, rbox(0.71, 0.11, 0.47, 0.05, 2), M.fur, [0, 1.02, 0]);
  // Back panel seam & pocket hint on the parka.
  part(body, rbox(0.3, 0.34, 0.04, 0.03, 2), M.jacketDark, [0, 1.38, 0.225], { castShadow: false });

  // ---- Scarf
  part(body, new THREE.TorusGeometry(0.235, 0.088, 8, 20), M.scarf, [0, 1.82, 0], { rotation: [Math.PI / 2, 0, 0] });
  const scarfTail = part(body, rbox(0.17, 0.54, 0.07, 0.05, 2), M.scarf, [-0.25, 1.56, 0.22]);
  scarfTail.rotation.z = 0.2;
  part(scarfTail, rbox(0.17, 0.06, 0.075, 0.03, 1), M.fur, [0, -0.28, 0], { castShadow: false });

  // ---- Arms
  const arms = {};
  for (const [name, sx] of [['left', -1], ['right', 1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.47, 1.69, 0.02);
    pivot.rotation.z = sx * 0.2;
    part(pivot, capsule(0.108, 0.32), M.jacket, [0, -0.21, 0]);
    part(pivot, new THREE.CylinderGeometry(0.125, 0.135, 0.11, 12), M.fur, [0, -0.43, 0]);
    part(pivot, new THREE.SphereGeometry(0.115, 14, 10), M.skin, [0, -0.54, 0]);
    body.add(pivot);
    arms[name] = pivot;
  }

  // ---- Head and beanie
  const head = new THREE.Group();
  head.position.set(0, 2.13, 0);
  body.add(head);
  part(head, new THREE.SphereGeometry(0.31, 22, 16), M.hair, [0, 0.04, 0.025], { scale: [1, 0.96, 1] });
  part(head, new THREE.SphereGeometry(0.29, 22, 18), M.skin, [0, 0, -0.03], { scale: [1, 1, 0.96] });
  // Ears.
  for (const sx of [-1, 1]) {
    part(head, new THREE.SphereGeometry(0.068, 12, 10), M.skinShade, [sx * 0.283, -0.02, -0.01], { scale: [0.7, 1, 0.8] });
  }
  // Beanie dome, folded band, pom-pom.
  const dome = part(
    head, new THREE.SphereGeometry(0.332, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.beanie,
    [0, 0.105, 0], { scale: [1, 0.98, 1] }
  );
  dome.castShadow = true;
  part(head, new THREE.TorusGeometry(0.3, 0.07, 8, 24), M.beanieBand, [0, 0.115, 0], { rotation: [Math.PI / 2, 0, 0] });
  part(head, new THREE.SphereGeometry(0.105, 14, 12), M.fur, [0, 0.49, 0.01]);
  // Little tuft of hair peeking out at the back.
  part(head, new THREE.SphereGeometry(0.11, 12, 10), M.hair, [0.12, 0.08, 0.275], { scale: [1.2, 0.9, 0.55] });
  part(head, new THREE.SphereGeometry(0.1, 12, 10), M.hair, [-0.13, 0.075, 0.27], { scale: [1.1, 0.85, 0.55] });

  // Face (front = -z).
  for (const sx of [-1, 1]) {
    part(head, new THREE.SphereGeometry(0.062, 12, 10), M.eyeWhite, [sx * 0.1, 0.035, -0.272], { scale: [0.95, 1.1, 0.55], castShadow: false });
    part(head, new THREE.SphereGeometry(0.036, 10, 8), M.eyeDark, [sx * 0.1, 0.035, -0.307], { scale: [1, 1.05, 0.55], castShadow: false });
    part(head, new THREE.SphereGeometry(0.014, 8, 6), M.eyeWhite, [sx * 0.1 - 0.012, 0.052, -0.327], { scale: 0.8, castShadow: false });
    const brow = part(head, rbox(0.095, 0.026, 0.03, 0.012, 2), M.hair, [sx * 0.1, 0.125, -0.292], { castShadow: false });
    brow.rotation.z = -sx * 0.14;
    part(head, new THREE.SphereGeometry(0.05, 12, 8), M.blush, [sx * 0.175, -0.035, -0.252], { scale: [1.05, 0.65, 0.35], castShadow: false });
  }
  part(head, new THREE.SphereGeometry(0.052, 12, 10), M.skinShade, [0, -0.015, -0.318], { scale: [1, 0.9, 0.9], castShadow: false });
  const smile = part(head, new THREE.TorusGeometry(0.058, 0.018, 6, 14, Math.PI), M.mouth, [0, -0.095, -0.283], {
    rotation: [0.12, 0, Math.PI], castShadow: false,
  });
  smile.scale.set(1, 0.8, 1);

  // ---- The loot sack on his back
  const sack = new THREE.Group();
  body.add(sack);
  part(sack, new THREE.SphereGeometry(0.5, 22, 16), M.sack, [0, 1.43, 0.48], { scale: [1.06, 1.26, 0.82] });
  part(sack, rbox(0.24, 0.2, 0.04, 0.035, 2), M.sackPatch, [0.09, 1.36, 0.895], { castShadow: false });
  for (const sx of [-0.06, 0.06]) {
    part(sack, rbox(0.012, 0.23, 0.02, 0.004, 1), M.gold, [0.09 + sx * 1.7, 1.36, 0.918], { castShadow: false });
  }
  // Rope tied around the gathered neck.
  part(sack, new THREE.TorusGeometry(0.225, 0.055, 8, 20), M.gold, [0, 2.03, 0.43], { rotation: [Math.PI / 2, 0, 0] });
  part(sack, new THREE.TorusGeometry(0.095, 0.04, 6, 14), M.gold, [0.26, 1.97, 0.5], { rotation: [0.2, 0.5, 0.35] });

  // Presents bursting out of the sack top.
  const giftA = new THREE.Group();
  giftA.position.set(-0.1, 2.13, 0.42);
  giftA.rotation.set(0.05, 0.28, 0.18);
  part(giftA, rbox(0.38, 0.32, 0.34, 0.055, 2), M.green);
  part(giftA, rbox(0.4, 0.335, 0.085, 0.02, 1), M.gold, [0, 0, 0], { castShadow: false });
  part(giftA, rbox(0.085, 0.335, 0.36, 0.02, 1), M.gold, [0, 0, 0], { castShadow: false });
  part(giftA, new THREE.SphereGeometry(0.08, 10, 8), M.gold, [0.085, 0.19, 0], { scale: [1, 0.6, 0.7], castShadow: false });
  part(giftA, new THREE.SphereGeometry(0.08, 10, 8), M.gold, [-0.085, 0.19, 0], { scale: [1, 0.6, 0.7], castShadow: false });
  sack.add(giftA);

  const giftB = new THREE.Group();
  giftB.position.set(0.25, 2.08, 0.35);
  giftB.rotation.set(-0.16, -0.3, -0.28);
  part(giftB, rbox(0.28, 0.25, 0.27, 0.05, 2), M.orange);
  part(giftB, rbox(0.3, 0.265, 0.07, 0.02, 1), M.pink, [0, 0, 0], { castShadow: false });
  part(giftB, rbox(0.07, 0.265, 0.29, 0.02, 1), M.pink, [0, 0, 0], { castShadow: false });
  sack.add(giftB);

  // ---- Power-up aura ring
  const auraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(2.6, 1.75, 0.45),
    transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const aura = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.055, 8, 48), auraMat);
  aura.rotation.x = Math.PI / 2;
  aura.position.y = 0.16;
  aura.visible = false;
  root.add(aura);
  const aura2 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.035, 8, 40), auraMat);
  aura2.rotation.x = Math.PI / 2;
  aura2.position.y = 0.22;
  aura2.visible = false;
  root.add(aura2);

  return {
    root, body, head, sack, legs, arms, scarfTail, aura, aura2, auraMat,
    phase: 0, jumpBlend: 0, slideBlend: 0, turn: 0, baseY: 0,
  };
}

/**
 * @param {object} boy
 * @param {number} dt
 * @param {object} s  state: speed, time, laneVel, jumping, sliding, stumble, power, powerPulse, caught, blink
 */
export function animateBoy(boy, dt, s) {
  const speedN = clamp(s.speed / 28, 0, 1.2);
  const runFreq = 8.0 + clamp(s.speed, 0, 34) * 0.23;
  const caught = s.caught ? 1 : 0;

  boy.phase += dt * runFreq * (caught ? 0.45 : 1) * (s.sliding ? 0.55 : 1);
  boy.jumpBlend = damp(boy.jumpBlend, s.jumping ? 1 : 0, 15, dt);
  boy.slideBlend = damp(boy.slideBlend, s.sliding ? 1 : 0, 15, dt);
  const jb = boy.jumpBlend;
  const sb = boy.slideBlend;

  const ph = boy.phase;
  const sp = Math.sin(ph);
  const cp = Math.cos(ph);

  // Limbs run cycle.
  let legL = sp * 0.98;
  let legR = -sp * 0.98;
  let armL = -sp * 0.92;
  let armR = sp * 0.92;

  // Jump pose: tucked legs, arms thrown up.
  legL = lerp(legL, 0.85, jb);
  legR = lerp(legR, -0.45, jb);
  armL = lerp(armL, 2.2, jb);
  armR = lerp(armR, 2.02, jb);

  // Slide pose: feet-first and very low.
  legL = lerp(legL, 0.14, sb);
  legR = lerp(legR, -0.2, sb);
  armL = lerp(armL, -0.55, sb);
  armR = lerp(armR, -0.34, sb);

  // Caught: hands in the air, frozen in mock innocence.
  const scaredWiggle = Math.sin(s.time * 20) * 0.12;
  legL = lerp(legL, 0.12, caught);
  legR = lerp(legR, -0.14, caught);
  armL = lerp(armL, 2.55 + scaredWiggle, caught);
  armR = lerp(armR, 2.55 - scaredWiggle, caught);

  boy.legs.left.rotation.x = legL;
  boy.legs.right.rotation.x = legR;
  boy.arms.left.rotation.x = armL;
  boy.arms.right.rotation.x = armR;

  // Body lean and vertical motion.
  const leanF = -0.12 - speedN * 0.1;
  const bounce = Math.abs(cp) * 0.078 * (1 - sb * 0.8);
  let rotX = lerp(leanF + sp * 0.018, -0.05, jb);
  rotX = lerp(rotX, 1.08, sb);
  rotX = lerp(rotX, 0.04, caught);
  let rotZ = sp * 0.045 + Math.sin(s.time * 47) * 0.16 * s.stumble;
  rotZ = lerp(rotZ, 0, caught);
  let bodyY = lerp(bounce, bounce * 0.25 + 0.05, jb);
  bodyY = lerp(bodyY, -0.02, sb);
  bodyY = lerp(bodyY, 0.02 + scaredWiggle * 0.15, caught);
  const bodyZ = -1.7 * sb;

  boy.body.position.set(0, bodyY, bodyZ);
  boy.body.rotation.set(rotX, 0, rotZ);

  // Scarf and sack secondary motion.
  boy.scarfTail.rotation.x = -0.18 - (sp * 0.3 + 0.35) * (1 - sb) * (1 - caught);
  boy.scarfTail.rotation.z = 0.2 + sp * 0.12;
  boy.sack.rotation.z = sp * 0.07 * (1 - sb) * (1 - caught);
  boy.sack.rotation.x = -sp * 0.035 * (1 - sb) * (1 - caught);
  boy.sack.position.y = Math.abs(sp) * 0.03 * (1 - sb) - sb * 0.08;
  boy.head.rotation.x = -sp * 0.035 * (1 - jb) * (1 - caught);

  // Whole-character lean from lane changes and the turn-around when caught.
  const laneLean = -clamp(s.laneVel * 0.034, -0.26, 0.26);
  boy.root.rotation.z = dampAngle(boy.root.rotation.z, lerp(laneLean, 0, caught), 14, dt);
  boy.turn = dampAngle(boy.turn, caught ? Math.PI : 0, 8.5, dt);
  boy.root.rotation.y = boy.turn;

  // Power-up aura.
  const auraOn = s.power > 0 && !caught;
  boy.aura.visible = auraOn;
  boy.aura2.visible = auraOn;
  if (auraOn) {
    const pulse = 1 + Math.sin(s.time * 7) * 0.06;
    boy.aura.scale.setScalar(pulse);
    boy.aura2.scale.setScalar(2 - pulse);
    boy.aura.rotation.z = s.time * 2.2;
    boy.aura2.rotation.z = -s.time * 3.1;
    boy.auraMat.opacity = 0.55 + Math.sin(s.time * 10) * 0.2;
  }

  // Blink for a moment after a collision.
  boy.body.visible = !s.blink;
}

// =====================================================================
//  SANTA — a very determined, very round pursuer
// =====================================================================

export function createSanta() {
  const M = {
    suit: std(0xcf2332, { roughness: 0.72 }),
    suitDark: std(0xac1927, { roughness: 0.76 }),
    hat: std(0xdc2938, { roughness: 0.7 }),
    white: std(0xf6f2ec, { roughness: 0.9 }),
    beard: std(0xfbf8f2, { roughness: 0.95, emissive: 0x3b4667, emissiveIntensity: 0.12 }),
    black: std(0x1a171d, { roughness: 0.72 }),
    boot: std(0x241b1c, { roughness: 0.7 }),
    gold: std(0xffcb52, { roughness: 0.3, metalness: 0.55, emissive: 0x9a5d00, emissiveIntensity: 0.35 }),
    skin: std(0xf3bd97, { roughness: 0.72 }),
    nose: std(0xee9f86, { roughness: 0.72 }),
    cheek: std(0xee8e88, { roughness: 0.8 }),
    glove: std(0x2b1d22, { roughness: 0.75 }),
    holly: std(0x1c7a4f, { roughness: 0.7 }),
    berry: std(0xe62d3f, { roughness: 0.5, emissive: 0x5a0010, emissiveIntensity: 0.3 }),
  };

  const root = new THREE.Group();
  root.name = 'Santa';
  root.scale.setScalar(1.05);
  const body = new THREE.Group();
  root.add(body);

  // ---- Legs & boots
  const legs = {};
  for (const [name, sx] of [['left', -1], ['right', 1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.26, 1.0, 0);
    part(pivot, capsule(0.165, 0.38), M.suitDark, [0, -0.3, 0]);
    part(pivot, rbox(0.32, 0.26, 0.48, 0.11, 3), M.boot, [0, -0.84, -0.09]);
    part(pivot, rbox(0.34, 0.09, 0.5, 0.04, 2), M.suitDark, [0, -0.955, -0.09], { castShadow: false });
    part(pivot, new THREE.TorusGeometry(0.15, 0.055, 7, 14), M.white, [0, -0.68, 0.0], { rotation: [Math.PI / 2, 0, 0] });
    body.add(pivot);
    legs[name] = pivot;
  }

  // ---- Round belly, coat hem, belt and buckle
  part(body, new THREE.SphereGeometry(0.5, 26, 20), M.suit, [0, 1.4, 0], { scale: [1.2, 1.12, 1.0] });
  const hem = part(body, new THREE.TorusGeometry(0.43, 0.105, 10, 28), M.white, [0, 0.94, 0], {
    rotation: [Math.PI / 2, 0, 0], scale: [1.26, 1.04, 1.0],
  });
  hem.castShadow = true;

  part(body, new THREE.CylinderGeometry(0.56, 0.6, 0.16, 28, 1, true), M.black, [0, 1.18, 0], { scale: [1, 1, 0.84] });
  part(body, rbox(0.27, 0.25, 0.09, 0.045, 2), M.gold, [0, 1.18, -0.475]);
  part(body, rbox(0.15, 0.13, 0.095, 0.025, 2), M.black, [0, 1.18, -0.5], { castShadow: false });
  // Fur trim down the coat front + gold buttons.
  part(body, rbox(0.13, 0.58, 0.08, 0.05, 2), M.white, [0, 1.62, -0.45]);
  for (const y of [1.44, 1.68, 1.9]) {
    part(body, new THREE.SphereGeometry(0.045, 10, 8), M.gold, [0.0, y, -0.505], { scale: 0.9, castShadow: false });
  }

  // ---- Arms
  const arms = {};
  for (const [name, sx] of [['left', -1], ['right', 1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.64, 1.76, 0.0);
    pivot.rotation.z = sx * 0.22;
    part(pivot, capsule(0.148, 0.36), M.suit, [0, -0.23, 0]);
    part(pivot, new THREE.CylinderGeometry(0.16, 0.172, 0.12, 14), M.white, [0, -0.46, 0]);
    part(pivot, new THREE.SphereGeometry(0.155, 16, 12), M.glove, [0, -0.59, 0], { scale: [1, 1.06, 1.02] });
    body.add(pivot);
    arms[name] = pivot;
  }

  // ---- Head, beard and face
  const head = new THREE.Group();
  head.position.set(0, 2.23, 0);
  body.add(head);
  part(head, new THREE.SphereGeometry(0.33, 24, 18), M.skin, [0, 0, -0.02], { scale: [1, 0.96, 0.96] });
  for (const sx of [-1, 1]) {
    part(head, new THREE.SphereGeometry(0.075, 12, 10), M.skin, [sx * 0.32, -0.02, 0.0], { scale: [0.65, 1, 0.8] });
  }
  // Fluffy white beard wrapping cheeks and chin.
  part(head, new THREE.SphereGeometry(0.31, 20, 16), M.beard, [0, -0.2, -0.13], { scale: [1.08, 1.06, 0.82] });
  part(head, new THREE.SphereGeometry(0.2, 16, 12), M.beard, [0, -0.45, -0.13], { scale: [1.05, 1.05, 0.85] });
  for (const sx of [-1, 1]) {
    part(head, new THREE.SphereGeometry(0.17, 16, 12), M.beard, [sx * 0.255, -0.11, -0.05], { scale: [0.9, 1.05, 0.95] });
    part(head, new THREE.SphereGeometry(0.16, 14, 10), M.beard, [sx * 0.18, -0.31, -0.1], { scale: [1, 1.05, 0.9] });
    // Eyes, brows, cheeks.
    part(head, new THREE.SphereGeometry(0.034, 10, 8), M.black, [sx * 0.105, 0.035, -0.322], { castShadow: false });
    part(head, new THREE.SphereGeometry(0.011, 8, 6), M.white, [sx * 0.105 - 0.012, 0.05, -0.352], { scale: 0.8, castShadow: false });
    const brow = part(head, rbox(0.125, 0.042, 0.045, 0.02, 2), M.white, [sx * 0.105, 0.115, -0.325], { castShadow: false });
    brow.rotation.z = sx * 0.16;
    part(head, new THREE.SphereGeometry(0.075, 12, 8), M.cheek, [sx * 0.195, -0.065, -0.295], { scale: [1, 0.68, 0.32], castShadow: false });
  }
  part(head, new THREE.SphereGeometry(0.08, 14, 12), M.nose, [0, -0.015, -0.375], { scale: [0.98, 0.92, 1.08], castShadow: false });
  // Moustache.
  for (const sx of [-1, 1]) {
    const m = part(head, new THREE.SphereGeometry(0.105, 14, 10), M.beard, [sx * 0.1, -0.1, -0.355], { scale: [1.25, 0.58, 0.55], castShadow: false });
    m.rotation.z = sx * 0.22;
  }
  // Smile hint.
  part(head, new THREE.SphereGeometry(0.055, 10, 8), M.black, [0, -0.19, -0.41], { scale: [1.15, 0.45, 0.35], castShadow: false });

  // ---- Hat: bright brim, tilted cone, pom-pom, holly sprig
  part(body, new THREE.TorusGeometry(0.33, 0.1, 10, 28), M.white, [0, 2.51, 0], { rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.94] });
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 2.56, 0);
  hatGroup.rotation.set(0.3, 0, -0.1);
  part(hatGroup, new THREE.ConeGeometry(0.32, 0.74, 24), M.hat, [0, 0.36, 0]);
  // Soft roll at the base of the cone.
  part(hatGroup, new THREE.TorusGeometry(0.285, 0.055, 8, 24), M.white, [0, 0.07, 0], { rotation: [Math.PI / 2, 0, 0], castShadow: false });
  const pom = part(hatGroup, new THREE.SphereGeometry(0.13, 16, 12), M.white, [0.03, 0.75, 0]);
  body.add(hatGroup);

  for (const sx of [-1, 1]) {
    const leaf = part(body, new THREE.SphereGeometry(0.085, 10, 8), M.holly, [0.29 + sx * 0.085, 2.56, -0.2 - Math.abs(sx) * 0.03], { scale: [1.3, 0.45, 0.8], castShadow: false });
    leaf.rotation.z = sx * 0.45;
  }
  for (const [x, y, z] of [[0.27, 2.55, -0.29], [0.34, 2.59, -0.26], [0.31, 2.52, -0.3]]) {
    part(body, new THREE.SphereGeometry(0.045, 8, 6), M.berry, [x, y, z], { castShadow: false });
  }

  return {
    root, body, head, hatGroup, pom, legs, arms, phase: 0,
  };
}

/**
 * @param {object} santa
 * @param {number} dt
 * @param {object} s  state: speed, time, reach (0..1), laneVel, caught
 */
export function animateSanta(santa, dt, s) {
  const runFreq = 7.2 + clamp(s.speed, 0, 34) * 0.17;
  santa.phase += dt * runFreq * (s.caught ? 0.55 : 1);
  const ph = santa.phase;
  const sp = Math.sin(ph);
  const cp = Math.cos(ph);
  const reach = clamp(s.reach || 0, 0, 1);

  let legL = sp * 0.86;
  let legR = -sp * 0.86;
  let armL = -sp * 0.86;
  let armR = sp * 0.86;

  // Reaching forward to grab the thief.
  armL = lerp(armL, 1.95 + Math.sin(s.time * 17) * 0.09, reach);
  armR = lerp(armR, 1.95 - Math.sin(s.time * 17) * 0.09, reach);
  legL = lerp(legL, 0.28, reach * 0.55);
  legR = lerp(legR, -0.3, reach * 0.55);

  santa.legs.left.rotation.x = legL;
  santa.legs.right.rotation.x = legR;
  santa.arms.left.rotation.x = armL;
  santa.arms.right.rotation.x = armR;

  const bounce = Math.abs(cp) * 0.115;
  santa.body.position.y = bounce * (1 - reach * 0.3);
  santa.body.rotation.x = -0.085 + sp * 0.022;
  santa.body.rotation.z = sp * 0.06 + Math.sin(s.time * 41) * 0.08 * reach;
  santa.head.rotation.x = sp * 0.025;
  santa.hatGroup.rotation.x = 0.3 + sp * 0.055;
  santa.hatGroup.rotation.z = -0.1 + cp * 0.045;
  santa.pom.position.x = 0.03 + cp * 0.04;
  santa.pom.position.y = 0.75 + sp * 0.015;

  const laneLean = -clamp((s.laneVel || 0) * 0.03, -0.2, 0.2);
  santa.root.rotation.z = dampAngle(santa.root.rotation.z, laneLean * (1 - reach), 12, dt);
}

export function resetBoy(boy) {
  boy.phase = 0;
  boy.jumpBlend = 0;
  boy.slideBlend = 0;
  boy.turn = 0;
  boy.root.rotation.set(0, 0, 0);
  boy.body.position.set(0, 0, 0);
  boy.body.rotation.set(0, 0, 0);
  boy.body.visible = true;
  boy.aura.visible = false;
  boy.aura2.visible = false;
}

export function resetSanta(santa) {
  santa.phase = 0;
  santa.root.rotation.set(0, 0, 0);
  santa.body.position.y = 0;
}
