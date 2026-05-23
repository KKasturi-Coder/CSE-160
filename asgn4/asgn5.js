// Assignment 5 — Phong lighting (minimal rubric demo)

const VSHADER_SOURCE = `
attribute vec4 a_Position;
attribute vec2 a_UV;
attribute vec3 a_Normal;
uniform mat4 u_ModelMatrix;
uniform mat4 u_ViewMatrix;
uniform mat4 u_ProjectionMatrix;
uniform mat3 u_NormalMatrix;
uniform vec3 u_LightPos;
uniform vec3 u_SpotPos;
uniform vec3 u_CameraWorld;
varying vec2 v_UV;
varying vec3 v_NormalW;
varying vec3 v_LightDirP;
varying vec3 v_LightDirS;
varying vec3 v_ViewDir;
void main() {
  vec4 worldPos4 = u_ModelMatrix * a_Position;
  vec3 worldPos = worldPos4.xyz;
  gl_Position = u_ProjectionMatrix * u_ViewMatrix * worldPos4;
  v_UV = a_UV;
  v_NormalW = normalize(u_NormalMatrix * a_Normal);
  v_LightDirP = u_LightPos - worldPos;
  v_LightDirS = u_SpotPos - worldPos;
  v_ViewDir = u_CameraWorld - worldPos;
}
`;

const FSHADER_SOURCE = `
precision mediump float;
varying vec2 v_UV;
varying vec3 v_NormalW;
varying vec3 v_LightDirP;
varying vec3 v_LightDirS;
varying vec3 v_ViewDir;
uniform vec4 u_baseColor;
uniform vec3 u_AmbientSky;
uniform vec3 u_LightColor;
uniform vec3 u_SpotDir;
uniform float u_SpotCosCutoff;
uniform float u_SpotExponent;
uniform float u_Shininess;
uniform float u_Ka;
uniform float u_Ks;
uniform int u_LightingOn;
uniform int u_NormalVis;
uniform int u_PointOn;
uniform int u_SpotOn;
void main() {
  vec4 baseColor = u_baseColor;
  if (u_NormalVis == 1) {
    gl_FragColor = vec4(normalize(v_NormalW) * 0.5 + 0.5, 1.0);
    return;
  }
  if (u_LightingOn == 0) {
    gl_FragColor = baseColor;
    return;
  }
  vec3 N = normalize(v_NormalW);
  vec3 V = normalize(v_ViewDir);
  vec3 lit = baseColor.rgb * u_Ka * u_AmbientSky;
  if (u_PointOn == 1) {
    vec3 L = normalize(v_LightDirP);
    float dist = length(v_LightDirP);
    float atten = 1.0 / (1.0 + 0.02 * dist + 0.001 * dist * dist);
    float diff = max(dot(N, L), 0.0);
    vec3 R = reflect(-L, N);
    float spec = pow(max(dot(R, V), 0.0), u_Shininess);
    lit += atten * u_LightColor * (diff * baseColor.rgb + u_Ks * spec);
  }
  if (u_SpotOn == 1) {
    vec3 Ls = normalize(v_LightDirS);
    float cosTheta = dot(-Ls, normalize(u_SpotDir));
    if (cosTheta > u_SpotCosCutoff) {
      float spotFactor = pow(cosTheta, u_SpotExponent);
      float dist = length(v_LightDirS);
      float atten = 1.0 / (1.0 + 0.02 * dist + 0.001 * dist * dist);
      float diff = max(dot(N, Ls), 0.0);
      vec3 R = reflect(-Ls, N);
      float spec = pow(max(dot(R, V), 0.0), u_Shininess);
      lit += spotFactor * atten * u_LightColor * (diff * baseColor.rgb + u_Ks * spec);
    }
  }
  gl_FragColor = vec4(lit, baseColor.a);
}
`;

