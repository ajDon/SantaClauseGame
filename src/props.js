import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createCandyTexture,
  createGlowTexture,
  createWindowTexture,
} from './textures.js';
import { rand, pick } from './utils.js';

const std = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.0, ...extra });

const hdr = (r, g, b) => new THREE.Color().setRGB(r, g, b);

/** Matrix helper for baking coloured, merged decoration geometry. */
function bake(geometry, color, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const g = geometry.clone().toNonIndexed();
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...scale)
  );
  g.applyMatrix4(matrix);
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function addMesh(parent, geometry, material, position = [0, 0, 0], options = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  if (options.scale) mesh.scale.set(...(Array.isArray(options.scale) ? options.scale : [options.scale, options.scale, options.scale]));
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? false;
  parent.add(mesh);
  return mesh;
}

// Geometry cache: streams of props share identical geometry buffers so that
// despawning never leaks GPU memory and draw setup stays cheap.
const geoCache = new Map();
const cachedGeo = (key, create) => {
  if (!geoCache.has(key)) geoCache.set(key, create());
  return geoCache.get(key);
};
const rbox = (w, h, d, radius = 0.08, seg = 3) =>
  cachedGeo(`rb:${w}:${h}:${d}:${radius}:${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, radius));
const cyl = (radiusTop, radiusBottom, height, seg = 12, open = false) =>
  cachedGeo(`cy:${radiusTop}:${radiusBottom}:${height}:${seg}:${open}`, () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, seg, 1, open));
const cone = (radius, height, seg = 8) =>
  cachedGeo(`co:${radius}:${height}:${seg}`, () => new THREE.ConeGeometry(radius, height, seg));
const torus = (radius, tube, radialSeg = 8, tubularSeg = 20, arc = Math.PI * 2) =>
  cachedGeo(`to:${radius}:${tube}:${radialSeg}:${tubularSeg}:${arc}`, () => new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg, arc));
const plane = (width, height) =>
  cachedGeo(`pl:${width}:${height}`, () => new THREE.PlaneGeometry(width, height));
const unitBox = () => cachedGeo('box:1', () => new THREE.BoxGeometry(1, 1, 1));

export const GIFT_PALETTE = [
  { name: 'crimson', color: 0xff405c, emissive: 0xff1f44 },
  { name: 'royal', color: 0x3d8bff, emissive: 0x1f63ff },
  { name: 'emerald', color: 0x25d486, emissive: 0x0da864 },
  { name: 'violet', color: 0xb05cff, emissive: 0x7f2cff },
  { name: 'tangerine', color: 0xff9a3c, emissive: 0xff6a00 },
];

export class Props {
  constructor() {
    this.glowTex = createGlowTexture();
    this.windowTex = createWindowTexture();
    const candyTex = createCandyTexture();
    candyTex.repeat.set(2, 1);

    this.mats = {
      snow: std(0xe9f2ff, { roughness: 0.95 }),
      snowBright: std(0xf3f8ff, { roughness: 0.88, emissive: 0x263c74, emissiveIntensity: 0.22 }),
      wood: std(0x9c632f, { roughness: 0.92 }),
      woodDark: std(0x5c3a22, { roughness: 0.95 }),
      woodLight: std(0xc78a4c, { roughness: 0.88 }),
      trunk: std(0x5a3826, { roughness: 1 }),
      gold: std(0xffc94d, { roughness: 0.3, metalness: 0.55, emissive: 0xb76b00, emissiveIntensity: 0.35 }),
      candy: std(0xffffff, { map: candyTex, roughness: 0.42 }),
      metal: std(0x232741, { roughness: 0.45, metalness: 0.65 }),
      ice: std(0x7fd6ff, {
        roughness: 0.12, metalness: 0.15, emissive: 0x1e8edb, emissiveIntensity: 0.85,
        transparent: true, opacity: 0.92, flatShading: true,
      }),
      iceCore: std(0xbdf0ff, {
        roughness: 0.08, metalness: 0.1, emissive: 0x38b7ff, emissiveIntensity: 1.3, flatShading: true,
      }),
      coal: std(0x1a1a25, { roughness: 0.85 }),
      carrot: std(0xff8d2f, { roughness: 0.62 }),
      redCloth: std(0xe22d42, { roughness: 0.7 }),
      snowmanScarf: std(0xff4f64, { roughness: 0.75 }),
      brick: std(0x7f3e35, { roughness: 0.95 }),
      cabinWood: std(0x6c452d, { roughness: 0.95 }),
      cabinWoodDark: std(0x4c2f1f, { roughness: 0.95 }),
      wreath: std(0x1c7a4f, { roughness: 0.8 }),
      window: new THREE.MeshBasicMaterial({ map: this.windowTex, color: hdr(1.55, 1.3, 0.9) }),
      lampGlass: new THREE.MeshBasicMaterial({ color: hdr(2.7, 1.65, 0.6) }),
      iceGlow: new THREE.MeshBasicMaterial({ color: hdr(0.7, 1.9, 2.8) }),
      powerRing: new THREE.MeshBasicMaterial({ color: hdr(2.4, 1.7, 0.5) }),
    };

    this.glowMats = new Map();
    this.giftMats = new Map();
    this.burstMats = new Map();

    this.geo = {
      cone8: new THREE.ConeGeometry(1, 1, 8),
      cone6: new THREE.ConeGeometry(1, 1, 6),
      sphere: new THREE.SphereGeometry(1, 16, 12),
      octa: new THREE.OctahedronGeometry(0.12, 0),
      torusHalf: new THREE.TorusGeometry(0.42, 0.11, 8, 18, Math.PI),
    };
    this.geo.torusHalf.setAttribute('uv', this.geo.torusHalf.attributes.uv.clone());

    // Three snow-dusted pine variants, merged into one draw call each.
    this.treeGeo = this.buildTrees();
    this.treeMat = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0,
    });

    // Gift box materials.
    GIFT_PALETTE.forEach((g) => {
      this.giftMats.set(g.name, std(g.color, {
        roughness: 0.34, metalness: 0.18, emissive: g.emissive, emissiveIntensity: 0.32,
      }));
    });
    this.giftMats.set('white', std(0xf7f4ff, { roughness: 0.5, emissive: 0x7788bb, emissiveIntensity: 0.18 }));

    this.starGeo = this.buildStarGeometry();
  }

  // ------------------------------------------------------------ utilities

  glowMaterial(color, opacity = 0.5) {
    const key = `${color}-${opacity}`;
    if (!this.glowMats.has(key)) {
      this.glowMats.set(
        key,
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color,
          transparent: true,
          opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
    }
    return this.glowMats.get(key);
  }

  glowSprite(color, scale, opacity = 0.5) {
    const [r, g, b] = color;
    const sprite = new THREE.Sprite(this.glowMaterial(new THREE.Color().setRGB(r, g, b), opacity));
    sprite.scale.set(scale, scale, 1);
    return sprite;
  }

  sparkMaterial(color) {
    const key = String(color);
    if (!this.burstMats.has(key)) {
      this.burstMats.set(key, new THREE.MeshBasicMaterial({ color }));
    }
    return this.burstMats.get(key);
  }

  giftMaterial(colorIndex) {
    return this.giftMats.get(GIFT_PALETTE[colorIndex % GIFT_PALETTE.length].name);
  }

  // ---------------------------------------------------------- decoration

  buildTrees() {
    const { cone8 } = this.geo;
    const trunk = new THREE.CylinderGeometry(0.72, 1.0, 1, 7);
    const variants = [
      [[1.45, 1.9, 0.85], [1.12, 1.65, 2.0], [0.78, 1.45, 3.15]],
      [[1.25, 2.0, 0.85], [0.98, 1.75, 2.05], [0.68, 1.5, 3.25]],
      [[1.62, 1.8, 0.8], [1.26, 1.65, 1.95], [0.9, 1.4, 3.05]],
    ];
    const greens = [0x114b4b, 0x155c56, 0x187469];
    const snowCol = 0xe6f0ff;

    return variants.map((tiers) => {
      const parts = [
        bake(trunk, 0x5a3826, [0, 0.55, 0], [0, 0, 0], [0.24, 1.12, 0.24]),
      ];
      tiers.forEach(([radius, height, base], i) => {
        parts.push(bake(cone8, greens[i], [0, base + height / 2, 0], [0, i * 0.5, 0], [radius, height, radius]));
        // Smaller cone sharing the apex gives a snowy top coat.
        const sh = height * 0.52;
        parts.push(bake(cone8, snowCol, [0, base + height - sh / 2, 0], [0, i * 0.5 + 0.2, 0], [radius * 0.56, sh, radius * 0.56]));
      });
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.computeBoundingSphere();
      return merged;
    });
  }

  createTree(scale = 1) {
    const mesh = new THREE.Mesh(pick(this.treeGeo), this.treeMat);
    mesh.scale.setScalar(scale);
    mesh.rotation.y = rand(0, Math.PI * 2);
    mesh.position.y = -0.05;
    mesh.castShadow = true;
    return mesh;
  }

  createDrift(scale = 1) {
    const mesh = new THREE.Mesh(this.geo.sphere, this.mats.snow);
    mesh.scale.set(rand(0.9, 1.7) * scale, rand(0.16, 0.32) * scale, rand(0.9, 1.9) * scale);
    mesh.position.y = 0.02;
    mesh.rotation.y = rand(0, Math.PI);
    mesh.receiveShadow = true;
    return mesh;
  }

  createLamp(side) {
    const m = this.mats;
    const dir = -side; // arm points toward the road
    const group = new THREE.Group();

    addMesh(group, cyl(0.08, 0.13, 3.7, 10), m.metal, [0, 1.85, 0]);
    addMesh(group, cyl(0.2, 0.28, 0.26, 10), m.metal, [0, 0.13, 0]);
    addMesh(group, cyl(0.14, 0.14, 0.1, 10), m.metal, [0, 3.2, 0]);
    addMesh(group, rbox(1.2, 0.1, 0.1, 0.045, 2), m.metal, [dir * 0.52, 3.58, 0]);
    // Curled brace beneath the arm.
    addMesh(group, cyl(0.035, 0.035, 0.72, 6), m.metal, [dir * 0.25, 3.38, 0], { rotation: [0, 0, dir * 0.95] });
    addMesh(group, rbox(0.72, 0.065, 0.13, 0.03, 2), m.snow, [dir * 0.5, 3.66, 0.01]);

    // Hanging lantern.
    const lx = dir * 1.0;
    addMesh(group, cyl(0.035, 0.035, 0.18, 6), m.metal, [lx, 3.45, 0]);
    addMesh(group, cone(0.3, 0.24, 6), m.metal, [lx, 3.39, 0]);
    addMesh(group, rbox(0.32, 0.46, 0.32, 0.06, 2), m.lampGlass, [lx, 3.05, 0], { castShadow: false });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addMesh(group, unitBox(), m.metal, [lx + sx * 0.165, 3.05, sz * 0.165], { scale: [0.045, 0.5, 0.045], castShadow: false });
      }
    }
    addMesh(group, rbox(0.38, 0.08, 0.38, 0.03, 2), m.metal, [lx, 2.79, 0]);
    addMesh(group, cone(0.2, 0.16, 6), m.snow, [lx, 3.56, 0], { castShadow: false });

    const glow = this.glowSprite([2.8, 1.65, 0.65], 4.6, 0.55);
    glow.position.set(lx, 3.05, 0.05);
    group.add(glow);

    const light = new THREE.PointLight(0xffb25c, 24, 15, 2);
    light.position.set(lx, 3.02, 0.2);
    group.add(light);
    return group;
  }

  createCandyCane(dir = 1) {
    const group = new THREE.Group();
    addMesh(group, cyl(0.11, 0.12, 2.5, 12), this.mats.candy, [0, 1.25, 0]);
    const hook = addMesh(group, this.geo.torusHalf, this.mats.candy, [dir * 0.42, 2.5, 0]);
    hook.material = this.mats.candy;
    addMesh(group, this.geo.sphere, this.mats.snow, [0, 0.05, 0], { scale: [0.38, 0.16, 0.38] });
    return group;
  }

  createCabin(side) {
    const m = this.mats;
    const group = new THREE.Group();

    addMesh(group, rbox(4.4, 2.6, 3.6, 0.14, 3), m.cabinWood, [0, 1.3, 0]);
    // Log beams across the front for a hand-built feel.
    for (const y of [0.35, 0.95, 1.55, 2.15]) {
      addMesh(group, rbox(4.5, 0.09, 0.1, 0.03, 2), m.cabinWoodDark, [0, y, 1.8], { castShadow: false });
    }
    // Gable filling.
    const gable = cachedGeo('cabinGable', () => {
      const shape = new THREE.Shape();
      shape.moveTo(-2.15, 0);
      shape.lineTo(2.15, 0);
      shape.lineTo(0, 1.32);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 3.58, bevelEnabled: false });
      geo.translate(0, 2.58, -1.79);
      return geo;
    });
    addMesh(group, gable, m.cabinWoodDark, [0, 0, 0]);

    // Thick snowy roof slabs.
    addMesh(group, rbox(2.7, 0.24, 4.45, 0.09, 3), m.snow, [-1.12, 3.32, 0], { rotation: [0, 0, 0.52] });
    addMesh(group, rbox(2.7, 0.24, 4.45, 0.09, 3), m.snow, [1.12, 3.32, 0], { rotation: [0, 0, -0.52] });
    addMesh(group, rbox(2.4, 0.16, 2.0, 0.07, 2), m.snow, [-1.2, 3.65, 0.55], { rotation: [0, 0, 0.52], castShadow: false });
    addMesh(group, rbox(0.56, 1.25, 0.56, 0.06, 2), m.brick, [1.3, 3.85, -0.6]);
    addMesh(group, rbox(0.7, 0.16, 0.7, 0.06, 2), m.snow, [1.3, 4.52, -0.6], { castShadow: false });

    // Door + wreath.
    addMesh(group, rbox(1.0, 1.82, 0.14, 0.05, 2), m.woodDark, [0, 0.92, 1.83]);
    addMesh(group, rbox(0.86, 1.66, 0.05, 0.04, 2), m.wood, [0, 0.92, 1.91], { castShadow: false });
    addMesh(group, torus(0.24, 0.085, 8, 18), m.wreath, [0, 1.42, 1.97], { castShadow: false });
    for (const sx of [-0.1, 0.1]) {
      addMesh(group, this.geo.sphere, m.redCloth, [sx, 1.16, 2.04], { scale: 0.075, castShadow: false });
    }
    addMesh(group, this.geo.sphere, m.gold, [0.34, 0.95, 1.96], { scale: 0.06, castShadow: false });

    // Glowing windows: two on the front, two along the road-facing wall.
    for (const x of [-1.32, 1.32]) {
      addMesh(group, rbox(0.86, 1.06, 0.1, 0.04, 2), m.cabinWoodDark, [x, 1.55, 1.82], { castShadow: false });
      const pane = addMesh(group, plane(0.68, 0.88), m.window, [x, 1.55, 1.885], { castShadow: false });
      pane.renderOrder = 1;
      addMesh(group, rbox(0.9, 0.12, 0.26, 0.04, 2), m.snow, [x, 1.02, 1.92], { castShadow: false });
    }
    const roadX = -side * 2.22;
    for (const z of [-0.85, 0.8]) {
      addMesh(group, rbox(0.1, 1.06, 0.86, 0.04, 2), m.cabinWoodDark, [roadX, 1.55, z], { castShadow: false });
      addMesh(
        group, plane(0.68, 0.88), m.window,
        [roadX - side * 0.06, 1.55, z],
        { rotation: [0, (-side * Math.PI) / 2, 0], castShadow: false }
      );
    }

    const frontGlow = this.glowSprite([2.2, 1.25, 0.5], 6.5, 0.28);
    frontGlow.position.set(0, 1.8, 2.5);
    group.add(frontGlow);
    const sideGlow = this.glowSprite([2.2, 1.25, 0.5], 5.5, 0.22);
    sideGlow.position.set(roadX - side * 0.4, 1.7, 0.1);
    group.add(sideGlow);

    return group;
  }

  buildSnowman(scale = 1) {
    const m = this.mats;
    const g = new THREE.Group();
    const parts = [];

    parts.push({ geo: this.geo.sphere, mat: m.snowBright, pos: [0, 0.52, 0], scale: [0.55, 0.55, 0.5] });
    parts.push({ geo: this.geo.sphere, mat: m.snowBright, pos: [0, 1.23, 0], scale: [0.4, 0.4, 0.37] });
    parts.push({ geo: this.geo.sphere, mat: m.snowBright, pos: [0, 1.83, 0], scale: [0.31, 0.31, 0.3] });
    // Face (front is +z: it faces the oncoming runner).
    for (const sx of [-1, 1]) {
      parts.push({ geo: this.geo.sphere, mat: m.coal, pos: [sx * 0.105, 1.9, 0.272], scale: [0.04, 0.045, 0.035] });
      // Twig arms.
      parts.push({
        geo: cyl(0.032, 0.026, 0.85, 6), mat: m.woodDark,
        pos: [sx * 0.68, 1.42, 0], rot: [0, 0, sx * -1.05],
      });
      parts.push({
        geo: cyl(0.022, 0.018, 0.32, 5), mat: m.woodDark,
        pos: [sx * 0.9, 1.63, 0], rot: [0, 0, sx * -0.1],
      });
    }
    parts.push({ geo: this.geo.sphere, mat: m.carrot, pos: [0, 1.8, 0.44], rot: [Math.PI / 2, 0, 0], scale: [0.075, 0.2, 0.075] });
    parts.push({ geo: this.geo.cone6, mat: m.carrot, pos: [0, 1.8, 0.55], rot: [Math.PI / 2, 0, 0], scale: [0.075, 0.34, 0.075] });
    // Buttons.
    parts.push({ geo: this.geo.sphere, mat: m.coal, pos: [0, 0.62, 0.495], scale: [0.055, 0.055, 0.035] });
    parts.push({ geo: this.geo.sphere, mat: m.coal, pos: [0, 0.95, 0.375], scale: [0.05, 0.05, 0.035] });
    parts.push({ geo: this.geo.sphere, mat: m.coal, pos: [0, 1.22, 0.37], scale: [0.05, 0.05, 0.035] });
    // Scarf.
    parts.push({ geo: torus(0.3, 0.075, 8, 20), mat: m.snowmanScarf, pos: [0, 1.54, 0], rot: [Math.PI / 2, 0, 0] });
    parts.push({ geo: rbox(0.15, 0.46, 0.07, 0.035, 2), mat: m.snowmanScarf, pos: [0.19, 1.31, 0.3], rot: [0.1, 0, -0.18] });
    // Top hat.
    parts.push({ geo: cyl(0.34, 0.34, 0.055, 20), mat: m.coal, pos: [0, 2.08, 0] });
    parts.push({ geo: cyl(0.22, 0.235, 0.38, 20), mat: m.coal, pos: [0, 2.29, 0] });
    parts.push({ geo: cyl(0.24, 0.24, 0.085, 20), mat: m.redCloth, pos: [0, 2.15, 0] });
    parts.push({ geo: rbox(0.2, 0.1, 0.04, 0.02, 2), mat: m.gold, pos: [0, 2.15, 0.225] });

    for (const p of parts) {
      addMesh(g, p.geo, p.mat, p.pos, { rotation: p.rot, scale: p.scale });
    }
    g.scale.setScalar(scale);
    return g;
  }

  createSnowmanDecor() {
    return this.buildSnowman(0.72);
  }

  createPresentPile() {
    const group = new THREE.Group();
    const items = [
      [0, 0.32, 0, 0.78, 0.64, 0.72, 0, 0.15],
      [0.1, 0.92, -0.05, 0.56, 0.52, 0.55, 3, -0.25],
      [-0.62, 0.24, 0.3, 0.44, 0.46, 0.44, 2, 0.5],
    ];
    for (const [x, y, z, w, h, d, colorIdx, ry] of items) {
      const box = new THREE.Group();
      box.position.set(x, y, z);
      box.rotation.y = ry;
      addMesh(box, rbox(w, h, d, 0.07, 2), this.giftMaterial(colorIdx));
      addMesh(box, rbox(w + 0.02, h + 0.02, 0.1, 0.02, 1), this.mats.gold, [0, 0, 0], { castShadow: false });
      addMesh(box, rbox(0.1, h + 0.02, d + 0.02, 0.02, 1), this.mats.gold, [0, 0, 0], { castShadow: false });
      group.add(box);
    }
    addMesh(group, rbox(1.5, 0.12, 1.0, 0.08, 2), this.mats.snow, [0, 0.02, 0], { castShadow: false });
    return group;
  }

  // ----------------------------------------------------------- obstacles

  createLowObstacle() {
    const m = this.mats;
    const g = new THREE.Group();
    addMesh(g, rbox(1.55, 0.72, 0.82, 0.1, 3), m.woodLight, [0, 0.46, 0]);
    // Dark plank slats on front and back.
    for (const z of [-0.42, 0.42]) {
      for (const y of [0.24, 0.46, 0.68]) {
        addMesh(g, rbox(1.6, 0.075, 0.045, 0.02, 1), m.woodDark, [0, y, z], { castShadow: false });
      }
      addMesh(g, rbox(1.5, 0.085, 0.05, 0.02, 1), m.woodDark, [0, 0.47, z * 1.04], { rotation: [0, 0, 0.5], castShadow: false });
    }
    // Gold "present" ribbon wrapped around the crate.
    addMesh(g, rbox(0.16, 0.78, 0.87, 0.03, 2), m.gold, [0, 0.46, 0], { castShadow: false });
    // Snow cap with lumpy edges.
    addMesh(g, rbox(1.62, 0.16, 0.9, 0.08, 3), m.snow, [0, 0.87, 0]);
    addMesh(g, this.geo.sphere, m.snow, [-0.5, 0.94, 0.16], { scale: [0.3, 0.13, 0.26], castShadow: false });
    addMesh(g, this.geo.sphere, m.snow, [0.48, 0.94, -0.14], { scale: [0.28, 0.12, 0.25], castShadow: false });
    // Tiny red bow on top.
    for (const sx of [-1, 1]) {
      addMesh(g, this.geo.sphere, m.redCloth, [sx * 0.11, 1.04, 0], { scale: [0.11, 0.075, 0.06], castShadow: false });
    }
    return g;
  }

  createHighObstacle() {
    const m = this.mats;
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      addMesh(g, cyl(0.085, 0.095, 1.72, 10), m.candy, [sx * 0.84, 0.86, 0]);
      addMesh(g, this.geo.sphere, m.snow, [sx * 0.84, 0.08, 0], { scale: [0.24, 0.13, 0.28], castShadow: false });
      // Small golden cap where the post meets the beam.
      addMesh(g, cyl(0.12, 0.12, 0.1, 10), m.gold, [sx * 0.84, 1.72, 0], { castShadow: false });
    }
    addMesh(g, rbox(2.02, 0.34, 0.34, 0.12, 3), m.ice, [0, 1.86, 0]);
    addMesh(g, rbox(1.9, 0.1, 0.36, 0.05, 2), m.snow, [0, 2.07, 0], { castShadow: false });
    // Icicles hanging down: duck!
    const xs = [-0.68, -0.38, -0.06, 0.3, 0.64];
    const lens = [0.42, 0.58, 0.46, 0.6, 0.4];
    xs.forEach((x, i) => {
      addMesh(g, cone(0.095, lens[i], 6), m.iceCore, [x, 1.69 - lens[i] / 2, 0], { rotation: [Math.PI, 0, 0], castShadow: false });
    });
    // Frosty lantern in the middle of the beam.
    addMesh(g, this.geo.sphere, m.iceGlow, [0, 2.19, 0.02], { scale: 0.13, castShadow: false });
    addMesh(g, cone(0.22, 0.2, 6), m.snow, [0, 2.27, 0.02], { castShadow: false });
    const glow = this.glowSprite([0.55, 1.55, 2.4], 2.8, 0.5);
    glow.position.set(0, 2.12, 0.1);
    g.add(glow);
    for (const sx of [-1, 1]) {
      const s = this.glowSprite([0.55, 1.55, 2.4], 1.7, 0.32);
      s.position.set(sx * 0.84, 1.8, 0.05);
      g.add(s);
    }
    return g;
  }

  createBlockObstacle(variant = 0) {
    if (variant % 2 === 0) return this.buildSnowman(1.04);

    const m = this.mats;
    const g = new THREE.Group();
    const stack = [
      { y: 0.45, w: 1.28, h: 0.86, d: 0.9, c: 0, ry: 0.04 },
      { y: 1.22, w: 1.0, h: 0.72, d: 0.8, c: 2, ry: -0.12 },
      { y: 1.83, w: 0.64, h: 0.56, d: 0.62, c: 3, ry: 0.16 },
    ];
    for (const s of stack) {
      const box = new THREE.Group();
      box.position.y = s.y;
      box.rotation.y = s.ry;
      addMesh(box, rbox(s.w, s.h, s.d, 0.09, 3), this.giftMaterial(s.c));
      addMesh(box, rbox(s.w + 0.03, s.h + 0.03, 0.1, 0.025, 1), m.gold, [0, 0, 0], { castShadow: false });
      addMesh(box, rbox(0.1, s.h + 0.03, s.d + 0.03, 0.025, 1), m.gold, [0, 0, 0], { castShadow: false });
      g.add(box);
    }
    addMesh(g, this.geo.sphere, m.snow, [0, 2.13, 0], { scale: [0.48, 0.13, 0.32], castShadow: false });
    addMesh(g, this.geo.sphere, m.snow, [0.36, 0.93, 0.28], { scale: [0.3, 0.12, 0.22], castShadow: false });
    // A golden star topper.
    addMesh(g, cachedGeo('octa:star', () => new THREE.OctahedronGeometry(0.22, 0)), m.gold, [0, 2.4, 0], { scale: [1, 1.25, 1] });
    const glow = this.glowSprite([2.2, 1.45, 0.6], 3.0, 0.32);
    glow.position.set(0, 2.4, 0.1);
    g.add(glow);
    return g;
  }

  // ------------------------------------------------------------- pickups

  createGift(colorIndex = null) {
    const idx = colorIndex ?? Math.floor(Math.random() * GIFT_PALETTE.length);
    const g = new THREE.Group();
    const m = this.mats;
    addMesh(g, rbox(0.58, 0.54, 0.58, 0.09, 3), this.giftMats.get(GIFT_PALETTE[idx].name));
    addMesh(g, rbox(0.6, 0.555, 0.105, 0.025, 2), m.gold, [0, 0, 0], { castShadow: false });
    addMesh(g, rbox(0.105, 0.555, 0.6, 0.025, 2), m.gold, [0, 0, 0], { castShadow: false });
    // Bow loops.
    for (const sx of [-1, 1]) {
      addMesh(g, this.geo.sphere, m.gold, [sx * 0.115, 0.32, 0], { scale: [0.115, 0.07, 0.075], castShadow: false });
    }
    addMesh(g, this.geo.sphere, m.gold, [0, 0.32, 0], { scale: 0.06, castShadow: false });
    const glow = this.glowSprite([1.9, 1.35, 0.65], 1.75, 0.32);
    glow.position.set(0, 0.05, -0.05);
    g.add(glow);
    g.userData.colorIndex = idx;
    return g;
  }

  buildStarGeometry() {
    const shape = new THREE.Shape();
    const points = 5;
    const outer = 0.58;
    const inner = 0.27;
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const angle = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14, bevelEnabled: true, bevelSegments: 2, steps: 1,
      bevelSize: 0.055, bevelThickness: 0.055, curveSegments: 4,
    });
    geo.center();
    return geo;
  }

  createPowerPickup() {
    const g = new THREE.Group();
    const cookieMat = std(0xffc247, {
      roughness: 0.32, metalness: 0.32, emissive: 0xff991f, emissiveIntensity: 0.65,
    });
    addMesh(g, this.starGeo, cookieMat, [0, 0, 0], { castShadow: false });
    // Chocolate chips on the front face.
    const chipMat = std(0x5a2d16, { roughness: 0.6 });
    const chips = [[0, 0.16], [-0.19, 0.02], [0.2, -0.03], [0.02, -0.22], [-0.05, 0.36], [0.33, 0.14]];
    for (const [x, y] of chips) {
      addMesh(g, this.geo.sphere, chipMat, [x, y, 0.125], { scale: [0.048, 0.048, 0.022], castShadow: false });
    }
    const ring = addMesh(
      g, torus(0.78, 0.022, 6, 36), this.mats.powerRing, [0, 0, 0], { castShadow: false }
    );
    ring.userData.isRing = true;
    const glow = this.glowSprite([2.5, 1.75, 0.55], 3.3, 0.65);
    glow.position.set(0, 0, -0.1);
    g.add(glow);
    // A couple of tiny orbiting pearls for a magical look.
    for (const sx of [-1, 1]) {
      const moon = addMesh(g, this.geo.sphere, this.mats.gold, [sx * 0.74, sx * -0.36, 0.12], { scale: 0.085, castShadow: false });
      moon.userData.orbit = sx;
    }
    return g;
  }
}
