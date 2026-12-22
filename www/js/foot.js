"use strict";
// ============================================================================
// Delivery Rush — on-foot mode: the courier walks and runs around the city,
// walks up to any parked ride (their own vehicle, share scooters / cycles,
// share cars parked at the kerb), hops on or climbs in, and hops off again.
// Parked rides are entries in PROPS.solids with a `ride` field.
// ============================================================================
const FOOT = {
  on: false, phase: '', t: 0, H: null, x: 0, z: 0, h: 0, v: 0, camYaw: 0, lookT: -9, down: 0,
  ent: null, near: null, own: null, tgt: null, hint: -9, skinW: null, side: 1,
  WALK: 3.4, RUN: 6.2,
};
const RENT_FEE = { cycle: 10, scooter: 25, moto: 60, car: 80 };
const RENT_NAME = { cycle: 'Share Cycle', scooter: 'Share Scooter', moto: 'Share Bike', car: 'Share Car' };
let RENT_MESH = null;
const rideKind = id => VEH(id).kind;
const rideFee = r => r.own || r.paid ? 0 : Math.round(RENT_FEE[r.id] * cityMult() / 5) * 5;
const rideName = r => r.own ? 'your ' + VEH(r.id).name : RENT_NAME[r.id] || VEH(r.id).name;
const curVehMesh = () => pl.rideMesh || PLAYER_MESH[G.veh];
const footShowVeh = () => !FOOT.on || FOOT.phase === 'mount' || FOOT.phase === 'dismount';
const footActive = () => FOOT.on && (FOOT.phase === 'walk' || FOOT.phase === 'approach');

// walkable on foot: roads, the pavement ring around each block, and parks
function footOk(x, z) {
  if (walkable(x, z)) return true;
  const b = blockAt(x, z); if (!b) return false; if (b.park) return true;
  return Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z) < 2.85;
}
function insideBuilding(x, z) { const b = blockAt(x, z); return !!b && !b.park && Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z) > 3.1; }

// ---------------- parked rides ----------------
function spawnRides() {
  if (!RENT_MESH) {
    const p = hex('#12b5a6'), j = hex('#12b5a6');
    RENT_MESH = { cycle: twoWheelerMesh('cycle', p, j), scooter: twoWheelerMesh('scooter', p, j), moto: twoWheelerMesh('moto', hex('#0f8f84'), j) };
  }
  const rng = mulberry(CITY.def.seed * 17 + 3);
  // kerbside parked cars become share cars
  for (const o of PROPS.solids) if (o.type === 'car') o.ride = { id: 'car', own: false, paid: false };
  // share scooters & cycles on the pavement outside every restaurant, plus a few around town
  const spots = CITY.rests.map(r => r.target).concat(Array.from({ length: N * 2 }, () => pick(CITY.spots)));
  spots.forEach((t, i) => {
    const n = spotNormal(t), along = [n[1], -n[0]], off = (i % 2 ? -1 : 1) * (4.5 + rng() * 3);
    const x = t[0] + n[0] * 6.65 + along[0] * off, z = t[1] + n[1] * 6.65 + along[1] * off;
    if (PROPS.solids.some(o => Math.hypot(o.x - x, o.z - z) < 2.5)) return;
    const r = rng(), id = i < CITY.rests.length ? (r < .65 ? 'scooter' : 'cycle') : (r < .45 ? 'scooter' : r < .8 ? 'cycle' : 'moto');
    PROPS.solids.push({ type: 'ride', x, z, y: .1, h: Math.atan2(along[1], along[0]) + (rng() < .5 ? Math.PI : 0), hl: .95, hw: .38, m: RENT_MESH[id], ride: { id, own: false, paid: false } });
  });
  // a share scooter and a share car waiting by the airport, where every career starts
  const ax = Math.round(EXT / 2 / S) * S;
  PROPS.solids.push({ type: 'ride', x: ax - 2.5, z: -24, y: 0, h: -Math.PI / 2, hl: .95, hw: .38, m: RENT_MESH.scooter, ride: { id: 'scooter', own: false, paid: false } });
  const cm = TRAFFIC_MESHES.taxi; PROPS.solids.push({ type: 'car', x: ax + 9, z: -26, y: 0, h: -Math.PI / 2, hl: LEN.taxi / 2, hw: WID.taxi / 2, m: cm[0], ride: { id: 'car', own: false, paid: false } });
}
function footReset() {
  FOOT.on = false; FOOT.phase = ''; FOOT.ent = null; FOOT.own = null; FOOT.near = null; FOOT.down = 0;
  pl.rental = false; pl.rideMesh = null;
  if (G.veh !== 'plane' && G.myVeh && VEH(G.veh).rental) G.veh = G.myVeh;
}

