"use strict";
// ============================================================================
// Delivery Rush — renderer: shadow, planar reflection, HDR scene, SSAO,
// bloom, tone-mapped composite. Quality tiers + dynamic resolution.
// ============================================================================
const QUALITY = [
  { name: 'Low', scale: .62, dprCap: 1.5, sm: 1024, msaa: 0, bloom: 3, ssao: 0, refl: 0, rain: 1200, peds: 14, lights: 4, density: .5, q: 0, blur: 0, dist: 260 },
  { name: 'Medium', scale: .8, dprCap: 2, sm: 2048, msaa: 2, bloom: 4, ssao: 0, refl: 0, rain: 2600, peds: 22, lights: 6, density: .65, q: 1, blur: 1, dist: 360 },
  { name: 'High', scale: .92, dprCap: 2, sm: 2048, msaa: 4, bloom: 5, ssao: 1, refl: 1, rain: 4500, peds: 34, lights: 10, density: .78, q: 2, blur: 1, dist: 480 },
  { name: 'Ultra', scale: 1, dprCap: 2, sm: (IS_MOBILE ? 2048 : 4096), msaa: 4, bloom: 6, ssao: 1, refl: 1, rain: 7000, peds: 48, lights: 16, density: .85, q: 3, blur: 1, dist: 650 },
];
const MAXL = 16;
const R = { q: null, qi: 2, auto: true, scale: 1, W: 0, H: 0, rw: 0, rh: 0, progs: null, t: {}, ft: 1 / 60, frames: 0, lastAdj: 0, fps: 60 };
let MESH = null, FPM = null, PLAYER_MESH = {}, RUNWAY = null, OCEAN = null;

function buildPrograms() {
  const q = R.q;
  const def = `#define Q ${q.q}\n#define MAXL ${MAXL}\n#define EXT ${EXT.toFixed(1)}\n#define NB ${N.toFixed(1)}\n${q.refl ? '#define REFL 1' : ''}`;
  if (R.progs) for (const k in R.progs) gl.deleteProgram(R.progs[k].p);
  R.progs = {
    world: compile(WORLD_VS, WORLD_FS, def), shadow: compile(SHADOW_VS, SHADOW_FS), sky: compile(SKY_VS, SKY_FS, def),
    quad: compile(QUAD_VS, QUAD_FS, def), rain: compile(RAIN_VS, RAIN_FS), splash: compile(SPLASH_VS, SPLASH_FS), part: compile(PART_VS, PART_FS),
    pre: compile(FS_VS, BLOOM_PRE_FS), down: compile(FS_VS, BLOOM_DOWN_FS), up: compile(FS_VS, BLOOM_UP_FS), ssao: compile(FS_VS, SSAO_FS), comp: compile(FS_VS, COMPOSITE_FS)
  };
  R.progKey = EXT + ':' + q.q;
}
function freeTargets() {
  const t = R.t;
  for (const k of ['sceneTex', 'depthTex', 'reflTex', 'aoTex', 'smTex']) if (t[k]) gl.deleteTexture(t[k]);
  for (const k of ['msColor', 'msDepth', 'reflDepth']) if (t[k]) gl.deleteRenderbuffer(t[k].rb);
  for (const k of ['msF', 'resF', 'reflF', 'aoF', 'smF']) if (t[k]) gl.deleteFramebuffer(t[k]);
  if (t.bloom) for (const b of t.bloom) { gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.f); }
  R.t = {};
}
function buildTargets() {
  freeTargets();
  const q = R.q, t = R.t, w = R.rw, h = R.rh;
  // shadow map (depth texture with hardware compare)
  t.smSize = Math.min(q.sm, MAX_TEX);
  t.smTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t.smTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, t.smSize, t.smSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  t.smF = fbo(null, t.smTex);
  // scene
  t.sceneTex = tex2D(w, h, HDR_FMT);
  t.depthTex = tex2D(w, h, DEPTH_FMT, gl.NEAREST);
  t.resF = fbo(t.sceneTex, t.depthTex);
  const samples = Math.min(q.msaa, MAX_SAMPLES);
  t.samples = samples;
  if (samples > 0) {
    t.msColor = rbuf(w, h, HDR_FMT.i, samples); t.msDepth = rbuf(w, h, gl.DEPTH_COMPONENT24, samples);
    t.msF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.msF);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.msColor.rb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.msDepth.rb);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteFramebuffer(t.msF); t.msF = null; t.samples = 0; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // planar reflection (half res)
  if (q.refl) {
    t.rw = Math.max(64, w >> 1); t.rh = Math.max(64, h >> 1);
    t.reflTex = tex2D(t.rw, t.rh, HDR_FMT); t.reflDepth = rbuf(t.rw, t.rh, gl.DEPTH_COMPONENT24, 0); t.reflF = fbo(t.reflTex, t.reflDepth);
  }
  if (q.ssao) { t.aw = Math.max(32, w >> 1); t.ah = Math.max(32, h >> 1); t.aoTex = tex2D(t.aw, t.ah, RGBA8); t.aoF = fbo(t.aoTex); }
  // bloom chain
  t.bloom = []; let bw = w >> 1, bh = h >> 1;
  for (let i = 0; i < q.bloom && bw > 4 && bh > 4; i++) { const tex = tex2D(bw, bh, HDR_FMT); t.bloom.push({ tex, f: fbo(tex), w: bw, h: bh }); bw >>= 1; bh >>= 1; }
  if (!t.blackTex) { }
}
function setQuality(i, keepAuto) {
  R.qi = clamp(i, 0, QUALITY.length - 1); R.q = QUALITY[R.qi]; if (!keepAuto) R.scale = R.q.scale;
  R.scale = Math.min(R.scale, R.q.scale);
  buildPrograms(); resize(true);
  if (CITY.def) { spawnPeds(R.q.peds); }
}
function resize(force) {
  const dpr = Math.min(window.devicePixelRatio || 1, R.q ? R.q.dprCap : 2);
  const W2 = Math.round(innerWidth * dpr), H2 = Math.round(innerHeight * dpr);
  const rw = Math.max(16, Math.round(W2 * R.scale)), rh = Math.max(16, Math.round(H2 * R.scale));
  if (!force && W2 === R.W && H2 === R.H && rw === R.rw && rh === R.rh) return;
  R.W = W2; R.H = H2; R.rw = rw; R.rh = rh; cv.width = W2; cv.height = H2;
  if (R.q) buildTargets();
}
addEventListener('resize', () => resize());
// Rotation: some WebViews (iOS WKWebView especially) report the old size on the first event, so re-check after the turn settles.
const onTurn = () => { resize(); setTimeout(resize, 120); setTimeout(resize, 400); };
addEventListener('orientationchange', onTurn);
if (window.visualViewport) visualViewport.addEventListener('resize', onTurn);
if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onTurn);
function dynamicRes(dt) {
  R.ft = lerp(R.ft, dt, .05); R.fps = 1 / R.ft; R.frames++;
  if (!R.auto || DEMO) return;
  const now = performance.now();
  if (now - R.lastAdj < 1500 || R.frames < 90) return;
  if (R.ft > 1 / 42 && R.scale > .5) { R.scale = Math.max(.5, R.scale - .08); R.lastAdj = now; resize(true); }
  else if (R.ft > 1 / 30 && R.scale <= .5 && R.qi > 0) { setQuality(R.qi - 1, true); R.lastAdj = now + 2000; UI.syncSettings(); }
  else if (R.ft < 1 / 57 && R.scale < R.q.scale - .01) { R.scale = Math.min(R.q.scale, R.scale + .05); R.lastAdj = now; resize(true); }
}

