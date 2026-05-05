// ============================================================
// Assignment 3 - Zombie Escape (first-person voxel world)
// ============================================================

const VSHADER_SOURCE = `
attribute vec4 a_Position;
attribute vec2 a_UV;
varying vec2 v_UV;
uniform mat4 u_ModelMatrix;
uniform mat4 u_ViewMatrix;
uniform mat4 u_ProjectionMatrix;
uniform vec2 u_uvScale;
void main() {
  gl_Position = u_ProjectionMatrix * u_ViewMatrix * u_ModelMatrix * a_Position;
  v_UV = a_UV * u_uvScale;
}
`;

const FSHADER_SOURCE = `
precision mediump float;
varying vec2 v_UV;
uniform vec4 u_baseColor;
uniform float u_texColorWeight;
uniform sampler2D u_Sampler0;
uniform sampler2D u_Sampler1;
uniform sampler2D u_Sampler2;
uniform sampler2D u_Sampler3;
uniform sampler2D u_Sampler4;
uniform int u_whichTexture;
uniform vec3 u_ambient;
void main() {
  vec4 texColor = u_baseColor;
  if      (u_whichTexture == 0) texColor = texture2D(u_Sampler0, v_UV);
  else if (u_whichTexture == 1) texColor = texture2D(u_Sampler1, v_UV);
  else if (u_whichTexture == 2) texColor = texture2D(u_Sampler2, v_UV);
  else if (u_whichTexture == 3) texColor = texture2D(u_Sampler3, v_UV);
  else if (u_whichTexture == 4) texColor = texture2D(u_Sampler4, v_UV);
  gl_FragColor = (1.0 - u_texColorWeight) * u_baseColor + u_texColorWeight * texColor;
  gl_FragColor.rgb *= u_ambient;
}
`;

// ---------- WebGL state ----------
let canvas;
let gl;

let a_Position;
let a_UV;
let u_ModelMatrix;
let u_ViewMatrix;
let u_ProjectionMatrix;
let u_baseColor;
let u_texColorWeight;
let u_whichTexture;
let u_uvScale;
let u_ambient;
let u_Sampler0, u_Sampler1, u_Sampler2, u_Sampler3, u_Sampler4;

let g_cubeBuffer = null;
const CUBE_VERTS = 36;
const CUBE_STRIDE_BYTES = 5 * 4; // 5 floats * 4 bytes
const CUBE_UV_OFFSET = 3 * 4;

// ---------- Camera & game state ----------
let g_camera;

const MAP_SIZE = 32;
const MAX_HEIGHT = 4;
let g_map; // Int8Array[MAP_SIZE][MAP_SIZE]
// Per-column wall texture (TEX_STONE=procedural stone bricks); fixed when map is built / first placed.
let g_cellTex; // Int8Array[MAP_SIZE][MAP_SIZE]
let g_goalX, g_goalZ;

// Pre-flattened wall list, rebuilt only when the map changes.
// Layout: [cellX, cellZ, h, cellX, cellZ, h, ...]
let g_wallList = null;

let g_keys = Object.create(null);

let g_zombiePos = { x: 0, z: 0 };
let g_zombieYaw = 0;
let g_gameState = "play"; // "play" | "won" | "caught"
let g_status = "Find the diamond block to escape!";

// ---------- Per-frame scratch (avoid GC) ----------
const g_tmpModel = new Matrix4();

// ---------- Perf ----------
let g_startTime = performance.now() / 1000;
let g_seconds = 0;
let g_lastTickSeconds = 0;
let g_frameCount = 0;
let g_lastPerfStamp = performance.now();

// ---------- Day / night cycle (Wow) ----------
const DAY_LENGTH = 90;
let g_timeScale = 1.0;
let g_timeOfDay = 0.3;
let g_currentSky = [0.55, 0.78, 0.96];
let g_currentAmbient = [1.0, 1.0, 1.0];

const SKY_KEYS = [
  { t: 0.0, sky: [0.95, 0.55, 0.3], amb: [1.05, 0.78, 0.62] },
  { t: 0.2, sky: [0.55, 0.78, 0.96], amb: [1.0, 0.97, 0.95] },
  { t: 0.5, sky: [0.42, 0.72, 0.96], amb: [1.0, 1.0, 1.0] },
  { t: 0.75, sky: [0.97, 0.45, 0.25], amb: [1.05, 0.74, 0.58] },
  { t: 0.92, sky: [0.04, 0.06, 0.18], amb: [0.4, 0.45, 0.65] },
];
const SKY_CYCLE = SKY_KEYS.concat([
  { t: 1.0, sky: SKY_KEYS[0].sky.slice(), amb: SKY_KEYS[0].amb.slice() },
]);

// ---------- Texture IDs ----------
const TEX_GRASS = 1;
const TEX_STONE = 3;
const TEX_GOLD = 4;
const TEX_NONE = -1;

// ---------- Color palette (zombie) ----------
const COL_ZOMBIE_HEAD = [0.30, 0.65, 0.30, 1.0];
const COL_ZOMBIE_EYE = [0.05, 0.05, 0.05, 1.0];
const COL_ZOMBIE_SHIRT = [0.20, 0.55, 0.85, 1.0];
const COL_ZOMBIE_PANTS = [0.15, 0.20, 0.50, 1.0];

// Passive mobs (cosmetic; no AI / no collision).
const ANIMAL_PIG = 0;
const ANIMAL_COW = 1;
const ANIMAL_CHICKEN = 2;
const ANIMAL_SHEEP = 3;
let g_animals = [];

const COL_PIG_BODY = [0.94, 0.56, 0.59, 1.0];
const COL_PIG_SNOUT = [0.78, 0.46, 0.5, 1.0];
const COL_PIG_LEG = [0.85, 0.48, 0.52, 1.0];
const COL_COW_BODY = [0.45, 0.27, 0.18, 1.0];
const COL_COW_PATCH = [0.96, 0.94, 0.9, 1.0];
const COL_COW_HORN = [0.85, 0.78, 0.6, 1.0];
const COL_COW_SNOUT = [0.84, 0.65, 0.55, 1.0];
const COL_CHICKEN = [0.95, 0.95, 0.95, 1.0];
const COL_CHICK_BEAK = [1.0, 0.65, 0.0, 1.0];
const COL_CHICK_WATTLE = [0.82, 0.12, 0.12, 1.0];
const COL_CHICK_LEG = [0.95, 0.85, 0.2, 1.0];
const COL_SHEEP_WOOL = [0.96, 0.96, 0.92, 1.0];
const COL_SHEEP_FACE = [0.7, 0.62, 0.55, 1.0];
const COL_EYE = [0.05, 0.05, 0.05, 1.0];
const COL_PIG_EAR = [0.82, 0.45, 0.5, 1.0];
const COL_PIG_HOOF = [0.35, 0.18, 0.18, 1.0];
const COL_COW_HOOF = [0.18, 0.12, 0.08, 1.0];
const COL_COW_UDDER = [0.95, 0.66, 0.66, 1.0];
const COL_CHICK_COMB = [0.82, 0.12, 0.12, 1.0];
const COL_CHICK_TAIL = [0.85, 0.85, 0.85, 1.0];
const COL_SHEEP_EAR = [0.62, 0.55, 0.5, 1.0];
const COL_TAIL_TUFT = [0.15, 0.1, 0.05, 1.0];
const COL_EYE_HI = [1.0, 1.0, 1.0, 1.0];