// ---------------- enter / exit ----------------
function footButton() { // what the Enter/Exit button would do right now
  if (DEMO || G.mode !== 'city' || UI.paused || G.state === 'boarding' || G.state === 'picking' || G.state === 'dropping') return null;
  if (!FOOT.on) { if (pl.fallen > 0 || Math.abs(pl.v) > 4.5 || VEH(G.veh).kind === 'plane') return null; return { act: 'exit', label: VEH(G.veh).kind === 'four' ? 'GET OUT' : 'HOP OFF' }; }
  if (FOOT.phase !== 'walk' || FOOT.down > 0 || !FOOT.near) return null;
  const r = FOOT.near.ride, fee = rideFee(r);
  return { act: 'enter', label: (rideKind(r.id) === 'four' ? 'DRIVE' : 'RIDE') + (fee ? ' ₹' + fee : '') };
}
function footAction() {
  const b = footButton(); if (!b) return;
  Audio2.unlock(); Audio2.click();
  if (b.act === 'exit') startDismount(); else tryEnter(FOOT.near);
}
function sidePoint(x, z, h, kind, id) {
  const d = kind === 'four' ? (id === 'truck' ? 1.85 : 1.55) : .78, f = kind === 'four' ? (id === 'truck' ? 2.4 : .25) : -.05;
  for (const s of [1, -1]) {
    const px = x + Math.cos(h) * f - Math.sin(h) * d * s, pz = z + Math.sin(h) * f + Math.cos(h) * d * s;
    if (footOk(px, pz)) return [px, pz, s];
  }
  return [x - Math.sin(h) * d, z + Math.cos(h) * d, 1];
}
// air cargo is loaded straight into the plane, so any vehicle can ride to the airport for it
const tooHeavyFor = v => !!G.order && G.order.type !== 'air' && G.order.kg > v.maxKg;
function tryEnter(o) {
  const r = o.ride, v = VEH(r.id), fee = rideFee(r);
  if (tooHeavyFor(v)) { toast('TOO HEAVY<small>This order needs something bigger than a ' + v.name + '</small>'); return; }
  if (fee && G.cash < fee) { toast('NOT ENOUGH CASH<small>' + rideName(r) + ' costs ' + money(fee) + '</small>'); return; }
  const sp = sidePoint(o.x, o.z, o.h, v.kind, r.id);
  FOOT.ent = o; FOOT.tgt = sp; FOOT.side = sp[2]; FOOT.phase = 'approach'; FOOT.t = 0;
}
function startMount() {
  const o = FOOT.ent, r = o.ride, fee = rideFee(r);
  if (fee) { G.cash -= fee; r.paid = true; toast(rideName(r).toUpperCase() + '<small>Unlocked for ' + money(fee) + ' · yours for the rest of the day</small>'); }
  const i = PROPS.solids.indexOf(o); if (i >= 0) PROPS.solids.splice(i, 1);
  if (r.own) { FOOT.own = null; G.myVeh = r.id; }
  G.veh = r.id; pl.rental = !r.own; pl.rideMesh = o.m || null; pl.rideEnt = o;
  Object.assign(pl, { x: o.x, z: o.z, h: o.h, v: 0, steer: 0, lean: 0, y: 0, pitch: 0, roll: 0, fallen: 0, thr: 0, brk: 1 });
  if (pl.rental) G.dmg[G.veh] = G.dmg[G.veh] || 0;
  FOOT.phase = 'mount'; FOOT.t = 0; FOOT.h = o.h; FOOT.H.h = FOOT.H.hd = o.h;
  ev('mount');
}
function startDismount() {
  const v = VEH(G.veh), sp = sidePoint(pl.x, pl.z, pl.h, v.kind, G.veh);
  FOOT.on = true; FOOT.phase = 'dismount'; FOOT.t = 0; FOOT.tgt = sp; FOOT.side = sp[2];
  if (!FOOT.H || FOOT.H.M !== HUM.rider) FOOT.H = newHuman(HUM.rider, sp[0], sp[1], pl.h, 1);
  FOOT.x = sp[0]; FOOT.z = sp[1]; FOOT.h = pl.h; FOOT.v = 0; FOOT.camYaw = pl.h; FOOT.down = 0;
  Object.assign(FOOT.H, { x: sp[0], z: sp[1], h: pl.h, hd: pl.h, low: '', g: '', mv: 0, fall: 0 });
  pl.v = 0;
  const L = v.kind === 'four' ? (G.veh === 'truck' ? [4.7, 1.3] : [2.55, 1.05]) : [.95, .38];
  const prev = pl.rideEnt && pl.rideEnt.ride.id === G.veh ? pl.rideEnt : null;
  FOOT.ent = { type: v.kind === 'four' && pl.rideMesh ? 'car' : 'ride', x: pl.x, z: pl.z, y: 0, h: pl.h, hl: prev ? prev.hl : L[0], hw: prev ? prev.hw : L[1], m: pl.rideMesh, ride: { id: G.veh, own: !pl.rental, paid: true } };
  ev('dismount');
}
function finishDismount() {
  const o = FOOT.ent; PROPS.solids.push(o); if (o.ride.own) FOOT.own = o;
  FOOT.phase = 'walk'; FOOT.ent = null;
  if (!FOOT.tipped) { FOOT.tipped = 1; toast('ON FOOT<small>Walk up to any scooter, cycle or car to ride it</small>'); }
}

