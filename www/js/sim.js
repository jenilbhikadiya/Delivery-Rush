"use strict";
// ============================================================================
// Delivery Rush — simulation: time of day, weather, traffic, pedestrians,
// player physics (two-wheelers, four-wheelers, plane), particles
// ============================================================================

// ---------------- time & weather ----------------
const W = { tod: 9.5, daySpeed: 24 / (14 * 60), rain: 0, rainT: 0, wet: 0, cloud: .2, flash: 0, nextBolt: 0, nextChange: 60, mode: 'auto', timeMode: 'auto', thunderQ: [] };
const KEYS_SKY = [ // e (sun elevation) -> colours (linear HDR)
  { e: -.25, z: [.003, .006, .018], h: [.012, .02, .045], a: [.02, .03, .06], g: [.012, .012, .018], gl: [0, 0, 0], s: [0, 0, 0], f: [.012, .018, .035] },
  { e: -.06, z: [.03, .045, .13], h: [.32, .17, .16], a: [.09, .08, .13], g: [.04, .035, .04], gl: [.9, .3, .12], s: [0, 0, 0], f: [.16, .11, .13] },
  { e: .06, z: [.15, .26, .55], h: [1.0, .55, .32], a: [.3, .28, .34], g: [.15, .11, .08], gl: [2.6, 1.2, .5], s: [2.2, 1.1, .5], f: [.7, .5, .4] },
  { e: .25, z: [.13, .3, .72], h: [.65, .7, .8], a: [.42, .48, .62], g: [.22, .19, .15], gl: [3, 2.5, 1.9], s: [3.0, 2.6, 2.1], f: [.6, .66, .76] },
  { e: .8, z: [.1, .28, .75], h: [.6, .72, .88], a: [.45, .55, .75], g: [.25, .22, .18], gl: [3.2, 2.9, 2.5], s: [3.4, 3.2, 2.9], f: [.6, .7, .85] },
];
const LIGHT = {};
function computeLighting() {
  const a = (W.tod - 6) / 24 * Math.PI * 2;
  const sun = V.norm([-Math.cos(a), Math.sin(a) * .95, .38]);
  const moon = V.norm([Math.cos(a) * .8, -Math.sin(a) * .85 + .15, -.35]);
  const e = sun[1];
  let k0 = KEYS_SKY[0], k1 = KEYS_SKY[KEYS_SKY.length - 1], t = 0;
  for (let i = 0; i < KEYS_SKY.length - 1; i++) if (e >= KEYS_SKY[i].e && e <= KEYS_SKY[i + 1].e) { k0 = KEYS_SKY[i]; k1 = KEYS_SKY[i + 1]; t = (e - k0.e) / (k1.e - k0.e); break; }
  if (e < KEYS_SKY[0].e) { k1 = k0; t = 0; }
  if (e > KEYS_SKY[KEYS_SKY.length - 1].e) { k0 = k1; t = 0; }
  t = sstep(t);
  const L = LIGHT;
  for (const [n, k] of [['zenith', 'z'], ['horizon', 'h'], ['skyAmb', 'a'], ['gndAmb', 'g'], ['sunGlow', 'gl'], ['sunCol', 's'], ['fogCol', 'f']]) L[n] = mixc(k0[k], k1[k], t);
  const snow = CITY.def && CITY.def.snow;
  if (snow) { L.gndAmb = mixc(L.gndAmb, L.skyAmb, .6); }
  const r = W.rain, cl = Math.max(W.cloud, r);
  const grey = c => { const g = (c[0] + c[1] + c[2]) / 3; return mixc(c, [g, g, g * 1.05], r * .75); };
  L.zenith = shade(grey(L.zenith), 1 - r * .35); L.horizon = shade(grey(L.horizon), 1 - r * .25); L.fogCol = shade(grey(L.fogCol), 1 - r * .35);
  L.skyAmb = shade(grey(L.skyAmb), 1 + r * .15); L.sunCol = shade(L.sunCol, 1 - cl * .6); L.sunGlow = shade(L.sunGlow, 1 - r * .7);
  L.night = clamp(1 - (e + .08) / .2, 0, 1);
  // street lamps & windows come on earlier when overcast
  L.lampsOn = clamp(L.night + r * .3 * (1 - L.night), 0, 1);
  L.sun = sun; L.moon = moon;
  if (e > -.03) { L.keyDir = sun; L.keyCol = shade(L.sunCol, sstep((e + .03) / .1)); L.shadowK = 1 - r * .5; }
  else { L.keyDir = moon; L.keyCol = shade([.16, .2, .32], sstep((-e - .03) / .1) * (1 - cl * .7)); L.shadowK = .7 * (1 - cl); }
  L.cloud = cl; L.rain = r; L.wet = W.wet; L.flash = W.flash;
  L.fogD = (1 / 650) * (1 + r * 2.6) * (CITY.def && CITY.def.biome === 'desert' ? 1.4 : 1) * (G.mode === 'flight' ? .25 : 1);
  L.exposure = lerp(1.0, 1.6, L.night) * (1 + r * .3 * (1 - L.night));
  L.grade = mixc(mixc([1.02, 1, .97], [.92, .98, 1.08], L.night), [.95, .98, 1.02], r);
  return L;
}
function updWeather(dt) {
  if (W.timeMode === 'auto') W.tod = (W.tod + dt * W.daySpeed) % 24;
  if (W.mode === 'auto') {
    W.nextChange -= dt;
    if (W.nextChange <= 0) {
      const rp = CITY.def ? CITY.def.rain : .3; const r = rnd();
      W.rainT = r < rp * .4 ? .95 : r < rp ? .45 + rnd() * .3 : 0; W.cloud = W.rainT > 0 ? .8 : rnd() * .6;
      W.nextChange = 90 + rnd() * 150;
    }
  } else W.rainT = W.mode === 'storm' ? .95 : W.mode === 'rain' ? .55 : 0, W.cloud = W.mode === 'clear' ? .12 : .85;
  W.rain += clamp(W.rainT - W.rain, -dt * .05, dt * .05);
  W.wet += clamp((W.rain > .1 ? 1 : 0) - W.wet, -dt * .012, dt * .06);
  W.flash = Math.max(0, W.flash - dt * 4);
  if (W.rain > .75 && G.mode !== 'menu') {
    W.nextBolt -= dt;
    if (W.nextBolt <= 0) { W.flash = 1; W.nextBolt = 7 + rnd() * 16; Audio2.thunder(1 + rnd() * 2.5); setTimeout(() => W.flash = .7, 120); }
  }
}

