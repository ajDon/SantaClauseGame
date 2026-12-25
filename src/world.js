import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  createGlowTexture,
  createRoadTexture,
  createSkyDome,
  createSnowflakeTexture,
  createSnowTexture,
} from './textures.js';
import { clamp, pick, rand, randInt } from './utils.js';

export const SPAWN_Z = -158;
const DESPAWN_Z = 22;

const SKY = {
  top: '#04061d', mid: '#15164c', horizon: '#3a2a72', glow: '#c34b8f',
};

const DECOR = {
  tree: 3.2, lamp: 24, candy: 17, cabin: 36, snowman: 26, pile: 21, drift: 5.3,
};

export class World {
  constructor(scene, props) {
    this.scene = scene;
    this.props = props;
    this.decor = [];
    this.acc = { tree: 0, lamp: 0, candy: 0, cabin: 0, snowman: 0, pile: 0, drift: 0 };
    this.sides = { tree: -1, lamp: -1, candy: 1, cabin: 1, snowman: -1, pile: 1 };
    this.time = 0;

    this.setupLights();
    this.setupSky();
    this.setupGround();
    this.setupRoad();
    this.setupSnowfall();
    this.seedDecor();
  }

  // -------------------------------------------------------------- lights

  setupLights() {
    this.hemi = new THREE.HemisphereLight(0x9db9ff, 0x4b3a78, 1.25);
    this.scene.add(this.hemi);

    this.moonLight = new THREE.DirectionalLight(0xcadcff, 2.55);
    this.moonLight.position.set(-16, 27, 16);
    this.moonLight.target.position.set(0, 0, -10);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.left = -23;
    this.moonLight.shadow.camera.right = 23;
    this.moonLight.shadow.camera.top = 40;
    this.moonLight.shadow.camera.bottom = -32;
    this.moonLight.shadow.camera.near = 2;
    this.moonLight.shadow.camera.far = 110;
    this.moonLight.shadow.bias = -0.0007;
    this.moonLight.shadow.normalBias = 0.035;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // A faint warm fill from the village side keeps the shadows from going flat.
    this.warmFill = new THREE.DirectionalLight(0xffb07a, 0.42);
    this.warmFill.position.set(12, 8, 8);
    this.scene.add(this.warmFill);
  }

  // ----------------------------------------------------------------- sky