// ============================================================
// Entry point
// ============================================================
function main() {
  setupWebGL();
  connectVariablesToGLSL();
  initCubeBuffer();
  initTextures();
  resetGame();
  setupInput();

  gl.clearColor(0.6, 0.8, 1.0, 1.0);
  requestAnimationFrame(tick);
}

function setupWebGL() {
  canvas = document.getElementById("webgl");
  gl = canvas.getContext("webgl", { preserveDrawingBuffer: false });
  if (!gl) {
    throw new Error("Failed to get WebGL context");
  }
  gl.enable(gl.DEPTH_TEST);
}

function connectVariablesToGLSL() {
  if (!initShaders(gl, VSHADER_SOURCE, FSHADER_SOURCE)) {
    throw new Error("Failed to initialize shaders");
  }

  a_Position = gl.getAttribLocation(gl.program, "a_Position");
  a_UV = gl.getAttribLocation(gl.program, "a_UV");
  u_ModelMatrix = gl.getUniformLocation(gl.program, "u_ModelMatrix");
  u_ViewMatrix = gl.getUniformLocation(gl.program, "u_ViewMatrix");
  u_ProjectionMatrix = gl.getUniformLocation(gl.program, "u_ProjectionMatrix");
  u_baseColor = gl.getUniformLocation(gl.program, "u_baseColor");
  u_texColorWeight = gl.getUniformLocation(gl.program, "u_texColorWeight");
  u_whichTexture = gl.getUniformLocation(gl.program, "u_whichTexture");
  u_uvScale = gl.getUniformLocation(gl.program, "u_uvScale");
  u_ambient = gl.getUniformLocation(gl.program, "u_ambient");
  u_Sampler0 = gl.getUniformLocation(gl.program, "u_Sampler0");
  u_Sampler1 = gl.getUniformLocation(gl.program, "u_Sampler1");
  u_Sampler2 = gl.getUniformLocation(gl.program, "u_Sampler2");
  u_Sampler3 = gl.getUniformLocation(gl.program, "u_Sampler3");
  u_Sampler4 = gl.getUniformLocation(gl.program, "u_Sampler4");

  gl.uniform3f(u_ambient, 1.0, 1.0, 1.0);
}

// ============================================================
// Cube geometry: single interleaved (pos + UV) buffer.
// ============================================================
function initCubeBuffer() {
  // For each face: 6 vertices (two triangles), each with x,y,z,u,v.
  // UVs use the full 0..1 square so each face shows the entire texture.
  // prettier-ignore
  const v = new Float32Array([
    // Front (+Z)
    -0.5, -0.5,  0.5,   0, 0,
     0.5, -0.5,  0.5,   1, 0,
     0.5,  0.5,  0.5,   1, 1,
    -0.5, -0.5,  0.5,   0, 0,
     0.5,  0.5,  0.5,   1, 1,
    -0.5,  0.5,  0.5,   0, 1,
    // Back (-Z)
     0.5, -0.5, -0.5,   0, 0,
    -0.5, -0.5, -0.5,   1, 0,
    -0.5,  0.5, -0.5,   1, 1,
     0.5, -0.5, -0.5,   0, 0,
    -0.5,  0.5, -0.5,   1, 1,
     0.5,  0.5, -0.5,   0, 1,
    // Left (-X)
    -0.5, -0.5, -0.5,   0, 0,
    -0.5, -0.5,  0.5,   1, 0,
    -0.5,  0.5,  0.5,   1, 1,
    -0.5, -0.5, -0.5,   0, 0,
    -0.5,  0.5,  0.5,   1, 1,
    -0.5,  0.5, -0.5,   0, 1,
    // Right (+X)
     0.5, -0.5,  0.5,   0, 0,
     0.5, -0.5, -0.5,   1, 0,
     0.5,  0.5, -0.5,   1, 1,
     0.5, -0.5,  0.5,   0, 0,
     0.5,  0.5, -0.5,   1, 1,
     0.5,  0.5,  0.5,   0, 1,
    // Top (+Y)
    -0.5,  0.5,  0.5,   0, 0,
     0.5,  0.5,  0.5,   1, 0,
     0.5,  0.5, -0.5,   1, 1,
    -0.5,  0.5,  0.5,   0, 0,
     0.5,  0.5, -0.5,   1, 1,
    -0.5,  0.5, -0.5,   0, 1,
    // Bottom (-Y)
    -0.5, -0.5, -0.5,   0, 0,
     0.5, -0.5, -0.5,   1, 0,
     0.5, -0.5,  0.5,   1, 1,
    -0.5, -0.5, -0.5,   0, 0,
     0.5, -0.5,  0.5,   1, 1,
    -0.5, -0.5,  0.5,   0, 1,
  ]);

  g_cubeBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);

  gl.vertexAttribPointer(a_Position, 3, gl.FLOAT, false, CUBE_STRIDE_BYTES, 0);
  gl.vertexAttribPointer(a_UV, 2, gl.FLOAT, false, CUBE_STRIDE_BYTES, CUBE_UV_OFFSET);
  gl.enableVertexAttribArray(a_Position);
  gl.enableVertexAttribArray(a_UV);
}

// ============================================================
// Procedural textures (no external image files).
// ============================================================
function initTextures() {
  const texSky = createProcTexture(64, drawSkyTexture);
  const texGrass = createProcTexture(64, drawGrassTexture);
  const texStone = createProcTexture(64, drawStoneTexture);
  const texGold = createProcTexture(64, drawDiamondTexture);

  bindToUnit(0, texSky, u_Sampler0);
  bindToUnit(1, texGrass, u_Sampler1);
  bindToUnit(3, texStone, u_Sampler3);
  bindToUnit(4, texGold, u_Sampler4);

  loadTextureFromCandidates(texGrass, [
    "textures/grass.jpg",
    "textures/grass.jpeg",
    "grass.jpg",
    "grass.jpeg",
  ]);
}

function bindToUnit(unit, texture, samplerLoc) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(samplerLoc, unit);
}

function createProcTexture(size, paintFn) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  paintFn(ctx, size);

  const tex = gl.createTexture();
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

function uploadImageToTexture(texture, image) {
  const POT = 256;
  let src = image;
  const w = image.width || image.videoWidth || 0;
  const h = image.height || image.videoHeight || 0;
  if (w > 0 && h > 0 && (w !== POT || h !== POT)) {
    const c = document.createElement("canvas");
    c.width = POT;
    c.height = POT;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image, 0, 0, w, h, 0, 0, POT, POT);
    src = c;
  }
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
}

function loadTextureFromCandidates(texture, candidates) {
  const tryAt = (idx) => {
    if (idx >= candidates.length) return;
    const img = new Image();
    img.onload = () => uploadImageToTexture(texture, img);
    img.onerror = () => tryAt(idx + 1);
    img.src = candidates[idx];
  };
  tryAt(0);
}

// Minecraft-native 16x16 logical texels scaled to texture `size` (64 -> 4px per texel).
function px(ctx, gx, gy, color, scale) {
  ctx.fillStyle = color;
  ctx.fillRect(gx * scale, gy * scale, scale, scale);
}

