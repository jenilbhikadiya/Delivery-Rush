"use strict";
// ============================================================================
// Delivery Rush — rider guidance: first-delivery coach, turn-by-turn arrow,
// slide steering, delivery receipt, order cancelling, vibration, help panel.
// ============================================================================
const TOUCH_UI = IS_MOBILE || navigator.maxTouchPoints > 0;
const CAN_BUZZ = typeof navigator.vibrate === 'function' && !IS_IOS;
function buzz(ms) { if (CAN_BUZZ && G.settings.haptic !== 0) try { navigator.vibrate(ms); } catch (e) { } }

// ---------------- turn-by-turn ----------------
// What the player should do next: { a: arrow angle (0 = ahead, + = right), txt }
function nextTurn() {
  if (G.mode === 'flight') {
    if (FL.landing || FL.takeoff) return null;
    const p = FL.route[FL.hoop] || FL.dest, ring = !!FL.route[FL.hoop], dy = p[1] - pl.y;
    return { a: wrapA(Math.atan2(p[2] - pl.z, p[0] - pl.x) - pl.h), txt: (ring ? 'Ring ' : 'Runway ') + Math.round(Math.hypot(p[0] - pl.x, p[2] - pl.z) / 10) * 10 + ' m' + (ring && dy > 25 ? ' · climb' : ring && dy < -25 ? ' · descend' : '') };
  }
  if (!G.target || (G.state !== 'pickup' && G.state !== 'deliver')) return null;
  const left = Math.max(1, Math.round(distLeft()));
  if (FOOT.on) { // walkers can cut corners, so point straight at the door
    const d = Math.hypot(G.target[0] - pl.x, G.target[1] - pl.z);
    return { a: wrapA(Math.atan2(G.target[1] - pl.z, G.target[0] - pl.x) - FOOT.camYaw), txt: Math.round(d) + ' m' };
  }
  const pts = [[pl.x, pl.z]]; // drop tiny kinks left by the lane offsets
  for (let k = G.wp; k < G.route.length; k++) { const p = G.route[k], q = pts[pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 7 || k === G.route.length - 1) pts.push(p); }
  if (pts.length < 2 || left < 14) return { a: 0, txt: left < 14 ? 'Stop here' : left + ' m' };
  const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  const first = wrapA(ang(pts[0], pts[1]) - pl.h);
  if (Math.abs(first) > 2.3) return { a: Math.PI, txt: 'Turn around' };
  if (Math.abs(first) > .8) return { a: first > 0 ? Math.PI / 2 : -Math.PI / 2, txt: first > 0 ? 'Turn right' : 'Turn left' };
  let run = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    run += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    const t = wrapA(ang(pts[k], pts[k + 1]) - ang(pts[k - 1], pts[k]));
    if (Math.abs(t) > .6) return { a: run < 60 ? (t > 0 ? Math.PI / 2 : -Math.PI / 2) : 0, txt: run < 60 ? (t > 0 ? 'Right in ' : 'Left in ') + Math.max(5, Math.round(run / 5) * 5) + ' m' : 'Straight ' + Math.round(run / 10) * 10 + ' m' };
  }
  return { a: 0, txt: 'Straight ' + left + ' m' };
}

// ---------------- first-delivery coach ----------------
// G.tut: 0 new player … 5 finished (saved with the career)
const COACH = {
  shown: '',
  text() {
    if (DEMO || G.tut >= 5 || G.mode !== 'city' || UI.intro) return '';
    const st = G.state, near = G.target ? Math.hypot(G.target[0] - pl.x, G.target[1] - pl.z) : 1e9, slide = G.settings.steer === 'slide';
    if (FOOT.on) return st === 'pickup' || st === 'deliver' ? 'Walk with the joystick, or go back to your scooter and tap <b>RIDE</b>.' : '';
    if (st === 'offer') return TOUCH_UI ? 'Your first order! Tap <b>ACCEPT</b>.' : 'Your first order! Press <b>Enter</b> or click ACCEPT.';
    if (st === 'pickup' && near < 45) return 'Brake and stop inside the <b>glowing ring</b> to collect the food.';
    if (st === 'pickup') return TOUCH_UI ? `Hold <b>GAS</b> and steer with ${slide ? 'the slider' : '<b>◀ ▶</b>'}. Follow the arrow at the top and the blue line on the map.` : 'Ride with <b>W A S D</b> or the arrow keys. Follow the arrow at the top and the blue line on the map.';
    if (st === 'deliver' && near < 45) return 'Stop in the <b>green ring</b> to hand over the order.';
    if (st === 'deliver') return 'Now deliver it. <b>Fast and crash-free</b> rides earn five stars and bigger tips.';
    return '';
  },
  delivered() { if (G.tut < 5) { G.tut = 5; toastLater('YOU GOT IT!<small>Spend your earnings in the Garage: tap ☰ any time</small>', () => Audio2.ding(1.2)); } },
  skip() { G.tut = 5; save(); },
  update() {
    const t = this.text(); if (t === this.shown) return; this.shown = t;
    if (t) $('coachT').innerHTML = t; $('coach').classList.toggle('show', !!t); $('accept').classList.toggle('pulse', !!t && G.state === 'offer');
    $('coach').classList.toggle('up', G.state === 'offer');
  }
};