const SCENE_CENTER = 10;
const GROUND_SIZE = 22;
// [x, stackHeight, z] — simple wall layout around the plaza
const WALL_BLOCKS = [
  [4, 1, 4], [8, 1, 6], [12, 2, 10], [6, 1, 14], [14, 1, 8],
  [16, 1, 12], [7, 2, 7], [13, 1, 5], [5, 1, 12], [15, 2, 15],
];

const COL_GROUND = [0.35, 0.72, 0.32, 1.0];
const COL_WALL = [0.55, 0.55, 0.58, 1.0];
const COL_SPHERE = [0.35, 0.55, 0.95, 1.0];
const COL_TEAPOT = [0.85, 0.72, 0.35, 1.0];

let canvas, gl;
let a_Position, a_UV, a_Normal;
let u_ModelMatrix, u_ViewMatrix, u_ProjectionMatrix, u_NormalMatrix;
let u_baseColor, u_AmbientSky, u_LightColor, u_LightPos, u_SpotPos, u_SpotDir;
let u_SpotCosCutoff, u_SpotExponent, u_CameraWorld, u_Shininess, u_Ka, u_Ks;
let u_LightingOn, u_NormalVis, u_PointOn, u_SpotOn;

let g_cubeBuffer, g_sphereBuffer;
const CUBE_VERTS = 36;
let g_sphereVerts = 0;
const MESH_STRIDE_BYTES = 8 * 4;
const MESH_UV_OFFSET = 3 * 4;
const MESH_NORMAL_OFFSET = 5 * 4;

const g_normalMat = new Matrix4();
const g_normalMatArr = new Float32Array(9);
const g_tmpModel = new Matrix4();

let g_camera;
let g_keys = Object.create(null);
let g_teapot = null;

let g_lightPos = [SCENE_CENTER, 5, SCENE_CENTER];
let g_spotPos = [SCENE_CENTER, 10, SCENE_CENTER - 4];
let g_spotDir = [0, -1, 0];
let g_lightColor = [1, 1, 1];
let g_lightingOn = true;
let g_normalVis = false;
let g_pointOn = true;
let g_spotOn = true;
let g_lightSlider = 0.5;
let g_spotAimSlider = 0.5;
let g_autoLight = true;

let g_startTime = performance.now() / 1000;
let g_seconds = 0;
let g_lastTickSeconds = 0;
let g_frameCount = 0;
let g_lastPerfStamp = performance.now();

function main() {
  setupWebGL();
  connectVariablesToGLSL();
  initCubeBuffer();
  initSphereBuffer(1.0, 24, 16);
  resetScene();
  setupInput();
  setupUI();

  g_teapot = new Model();
  g_teapot.load("teapot.obj", (m) => {
    if (m) {
      m.prepare(gl, MESH_STRIDE_BYTES, MESH_UV_OFFSET, MESH_NORMAL_OFFSET, {
        pos: a_Position,
        uv: a_UV,
        normal: a_Normal,
      });
    }
  });

  gl.clearColor(0.55, 0.75, 0.95, 1.0);
  requestAnimationFrame(tick);
}

function setupWebGL() {
  canvas = document.getElementById("webgl");
  gl = canvas.getContext("webgl");
  if (!gl) throw new Error("Failed to get WebGL context");
  gl.enable(gl.DEPTH_TEST);
}

