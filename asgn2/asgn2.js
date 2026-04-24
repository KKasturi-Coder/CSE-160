const VSHADER_SOURCE = `
attribute vec4 a_Position;
uniform mat4 u_ModelMatrix;
uniform mat4 u_GlobalRotationMatrix;
void main() {
  gl_Position = u_GlobalRotationMatrix * u_ModelMatrix * a_Position;
}
`;

const FSHADER_SOURCE = `
precision mediump float;
uniform vec4 u_FragColor;
void main() {
  gl_FragColor = u_FragColor;
}
`;

let canvas;
let gl;

let a_Position;
let u_ModelMatrix;
let u_GlobalRotationMatrix;
let u_FragColor;

let g_globalY = 20;
let g_mouseX = 0;
let g_mouseY = 0;

let g_hipSlider = 10;
let g_kneeSlider = -20;
let g_pawSlider = 12;
let g_toeSlider = 8;
let g_tailBaseSlider = 0;
let g_tailMidSlider = 0;
let g_headTurnSlider = 0;
let g_headNodSlider = 0;

let g_animOn = true;
let g_startTime = performance.now() / 1000.0;
let g_seconds = 0;

let g_isDragging = false;
let g_lastMouseX = 0;
let g_lastMouseY = 0;

let g_pokeOn = false;
let g_pokeStart = 0;

let g_hipAngle = 0;
let g_kneeAngle = 0;
let g_pawAngle = 0;
let g_tailBaseAngle = 0;
let g_tailMidAngle = 0;
let g_tailTipAngle = 0;
let g_headNodAngle = 0;
let g_headTurnAngle = 0;
let g_toeAngle = 0;

const g_globalMatrix = new Matrix4();

// Uniform scale on global matrix so full rotation stays in NDC [-1, 1].
const VIEW_UNIFORM_SCALE = 0.8;

const COLOR_FUR = [0.11, 0.11, 0.12, 1.0];
const COLOR_FUR_DARK = [0.08, 0.08, 0.09, 1.0];
const COLOR_FUR_LIGHT = [0.16, 0.16, 0.18, 1.0];
const COLOR_EYE_GOLD = [0.95, 0.65, 0.05, 1.0];
const COLOR_FUR_STRIPE = [0.22, 0.22, 0.25, 1.0];
const COLOR_PATCH_MID = [0.14, 0.14, 0.16, 1.0];
const COLOR_PATCH_DARK = [0.1, 0.1, 0.12, 1.0];

let g_cubeBuffer = null;
let g_cubeVerts = 0;

let g_coneBuffer = null;
let g_coneVerts = 0;

let g_frameCount = 0;
let g_lastPerfStamp = performance.now();

function main() {
  setupWebGL();
  connectVariablesToGLSL();
  initGeometry();
  setupUI();
  gl.clearColor(0.86, 0.92, 0.98, 1.0);
  tick();
}

function setupWebGL() {
  canvas = document.getElementById("webgl");
  gl = canvas.getContext("webgl", { preserveDrawingBuffer: true });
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
  u_ModelMatrix = gl.getUniformLocation(gl.program, "u_ModelMatrix");
  u_GlobalRotationMatrix = gl.getUniformLocation(gl.program, "u_GlobalRotationMatrix");
  u_FragColor = gl.getUniformLocation(gl.program, "u_FragColor");

  if (a_Position < 0 || !u_ModelMatrix || !u_GlobalRotationMatrix || !u_FragColor) {
    throw new Error("Failed to locate shader variables");
  }
}

function initGeometry() {
  initCubeBuffer();
  initConeBuffer(20);
}

function initCubeBuffer() {
  const v = new Float32Array([
    // Front
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
    -0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
    // Back
    0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5,
    0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5,
    // Left
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5,
    -0.5, -0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5,
    // Right
    0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5,
    0.5, -0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5,
    // Top
    -0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -0.5,
    -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
    // Bottom
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5,
    -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5
  ]);

  g_cubeBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  g_cubeVerts = v.length / 3;
}

