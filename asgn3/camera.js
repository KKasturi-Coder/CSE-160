// Vector3 helpers (cuon-matrix's Vector3 only ships with normalize()).
// Adding the small set of vector ops the Camera needs, keeping all
// scratch math in-place so we can avoid GC in the render loop.
Vector3.prototype.set = function (other) {
  var a = this.elements;
  var b = other.elements;
  a[0] = b[0];
  a[1] = b[1];
  a[2] = b[2];
  return this;
};

Vector3.prototype.setXYZ = function (x, y, z) {
  var a = this.elements;
  a[0] = x;
  a[1] = y;
  a[2] = z;
  return this;
};

Vector3.prototype.add = function (other) {
  var a = this.elements;
  var b = other.elements;
  a[0] += b[0];
  a[1] += b[1];
  a[2] += b[2];
  return this;
};

Vector3.prototype.sub = function (other) {
  var a = this.elements;
  var b = other.elements;
  a[0] -= b[0];
  a[1] -= b[1];
  a[2] -= b[2];
  return this;
};

Vector3.prototype.mul = function (s) {
  var a = this.elements;
  a[0] *= s;
  a[1] *= s;
  a[2] *= s;
  return this;
};

Vector3.cross = function (out, a, b) {
  var ae = a.elements;
  var be = b.elements;
  var oe = out.elements;
  var ax = ae[0], ay = ae[1], az = ae[2];
  var bx = be[0], by = be[1], bz = be[2];
  oe[0] = ay * bz - az * by;
  oe[1] = az * bx - ax * bz;
  oe[2] = ax * by - ay * bx;
  return out;
};

class Camera {
  constructor(canvas) {
    this.canvas = canvas;
    this.fov = 60;

    this.eye = new Vector3([4, 1.2, 4]);
    this.at = new Vector3([4, 1.2, 3]);
    this.up = new Vector3([0, 1, 0]);

    this.viewMatrix = new Matrix4();
    this.projectionMatrix = new Matrix4();

    this.projectionMatrix.setPerspective(
      this.fov,
      canvas.width / canvas.height,
      0.1,
      1000
    );
    this.updateView();

    // Pre-allocated scratch values reused by every frame's movement code.
    this._f = new Vector3();
    this._s = new Vector3();
    this._tmp = new Vector3();
    this._rot = new Matrix4();

    // Mouse-look pitch tracking (in degrees) so we can clamp it.
    this.pitch = 0;
    this.mouseSensitivity = 0.15;
  }

  updateView() {
    var e = this.eye.elements;
    var a = this.at.elements;
    var u = this.up.elements;
    this.viewMatrix.setLookAt(
      e[0], e[1], e[2],
      a[0], a[1], a[2],
      u[0], u[1], u[2]
    );
  }

  // f = at - eye, normalized
  _forward(out) {
    out.set(this.at);
    out.sub(this.eye);
    out.normalize();
    return out;
  }

  moveForward(speed) {
    var f = this._forward(this._f);
    f.mul(speed);
    this.eye.add(f);
    this.at.add(f);
    this.updateView();
  }

  moveBackwards(speed) {
    var f = this._forward(this._f);
    f.mul(-speed);
    this.eye.add(f);
    this.at.add(f);
    this.updateView();
  }

  // s = up x f (left)
  moveLeft(speed) {
    var f = this._forward(this._f);
    var s = Vector3.cross(this._s, this.up, f);
    s.normalize();
    s.mul(speed);
    this.eye.add(s);
    this.at.add(s);
    this.updateView();
  }

  // s = f x up (right)
  moveRight(speed) {
    var f = this._forward(this._f);
    var s = Vector3.cross(this._s, f, this.up);
    s.normalize();
    s.mul(speed);
    this.eye.add(s);
    this.at.add(s);
    this.updateView();
  }

  // Rotate the forward vector by alpha degrees around the up vector.
  panLeft(alpha) {
    this._panAroundUp(alpha);
  }

  panRight(alpha) {
    this._panAroundUp(-alpha);
  }

  _panAroundUp(alpha) {
    var f = this._forward(this._f);
    var u = this.up.elements;
    this._rot.setRotate(alpha, u[0], u[1], u[2]);
    var fp = this._rot.multiplyVector3(f); // allocates a Vector3 internally
    var fpe = fp.elements;
    var ee = this.eye.elements;
    var ae = this.at.elements;
    ae[0] = ee[0] + fpe[0];
    ae[1] = ee[1] + fpe[1];
    ae[2] = ee[2] + fpe[2];
    this.updateView();
  }

  // Mouse look: dx yaws around world up, dy pitches around current side axis.
  // Pitch is clamped so the player can't flip upside down.
  panMouse(dx, dy) {
    var yaw = -dx * this.mouseSensitivity;
    if (yaw !== 0) {
      this._panAroundUp(yaw);
    }

    var pitchDelta = -dy * this.mouseSensitivity;
    var newPitch = this.pitch + pitchDelta;
    if (newPitch > 85) {
      pitchDelta = 85 - this.pitch;
      newPitch = 85;
    } else if (newPitch < -85) {
      pitchDelta = -85 - this.pitch;
      newPitch = -85;
    }
    this.pitch = newPitch;
    if (pitchDelta === 0) return;

    var f = this._forward(this._f);
    var side = Vector3.cross(this._s, f, this.up);
    side.normalize();
    var se = side.elements;
    this._rot.setRotate(pitchDelta, se[0], se[1], se[2]);
    var fp = this._rot.multiplyVector3(f);
    var fpe = fp.elements;
    var ee = this.eye.elements;
    var ae = this.at.elements;
    ae[0] = ee[0] + fpe[0];
    ae[1] = ee[1] + fpe[1];
    ae[2] = ee[2] + fpe[2];
    this.updateView();
  }
}