// ---------------- static GPU resources ----------------
let QUADV = null, RAINV = null, PARTV = null, PARTBUF = null, phoneT = null;
function initRenderResources() {
  // textured quad: pos3 + uv2
  QUADV = gl.createVertexArray(); gl.bindVertexArray(QUADV);
  let b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, 0, 0, 0, .5, -.5, 0, 1, 0, .5, .5, 0, 1, 1, -.5, -.5, 0, 0, 0, .5, .5, 0, 1, 1, -.5, .5, 0, 0, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  // unit quad for instanced rain / splashes
  RAINV = gl.createVertexArray(); gl.bindVertexArray(RAINV);
  const ub = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // particles: unit quad + per-instance pos/size + colour
  PARTV = gl.createVertexArray(); gl.bindVertexArray(PARTV);
  gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  PARTBUF = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, PARTBUF); gl.bufferData(gl.ARRAY_BUFFER, PMAX * 32, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);
  // phone screen canvas
  const c = document.createElement('canvas'); c.width = 240; c.height = 432; const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  phoneT = { c, x: c.getContext('2d'), t, up() { gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); } };
  MESH = simpleMeshes(); initHumans(); buildTrafficMeshes();
  const rg = new GB(); rg.bx(0, -.05, 0, 700, .1, 50, hex('#34363b'), 2); for (let k = -30; k <= 30; k++) { rg.bx(k * 11, 0, 24, .5, .3, .5, [2, 1.6, .6], 8); rg.bx(k * 11, 0, -24, .5, .3, .5, [2, 1.6, .6], 8); }
  rg.bx(-360, 0, 0, 6, .4, 46, [.3, 2, .4], 8); RUNWAY = rg.build();
  const og = new GB(); og.bx(0, -.3, 0, 40000, .3, 40000, hex('#1d4c63'), 12); OCEAN = og.build();
}
function rebuildPlayerMesh() {
  for (const k in PLAYER_MESH) freeMesh(PLAYER_MESH[k]);
  PLAYER_MESH = {};
  const paint = hex(G.paint || '#2d3e50'), jacket = hex(G.jacket || '#1f9d55');
  for (const v of VEHICLES) {
    if (v.kind === 'two') PLAYER_MESH[v.id] = twoWheelerMesh(v.id === 'cycle' ? 'cycle' : v.id === 'moto' ? 'moto' : 'scooter', paint, jacket);
    else if (v.id === 'car') PLAYER_MESH[v.id] = carMesh(paint, 'sedan');
    else if (v.kind === 'four') PLAYER_MESH[v.id] = playerFourMesh(v.id, v.id === 'van' ? hex('#f4f4f4') : paint);
    else PLAYER_MESH[v.id] = planeMesh(paint);
  }
  if (FPM) freeMesh(FPM); FPM = fpMesh(jacket);
  buildRider(jacket);
}