function drawPattern16(ctx, size, paintFn) {
  const s = size / 16;
  for (let gy = 0; gy < 16; gy++) {
    for (let gx = 0; gx < 16; gx++) {
      px(ctx, gx, gy, paintFn(gx, gy), s);
    }
  }
}

function drawSkyTexture(ctx, size) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, "#a4d6f7");
  grad.addColorStop(0.35, "#8ec8f0");
  grad.addColorStop(1, "#7bbef0");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
}

function drawGrassTexture(ctx, size) {
  // Plains-tinted palette weighted toward the base #79c05a.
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
  const bright = "#a8e57a";
  for (let i = 0; i < 6; i++) {
    const gx = Math.floor(pseudoNoise(i * 13.1, i * 17.3) * 15) % 15;
    const gy = Math.floor(pseudoNoise(i * 19.7, i * 23.1) * 15) % 15;
    px(ctx, gx, gy, bright, s);
    if ((i % 2) === 0) px(ctx, gx + 1, gy, bright, s);
  }
}

function drawStoneTexture(ctx, size) {
  const s = size / 16;
  // Authentic Minecraft running-bond stone bricks: 4 horizontal courses of 4 px,
  // staggered between courses (8 px wide per brick on each row, but offset).
  drawPattern16(ctx, size, (gx, gy) => {
    // Horizontal mortar.
    if (gy % 4 === 0) return "#3f3f3f";
    const course = Math.floor(gy / 4); // 0..3
    const isOffset = course % 2 === 1;
    // Vertical mortar columns:
    //   non-offset courses (0, 2): mortar at x = 0 and x = 8
    //   offset courses (1, 3):     mortar at x = 4 and x = 12
    if (!isOffset && (gx === 0 || gx === 8)) return "#3f3f3f";
    if (isOffset && (gx === 4 || gx === 12)) return "#3f3f3f";

    // Determine which brick (8x4 cell) this pixel belongs to.
    const baseX = isOffset
      ? (gx < 4 ? 0 : gx < 12 ? 4 : 12)
      : (gx < 8 ? 0 : 8);
    const brickKey = baseX * 13 + course * 7;
    const n = pseudoNoise(brickKey, brickKey * 1.7);
    const shade = 110 + Math.floor(n * 36);
    return `rgb(${shade},${shade},${shade})`;
  });
  // Two cracked bricks: course 1 (offset) starting x=4, and course 2 (non-offset) starting x=8.
  const cracks = [
    { x0: 4, x1: 11, y0: 4, y1: 7 },
    { x0: 8, x1: 15, y0: 8, y1: 11 },
  ];
  for (let k = 0; k < cracks.length; k++) {
    const c = cracks[k];
    for (let gy = c.y0 + 1; gy <= c.y1; gy++) {
      for (let gx = c.x0 + 1; gx <= c.x1; gx++) {
        const n = pseudoNoise(gx * 5.1 + k, gy * 7.3 + k);
        if (n < 0.18) px(ctx, gx, gy, "#5a5a5a", s);
      }
    }
  }
  // Per-brick top-left highlight (1 px) for the chiseled look.
  const hi = "#9a9a9a";
  for (let course = 0; course < 4; course++) {
    const isOffset = course % 2 === 1;
    const startsX = isOffset ? [0, 4, 12] : [0, 8];
    for (let i = 0; i < startsX.length; i++) {
      const sx = startsX[i] + 1;
      const sy = course * 4 + 1;
      if (sx < 16 && sy < 16) px(ctx, sx, sy, hi, s);
    }
  }
}

function drawDiamondTexture(ctx, size) {
  const s = size / 16;
  // Vivid cyan body so the diamond block reads as itself, not as cyan grass.
  ctx.fillStyle = "#63efef";
  ctx.fillRect(0, 0, size, size);

  // Chiseled bevel: bright top/left highlight, darker bottom/right shadow.
  for (let i = 0; i < 16; i++) {
    px(ctx, i, 0, "#b6ffff", s);
    px(ctx, 0, i, "#b6ffff", s);
    px(ctx, i, 15, "#4a9e9e", s);
    px(ctx, 15, i, "#4a9e9e", s);
  }

  // Six diamond "gem" nodes (corners + central pair) with a white shine and teal depth.
  const nodes = [
    { x: 3, y: 3 }, { x: 12, y: 3 },
    { x: 3, y: 12 }, { x: 12, y: 12 },
    { x: 7, y: 7 }, { x: 8, y: 8 },
  ];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    px(ctx, n.x, n.y, "#ffffff", s);
    if (n.x + 1 < 16) px(ctx, n.x + 1, n.y, "#33cccc", s);
    if (n.y + 1 < 16) px(ctx, n.x, n.y + 1, "#33cccc", s);
  }
}

function pseudoNoise(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function lerp3(a, b, k) {
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function sampleSkyKeys(t) {
  let tt = t % 1;
  if (tt < 0) tt += 1;
  for (let i = 0; i < SKY_CYCLE.length - 1; i++) {
    const k0 = SKY_CYCLE[i];
    const k1 = SKY_CYCLE[i + 1];
    if (tt >= k0.t && tt <= k1.t) {
      const span = k1.t - k0.t;
      const u = span > 1e-6 ? (tt - k0.t) / span : 0;
      return {
        sky: lerp3(k0.sky, k1.sky, u),
        amb: lerp3(k0.amb, k1.amb, u),
      };
    }
  }
  return { sky: SKY_KEYS[0].sky.slice(), amb: SKY_KEYS[0].amb.slice() };
}

function timePhaseLabel(t) {
  let tt = t % 1;
  if (tt < 0) tt += 1;
  if (tt < 0.12) return "Dawn";
  if (tt < 0.35) return "Morning";
  if (tt < 0.62) return "Noon";
  if (tt < 0.82) return "Dusk";
  return "Night";
}

function updateTimeHud() {
  const el = document.getElementById("timeOfDay");
  if (!el) return;
  const phase = timePhaseLabel(g_timeOfDay);
  el.textContent =
    phase + " | time " + (g_timeOfDay * 100).toFixed(0) + "% | " +
    (g_timeScale > 1 ? "6x speed (T)" : "1x speed (T)");
}

// ============================================================
// World map (32x32 height grid).
// MAP_LEGEND: each row is constant z, characters are heights at each x.
// ============================================================
const MAP_LEGEND = [
  "44444444444444444444444444444444",
  "4..............................4",
  "4..222.....3....22.............4",
  "4..2.2.....3....2..............4",
  "4..222.111.3....22.....4....4..4",
  "4..........3...........4....4..4",
  "4...22222..3...........44444...4",
  "4...........11....2222.........4",
  "4..3............3..............4",
  "4..3...4....333.3..2222222.....4",
  "4..3...4........3..............4",
  "4......4...........2....2......4",
  "4..1...4..2222222..2....2.....24",
  "4..1.......................1..24",
  "4..1...3....1...........11....24",
  "4......3....1.....3............4",
  "4......3....1.....3..2222222...4",
  "4...........1.....3............4",
  "4.........33333................4",
  "4..............4....22222......4",
  "4..2..........44....2..........4",
  "4..2....11....4.....2....3.....4",
  "4..2....1.....4.....2....3.....4",
  "4.......1...........22222......4",
  "4...3.....3............333.....4",
  "4...3.....3....22..............4",
  "4...3.....3....2.......2222....4",
  "4...3.....3....2..........2....4",
  "4..............22222......2....4",
  "4.........................2....4",
  "4..............................4",
  "44444444444444444444444444444444",
];

function buildMapFromLegend() {
  const map = new Array(MAP_SIZE);
  const cellTex = new Array(MAP_SIZE);
  for (let x = 0; x < MAP_SIZE; x++) {
    map[x] = new Int8Array(MAP_SIZE);
    cellTex[x] = new Int8Array(MAP_SIZE);
  }
  for (let z = 0; z < MAP_SIZE; z++) {
    const row = MAP_LEGEND[z];
    for (let x = 0; x < MAP_SIZE; x++) {
      const ch = row.charAt(x);
      const h = ch === "." ? 0 : parseInt(ch, 10) || 0;
      map[x][z] = h;
      cellTex[x][z] = TEX_STONE;
    }
  }
  return { map: map, cellTex: cellTex };
}

function rebuildWallList() {
  const list = [];
  for (let x = 0; x < MAP_SIZE; x++) {
    for (let z = 0; z < MAP_SIZE; z++) {
      const h = g_map[x][z];
      if (h > 0) {
        list.push(x, z, h);
      }
    }
  }
  g_wallList = new Int16Array(list);
}

// Nearest empty cell inside the perimeter (for spawn / goal / mob).
function findOpenCell(preferX, preferZ) {
  if (
    preferX > 0 &&
    preferZ > 0 &&
    preferX < MAP_SIZE - 1 &&
    preferZ < MAP_SIZE - 1 &&
    g_map[preferX][preferZ] === 0
  ) {
    return { x: preferX, z: preferZ };
  }
  for (let r = 1; r < MAP_SIZE; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const x = preferX + dx;
        const z = preferZ + dz;
        if (
          x > 0 &&
          z > 0 &&
          x < MAP_SIZE - 1 &&
          z < MAP_SIZE - 1 &&
          g_map[x][z] === 0
        ) {
          return { x: x, z: z };
        }
      }
    }
  }
  return { x: 1, z: 1 };
}

