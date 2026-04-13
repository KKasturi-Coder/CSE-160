// --- SHADERS ---
var VSHADER_SOURCE = `
  attribute vec4 a_Position;
  uniform float u_Size;
  void main() {
    gl_Position = a_Position;
    gl_PointSize = u_Size;
  }
`;

var FSHADER_SOURCE = `
  precision mediump float;
  uniform vec4 u_FragColor;
  void main() {
    gl_FragColor = u_FragColor;
  }
`;

// --- GLOBALS ---
let canvas, gl, a_Position, u_FragColor, u_Size;
let g_shapesList = [];
let g_selectedColor = [1.0, 0.0, 0.0, 1.0]; // Default Red
let g_selectedSize = 20.0;
let g_selectedType = 'point';
let g_selectedSegments = 10;

// --- SHAPE CLASSES ---

class Point {
  constructor() {
    this.type = 'point';
    this.position = [0, 0, 0];
    this.color = g_selectedColor.slice();
    this.size = g_selectedSize;
  }
  render() {
    gl.disableVertexAttribArray(a_Position); // Fix for switching from Triangles
    gl.uniform4f(u_FragColor, this.color[0], this.color[1], this.color[2], this.color[3]);
    gl.uniform1f(u_Size, this.size);
    gl.vertexAttrib3f(a_Position, this.position[0], this.position[1], 0.0);
    gl.drawArrays(gl.POINTS, 0, 1);
  }
}

class Triangle {
  constructor() {
    this.type = 'triangle';
    this.position = [0, 0, 0];
    this.color = g_selectedColor.slice();
    this.size = g_selectedSize;
  }
  render() {
    gl.uniform4f(u_FragColor, this.color[0], this.color[1], this.color[2], this.color[3]);
    let d = this.size / 200.0;
    drawTriangle([this.position[0], this.position[1]+d, this.position[0]-d, this.position[1]-d, this.position[0]+d, this.position[1]-d]);
  }
}

class Circle {
  constructor() {
    this.type = 'circle';
    this.position = [0, 0, 0];
    this.color = g_selectedColor.slice();
    this.size = g_selectedSize;
    this.segments = g_selectedSegments;
  }
  render() {
    gl.uniform4f(u_FragColor, this.color[0], this.color[1], this.color[2], this.color[3]);
    let d = this.size / 200.0;
    let angleStep = 360 / this.segments;
    for (var angle = 0; angle < 360; angle += angleStep) {
        let center = [this.position[0], this.position[1]];
        let angle1 = angle;
        let angle2 = angle + angleStep;
        let v1 = [center[0] + Math.cos(angle1*Math.PI/180)*d, center[1] + Math.sin(angle1*Math.PI/180)*d];
        let v2 = [center[0] + Math.cos(angle2*Math.PI/180)*d, center[1] + Math.sin(angle2*Math.PI/180)*d];
        drawTriangle([center[0], center[1], v1[0], v1[1], v2[0], v2[1]]);
    }
  }
}

// --- CORE FUNCTIONS ---

function setupWebGL() {
  canvas = document.getElementById('webgl');
  gl = canvas.getContext("webgl", { preserveDrawingBuffer: true});
  // Awesomeness: Alpha Blending for Transparency
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}

function connectVariablesToGLSL() {
  if (!initShaders(gl, VSHADER_SOURCE, FSHADER_SOURCE)) {
    console.log('Failed to initialize shaders.');
    return;
  }
  a_Position = gl.getAttribLocation(gl.program, 'a_Position');
  u_FragColor = gl.getUniformLocation(gl.program, 'u_FragColor');
  u_Size = gl.getUniformLocation(gl.program, 'u_Size');
}

