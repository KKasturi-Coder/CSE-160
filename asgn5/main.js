import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createProceduralTextures, createDynamicSkybox } from "./textures.js";
import * as game from "./game.js";
import { MAP_SIZE } from "./game.js";
import { buildWorld } from "./world.js";
import { createFpsControls } from "./fpsControls.js";

const container = document.getElementById("canvas-container");
const width = 900;
const height = 600;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
camera.position.set(MAP_SIZE / 2 + 12, 14, MAP_SIZE / 2 + 12);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(width, height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const textures = createProceduralTextures(THREE);
const sky = createDynamicSkybox(THREE);
scene.background = sky.texture;
scene.environment = sky.texture;

const ambientLight = new THREE.AmbientLight(0x404040, 0.45);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.1);
directionalLight.position.set(30, 50, 20);
scene.add(directionalLight);

const hemisphereLight = new THREE.HemisphereLight(0x87ceeb, 0x3d5c2e, 0.55);
scene.add(hemisphereLight);

const world = buildWorld(scene, textures);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.target.copy(world.mazeCenter);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.08;
orbitControls.minDistance = 4;
orbitControls.maxDistance = 55;
orbitControls.maxPolarAngle = Math.PI * 0.49;

const fps = createFpsControls(camera, renderer.domElement);

let viewMode = "orbit";
const savedOrbit = {
  position: new THREE.Vector3(),
  target: new THREE.Vector3(),
};

function saveOrbitState() {
  savedOrbit.position.copy(camera.position);
  savedOrbit.target.copy(orbitControls.target);
}

function restoreOrbitState() {
  camera.position.copy(savedOrbit.position);
  orbitControls.target.copy(savedOrbit.target);
}

function setCanvasCursor(mode) {
  const canvas = renderer.domElement;
  if (mode === "play") {
    canvas.style.cursor = "crosshair";
  } else {
    canvas.style.cursor = "grab";
  }
}

function enterPlayMode() {
  viewMode = "play";
  saveOrbitState();
  orbitControls.enabled = false;
  fps.enable();
  game.setViewMode("play");
  fps.placeAtSpawn();
  game.updateLockHud(false);
  setCanvasCursor("play");
  game.updateViewModeHud();
}

function enterOrbitMode() {
  viewMode = "orbit";
  fps.disable();
  game.setViewMode("orbit");
  restoreOrbitState();
  orbitControls.enabled = true;
  orbitControls.update();
  game.updateLockHud(false);
  setCanvasCursor("orbit");
  game.updateViewModeHud();
}

function toggleViewMode() {
  if (viewMode === "orbit") enterPlayMode();
  else enterOrbitMode();
}

game.setOnToggleView(toggleViewMode);
game.setPlayerResetCallback((spawn) => {
  if (viewMode === "play") fps.placeAtSpawn();
});
game.setupInput();
game.resetGame();
game.setViewMode("orbit");
game.updateTimeHud();
game.updateViewModeHud();
saveOrbitState();

let lastTime = performance.now();
let frameCount = 0;
let lastFpsTime = performance.now();

function skyLuminance(sky) {
  return 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2];
}

function applyDayNight(cycle) {
  sky.update(cycle);

  const lum = skyLuminance(cycle.sky);
  const nightFactor = 1 - Math.min(1, lum / 0.42);

  const t = game.getTimeOfDay();
  const sunAngle = t * Math.PI * 2 - Math.PI / 2;
  const sunUp = Math.sin(sunAngle) > -0.05;

  hemisphereLight.color.setRGB(cycle.sky[0], cycle.sky[1], cycle.sky[2]);
  hemisphereLight.groundColor.setRGB(
    cycle.amb[0] * 0.35,
    cycle.amb[1] * 0.45,
    cycle.amb[2] * 0.25
  );
  hemisphereLight.intensity = THREE.MathUtils.lerp(0.18, 0.58, 1 - nightFactor);

  ambientLight.color.setRGB(cycle.amb[0], cycle.amb[1], cycle.amb[2]);
  ambientLight.intensity = THREE.MathUtils.lerp(0.1, 0.48, 1 - nightFactor);

  directionalLight.color.setRGB(
    Math.min(1, cycle.amb[0] * 1.15),
    Math.min(1, cycle.amb[1] * 1.08),
    Math.min(1, cycle.amb[2] * 0.92)
  );
  if (sunUp) {
    directionalLight.intensity = THREE.MathUtils.lerp(0.15, 1.15, 1 - nightFactor);
  } else {
    directionalLight.intensity = 0.04;
  }

  const sunDir = new THREE.Vector3(
    Math.cos(sunAngle) * 0.6,
    Math.sin(sunAngle) * 0.5 + 0.35,
    0.4
  ).normalize();
  directionalLight.position.copy(sunDir.multiplyScalar(50));

  world.setNightFactor(nightFactor);
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const cycle = game.update(dt, { mode: viewMode, camera });
  applyDayNight(cycle);
  world.update(dt);

  if (viewMode === "orbit") {
    orbitControls.update();
  } else {
    fps.update(dt);
  }

  renderer.render(scene, camera);

  frameCount++;
  if (now - lastFpsTime >= 500) {
    const fpsEl = document.getElementById("fps");
    if (fpsEl) {
      fpsEl.textContent = "FPS: " + Math.round((frameCount * 1000) / (now - lastFpsTime));
    }
    frameCount = 0;
    lastFpsTime = now;
  }
}

animate(performance.now());