function pickRandomOpenCell() {
  const candidates = [];
  for (let x = 1; x < MAP_SIZE - 1; x++) {
    for (let z = 1; z < MAP_SIZE - 1; z++) {
      if (g_map[x][z] === 0) candidates.push(x, z);
    }
  }
  if (candidates.length === 0) return { x: 1, z: 1 };
  const idx = Math.floor(Math.random() * (candidates.length / 2)) * 2;
  return { x: candidates[idx], z: candidates[idx + 1] };
}

// ============================================================
// Game lifecycle
// ============================================================
function resetGame() {
  const built = buildMapFromLegend();
  g_map = built.map;
  g_cellTex = built.cellTex;

  const goal = pickRandomOpenCell();
  g_goalX = goal.x;
  g_goalZ = goal.z;
  // Goal cell must be open (we draw the goal block separately).
  g_map[g_goalX][g_goalZ] = 0;

  rebuildWallList();

  // Spawn in a guaranteed-empty cell; eye height above height-1 walls.
  g_camera = new Camera(canvas);
  const spawn = findOpenCell(1, 1);
  g_camera.eye.setXYZ(spawn.x + 0.5, 1.2, spawn.z + 0.5);
  g_camera.at.setXYZ(spawn.x + 1.5, 1.2, spawn.z + 0.5);
  g_camera.up.setXYZ(0, 1, 0);
  g_camera.pitch = 0;
  g_camera.updateView();

  const zSpawn = findOpenCell(16, 16);
  g_zombiePos.x = zSpawn.x + 0.5;
  g_zombiePos.z = zSpawn.z + 0.5;
  g_zombieYaw = 0;

  const ap = findOpenCell(5, 11);
  const ac = findOpenCell(8, 18);
  const ak = findOpenCell(24, 5);
  const as = findOpenCell(4, 18);
  const ap2 = findOpenCell(16, 25);
  g_animals = [
    { kind: ANIMAL_PIG, x: ap.x, z: ap.z, yaw: 30, phase: 0.0 },
    { kind: ANIMAL_COW, x: ac.x, z: ac.z, yaw: -45, phase: 1.3 },
    { kind: ANIMAL_CHICKEN, x: ak.x, z: ak.z, yaw: 90, phase: 2.7 },
    { kind: ANIMAL_SHEEP, x: as.x, z: as.z, yaw: 180, phase: 0.8 },
    { kind: ANIMAL_PIG, x: ap2.x, z: ap2.z, yaw: -90, phase: 2.1 },
  ];

  g_gameState = "play";
  g_status = "Find the diamond block to escape!";
  updateStatusText();
}

// ============================================================
// Input
// ============================================================
function setupInput() {
  document.addEventListener("keydown", (e) => {
    g_keys[e.code] = true;
    if (e.code === "KeyR") {
      resetGame();
    }
    if (e.code === "KeyT" && !e.repeat) {
      g_timeScale = g_timeScale === 1.0 ? 6.0 : 1.0;
      updateTimeHud();
    }
    // Prevent scrolling with WASD when canvas is focused.
    if (
      e.code === "KeyW" || e.code === "KeyA" || e.code === "KeyS" ||
      e.code === "KeyD" || e.code === "KeyQ" || e.code === "KeyE" ||
      e.code === "KeyT"
    ) {
      e.preventDefault();
    }
  });
  document.addEventListener("keyup", (e) => {
    g_keys[e.code] = false;
  });

  canvas.addEventListener("click", () => {
    if (document.pointerLockElement !== canvas) {
      canvas.requestPointerLock();
    }
  });

  document.addEventListener("pointerlockchange", () => {
    const hint = document.getElementById("lockHint");
    if (hint) {
      hint.style.display =
        document.pointerLockElement === canvas ? "none" : "block";
    }
  });

  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement !== canvas) return;
    g_camera.panMouse(e.movementX, e.movementY);
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("mousedown", (e) => {
    if (document.pointerLockElement !== canvas) return;
    if (e.button === 0) {
      tryDeleteBlockInFront();
    } else if (e.button === 2) {
      tryAddBlockInFront();
    }
  });
}

function pollKeys(dt) {
  if (g_gameState !== "play") return;
  const moveSpeed = 4.0 * dt; // world units / second
  const turnSpeed = 75.0 * dt; // degrees / second
  if (g_keys.KeyW) tryMove(() => g_camera.moveForward(moveSpeed));
  if (g_keys.KeyS) tryMove(() => g_camera.moveBackwards(moveSpeed));
  if (g_keys.KeyA) tryMove(() => g_camera.moveLeft(moveSpeed));
  if (g_keys.KeyD) tryMove(() => g_camera.moveRight(moveSpeed));
  if (g_keys.KeyQ) g_camera.panLeft(turnSpeed);
  if (g_keys.KeyE) g_camera.panRight(turnSpeed);
}

// Apply the move, lock Y so we stay at walking height regardless of pitch,
// then revert XZ if we ended up inside a wall.
function tryMove(applyMove) {
  const eye = g_camera.eye.elements;
  const at = g_camera.at.elements;
  const px = eye[0], py = eye[1], pz = eye[2];
  const ax = at[0], ay = at[1], az = at[2];
  applyMove();
  // Lock Y on both eye and at so the look direction's Y delta is preserved.
  eye[1] = py;
  at[1] = ay;
  if (collidesWithWalls(eye[0], eye[2])) {
    eye[0] = px; eye[2] = pz;
    at[0] = ax; at[2] = az;
  }
  g_camera.updateView();
}