// ---------------- traffic ----------------
const cars = [];
function spawnTraffic(density) {
  cars.length = 0;
  const rng = mulberry(CITY.def.seed + 5);
  const total = TRAFFIC_TYPES.reduce((a, b) => a + b[1], 0);
  for (let j = 0; j <= N; j++) for (const ax of ['x', 'z']) for (const dir of [1, -1]) for (let k = 0; k < 2; k++) {
    if (rng() > density) continue;
    const s = rng() * (EXT + 100) - 50;
    let r = rng() * total, type = 'sedan'; for (const [t, w] of TRAFFIC_TYPES) { if ((r -= w) < 0) { type = t; break; } }
    const ms = TRAFFIC_MESHES[type];
    cars.push({ ax, line: j * S, dir, s, v0: (type === 'bus' || type === 'truck' ? 6 : 7) + rng() * 5, v: 5, type, m: ms[(rng() * ms.length) | 0], L: LEN[type], Wd: WID[type], brake: 0, honk: 0 });
  }
}
const MASS = { sedan: 1400, hatch: 1150, suv: 2000, taxi: 1400, pickup: 2100, sports: 1350, auto: 420, bus: 11000, van: 2400, truck: 12000 };
function carPos(c) { if (c.wreck) return [c.wx, c.wz, c.wh]; return c.ax === 'x' ? [c.s, c.line - 3 * c.dir, c.dir > 0 ? 0 : Math.PI] : [c.line + 3 * c.dir, c.s, c.dir > 0 ? Math.PI / 2 : -Math.PI / 2]; }
// traffic signals: X roads green 0-7s, all-red 7-8, Z roads green 8-15, all-red 15-16
function sigState(ax) { const t = G.t % 16; if (ax === 'x') return t < 6 ? 'g' : t < 7 ? 'y' : 'r'; return t >= 8 && t < 14 ? 'g' : t >= 8 && t < 15 ? 'y' : 'r'; }
// turn a lane car into a free rigid body (it got hit)
function knock(c, vx, vz, w) {
  if (!c.wreck) { const [x, z, h] = carPos(c); const fx = Math.cos(h), fz = Math.sin(h); c.wx = x; c.wz = z; c.wh = h; c.wvx = fx * c.v; c.wvz = fz * c.v; c.ww = 0; c.wt = 0; c.wreck = 1; c.dmg = 0; }
  c.wvx += vx; c.wvz += vz; c.ww += w; c.dmg = Math.min(1, (c.dmg || 0) + Math.hypot(vx, vz) / 12); c.wt = 0;
}
function obbHit(ax, az, ah, al, aw, bx, bz, bh, bl, bw) {
  // separating axis test for two rectangles; returns push vector for A or null
  const axes = [[Math.cos(ah), Math.sin(ah)], [-Math.sin(ah), Math.cos(ah)], [Math.cos(bh), Math.sin(bh)], [-Math.sin(bh), Math.cos(bh)]];
  const dx = bx - ax, dz = bz - az; let best = 1e9, bn = null;
  const ra = (n, h, l, w) => Math.abs(Math.cos(h) * n[0] + Math.sin(h) * n[1]) * l + Math.abs(-Math.sin(h) * n[0] + Math.cos(h) * n[1]) * w;
  for (const n of axes) {
    const d = dx * n[0] + dz * n[1]; const o = ra(n, ah, al, aw) + ra(n, bh, bl, bw) - Math.abs(d);
    if (o <= 0) return null; if (o < best) { best = o; bn = d > 0 ? [-n[0], -n[1]] : [n[0], n[1]]; }
  }
  return [bn[0] * best, bn[1] * best, bn];
}
function updCars(dt) {
  const wrecks = cars.filter(c => c.wreck);
  for (const c of cars) {
    if (c.wreck) { updWreck(c, dt); continue; }
    let tv = c.v0; const [cx, cz, ch] = carPos(c); const fx = Math.cos(ch), fz = Math.sin(ch);
    const ax = pl.x - cx, az = pl.z - cz, ah = ax * fx + az * fz, lt = Math.abs(-ax * fz + az * fx);
    const reach = c.L / 2 + 6;
    if (G.mode === 'city' && ah > 0 && ah < reach + 5 && lt < 2.6) { tv = ah < reach ? 0 : 2; if (ah < reach && Math.abs(pl.v) < 1 && (c.honk -= dt) < 0) { c.honk = 4 + rnd() * 5; Audio2.horn(cx, cz); } }
    tv = Math.min(tv, propBlocks(c, cx, cz, fx, fz));
    for (const w of wrecks) { const bx = w.wx - cx, bz = w.wz - cz; const bh = bx * fx + bz * fz, bl = Math.abs(-bx * fz + bz * fx); if (bh > 0 && bh < c.L / 2 + w.L / 2 + 7 && bl < 2.8) { tv = 0; if ((c.honk -= dt) < 0 && bh < c.L + 6) { c.honk = 5 + rnd() * 6; Audio2.horn(cx, cz); } } }
    for (const o of cars) { if (o === c || o.wreck || o.ax !== c.ax || o.line !== c.line || o.dir !== c.dir) continue; const gp = (o.s - c.s) * c.dir; const need = (c.L + o.L) / 2 + 2.5; if (gp > 0 && gp < need + 4) tv = Math.min(tv, gp < need ? 0 : o.v); }
    // traffic lights: stop before the next intersection on red/amber
    const ni = c.dir > 0 ? Math.ceil((c.s + c.L / 2 + .1) / S) * S : Math.floor((c.s - c.L / 2 - .1) / S) * S;
    if (ni >= 0 && ni <= EXT) {
      const dist = (ni - c.s) * c.dir - c.L / 2; const st = sigState(c.ax);
      if (st !== 'g' && dist > H + .5 && dist < H + 22) tv = Math.min(tv, Math.max(0, (dist - H - 1.2) * .7));
    }
    const pv = c.v;
    c.v += clamp(tv - c.v, -12 * dt, 3 * dt); c.s += c.v * c.dir * dt;
    c.brake = lerp(c.brake, c.v < pv - .01 || c.v < .3 ? 1 : 0, Math.min(1, dt * 8));
    if (c.s > EXT + 200) c.s = -200; if (c.s < -200) c.s = EXT + 200;
  }
}
function updWreck(c, dt) {
  c.wt += dt;
  const sp = Math.hypot(c.wvx, c.wvz);
  if (sp > 0) { const dec = Math.min(sp, 7.5 * dt); c.wvx -= c.wvx / sp * dec; c.wvz -= c.wvz / sp * dec; }
  c.ww *= Math.max(0, 1 - dt * 2.2);
  const nx = c.wx + c.wvx * dt, nz = c.wz + c.wvz * dt;
  if (walkable(nx, nz) || !walkable(c.wx, c.wz)) { c.wx = nx; c.wz = nz; } else { c.wvx *= -.3; c.wvz *= -.3; c.ww += (rnd() - .5) * 2; if (sp > 4) crashFx(c.wx, c.wz, sp / 15); }
  c.wh += c.ww * dt;
  c.brake = (G.t * 1.6) % 1 < .5 ? 1 : 0; // hazard lights
  if (c.dmg > .35 && rnd() < dt * 10 * c.dmg) emit(c.wx + Math.cos(c.wh) * c.L * .35, 1.1, c.wz + Math.sin(c.wh) * c.L * .35, [(rnd() - .5) * .4, 1 + rnd(), (rnd() - .5) * .4], .4, [.25, .25, .27, .45], 2.5, 0, .9);
  // a sliding wreck can hit other cars (chain reactions)
  if (sp > 2.5) for (const o of cars) {
    if (o === c) continue; const [ox, oz, oh] = carPos(o); if (Math.abs(ox - c.wx) > 12 || Math.abs(oz - c.wz) > 12) continue;
    const hit = obbHit(c.wx, c.wz, c.wh, c.L / 2, c.Wd / 2, ox, oz, oh, o.L / 2, o.Wd / 2); if (!hit) continue;
    const n = hit[2]; const rel = c.wvx * -n[0] + c.wvz * -n[1]; if (rel <= 0) continue;
    const m1 = MASS[c.type] || 1400, m2 = MASS[o.type] || 1400, J = 1.3 * rel / (1 / m1 + 1 / m2);
    c.wvx += n[0] * J / m1; c.wvz += n[1] * J / m1; c.wx += hit[0] * .5; c.wz += hit[1] * .5;
    knock(o, -n[0] * J / m2, -n[1] * J / m2, (rnd() - .5) * rel * .4); crashFx((c.wx + ox) / 2, (c.wz + oz) / 2, rel / 14);
  }
  // tow truck clears the wreck once it has stopped and nobody is looking
  const far = Math.hypot(c.wx - pl.x, c.wz - pl.z) > 45;
  if ((c.wt > 14 && far) || c.wt > 40) { c.wreck = 0; c.v = 0; c.s = (c.s + EXT * .5) % (EXT + 200); c.dmg = 0; }
}
function crashFx(x, z, k) {
  k = clamp(k, .1, 1); const d = Math.hypot(x - pl.x, z - pl.z);
  if (d < 70) Audio2.crash(k * Math.max(.15, 1 - d / 70));
  for (let i = 0; i < 10 * k + 3; i++) emit(x, .7, z, [(rnd() - .5) * 7, rnd() * 4, (rnd() - .5) * 7], .07, [3, 2, .8, 1], .4 + rnd() * .3, 1, 0, 9);
  for (let i = 0; i < 12 * k; i++) emit(x, .9, z, [(rnd() - .5) * 5, 1 + rnd() * 3, (rnd() - .5) * 5], .05, [.6, .8, 1, .9], 1.2, 0, 0, 9, 1); // glass
}