// ---------------- input ----------------
const JOY = { id: null, x: 0, y: 0 };
function footInput() {
  let x = ((keys.ArrowRight || keys.d || keys.D) ? 1 : 0) - ((keys.ArrowLeft || keys.a || keys.A) ? 1 : 0);
  let y = ((keys.ArrowUp || keys.w || keys.W) ? 1 : 0) - ((keys.ArrowDown || keys.s || keys.S) ? 1 : 0);
  let mag = Math.hypot(x, y), run = !!keys.Shift;
  if (JOY.id !== null) { x = JOY.x; y = -JOY.y; mag = Math.min(1, Math.hypot(x, y)); run = mag > .92; }
  else if (mag > 1) { x /= mag; y /= mag; mag = 1; }
  return { x, y, mag, run };
}
function bindFootControls() {
  const j = $('joy'), k = $('joyK'); if (!j) return;
  const mv = e => { const r = j.getBoundingClientRect(), R = r.width * .4; let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; } JOY.x = dx / R; JOY.y = dy / R; k.style.transform = `translate(${dx}px,${dy}px)`; };
  j.addEventListener('pointerdown', e => { e.preventDefault(); try { j.setPointerCapture(e.pointerId); } catch (_) { } JOY.id = e.pointerId; Audio2.unlock(); mv(e); });
  j.addEventListener('pointermove', e => { if (e.pointerId === JOY.id) mv(e); });
  const up = e => { if (e.pointerId !== JOY.id) return; JOY.id = null; JOY.x = JOY.y = 0; k.style.transform = ''; };
  j.addEventListener('pointerup', up); j.addEventListener('pointercancel', up); j.addEventListener('lostpointercapture', up);
  const be = $('bE'); be.addEventListener('pointerdown', e => { e.preventDefault(); footAction(); });
  // drag anywhere else on the screen to look around while on foot
  let look = null;
  cv.addEventListener('pointerdown', e => { if (FOOT.on) { look = { id: e.pointerId, x: e.clientX }; } });
  addEventListener('pointermove', e => { if (look && e.pointerId === look.id) { FOOT.camYaw = wrapA(FOOT.camYaw + (e.clientX - look.x) * .0075); look.x = e.clientX; FOOT.lookT = G.t; } });
  addEventListener('pointerup', e => { if (look && e.pointerId === look.id) look = null; });
  addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F' || e.key === 'e' || e.key === 'E') footAction(); });
}