function collidesWithWalls(x, z) {
  // Treat the player as a small AABB so we can't clip into corners.
  const r = 0.25;
  return (
    cellBlocked(x - r, z - r) ||
    cellBlocked(x + r, z - r) ||
    cellBlocked(x - r, z + r) ||
    cellBlocked(x + r, z + r)
  );
}

function cellBlocked(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix < 0 || iz < 0 || ix >= MAP_SIZE || iz >= MAP_SIZE) return true;
  return g_map[ix][iz] > 0;
}

// ============================================================
// Block add / delete (Minecraft-style).
// "In front" = the cell ~1.2 units forward from the camera in XZ.
// ============================================================
function getCellInFront() {
  const eye = g_camera.eye.elements;
  const at = g_camera.at.elements;
  let fx = at[0] - eye[0];
  let fz = at[2] - eye[2];
  const len = Math.hypot(fx, fz);
  if (len < 1e-5) return null;
  fx /= len; fz /= len;
  const tx = eye[0] + fx * 1.2;
  const tz = eye[2] + fz * 1.2;
  const ix = Math.floor(tx);
  const iz = Math.floor(tz);
  if (ix <= 0 || iz <= 0 || ix >= MAP_SIZE - 1 || iz >= MAP_SIZE - 1) return null;
  return { x: ix, z: iz };
}

function tryDeleteBlockInFront() {
  const c = getCellInFront();
  if (!c) return;
  if (c.x === g_goalX && c.z === g_goalZ) return; // protect the goal
  if (g_map[c.x][c.z] > 0) {
    g_map[c.x][c.z] -= 1;
    rebuildWallList();
  }
}

function tryAddBlockInFront() {
  const c = getCellInFront();
  if (!c) return;
  if (c.x === g_goalX && c.z === g_goalZ) return;
  if (g_map[c.x][c.z] < MAX_HEIGHT) {
    const wasEmpty = g_map[c.x][c.z] === 0;
    g_map[c.x][c.z] += 1;
    if (wasEmpty) {
      g_cellTex[c.x][c.z] = TEX_STONE;
    }
    rebuildWallList();
  }
}

// ============================================================
// Zombie AI: shuffle toward the player, slide along walls.
// ============================================================
function updateZombie(dt) {
  if (g_gameState !== "play") return;

  const eye = g_camera.eye.elements;
  const dx = eye[0] - g_zombiePos.x;
  const dz = eye[2] - g_zombiePos.z;
  const dist = Math.hypot(dx, dz);

  g_zombieYaw = Math.atan2(dx, dz) * (180 / Math.PI);

  if (dist > 1e-4) {
    const step = 1.5 * dt; // units / second
    const nx = dx / dist * step;
    const nz = dz / dist * step;

    const tryX = g_zombiePos.x + nx;
    const tryZ = g_zombiePos.z + nz;
    const blockerCheck = (x, z) => {
      const ix = Math.floor(x);
      const iz = Math.floor(z);
      if (ix < 0 || iz < 0 || ix >= MAP_SIZE || iz >= MAP_SIZE) return true;
      return g_map[ix][iz] > 0;
    };

    // Try diagonal step first; if blocked, try axis-aligned slides.
    if (!blockerCheck(tryX, tryZ)) {
      g_zombiePos.x = tryX;
      g_zombiePos.z = tryZ;
    } else if (!blockerCheck(tryX, g_zombiePos.z)) {
      g_zombiePos.x = tryX;
    } else if (!blockerCheck(g_zombiePos.x, tryZ)) {
      g_zombiePos.z = tryZ;
    }
  }

  // Win / lose checks.
  const goalDist = Math.hypot(
    eye[0] - (g_goalX + 0.5),
    eye[2] - (g_goalZ + 0.5)
  );
  if (goalDist < 0.7) {
    g_gameState = "won";
    g_status = "You Escaped! Press R to play again.";
    updateStatusText();
    return;
  }
  if (dist < 0.6) {
    g_gameState = "caught";
    g_status = "Caught! Press R to restart.";
    updateStatusText();
  }
}

function updateStatusText() {
  const el = document.getElementById("status");
  if (el) {
    el.textContent = g_status;
    el.style.color =
      g_gameState === "won"
        ? "#7cff7c"
        : g_gameState === "caught"
        ? "#ff6868"
        : "#ffd84a";
  }
}

// ============================================================
// Render loop
// ============================================================
function tick(timestamp) {
  g_seconds = performance.now() / 1000 - g_startTime;
  const dt = Math.min(0.05, g_seconds - g_lastTickSeconds);
  g_lastTickSeconds = g_seconds;

  g_timeOfDay = (g_timeOfDay + (dt * g_timeScale) / DAY_LENGTH) % 1;

  pollKeys(dt);
  updateZombie(dt);
  renderScene();
  updateFPS();

  requestAnimationFrame(tick);
}

function renderScene() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.uniformMatrix4fv(u_ProjectionMatrix, false, g_camera.projectionMatrix.elements);
  gl.uniformMatrix4fv(u_ViewMatrix, false, g_camera.viewMatrix.elements);

  const cycle = sampleSkyKeys(g_timeOfDay);
  g_currentSky = cycle.sky;
  gl.uniform3f(u_ambient, cycle.amb[0], cycle.amb[1], cycle.amb[2]);
  g_currentAmbient = cycle.amb;
  updateTimeHud();

  // Cube buffer is bound once at init; nothing to re-bind per frame.
  drawSky();
  drawSun();
  drawMoon();
  drawGround();
  drawWalls();
  drawGoalBlock();
  drawZombie();
  drawAnimals();
}

function drawColoredCube(model, color) {
  gl.uniformMatrix4fv(u_ModelMatrix, false, model.elements);
  gl.uniform4f(u_baseColor, color[0], color[1], color[2], color[3]);
  gl.uniform1f(u_texColorWeight, 0.0);
  gl.uniform1i(u_whichTexture, TEX_NONE);
  gl.uniform2f(u_uvScale, 1.0, 1.0);
  gl.drawArrays(gl.TRIANGLES, 0, CUBE_VERTS);
}

// Textured cube; baseColor is used as a tint when weight < 1.
function drawTexturedCube(model, texId, tint) {
  gl.uniformMatrix4fv(u_ModelMatrix, false, model.elements);
  if (tint) {
    gl.uniform4f(u_baseColor, tint[0], tint[1], tint[2], tint[3]);
  } else {
    gl.uniform4f(u_baseColor, 1.0, 1.0, 1.0, 1.0);
  }
  gl.uniform1f(u_texColorWeight, 1.0);
  gl.uniform1i(u_whichTexture, texId);
  gl.uniform2f(u_uvScale, 1.0, 1.0);
  gl.drawArrays(gl.TRIANGLES, 0, CUBE_VERTS);
}

function drawSky() {
  const eye = g_camera.eye.elements;
  g_tmpModel.setIdentity();
  g_tmpModel.translate(eye[0], eye[1], eye[2]);
  g_tmpModel.scale(400, 400, 400);
  // Sky is a backdrop: do not write depth so sun/moon (closer) still draw.
  gl.depthMask(false);
  drawColoredCube(g_tmpModel, [
    g_currentSky[0],
    g_currentSky[1],
    g_currentSky[2],
    1.0,
  ]);
  gl.depthMask(true);
}

