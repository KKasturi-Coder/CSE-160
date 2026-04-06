// DrawTriangle.js (c) 2012 matsuda
function main() {  
  // Retrieve <canvas> element
  var canvas = document.getElementById('example');  
  if (!canvas) { 
    console.log('Failed to retrieve the <canvas> element');
    return false; 
  } 

  // Get the rendering context for 2DCG
  var ctx = canvas.getContext('2d');

  // Draw a blue rectangle
  //ctx.fillStyle = 'rgba(0, 0, 255, 1.0)'; // Set color to blue

  ctx.fillStyle = 'rgba(0, 0, 0, 1.0)'; 
  
  //ctx.fillRect(120, 10, 150, 150);        // Fill a rectangle with the color
  ctx.fillRect(0, 0, 400, 400);

  let v1 = new Vector3([2.25, 2.25, 0]);
  drawVector(v1, "red");
  drawVector(v2, "blue");
}

function drawVector(v, color) {
  var canvas = document.getElementById('example');
  var ctx = canvas.getContext('2d');

  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(200, 200); // Start at center (origin)
  // Draw to (center + x*20, center - y*20) 
  // We subtract Y because in Canvas, "up" is negative Y
  //ctx.lineTo(200 + v.elements[0] * 20, 200 - v.elements[1] * 20);
  ctx.lineTo(200 + v.elements[0] * 20, 200 - v.elements[1] * 20);
  ctx.stroke();
}

function handleDrawEvent() {
  var canvas = document.getElementById('example');
  var ctx = canvas.getContext('2d');

  // 1. Clear the canvas to black
  ctx.fillStyle = 'rgba(0, 0, 0, 1.0)';
  ctx.fillRect(0, 0, 400, 400);

  // 2. Read v1 values and draw
  let x1 = parseFloat(document.getElementById('v1_x').value);
  let y1 = parseFloat(document.getElementById('v1_y').value);
  let v1 = new Vector3([x1, y1, 0]);
  drawVector(v1, "red");

  // 3. Read v2 values and draw
  let x2 = parseFloat(document.getElementById('v2_x').value);
  let y2 = parseFloat(document.getElementById('v2_y').value);
  let v2 = new Vector3([x2, y2, 0]);
  drawVector(v2, "blue");
}
function handleDrawOperationEvent() {
  // 1. Clear the canvas
  var canvas = document.getElementById('example');
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(0, 0, 0, 1.0)';
  ctx.fillRect(0, 0, 400, 400);

  // 2. Read v1 and v2 and draw originals
  let v1 = new Vector3([parseFloat(document.getElementById('v1_x').value), parseFloat(document.getElementById('v1_y').value), 0]);
  let v2 = new Vector3([parseFloat(document.getElementById('v2_x').value), parseFloat(document.getElementById('v2_y').value), 0]);
  drawVector(v1, "red");
  drawVector(v2, "blue");

  // 3. Read operation and scalar
  let op = document.getElementById('op-select').value;
  let s = parseFloat(document.getElementById('scalar').value);

  // 4. Perform operation
  if (op === "add") {
    v1.add(v2);
    drawVector(v1, "green");
  } else if (op === "sub") {
    v1.sub(v2);
    drawVector(v1, "green");
  } else if (op === "mul") {
    v1.mul(s);
    v2.mul(s);
    drawVector(v1, "green");
    drawVector(v2, "green");
  } else if (op === "div") {
    v1.div(s);
    v2.div(s);
    drawVector(v1, "green");
    drawVector(v2, "green");
  } else if (op === "magnitude") {
    console.log("Magnitude v1: " + v1.magnitude());
    console.log("Magnitude v2: " + v2.magnitude());
  } else if (op === "normalize") {
    drawVector(v1.normalize(), "green");
    drawVector(v2.normalize(), "green");
  }else if (op === "angle") {
    angleBetween(v1, v2);
  }else if (op === "area") {
    areaTriangle(v1, v2);
  }
}
function angleBetween(v1, v2) {
  let dot = Vector3.dot(v1, v2);
  let mag1 = v1.magnitude();
  let mag2 = v2.magnitude();
  
  // Formula: cos(alpha) = dot(v1, v2) / (||v1|| * ||v2||)
  let cosAlpha = dot / (mag1 * mag2);
  
  // Clamp the value to [-1, 1] to prevent errors with Math.acos
  cosAlpha = Math.min(Math.max(cosAlpha, -1), 1);
  
  let angleRad = Math.acos(cosAlpha); // returns radians
  let angleDeg = angleRad * (180 / Math.PI); // convert to degrees
  
  console.log("Angle: " + angleDeg);
}
function areaTriangle(v1, v2) {
  let v3 = Vector3.cross(v1, v2);
  let area = v3.magnitude() / 2; // Triangle is half the parallelogram
  console.log("Area of triangle: " + area);
}