function connectVariablesToGLSL() {
  if (!initShaders(gl, VSHADER_SOURCE, FSHADER_SOURCE)) {
    throw new Error("Failed to initialize shaders");
  }
  a_Position = gl.getAttribLocation(gl.program, "a_Position");
  a_UV = gl.getAttribLocation(gl.program, "a_UV");
  a_Normal = gl.getAttribLocation(gl.program, "a_Normal");
  u_ModelMatrix = gl.getUniformLocation(gl.program, "u_ModelMatrix");
  u_ViewMatrix = gl.getUniformLocation(gl.program, "u_ViewMatrix");
  u_ProjectionMatrix = gl.getUniformLocation(gl.program, "u_ProjectionMatrix");
  u_NormalMatrix = gl.getUniformLocation(gl.program, "u_NormalMatrix");
  u_baseColor = gl.getUniformLocation(gl.program, "u_baseColor");
  u_AmbientSky = gl.getUniformLocation(gl.program, "u_AmbientSky");
  u_LightColor = gl.getUniformLocation(gl.program, "u_LightColor");
  u_LightPos = gl.getUniformLocation(gl.program, "u_LightPos");
  u_SpotPos = gl.getUniformLocation(gl.program, "u_SpotPos");
  u_SpotDir = gl.getUniformLocation(gl.program, "u_SpotDir");
  u_SpotCosCutoff = gl.getUniformLocation(gl.program, "u_SpotCosCutoff");
  u_SpotExponent = gl.getUniformLocation(gl.program, "u_SpotExponent");
  u_CameraWorld = gl.getUniformLocation(gl.program, "u_CameraWorld");
  u_Shininess = gl.getUniformLocation(gl.program, "u_Shininess");
  u_Ka = gl.getUniformLocation(gl.program, "u_Ka");
  u_Ks = gl.getUniformLocation(gl.program, "u_Ks");
  u_LightingOn = gl.getUniformLocation(gl.program, "u_LightingOn");
  u_NormalVis = gl.getUniformLocation(gl.program, "u_NormalVis");
  u_PointOn = gl.getUniformLocation(gl.program, "u_PointOn");
  u_SpotOn = gl.getUniformLocation(gl.program, "u_SpotOn");

  gl.uniform1f(u_Shininess, 32.0);
  gl.uniform1f(u_Ka, 0.18);
  gl.uniform1f(u_Ks, 0.45);
  gl.uniform1f(u_SpotCosCutoff, Math.cos((20 * Math.PI) / 180));
  gl.uniform1f(u_SpotExponent, 28.0);
  uploadLightUniforms();
}

function pushCubeFace(out, verts, nx, ny, nz) {
  for (let i = 0; i < 6; i++) {
    const k = i * 5;
    out.push(verts[k], verts[k + 1], verts[k + 2], verts[k + 3], verts[k + 4], nx, ny, nz);
  }
}

function initCubeBuffer() {
  const out = [];
  pushCubeFace(
    out,
    [-0.5, -0.5, 0.5, 0, 0, 0.5, -0.5, 0.5, 1, 0, 0.5, 0.5, 0.5, 1, 1, -0.5, -0.5, 0.5, 0, 0, 0.5, 0.5, 0.5, 1, 1, -0.5, 0.5, 0.5, 0, 1],
    0, 0, 1
  );
  pushCubeFace(
    out,
    [0.5, -0.5, -0.5, 0, 0, -0.5, -0.5, -0.5, 1, 0, -0.5, 0.5, -0.5, 1, 1, 0.5, -0.5, -0.5, 0, 0, -0.5, 0.5, -0.5, 1, 1, 0.5, 0.5, -0.5, 0, 1],
    0, 0, -1
  );
  pushCubeFace(
    out,
    [-0.5, -0.5, -0.5, 0, 0, -0.5, -0.5, 0.5, 1, 0, -0.5, 0.5, 0.5, 1, 1, -0.5, -0.5, -0.5, 0, 0, -0.5, 0.5, 0.5, 1, 1, -0.5, 0.5, -0.5, 0, 1],
    -1, 0, 0
  );
  pushCubeFace(
    out,
    [0.5, -0.5, 0.5, 0, 0, 0.5, -0.5, -0.5, 1, 0, 0.5, 0.5, -0.5, 1, 1, 0.5, -0.5, 0.5, 0, 0, 0.5, 0.5, -0.5, 1, 1, 0.5, 0.5, 0.5, 0, 1],
    1, 0, 0
  );
  pushCubeFace(
    out,
    [-0.5, 0.5, 0.5, 0, 0, 0.5, 0.5, 0.5, 1, 0, 0.5, 0.5, -0.5, 1, 1, -0.5, 0.5, 0.5, 0, 0, 0.5, 0.5, -0.5, 1, 1, -0.5, 0.5, -0.5, 0, 1],
    0, 1, 0
  );
  pushCubeFace(
    out,
    [-0.5, -0.5, -0.5, 0, 0, 0.5, -0.5, -0.5, 1, 0, 0.5, -0.5, 0.5, 1, 1, -0.5, -0.5, -0.5, 0, 0, 0.5, -0.5, 0.5, 1, 1, -0.5, -0.5, 0.5, 0, 1],
    0, -1, 0
  );
  g_cubeBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
}