function drawSun() {
  const eye = g_camera.eye.elements;
  const a = g_timeOfDay * Math.PI * 2 - Math.PI / 2;
  if (Math.sin(a) < -0.05) return;
  const r = 180;
  const x = eye[0] + Math.cos(a) * r;
  const y = eye[1] + Math.sin(a) * r;
  const z = eye[2];
  g_tmpModel.setIdentity();
  g_tmpModel.translate(x, y, z);
  g_tmpModel.scale(20, 20, 20);
  drawColoredCube(g_tmpModel, [1.0, 0.95, 0.55, 1.0]);
}

function drawMoon() {
  const eye = g_camera.eye.elements;
  const a = g_timeOfDay * Math.PI * 2 - Math.PI / 2 + Math.PI;
  if (Math.sin(a) < -0.05) return;
  const r = 180;
  const x = eye[0] + Math.cos(a) * r;
  const y = eye[1] + Math.sin(a) * r;
  const z = eye[2];
  g_tmpModel.setIdentity();
  g_tmpModel.translate(x, y, z);
  g_tmpModel.scale(16, 16, 16);
  drawColoredCube(g_tmpModel, [0.85, 0.9, 1.0, 1.0]);
}

function drawGround() {
  g_tmpModel.setIdentity();
  g_tmpModel.translate(MAP_SIZE / 2, -0.05, MAP_SIZE / 2);
  g_tmpModel.scale(MAP_SIZE, 0.1, MAP_SIZE);
  gl.uniformMatrix4fv(u_ModelMatrix, false, g_tmpModel.elements);
  gl.uniform4f(u_baseColor, 1.0, 1.0, 1.0, 1.0);
  gl.uniform1f(u_texColorWeight, 1.0);
  gl.uniform1i(u_whichTexture, TEX_GRASS);
  // Tile so each world cell shows one full grass-block texture.
  gl.uniform2f(u_uvScale, MAP_SIZE, MAP_SIZE);
  gl.drawArrays(gl.TRIANGLES, 0, CUBE_VERTS);
  gl.uniform2f(u_uvScale, 1.0, 1.0);
}

function drawWalls() {
  const list = g_wallList;
  if (!list) return;
  for (let i = 0; i < list.length; i += 3) {
    const x = list[i];
    const z = list[i + 1];
    const h = list[i + 2];
    const texId = g_cellTex[x][z];
    for (let y = 0; y < h; y++) {
      g_tmpModel.setIdentity();
      g_tmpModel.translate(x + 0.5, y + 0.5, z + 0.5);
      drawTexturedCube(g_tmpModel, texId, null);
    }
  }
}

function drawGoalBlock() {
  // Hover height above the cell with a gentle bob.
  const HOVER_Y = 1.6;
  const bob = 0.2 * Math.sin(g_seconds * 2.0);
  // 90 deg/s yaw spin so it reads as "floating loot".
  const spin = (g_seconds * 90) % 360;

  // Block sits at y = HOVER_Y + bob, scaled to 0.7. Half-height is 0.35.
  const blockCenterY = HOVER_Y + bob;
  const blockTopY = blockCenterY + 0.35;

  g_tmpModel.setIdentity();
  g_tmpModel.translate(g_goalX + 0.5, blockCenterY, g_goalZ + 0.5);
  g_tmpModel.rotate(spin, 0, 1, 0);
  // Slight shrink so the spin reads cleanly without clipping the beacon.
  g_tmpModel.scale(0.7, 0.7, 0.7);
  drawTexturedCube(g_tmpModel, TEX_GOLD, null);

  // Beacon emerges from the top of the (hovering) block.
  drawGoalBeacon(blockTopY);
}

function drawGoalBeacon(baseY) {
  // Tall pulsing white column so the goal is visible from across the maze.
  const BEAM_HEIGHT = 30;
  const a = g_currentAmbient;
  const glow = 1.0 + 0.6 * (0.5 + 0.5 * Math.sin(g_seconds * 3.0));
  gl.uniform3f(u_ambient, glow, glow, glow);

  g_tmpModel.setIdentity();
  // Center the column so its base sits exactly on baseY (top of the block).
  g_tmpModel.translate(g_goalX + 0.5, baseY + BEAM_HEIGHT / 2, g_goalZ + 0.5);
  g_tmpModel.scale(0.25, BEAM_HEIGHT, 0.25);
  gl.depthMask(false);
  drawColoredCube(g_tmpModel, [1.0, 1.0, 1.0, 1.0]);
  gl.depthMask(true);

  gl.uniform3f(u_ambient, a[0], a[1], a[2]);
}

// ============================================================
// Zombie (Minecraft-style) - solid colored cubes, simple anim.
// ============================================================
function drawZombie() {
  const t = g_seconds;
  const legSwing = 20 * Math.sin(t * 4.0);
  const armBob = 5 * Math.sin(t * 4.0 + Math.PI / 2);

  const baseY = 0.0; // feet on the ground
  // Root transform: translate to zombie, then yaw to face the player.
  const rootBuilder = (out) => {
    out.setIdentity();
    out.translate(g_zombiePos.x, baseY, g_zombiePos.z);
    out.rotate(g_zombieYaw, 0, 1, 0);
    return out;
  };

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(-0.13, 0.375, 0);
  g_tmpModel.rotate(legSwing, 1, 0, 0);
  g_tmpModel.scale(0.25, 0.75, 0.25);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_PANTS);

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(0.13, 0.375, 0);
  g_tmpModel.rotate(-legSwing, 1, 0, 0);
  g_tmpModel.scale(0.25, 0.75, 0.25);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_PANTS);

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(0, 1.125, 0);
  g_tmpModel.scale(0.5, 0.75, 0.25);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_SHIRT);

  // +90° around X so arms point forward (zombie pose).
  rootBuilder(g_tmpModel);
  g_tmpModel.translate(-0.375, 1.4, 0.0);
  g_tmpModel.rotate(90 + armBob, 1, 0, 0);
  g_tmpModel.translate(0, -0.375, 0); // pivot at shoulder
  g_tmpModel.scale(0.25, 0.75, 0.25);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_SHIRT);

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(0.375, 1.4, 0.0);
  g_tmpModel.rotate(90 - armBob, 1, 0, 0);
  g_tmpModel.translate(0, -0.375, 0);
  g_tmpModel.scale(0.25, 0.75, 0.25);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_SHIRT);

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(0, 1.75, 0);
  g_tmpModel.scale(0.5, 0.5, 0.5);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_HEAD);

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(-0.11, 1.8, 0.255);
  g_tmpModel.scale(0.09, 0.09, 0.02);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_EYE);

  rootBuilder(g_tmpModel);
  g_tmpModel.translate(0.11, 1.8, 0.255);
  g_tmpModel.scale(0.09, 0.09, 0.02);
  drawColoredCube(g_tmpModel, COL_ZOMBIE_EYE);
}

// ============================================================
// Passive animals (decorative only)
// ============================================================
function animalRoot(out, cx, cz, yaw) {
  out.setIdentity();
  out.translate(cx, 0, cz);
  out.rotate(yaw, 0, 1, 0);
}

