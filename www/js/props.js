"use strict";
// ============================================================================
// Delivery Rush — street props: roadworks cones & barriers, parked cars,
// speed pads, collectible coins, wandering cows.
// ============================================================================
const PROPS = { cones: [], solids: [], pads: [], coins: [], cows: [], mesh: null };
function propMeshes() {
  const m = {};
  let g = new GB(); g.cone(0, .38, 0, .26, .05, .75, hex('#ff6a13'), 11, 10); g.cone(0, .45, 0, .2, .14, .12, hex('#f2f2f2'), 11, 10, false); g.bx(0, 0, 0, .5, .05, .5, hex('#1a1a1a'), 17); m.cone = g.build();
  g = new GB(); g.bx(0, 0, 0, 2.6, .45, .6, hex('#c9c6bf'), 18); g.bx(0, .45, 0, 2.6, .35, .35, hex('#d4d1ca'), 18);
  for (let k = -1; k <= 1; k++) g.bx(k * .9, .55, .18, .5, .15, .02, hex('#e8501a'), 11); g.bx(-1.1, .85, 0, .14, .14, .14, [2, 1.2, .2], 10); g.bx(1.1, .85, 0, .14, .14, .14, [2, 1.2, .2], 10); m.barrier = g.build();
  g = new GB(); for (let k = 0; k < 3; k++) g.with(M4.T(k * 1.1 - 1.1, .02, 0), () => { g.with(M4.RY(.6), () => g.box(.3, 0, .55, .25, .02, 1.3, [.2, 1.6, 3], 16)); g.with(M4.RY(-.6), () => g.box(.3, 0, -.55, .25, .02, 1.3, [.2, 1.6, 3], 16)); });
  g.bx(0, 0, 0, 4, .015, 2.6, hex('#1a2a44'), 7); m.pad = g.build();
  g = new GB(); g.with(M4.RX(Math.PI / 2), () => { g.cyl(0, 0, 0, .45, .1, [1.6, 1.15, .25], 13, 16); g.cyl(0, 0, 0, .3, .12, [1.9, 1.4, .35], 13, 12); }); m.coin = g.build();
  g = new GB(); const w = hex('#e8e2d6'), br = hex('#6b4a2f');
  g.bx(0, .75, 0, 1.6, .7, .6, w, 19); g.bx(.95, 1.05, 0, .45, .4, .38, w, 19); g.bx(1.2, 1.0, 0, .2, .2, .3, hex('#d8a8a0'), 19);
  for (const z of [.22, -.22]) { g.bx(1.0, 1.3, z, .08, .2, .06, br); g.bx(.6, .05, z, .14, .72, .14, w, 19); g.bx(-.6, .05, z, .14, .72, .14, w, 19); }
  g.bx(-.2, 1.1, .1, .5, .05, .3, br, 19); g.bx(-.85, .9, 0, .05, .5, .05, w, 19); m.cow = g.build();
  return m;
}
function spawnProps() {
  if (!PROPS.mesh) PROPS.mesh = propMeshes();
  const rng = mulberry(CITY.def.seed * 31 + 7);
  PROPS.cones = []; PROPS.solids = []; PROPS.pads = []; PROPS.coins = []; PROPS.cows = [];
  // pick a random mid-block road segment; returns centre point and axis
  const seg = () => { const ax = rng() < .5 ? 'x' : 'z'; const j = (rng() * (N + 1)) | 0, i = (rng() * N) | 0; const along = (i + .25 + rng() * .5) * S; return ax === 'x' ? { ax, x: along, z: j * S } : { ax, x: j * S, z: along }; };
  const nearStart = (x, z) => Math.hypot(x - 16, z - 37.5) < 40 || Math.hypot(x - CITY.airport.pickup[0], z) < 30;
  const targets = CITY.rests.map(r => r.target);
  const nearTarget = (x, z) => targets.some(t => Math.hypot(t[0] - x, t[1] - z) < 14);
  // roadworks: a barrier with a line of cones closing one lane
  const nWorks = Math.round(N * 1.6);
  for (let k = 0; k < nWorks; k++) {
    const s = seg(); const lane = (rng() < .5 ? -1 : 1) * 3; if (nearStart(s.x, s.z) || nearTarget(s.x, s.z)) continue;
    const px = s.ax === 'x' ? s.x : s.x + lane, pz = s.ax === 'x' ? s.z + lane : s.z;
    PROPS.solids.push({ type: 'barrier', x: px, z: pz, h: s.ax === 'x' ? 0 : Math.PI / 2, hl: 1.3, hw: .35 });
    for (let c = 1; c <= 5; c++) for (const sd of [-1, 1]) {
      const d = c * 2.4 * sd; const cx = s.ax === 'x' ? px + d : px + (lane > 0 ? -1 : 1) * c * .25 * 0, cz = s.ax === 'x' ? pz : pz + d;
      PROPS.cones.push({ x: cx, z: cz, x0: cx, z0: cz, y: 0, vx: 0, vz: 0, vy: 0, rx: 0, rz: 0, hit: 0 });
    }
  }
  // parked cars along the kerb
  const types = ['sedan', 'suv', 'taxi', 'van'];
  for (let k = 0; k < N * 3; k++) {
    const s = seg(); const side = rng() < .5 ? -1 : 1; if (nearStart(s.x, s.z) || nearTarget(s.x, s.z)) continue;
    const t = types[(rng() * types.length) | 0]; const ms = TRAFFIC_MESHES[t];
    const px = s.ax === 'x' ? s.x : s.x + side * 4.9, pz = s.ax === 'x' ? s.z + side * 4.9 : s.z;
    PROPS.solids.push({ type: 'car', m: ms[(rng() * ms.length) | 0], x: px, z: pz, h: (s.ax === 'x' ? 0 : Math.PI / 2) + (side > 0 ? Math.PI : 0), hl: LEN[t] / 2, hw: WID[t] / 2 });
  }
  // speed pads in the centre of lanes
  for (let k = 0; k < N * 2; k++) {
    const s = seg(); if (nearTarget(s.x, s.z)) continue; const lane = (rng() < .5 ? -1 : 1) * 2.6;
    PROPS.pads.push({ x: s.ax === 'x' ? s.x : s.x + lane, z: s.ax === 'x' ? s.z + lane : s.z, h: s.ax === 'x' ? (lane < 0 ? 0 : Math.PI) : (lane > 0 ? Math.PI / 2 : -Math.PI / 2), cd: 0 });
  }
  // coin trails
  for (let k = 0; k < N * 2; k++) {
    const s = seg(); const lane = (rng() - .5) * 5;
    for (let c = 0; c < 6; c++) { const d = (c - 2.5) * 3; PROPS.coins.push({ x: s.ax === 'x' ? s.x + d : s.x + lane, z: s.ax === 'x' ? s.z + lane : s.z + d, t: 0 }); }
  }
  // cows (tropical & savanna cities)
  if (CITY.def.biome === 'tropical' || CITY.def.biome === 'savanna') for (let k = 0; k < N; k++) { const s = seg(); PROPS.cows.push({ x: s.x, z: s.z, h: rng() * 6.28, t: rng() * 10, v: 0 }); }
  // keep traffic out of closed lanes: cars treat solids in their lane as stopped vehicles
}
function solidHit(o, x, z, r) {
  const c = Math.cos(o.h), s = Math.sin(o.h); const dx = x - o.x, dz = z - o.z; const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  if (Math.abs(lx) < o.hl + r && Math.abs(lz) < o.hw + r) { const px = o.hl + r - Math.abs(lx), pz = o.hw + r - Math.abs(lz); return px < pz ? [c * Math.sign(lx) * px, s * Math.sign(lx) * px] : [-s * Math.sign(lz) * pz, c * Math.sign(lz) * pz]; }
  return null;
}
// Riding slowly straight into something: slip around its nearer side instead of staying pinned against it.
function slipPast(o, p, r, dt) {
  const n = Math.hypot(p[0], p[1]); if (n < 1e-6 || pl.v < .3) return;
  const nx = p[0] / n, nz = p[1] / n; if (Math.cos(pl.h) * nx + Math.sin(pl.h) * nz > -.6) return; // only a glancing touch
  const tx = -nz, tz = nx, off = (pl.x - o.x) * tx + (pl.z - o.z) * tz, half = Math.abs(Math.cos(o.h) * tx + Math.sin(o.h) * tz) > .7 ? o.hl : o.hw;
  let side = off >= 0 ? 1 : -1; const free = s => { const k = (half + r + .1) * s - off; return walkable(pl.x + tx * k, pl.z + tz * k); };
  if (!free(side) && free(-side)) side = -side;
  const x = pl.x + tx * side * 1.8 * dt, z = pl.z + tz * side * 1.8 * dt; if (walkable(x, z)) { pl.x = x; pl.z = z; }
  pl.v = Math.min(pl.v, 1.8);
}
function updProps(dt) {
  if (G.mode !== 'city') return;
  const v = VEH(G.veh); const onFoot = FOOT.on; const r = onFoot ? .3 : v.kind === 'four' ? 1.2 : .5; const spd = onFoot ? 0 : Math.abs(pl.v);
  for (const o of PROPS.solids) {
    if (onFoot) break;
    if (Math.abs(o.x - pl.x) > 8 || Math.abs(o.z - pl.z) > 8) continue;
    const p = solidHit(o, pl.x, pl.z, r); if (!p) continue;
    pl.x += p[0]; pl.z += p[1];
    if (spd > 4 && pl.crashCd < 0) { crash(Math.min(1, spd / 16), o.type); pl.v *= -.2; } else { pl.v *= .8; slipPast(o, p, r, dt); }
  }
  for (const c of PROPS.cones) {
    if (c.hit) {
      c.vy -= 18 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.y = Math.max(0, c.y + c.vy * dt); if (c.y === 0) { c.vx *= .9; c.vz *= .9; c.vy = Math.abs(c.vy) > 1 ? -c.vy * .3 : 0; }
      c.rx += c.vz * dt * 2; c.rz -= c.vx * dt * 2; c.hit -= dt;
      if (c.hit <= 0) { c.hit = 0; c.x = c.x0; c.z = c.z0; c.y = 0; c.rx = c.rz = 0; }
      continue;
    }
    if (Math.hypot(c.x - pl.x, c.z - pl.z) < r + .35 && (spd > 1 || (onFoot && FOOT.v > 1))) {
      c.hit = 30; const k = spd * .8; c.vx = Math.cos(pl.h) * k + (rnd() - .5) * 3; c.vz = Math.sin(pl.h) * k + (rnd() - .5) * 3; c.vy = 3 + spd * .3;
      pl.v *= .9; hurtOrder(1.5); Audio2.noiseHit(Audio2.ctx ? Audio2.ctx.currentTime : 0, 1500, .2, .15, 'bandpass'); G.stats.cones = (G.stats.cones || 0) + 1;
    }
  }
  for (const p of PROPS.pads) {
    p.cd -= dt;
    if (p.cd < 0 && !onFoot && Math.abs(p.x - pl.x) < 2.2 && Math.abs(p.z - pl.z) < 2.2) {
      p.cd = 2; { const tip = styleTip(.02); if (tip) showPop('Speed pad  +' + money(tip) + ' tip'); } pl.v = Math.min(vehStats().top * 1.5, Math.max(pl.v, 4) + 7); pl.boosting = 1; pl.boost = Math.min(1, pl.boost + .25); Audio2.tone(300, 'sawtooth', Audio2.ctx ? Audio2.ctx.currentTime : 0, .01, .12, .5, 1200);
      for (let i = 0; i < 14; i++) emit(pl.x, .3, pl.z, [(rnd() - .5) * 4, 1 + rnd() * 2, (rnd() - .5) * 4], .1, [.4, 1.6, 3, 1], .5, 1);
    }
  }
  for (const c of PROPS.coins) {
    if (c.t > 0) { c.t -= dt; continue; }
    if (Math.hypot(c.x - pl.x, c.z - pl.z) < r + 1) {
      c.t = 90; const val = Math.round(5 * cityMult() * (1 + G.rank * .03)); G.cash += val; G.xpGain(1); G.coinsRun = (G.coinsRun || 0) + val; G.coinT = G.t;
      Audio2.tone(1400, 'square', Audio2.ctx ? Audio2.ctx.currentTime : 0, .003, .06, .12, 2200);
      for (let i = 0; i < 6; i++) emit(c.x, 1.2, c.z, [(rnd() - .5) * 3, 2 + rnd() * 2, (rnd() - .5) * 3], .08, [2, 1.5, .4, 1], .5, 1, 0, 4);
    }
  }
  for (const w of PROPS.cows) {
    w.t += dt; const walk = Math.sin(w.t * .2) > .2; w.v = walk ? .7 : 0; if (rnd() < dt * .1) w.h += (rnd() - .5) * 2;
    const nx = w.x + Math.cos(w.h) * w.v * dt, nz = w.z + Math.sin(w.h) * w.v * dt; if (walkable(nx, nz) && !(nx > EXT / 2 - 170 && nx < EXT / 2 + 170 && nz < -4)) { w.x = nx; w.z = nz; } else w.h += Math.PI * .7;
    const o = { x: w.x, z: w.z, h: w.h, hl: 1, hw: .4 }; const p = solidHit(o, pl.x, pl.z, r);
    if (p) { pl.x += p[0]; pl.z += p[1]; if (spd > 4 && pl.crashCd < 0) { crash(Math.min(1, spd / 18), 'cow'); pl.v *= -.2; Audio2.tone(140, 'sawtooth', Audio2.ctx ? Audio2.ctx.currentTime : 0, .05, .25, .9, 110); } else { pl.v *= .8; slipPast(o, p, r, dt); } }
  }
  if (G.coinsRun && G.t - G.coinT > 1.5) { G.coinsRun = 0; }
}
// traffic: stop for solids & cows in their lane
function propBlocks(c, cx, cz, fx, fz) {
  let tv = 1e9;
  c.want = 0;
  for (const o of PROPS.solids) {
    const ax = o.x - cx, az = o.z - cz; if (Math.abs(ax) > 34 || Math.abs(az) > 34) continue;
    const ah = ax * fx + az * fz, sd = -ax * fz + az * fx;
    if (ah > 0 && ah < c.L / 2 + 8 && Math.abs(sd) < 1.6) tv = 0;
    // roadworks or something parked in the lane: ease towards the centre line and pass it
    const m = 3 - (c.lat || 0) - sd; if (ah > -c.L / 2 - 3 && ah < c.L / 2 + 22 && m > 1.6 && m < 4.6) { c.want = Math.max(c.want, clamp(4.95 - m, 0, 2.3)); if (tv > 5) tv = 5; }
  }
  for (const w of PROPS.cows) { const ax = w.x - cx, az = w.z - cz; const ah = ax * fx + az * fz, lt = Math.abs(-ax * fz + az * fx); if (ah > 0 && ah < c.L / 2 + 7 && lt < 1.8) tv = 0; }
  return tv;
}
function drawProps(pass, eye, planes) {
  const m = PROPS.mesh; if (!m || G.mode !== 'city') return;
  const near = (x, z, d) => Math.abs(x - eye[0]) < d && Math.abs(z - eye[2]) < d;
  for (const o of PROPS.solids) if (near(o.x, o.z, pass === 'shadow' ? 120 : 220)) drawM(o.ride ? (o.m || PLAYER_MESH[o.ride.id]) : o.type === 'car' ? o.m : m.barrier, M4.mul(M4.T(o.x, o.y || 0, o.z), M4.RY(-o.h)));
  for (const c of PROPS.cones) if (near(c.x, c.z, 110)) drawM(m.cone, c.hit ? M4.chain(M4.T(c.x, c.y, c.z), M4.RX(c.rx), M4.RZ(c.rz)) : M4.T(c.x, 0, c.z));
  for (const w of PROPS.cows) if (near(w.x, w.z, 150)) drawM(m.cow, M4.chain(M4.T(w.x, 0, w.z), M4.RY(-w.h), M4.RZ(Math.sin(w.t * 6) * .02 * w.v)));
  if (pass === 'shadow') return;
  for (const p of PROPS.pads) if (near(p.x, p.z, 160)) drawM(m.pad, M4.mul(M4.T(p.x, 0, p.z), M4.RY(-p.h)));
  for (const c of PROPS.coins) if (c.t <= 0 && near(c.x, c.z, 120)) drawM(m.coin, M4.chain(M4.T(c.x, 1.1 + Math.sin(G.t * 3 + c.x) * .15, c.z), M4.RY(G.t * 3 + c.z)));
}