// ---------------- camera ----------------
const CAM = { eye: [0, 50, 0], tgt: [0, 0, 0], roll: 0, fov: 1.2, aer: 0, aerMode: 'city', ce: null, ct: null };
function computeCamera(dt) {
  const fx = Math.cos(pl.h), fz = Math.sin(pl.h);
  const v = VEH(G.veh); let eye, tgt, roll, fov;
  const spd = Math.abs(pl.v);
  if (G.mode === 'flight') {
    const up = Math.sin(pl.pitch);
    eye = [pl.x - fx * 34, pl.y + 9 - up * 20, pl.z - fz * 34]; tgt = [pl.x + fx * 20, pl.y + 2 + up * 10, pl.z + fz * 20];
    roll = -pl.roll * .4; fov = 1.15 + pl.boosting * .15;
  } else {
    const bob = Math.sin(pl.odo * 1.3) * .025 * Math.min(spd / 5, 1);
    const eh = v.kind === 'four' ? (G.veh === 'truck' ? 2.9 : 2.0) : 1.58;
    const fwd = v.kind === 'four' ? (G.veh === 'truck' ? 3.6 : 1.5) : .05;
    const fpE = [pl.x + fx * fwd, eh + bob, pl.z + fz * fwd], fpT = [pl.x + fx * 12, eh * .3, pl.z + fz * 12];
    const back = v.kind === 'four' ? (G.veh === 'truck' ? 15 : 9.5) : 6.5, hgt = v.kind === 'four' ? (G.veh === 'truck' ? 6 : 4) : 3.0;
    const tpE = [pl.x - fx * back, hgt, pl.z - fz * back], tpT = [pl.x + fx * 3, 1.1, pl.z + fz * 3];
    const w = sstep(G.camTP);
    eye = V.lerp(fpE, tpE, w); tgt = V.lerp(fpT, tpT, w);
    roll = lerp(pl.lean * .45, pl.lean * .15, w); fov = lerp(1.28, 1.12, w) + Math.min(spd / 20, 1) * .1 + pl.boosting * .14;
    if (FOOT.on && FOOT.phase !== 'mount') { // over-the-shoulder chase camera while walking, pulled in when a wall is behind
      const cy = Math.cos(FOOT.camYaw), sy = Math.sin(FOOT.camYaw); let bk = 4.4;
      while (bk > 1.4 && insideBuilding(FOOT.x - cy * bk, FOOT.z - sy * bk)) bk -= .3;
      eye = [FOOT.x - cy * bk + sy * .45, 1.55 + bk * .2, FOOT.z - sy * bk - cy * .45]; tgt = [FOOT.x + cy * 2 + sy * .45, 1.2, FOOT.z + sy * 2 - cy * .45];
      roll = 0; fov = 1.08 + Math.min(FOOT.v / FOOT.RUN, 1) * .08;
    }
  }
  // smooth chase camera
  if (!CAM.ce || dt === 0) { CAM.ce = eye; CAM.ct = tgt; }
  const k = G.mode === 'flight' ? Math.min(1, dt * 5) : (G.camTP > .5 ? Math.min(1, dt * 9) : 1);
  CAM.ce = V.lerp(CAM.ce, eye, k); CAM.ct = V.lerp(CAM.ct, tgt, Math.min(1, k * 1.4));
  eye = CAM.ce; tgt = CAM.ct;
  if (pl.shake > 0) { const s = pl.shake * .25; eye = V.add(eye, [(rnd() - .5) * s, (rnd() - .5) * s, (rnd() - .5) * s]); }
  if (CAM.aer > 0) {
    const a = CAM.aerMode === 'city' ? .5 + G.t * .05 : G.t * .12 + 2.2; let aE, aT;
    if (CAM.aerMode === 'city') { aE = [EXT / 2 + Math.cos(a) * EXT * .78, EXT * .42 + 30, EXT / 2 + Math.sin(a) * EXT * .78]; aT = [EXT / 2, 0, EXT / 2]; }
    else { aE = [pl.x + Math.cos(a) * 70, 88, pl.z + Math.sin(a) * 70]; aT = [pl.x, 2, pl.z]; }
    const kk = sstep(CAM.aer), ky = Math.pow(CAM.aer, .3);
    eye = [lerp(eye[0], aE[0], kk), lerp(eye[1], aE[1], ky), lerp(eye[2], aE[2], kk)]; tgt = V.lerp(tgt, aT, kk); roll = lerp(roll, 0, kk); fov = lerp(fov, .95, kk);
  }
  CAM.eye = eye; CAM.tgt = tgt; CAM.roll = roll; CAM.fov = fov;
  if (window.CAMO) { CAM.eye = CAMO.eye; CAM.tgt = CAMO.tgt; CAM.roll = 0; CAM.fov = CAMO.fov || .9; } // debug/test camera
  CAM.fov = fitFov(CAM.fov, R.rw / R.rh);
}
// FOVs are tuned as vertical angles for portrait phones. On wide (landscape) screens cap the horizontal
// angle at what a 1.6:1 screen would show, so the view does not turn fish-eye when the phone is rotated.
function fitFov(fov, aspect) {
  const L = 1.6; if (!(aspect > L)) return fov;
  return 2 * Math.atan(Math.tan(fov / 2) * L / aspect);
}