function initSphereBuffer(radius, slices, stacks) {
  const out = [];
  for (let i = 0; i <= stacks; i++) {
    const phi = (i * Math.PI) / stacks;
    const y = radius * Math.cos(phi);
    const ring = radius * Math.sin(phi);
    for (let j = 0; j <= slices; j++) {
      const theta = (j * 2 * Math.PI) / slices;
      const x = ring * Math.cos(theta);
      const z = ring * Math.sin(theta);
      const nx = x / radius;
      const ny = y / radius;
      const nz = z / radius;
      out.push(x, y, z, j / slices, i / stacks, nx, ny, nz);
    }
  }
  const verts = [];
  const row = slices + 1;
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const a = (i * row + j) * 8;
      const b = (i * row + j + 1) * 8;
      const c = ((i + 1) * row + j) * 8;
      const d = ((i + 1) * row + j + 1) * 8;
      verts.push(
        out[a], out[a + 1], out[a + 2], out[a + 3], out[a + 4], out[a + 5], out[a + 6], out[a + 7],
        out[b], out[b + 1], out[b + 2], out[b + 3], out[b + 4], out[b + 5], out[b + 6], out[b + 7],
        out[c], out[c + 1], out[c + 2], out[c + 3], out[c + 4], out[c + 5], out[c + 6], out[c + 7],
        out[b], out[b + 1], out[b + 2], out[b + 3], out[b + 4], out[b + 5], out[b + 6], out[b + 7],
        out[d], out[d + 1], out[d + 2], out[d + 3], out[d + 4], out[d + 5], out[d + 6], out[d + 7],
        out[c], out[c + 1], out[c + 2], out[c + 3], out[c + 4], out[c + 5], out[c + 6], out[c + 7]
      );
    }
  }
  g_sphereVerts = verts.length / 8;
  g_sphereBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, g_sphereBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
}

function bindMeshAttribs() {
  gl.vertexAttribPointer(a_Position, 3, gl.FLOAT, false, MESH_STRIDE_BYTES, 0);
  gl.vertexAttribPointer(a_UV, 2, gl.FLOAT, false, MESH_STRIDE_BYTES, MESH_UV_OFFSET);
  gl.vertexAttribPointer(a_Normal, 3, gl.FLOAT, false, MESH_STRIDE_BYTES, MESH_NORMAL_OFFSET);
  gl.enableVertexAttribArray(a_Position);
  gl.enableVertexAttribArray(a_UV);
  gl.enableVertexAttribArray(a_Normal);
}

function bindCubeBuffer() {
  gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
  bindMeshAttribs();
}

function bindSphereBuffer() {
  gl.bindBuffer(gl.ARRAY_BUFFER, g_sphereBuffer);
  bindMeshAttribs();
}

function setNormalMatrix(model) {
  g_normalMat.setInverseOf(model);
  g_normalMat.transpose();
  const e = g_normalMat.elements;
  g_normalMatArr[0] = e[0];
  g_normalMatArr[1] = e[1];
  g_normalMatArr[2] = e[2];
  g_normalMatArr[3] = e[4];
  g_normalMatArr[4] = e[5];
  g_normalMatArr[5] = e[6];
  g_normalMatArr[6] = e[8];
  g_normalMatArr[7] = e[9];
  g_normalMatArr[8] = e[10];
  gl.uniformMatrix3fv(u_NormalMatrix, false, g_normalMatArr);
}

