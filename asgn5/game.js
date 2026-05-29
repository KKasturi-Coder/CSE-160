// Game logic — map, zombie, day/night, first-person play

import * as THREE from "three";

export const MAP_SIZE = 32;
export const MAX_HEIGHT = 4;
export const DAY_LENGTH = 90;
const TEX_STONE = 3;
const EYE_HEIGHT = 1.2;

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

let g_map = null;
let g_cellTex = null;
let g_wallList = null;
let g_goalX = 0;
let g_goalZ = 0;
let g_playerPos = { x: 1.5, z: 1.5 };
let g_zombiePos = { x: 0, z: 0 };
let g_zombieYaw = 0;
let g_gameState = "play";
let g_status = "Press V for Play mode — find the diamond!";
let g_timeOfDay = 0.3;
let g_timeScale = 1.0;
let g_seconds = 0;
let g_startTime = performance.now() / 1000;
let g_onMapChange = null;
let g_viewMode = "orbit";
let g_keys = Object.create(null);

const _worldDir = new THREE.Vector3();
const _moveDir = { x: 0, z: 0 };
const _forward = { x: 0, z: 0 };
const _right = { x: 0, z: 0 };

function lerp3(a, b, k) {
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

export function sampleSkyKeys(t) {
  let tt = t % 1;
  if (tt < 0) tt += 1;
  for (let i = 0; i < SKY_CYCLE.length - 1; i++) {
    const k0 = SKY_CYCLE[i];
    const k1 = SKY_CYCLE[i + 1];
    if (tt >= k0.t && tt <= k1.t) {
      const span = k1.t - k0.t;
      const u = span > 1e-6 ? (tt - k0.t) / span : 0;
      return { sky: lerp3(k0.sky, k1.sky, u), amb: lerp3(k0.amb, k1.amb, u) };
    }
  }
  return { sky: SKY_KEYS[0].sky.slice(), amb: SKY_KEYS[0].amb.slice() };
}

export function timePhaseLabel(t) {
  let tt = t % 1;
  if (tt < 0) tt += 1;
  if (tt < 0.12) return "Dawn";
  if (tt < 0.35) return "Morning";
  if (tt < 0.62) return "Noon";
  if (tt < 0.82) return "Dusk";
  return "Night";
}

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
      map[x][z] = ch === "." ? 0 : parseInt(ch, 10) || 0;
      cellTex[x][z] = TEX_STONE;
    }
  }
  return { map, cellTex };
}

function rebuildWallList() {
  const list = [];
  for (let x = 0; x < MAP_SIZE; x++) {
    for (let z = 0; z < MAP_SIZE; z++) {
      const h = g_map[x][z];
      if (h > 0) list.push(x, z, h);
    }
  }
  g_wallList = new Int16Array(list);
}