// ---------------- draw helpers ----------------
let curProg = null;
function use(p) { if (curProg !== p) { gl.useProgram(p.p); curProg = p; } return p.u; }
function drawM(m, M) { gl.uniformMatrix4fv(curProg.u.uM, false, M); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
const ID = M4.I();
function carMatrix(c) { const [x, z, h] = carPos(c); return M4.mul(M4.T(x, 0, z), M4.RY(-h)); }
function playerMatrix() {
  if (G.mode === 'flight') return M4.chain(M4.T(pl.x, pl.y + 2.2, pl.z), M4.RY(-pl.h), M4.RZ(pl.pitch), M4.RX(pl.roll));
  return M4.chain(M4.T(pl.x, 0, pl.z), M4.RY(-pl.h), M4.RX(pl.lean));
}
function sceneDraw(planes, pass, eye) {
  // pass: 'shadow' | 'refl' | 'main'
  const u = curProg.u; const maxD = R.q.dist;
  if (G.mode === 'flight') {
    if (pass !== 'shadow') drawM(OCEAN, M4.T(pl.x - (pl.x % 400), -1.5, pl.z - (pl.z % 400)));
    drawM(MESH.ISLANDS, ID);
    drawM(RUNWAY, M4.chain(M4.T(FL.dest[0], 0, FL.dest[2]), M4.RY(-FL.destH)));
    drawM(RUNWAY, M4.T(0, 0, 0));
    drawM(PLAYER_MESH.plane, playerMatrix());
    return;
  }
  for (const c of CITY.chunks) {
    if (pass !== 'shadow') { const cx = (c.mn[0] + c.mx[0]) / 2, cz = (c.mn[2] + c.mx[2]) / 2; if (Math.hypot(cx - eye[0], cz - eye[2]) > maxD + 60) continue; }
    if (planes && !aabbVisible(planes, c.mn, c.mx)) continue;
    drawM(c, ID);
  }
  if (pass !== 'shadow') drawM(CITY.global, ID);
  else drawM(CITY.global, ID);
  const isMain = pass !== 'shadow';
  for (const c of cars) {
    const [x, z] = carPos(c); if (Math.hypot(x - eye[0], z - eye[2]) > (pass === 'shadow' ? 140 : maxD)) continue;
    if (planes && !aabbVisible(planes, [x - 6, 0, z - 6], [x + 6, 4, z + 6])) continue;
    if (isMain) gl.uniform1f(u.uBrake, c.brake);
    drawM(c.m, carMatrix(c));
  }
  if (isMain) gl.uniform1f(u.uBrake, pl.brk > .3 ? 1 : 0);
  drawProps(pass, eye, planes);
  const fpVis = pass === 'main' && sstep(G.camTP) < .12 && CAM.aer < .05 && !window.CAMO;
  if (footShowVeh() && (!fpVis || pass === 'shadow')) drawM(curVehMesh(), playerMatrix());
  drawHumans(pass, eye, planes);
  // parked plane at the airport
  if (CITY.airport && G.owned.includes('plane')) drawM(PLAYER_MESH.plane, M4.chain(M4.T(EXT / 2 + 40, 2.2, -102), M4.RY(.2)));
}
function setLights(u, isRefl) {
  const L = LIGHT, lp = [], lc = [], ld = [];
  const add = (p, r, c, d, cs) => { lp.push(p[0], p[1], p[2], r); lc.push(c[0], c[1], c[2], 0); ld.push(d[0], d[1], d[2], cs); };
  const on = L.lampsOn;
  const maxL = R.q.lights;
  if (G.mode === 'city') {
    const fx = Math.cos(pl.h), fz = Math.sin(pl.h);
    if (on > .05) {
      const hl = VEH(G.veh).kind === 'four' ? 1.4 : 1.0; const hc = (G.upg[G.veh] && G.upg[G.veh].lights) ? 1.6 : 1;
      add([pl.x + fx * 1.2, hl, pl.z + fz * 1.2], 45, shade([1, .95, .85], 30 * on * hc), V.norm([fx, -.12, fz]), .82);
      // nearest car headlights
      const list = cars.map(c => { const [x, z, h] = carPos(c); return { c, x, z, h, d: Math.hypot(x - pl.x, z - pl.z) }; }).filter(o => o.d < 90).sort((a, b) => a.d - b.d);
      for (const o of list) {
        if (lp.length / 4 >= maxL - 1) break;
        const cfx = Math.cos(o.h), cfz = Math.sin(o.h);
        add([o.x + cfx * (o.c.L / 2 + .2), .8, o.z + cfz * (o.c.L / 2 + .2)], 32, shade([1, .92, .8], 22 * on), V.norm([cfx, -.1, cfz]), .8);
      }
    }
    if (G.target && (G.state === 'pickup' || G.state === 'deliver')) { const col = G.state === 'pickup' ? [1, .5, .15] : [.2, 1, .4]; add([G.target[0], 2, G.target[1]], 14, shade(col, 4 + 8 * on), [0, -1, 0], -2); }
  } else if (G.mode === 'flight') {
    if (on > .05) add([pl.x + Math.cos(pl.h) * 10, pl.y, pl.z + Math.sin(pl.h) * 10], 250, shade([1, .95, .85], 600 * on), V.norm([Math.cos(pl.h), -.3, Math.sin(pl.h)]), .9);
  }
  for (let i = 0; i < P.n && lp.length / 4 < maxL; i++) if (P.add[i] && P.sq[i] === 0 && P.size[i] < .1 && P.life[i] > .3) { add([P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]], 6, [8, 5, 2], [0, -1, 0], -2); break; }
  const n = lp.length / 4;
  while (lp.length < MAXL * 4) { lp.push(0, 0, 0, 0); lc.push(0, 0, 0, 0); ld.push(0, 0, 0, -2); }
  gl.uniform4fv(u.uLP, lp); gl.uniform4fv(u.uLC, lc); gl.uniform4fv(u.uLD, ld); gl.uniform1i(u.uNL, n);
}
function commonUniforms(u) {
  const L = LIGHT;
  gl.uniform3fv(u.uRealSun, L.sun); gl.uniform3fv(u.uMoonDir, L.moon); gl.uniform3fv(u.uZenith, L.zenith); gl.uniform3fv(u.uHorizon, L.horizon);
  gl.uniform3fv(u.uSunGlow, L.sunGlow); gl.uniform3fv(u.uFogCol, L.fogCol); gl.uniform3fv(u.uSkyAmb, L.skyAmb); gl.uniform3fv(u.uGndAmb, L.gndAmb);
  gl.uniform1f(u.uNight, L.lampsOn); gl.uniform1f(u.uRain, L.rain); gl.uniform1f(u.uWet, G.mode === 'flight' ? 0 : L.wet); gl.uniform1f(u.uTime, G.t);
  gl.uniform1f(u.uCloud, L.cloud); gl.uniform1f(u.uFlash, L.flash); gl.uniform1f(u.uFogD, L.fogD);
}
function worldUniforms(VP, LVP, eye, refl) {
  const u = use(R.progs.world);
  commonUniforms(u);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uL, false, LVP); gl.uniform3fv(u.uEye, eye);
  gl.uniform3fv(u.uKeyDir, LIGHT.keyDir); gl.uniform3fv(u.uKeyCol, LIGHT.keyCol); gl.uniform1f(u.uShadowK, LIGHT.shadowK);
  gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uEmis, 1); gl.uniform3fv(u.uTint, [1, 1, 1]); gl.uniform1f(u.uSMs, R.t.smSize);
  gl.uniform1f(u.uCarLights, LIGHT.lampsOn); gl.uniform1f(u.uBrake, 0); gl.uniform1f(u.uHdr, HDR_SCALE); gl.uniform1f(u.uReflPass, refl ? 1 : 0);
  gl.uniform1f(u.uReflOn, (!refl && R.t.reflTex && R.reflActive) ? 1 : 0);
  gl.uniform2f(u.uRes, R.rw, R.rh); gl.uniform1f(u.uLamps, G.mode === 'city' ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.t.smTex); gl.uniform1i(u.uSM, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (!refl && R.t.reflTex) ? R.t.reflTex : null); gl.uniform1i(u.uRefl, 1);
  gl.activeTexture(gl.TEXTURE0);
  setLights(u, refl);
  return u;
}
function drawSky(VP, eye) {
  const u = use(R.progs.sky); commonUniforms(u);
  gl.uniformMatrix4fv(u.uInv, false, M4.inv(VP)); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uHdr, HDR_SCALE);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); drawFS(); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
}