function uploadLightUniforms() {
  gl.uniform3f(u_LightPos, g_lightPos[0], g_lightPos[1], g_lightPos[2]);
  gl.uniform3f(u_SpotPos, g_spotPos[0], g_spotPos[1], g_spotPos[2]);
  gl.uniform3f(u_SpotDir, g_spotDir[0], g_spotDir[1], g_spotDir[2]);
  gl.uniform3f(u_LightColor, g_lightColor[0], g_lightColor[1], g_lightColor[2]);
  gl.uniform1i(u_LightingOn, g_lightingOn ? 1 : 0);
  gl.uniform1i(u_NormalVis, g_normalVis ? 1 : 0);
  gl.uniform1i(u_PointOn, g_pointOn ? 1 : 0);
  gl.uniform1i(u_SpotOn, g_spotOn ? 1 : 0);
}

function updateLightFromControls() {
  const cx = SCENE_CENTER;
  const cz = SCENE_CENTER;
  const angle = g_lightSlider * Math.PI * 2;
  const radius = 8 + g_lightSlider * 6;
  g_lightPos[0] = cx + Math.cos(angle) * radius;
  g_lightPos[2] = cz + Math.sin(angle) * radius;
  if (!g_autoLight) g_lightPos[1] = 3 + g_lightSlider * 8;

  const aim = g_spotAimSlider * Math.PI * 2;
  const tx = cx + Math.cos(aim) * 3;
  const tz = cz + Math.sin(aim) * 3;
  const dx = tx - g_spotPos[0];
  const dy = 1.5 - g_spotPos[1];
  const dz = tz - g_spotPos[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  g_spotDir[0] = dx / len;
  g_spotDir[1] = dy / len;
  g_spotDir[2] = dz / len;
  uploadLightUniforms();
}

function setupUI() {
  const bindBtn = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };
  bindBtn("lightingBtn", () => {
    g_lightingOn = !g_lightingOn;
    document.getElementById("lightingBtn").textContent =
      g_lightingOn ? "Lighting ON" : "Lighting OFF";
    uploadLightUniforms();
  });
  bindBtn("normalVisBtn", () => {
    g_normalVis = !g_normalVis;
    document.getElementById("normalVisBtn").textContent =
      g_normalVis ? "Normals ON" : "Normals OFF";
    uploadLightUniforms();
  });
  bindBtn("pointLightBtn", () => {
    g_pointOn = !g_pointOn;
    document.getElementById("pointLightBtn").textContent =
      g_pointOn ? "Point ON" : "Point OFF";
    uploadLightUniforms();
  });
  bindBtn("spotLightBtn", () => {
    g_spotOn = !g_spotOn;
    document.getElementById("spotLightBtn").textContent =
      g_spotOn ? "Spot ON" : "Spot OFF";
    uploadLightUniforms();
  });

  const lightSlide = document.getElementById("lightPosSlide");
  if (lightSlide) {
    g_lightSlider = parseFloat(lightSlide.value) / 100;
    lightSlide.addEventListener("input", () => {
      g_lightSlider = parseFloat(lightSlide.value) / 100;
      g_autoLight = false;
      updateLightFromControls();
    });
  }
  const spotSlide = document.getElementById("spotAimSlide");
  if (spotSlide) {
    g_spotAimSlider = parseFloat(spotSlide.value) / 100;
    spotSlide.addEventListener("input", () => {
      g_spotAimSlider = parseFloat(spotSlide.value) / 100;
      updateLightFromControls();
    });
  }
  ["lightRed", "lightGreen", "lightBlue"].forEach((id, idx) => {
    const el = document.getElementById(id);
    if (!el) return;
    g_lightColor[idx] = parseFloat(el.value) / 100;
    el.addEventListener("input", () => {
      g_lightColor[idx] = parseFloat(el.value) / 100;
      uploadLightUniforms();
    });
  });
}