function findOpenCell(preferX, preferZ) {
  if (
    preferX > 0 && preferZ > 0 &&
    preferX < MAP_SIZE - 1 && preferZ < MAP_SIZE - 1 &&
    g_map[preferX][preferZ] === 0
  ) {
    return { x: preferX, z: preferZ };
  }
  for (let r = 1; r < MAP_SIZE; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const x = preferX + dx;
        const z = preferZ + dz;
        if (x > 0 && z > 0 && x < MAP_SIZE - 1 && z < MAP_SIZE - 1 && g_map[x][z] === 0) {
          return { x, z };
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

export function setViewMode(mode) {
  g_viewMode = mode;
  updateViewModeHud();
  if (mode === "play") {
    g_status = "Click canvas — WASD move — reach the diamond!";
  } else {
    g_status = "Orbit view (spectator) — press V to play in the maze.";
  }
  updateStatusText();
}

export function getViewMode() {
  return g_viewMode;
}

export function getPlayerPos() {
  return g_playerPos;
}

export function resetGame() {
  const built = buildMapFromLegend();
  g_map = built.map;
  g_cellTex = built.cellTex;

  const goal = pickRandomOpenCell();
  g_goalX = goal.x;
  g_goalZ = goal.z;
  g_map[g_goalX][g_goalZ] = 0;
  rebuildWallList();

  const spawn = findOpenCell(1, 1);
  g_playerPos.x = spawn.x + 0.5;
  g_playerPos.z = spawn.z + 0.5;

  const zSpawn = findOpenCell(16, 16);
  g_zombiePos.x = zSpawn.x + 0.5;
  g_zombiePos.z = zSpawn.z + 0.5;
  g_zombieYaw = 0;
  g_gameState = "play";

  if (g_viewMode === "play") {
    g_status = "Find the diamond block to escape!";
  } else {
    g_status = "Orbit view (spectator) — press V to play in the maze.";
  }
  updateStatusText();
  if (g_onMapChange) g_onMapChange();
  return { playerSpawn: { ...g_playerPos } };
}

export function setOnMapChange(fn) {
  g_onMapChange = fn;
}

export function getWallList() {
  return g_wallList;
}
export function getGoal() {
  return { x: g_goalX, z: g_goalZ };
}
export function getZombie() {
  return { pos: g_zombiePos, yaw: g_zombieYaw };
}
export function getTimeOfDay() {
  return g_timeOfDay;
}
export function getGameState() {
  return g_gameState;
}
export function getSeconds() {
  return g_seconds;
}

export function toggleTimeScale() {
  g_timeScale = g_timeScale === 1.0 ? 6.0 : 1.0;
  updateTimeHud();
}

function updateStatusText() {
  const el = document.getElementById("status");
  if (!el) return;
  el.textContent = g_status;
  el.style.color =
    g_gameState === "won" ? "#7cff7c" :
    g_gameState === "caught" ? "#ff6868" : "#ffd84a";
}

export function updateTimeHud() {
  const el = document.getElementById("timeOfDay");
  if (!el) return;
  el.textContent =
    timePhaseLabel(g_timeOfDay) + " | time " + (g_timeOfDay * 100).toFixed(0) + "% | " +
    (g_timeScale > 1 ? "6x speed (T)" : "1x speed (T)");
}

export function updateViewModeHud() {
  const el = document.getElementById("viewMode");
  if (!el) return;
  el.textContent = g_viewMode === "play" ? "Play Mode" : "Orbit View";
}

export function updateLockHud(locked) {
  const cross = document.getElementById("crosshair");
  const hint = document.getElementById("lockHint");
  if (cross) {
    cross.style.display =
      g_viewMode === "play" && locked ? "block" : "none";
  }
  if (hint) {
    hint.style.display =
      g_viewMode === "play" && !locked ? "block" : "none";
  }
}

function cellBlocked(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix < 0 || iz < 0 || ix >= MAP_SIZE || iz >= MAP_SIZE) return true;
  return g_map[ix][iz] > 0;
}

function collidesWithWalls(x, z) {
  const r = 0.25;
  return (
    cellBlocked(x - r, z - r) ||
    cellBlocked(x + r, z - r) ||
    cellBlocked(x - r, z + r) ||
    cellBlocked(x + r, z + r)
  );
}

function tryMovePlayer(x, z, nx, nz) {
  if (!collidesWithWalls(nx, nz)) {
    return { x: nx, z: nz };
  }
  if (!collidesWithWalls(nx, z)) {
    return { x: nx, z };
  }
  if (!collidesWithWalls(x, nz)) {
    return { x, z: nz };
  }
  return { x, z };
}

export function pollPlayerMovement(camera, dt) {
  if (g_gameState !== "play" || g_viewMode !== "play") return;

  const moveSpeed = 4.0 * dt;
  camera.getWorldDirection(_worldDir);
  _forward.x = _worldDir.x;
  _forward.z = _worldDir.z;
  const flen = Math.hypot(_forward.x, _forward.z);
  if (flen < 1e-5) return;
  _forward.x /= flen;
  _forward.z /= flen;

  _right.x = -_forward.z;
  _right.z = _forward.x;

  _moveDir.x = 0;
  _moveDir.z = 0;
  if (g_keys.KeyW) { _moveDir.x += _forward.x; _moveDir.z += _forward.z; }
  if (g_keys.KeyS) { _moveDir.x -= _forward.x; _moveDir.z -= _forward.z; }
  if (g_keys.KeyA) { _moveDir.x -= _right.x; _moveDir.z -= _right.z; }
  if (g_keys.KeyD) { _moveDir.x += _right.x; _moveDir.z += _right.z; }

  const mlen = Math.hypot(_moveDir.x, _moveDir.z);
  if (mlen < 1e-5) {
    g_playerPos.x = camera.position.x;
    g_playerPos.z = camera.position.z;
    return;
  }

  _moveDir.x = (_moveDir.x / mlen) * moveSpeed;
  _moveDir.z = (_moveDir.z / mlen) * moveSpeed;

  const px = camera.position.x;
  const pz = camera.position.z;
  const next = tryMovePlayer(px, pz, px + _moveDir.x, pz + _moveDir.z);
  camera.position.x = next.x;
  camera.position.z = next.z;
  g_playerPos.x = next.x;
  g_playerPos.z = next.z;
}

export function getCellInFront(camera) {
  camera.getWorldDirection(_worldDir);
  let fx = _worldDir.x;
  let fz = _worldDir.z;
  const len = Math.hypot(fx, fz);
  if (len < 1e-5) return null;
  fx /= len;
  fz /= len;
  const tx = camera.position.x + fx * 1.2;
  const tz = camera.position.z + fz * 1.2;
  const ix = Math.floor(tx);
  const iz = Math.floor(tz);
  if (ix <= 0 || iz <= 0 || ix >= MAP_SIZE - 1 || iz >= MAP_SIZE - 1) return null;
  return { x: ix, z: iz };
}

export function tryDeleteBlockInFront(camera) {
  const c = getCellInFront(camera);
  if (!c) return;
  if (c.x === g_goalX && c.z === g_goalZ) return;
  if (g_map[c.x][c.z] > 0) {
    g_map[c.x][c.z] -= 1;
    rebuildWallList();
    if (g_onMapChange) g_onMapChange();
  }
}

export function tryAddBlockInFront(camera) {
  const c = getCellInFront(camera);
  if (!c) return;
  if (c.x === g_goalX && c.z === g_goalZ) return;
  if (g_map[c.x][c.z] < MAX_HEIGHT) {
    const wasEmpty = g_map[c.x][c.z] === 0;
    g_map[c.x][c.z] += 1;
    if (wasEmpty) g_cellTex[c.x][c.z] = TEX_STONE;
    rebuildWallList();
    if (g_onMapChange) g_onMapChange();
  }
}

function updateZombiePlay(dt, playerX, playerZ) {
  if (g_gameState !== "play") return;

  const dx = playerX - g_zombiePos.x;
  const dz = playerZ - g_zombiePos.z;
  const dist = Math.hypot(dx, dz);
  g_zombieYaw = Math.atan2(dx, dz);

  if (dist > 1e-4) {
    const step = 1.5 * dt;
    const nx = (dx / dist) * step;
    const nz = (dz / dist) * step;
    const blockerCheck = (x, z) => {
      const ix = Math.floor(x);
      const iz = Math.floor(z);
      if (ix < 0 || iz < 0 || ix >= MAP_SIZE || iz >= MAP_SIZE) return true;
      return g_map[ix][iz] > 0;
    };
    const tryX = g_zombiePos.x + nx;
    const tryZ = g_zombiePos.z + nz;
    if (!blockerCheck(tryX, tryZ)) {
      g_zombiePos.x = tryX;
      g_zombiePos.z = tryZ;
    } else if (!blockerCheck(tryX, g_zombiePos.z)) {
      g_zombiePos.x = tryX;
    } else if (!blockerCheck(g_zombiePos.x, tryZ)) {
      g_zombiePos.z = tryZ;
    }
  }

  const goalDist = Math.hypot(playerX - (g_goalX + 0.5), playerZ - (g_goalZ + 0.5));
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

export function update(dt, opts) {
  const { mode, camera } = opts;
  g_viewMode = mode;
  g_seconds = performance.now() / 1000 - g_startTime;
  g_timeOfDay = (g_timeOfDay + (dt * g_timeScale) / DAY_LENGTH) % 1;

  if (mode === "play") {
    g_playerPos.x = camera.position.x;
    g_playerPos.z = camera.position.z;
    updateZombiePlay(dt, g_playerPos.x, g_playerPos.z);
  }

  updateTimeHud();
  return sampleSkyKeys(g_timeOfDay);
}

let g_onToggleView = null;
let g_onPlayerReset = null;

export function setOnToggleView(fn) {
  g_onToggleView = fn;
}

export function setPlayerResetCallback(fn) {
  g_onPlayerReset = fn;
}

export function setupInput() {
  document.addEventListener("keydown", (e) => {
    g_keys[e.code] = true;
    if (e.code === "KeyR") {
      const spawn = resetGame();
      if (g_onPlayerReset) g_onPlayerReset(spawn);
    }
    if (e.code === "KeyT" && !e.repeat) toggleTimeScale();
    if (e.code === "KeyV" && !e.repeat && g_onToggleView) {
      g_onToggleView();
      e.preventDefault();
    }
    if (
      e.code === "KeyW" || e.code === "KeyA" || e.code === "KeyS" ||
      e.code === "KeyD" || e.code === "KeyT" || e.code === "KeyR" || e.code === "KeyV"
    ) {
      e.preventDefault();
    }
  });
  document.addEventListener("keyup", (e) => {
    g_keys[e.code] = false;
  });
}