function animalPart(cx, cz, yaw, tx, ty, tz, sx, sy, sz, color) {
  animalRoot(g_tmpModel, cx, cz, yaw);
  g_tmpModel.translate(tx, ty, tz);
  g_tmpModel.scale(sx, sy, sz);
  drawColoredCube(g_tmpModel, color);
}

function drawPig(cx, cz, yaw, ph) {
  const t = g_seconds + ph;
  const legSwing = 8 * Math.sin(t * 2.2);
  const tailWag = 25 * Math.sin(t * 4.0);
  const breathe = 1.0 + 0.02 * Math.sin(t * 2.0);
  const earTwitch = 6 * Math.sin(t * 3.1 + 1.2);

  animalPart(
    cx, cz, yaw, 0, 0.55, 0,
    0.6 * breathe, 0.5 * breathe, 1.0,
    COL_PIG_BODY,
  );
  animalPart(cx, cz, yaw, 0, 0.55, -0.75, 0.5, 0.5, 0.5, COL_PIG_BODY);
  animalPart(cx, cz, yaw, 0, 0.45, -1.04, 0.22, 0.16, 0.08, COL_PIG_SNOUT);

  for (const sx of [-0.15, 0.15]) {
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(sx, 0.83, -0.62);
    g_tmpModel.rotate(earTwitch * (sx > 0 ? 1 : -1), 0, 0, 1);
    g_tmpModel.scale(0.1, 0.1, 0.06);
    drawColoredCube(g_tmpModel, COL_PIG_EAR);
  }

  for (const sx of [-0.13, 0.13]) {
    animalPart(cx, cz, yaw, sx, 0.65, -1.005, 0.07, 0.07, 0.03, COL_EYE);
    animalPart(cx, cz, yaw, sx + 0.018, 0.665, -1.022, 0.018, 0.018, 0.01, COL_EYE_HI);
  }

  animalRoot(g_tmpModel, cx, cz, yaw);
  g_tmpModel.translate(0, 0.6, 0.55);
  g_tmpModel.rotate(tailWag, 0, 1, 0);
  g_tmpModel.scale(0.07, 0.07, 0.18);
  drawColoredCube(g_tmpModel, COL_PIG_BODY);

  const leg = [[-0.2, -0.35, 1], [0.2, -0.35, -1], [-0.2, 0.35, -1], [0.2, 0.35, 1]];
  for (let i = 0; i < 4; i++) {
    const [lx, lz, dir] = leg[i];
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(lx, 0.32, lz);
    g_tmpModel.rotate(legSwing * dir, 1, 0, 0);
    g_tmpModel.translate(0, -0.16, 0);
    g_tmpModel.scale(0.18, 0.32, 0.18);
    drawColoredCube(g_tmpModel, COL_PIG_LEG);
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(lx, 0.32, lz);
    g_tmpModel.rotate(legSwing * dir, 1, 0, 0);
    g_tmpModel.translate(0, -0.32, 0);
    g_tmpModel.scale(0.19, 0.04, 0.19);
    drawColoredCube(g_tmpModel, COL_PIG_HOOF);
  }
}

function drawCow(cx, cz, yaw, ph) {
  const t = g_seconds + ph;
  const legSwing = 6 * Math.sin(t * 1.8);
  const tailSwing = 18 * Math.sin(t * 2.5);
  const headSway = 4 * Math.sin(t * 1.2 + 0.5);

  animalPart(cx, cz, yaw, 0, 1.05, 0, 0.7, 0.6, 1.1, COL_COW_BODY);
  animalPart(cx, cz, yaw, 0.28, 1.1, 0.2, 0.18, 0.32, 0.4, COL_COW_PATCH);
  animalPart(cx, cz, yaw, -0.22, 1.15, -0.25, 0.18, 0.26, 0.34, COL_COW_PATCH);
  animalPart(cx, cz, yaw, 0.08, 1.32, 0.4, 0.2, 0.18, 0.14, COL_COW_PATCH);
  animalPart(cx, cz, yaw, 0, 0.7, -0.05, 0.22, 0.14, 0.3, COL_COW_UDDER);

  animalRoot(g_tmpModel, cx, cz, yaw);
  g_tmpModel.translate(0, 1.1, 0.55);
  g_tmpModel.rotate(tailSwing, 1, 0, 0);
  g_tmpModel.translate(0, -0.22, 0.05);
  g_tmpModel.scale(0.1, 0.45, 0.1);
  drawColoredCube(g_tmpModel, COL_COW_BODY);
  animalRoot(g_tmpModel, cx, cz, yaw);
  g_tmpModel.translate(0, 1.1, 0.55);
  g_tmpModel.rotate(tailSwing, 1, 0, 0);
  g_tmpModel.translate(0, -0.48, 0.1);
  g_tmpModel.scale(0.12, 0.12, 0.12);
  drawColoredCube(g_tmpModel, COL_TAIL_TUFT);

  const cowHead = () => {
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(0, 1.05, -0.55);
    g_tmpModel.rotate(headSway, 0, 1, 0);
  };
  cowHead();
  g_tmpModel.translate(0, 0, -0.21);
  g_tmpModel.scale(0.5, 0.5, 0.42);
  drawColoredCube(g_tmpModel, COL_COW_BODY);
  cowHead();
  g_tmpModel.translate(0, -0.12, -0.46);
  g_tmpModel.scale(0.3, 0.2, 0.1);
  drawColoredCube(g_tmpModel, COL_COW_SNOUT);
  cowHead();
  g_tmpModel.translate(-0.22, 0.28, -0.16);
  g_tmpModel.scale(0.06, 0.18, 0.06);
  drawColoredCube(g_tmpModel, COL_COW_HORN);
  cowHead();
  g_tmpModel.translate(0.22, 0.28, -0.16);
  g_tmpModel.scale(0.06, 0.18, 0.06);
  drawColoredCube(g_tmpModel, COL_COW_HORN);
  cowHead();
  g_tmpModel.translate(-0.3, 0.1, -0.18);
  g_tmpModel.scale(0.1, 0.1, 0.06);
  drawColoredCube(g_tmpModel, COL_COW_BODY);
  cowHead();
  g_tmpModel.translate(0.3, 0.1, -0.18);
  g_tmpModel.scale(0.1, 0.1, 0.06);
  drawColoredCube(g_tmpModel, COL_COW_BODY);
  cowHead();
  g_tmpModel.translate(-0.13, 0.08, -0.43);
  g_tmpModel.scale(0.07, 0.07, 0.03);
  drawColoredCube(g_tmpModel, COL_EYE);
  cowHead();
  g_tmpModel.translate(0.13, 0.08, -0.43);
  g_tmpModel.scale(0.07, 0.07, 0.03);
  drawColoredCube(g_tmpModel, COL_EYE);

  const leg = [[-0.24, -0.4, 1], [0.24, -0.4, -1], [-0.24, 0.4, -1], [0.24, 0.4, 1]];
  for (let i = 0; i < 4; i++) {
    const [lx, lz, dir] = leg[i];
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(lx, 0.75, lz);
    g_tmpModel.rotate(legSwing * dir, 1, 0, 0);
    g_tmpModel.translate(0, -0.375, 0);
    g_tmpModel.scale(0.2, 0.75, 0.2);
    drawColoredCube(g_tmpModel, COL_COW_BODY);
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(lx, 0.75, lz);
    g_tmpModel.rotate(legSwing * dir, 1, 0, 0);
    g_tmpModel.translate(0, -0.75, 0);
    g_tmpModel.scale(0.21, 0.05, 0.21);
    drawColoredCube(g_tmpModel, COL_COW_HOOF);
  }
}