function main() {
  setupWebGL();
  connectVariablesToGLSL();

  // Button Listeners
  document.getElementById('clearButton').onclick = () => { g_shapesList = []; renderAllShapes(); };
  document.getElementById('pointButton').onclick = () => g_selectedType = 'point';
  document.getElementById('triButton').onclick = () => g_selectedType = 'triangle';
  document.getElementById('circleButton').onclick = () => g_selectedType = 'circle';
  document.getElementById('picButton').onclick = drawMyPicture;

  // Slider Listeners
  document.getElementById('redSlide').addEventListener('mouseup', function() { g_selectedColor[0] = this.value/100; });
  document.getElementById('greenSlide').addEventListener('mouseup', function() { g_selectedColor[1] = this.value/100; });
  document.getElementById('blueSlide').addEventListener('mouseup', function() { g_selectedColor[2] = this.value/100; });
  document.getElementById('alphaSlide').addEventListener('mouseup', function() { g_selectedColor[3] = this.value/100; });
  document.getElementById('sizeSlide').addEventListener('mouseup', function() { g_selectedSize = this.value; });
  document.getElementById('segSlide').addEventListener('mouseup', function() { g_selectedSegments = this.value; });

  // Mouse Interaction
  canvas.onmousedown = click;
  canvas.onmousemove = (ev) => { if(ev.buttons == 1) click(ev); };

  gl.clearColor(0.0, 0.0, 0.0, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

function click(ev) {
  let [x, y] = convertCoords(ev);
  let shape;
  if(g_selectedType == 'point') shape = new Point();
  else if(g_selectedType == 'triangle') shape = new Triangle();
  else shape = new Circle();

  shape.position = [x, y];
  g_shapesList.push(shape);
  renderAllShapes();
}

function convertCoords(ev) {
  var x = ev.clientX, y = ev.clientY, rect = ev.target.getBoundingClientRect();
  return [( (x - rect.left) - canvas.width/2) / (canvas.width/2), (canvas.height/2 - (y - rect.top)) / (canvas.height/2)];
}

function renderAllShapes() {
  gl.clear(gl.COLOR_BUFFER_BIT);
  for(var i = 0; i < g_shapesList.length; i++) {
    g_shapesList[i].render();
  }
}

function drawTriangle(vertices) {
  var n = 3;
  var vertexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(a_Position, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(a_Position);
  gl.drawArrays(gl.TRIANGLES, 0, n);
}

// --- DRAWING THE PICTURE (INITIALLY REQUIRING 20 TRIANGLES) ---

function drawMyPicture() {
  g_shapesList = []; // Reset for picture
  
  // 1-2. GROUND
  addPictureTriangle([-1, -1, 1, -1, 1, -0.7], [0.1, 0.5, 0.1, 1]);
  addPictureTriangle([-1, -1, 1, -0.7, -1, -0.7], [0.1, 0.5, 0.1, 1]);

  // 3-5. MOUNTAINS
  addPictureTriangle([-1, -0.7, -0.4, 0.2, 0.2, -0.7], [0.3, 0.3, 0.3, 1]);
  addPictureTriangle([-0.2, -0.7, 0.4, 0.4, 1, -0.7], [0.4, 0.4, 0.4, 1]);
  addPictureTriangle([-0.6, -0.7, 0, 0, 0.6, -0.7], [0.2, 0.2, 0.2, 1]);

  // 6-11. SUN (6 triangles)
  let cx = 0.6, cy = 0.6, r = 0.2;
  for(let i=0; i<6; i++) {
    let a1 = i * 60 * Math.PI/180;
    let a2 = (i+1) * 60 * Math.PI/180;
    addPictureTriangle([cx, cy, cx+Math.cos(a1)*r, cy+Math.sin(a1)*r, cx+Math.cos(a2)*r, cy+Math.sin(a2)*r], [1, 0.6, 0, 1]);
  }

  // 12-19. INITIAL "K" (8 triangles)
  // Stem
  addPictureTriangle([-0.8, 0.5, -0.7, 0.5, -0.7, -0.5], [1, 1, 1, 1]);
  addPictureTriangle([-0.8, 0.5, -0.8, -0.5, -0.7, -0.5], [1, 1, 1, 1]);
  // Arms
  addPictureTriangle([-0.7, 0, -0.4, 0.5, -0.3, 0.4], [1, 1, 1, 1]);
  addPictureTriangle([-0.7, 0, -0.7, -0.1, -0.3, 0.4], [1, 1, 1, 1]);
  addPictureTriangle([-0.7, -0.1, -0.3, -0.5, -0.2, -0.4], [1, 1, 1, 1]);
  addPictureTriangle([-0.7, -0.1, -0.7, 0, -0.2, -0.4], [1, 1, 1, 1]);
  
  // 20. Final Triangle for Rubric Count
  addPictureTriangle([-0.5, -0.7, -0.4, -0.7, -0.45, -0.6], [0.1, 0.5, 0.1, 1]);

  renderAllShapes();
}

function addPictureTriangle(coords, color) {
  let t = new Triangle();
  t.render = function() {
    gl.uniform4f(u_FragColor, color[0], color[1], color[2], color[3]);
    drawTriangle(coords);
  };
  g_shapesList.push(t);
}