function resetScene() {
  g_camera = new Camera(canvas);
  g_camera.eye.setXYZ(SCENE_CENTER, 1.2, SCENE_CENTER - 2);
  g_camera.at.setXYZ(SCENE_CENTER, 1.2, SCENE_CENTER - 3);
  g_camera.up.setXYZ(0, 1, 0);
  g_camera.pitch = 0;
  g_camera.updateView();
  g_lightPos = [SCENE_CENTER, 5, SCENE_CENTER];
  g_spotPos = [SCENE_CENTER, 10, SCENE_CENTER - 4];
  updateLightFromControls();
}

function setupInput() {
  document.addEventListener("keydown", (e) => {
    g_keys[e.code] = true;
    if (e.code === "KeyR") resetScene();
    if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"].includes(e.code)) {
      e.preventDefault();
    }
  });
  document.addEventListener("keyup", (e) => {
    g_keys[e.code] = false;
  });
  canvas.addEventListener("click", () => {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
  });
  document.addEventListener("pointerlockchange", () => {
    const hint = document.getElementById("lockHint");
    if (hint) {
      hint.style.display =
        document.pointerLockElement === canvas ? "none" : "block";
    }
  });
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement === canvas) {
      g_camera.panMouse(e.movementX, e.movementY);
    }
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
}