// ---------------- update ----------------
function updFoot(dt) {
  const H = FOOT.H; if (!H) return;
  if (H.M !== HUM.rider) H.M = HUM.rider;
  G.camTP = 1; pl.thr = 0; pl.brk = 1; pl.boosting = Math.max(0, pl.boosting - dt * 4); pl.boost = Math.min(1, pl.boost + dt * .07);
  FOOT.t += dt;
  if (FOOT.phase === 'dismount' || FOOT.phase === 'mount') {
    const dur = VEH(G.veh).kind === 'four' ? .75 : .6;
    if (FOOT.t >= dur) { if (FOOT.phase === 'mount') { FOOT.on = false; FOOT.phase = ''; Audio2.click(); } else finishDismount(); }
    H.mv = 0; H.h = pl.h; return;
  }
  if (FOOT.down > 0) { // knocked over by a car
    FOOT.down -= dt; const k = Math.max(0, FOOT.down);
    const nx = FOOT.x + FOOT.kx * k * dt, nz = FOOT.z + FOOT.kz * k * dt; if (footOk(nx, nz)) { FOOT.x = nx; FOOT.z = nz; }
    H.low = FOOT.down > 1.3 ? 'down' : 'getup'; H.lt = 1.3 - FOOT.down; H.mv = 0; FOOT.v = 0;
    if (FOOT.down <= 0) { H.low = ''; H.fall = 0; }
    footSync(); return;
  }
  let mvx = 0, mvz = 0, tv = 0;
  const busy = G.state === 'picking' || G.state === 'dropping';
  if (FOOT.phase === 'approach') {
    const t = FOOT.tgt, dx = t[0] - FOOT.x, dz = t[1] - FOOT.z, d = Math.hypot(dx, dz);
    if (d < .2 || FOOT.t > 2.2 || !PROPS.solids.includes(FOOT.ent)) { if (PROPS.solids.includes(FOOT.ent)) { FOOT.x = t[0]; FOOT.z = t[1]; FOOT.v = 0; startMount(); return; } FOOT.phase = 'walk'; }
    else { mvx = dx / d; mvz = dz / d; tv = Math.min(3.2, d * 4 + .6); }
  } else if (!busy) {
    const inp = footInput();
    if (inp.mag > .08) {
      const fx = Math.cos(FOOT.camYaw), fz = Math.sin(FOOT.camYaw), rx = -fz, rz = fx;
      mvx = fx * inp.y + rx * inp.x; mvz = fz * inp.y + rz * inp.x; const l = Math.hypot(mvx, mvz); mvx /= l; mvz /= l;
      tv = inp.run ? FOOT.RUN : FOOT.WALK * Math.min(1, .35 + inp.mag);
    }
  }
  FOOT.v += clamp(tv - FOOT.v, -dt * 14, dt * 9);
  if (tv > 0) FOOT.h = wrapA(FOOT.h + clamp(wrapA(Math.atan2(mvz, mvx) - FOOT.h), -dt * 11, dt * 11));
  if (FOOT.v > .01) {
    const dx = Math.cos(FOOT.h) * FOOT.v * dt, dz = Math.sin(FOOT.h) * FOOT.v * dt;
    if (footOk(FOOT.x + dx, FOOT.z + dz)) { FOOT.x += dx; FOOT.z += dz; }
    else if (footOk(FOOT.x + dx, FOOT.z)) FOOT.x += dx; else if (footOk(FOOT.x, FOOT.z + dz)) FOOT.z += dz; else FOOT.v *= .5;
  }
  // bump into parked things, people and moving cars
  for (const o of PROPS.solids) { if (o === FOOT.ent && FOOT.phase === 'approach') continue; if (Math.abs(o.x - FOOT.x) > 6 || Math.abs(o.z - FOOT.z) > 6) continue; const p = solidHit(o, FOOT.x, FOOT.z, .3); if (p) { FOOT.x += p[0]; FOOT.z += p[1]; } }
  for (const p of peds) { const q = p.H, dx = FOOT.x - (q.x + q.ex), dz = FOOT.z - (q.z + q.ez), d = Math.hypot(dx, dz); if (d < .6 && d > 1e-3) { FOOT.x += dx / d * (.6 - d) * .7; FOOT.z += dz / d * (.6 - d) * .7; q.ex -= dx / d * (.6 - d) * .3; q.ez -= dz / d * (.6 - d) * .3; } }
  for (const c of cars) {
    const [cx, cz, ch] = carPos(c); if (Math.abs(cx - FOOT.x) > 9 || Math.abs(cz - FOOT.z) > 9) continue;
    const p = solidHit({ x: cx, z: cz, h: ch, hl: c.L / 2, hw: c.Wd / 2 }, FOOT.x, FOOT.z, .3); if (!p) continue;
    FOOT.x += p[0]; FOOT.z += p[1];
    const sp = c.wreck ? Math.hypot(c.wvx, c.wvz) : c.v;
    if (sp > 3 && FOOT.phase === 'walk') {
      const l = Math.hypot(p[0], p[1]) || 1; FOOT.kx = p[0] / l * sp * .5; FOOT.kz = p[1] / l * sp * .5; FOOT.down = 2.6; H.t = 0; H.fall = .3; FOOT.h = Math.atan2(-p[1], -p[0]);
      crash(Math.min(.6, sp / 14), 'ped'); toast('OUCH!<small>Look both ways before crossing</small>'); shout(FOOT.x, FOOT.z, 1);
    }
  }
  // nearest rideable vehicle
  FOOT.near = null; let bd = 3.3;
  if (FOOT.phase === 'walk') for (const o of PROPS.solids) {
    if (!o.ride) continue; const d = Math.hypot(o.x - FOOT.x, o.z - FOOT.z) - Math.min(o.hl, 1.6) * .6;
    if (d < bd) { bd = d; FOOT.near = o; }
  }
  // camera follows the walking direction unless the player is looking around
  if (FOOT.v > .6 && G.t - FOOT.lookT > 1.2) { const e = wrapA(FOOT.h - FOOT.camYaw); if (Math.abs(e) < 2.4) FOOT.camYaw = wrapA(FOOT.camYaw + e * Math.min(1, dt * 1.6)); }
  H.mv = FOOT.v; H.h = FOOT.h;
  footSync();
}
function footSync() { // the rest of the game tracks `pl`, so keep it on the walker
  pl.x = FOOT.x; pl.z = FOOT.z; pl.h = FOOT.h; pl.v = FOOT.v; pl.lean = 0; pl.steer = 0; pl.y = 0;
  FOOT.H.x = FOOT.x; FOOT.H.z = FOOT.z;
}
// runs after the rider has been posed: animate the walker and blend it with the rider while mounting
function footPost(dt) {
  const H = FOOT.H; if (!FOOT.on || !H) return;
  const busy = G.state === 'picking' || G.state === 'dropping';
  H.g = FOOT.phase === 'walk' && G.order && FOOT.down <= 0 ? (busy && G.state === 'dropping' ? 'give' : G.state === 'deliver' || G.state === 'dropping' ? 'hold' : '') : '';
  if (busy && HANDOFF.H) H.h = Math.atan2(HANDOFF.H.z - FOOT.z, HANDOFF.H.x - FOOT.x);
  const four = VEH(G.veh).kind === 'four';
  FOOT.drawW = true; FOOT.blend = 0;
  if (FOOT.phase === 'mount' || FOOT.phase === 'dismount') {
    const dur = four ? .75 : .6, k0 = clamp(FOOT.t / dur, 0, 1), k = FOOT.phase === 'mount' ? sstep(k0) : 1 - sstep(k0);
    const t = FOOT.tgt;
    if (four) { // climb in through the driver's door and sit down (or the reverse)
      const sx = pl.x - Math.sin(pl.h) * .38 * FOOT.side + Math.cos(pl.h) * (G.veh === 'truck' ? 2.4 : .1), sz = pl.z + Math.cos(pl.h) * .38 * FOOT.side + Math.sin(pl.h) * (G.veh === 'truck' ? 2.4 : .1);
      H.x = lerp(t[0], sx, k); H.z = lerp(t[1], sz, k); H.h = pl.h; H.hd = pl.h; H.low = k > .35 ? 'sit' : ''; H.mv = 0;
      animHuman(H, dt); FOOT.drawW = k < .82;
    } else { // swing onto the seat: blend the standing pose into the rider's pose
      H.x = t[0]; H.z = t[1]; H.h = H.hd = pl.h; H.low = ''; H.mv = 0; animHuman(H, dt);
      if (RIDER.on && RIDER.H) {
        const a = H.skin, b = RIDER.H.skin, hop = Math.sin(Math.PI * k) * .12;
        for (let i = 0; i < a.length; i++) b[i] = a[i] + (b[i] - a[i]) * k;
        for (let bn = 0; bn < HN; bn++) b[bn * 16 + 13] += hop;
        FOOT.drawW = false;
      }
    }
    return;
  }
  animHuman(H, dt);
}
// HUD bits: the Enter/Exit button and controls layout
let _footBtn = '';
function footHud() {
  const b = footButton(), lbl = b ? b.label : '';
  const be = $('bE'); if (_footBtn !== lbl) { _footBtn = lbl; be.textContent = lbl; be.classList.toggle('show', !!b); }
  document.body.classList.toggle('onfoot', FOOT.on && FOOT.phase !== 'mount');
  if (FOOT.on && FOOT.phase === 'walk' && FOOT.near && G.t - FOOT.hint > 1) { FOOT.hint = G.t; const r = FOOT.near.ride, f = rideFee(r); setT('dist', rideName(r) + (f ? ' · ' + money(f) + ' to unlock' : '') + ' · press RIDE'); }
}
function footMapPins(x, sc) {
  const o = FOOT.own; if (!o || !FOOT.on && !pl.rental) return;
  x.fillStyle = '#36c5ff'; x.beginPath(); x.arc(o.x, o.z, 6 / sc, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2 / sc; x.stroke();
}
function drawFoot(u) {
  if (!FOOT.on || !FOOT.H || !FOOT.drawW || G.mode !== 'city') return;
  const d = Math.hypot(FOOT.x - CAM.eye[0], FOOT.z - CAM.eye[2]);
  drawOneHuman(FOOT.H, u, d < 30 ? HUM.rider.hi : HUM.rider.lo);
}
function drawFootBag() {
  if (!FOOT.on || !FOOT.H || !FOOT.drawW || !G.order || !(G.state === 'deliver' || G.state === 'dropping')) return;
  if (G.state === 'dropping' && HANDOFF.H && Math.hypot(HANDOFF.H.x - FOOT.x, HANDOFF.H.z - FOOT.z) < 1.4 && G.dwell > 1.1) return;
  const h = FOOT.H.hand; mTRS(_BAGM, h[0], h[1] + .04, h[2], 0, -FOOT.H.hd + Math.PI / 2, 0); drawM(HUM.bag, _BAGM);
}