// ---------------- frame ----------------
function render(dt) {
  computeCamera(dt); computeLighting();
  if (R.progKey !== EXT + ':' + R.q.q) buildPrograms();
  const t = R.t, q = R.q;
  gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  // --- shadow pass ---
  const fx = Math.cos(pl.h), fz = Math.sin(pl.h);
  const ak = sstep(CAM.aer) * (CAM.aerMode === 'city' ? 1 : .4);
  const py = G.mode === 'flight' ? pl.y : 0;
  let sc = G.mode === 'flight' ? [pl.x, py, pl.z] : [lerp(pl.x + fx * 30, EXT / 2, ak), 0, lerp(pl.z + fz * 30, EXT / 2, ak)];
  const ext = G.mode === 'flight' ? 60 : lerp(85, EXT * .7, ak);
  const snap = ext * 2 / t.smSize * 2; sc = [Math.round(sc[0] / snap) * snap, sc[1], Math.round(sc[2] / snap) * snap];
  const lc = camera(V.add(sc, V.sc(LIGHT.keyDir, 450)), sc);
  const LVP = M4.mul(M4.ortho(-ext, ext, -ext, ext, 50, 1000), lc.view);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.smF); gl.viewport(0, 0, t.smSize, t.smSize); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.colorMask(false, false, false, false);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
  { const u = use(R.progs.shadow); gl.uniformMatrix4fv(u.uL, false, LVP); sceneDraw(M4.planes(LVP), 'shadow', sc); }
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);

  const cam = camera(CAM.eye, CAM.tgt, CAM.roll); const PR = M4.persp(CAM.fov, R.rw / R.rh, .08, 4000); const VP = M4.mul(PR, cam.view);
  const planes = M4.planes(VP);
  // --- planar reflection pass (wet roads) ---
  R.reflActive = q.refl && t.reflF && G.mode === 'city' && LIGHT.wet > .05 && CAM.eye[1] > .3;
  if (R.reflActive) {
    const mirror = M4.S(1, -1, 1); const RVP = M4.mul(VP, mirror); const reye = [CAM.eye[0], -CAM.eye[1], CAM.eye[2]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.reflF); gl.viewport(0, 0, t.rw, t.rh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawSky(RVP, reye);
    worldUniforms(RVP, LVP, reye, true); sceneDraw(M4.planes(RVP), 'refl', CAM.eye);
  }
  // --- main HDR pass ---
  const mainF = t.msF || t.resF;
  gl.bindFramebuffer(gl.FRAMEBUFFER, mainF); gl.viewport(0, 0, R.rw, R.rh); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawSky(VP, CAM.eye);
  let u = worldUniforms(VP, LVP, CAM.eye, false);
  sceneDraw(planes, 'main', CAM.eye);
  // signs
  if (G.mode === 'city') {
    const qu = use(R.progs.quad); commonUniforms(qu);
    gl.uniformMatrix4fv(qu.uVP, false, VP); gl.uniform1i(qu.uT, 0); gl.uniform1f(qu.uB, lerp(.9, 3.2, LIGHT.lampsOn)); gl.uniform1f(qu.uHdr, HDR_SCALE); gl.uniform1f(qu.uFogOn, 1); gl.uniform3fv(qu.uEye, CAM.eye);
    gl.bindTexture(gl.TEXTURE_2D, CITY.signs); gl.bindVertexArray(QUADV);
    for (const r of CITY.rests) {
      gl.uniform4f(qu.uUV, (r.i % 2) * .5, 1 - (((r.i / 2) | 0) + 1) * .2, .5, .2);
      gl.uniformMatrix4fv(qu.uM, false, M4.chain(M4.T(r.sign[0], r.sign[1], r.sign[2]), M4.RY(Math.PI), M4.S(8, 2, 1))); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    const ap = CITY.airport; gl.uniform4f(qu.uUV, 0, 0, 1, .2);
    gl.uniformMatrix4fv(qu.uM, false, M4.chain(M4.T(ap.signPos[0], ap.signPos[1], ap.signPos[2]), M4.S(40, 5, 1))); gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  // markers / hoops (additive). The sign atlas is still bound to unit 0, where the world shader expects the
  // shadow map; without this rebind the browser rejects every marker and signal draw (texture/sampler mismatch).
  gl.bindTexture(gl.TEXTURE_2D, R.t.smTex);
  u = use(R.progs.world);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
  const pulse = .5 + .5 * Math.sin(G.t * 5);
  if (G.mode === 'city' && G.target && ['pickup', 'deliver', 'picking', 'dropping'].includes(G.state)) {
    const col = G.state === 'pickup' || G.state === 'picking' ? [1, .55, .2] : [.3, 1, .45]; gl.uniform3fv(u.uTint, col); gl.uniform1f(u.uEmis, 3);
    const d = Math.hypot(G.target[0] - CAM.eye[0], G.target[1] - CAM.eye[2]); gl.uniform1f(u.uAlpha, .22 * clamp(d / 25, .25, 1)); drawM(MESH.MARK, M4.T(G.target[0], 0, G.target[1]));
    gl.uniform1f(u.uAlpha, .55 + .3 * pulse); drawM(MESH.RING, M4.chain(M4.T(G.target[0], 0, G.target[1]), M4.RY(G.t * .8), M4.S(1 + pulse * .12, 1, 1 + pulse * .12)));
  }
  // traffic signal lamps
  if (G.mode === 'city' && CITY.signals) {
    gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uEmis, 3.5); const sx = sigState('x'), sz = sigState('z');
    const col = st => st === 'g' ? [.1, 1, .3] : st === 'y' ? [1, .6, .05] : [1, .08, .05];
    for (const [x, z, sd] of CITY.signals) {
      if (Math.abs(x - CAM.eye[0]) > 140 || Math.abs(z - CAM.eye[2]) > 140) continue;
      const yo = sx === 'g' ? 3.55 : sx === 'y' ? 3.85 : 4.15, yz = sz === 'g' ? 3.55 : sz === 'y' ? 3.85 : 4.15;
      gl.uniform3fv(u.uTint, col(sx)); drawM(MESH.LAMP, M4.T(x - sd * .17, yo, z));
      gl.uniform3fv(u.uTint, col(sz)); drawM(MESH.LAMP, M4.T(x, yz, z - sd * .17));
    }
  }
  if (G.mode === 'flight') {
    gl.uniform1f(u.uEmis, 4);
    FL.route.forEach((hp, i) => {
      if (i < FL.hoop) return; const nx = FL.route[i + 1] || FL.dest; const hh = Math.atan2(nx[2] - hp[2], nx[0] - hp[0]);
      gl.uniform3fv(u.uTint, i === FL.hoop ? [1, .8, .2] : [.3, .7, 1]); gl.uniform1f(u.uAlpha, i === FL.hoop ? .7 + .3 * pulse : .35);
      drawM(MESH.HOOP, M4.chain(M4.T(hp[0], hp[1], hp[2]), M4.RY(-hh)));
    });
  }
  gl.uniform3fv(u.uTint, [1, 1, 1]); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uEmis, 1);
  // particles
  drawParticles(VP, cam);
  // rain
  if (LIGHT.rain > .02 && q.rain > 0 && G.mode !== 'flight') {
    const rc = V.add(shade(LIGHT.skyAmb, 1.2), shade([1, .8, .55], LIGHT.lampsOn * .5));
    gl.blendFunc(gl.ONE, gl.ONE);
    let ru = use(R.progs.rain); gl.uniformMatrix4fv(ru.uVP, false, VP); gl.uniform3fv(ru.uEye, CAM.eye); gl.uniform1f(ru.uTime, G.t); gl.uniform1f(ru.uBox, 46); gl.uniform1f(ru.uWind, 2.5 + LIGHT.rain * 3);
    gl.uniform2f(ru.uRes, R.rw, R.rh); gl.uniform3fv(ru.uCol, rc); gl.uniform1f(ru.uAmt, .55 + LIGHT.flash); gl.uniform1f(ru.uHdr, HDR_SCALE);
    gl.bindVertexArray(RAINV); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.round(q.rain * LIGHT.rain));
    ru = use(R.progs.splash); gl.uniformMatrix4fv(ru.uVP, false, VP); gl.uniform3fv(ru.uEye, CAM.eye); gl.uniform1f(ru.uTime, G.t); gl.uniform3fv(ru.uCol, rc); gl.uniform1f(ru.uAmt, LIGHT.rain); gl.uniform1f(ru.uHdr, HDR_SCALE);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.round(q.rain * .25 * LIGHT.rain));
  }
  gl.disable(gl.BLEND); gl.depthMask(true);
  // first-person view model
  const fpVis = G.mode === 'city' && VEH(G.veh).kind === 'two' && sstep(G.camTP) < .12 && CAM.aer < .05 && !window.CAMO;
  if (fpVis) {
    gl.clear(gl.DEPTH_BUFFER_BIT); u = worldUniforms(VP, LVP, CAM.eye, false); gl.uniform1f(u.uShadowK, 0);
    const sv = pl.steer * .32;
    const base = M4.chain(cam.world, M4.RZ(-CAM.roll * .6), M4.T(0, -.3, -.56), M4.RX(.18), M4.S(.82, 1, 1));
    drawM(FPM, M4.mul(base, M4.RY(-sv)));
    const phM = M4.chain(base, M4.RY(-sv), M4.T(0, .11, -.07), M4.RX(-.55)); drawM(MESH.PHONE, phM);
    const qu = use(R.progs.quad); gl.uniformMatrix4fv(qu.uVP, false, VP); gl.uniform1f(qu.uB, 1.5); gl.uniform1f(qu.uHdr, HDR_SCALE); gl.uniform1f(qu.uFogOn, 0); gl.uniform4f(qu.uUV, 0, 0, 1, 1);
    gl.bindTexture(gl.TEXTURE_2D, phoneT.t); gl.bindVertexArray(QUADV);
    gl.uniformMatrix4fv(qu.uM, false, M4.chain(phM, M4.T(0, .006, .0075), M4.S(.112, .2, 1))); gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  // --- resolve MSAA ---
  if (t.msF) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.msF); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.resF);
    gl.blitFramebuffer(0, 0, R.rw, R.rh, 0, 0, R.rw, R.rh, gl.COLOR_BUFFER_BIT | (q.ssao ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }
  gl.disable(gl.DEPTH_TEST);
  // --- SSAO ---
  const aoOn = q.ssao && t.aoF && G.mode === 'city';
  if (aoOn) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.aoF); gl.viewport(0, 0, t.aw, t.ah);
    const su = use(R.progs.ssao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.depthTex); gl.uniform1i(su.uDepth, 0);
    const th = Math.tan(CAM.fov / 2); gl.uniform2f(su.uTan, th * R.rw / R.rh, th); gl.uniform1f(su.uNear, .08); gl.uniform1f(su.uFar, 4000); gl.uniform2f(su.uTexel, 1 / t.aw, 1 / t.ah);
    drawFS();
  }
  // --- bloom ---
  if (t.bloom.length) {
    let src = t.sceneTex, sw = R.rw, sh = R.rh;
    for (let i = 0; i < t.bloom.length; i++) {
      const b = t.bloom[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h);
      const pu = use(i === 0 ? R.progs.pre : R.progs.down);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pu.uTex, 0); gl.uniform2f(pu.uTexel, 1 / sw, 1 / sh);
      if (i === 0) { gl.uniform1f(pu.uThr, 1.0 / LIGHT.exposure); gl.uniform1f(pu.uHdrInv, 1 / HDR_SCALE); }
      drawFS(); src = b.tex; sw = b.w; sh = b.h;
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = t.bloom.length - 1; i > 0; i--) {
      const dst = t.bloom[i - 1], s = t.bloom[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h);
      const uu = use(R.progs.up); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.uniform1i(uu.uTex, 0); gl.uniform2f(uu.uTexel, 1 / s.w, 1 / s.h); gl.uniform1f(uu.uK, 1);
      drawFS();
    }
    gl.disable(gl.BLEND);
  }
  // --- composite ---
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.W, R.H);
  const cu = use(R.progs.comp);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.sceneTex); gl.uniform1i(cu.uScene, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.bloom.length ? t.bloom[0].tex : t.sceneTex); gl.uniform1i(cu.uBloom, 1);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, aoOn ? t.aoTex : t.sceneTex); gl.uniform1i(cu.uAO, 2);
  gl.activeTexture(gl.TEXTURE0);
  const spd = Math.abs(pl.v), sf = G.mode === 'flight' ? .4 : clamp((spd - 10) / 14, 0, 1);
  gl.uniform2f(cu.uTexel, 1 / R.rw, 1 / R.rh);
  gl.uniform1f(cu.uExposure, LIGHT.exposure * (G.settings.bright || 1)); gl.uniform1f(cu.uBloomK, t.bloom.length ? lerp(.07, .16, LIGHT.lampsOn) * (1 + LIGHT.rain * .4) : 0);
  gl.uniform1f(cu.uAOK, aoOn ? .85 : 0); gl.uniform1f(cu.uVig, .55 + pl.boosting * .4); gl.uniform1f(cu.uSat, lerp(1.2, .95, LIGHT.rain) * lerp(1, .92, LIGHT.lampsOn));
  gl.uniform1f(cu.uContrast, 1.1); gl.uniform1f(cu.uBlur, q.blur ? (sf * .035 + pl.boosting * .05) * (CAM.aer < .05 ? 1 : 0) : 0);
  gl.uniform1f(cu.uFlash, LIGHT.flash * .5); gl.uniform1f(cu.uHurt, pl.hurt * .7); gl.uniform1f(cu.uHdrInv, 1 / HDR_SCALE); gl.uniform1f(cu.uCA, pl.boosting * .006 + pl.hurt * .01); gl.uniform1f(cu.uTime, G.t);
  gl.uniform3fv(cu.uGrade, LIGHT.grade); gl.uniform3fv(cu.uLift, [0, 0, LIGHT.lampsOn * .006]);
  drawFS();
  gl.bindVertexArray(null);
}
const PARTDATA = new Float32Array(PMAX * 8);
function drawParticles(VP, cam) {
  if (!P.n) return;
  const w = cam.world; const right = [w[0], w[1], w[2]], up = [w[4], w[5], w[6]];
  const pu = use(R.progs.part); gl.uniformMatrix4fv(pu.uVP, false, VP); gl.uniform3fv(pu.uRight, right); gl.uniform3fv(pu.uUp, up); gl.uniform1f(pu.uHdr, HDR_SCALE);
  for (const additive of [0, 1]) {
    let n = 0;
    for (let i = 0; i < P.n; i++) {
      if (P.add[i] !== additive) continue; const o = n * 8; const lf = P.life[i] / P.max[i];
      PARTDATA[o] = P.pos[i * 3]; PARTDATA[o + 1] = P.pos[i * 3 + 1]; PARTDATA[o + 2] = P.pos[i * 3 + 2]; PARTDATA[o + 3] = P.size[i] * (P.sq[i] ? -1 : 1);
      PARTDATA[o + 4] = P.col[i * 4]; PARTDATA[o + 5] = P.col[i * 4 + 1]; PARTDATA[o + 6] = P.col[i * 4 + 2]; PARTDATA[o + 7] = P.col[i * 4 + 3] * Math.min(1, lf * 2.5);
      n++;
    }
    if (!n) continue;
    if (additive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE); else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, PARTBUF); gl.bufferSubData(gl.ARRAY_BUFFER, 0, PARTDATA, 0, n * 8);
    gl.bindVertexArray(PARTV); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
  }
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
}

