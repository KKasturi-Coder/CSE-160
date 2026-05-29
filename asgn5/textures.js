// Procedural canvas textures (ported from asgn3.js)

const TEX_SIZE = 64;

function pseudoNoise(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function px(ctx, gx, gy, color, s) {
  ctx.fillStyle = color;
  ctx.fillRect(gx * s, gy * s, s, s);
}

function drawPattern16(ctx, size, paintFn) {
  const s = size / 16;
  for (let gy = 0; gy < 16; gy++) {
    for (let gx = 0; gx < 16; gx++) {
      px(ctx, gx, gy, paintFn(gx, gy), s);
    }
  }
}

function drawGrassTexture(ctx, size) {
  const pal = [
    "#79c05a", "#79c05a", "#79c05a",
    "#5d8c3a", "#5d8c3a",
    "#3f7b25",
    "#8ed46b", "#8ed46b",
    "#9fdf75",
  ];
  drawPattern16(ctx, size, (gx, gy) => {
    const k = Math.floor(pseudoNoise(gx * 1.7 + 0.3, gy * 2.3 + 0.7) * pal.length);
    return pal[k % pal.length];
  });
  const s = size / 16;
  const dark = "#3a6e22";
  for (let i = 0; i < 18; i++) {
    const gx = Math.floor(pseudoNoise(i * 3.1, i * 5.7) * 16) % 16;
    const gy = Math.floor(pseudoNoise(i * 7.3, i * 11.9) * 16) % 16;
    px(ctx, gx, gy, dark, s);
  }
}

function drawStoneTexture(ctx, size) {
  const s = size / 16;
  drawPattern16(ctx, size, (gx, gy) => {
    if (gy % 4 === 0) return "#3f3f3f";
    const course = Math.floor(gy / 4);
    const isOffset = course % 2 === 1;
    if (!isOffset && (gx === 0 || gx === 8)) return "#3f3f3f";
    if (isOffset && (gx === 4 || gx === 12)) return "#3f3f3f";
    const baseX = isOffset
      ? (gx < 4 ? 0 : gx < 12 ? 4 : 12)
      : (gx < 8 ? 0 : 8);
    const brickKey = baseX * 13 + course * 7;
    const n = pseudoNoise(brickKey, brickKey * 1.7);
    const shade = 110 + Math.floor(n * 36);
    return `rgb(${shade},${shade},${shade})`;
  });
}

function drawDiamondTexture(ctx, size) {
  const s = size / 16;
  ctx.fillStyle = "#63efef";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    px(ctx, i, 0, "#b6ffff", s);
    px(ctx, 0, i, "#b6ffff", s);
    px(ctx, i, 15, "#4a9e9e", s);
    px(ctx, 15, i, "#4a9e9e", s);
  }
  const nodes = [
    { x: 3, y: 3 }, { x: 12, y: 3 },
    { x: 3, y: 12 }, { x: 12, y: 12 },
    { x: 7, y: 7 }, { x: 8, y: 8 },
  ];
  for (const n of nodes) {
    px(ctx, n.x, n.y, "#ffffff", s);
    if (n.x + 1 < 16) px(ctx, n.x + 1, n.y, "#33cccc", s);
    if (n.y + 1 < 16) px(ctx, n.x, n.y + 1, "#33cccc", s);
  }
}

function drawSkyFace(ctx, size, topColor, bottomColor) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, bottomColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
}

function makeCanvas(drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, TEX_SIZE);
  return canvas;
}

export function createProceduralTextures(THREE) {
  const loader = new THREE.TextureLoader();
  const grass = loader.load(makeCanvas(drawGrassTexture).toDataURL());
  const stone = loader.load(makeCanvas(drawStoneTexture).toDataURL());
  const diamond = loader.load(makeCanvas(drawDiamondTexture).toDataURL());
  for (const t of [grass, stone, diamond]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;
  }
  return { grass, stone, diamond };
}

function rgbToCss(rgb) {
  const r = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255);
  const g = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255);
  const b = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255);
  return `rgb(${r},${g},${b})`;
}

function cycleToSkyColors(cycle) {
  const zenith = rgbToCss(cycle.sky);
  const horizon = rgbToCss([
    cycle.sky[0] * 0.65 + cycle.amb[0] * 0.35,
    cycle.sky[1] * 0.65 + cycle.amb[1] * 0.35,
    cycle.sky[2] * 0.65 + cycle.amb[2] * 0.35,
  ]);
  const ground = rgbToCss([
    cycle.amb[0] * 0.22,
    cycle.amb[1] * 0.28,
    cycle.amb[2] * 0.18,
  ]);
  return { zenith, horizon, ground };
}

/** Skybox cubemap that updates each frame from the day/night cycle. */
export function createDynamicSkybox(THREE) {
  const canvases = [];
  const faceGradients = [
    ["zenith", "horizon"],
    ["zenith", "horizon"],
    ["zenith", "zenith"],
    ["horizon", "ground"],
    ["zenith", "horizon"],
    ["zenith", "horizon"],
  ];

  for (let i = 0; i < 6; i++) {
    const c = document.createElement("canvas");
    c.width = TEX_SIZE;
    c.height = TEX_SIZE;
    canvases.push(c);
  }

  const texture = new THREE.CubeTexture(canvases);
  texture.colorSpace = THREE.SRGBColorSpace;

  function update(cycle) {
    const colors = cycleToSkyColors(cycle);
    const pick = (key) => colors[key];

    for (let i = 0; i < 6; i++) {
      const [topKey, bottomKey] = faceGradients[i];
      const ctx = canvases[i].getContext("2d");
      drawSkyFace(ctx, TEX_SIZE, pick(topKey), pick(bottomKey));
    }
    texture.needsUpdate = true;
  }

  update({
    sky: [0.55, 0.78, 0.96],
    amb: [1.0, 0.97, 0.95],
  });

  return { texture, update };
}

/** @deprecated Use createDynamicSkybox */
export function createSkyboxCubeTexture(THREE) {
  return createDynamicSkybox(THREE).texture;
}