function initConeBuffer(segments) {
  const verts = [];
  const step = (Math.PI * 2) / segments;

  for (let i = 0; i < segments; i += 1) {
    const a0 = i * step;
    const a1 = (i + 1) * step;
    const x0 = Math.cos(a0) * 0.5;
    const z0 = Math.sin(a0) * 0.5;
    const x1 = Math.cos(a1) * 0.5;
    const z1 = Math.sin(a1) * 0.5;

    // Side triangle to apex.
    verts.push(0, 0.5, 0, x0, -0.5, z0, x1, -0.5, z1);
    // Base triangle fan.
    verts.push(0, -0.5, 0, x1, -0.5, z1, x0, -0.5, z0);
  }

  const v = new Float32Array(verts);
  g_coneBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, g_coneBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  g_coneVerts = v.length / 3;
}

function setupUI() {
  const globalSlider = document.getElementById("globalRotate");
  const hipSlider = document.getElementById("hipAngle");
  const kneeSlider = document.getElementById("kneeAngle");
  const pawSlider = document.getElementById("pawAngle");
  const toeSlider = document.getElementById("toeAngle");
  const tailBaseSlider = document.getElementById("tailBaseAngle");
  const tailMidSlider = document.getElementById("tailMidAngle");
  const headTurnSlider = document.getElementById("headTurnAngle");
  const headNodSlider = document.getElementById("headNodAngle");
  const animOnBtn = document.getElementById("animOnBtn");
  const animOffBtn = document.getElementById("animOffBtn");

  globalSlider.addEventListener("input", () => {
    g_globalY = Number(globalSlider.value);
    renderScene();
  });
  hipSlider.addEventListener("input", () => {
    g_hipSlider = Number(hipSlider.value);
    if (!g_animOn) {
      g_hipAngle = g_hipSlider;
      renderScene();
    }
  });
  kneeSlider.addEventListener("input", () => {
    g_kneeSlider = Number(kneeSlider.value);
    if (!g_animOn) {
      g_kneeAngle = g_kneeSlider;
      renderScene();
    }
  });
  pawSlider.addEventListener("input", () => {
    g_pawSlider = Number(pawSlider.value);
    if (!g_animOn) {
      g_pawAngle = g_pawSlider;
      renderScene();
    }
  });
  toeSlider.addEventListener("input", () => {
    g_toeSlider = Number(toeSlider.value);
    if (!g_animOn) {
      g_toeAngle = g_toeSlider;
      renderScene();
    }
  });
  tailBaseSlider.addEventListener("input", () => {
    g_tailBaseSlider = Number(tailBaseSlider.value);
    if (!g_animOn) {
      g_tailBaseAngle = g_tailBaseSlider;
      renderScene();
    }
  });
  tailMidSlider.addEventListener("input", () => {
    g_tailMidSlider = Number(tailMidSlider.value);
    if (!g_animOn) {
      g_tailMidAngle = g_tailMidSlider;
      renderScene();
    }
  });
  headTurnSlider.addEventListener("input", () => {
    g_headTurnSlider = Number(headTurnSlider.value);
    if (!g_animOn) {
      g_headTurnAngle = g_headTurnSlider;
      renderScene();
    }
  });
  headNodSlider.addEventListener("input", () => {
    g_headNodSlider = Number(headNodSlider.value);
    if (!g_animOn) {
      g_headNodAngle = g_headNodSlider;
      renderScene();
    }
  });

  animOnBtn.addEventListener("click", () => {
    g_animOn = true;
  });
  animOffBtn.addEventListener("click", () => {
    g_animOn = false;
    g_hipAngle = g_hipSlider;
    g_kneeAngle = g_kneeSlider;
    g_pawAngle = g_pawSlider;
    g_toeAngle = g_toeSlider;
    g_tailBaseAngle = g_tailBaseSlider;
    g_tailMidAngle = g_tailMidSlider;
    g_headTurnAngle = g_headTurnSlider;
    g_headNodAngle = g_headNodSlider;
  });

  canvas.addEventListener("mousedown", (ev) => {
    if (ev.shiftKey) {
      g_pokeOn = true;
      g_pokeStart = g_seconds;
      return;
    }
    g_isDragging = true;
    g_lastMouseX = ev.clientX;
    g_lastMouseY = ev.clientY;
  });

  canvas.addEventListener("mousemove", (ev) => {
    if (!g_isDragging) return;
    const dx = ev.clientX - g_lastMouseX;
    const dy = ev.clientY - g_lastMouseY;
    g_mouseX += dx * 0.5;
    g_mouseY += dy * 0.5;
    g_mouseY = Math.max(-75, Math.min(75, g_mouseY));
    g_lastMouseX = ev.clientX;
    g_lastMouseY = ev.clientY;
  });

  canvas.addEventListener("mouseup", () => {
    g_isDragging = false;
  });
  canvas.addEventListener("mouseleave", () => {
    g_isDragging = false;
  });
}