// ---------------- pedestrians ----------------
const peds = [];
function spawnPeds(n) {
  peds.length = 0;
  const bl = CITY.blocks; if (!bl.length) return;
  for (let i = 0; i < n; i++) {
    const b = bl[(rnd() * bl.length) | 0];
    const inset = 1.4 + rnd() * .8;
    const x0 = b.x0 + inset, z0 = b.z0 + inset, x1 = b.x1 - inset, z1 = b.z1 - inset;
    const per = 2 * ((x1 - x0) + (z1 - z0));
    peds.push({ b: [x0, z0, x1, z1], per, s: rnd() * per, v: (1.1 + rnd() * .6) * (rnd() < .5 ? 1 : -1), k: (rnd() * 8) | 0, ph: rnd() * 6, x: 0, z: 0, h: 0, stop: 0 });
  }
}
function pedPos(p) {
  const [x0, z0, x1, z1] = p.b, w = x1 - x0, d = z1 - z0; let s = ((p.s % p.per) + p.per) % p.per;
  if (s < w) return [x0 + s, z0, 0]; s -= w; if (s < d) return [x1, z0 + s, Math.PI / 2]; s -= d; if (s < w) return [x1 - s, z1, Math.PI]; s -= w; return [x0, z1 - s, -Math.PI / 2];
}
function updPeds(dt) {
  for (const p of peds) {
    if (p.stop > 0) { p.stop -= dt; continue; }
    p.s += p.v * dt; p.ph += Math.abs(p.v) * dt * 4.2;
    const [x, z, h] = pedPos(p); p.x = x; p.z = z; p.h = p.v > 0 ? h : h + Math.PI;
    if (rnd() < dt * .02) p.stop = 1 + rnd() * 4;
  }
}

