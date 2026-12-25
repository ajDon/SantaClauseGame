import * as THREE from 'three';
import { mulberry32 } from './utils.js';

function makeCanvas(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  return canvas;
}

function toTexture(canvas, { srgb = true, repeat = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 8;
  return tex;
}

/** Soft radial glow used for lamp halos, the moon, gifts and sparkles. */
export function createGlowTexture() {
  return toTexture(
    makeCanvas(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.42, 'rgba(255,255,255,0.32)');
      g.addColorStop(0.72, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }),
    { srgb: false }
  );
}

/** Small round snowflake sprite for the point-cloud snowfall. */
export function createSnowflakeTexture() {
  return toTexture(
    makeCanvas(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(235,244,255,0.9)');
      g.addColorStop(1, 'rgba(220,235,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }),
    { srgb: true }
  );
}

/** Sparkly, tileable snow ground texture. */
export function createSnowTexture() {
  const rand = mulberry32(7712);
  const canvas = makeCanvas(256, 256, (ctx, w, h) => {
    const base = ctx.createLinearGradient(0, 0, w, h);
    base.addColorStop(0, '#dbe8ff');
    base.addColorStop(0.5, '#e8f1ff');
    base.addColorStop(1, '#d3e1fb');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Soft wind-sculpted drifts. Wrapping copies keep the tile seamless.
    for (let i = 0; i < 46; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rx = 18 + rand() * 52;
      const ry = 5 + rand() * 13;
      const light = rand() > 0.45;
      ctx.fillStyle = light ? 'rgba(255,255,255,0.16)' : 'rgba(150,180,235,0.11)';
      for (const ox of [-w, 0, w]) {
        for (const oy of [-h, 0, h]) {
          ctx.beginPath();
          ctx.ellipse(x + ox, y + oy, rx, ry, rand() * 0.7 - 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Tiny glints of snow crystals.
    for (let i = 0; i < 520; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const a = 0.25 + rand() * 0.55;
      const r = 0.5 + rand() * 1.3;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const tex = toTexture(canvas, { repeat: true });
  tex.repeat.set(34, 34);
  return tex;
}

/** Icy, frosty race-road surface with sled ruts and snow dusted edges. */
export function createRoadTexture() {
  const rand = mulberry32(1984);
  const canvas = makeCanvas(512, 1024, (ctx, w, h) => {
    const base = ctx.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, '#29386f');
    base.addColorStop(0.18, '#1e2c5d');
    base.addColorStop(0.5, '#334a86');
    base.addColorStop(0.82, '#1e2c5d');
    base.addColorStop(1, '#29386f');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Long icy streaks running down the road.
    for (let i = 0; i < 190; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 40 + rand() * 210;
      const wd = 1 + rand() * 5;
      const light = rand() > 0.42;
      ctx.strokeStyle = light
        ? `rgba(165,205,255,${0.04 + rand() * 0.12})`
        : `rgba(8,16,48,${0.05 + rand() * 0.15})`;
      ctx.lineWidth = wd;
      ctx.lineCap = 'round';
      for (const oy of [-h, 0, h]) {
        ctx.beginPath();
        ctx.moveTo(x, y + oy);
        ctx.bezierCurveTo(
          x + rand() * 16 - 8,
          y + oy + len * 0.33,
          x + rand() * 16 - 8,
          y + oy + len * 0.66,
          x + rand() * 8 - 4,
          y + oy + len
        );
        ctx.stroke();
      }
    }

    // Sled ruts centered on the three lanes.
    for (const lane of [0.26, 0.5, 0.74]) {
      for (const side of [-0.038, 0.038]) {
        ctx.strokeStyle = 'rgba(6,12,38,0.36)';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(w * (lane + side), 0);
        ctx.lineTo(w * (lane + side), h);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(160,200,255,0.12)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(w * (lane + side) + 9, 0);
        ctx.lineTo(w * (lane + side) + 9, h);
        ctx.stroke();
      }
    }

    // Frosted snow creeping in from the edges.
    for (let i = 0; i < 220; i++) {
      const edge = rand() > 0.5 ? 1 : 0;
      const x = edge ? w - rand() * 64 : rand() * 64;
      const y = rand() * h;
      const r = 3 + rand() * 15;
      ctx.fillStyle = `rgba(205,225,255,${0.03 + rand() * 0.12})`;
      for (const oy of [-h, 0, h]) {
        ctx.beginPath();
        ctx.ellipse(x, y + oy, r * 1.6, r, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Faint cross cracks.
    for (let i = 0; i < 22; i++) {
      let x = 70 + rand() * (w - 140);
      let y = rand() * h;
      ctx.strokeStyle = 'rgba(190,220,255,0.13)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += rand() * 34 - 17;
        y += rand() * 18 - 4;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  const tex = toTexture(canvas, { repeat: true });
  tex.repeat.set(1, 13);
  return tex;
}

/** Diagonal peppermint stripes for candy canes and arch posts. */
export function createCandyTexture() {
  const canvas = makeCanvas(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fff4e6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e32b3f';
    const stripe = 44;
    for (let i = -h; i < w + h; i += stripe * 2) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + stripe, 0);
      ctx.lineTo(i + stripe + h * 0.55, h);
      ctx.lineTo(i + h * 0.55, h);
      ctx.closePath();
      ctx.fill();
    }
    // Subtle candy sheen.
    const sheen = ctx.createLinearGradient(0, 0, w, 0);
    sheen.addColorStop(0, 'rgba(0,0,0,0.18)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.22)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  });
  const tex = toTexture(canvas, { repeat: true });
  return tex;
}

/** Warm, slightly frosted window pane for the village cabins. */
export function createWindowTexture() {
  const canvas = makeCanvas(128, 160, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffe6a3');
    g.addColorStop(0.55, '#ffc15a');
    g.addColorStop(1, '#e58a32');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // A cozy silhouette inside.
    ctx.fillStyle = 'rgba(120, 55, 20, 0.42)';
    ctx.beginPath();
    ctx.ellipse(w * 0.68, h * 0.46, 19, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(w * 0.62, h * 0.53, 30, 44);
    // Evergreen sprig silhouette on the sill.
    ctx.beginPath();
    ctx.moveTo(26, h);
    ctx.lineTo(46, h * 0.46);
    ctx.lineTo(66, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(58, 28, 18, 0.85)';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, w, h);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();
  });
  return toTexture(canvas);
}

/** Sky gradient with a hint of aurora glow near the horizon. */
export function createSkyDome(colors) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(colors.top) },
      uMid: { value: new THREE.Color(colors.mid) },
      uHorizon: { value: new THREE.Color(colors.horizon) },
      uGlow: { value: new THREE.Color(colors.glow) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPosition.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(normalize(vWorldDir).y, -0.15, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.22, h));
        col = mix(col, uTop, smoothstep(0.16, 0.72, h));
        // Soft sunset-rose band on the left horizon.
        float sideGlow = smoothstep(0.1, -0.75, normalize(vWorldDir).x) * smoothstep(0.24, 0.015, h) * smoothstep(-0.1, 0.04, h);
        col = mix(col, uGlow, sideGlow * 0.55);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), material);
  dome.renderOrder = -20;
  dome.frustumCulled = false;
  return dome;
}
