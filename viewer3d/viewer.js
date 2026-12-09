// 3D viewer: one frozen frame of a capture, reconstructed without radar and with Chorale, against things of true size that stay
// put: a grid of 1 m squares on the ground, each radar range as a bar of the length the radar measured (centred on the two
// cameras it was measured between), and the reference cube's outline at 20 cm. Switching versions moves the points, not these.
//
// Nothing here is fetched until the visitor presses the poster: index.html imports this module on that click. No library.
//
// Data (project_page/viewer_data.py): <scene>.json and <scene>.bin, 10 bytes a point, camera by camera: Chorale position
// 3 x uint16, colour 3 x uint8, and one uint8 for the point's depth without radar over its depth with Chorale. The version
// without radar is rebuilt in the vertex shader, on its own cameras: X0 = C0[v] + M[v] (X1 - C1[v]) ratio. It was turned and
// shifted (never scaled) so that it shrinks about the ground under the cube.

const VS = `
attribute vec3 aP, aC; attribute float aR;
uniform mat4 uPV; uniform mat3 uM; uniform vec3 uBox, uC0, uC1, uAnchor;
uniform float uUnit, uLo, uHi, uT, uSize, uPx, uGrid;
varying vec3 vC;
void main() {
  vec3 d = uBox + aP * uUnit - uC1, d0 = uM * d * mix(uLo, uHi, aR);
  vec3 p = mix(uC0 + d0, uC1 + d, uT);
  vec2 g = abs(fract(p.xy - uAnchor.xy + .5) - .5);                    // the metre grid, painted on the ground's own points
  float line = step(min(g.x, g.y), .025) * step(abs(p.z - uAnchor.z), .06) * step(max(abs(p.x - uAnchor.x), abs(p.y - uAnchor.y)), uGrid + .03);
  vC = mix(aC, vec3(1.), .65 * line);
  gl_Position = uPV * vec4(p, 1.);
  gl_PointSize = clamp(uSize * length(mix(d0, d, uT)) * uPx / gl_Position.w, 1.5, 48.);   // a pixel of its camera, at its depth
}`;
const FS = `
precision mediump float; varying vec3 vC;
void main() { vec2 c = gl_PointCoord - .5; if (dot(c, c) > .25) discard; gl_FragColor = vec4(vC, 1.); }`;
const GRID_VS = `attribute vec3 aP; uniform mat4 uPV; void main() { gl_Position = uPV * vec4(aP, 1.); }`;
const GRID_FS = `precision mediump float; void main() { gl_FragColor = vec4(.42, .42, .42, 1.); }`;
const STRIDE = 10, NEAR = .05, FAR = 300, GREEN = "#55A868";
const Q = new URL(import.meta.url).search;                               // this file's ?v=..., passed on to the scene files so they are refreshed together
const EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];   // cube corners differing in one bit

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

// The eye orbits view.target (world z up): azimuth and elevation in degrees, distance in metres -> projection * view, column-major
export function camera(view, aspect) {
  const a = view.az * Math.PI / 180, e = view.el * Math.PI / 180, T = view.target;
  const eye = [T[0] + view.dist * Math.cos(e) * Math.cos(a), T[1] + view.dist * Math.cos(e) * Math.sin(a), T[2] + view.dist * Math.sin(e)];
  const f = unit(sub(T, eye)), r = unit(cross(f, [0, 0, 1])), u = cross(r, f), h = 1 / Math.tan(view.fov * Math.PI / 360);
  const rows = [[...r, -dot(r, eye)], [...u, -dot(u, eye)], [-f[0], -f[1], -f[2], dot(f, eye)]], pv = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    pv[4 * c] = h / aspect * rows[0][c]; pv[4 * c + 1] = h * rows[1][c];
    pv[4 * c + 2] = (FAR + NEAR) / (NEAR - FAR) * rows[2][c] + (c === 3 ? 2 * FAR * NEAR / (NEAR - FAR) : 0); pv[4 * c + 3] = -rows[2][c];
  }
  return pv;
}

// world point -> canvas pixels [x, y], or null behind the eye
export function project(pv, p, w, h) {
  const x = pv[0] * p[0] + pv[4] * p[1] + pv[8] * p[2] + pv[12], y = pv[1] * p[0] + pv[5] * p[1] + pv[9] * p[2] + pv[13], q = pv[3] * p[0] + pv[7] * p[1] + pv[11] * p[2] + pv[15];
  return q < NEAR ? null : [(x / q + 1) / 2 * w, (1 - y / q) / 2 * h];
}

// how far the cameras' distances in a version are from the radar's, in words
export function mismatch(scene, i) {
  const r = scene.versions[i].radar, e = scene.links.map((l) => Math.hypot(...sub(r[l.a], r[l.b])) / l.L - 1);
  const mean = 100 * e.reduce((s, x) => s + x, 0) / e.length, abs = 100 * e.reduce((s, x) => s + Math.abs(x), 0) / e.length;
  return abs < 2 ? `In this frame, the camera distances match the radar's to ${abs.toFixed(1)}%.`
    : `In this frame, the cameras are ${Math.abs(mean).toFixed(0)}% ${mean < 0 ? "closer together" : "further apart"} than the radar measured.`;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u, a: (n) => gl.getAttribLocation(p, n) };
}