function cellBlocked(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  for (let i = 0; i < WALL_BLOCKS.length; i++) {
    const b = WALL_BLOCKS[i];
    if (b[0] === ix && b[2] === iz) return true;
  }
  return false;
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

function pollKeys(dt) {
  const moveSpeed = 4.0 * dt;
  const turnSpeed = 75.0 * dt;
  const tryMove = (fn) => {
    const eye = g_camera.eye.elements;
    const at = g_camera.at.elements;
    const px = eye[0], py = eye[1], pz = eye[2];
    const ax = at[0], az = at[2];
    fn();
    eye[1] = py;
    at[1] = py;
    if (collidesWithWalls(eye[0], eye[2])) {
      eye[0] = px;
      eye[2] = pz;
      at[0] = ax;
      at[2] = az;
    }
    g_camera.updateView();
  };
  if (g_keys.KeyW) tryMove(() => g_camera.moveForward(moveSpeed));
  if (g_keys.KeyS) tryMove(() => g_camera.moveBackwards(moveSpeed));
  if (g_keys.KeyA) tryMove(() => g_camera.moveLeft(moveSpeed));
  if (g_keys.KeyD) tryMove(() => g_camera.moveRight(moveSpeed));
  if (g_keys.KeyQ) g_camera.panLeft(turnSpeed);
  if (g_keys.KeyE) g_camera.panRight(turnSpeed);
}

function tick() {
  g_seconds = performance.now() / 1000 - g_startTime;
  const dt = Math.min(0.05, g_seconds - g_lastTickSeconds);
  g_lastTickSeconds = g_seconds;

  if (g_autoLight) {
    const r = 10;
    g_lightPos[0] = SCENE_CENTER + Math.cos(g_seconds * 0.7) * r;
    g_lightPos[1] = 4 + 2 * Math.sin(g_seconds * 0.5);
    g_lightPos[2] = SCENE_CENTER + Math.sin(g_seconds * 0.7) * r;
    uploadLightUniforms();
  }

  pollKeys(dt);
  renderScene();
  updateFPS();
  requestAnimationFrame(tick);
}

function drawCube(model, color) {
  gl.uniformMatrix4fv(u_ModelMatrix, false, model.elements);
  setNormalMatrix(model);
  gl.uniform4f(u_baseColor, color[0], color[1], color[2], color[3]);
  gl.drawArrays(gl.TRIANGLES, 0, CUBE_VERTS);
}

function renderScene() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(u_ProjectionMatrix, false, g_camera.projectionMatrix.elements);
  gl.uniformMatrix4fv(u_ViewMatrix, false, g_camera.viewMatrix.elements);
  const eye = g_camera.eye.elements;
  gl.uniform3f(u_CameraWorld, eye[0], eye[1], eye[2]);
  gl.uniform3f(u_AmbientSky, 0.25, 0.25, 0.3);
  uploadLightUniforms();
  bindCubeBuffer();

  g_tmpModel.setIdentity();
  g_tmpModel.translate(SCENE_CENTER, -0.05, SCENE_CENTER);
  g_tmpModel.scale(GROUND_SIZE, 0.1, GROUND_SIZE);
  drawCube(g_tmpModel, COL_GROUND);

  for (let i = 0; i < WALL_BLOCKS.length; i++) {
    const bx = WALL_BLOCKS[i][0];
    const h = WALL_BLOCKS[i][1];
    const bz = WALL_BLOCKS[i][2];
    for (let y = 0; y < h; y++) {
      g_tmpModel.setIdentity();
      g_tmpModel.translate(bx + 0.5, y + 0.5, bz + 0.5);
      drawCube(g_tmpModel, COL_WALL);
    }
  }

  bindSphereBuffer();
  g_tmpModel.setIdentity();
  g_tmpModel.translate(SCENE_CENTER, 2.2, SCENE_CENTER);
  g_tmpModel.scale(1.2, 1.2, 1.2);
  gl.uniformMatrix4fv(u_ModelMatrix, false, g_tmpModel.elements);
  setNormalMatrix(g_tmpModel);
  gl.uniform4f(u_baseColor, COL_SPHERE[0], COL_SPHERE[1], COL_SPHERE[2], COL_SPHERE[3]);
  gl.drawArrays(gl.TRIANGLES, 0, g_sphereVerts);

  if (g_teapot && g_teapot.ready && g_teapot.buffer) {
    g_teapot.bind(gl);
    g_tmpModel.setIdentity();
    g_tmpModel.translate(SCENE_CENTER + 4, 0.0, SCENE_CENTER);
    g_tmpModel.rotate(-90, 0, 1, 0);
    g_tmpModel.scale(0.5, 0.5, 0.5);
    gl.uniformMatrix4fv(u_ModelMatrix, false, g_tmpModel.elements);
    setNormalMatrix(g_tmpModel);
    gl.uniform4f(u_baseColor, COL_TEAPOT[0], COL_TEAPOT[1], COL_TEAPOT[2], COL_TEAPOT[3]);
    g_teapot.draw(gl);
    bindCubeBuffer();
  }

  const saved = g_lightingOn;
  gl.uniform1i(u_LightingOn, 0);
  g_tmpModel.setIdentity();
  g_tmpModel.translate(g_lightPos[0], g_lightPos[1], g_lightPos[2]);
  g_tmpModel.scale(0.35, 0.35, 0.35);
  drawCube(g_tmpModel, [g_lightColor[0], g_lightColor[1], g_lightColor[2], 1]);
  g_tmpModel.setIdentity();
  g_tmpModel.translate(g_spotPos[0], g_spotPos[1], g_spotPos[2]);
  g_tmpModel.scale(0.28, 0.28, 0.28);
  drawCube(g_tmpModel, [1.0, 0.95, 0.4, 1.0]);
  gl.uniform1i(u_LightingOn, saved ? 1 : 0);
}

function updateFPS() {
  g_frameCount += 1;
  const now = performance.now();
  if (now - g_lastPerfStamp > 400) {
    const el = document.getElementById("fps");
    if (el) el.textContent = "FPS: " + ((g_frameCount * 1000) / (now - g_lastPerfStamp)).toFixed(0);
    g_frameCount = 0;
    g_lastPerfStamp = now;
  }
}

main();