function drawChicken(cx, cz, yaw, ph) {
  const t = g_seconds + ph;
  const wingFlap = 25 * Math.sin(t * 8.0);
  const headPeck = -10 * Math.max(0, Math.sin(t * 3.0));
  const legShift = 0.02 * Math.sin(t * 4.0);

  animalPart(cx, cz, yaw, 0, 0.5, 0, 0.32, 0.4, 0.5, COL_CHICKEN);

  for (const dir of [-1, 1]) {
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(dir * 0.18, 0.55, 0);
    g_tmpModel.rotate(dir * (15 + wingFlap), 0, 0, 1);
    g_tmpModel.translate(dir * 0.04, -0.05, 0);
    g_tmpModel.scale(0.04, 0.3, 0.4);
    drawColoredCube(g_tmpModel, COL_CHICKEN);
  }

  const chickHead = () => {
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(0, 0.7, -0.18);
    g_tmpModel.rotate(headPeck, 1, 0, 0);
  };
  chickHead();
  g_tmpModel.scale(0.22, 0.28, 0.2);
  drawColoredCube(g_tmpModel, COL_CHICKEN);
  chickHead();
  g_tmpModel.translate(0, 0.18, 0.02);
  g_tmpModel.scale(0.1, 0.08, 0.18);
  drawColoredCube(g_tmpModel, COL_CHICK_COMB);
  chickHead();
  g_tmpModel.translate(0, -0.02, -0.16);
  g_tmpModel.scale(0.1, 0.07, 0.1);
  drawColoredCube(g_tmpModel, COL_CHICK_BEAK);
  chickHead();
  g_tmpModel.translate(0, -0.12, -0.12);
  g_tmpModel.scale(0.06, 0.08, 0.05);
  drawColoredCube(g_tmpModel, COL_CHICK_WATTLE);
  chickHead();
  g_tmpModel.translate(-0.11, 0.05, -0.085);
  g_tmpModel.scale(0.04, 0.04, 0.04);
  drawColoredCube(g_tmpModel, COL_EYE);
  chickHead();
  g_tmpModel.translate(0.11, 0.05, -0.085);
  g_tmpModel.scale(0.04, 0.04, 0.04);
  drawColoredCube(g_tmpModel, COL_EYE);

  animalRoot(g_tmpModel, cx, cz, yaw);
  g_tmpModel.translate(0, 0.55, 0.27);
  g_tmpModel.rotate(35, 1, 0, 0);
  g_tmpModel.scale(0.14, 0.18, 0.06);
  drawColoredCube(g_tmpModel, COL_CHICK_TAIL);

  animalPart(cx, cz, yaw, -0.08, 0.15 + legShift, -0.04, 0.06, 0.3, 0.06, COL_CHICK_LEG);
  animalPart(cx, cz, yaw, 0.08, 0.15 - legShift, -0.04, 0.06, 0.3, 0.06, COL_CHICK_LEG);
  animalPart(cx, cz, yaw, -0.08, 0.02 + legShift, -0.05, 0.12, 0.04, 0.16, COL_CHICK_LEG);
  animalPart(cx, cz, yaw, 0.08, 0.02 - legShift, -0.05, 0.12, 0.04, 0.16, COL_CHICK_LEG);
}

function drawSheep(cx, cz, yaw, ph) {
  const t = g_seconds + ph;
  const breathe = 1.0 + 0.025 * Math.sin(t * 1.6);
  const headSway = 4 * Math.sin(t * 1.0);
  const tailSwing = 12 * Math.sin(t * 2.2);

  animalPart(
    cx, cz, yaw, 0, 0.7, 0,
    0.8 * breathe, 0.65 * breathe, 1.0,
    COL_SHEEP_WOOL,
  );

  const sheepHead = () => {
    animalRoot(g_tmpModel, cx, cz, yaw);
    g_tmpModel.translate(0, 0.6, -0.55);
    g_tmpModel.rotate(headSway, 0, 1, 0);
  };
  sheepHead();
  g_tmpModel.translate(0, 0, -0.18);
  g_tmpModel.scale(0.34, 0.34, 0.36);
  drawColoredCube(g_tmpModel, COL_SHEEP_FACE);
  sheepHead();
  g_tmpModel.translate(-0.09, 0.04, -0.37);
  g_tmpModel.scale(0.05, 0.05, 0.03);
  drawColoredCube(g_tmpModel, COL_EYE);
  sheepHead();
  g_tmpModel.translate(0.09, 0.04, -0.37);
  g_tmpModel.scale(0.05, 0.05, 0.03);
  drawColoredCube(g_tmpModel, COL_EYE);
  sheepHead();
  g_tmpModel.translate(-0.2, 0.08, -0.18);
  g_tmpModel.scale(0.08, 0.08, 0.06);
  drawColoredCube(g_tmpModel, COL_SHEEP_EAR);
  sheepHead();
  g_tmpModel.translate(0.2, 0.08, -0.18);
  g_tmpModel.scale(0.08, 0.08, 0.06);
  drawColoredCube(g_tmpModel, COL_SHEEP_EAR);

  animalRoot(g_tmpModel, cx, cz, yaw);
  g_tmpModel.translate(0, 0.75, 0.55);
  g_tmpModel.rotate(tailSwing, 0, 1, 0);
  g_tmpModel.scale(0.16, 0.16, 0.1);
  drawColoredCube(g_tmpModel, COL_SHEEP_WOOL);

  const leg = [[-0.22, -0.32], [0.22, -0.32], [-0.22, 0.32], [0.22, 0.32]];
  for (let i = 0; i < 4; i++) {
    animalPart(cx, cz, yaw, leg[i][0], 0.18, leg[i][1], 0.14, 0.36, 0.14, COL_SHEEP_FACE);
  }
}

function drawAnimals() {
  for (let i = 0; i < g_animals.length; i++) {
    const a = g_animals[i];
    const cx = a.x + 0.5;
    const cz = a.z + 0.5;
    const ph = a.phase || 0;
    if (a.kind === ANIMAL_PIG) {
      drawPig(cx, cz, a.yaw, ph);
    } else if (a.kind === ANIMAL_COW) {
      drawCow(cx, cz, a.yaw, ph);
    } else if (a.kind === ANIMAL_CHICKEN) {
      drawChicken(cx, cz, a.yaw, ph);
    } else if (a.kind === ANIMAL_SHEEP) {
      drawSheep(cx, cz, a.yaw, ph);
    }
  }
}

// ============================================================
// FPS
// ============================================================
function updateFPS() {
  g_frameCount += 1;
  const now = performance.now();
  const elapsed = now - g_lastPerfStamp;
  if (elapsed > 400) {
    const fps = (g_frameCount * 1000) / elapsed;
    const el = document.getElementById("fps");
    if (el) el.textContent = `FPS: ${fps.toFixed(0)}`;
    g_frameCount = 0;
    g_lastPerfStamp = now;
  }
}

// ============================================================
main();