// ---------------- delivery receipt ----------------
const RECEIPT = {
  until: 0, on: false,
  show(o) { // { stars, xp, total, lines: [[label, amount]] }
    $('rcStars').textContent = '★'.repeat(o.stars) + '☆'.repeat(5 - o.stars);
    $('rcTotal').textContent = '+' + money(o.total); $('rcXp').textContent = '+' + fmt(o.xp) + ' XP';
    $('rcLines').innerHTML = o.lines.filter(l => l[1]).map(l => `<div><span>${l[0]}</span><b>${money(l[1])}</b></div>`).join('');
    $('rcNote').textContent = o.note || ''; this.until = G.t + 4.2; this.set(true);
  },
  set(v) { if (this.on !== v) { this.on = v; $('receipt').classList.toggle('show', v); } },
  update() { if (this.on && (G.t > this.until || G.state === 'offer' || G.mode !== 'city')) this.set(false); }
};

// ---------------- close calls ----------------
// Squeezing past moving traffic at speed pays a little XP; chaining them within a few seconds pays more.
function closeCall() {
  G.close = G.t - (G.closeT || -99) < 7 ? Math.min(5, (G.close || 0) + 1) : 1; G.closeT = G.t;
  bumpContract('close'); const xp = 5 * G.close; G.xpGain(xp); G.stats.close = (G.stats.close || 0) + 1; Audio2.ding(1 + G.close * .12); buzz(15);
  const tip = styleTip(.03); showPop('Close call' + (G.close > 1 ? ' ×' + G.close : '') + '  +' + (tip ? money(tip) + ' tip' : xp + ' XP'));
}

// ---------------- cancel an order ----------------
const canCancel = () => G.mode === 'city' && !!G.order && (G.state === 'pickup' || G.state === 'deliver');
function cancelOrder() {
  if (!canCancel()) return;
  G.order = null; G.target = null; G.route = []; G.state = 'idle'; G.nextOffer = G.t + 3;
  G.streak = 0; G.ratingSum += 2; G.ratingN++; save();
  toast('ORDER CANCELLED<small>Your rating took a small hit</small>');
}

// ---------------- slide steering ----------------
function bindSlide() {
  const s = $('slide'), k = $('slideK'); let id = null, x0 = 0;
  const mv = e => { const w = s.getBoundingClientRect().width * .36, d = clamp((e.clientX - x0) / w, -1, 1); touch.steer = Math.sign(d) * Math.pow(Math.abs(d), 1.25); k.style.transform = `translateX(${(d * w).toFixed(1)}px)`; };
  s.addEventListener('pointerdown', e => { e.preventDefault(); if (id !== null) return; try { s.setPointerCapture(e.pointerId); } catch (_) { } id = e.pointerId; Audio2.unlock(); const r = s.getBoundingClientRect(); x0 = r.left + r.width / 2; mv(e); });
  s.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const up = e => { if (e && e.pointerId !== id) return; id = null; touch.steer = null; k.style.transform = ''; };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) s.addEventListener(n, up);
  addEventListener('blur', () => up());
}

// ---------------- per-frame HUD pieces ----------------
let _navKey = '';
function guideHud() {
  const n = nextTurn(), key = n ? n.txt + n.a.toFixed(1) : '';
  if (key !== _navKey) { _navKey = key; $('nav').style.display = n ? 'inline-flex' : 'none'; if (n) { $('navT').textContent = n.txt; $('navA').style.transform = `rotate(${(n.a * 180 / Math.PI).toFixed(0)}deg)`; $('nav').classList.toggle('warn', n.txt === 'Turn around'); } }
  COACH.update(); RECEIPT.update();
}

// ---------------- help ----------------
function helpHtml() {
  const row = (t, d) => `<div class="item"><div><b>${t}</b><small>${d}</small></div></div>`;
  return '<div class="sect">The job</div>'
    + row('1. Accept an order', 'The card shows the pay, the distance and the weight. Skipping costs nothing.')
    + row('2. Pick it up', 'Follow the arrow and the blue line, then stop inside the orange ring.')
    + row('3. Deliver it', 'Stop inside the green ring before the timer runs out. Late orders pay 60%.')
    + row('Two-stop orders', 'From rank 3 some orders have two customers. Deliver to both; time you save at the first stop counts for the second.')
    + '<div class="sect">Earn more</div>'
    + row('Five stars in a row', 'From the third perfect delivery, each one adds a streak bonus of up to 50%.')
    + row('Ride clean', 'Crashes spoil the food, cost stars and damage your vehicle. Repair it in the Garage.')
    + row('Style tips', 'With an order on board, close calls with moving traffic, speed pads and every 150 m of clean riding add to your tip. A crash drops half of it.')
    + row('Rush hour', 'Every few minutes new orders pay 50% more for two minutes.')
    + row('City medals', 'Deliver 10, 50, 150 and 400 orders in a city for a medal, a cash prize and 3% more pay there for good.')
    + row('Rain, night and doorstep', 'Rain pays +20%, night pays +15%, and walking to the door pays +12%.')
    + '<div class="sect">Controls</div>'
    + (TOUCH_UI ? row('Touch', 'GAS, BRAKE (hold to reverse) and steering. ⚡ boosts. ◉ changes the camera. Settings has slide steering.') : '')
    + row('Keyboard', 'W A S D or arrows to ride, Shift to boost, Space to accept, X to skip, C camera, H horn, F hop on or off, Esc pause.')
    + row('On foot', 'Slow down and tap HOP OFF. Walk up to any parked scooter, cycle or car to ride it.')
    + '<div class="sect"></div><button id="replayTut" class="wide">Replay the first-ride guide</button>';
}
function bindGuide() {
  bindSlide();
  $('coachX').onclick = () => COACH.skip();
  $('receipt').addEventListener('pointerdown', () => { RECEIPT.until = 0; });
}