// ---------------- player ----------------
const pl = { x: 16, z: 37.5, y: 0, h: 0, v: 0, steer: 0, lean: 0, odo: 0, thr: 0, brk: 0, boost: 1, boosting: 0, pitch: 0, roll: 0, vy: 0, hurt: 0, shake: 0, crashCd: 0, fallen: 0 };
function vehStats() {
  const v = VEH(G.veh), u = G.upg[G.veh] || {};
  const dm = Math.max(0, ((G.dmg && G.dmg[G.veh]) || 0) - 50) / 200;
  return { ...v, top: v.top * (1 + .07 * (u.engine || 0)) * (1 - dm), acc: v.acc * (1 + .1 * (u.accel || 0)), steer: v.steer * (1 + .06 * (u.handling || 0)), brake: 11 * (v.kind === 'four' ? (v.id === 'truck' ? .55 : .75) : 1) * (1 + .1 * (u.brakes || 0)), boostCap: 1 + .35 * (u.battery || 0) };
}
function walkable(x, z) {
  const dx = Math.abs(x - Math.round(x / S) * S), dz = Math.abs(z - Math.round(z / S) * S);
  const ap = x > EXT / 2 - 170 && x < EXT / 2 + 170 && z < -4 && z > -170;
  if (ap) return true;
  return (dx < H + 2.4 || dz < H + 2.4) && x > -190 && x < EXT + 190 && z > -190 && z < EXT + 190 && (dx < H + 2.4 ? (z > -8 && z < EXT + 8) || dz < H + 2.4 : (x > -8 && x < EXT + 8) || dx < H + 2.4);
}
function readInput() {
  let thr = 0, brk = 0, st = 0, boost = 0;
  thr = (keys.ArrowUp || keys.w || keys.W || touch.G) ? 1 : 0; brk = (keys.ArrowDown || keys.s || keys.S || touch.B) ? 1 : 0;
  st = ((keys.ArrowRight || keys.d || keys.D || touch.R) ? 1 : 0) - ((keys.ArrowLeft || keys.a || keys.A || touch.L) ? 1 : 0);
  if (touch.steer !== undefined && touch.steer !== null) st = touch.steer;
  boost = (keys.Shift || touch.N) ? 1 : 0;
  return { thr, brk, st, boost };
}
function autopilot() {
  let thr = 0, brk = 0, st = 0;
  if (G.route.length && (G.state === 'pickup' || G.state === 'deliver')) {
    let w = G.route[G.wp]; let d = Math.hypot(w[0] - pl.x, w[1] - pl.z); const last = G.wp === G.route.length - 1;
    if (!last && d < 4.5) { G.wp++; w = G.route[G.wp]; d = Math.hypot(w[0] - pl.x, w[1] - pl.z); }
    const des = Math.atan2(w[1] - pl.z, w[0] - pl.x); const err = wrapA(des - pl.h); st = clamp(err * 2.2, -1, 1);
    const vs = vehStats(); const top = Math.min(15, vs.top);
    let tv = top; if (last) tv = Math.min(top, Math.max(0, (d - 1.2) * 1.1)); else if (d < 24) tv = lerp(7.5, top, (d - 5) / 19); if (Math.abs(err) > .5) tv = Math.min(tv, 6);
    const fx = Math.cos(pl.h), fz = Math.sin(pl.h);
    for (const c of cars) { const [cx, cz] = carPos(c); const ax = cx - pl.x, az = cz - pl.z, ah = ax * fx + az * fz, lt = Math.abs(-ax * fz + az * fx); if (ah > 0 && ah < 12 + c.L / 2 && lt < 2.4) tv = Math.min(tv, ah < 7 + c.L / 2 ? 0 : c.v * .9); }
    if (pl.v < tv - .3) thr = 1; else if (pl.v > tv + .5) brk = clamp((pl.v - tv) / 3, 0, 1);
  } else brk = 1;
  return { thr, brk, st, boost: 0 };
}
function updPlayer(dt) {
  if (pl.fallen > 0) { updFallen(dt); return; }
  const vs = vehStats();
  const inp = G.auto ? autopilot() : readInput();
  if (G.state === 'picking' || G.state === 'dropping') { inp.thr = 0; inp.brk = 1; }
  pl.thr = inp.thr; pl.brk = inp.brk;
  // boost (nitro / e-boost)
  const canBoost = inp.boost && pl.boost > .02 && pl.v > 2 && inp.thr;
  pl.boosting = lerp(pl.boosting, canBoost ? 1 : 0, Math.min(1, dt * 6));
  pl.boost = clamp(pl.boost + (canBoost ? -dt * .28 / vs.boostCap : dt * .07), 0, 1);
  const top = vs.top * (1 + .35 * pl.boosting) * (G.order && G.order.kg > vs.maxKg * .5 ? .9 : 1);
  const acc = vs.acc * (1 + .6 * pl.boosting);
  if (inp.brk && pl.v <= .05 && !G.auto) pl.v -= 3 * dt * inp.brk;
  else pl.v += (inp.thr * acc * (1 - Math.max(0, pl.v) / (top * 1.08)) * 1.25 - inp.brk * vs.brake * Math.sign(pl.v) - pl.v * .04) * dt;
  if (!inp.thr && !inp.brk) pl.v *= 1 - .3 * dt;
  pl.v = clamp(pl.v, -3, top);
  if (Math.abs(pl.v) < .03 && !inp.thr) pl.v = 0;
  const sr = G.auto ? 10 : 6;
  pl.steer += (inp.st - pl.steer) * Math.min(1, dt * sr);
  const spd = Math.abs(pl.v);
  const steerK = vs.kind === 'four' ? Math.min(1, spd / 4) * (1 / (1 + spd * .03)) : Math.min(1, spd / 3) * (1 / (1 + spd * .02));
  pl.h = wrapA(pl.h + pl.steer * vs.steer * dt * steerK * Math.sign(pl.v || 1));
  const nx = pl.x + Math.cos(pl.h) * pl.v * dt, nz = pl.z + Math.sin(pl.h) * pl.v * dt;
  if (walkable(nx, nz)) { pl.x = nx; pl.z = nz; } else if (walkable(nx, pl.z)) { pl.x = nx; pl.v *= .96; } else if (walkable(pl.x, nz)) { pl.z = nz; pl.v *= .96; } else { if (spd > 6) crash(.4, 'wall'); pl.v *= .3; }
  pl.odo += spd * dt;
  const leanT = vs.kind === 'two' ? -pl.steer * Math.min(spd / 9, 1) * .38 : -pl.steer * Math.min(spd / 12, 1) * .04;
  pl.lean += (leanT - pl.lean) * Math.min(1, dt * 5);
  // traffic collisions: impulse-based, both bodies react
  pl.crashCd -= dt;
  const myL = vs.kind === 'four' ? (G.veh === 'truck' ? 4.7 : 2.55) : 1.0, myW = vs.kind === 'four' ? (G.veh === 'truck' ? 1.3 : 1.1) : .38;
  const myM = { cycle: 95, scooter: 190, moto: 260, van: 2400, truck: 12000 }[G.veh] || 300;
  for (const c of cars) {
    const [cx, cz, ch] = carPos(c); if (Math.abs(cx - pl.x) > 14 || Math.abs(cz - pl.z) > 14) continue;
    const hit = obbHit(pl.x, pl.z, pl.h, myL * .5, myW, cx, cz, ch, c.L / 2, c.Wd / 2); if (!hit) continue;
    pl.x += hit[0]; pl.z += hit[1];
    const n = hit[2]; // points from car toward player
    const pvx = Math.cos(pl.h) * pl.v, pvz = Math.sin(pl.h) * pl.v;
    const cvx = c.wreck ? c.wvx : Math.cos(ch) * c.v, cvz = c.wreck ? c.wvz : Math.sin(ch) * c.v;
    const closing = (pvx - cvx) * -n[0] + (pvz - cvz) * -n[1];
    if (closing < 1.2) { pl.v *= .85; continue; }
    const mc = MASS[c.type] || 1400, J = 1.25 * closing / (1 / myM + 1 / mc);
    // car: linear + angular impulse from an off-centre hit
    const rx = pl.x - cx, rz = pl.z - cz; const torque = (rx * -n[1] - rz * -n[0]) * J / (mc * (c.L * c.L + c.Wd * c.Wd) / 12);
    if (J / mc > .6 || c.wreck) knock(c, -n[0] * J / mc, -n[1] * J / mc, torque * 1.4); else c.v = Math.max(0, c.v - J / mc);
    // player
    const nvx = pvx + n[0] * J / myM, nvz = pvz + n[1] * J / myM;
    pl.v = clamp(nvx * Math.cos(pl.h) + nvz * Math.sin(pl.h), -6, pl.v);
    const k = Math.min(1, closing / (vs.kind === 'four' ? 18 : 12));
    if (pl.crashCd < 0) { crash(k, 'car', cx, cz); crashFx((pl.x + cx) / 2, (pl.z + cz) / 2, k); if (vs.kind === 'two' && k > .5) fallOff(Math.atan2(nvz, nvx), Math.hypot(nvx, nvz)); }
  }
  pl.hurt = Math.max(0, pl.hurt - dt * 1.5); pl.shake = Math.max(0, pl.shake - dt * 3);
  // particles
  if (spd > 4 && vs.kind !== 'plane') {
    if (W.wet > .3 && rnd() < spd * dt * 2) emitSpray();
    if (pl.boosting > .3 && rnd() < dt * 40) emit(pl.x - Math.cos(pl.h) * 1.2, .6, pl.z - Math.sin(pl.h) * 1.2, [(rnd() - .5) * 1.5, 1 + rnd(), (rnd() - .5) * 1.5], .25, [1.5, .8, 2.4, 1], .4, 1);
  }
  if ((G.dmg[G.veh] || 0) > 60 && rnd() < dt * 12) emit(pl.x + Math.cos(pl.h) * (vs.kind === 'four' ? 2 : .4), 1, pl.z + Math.sin(pl.h) * (vs.kind === 'four' ? 2 : .4), [(rnd() - .5) * .5, 1.2, (rnd() - .5) * .5], .3, [.2, .2, .22, .4], 1.8, 0, .7);
  if (G.veh !== 'cycle' && spd < 3 && inp.thr && rnd() < dt * 8) emit(pl.x - Math.cos(pl.h) * .9, .4, pl.z - Math.sin(pl.h) * .9, [-Math.cos(pl.h), .6, -Math.sin(pl.h)], .3, [.5, .5, .52, .35], 1.2, 0, .6);
}
function fallOff(dir, sp) {
  if (pl.fallen > 0) return;
  pl.fallen = 2.8; pl.fallDir = dir; pl.fallV = Math.max(sp, 3); pl.fallSide = rnd() < .5 ? -1 : 1; pl.v = 0;
  toast('WIPEOUT!<small>Order damaged · bike needs repair</small>');
  if (G.order) G.order.fresh = Math.max(0, G.order.fresh - 25);
}
function updFallen(dt) {
  pl.fallen -= dt; const k = Math.max(0, pl.fallV);
  const nx = pl.x + Math.cos(pl.fallDir) * k * dt, nz = pl.z + Math.sin(pl.fallDir) * k * dt; if (walkable(nx, nz)) { pl.x = nx; pl.z = nz; }
  pl.fallV = Math.max(0, pl.fallV - 9 * dt); pl.lean = lerp(pl.lean, 1.35 * pl.fallSide, Math.min(1, dt * 8)); pl.h += pl.fallV * .05 * dt * pl.fallSide;
  if (pl.fallV > 1 && rnd() < dt * 40) emit(pl.x, .1, pl.z, [(rnd() - .5) * 3, rnd() * 2, (rnd() - .5) * 3], .05, [3, 2, .7, 1], .3, 1, 0, 9);
  G.camTP = Math.min(1, G.camTP + dt * 3);
  if (pl.fallen <= 0) { pl.fallen = 0; pl.lean = 0; pl.v = 0; G.camTP = G.camTPgoal; toast('BACK ON THE BIKE'); }
}
function crash(k, what, cx, cz) {
  pl.crashCd = .8; pl.hurt = Math.max(pl.hurt, k); pl.shake = Math.max(pl.shake, k);
  Audio2.crash(k);
  if (G.order) G.order.fresh = Math.max(0, G.order.fresh - k * (G.order.fragile ? 45 : 18));
  for (let i = 0; i < 18 * k + 4; i++) emit(pl.x + Math.cos(pl.h), .8, pl.z + Math.sin(pl.h), [(rnd() - .5) * 8, rnd() * 5, (rnd() - .5) * 8], .08, [3, 2, .8, 1], .5 + rnd() * .3, 1, 0, 1);
  G.stats.crashes++;
  G.dmg[G.veh] = Math.min(100, (G.dmg[G.veh] || 0) + k * (VEH(G.veh).kind === 'four' ? 14 : 22));
  if (navigator.vibrate) try { navigator.vibrate(40 + k * 120); } catch (e) { }
}