export async function start(box) {
  const names = box.dataset.scenes.split(",").map((s) => s.split(":")), poster = box.querySelector(".start"), say = poster.querySelector("span");
  say.textContent = "Loading…";
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
  const glc = el("canvas", "gl"), over = el("canvas", "over"), gl = glc.getContext("webgl", { antialias: false }), ctx = over.getContext("2d");
  if (!gl) { say.textContent = "This browser cannot show 3D (no WebGL)."; return; }
  const pts = program(gl, VS, FS), grid = program(gl, GRID_VS, GRID_FS), scenes = {};
  box.prepend(glc, over);                                                // under the poster until the first scene is drawn
  let scene = null, view = null, version = 1, t = 1, raf = 0;

  async function load(key) {                                             // a scene is fetched the first time it is chosen
    if (scenes[key]) return scenes[key];
    const [meta, bin] = await Promise.all([fetch(`viewer3d/${key}.json${Q}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(`viewer3d/${key}.bin${Q}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })]);
    if (bin.byteLength !== STRIDE * meta.count.reduce((s, n) => s + n, 0)) throw new Error("scene file is incomplete");
    meta.buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, meta.buffer); gl.bufferData(gl.ARRAY_BUFFER, bin, gl.STATIC_DRAW);
    const [ax, ay, z] = meta.anchor, G = meta.grid, w = .0125, q = [];    // the grid's lines as flat strips 2.5 cm wide, for where the ground has no points
    for (let i = -G; i <= G; i++) for (const [x0, y0, x1, y1] of [[ax + i - w, ay - G, ax + i + w, ay + G], [ax - G, ay + i - w, ax + G, ay + i + w]])
      q.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z);
    meta.gridBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, meta.gridBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q), gl.STATIC_DRAW); meta.gridCount = q.length / 3;
    return (scenes[key] = meta);
  }

  function draw() {
    const W = glc.width, H = glc.height, pv = camera(view, W / H);
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(grid.p); gl.uniformMatrix4fv(grid.u.uPV, false, pv); gl.depthMask(false);                 // under every point: drawn first, leaves no depth
    gl.bindBuffer(gl.ARRAY_BUFFER, scene.gridBuffer); gl.enableVertexAttribArray(grid.a("aP")); gl.vertexAttribPointer(grid.a("aP"), 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, scene.gridCount); gl.depthMask(true);
    gl.useProgram(pts.p); gl.bindBuffer(gl.ARRAY_BUFFER, scene.buffer);
    for (const [name, n, type, norm, at] of [["aP", 3, gl.UNSIGNED_SHORT, false, 0], ["aC", 3, gl.UNSIGNED_BYTE, true, 6], ["aR", 1, gl.UNSIGNED_BYTE, true, 9]]) {
      gl.enableVertexAttribArray(pts.a(name)); gl.vertexAttribPointer(pts.a(name), n, type, norm, STRIDE, at);
    }
    gl.uniformMatrix4fv(pts.u.uPV, false, pv); gl.uniform3fv(pts.u.uBox, scene.box); gl.uniform3fv(pts.u.uAnchor, scene.anchor);
    gl.uniform1f(pts.u.uUnit, scene.unit); gl.uniform1f(pts.u.uLo, scene.ratio[0]); gl.uniform1f(pts.u.uHi, scene.ratio[1]); gl.uniform1f(pts.u.uT, t);
    gl.uniform1f(pts.u.uGrid, scene.grid); gl.uniform1f(pts.u.uPx, H / 2 / Math.tan(view.fov * Math.PI / 360));
    let first = 0;
    scene.count.forEach((n, v) => {                                      // one camera's points at a time: each has its own pair of cameras
      gl.uniform3fv(pts.u.uC0, scene.C0[v]); gl.uniform3fv(pts.u.uC1, scene.C1[v]); gl.uniform1f(pts.u.uSize, 1.5 * scene.size[v]);
      gl.uniformMatrix3fv(pts.u.uM, false, [0, 1, 2].flatMap((c) => scene.M[v].map((row) => row[c])));
      gl.drawArrays(gl.POINTS, first, n); first += n;
    });
    // the references and the cameras, over the points as in the videos
    const w = over.clientWidth, h = over.clientHeight, k = over.width / w, a = scene.versions[0], b = scene.versions[1];
    const at = (p0, p1) => project(pv, lerp(p0, p1, t), w, h);
    const seg = (p, q) => { if (p && q) { ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke(); } };
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, w, h); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5;
    const cube = b.cube.map((c, i) => at(a.cube[i], c)); EDGES.forEach(([i, j]) => seg(cube[i], cube[j]));
    scene.links.forEach((l, i) => {
      const p = at(a.bars[i][0], b.bars[i][0]), q = at(a.bars[i][1], b.bars[i][1]);
      ctx.strokeStyle = GREEN; ctx.lineWidth = 3; seg(p, q);
      if (p && q) label(`${l.L.toFixed(2)} m`, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, GREEN);
    });
    scene.colors.forEach((col, v) => {
      const f = b.cams[v].map((c, i) => at(a.cams[v][i], c)), r = at(a.radar[v], b.radar[v]);
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      for (let i = 1; i <= 4; i++) { seg(f[0], f[i]); seg(f[i], f[i % 4 + 1]); }
      if (r) { ctx.beginPath(); ctx.arc(r[0], r[1], 4, 0, 2 * Math.PI); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke(); }   // the radar a bar is measured from
    });
    const top = cube.filter(Boolean).sort((p, q) => p[1] - q[1])[0];
    if (top) label(`cube, ${+(100 * scene.cube_m).toFixed(1)} cm`, top[0], top[1] - 12, "#fff");
  }

  function label(text, x, y, colour) {
    ctx.font = "600 12px 'Libertinus Sans', Helvetica, Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 8; ctx.fillStyle = "rgba(0, 0, 0, .7)"; ctx.fillRect(x - w / 2, y - 8, w, 16); ctx.fillStyle = colour; ctx.fillText(text, x, y + 1);
  }

  function resize() {
    const k = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(box.clientWidth * k), h = Math.round(box.clientHeight * k);
    if (!w || !h) return;
    for (const c of [glc, over]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (scene) draw();
  }

  function animate() {                                                   // the points slide to the chosen version in 0.7 s
    cancelAnimationFrame(raf);
    const from = t, t0 = performance.now(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (now) => {
      const x = still ? 1 : Math.min(1, (now - t0) / 700); t = from + (version - from) * x * x * (3 - 2 * x); draw();
      if (x < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // controls
  const bar = el("div", "bar"), versions = el("div", "group"), which = el("div", "group"), zoom = el("div", "zoom"), note = el("div", "note");
  const press = (group, b) => { for (const x of group.children) x.setAttribute("aria-pressed", x === b); };
  ["Without radar", "Chorale"].forEach((text, i) => {
    const b = el("button", i ? "c" : "w", text); b.type = "button"; versions.append(b);
    b.addEventListener("click", () => { version = i; press(versions, b); note.textContent = mismatch(scene, i); animate(); });
  });
  async function show(key, b) {
    try { scene = await load(key); } catch (e) { note.textContent = "Could not load this scene."; console.error(e); return false; }
    versions.hidden = scene.single;                                      // a model with no size of its own without radar: Chorale only, no switch
    if (scene.single) { version = t = 1; press(versions, versions.lastChild); }
    view = { ...scene.view }; press(which, b); note.textContent = mismatch(scene, version); resize(); draw(); return true;
  }
  for (const [key, text] of names) { const b = el("button", "", text); b.type = "button"; which.append(b); b.addEventListener("click", () => show(key, b)); }
  for (const [text, f, name] of [["+", .8, "Zoom in"], ["−", 1.25, "Zoom out"]]) {
    const b = el("button", "", text); b.type = "button"; b.setAttribute("aria-label", name); zoom.append(b); b.addEventListener("click", () => turn(0, 0, f));
  }
  function turn(daz, del, f = 1) {
    view.az -= daz; view.el = Math.min(89, Math.max(3, view.el + del)); view.dist = Math.min(30, Math.max(.6, view.dist * f)); draw();
  }
  let drag = null, armed = false;                                         // the wheel zooms only after a press inside, so the page still scrolls past
  glc.tabIndex = 0; glc.setAttribute("role", "img"); glc.setAttribute("aria-label", "3D reconstruction; drag or use the arrow keys to turn it, + and - to zoom");
  glc.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY]; armed = true; glc.setPointerCapture(e.pointerId); });
  glc.addEventListener("pointermove", (e) => { if (drag) { turn(.35 * (e.clientX - drag[0]), .35 * (e.clientY - drag[1])); drag = [e.clientX, e.clientY]; } });
  for (const name of ["pointerup", "pointercancel"]) glc.addEventListener(name, () => { drag = null; });
  glc.addEventListener("pointerleave", () => { if (!drag) armed = false; });
  glc.addEventListener("wheel", (e) => { if (armed) { e.preventDefault(); turn(0, 0, Math.exp(.0015 * e.deltaY)); } }, { passive: false });
  glc.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: [8, 0, 1], ArrowRight: [-8, 0, 1], ArrowUp: [0, 5, 1], ArrowDown: [0, -5, 1], "+": [0, 0, .8], "=": [0, 0, .8], "-": [0, 0, 1.25] }[e.key];
    if (k) { e.preventDefault(); turn(...k); }
  });

  if (!(await show(names[0][0], which.firstChild))) { say.textContent = "Could not load the 3D scene."; return; }
  press(versions, versions.lastChild); bar.append(versions, which); poster.remove(); box.append(bar, zoom, note);
  new ResizeObserver(resize).observe(box); resize();
}