function updateAnimationAngles() {
  if (g_animOn) {
    const swing = Math.sin(g_seconds * 4.2);
    g_hipAngle = 10 * swing;
    g_kneeAngle = -6 + 4 * Math.sin(g_seconds * 4.2 + 0.9);
    g_pawAngle = 4 + 3 * Math.sin(g_seconds * 4.2 + 1.9);

    g_tailBaseAngle = 8 + 5 * Math.sin(g_seconds * 2.2);
    g_tailMidAngle = 3 * Math.sin(g_seconds * 2.2 + 0.6);
    g_tailTipAngle = 0;

    g_headNodAngle = 7 * Math.sin(g_seconds * 2.2);
    g_headTurnAngle = 5 * Math.sin(g_seconds * 1.6);
    g_toeAngle = 14 + 10 * Math.sin(g_seconds * 4.2 + 2.3);
  } else {
    g_hipAngle = g_hipSlider;
    g_kneeAngle = g_kneeSlider;
    g_pawAngle = g_pawSlider;
    g_toeAngle = g_toeSlider;
    g_tailBaseAngle = g_tailBaseSlider;
    g_tailMidAngle = g_tailMidSlider;
    g_tailTipAngle = 0;
    g_headNodAngle = g_headNodSlider;
    g_headTurnAngle = g_headTurnSlider;
  }

  if (g_pokeOn) {
    const elapsed = g_seconds - g_pokeStart;
    if (elapsed < 0.9) {
      const p = Math.sin(elapsed * Math.PI * 3.2);
      g_headNodAngle += 25 * p;
      g_tailTipAngle += 45 * p;
      g_pawAngle += 22 * p;
      g_toeAngle += 26 * p;
    } else {
      g_pokeOn = false;
    }
  }
}

function tick() {
  g_seconds = performance.now() / 1000.0 - g_startTime;
  updateAnimationAngles();
  renderScene();
  requestAnimationFrame(tick);
}