  setupSky() {
    const skyGroup = new THREE.Group();
    this.skyGroup = skyGroup;
    this.scene.add(skyGroup);

    this.dome = createSkyDome(SKY);
    skyGroup.add(this.dome);

    // Stars: a soft dusting of tiny points plus a few bright ones.
    const glowTex = createGlowTexture();
    const makeStars = (count, size, minY) => {
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const palette = [
        [0.85, 0.9, 1.0], [1.0, 0.96, 0.86], [0.72, 0.82, 1.0], [1.0, 0.82, 0.9],
      ];
      for (let i = 0; i < count; i++) {
        const theta = rand(0, Math.PI * 2);
        const y = rand(minY, 1);
        const r = Math.sqrt(1 - y * y);
        const dist = 445;
        positions[i * 3] = Math.cos(theta) * r * dist;
        positions[i * 3 + 1] = y * dist;
        positions[i * 3 + 2] = Math.sin(theta) * r * dist;
        const c = pick(palette);
        const b = rand(0.6, 1.8);
        colors[i * 3] = c[0] * b;
        colors[i * 3 + 1] = c[1] * b;
        colors[i * 3 + 2] = c[2] * b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.PointsMaterial({
        size, map: glowTex, sizeAttenuation: false, vertexColors: true,
        transparent: true, opacity: 0.95, depthWrite: false, fog: false,
        blending: THREE.AdditiveBlending,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      return points;
    };
    skyGroup.add(makeStars(520, 2.2, 0.04));
    skyGroup.add(makeStars(80, 4.6, 0.08));

    // Moon, its halo, and a few soft craters.
    const moon = new THREE.Group();
    moon.position.set(-112, 66, -392);
    const moonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.25, 2.08, 1.64), fog: false });
    const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(11.5, 28, 20), moonMat);
    moon.add(moonDisc);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color().setRGB(0.55, 0.65, 1.0),
      transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    halo.scale.set(86, 86, 1);
    halo.position.z = 2;
    moon.add(halo);
    const craterMat = new THREE.MeshBasicMaterial({ color: 0xcfc8b6, transparent: true, opacity: 0.34, fog: false, depthWrite: false });
    for (const [x, y, r] of [[-3.8, 2.8, 2.3], [3.4, -1.6, 1.6], [-1.2, -4.8, 1.3], [4.2, 4.2, 0.95]]) {
      const crater = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), craterMat);
      crater.scale.set(1, 1, 0.2);
      crater.position.set(x, y, 10.9);
      moon.add(crater);
    }
    skyGroup.add(moon);

    // Aurora ribbons with a procedural curtain shader.
    const auroraMat = (colorA, colorB, opacity) =>
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: new THREE.Color(colorA) },
          uColorB: { value: new THREE.Color(colorB) },
          uOpacity: { value: opacity },
        },
        vertexShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            p.y += sin(p.x * 0.028 + uTime * 0.18) * 4.5 + sin(p.x * 0.075 + uTime * 0.3) * 1.6;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float wave = sin(vUv.x * 42.0 + sin(vUv.x * 9.0 + uTime * 0.35) * 2.2 + uTime * 0.22);
            float fine = sin(vUv.x * 118.0 - uTime * 0.45 + vUv.y * 4.0);
            float rays = 0.55 + 0.32 * wave + 0.13 * fine;
            rays = pow(clamp(rays, 0.0, 1.0), 1.7);
            float curtain = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.42, 1.0, vUv.y));
            float edge = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
            float a = rays * curtain * edge * uOpacity;
            vec3 col = mix(uColorA, uColorB, vUv.y * 1.25);
            gl_FragColor = vec4(col * a, a);
          }
        `,
      });

    this.auroras = [];
    const ribbons = [
      { w: 300, h: 46, pos: [-18, 92, -345], rot: 0.04, a: '#58ffc9', b: '#7a6bff', op: 0.62 },
      { w: 230, h: 38, pos: [112, 82, -362], rot: -0.07, a: '#ff6bd6', b: '#6d7bff', op: 0.42 },
      { w: 170, h: 30, pos: [-128, 78, -372], rot: 0.09, a: '#54d8ff', b: '#8f70ff', op: 0.4 },
    ];
    for (const r of ribbons) {
      const mat = auroraMat(r.a, r.b, r.op);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h, 48, 1), mat);
      mesh.position.set(...r.pos);
      mesh.rotation.z = r.rot;
      mesh.renderOrder = -5;
      mesh.frustumCulled = false;
      skyGroup.add(mesh);
      this.auroras.push(mat);
    }

    // Layered low-poly mountain silhouettes around the horizon.
    const mountainMats = {
      far: new THREE.MeshStandardMaterial({ color: 0x2b2866, roughness: 1, flatShading: true, fog: false }),
      near: new THREE.MeshStandardMaterial({ color: 0x211f55, roughness: 1, flatShading: true, fog: false }),
      farSnow: new THREE.MeshStandardMaterial({ color: 0x6f74bd, roughness: 0.95, flatShading: true, fog: false, emissive: 0x181a4d, emissiveIntensity: 0.6 }),
      nearSnow: new THREE.MeshStandardMaterial({ color: 0x5c61a9, roughness: 0.95, flatShading: true, fog: false, emissive: 0x13153f, emissiveIntensity: 0.6 }),
    };
    const coneGeo = new THREE.ConeGeometry(1, 1, 6);
    const addMountain = (x, z, radius, height, layer) => {
      const baseY = -6;
      const body = new THREE.Mesh(coneGeo, mountainMats[layer]);
      body.scale.set(radius, height, radius * 0.8);
      body.position.set(x, baseY + height / 2, z);
      body.rotation.y = rand(0, Math.PI);
      skyGroup.add(body);
      const capH = height * 0.36;
      const cap = new THREE.Mesh(coneGeo, layer === 'far' ? mountainMats.farSnow : mountainMats.nearSnow);
      cap.scale.set(radius * 0.46, capH, radius * 0.46 * 0.8);
      cap.position.set(x, baseY + height - capH / 2 + 0.1, z);
      cap.rotation.y = body.rotation.y;
      skyGroup.add(cap);
    };
    // Distant range.
    for (const [x, z, r, h, layer] of [
      [-290, -430, 100, 100, 'far'], [-190, -420, 95, 82, 'far'], [-90, -425, 105, 92, 'far'],
      [15, -420, 92, 76, 'far'], [112, -428, 100, 88, 'far'], [220, -420, 108, 98, 'far'], [315, -435, 96, 86, 'far'],
    ]) addMountain(x, z, r, h, layer);
    // Nearer range.
    for (const [x, z, r, h, layer] of [
      [-245, -350, 68, 64, 'near'], [-148, -345, 62, 54, 'near'], [-48, -352, 72, 58, 'near'],
      [58, -348, 66, 48, 'near'], [158, -352, 72, 62, 'near'], [258, -348, 64, 58, 'near'],
    ]) addMountain(x, z, r, h, layer);
  }

  // -------------------------------------------------------------- ground

  setupGround() {
    const snowTex = createSnowTexture();
    const groundMat = new THREE.MeshStandardMaterial({
      map: snowTex, color: 0xc4d6ff, roughness: 0.96, metalness: 0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(720, 720), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -240);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;
  }

  // ---------------------------------------------------------------- road

  setupRoad() {
    const props = this.props;
    const roadTex = createRoadTexture();
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex, color: 0xffffff, roughness: 0.52, metalness: 0.18,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 320), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, -130);
    road.receiveShadow = true;
    this.scene.add(road);

    // Continuous snow banks hugging both sides of the road.
    const bankGeo = new RoundedBoxGeometry(1.55, 0.6, 320, 4, 0.24);
    for (const sx of [-1, 1]) {
      const bank = new THREE.Mesh(bankGeo, props.mats.snow);
      bank.position.set(sx * 5.15, 0.12, -130);
      bank.receiveShadow = true;
      this.scene.add(bank);
    }

    // Glowing edge lines.
    const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.35, 1.05, 0.55) });
    const edgeGeo = new THREE.BoxGeometry(0.11, 0.03, 320);
    for (const sx of [-1, 1]) {
      const edge = new THREE.Mesh(edgeGeo, edgeMat);
      edge.position.set(sx * 4.16, 0.045, -130);
      this.scene.add(edge);
    }

    // Dashed lane separators rendered with one instanced mesh.
    const dashGeo = new THREE.BoxGeometry(0.1, 0.03, 1.75);
    const dashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.75, 1.4, 0.72) });
    const perLine = 36;
    const count = perLine * 2;
    this.dashSpan = perLine * 6;
    this.dashX = new Float32Array(count);
    this.dashZ = new Float32Array(count);
    let idx = 0;
    for (const x of [-1.15, 1.15]) {
      for (let i = 0; i < perLine; i++) {
        this.dashX[idx] = x;
        this.dashZ[idx] = 18 - i * 6;
        idx++;
      }
    }
    this.dashes = new THREE.InstancedMesh(dashGeo, dashMat, count);
    this.dashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dashes.frustumCulled = false;
    this.scene.add(this.dashes);
    this.dashDummy = new THREE.Object3D();
    this.updateDashes(0);
  }

  updateDashes(dz) {
    const dummy = this.dashDummy;
    const span = this.dashSpan;
    for (let i = 0; i < this.dashZ.length; i++) {
      let z = this.dashZ[i] + dz;
      if (z > 24) z -= span;
      this.dashZ[i] = z;
      dummy.position.set(this.dashX[i], 0.05, z);
      dummy.updateMatrix();
      this.dashes.setMatrixAt(i, dummy.matrix);
    }
    this.dashes.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------- snowfall

  setupSnowfall() {
    this.snowCount = 850;
    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowFall = new Float32Array(this.snowCount);
    this.snowPhase = new Float32Array(this.snowCount);
    this.snowDrift = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = rand(-36, 36);
      this.snowPositions[i * 3 + 1] = rand(0, 30);
      this.snowPositions[i * 3 + 2] = rand(-108, 14);
      this.snowFall[i] = rand(0.9, 2.8);
      this.snowPhase[i] = rand(0, Math.PI * 2);
      this.snowDrift[i] = rand(-0.5, 0.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const mat = new THREE.PointsMaterial({
      map: createSnowflakeTexture(), color: 0xe6f0ff, size: 0.27, sizeAttenuation: true,
      transparent: true, opacity: 0.9, depthWrite: false, alphaTest: 0.02,
    });
    this.snow = new THREE.Points(geo, mat);
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }

  updateSnowfall(dt, dz, time) {
    const p = this.snowPositions;
    for (let i = 0; i < this.snowCount; i++) {
      const ix = i * 3;
      let x = p[ix] + (Math.sin(time * 0.8 + this.snowPhase[i]) * 0.55 + this.snowDrift[i]) * dt;
      let y = p[ix + 1] - this.snowFall[i] * dt;
      let z = p[ix + 2] + dz * 0.52;
      if (z > 16) {
        z -= 124;
        x = rand(-36, 36);
        y = rand(4, 30);
      }
      if (y < 0.02) y += 29.5;
      if (x > 37) x -= 74;
      else if (x < -37) x += 74;
      p[ix] = x;
      p[ix + 1] = y;
      p[ix + 2] = z;
    }
    this.snow.geometry.attributes.position.needsUpdate = true;
  }

  // --------------------------------------------------------------- decor

  addDecor(group, x, z, rotationY = 0) {
    group.position.x = x;
    group.position.z = z;
    group.rotation.y = rotationY;
    this.scene.add(group);
    this.decor.push(group);
    return group;
  }

  spawnTree(side, z, forcedScale = null) {
    const scale = forcedScale ?? rand(0.68, 1.32);
    const tree = this.props.createTree(scale);
    const near = Math.random() < 0.58;
    const x = side * (near ? rand(7.1, 11.2) : rand(18.6, 26.5));
    this.addDecor(tree, x, z, 0);
    return tree;
  }

  spawnDrifts(z, bothSides = true) {
    const sides = bothSides ? [-1, 1] : [pick([-1, 1])];
    for (const side of sides) {
      const drift = this.props.createDrift(rand(0.75, 1.25));
      this.addDecor(drift, side * rand(5.9, 7.1), z + rand(-0.7, 0.7));
    }
  }

  seedDecor() {
    // Clear any previous decor (fresh page load or "restart world").
    for (const g of this.decor) this.scene.remove(g);
    this.decor.length = 0;

    const { props } = this;

    // Lamps, alternating sides, beginning just ahead of the start line.
    let lastZ = 0;
    for (let i = 0; i < 7; i++) {
      const z = 6 - DECOR.lamp * i;
      lastZ = z;
      const side = i % 2 === 0 ? -1 : 1;
      this.addDecor(props.createLamp(side), side * 5.75, z);
    }
    this.acc.lamp = clamp(lastZ - SPAWN_Z, 0, DECOR.lamp);

    // Snow-dusted pines fill both sides of the valley.
    lastZ = 12;
    let z = 12;
    let side = -1;
    while (z > -148) {
      this.spawnTree(side, z);
      if (Math.random() < 0.62) this.spawnTree(-side, z - rand(0.9, 2.2));
      if (Math.random() < 0.2) this.spawnTree(side, z + rand(1.0, 2.4), rand(0.55, 0.85));
      lastZ = z;
      z -= rand(2.5, 3.9);
      side *= -1;
    }
    this.acc.tree = clamp(lastZ - SPAWN_Z, 0, DECOR.tree);

    // Candy canes by the banks.
    lastZ = 0;
    for (let i = 0; i < 9; i++) {
      z = 2 - DECOR.candy * i;
      lastZ = z;
      side = i % 2 === 0 ? 1 : -1;
      this.addDecor(props.createCandyCane(-side), side * 5.1, z, rand(-0.35, 0.35));
    }
    this.acc.candy = clamp(lastZ - SPAWN_Z, 0, DECOR.candy);

    // Cozy cabins set back in the snow.
    lastZ = 0;
    for (let i = 0; i < 4; i++) {
      z = -8 - DECOR.cabin * i;
      lastZ = z;
      side = i % 2 === 0 ? 1 : -1;
      const cabin = props.createCabin(side);
      const s = rand(0.94, 1.08);
      cabin.scale.setScalar(s);
      this.addDecor(cabin, side * rand(13.0, 15.2), z, side * rand(-0.08, 0.08));
    }
    this.acc.cabin = clamp(lastZ - SPAWN_Z, 0, DECOR.cabin);

    // Friendly snowmen and piles of presents.
    lastZ = 0;
    for (let i = 0; i < 6; i++) {
      z = -4 - DECOR.snowman * i;
      lastZ = z;
      side = i % 2 === 0 ? -1 : 1;
      this.addDecor(props.createSnowmanDecor(), side * rand(6.5, 7.6), z, -side * 0.22);
    }
    this.acc.snowman = clamp(lastZ - SPAWN_Z, 0, DECOR.snowman);

    lastZ = 0;
    for (let i = 0; i < 7; i++) {
      z = -2 - DECOR.pile * i;
      lastZ = z;
      side = i % 2 === 0 ? 1 : -1;
      const pile = props.createPresentPile();
      pile.scale.setScalar(rand(0.86, 1.1));
      this.addDecor(pile, side * rand(6.1, 6.8), z, -side * 0.16);
    }
    this.acc.pile = clamp(lastZ - SPAWN_Z, 0, DECOR.pile);

    // Soft snow lumps along the banks.
    lastZ = 10;
    for (let dz0 = 10; dz0 > -152; dz0 -= DECOR.drift) {
      this.spawnDrifts(dz0, Math.random() < 0.7);
      lastZ = dz0;
    }
    this.acc.drift = clamp(lastZ - SPAWN_Z, 0, DECOR.drift);
  }

  streamDecor(dz) {
    const { acc, sides, props } = this;

    acc.lamp += dz;
    if (acc.lamp >= DECOR.lamp) {
      acc.lamp -= DECOR.lamp;
      sides.lamp *= -1;
      this.addDecor(props.createLamp(sides.lamp), sides.lamp * 5.75, SPAWN_Z);
    }

    acc.tree += dz;
    if (acc.tree >= DECOR.tree) {
      acc.tree -= DECOR.tree;
      sides.tree *= -1;
      this.spawnTree(sides.tree, SPAWN_Z);
      if (Math.random() < 0.58) this.spawnTree(-sides.tree, SPAWN_Z - rand(0.9, 2.1));
      if (Math.random() < 0.18) this.spawnTree(sides.tree, SPAWN_Z + rand(0.6, 1.6), rand(0.55, 0.85));
    }

    acc.candy += dz;
    if (acc.candy >= DECOR.candy) {
      acc.candy -= DECOR.candy;
      sides.candy *= -1;
      this.addDecor(props.createCandyCane(-sides.candy), sides.candy * 5.1, SPAWN_Z, rand(-0.35, 0.35));
    }

    acc.cabin += dz;
    if (acc.cabin >= DECOR.cabin) {
      acc.cabin -= DECOR.cabin;
      sides.cabin *= -1;
      const cabin = props.createCabin(sides.cabin);
      cabin.scale.setScalar(rand(0.94, 1.08));
      this.addDecor(cabin, sides.cabin * rand(13.0, 15.2), SPAWN_Z, sides.cabin * rand(-0.08, 0.08));
    }

    acc.snowman += dz;
    if (acc.snowman >= DECOR.snowman) {
      acc.snowman -= DECOR.snowman;
      sides.snowman *= -1;
      this.addDecor(props.createSnowmanDecor(), sides.snowman * rand(6.5, 7.6), SPAWN_Z, -sides.snowman * 0.22);
    }

    acc.pile += dz;
    if (acc.pile >= DECOR.pile) {
      acc.pile -= DECOR.pile;
      sides.pile *= -1;
      const pile = props.createPresentPile();
      pile.scale.setScalar(rand(0.86, 1.1));
      this.addDecor(pile, sides.pile * rand(6.1, 6.8), SPAWN_Z, -sides.pile * 0.16);
    }

    acc.drift += dz;
    if (acc.drift >= DECOR.drift) {
      acc.drift -= DECOR.drift;
      this.spawnDrifts(SPAWN_Z, Math.random() < 0.7);
    }
  }

  // --------------------------------------------------------------- update

  update(dt, speed, time, camera) {
    this.time = time;
    const dz = speed * dt;

    // Scrolling decor.
    for (let i = this.decor.length - 1; i >= 0; i--) {
      const g = this.decor[i];
      g.position.z += dz;
      if (g.position.z > DESPAWN_Z) {
        this.scene.remove(g);
        this.decor.splice(i, 1);
      }
    }
    this.streamDecor(dz);

    this.updateDashes(dz);
    this.updateSnowfall(dt, dz, time);
    this.snow.rotation.y = 0;

    // Sky follows the camera so it feels infinitely far away.
    if (camera) this.skyGroup.position.copy(camera.position);
    for (const mat of this.auroras) mat.uniforms.uTime.value = time;
  }
}