// ---------------- plane / flight ----------------
const FL = { route: [], hoop: 0, dest: null, t: 0, landing: 0, from: null, to: null, cargo: null, score: 0 };
function startFlight(toCity, cargo) {
  G.mode = 'flight'; G.prevVeh = G.veh === 'plane' ? (G.prevVeh || 'scooter') : G.veh; G.veh = 'plane';
  FL.from = CITY.def; FL.to = toCity; FL.cargo = cargo; FL.t = 0; FL.landing = 0; FL.hoop = 0; FL.score = 0;
  const dist = 5200 + Math.min(4000, geoDist(CITY.def, toCity) * .25);
  const rng = mulberry(CITY.def.seed * 13 + toCity.seed);
  FL.route = []; let x = 0, z = 0, h = 0, y = 160;
  for (let d = 700; d < dist; d += 650) { h += (rng() - .5) * .7; x += Math.cos(h) * 650; z += Math.sin(h) * 650; y = clamp(y + (rng() - .5) * 140, 90, 420); FL.route.push([x, y, z]); }
  FL.dest = [x + Math.cos(h) * 900, 0, z + Math.sin(h) * 900]; FL.destH = h;
  Object.assign(pl, { x: -300, z: 0, y: 2, h: 0, v: 40, pitch: 0, roll: 0, vy: 0, steer: 0 });
  G.state = 'flight'; FL.takeoff = 1;
  UI.flightStart();
}
function geoDist(a, b) { const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLon = (b.lon - a.lon) * Math.PI / 180; const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
function updFlight(dt) {
  FL.t += dt;
  const inp = G.auto ? flightAuto() : readInput();
  const vs = vehStats();
  if (FL.takeoff) { // auto take-off roll and climb
    pl.v = Math.min(vs.top, pl.v + dt * 10); pl.y += dt * Math.max(0, pl.v - 45) * .9; pl.pitch = lerp(pl.pitch, .18, dt * 2);
    if (pl.y > 60) FL.takeoff = 0;
  } else if (FL.landing) {
    FL.landing += dt;
    const d = FL.dest; const dx = d[0] - pl.x, dz = d[2] - pl.z; const des = Math.atan2(dz, dx);
    pl.h = wrapA(pl.h + clamp(wrapA(des - pl.h), -1, 1) * dt * .8);
    pl.y = Math.max(2, pl.y - dt * Math.max(8, pl.y * .35)); pl.v = Math.max(28, pl.v - dt * 8); pl.pitch = lerp(pl.pitch, -.05, dt); pl.roll = lerp(pl.roll, 0, dt * 2);
    if (FL.landing > 6.5) finishFlight();
  } else {
    pl.roll = lerp(pl.roll, -inp.st * .75, dt * 2.2);
    pl.h = wrapA(pl.h - pl.roll * .55 * dt);
    const pt = (inp.thr ? .35 : 0) - (inp.brk ? .35 : 0);
    pl.pitch = lerp(pl.pitch, pt, dt * 1.8);
    const bst = inp.boost && pl.boost > .02;
    pl.boosting = lerp(pl.boosting, bst ? 1 : 0, dt * 4); pl.boost = clamp(pl.boost + (bst ? -dt * .2 : dt * .06), 0, 1);
    pl.v = lerp(pl.v, vs.top * (1 + .5 * pl.boosting), dt * .6);
    pl.y = clamp(pl.y + Math.sin(pl.pitch) * pl.v * dt, 25, 900);
    // hoops
    const hp = FL.route[FL.hoop];
    if (hp) {
      const d = Math.hypot(hp[0] - pl.x, hp[1] - pl.y, hp[2] - pl.z);
      const ahead = (hp[0] - pl.x) * Math.cos(pl.h) + (hp[2] - pl.z) * Math.sin(pl.h);
      if (d < 34) { FL.hoop++; FL.score++; Audio2.ding(1.5); toast('RING ' + FL.score + '/' + FL.route.length + '<small>+' + 25 + ' XP</small>'); G.xpGain(25); }
      else if (ahead < -60) FL.hoop++;
    }
    const dd = Math.hypot(FL.dest[0] - pl.x, FL.dest[2] - pl.z);
    if (FL.hoop >= FL.route.length && dd < 1400) { FL.landing = .01; toast('APPROACH<small>Auto-landing at ' + FL.to.name + '</small>'); }
  }
  pl.x += Math.cos(pl.h) * Math.cos(pl.pitch) * pl.v * dt; pl.z += Math.sin(pl.h) * Math.cos(pl.pitch) * pl.v * dt;
  if (rnd() < dt * 20) emit(pl.x - Math.cos(pl.h) * 12, pl.y + .5, pl.z - Math.sin(pl.h) * 12, [0, 0, 0], .8, [1, 1, 1, .25], 2.5, 0, 2);
}
function flightAuto() {
  const hp = FL.route[FL.hoop] || FL.dest; const des = Math.atan2(hp[2] - pl.z, hp[0] - pl.x);
  const err = wrapA(des - pl.h); const dy = (hp[1] || 120) - pl.y;
  return { st: clamp(err * 1.5, -1, 1), thr: dy > 10 ? 1 : 0, brk: dy < -10 ? 1 : 0, boost: 0 };
}
function finishFlight() {
  const to = FL.to, cargo = FL.cargo;
  G.mode = 'city'; G.veh = G.prevVeh || 'scooter';
  loadCity(to.id);
  if (cargo) completeAirCargo(cargo, FL.score);
  else toast('WELCOME TO ' + to.name.toUpperCase() + '<small>' + to.country + '</small>');
}

// ---------------- particles ----------------
const PMAX = 900;
const P = { n: 0, pos: new Float32Array(PMAX * 3), vel: new Float32Array(PMAX * 3), life: new Float32Array(PMAX), max: new Float32Array(PMAX), size: new Float32Array(PMAX), col: new Float32Array(PMAX * 4), add: new Uint8Array(PMAX), grow: new Float32Array(PMAX), grav: new Float32Array(PMAX), sq: new Uint8Array(PMAX) };
function emit(x, y, z, v, size, col, life, additive, grow = 0, grav = 0, square = 0) {
  if (P.n >= PMAX) return; const i = P.n++;
  P.pos.set([x, y, z], i * 3); P.vel.set(v, i * 3); P.life[i] = life; P.max[i] = life; P.size[i] = size; P.col.set(col, i * 4); P.add[i] = additive; P.grow[i] = grow; P.grav[i] = grav; P.sq[i] = square;
}
function emitSpray() {
  const b = -1.1; emit(pl.x + Math.cos(pl.h) * b + (rnd() - .5) * .3, .15, pl.z + Math.sin(pl.h) * b + (rnd() - .5) * .3, [-Math.cos(pl.h) * 2 + (rnd() - .5) * 2, 1.5 + rnd() * 1.5, -Math.sin(pl.h) * 2 + (rnd() - .5) * 2], .12, [.6, .65, .7, .35], .5, 0, .5, 9);
}
function confetti(x, y, z) {
  const cols = [[2, .4, .3, 1], [.4, 1.6, .5, 1], [.4, .7, 2, 1], [2, 1.6, .3, 1], [1.6, .4, 1.6, 1]];
  for (let i = 0; i < 70; i++) emit(x, y, z, [(rnd() - .5) * 7, 4 + rnd() * 6, (rnd() - .5) * 7], .12, cols[i % 5], 1.6 + rnd(), 0, 0, 7, 1);
}
function updParticles(dt) {
  let j = 0;
  for (let i = 0; i < P.n; i++) {
    P.life[i] -= dt; if (P.life[i] <= 0) continue;
    if (i !== j) {
      for (let k = 0; k < 3; k++) { P.pos[j * 3 + k] = P.pos[i * 3 + k]; P.vel[j * 3 + k] = P.vel[i * 3 + k]; }
      for (let k = 0; k < 4; k++) P.col[j * 4 + k] = P.col[i * 4 + k];
      P.life[j] = P.life[i]; P.max[j] = P.max[i]; P.size[j] = P.size[i]; P.add[j] = P.add[i]; P.grow[j] = P.grow[i]; P.grav[j] = P.grav[i]; P.sq[j] = P.sq[i];
    }
    P.vel[j * 3 + 1] -= P.grav[j] * dt;
    for (let k = 0; k < 3; k++) P.pos[j * 3 + k] += P.vel[j * 3 + k] * dt;
    if (P.pos[j * 3 + 1] < .05 && P.grav[j] > 0) { P.pos[j * 3 + 1] = .05; P.vel[j * 3] *= .5; P.vel[j * 3 + 2] *= .5; P.vel[j * 3 + 1] *= -.2; }
    P.size[j] += P.grow[j] * dt;
    j++;
  }
  P.n = j;
}

// ---------------- route planning on the road grid ----------------
function plan(px, pz, tx, tz) {
  const onX = Math.abs(pz - Math.round(pz / S) * S) < Math.abs(px - Math.round(px / S) * S); const tOnX = Math.abs(tz - Math.round(tz / S) * S) < .5;
  const zl = clamp(Math.round(pz / S) * S, 0, EXT), xl = clamp(Math.round(px / S) * S, 0, EXT), cl = v => clamp(v, 0, EXT); let w = [];
  // from the airport apron, first drive onto the edge road
  const pre = [];
  if (pz < -6) { pre.push([px, -1]); pz = 0; }
  if (onX && tOnX) { if (Math.abs(zl - tz) < 1) w = [[tx, tz]]; else { const xi = cl(tx > px ? Math.ceil(px / S) * S : Math.floor(px / S) * S); w = [[xi, zl], [xi, tz], [tx, tz]]; } }
  else if (!onX && tOnX) w = [[xl, tz], [tx, tz]];
  else if (onX && !tOnX) w = [[tx, zl], [tx, tz]];
  else { if (Math.abs(xl - tx) < 1) w = [[tx, tz]]; else { const zi = cl(tz > pz ? Math.ceil(pz / S) * S : Math.floor(pz / S) * S); w = [[xl, zi], [tx, zi], [tx, tz]]; } }
  if (tz < -6) { // target on the apron
    const xe = clamp(Math.round(px / S) * S, 0, EXT);
    w = [[xe, zl], [xe, 0], [tx, 0], [tx, tz]];
  }
  const pts = [[px, pz], ...w], out = [...pre]; const left = d => [d[1], -d[0]]; const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let k = 1; k < pts.length; k++) {
    const di = left(dir(pts[k - 1], pts[k])); let o = [di[0] * 2.5, di[1] * 2.5]; if (k < pts.length - 1) { const dd = left(dir(pts[k], pts[k + 1])); o = [o[0] + dd[0] * 2.5, o[1] + dd[1] * 2.5]; }
    out.push([pts[k][0] + o[0], pts[k][1] + o[1]]);
  }
  return out;
}