function drawCube(model, color) {
  gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
  gl.vertexAttribPointer(a_Position, 3, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(a_Position);

  gl.uniformMatrix4fv(u_ModelMatrix, false, model.elements);
  gl.uniform4f(u_FragColor, color[0], color[1], color[2], color[3]);

  gl.drawArrays(gl.TRIANGLES, 0, g_cubeVerts);
}

function drawCone(model, color) {
  gl.bindBuffer(gl.ARRAY_BUFFER, g_coneBuffer);
  gl.vertexAttribPointer(a_Position, 3, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(a_Position);

  gl.uniformMatrix4fv(u_ModelMatrix, false, model.elements);
  gl.uniform4f(u_FragColor, color[0], color[1], color[2], color[3]);

  gl.drawArrays(gl.TRIANGLES, 0, g_coneVerts);
}

function drawLeg(rootMatrix, phaseOffset) {
  const legPhase = g_seconds * 4.2 + phaseOffset;
  const hipRot = g_animOn ? 10 * Math.sin(legPhase) : g_hipSlider;
  const kneeRot = g_animOn ? -6 + 4 * Math.sin(legPhase + 0.9) : g_kneeSlider;
  const pawRot = g_animOn ? 4 + 3 * Math.sin(legPhase + 1.9) : g_pawSlider;
  const toeRot = g_animOn ? 14 + 10 * Math.sin(legPhase + 2.3) : g_toeSlider;

  const upper = new Matrix4(rootMatrix);
  // Parent -> hip joint translate (y only) -> joint rotation.
  upper.translate(0, -0.16, 0);
  upper.rotate(hipRot, 0, 0, 1);

  const thighBox = new Matrix4(upper);
  thighBox.translate(0, -0.168, 0);
  thighBox.scale(0.12, 0.336, 0.12);
  drawCube(thighBox, COLOR_FUR_LIGHT);

  const lower = new Matrix4(upper);
  lower.translate(0, -0.336, 0);
  lower.rotate(kneeRot, 0, 0, 1);

  const calfBox = new Matrix4(lower);
  calfBox.translate(0, -0.154, 0);
  calfBox.scale(0.1, 0.308, 0.1);
  drawCube(calfBox, COLOR_FUR);

  const paw = new Matrix4(lower);
  paw.translate(0.08, -0.31, 0);
  paw.rotate(pawRot, 0, 0, 1);

  const pawBox = new Matrix4(paw);
  pawBox.scale(0.16, 0.07, 0.1);
  drawCube(pawBox, [1.0, 1.0, 1.0, 1.0]);

  // Fourth level in chain: body -> thigh -> calf -> paw -> toe.
  const toe = new Matrix4(paw);
  toe.translate(0.12, 0.0, 0.0);
  toe.rotate(toeRot, 0, 0, 1);
  const toeBox = new Matrix4(toe);
  toeBox.scale(0.08, 0.04, 0.08);
  drawCube(toeBox, [1.0, 1.0, 1.0, 1.0]);
}

function renderScene() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  g_globalMatrix.setIdentity();
  g_globalMatrix.rotate(g_globalY + g_mouseX, 0, 1, 0);
  g_globalMatrix.rotate(g_mouseY, 1, 0, 0);
  g_globalMatrix.scale(VIEW_UNIFORM_SCALE, VIEW_UNIFORM_SCALE, VIEW_UNIFORM_SCALE);
  gl.uniformMatrix4fv(u_GlobalRotationMatrix, false, g_globalMatrix.elements);

  // Body
  const bodyBob = g_animOn ? 0.03 * Math.sin(g_seconds * 9.0) : 0.0;
  const body = new Matrix4();
  body.translate(0, 0.2 + bodyBob, 0);
  body.scale(0.71, 0.71, 0.71);
  const bodyBox = new Matrix4(body);
  bodyBox.scale(1.08, 0.42, 0.62);
  drawCube(bodyBox, COLOR_FUR);

  // Blocky stripe accents.
  const stripe1 = new Matrix4(body);
  stripe1.translate(-0.1, 0.08, 0.0);
  stripe1.scale(0.12, 0.08, 0.56);
  drawCube(stripe1, COLOR_FUR_STRIPE);

  const stripe2 = new Matrix4(body);
  stripe2.translate(-0.35, 0.08, 0.0);
  stripe2.scale(0.1, 0.08, 0.56);
  drawCube(stripe2, COLOR_FUR_STRIPE);

  const stripe3 = new Matrix4(body);
  stripe3.translate(0.14, 0.08, 0.0);
  stripe3.scale(0.08, 0.08, 0.56);
  drawCube(stripe3, COLOR_FUR_STRIPE);

  // Side fur patches (offset from body surface to avoid z-fighting).
  const shoulderPatchR = new Matrix4(body);
  shoulderPatchR.translate(0.3, 0.02, 0.31);
  shoulderPatchR.scale(0.14, 0.1, 0.04);
  drawCube(shoulderPatchR, COLOR_PATCH_MID);

  const shoulderPatchL = new Matrix4(body);
  shoulderPatchL.translate(0.3, 0.02, -0.31);
  shoulderPatchL.scale(0.14, 0.1, 0.04);
  drawCube(shoulderPatchL, COLOR_PATCH_MID);

  const haunchPatchR = new Matrix4(body);
  haunchPatchR.translate(-0.38, 0.0, 0.3);
  haunchPatchR.scale(0.16, 0.11, 0.045);
  drawCube(haunchPatchR, COLOR_PATCH_DARK);

  const haunchPatchL = new Matrix4(body);
  haunchPatchL.translate(-0.38, 0.0, -0.3);
  haunchPatchL.scale(0.16, 0.11, 0.045);
  drawCube(haunchPatchL, COLOR_PATCH_DARK);

  // Small top accents for a subtle fur ridge.
  const tuftRear = new Matrix4(body);
  tuftRear.translate(-0.3, 0.16, 0.0);
  tuftRear.scale(0.06, 0.05, 0.08);
  drawCube(tuftRear, COLOR_PATCH_MID);

  const tuftMid = new Matrix4(body);
  tuftMid.translate(0.0, 0.17, 0.0);
  tuftMid.scale(0.06, 0.05, 0.08);
  drawCube(tuftMid, COLOR_PATCH_MID);

  const tuftFront = new Matrix4(body);
  tuftFront.translate(0.28, 0.16, 0.0);
  tuftFront.scale(0.06, 0.05, 0.08);
  drawCube(tuftFront, COLOR_PATCH_MID);

  // Chest
  const chest = new Matrix4(body);
  chest.translate(0.67, 0.0, 0.0);
  chest.scale(0.36, 0.3, 0.48);
  drawCube(chest, COLOR_FUR_LIGHT);

  // Neck
  const neck = new Matrix4(body);
  neck.translate(0.9, 0.13, 0.0);
  neck.rotate(4, 0, 0, 1);
  const neckBox = new Matrix4(neck);
  neckBox.scale(0.18, 0.18, 0.24);
  drawCube(neckBox, COLOR_FUR);

  // Head
  const headRoot = new Matrix4(neck);
  headRoot.translate(0.3, 0.03, 0);
  headRoot.rotate(g_headTurnAngle, 0, 1, 0);
  headRoot.rotate(g_headNodAngle, 0, 0, 1);
  const headBox = new Matrix4(headRoot);
  headBox.scale(0.425, 0.325, 0.375);
  drawCube(headBox, COLOR_FUR_DARK);

  // Eyes
  const eyeL = new Matrix4(headRoot);
  eyeL.translate(0.295, 0.04, 0.1);
  eyeL.scale(0.068, 0.075, 0.035);
  drawCube(eyeL, COLOR_EYE_GOLD);

  const eyeR = new Matrix4(headRoot);
  eyeR.translate(0.295, 0.04, -0.1);
  eyeR.scale(0.068, 0.075, 0.035);
  drawCube(eyeR, COLOR_EYE_GOLD);

  // Head patch details.
  const cheekPatchR = new Matrix4(headRoot);
  cheekPatchR.translate(0.11, -0.01, 0.16);
  cheekPatchR.scale(0.08, 0.06, 0.04);
  drawCube(cheekPatchR, COLOR_PATCH_MID);

  const cheekPatchL = new Matrix4(headRoot);
  cheekPatchL.translate(0.11, -0.01, -0.16);
  cheekPatchL.scale(0.08, 0.06, 0.04);
  drawCube(cheekPatchL, COLOR_PATCH_MID);

  const foreheadStripeCenter = new Matrix4(headRoot);
  foreheadStripeCenter.translate(0.12, 0.11, 0.0);
  foreheadStripeCenter.scale(0.05, 0.03, 0.16);
  drawCube(foreheadStripeCenter, COLOR_PATCH_DARK);

  const foreheadStripeR = new Matrix4(headRoot);
  foreheadStripeR.translate(0.1, 0.095, 0.09);
  foreheadStripeR.scale(0.04, 0.03, 0.07);
  drawCube(foreheadStripeR, COLOR_PATCH_DARK);

  const foreheadStripeL = new Matrix4(headRoot);
  foreheadStripeL.translate(0.1, 0.095, -0.09);
  foreheadStripeL.scale(0.04, 0.03, 0.07);
  drawCube(foreheadStripeL, COLOR_PATCH_DARK);

  // Nose
  const nose = new Matrix4(headRoot);
  nose.translate(0.36, -0.03, 0);
  nose.scale(0.065, 0.05, 0.06);
  drawCube(nose, [0.96, 0.73, 0.78, 1.0]);

  // Ears (non-cube cones, symmetric on head).
  const earL = new Matrix4(headRoot);
  earL.translate(0.03, 0.17, 0.12);
  earL.rotate(-90, 1, 0, 0);
  earL.scale(0.08, 0.08, 0.12);
  drawCone(earL, COLOR_FUR_LIGHT);

  const earR = new Matrix4(headRoot);
  earR.translate(0.03, 0.17, -0.12);
  earR.rotate(-90, 1, 0, 0);
  earR.scale(0.08, 0.08, 0.12);
  drawCone(earR, COLOR_FUR_LIGHT);

  // Four legs: each root is derived from body, then locally anchored.
  const frontRightRoot = new Matrix4(body);
  frontRightRoot.translate(0.4, 0, 0.24);
  drawLeg(frontRightRoot, 0);

  const frontLeftRoot = new Matrix4(body);
  frontLeftRoot.translate(0.4, 0, -0.24);
  drawLeg(frontLeftRoot, Math.PI);

  const rearRightRoot = new Matrix4(body);
  rearRightRoot.translate(-0.44, 0, 0.24);
  drawLeg(rearRightRoot, Math.PI);

  const rearLeftRoot = new Matrix4(body);
  rearLeftRoot.translate(-0.44, 0, -0.24);
  drawLeg(rearLeftRoot, 0);

  // Tail (blocky, mostly straight, slight upward/backward angle).
  // tailBase sits on rear of torso: body half-extent in X is ~0.54 (1.08/2); -0.7 floated behind body.
  const tailBase = new Matrix4(body);
  tailBase.translate(-0.52, 0.07, 0.0);
  tailBase.rotate(18, 0, 0, 1);
  tailBase.rotate(g_tailBaseAngle, 0, 1, 0);

  const tailSeg1 = new Matrix4(tailBase);
  tailSeg1.translate(-0.11, 0.02, 0);
  tailSeg1.scale(0.38, 0.09, 0.09);
  drawCube(tailSeg1, COLOR_FUR);

  // Second segment joint: far end of first box (center -0.11, half-length 0.19 on X -> -0.30).
  const tailMid = new Matrix4(tailBase);
  tailMid.translate(-0.3, 0.02, 0);
  tailMid.rotate(g_tailMidAngle, 0, 1, 0);

  const tailSeg2 = new Matrix4(tailMid);
  tailSeg2.translate(-0.14, 0.01, 0);
  tailSeg2.rotate(g_tailTipAngle, 0, 1, 0);
  tailSeg2.scale(0.28, 0.08, 0.08);
  drawCube(tailSeg2, COLOR_FUR_DARK);

  updatePerformanceText();
}

function updatePerformanceText() {
  g_frameCount += 1;
  const now = performance.now();
  const elapsed = now - g_lastPerfStamp;
  if (elapsed > 300) {
    const fps = (g_frameCount * 1000) / elapsed;
    const ms = 1000 / Math.max(fps, 0.0001);
    const textEl = document.getElementById("perfText");
    textEl.textContent = `FPS: ${fps.toFixed(1)} | Frame: ${ms.toFixed(2)} ms`;
    g_frameCount = 0;
    g_lastPerfStamp = now;
  }
}

main();
