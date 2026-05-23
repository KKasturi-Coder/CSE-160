// OBJ loader — interleaved layout: x,y,z, u,v, nx,ny,nz (8 floats / vertex).
class Model {
  constructor() {
    this.vertices = null;
    this.vertexCount = 0;
    this.buffer = null;
    this.ready = false;
  }

  load(url, callback) {
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load " + url);
        return r.text();
      })
      .then((text) => {
        this.parse(text);
        this.ready = true;
        if (callback) callback(this);
      })
      .catch((err) => {
        console.error(err);
        if (callback) callback(null);
      });
  }

  parse(text) {
    const positions = [];
    const texCoords = [];
    const normals = [];
    const out = [];

    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.length === 0 || line.charAt(0) === "#") continue;
      const parts = line.split(/\s+/);
      const tag = parts[0];
      if (tag === "v" && parts.length >= 4) {
        positions.push(
          parseFloat(parts[1]),
          parseFloat(parts[2]),
          parseFloat(parts[3])
        );
      } else if (tag === "vt" && parts.length >= 3) {
        texCoords.push(parseFloat(parts[1]), parseFloat(parts[2]));
      } else if (tag === "vn" && parts.length >= 4) {
        normals.push(
          parseFloat(parts[1]),
          parseFloat(parts[2]),
          parseFloat(parts[3])
        );
      } else if (tag === "f" && parts.length >= 4) {
        const corners = [];
        for (let j = 1; j < parts.length; j++) {
          corners.push(this.parseFaceVertex(parts[j]));
        }
        for (let j = 1; j + 1 < corners.length; j++) {
          this.pushTriangle(
            out,
            positions,
            texCoords,
            normals,
            corners[0],
            corners[j],
            corners[j + 1]
          );
        }
      }
    }

    this.vertices = new Float32Array(out);
    this.vertexCount = out.length / 8;
  }

  parseFaceVertex(token) {
    const parts = token.split("/");
    return {
      v: parseInt(parts[0], 10),
      vt: parts.length > 1 && parts[1] ? parseInt(parts[1], 10) : 0,
      vn: parts.length > 2 && parts[2] ? parseInt(parts[2], 10) : 0,
    };
  }

  pushTriangle(out, positions, texCoords, normals, a, b, c) {
    const corners = [a, b, c];
    const pts = [];
    for (let k = 0; k < 3; k++) {
      const pi = (corners[k].v - 1) * 3;
      pts.push(
        positions[pi],
        positions[pi + 1],
        positions[pi + 2]
      );
    }
    let fnx = 0;
    let fny = 1;
    let fnz = 0;
    const hasObjNormals = normals.length > 0 && corners[0].vn > 0;
    if (!hasObjNormals) {
      const ax = pts[3] - pts[0];
      const ay = pts[4] - pts[1];
      const az = pts[5] - pts[2];
      const bx = pts[6] - pts[0];
      const by = pts[7] - pts[1];
      const bz = pts[8] - pts[2];
      fnx = ay * bz - az * by;
      fny = az * bx - ax * bz;
      fnz = ax * by - ay * bx;
      const len = Math.hypot(fnx, fny, fnz) || 1;
      fnx /= len;
      fny /= len;
      fnz /= len;
    }
    for (let k = 0; k < 3; k++) {
      const fv = corners[k];
      const pi = (fv.v - 1) * 3;
      const x = positions[pi];
      const y = positions[pi + 1];
      const z = positions[pi + 2];
      let u = 0.5 + x * 0.02;
      let v = 0.5 + y * 0.02;
      if (fv.vt > 0 && texCoords.length > 0) {
        const ti = (fv.vt - 1) * 2;
        u = texCoords[ti];
        v = texCoords[ti + 1];
      }
      let nx = fnx;
      let ny = fny;
      let nz = fnz;
      if (fv.vn > 0 && normals.length > 0) {
        const ni = (fv.vn - 1) * 3;
        nx = normals[ni];
        ny = normals[ni + 1];
        nz = normals[ni + 2];
      }
      out.push(x, y, z, u, v, nx, ny, nz);
    }
  }

  prepare(gl, strideBytes, uvOffset, normalOffset, attribs) {
    if (!this.vertices) return;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices, gl.STATIC_DRAW);
    this._stride = strideBytes;
    this._uvOff = uvOffset;
    this._nOff = normalOffset;
    this._attribs = attribs;
  }

  bind(gl) {
    if (!this.buffer) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const a = this._attribs;
    gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, this._stride, 0);
    gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, this._stride, this._uvOff);
    gl.vertexAttribPointer(
      a.normal,
      3,
      gl.FLOAT,
      false,
      this._stride,
      this._nOff
    );
    gl.enableVertexAttribArray(a.pos);
    gl.enableVertexAttribArray(a.uv);
    gl.enableVertexAttribArray(a.normal);
  }

  draw(gl) {
    if (this.vertexCount > 0) {
      gl.drawArrays(gl.TRIANGLES, 0, this.vertexCount);
    }
  }
}