// ---------------- vehicle pictures for the Garage ----------------
// Draws one vehicle in studio light into a small off-screen target. Kept until the paint or jacket changes.
const THUMB = { w: 176, h: 112, key: '', img: {} };
const THUMB_VIEW = { two: [3.4, .8], van: [6.6, 1.05], truck: [11.5, 1.5], plane: [30, 2.2] }; // distance, height of the centre
function vehicleThumb(v) { // the Garage must open even if the picture fails
  try { return drawThumb(v); } catch (e) { console.error(e); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return ''; }
}
function drawThumb(v) {
  const key = G.paint + G.jacket; if (THUMB.key !== key) { THUMB.key = key; THUMB.img = {}; }
  if (THUMB.img[v.id]) return THUMB.img[v.id];
  if (window.GL_LOST || !R.progs || !PLAYER_MESH[v.id]) return '';
  computeLighting(); // may not have run yet
  const S2 = 2, w = THUMB.w * S2, h = THUMB.h * S2, tex = tex2D(w, h, RGBA8), depth = rbuf(w, h, gl.DEPTH_COMPONENT24, 0), f = fbo(tex, depth), px = new Uint8Array(w * h * 4);
  const [dist, cy] = THUMB_VIEW[v.kind === 'two' ? 'two' : v.id] || THUMB_VIEW.van, eye = [dist * .8, cy + dist * .3, dist * .62];
  const VP = M4.mul(M4.persp(.62, w / h, .1, 200), camera(eye, [0, cy, 0]).view);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(true, true, true, true);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const u = worldUniforms(VP, ID, eye, false);
  for (const [k, x] of [['uNight', 0], ['uRain', 0], ['uWet', 0], ['uFlash', 0], ['uFogD', 0], ['uCarLights', 0], ['uShadowK', 0], ['uReflOn', 0], ['uLamps', 0], ['uHdr', .5]]) gl.uniform1f(u[k], x);
  for (const [k, x] of [['uKeyDir', V.norm([.5, .8, .6])], ['uKeyCol', [2.1, 2, 1.9]], ['uSkyAmb', [.55, .6, .7]], ['uGndAmb', [.3, .3, .32]], ['uZenith', [.35, .5, .8]], ['uHorizon', [.8, .85, .9]]]) gl.uniform3fv(u[k], x);
  gl.uniform1i(u.uNL, 0); drawM(PLAYER_MESH[v.id], ID);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(tex); gl.deleteRenderbuffer(depth.rb);
  const big = document.createElement('canvas'), c = document.createElement('canvas'); big.width = w; big.height = h; c.width = THUMB.w; c.height = THUMB.h;
  const bx = big.getContext('2d'), im = bx.createImageData(w, h), lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) { const x = i / 255 * 2; lut[i] = 255 * Math.pow(Math.min(1, x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14)), 1 / 2.2); } // same curve as the game picture
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4; im.data[b] = lut[px[a]]; im.data[b + 1] = lut[px[a + 1]]; im.data[b + 2] = lut[px[a + 2]]; im.data[b + 3] = px[a + 3]; }
  bx.putImageData(im, 0, 0); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(big, 0, 0, THUMB.w, THUMB.h);
  return THUMB.img[v.id] = c.toDataURL();
}
