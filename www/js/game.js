"use strict";
// ============================================================================
// Delivery Rush — career, orders, contracts, garage, world map, HUD, input,
// main loop and the ?demo=1 cinematic director.
// ============================================================================
const RANK_TITLES = [[1, 'Rookie'], [5, 'Rider'], [12, 'Courier'], [20, 'Pro Courier'], [30, 'Expert'], [45, 'Elite'], [60, 'Master'], [80, 'Grandmaster'], [100, 'Legend'], [150, 'Mythic'], [250, 'Immortal']];
const xpNeed = r => Math.round(60 + 22 * r + .9 * r * r);
const rankTitle = r => { let t = ''; for (const [k, n] of RANK_TITLES) if (r >= k) t = n; return t; };
const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: '+7% top speed' }, { id: 'accel', name: 'Acceleration', desc: '+10% acceleration' },
  { id: 'handling', name: 'Handling', desc: '+6% steering' }, { id: 'brakes', name: 'Brakes', desc: '+10% braking' },
  { id: 'battery', name: 'Boost Battery', desc: '+35% boost capacity' }, { id: 'lights', name: 'LED Headlights', desc: 'Brighter night vision', max: 1 },
  { id: 'bag', name: 'Thermal Bag', desc: '+8% time, +5% tips' },
];
const PAINTS = ['#2d3e50', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#ecf0f1', '#111111', '#ff4fa3', '#7fdbff'];
const TIERCOST = { cycle: .3, scooter: .6, moto: 1, van: 1.8, truck: 3, plane: 4 };

const G = {
  t: 0, mode: 'menu', state: 'idle', cash: 500, xp: 0, rank: 1, orders: 0, ratingSum: 0, ratingN: 0, veh: 'scooter', owned: ['cycle', 'scooter'], upg: {}, dmg: {},
  city: 'chaipur', visited: ['chaipur'], contracts: [], ach: [], stats: { deliveries: 0, dist: 0, crashes: 0, earned: 0, perfect: 0, night: 0, rain: 0, air: 0, play: 0, bestStreak: 0 },
  streak: 0, settings: { quality: 'auto', sound: 1, time: 'auto', weather: 'auto', cam: 0, bright: 1, steer: 'buttons', sens: 1, haptic: 1, music: 1 }, tut: 0, daily: { last: '', n: 0 }, depots: {}, depotT: 0, mastery: {}, paint: '#2d3e50', jacket: '#1f9d55',
  timer: 0, route: [], wp: 0, target: null, dwell: 0, toastT: -9, offerT: -9, order: null, offer: null, camTP: 0, camTPgoal: 0, auto: DEMO, legStart: 0, nextOffer: 0, events: [], cashShown: null,
  xpGain(n) { this.xp += n; while (this.xp >= xpNeed(this.rank)) { this.xp -= xpNeed(this.rank); this.rank++; onRankUp(); } }
};
const ev = n => G.events.push({ t: +G.t.toFixed(3), n });
function save() {
  if (DEMO || G.wiped) return;
  Store.save({ cash: G.cash, xp: G.xp, rank: G.rank, orders: G.orders, ratingSum: G.ratingSum, ratingN: G.ratingN, dmg: G.dmg, veh: G.veh === 'plane' ? (G.prevVeh || 'scooter') : (G.myVeh || G.veh), owned: G.owned, upg: G.upg, city: G.city, visited: G.visited, contracts: G.contracts, ach: G.ach, stats: G.stats, settings: G.settings, tut: G.tut, daily: G.daily, depots: G.depots, depotT: G.depotT, mastery: G.mastery, paint: G.paint, jacket: G.jacket, tod: W.tod, bestStreak: G.stats.bestStreak });
}
function loadSave() {
  const s = Store.load(); if (!s) return;
  for (const k of ['dmg', 'cash', 'xp', 'rank', 'orders', 'ratingSum', 'ratingN', 'veh', 'owned', 'upg', 'city', 'visited', 'contracts', 'ach', 'paint', 'jacket']) if (s[k] !== undefined) G[k] = s[k];
  Object.assign(G.stats, s.stats || {}); Object.assign(G.settings, s.settings || {}); if (Number.isFinite(s.tod)) W.tod = s.tod;
  G.tut = s.tut === undefined ? (G.stats.deliveries > 0 ? 5 : 0) : +s.tut || 0;
  sanitizeEconomy(s); sanitizeMastery(s);
  // never let a damaged or half-written save break the career
  const num = (k, d) => { if (!Number.isFinite(G[k]) || G[k] < 0) G[k] = d; };
  num('cash', 500); num('xp', 0); num('rank', 1); num('orders', 0); num('ratingSum', 0); num('ratingN', 0); G.rank = Math.max(1, Math.floor(G.rank)); G.cash = Math.round(G.cash);
  for (const k in G.stats) if (!Number.isFinite(G.stats[k])) G.stats[k] = 0;
  for (const k of ['owned', 'visited', 'ach', 'contracts']) if (!Array.isArray(G[k])) G[k] = k === 'owned' ? ['cycle', 'scooter'] : [];
  for (const k of ['cycle', 'scooter']) if (!G.owned.includes(k)) G.owned.push(k);
  for (const k of ['upg', 'dmg']) if (!G[k] || typeof G[k] !== 'object') G[k] = {};
  G.contracts = G.contracts.filter(c => c && CONTRACT_TYPES.some(t => t.k === c.k) && c.n > 0 && Number.isFinite(c.p) && Number.isFinite(c.cash));
  if (!CITIES.find(c => c.id === G.city)) G.city = 'chaipur';
  if (!VEH(G.veh) || VEH(G.veh).rental || !G.owned.includes(G.veh)) G.veh = 'scooter';
}
const cityIdx = id => CITIES.findIndex(c => c.id === id);
const cityMult = () => 1 + cityIdx(G.city) * .18;
const rankMult = () => 1 + .035 * (G.rank - 1);
const fmt = n => Math.round(n).toLocaleString('en-IN');
const money = n => '₹' + fmt(n);
const rating = () => G.ratingN ? G.ratingSum / G.ratingN : 5;

// ---------------- city loading ----------------
function loadCity(id, keepPlayer) {
  const def = CITIES.find(c => c.id === id) || CITIES[0];
  G.city = def.id; if (!G.visited.includes(def.id)) { G.visited.push(def.id); checkAch(); }
  generateCity(def);
  if (R.q) buildPrograms();
  footReset();
  spawnProps(); spawnTraffic(R.q ? R.q.density : .7); spawnPeds(R.q ? R.q.peds : 20); spawnRides();
  if (!keepPlayer) {
    const ap = CITY.airport;
    Object.assign(pl, { x: Math.round(EXT / 2 / S) * S + 3, z: -20, h: Math.PI / 2 * -1, v: 0, steer: 0, lean: 0, y: 0, pitch: 0, roll: 0 });
    pl.h = -Math.PI / 2 + Math.PI; // face north into the city
  }
  G.state = 'idle'; G.order = null; G.offer = null; G.target = null; G.route = []; G.nextOffer = G.t + 3;
  CAM.ce = null; P.n = 0;
  save();
}

// ---------------- orders ----------------
function pickSpot(minD, from) {
  for (let k = 0; k < 40; k++) { const s = pick(CITY.spots); if (!from || Math.hypot(s[0] - from[0], s[1] - from[1]) > minD) return s; }
  return pick(CITY.spots);
}
const CUSTOMERS = ['Aarav', 'Priya', 'Kenji', 'Sofia', 'Liam', 'Amara', 'Noah', 'Yuki', 'Zara', 'Omar', 'Elena', 'Mateo', 'Ingrid', 'Kofi', 'Chloé', 'Ravi', 'Mia', 'Lucas', 'Hana', 'Diego'];
function makeOffer() {
  const vs = vehStats(); const def = CITY.def; const r = rnd();
  const canAir = G.owned.includes('plane') && unlockedCities().length > 1 && G.mode === 'city';
  let type = 'food';
  if (DEMO) { /* the cinematic demo always shows a food order */ }
  else if (canAir && r < .18) type = 'air';
  else if (vs.maxKg >= 800 && r < .55) type = 'freight';
  else if (vs.maxKg >= 100 && r < .6) type = 'bulk';
  else if (vs.maxKg >= 15 && r < .35) type = 'parcel';
  const o = { type, fresh: 100, express: G.rank >= 5 && rnd() < .22, fragile: G.rank >= 10 && rnd() < .15, cust: pick(CUSTOMERS) };
  if (type === 'air') {
    o.express = o.fragile = false;
    const opts = unlockedCities().filter(c => c.id !== G.city); const to = pick(opts);
    o.to = to; o.kg = 2000 + ((rnd() * 18) | 0) * 1000; o.from = CITY.airport.pickup; o.rest = { name: CITY.def.name + ' Air Cargo', items: (o.kg / 1000) + ' t cargo → ' + to.name };
    const km = geoDist(def, to); o.pay = Math.round((2500 + km * 1.4) * rankMult()); o.xp = Math.round(300 + km * .05);
    o.pickT = Math.hypot(o.from[0] - pl.x, o.from[1] - pl.z) / 8 + 30; o.dropName = to.name + ' Airport'; o.km = km;
  } else {
    let rest = pick(CITY.rests);
    if (G.tut < 5 && !DEMO) rest = CITY.rests.reduce((a, b) => Math.hypot(b.target[0] - pl.x, b.target[1] - pl.z) < Math.hypot(a.target[0] - pl.x, a.target[1] - pl.z) ? b : a); // first order: the closest restaurant
    o.rest = { name: rest.name, items: rest.items };
    o.kg = type === 'food' ? 1 + rnd() * 5 : type === 'parcel' ? 8 + ((rnd() * 15) | 0) : type === 'bulk' ? 60 + ((rnd() * 30) | 0) * 10 : 800 + ((rnd() * 25) | 0) * 100;
    o.kg = Math.min(o.kg, vs.maxKg); // a share car carries less than a van
    if (type === 'parcel') o.rest = { name: rest.name + ' Parcels', items: 'Parcel box' };
    if (type === 'bulk') o.rest = { name: rest.name + ' Catering', items: 'Catering order' };
    if (type === 'freight') o.rest = { name: def.name + ' Freight Depot', items: Math.ceil(o.kg / 500) + ' pallets' };
    o.from = type === 'freight' ? CITY.airport.pickup : rest.target;
    const maxD = G.tut < 5 && !DEMO ? 220 : vs.maxDist || 1e9;
    let to = null; for (let k = 0; k < 40; k++) { const s = pickSpot(80, o.from); const d = Math.abs(s[0] - o.from[0]) + Math.abs(s[1] - o.from[1]); if (d < maxD) { to = s; break; } }
    o.to = to || pickSpot(60, o.from);
    const d = Math.abs(o.to[0] - o.from[0]) + Math.abs(o.to[1] - o.from[1]); o.d = d;
    // now and then one trip serves two customers
    if ((type === 'food' || type === 'parcel') && G.rank >= 3 && G.tut >= 5 && !DEMO && !o.express && !vs.maxDist && rnd() < .25) {
      for (let k = 0; k < 20 && !o.to2; k++) { const s = pickSpot(90, o.to); if (Math.abs(s[0] - o.to[0]) + Math.abs(s[1] - o.to[1]) < 450) o.to2 = s; }
      if (o.to2) { o.cust2 = pick(CUSTOMERS.filter(c => c !== o.cust)); o.d2 = Math.abs(o.to2[0] - o.to[0]) + Math.abs(o.to2[1] - o.to[1]); o.time2 = (o.d2 / 8.5 + 25) * (1 + .08 * ((G.upg[G.veh] || {}).bag || 0)); }
    }
    const all = d + (o.to2 ? o.d2 + 250 : 0); // the extra stop pays like 250 m more
    const base = { food: [40, .12], parcel: [70, .16], bulk: [180, .32], freight: [450, .65] }[type];
    o.pay = Math.round((base[0] + all * base[1]) * rankMult() * cityMult() * depotPay(G.city) * medalPay(G.city) * (RUSH.on() ? RUSH.pay : 1) * (o.express ? 1.6 : 1) * (o.fragile ? 1.3 : 1) / 5) * 5;
    o.xp = Math.round((30 + all / 9) * (o.express ? 1.4 : 1) * (type === 'freight' ? 1.6 : type === 'bulk' ? 1.3 : 1));
    o.time = d / (type === 'freight' ? 7 : 8.5) + 30; if (o.express) o.time *= .68;
    o.time *= 1 + .08 * ((G.upg[G.veh] || {}).bag || 0);
    o.pickT = (Math.abs(o.from[0] - pl.x) + Math.abs(o.from[1] - pl.z)) / 8.5 + 25;
    o.dropName = 'Customer · ' + o.cust; o.rush = RUSH.on();
  }
  return o;
}
function startOffer() {
  if (G.mode !== 'city') return;
  G.offer = makeOffer(); G.state = 'offer'; G.offerT = G.t; G.timer = 15; ev('offer'); Audio2.offer();
  UI.showOffer(G.offer); buzz([20, 60, 20]);
}
// Follow the player along the planned route: tick off waypoints as they are reached and plan again only after
// leaving the route. (Planning from scratch all the time makes the directions flip at every junction.)
function segDist(p, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l, 0, 1); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); }
function reroute(dt) {
  if (G.auto || !G.target || !G.route.length) return;
  const me = [pl.x, pl.z], r = G.route, at = k => k < 0 ? G.routeFrom || me : r[k];
  while (G.wp < r.length - 1 && (Math.hypot(r[G.wp][0] - me[0], r[G.wp][1] - me[1]) < 8 || segDist(me, r[G.wp], r[G.wp + 1]) < 4.5)) G.wp++;
  G.offT = segDist(me, at(G.wp - 1), at(G.wp)) > 13 ? (G.offT || 0) + dt : 0;
  if (G.offT > .8) { G.offT = 0; planRoute(); }
}
function planRoute() { G.routeFrom = [pl.x, pl.z]; G.route = plan(pl.x, pl.z, G.target[0], G.target[1]); G.wp = 0; }
function setLeg(tgt) { G.target = tgt; planRoute(); G.offT = 0; G.legStart = G.t; }
function accept() {
  if (G.state !== 'offer') return; Audio2.click();
  G.order = G.offer; G.offer = null; G.state = 'pickup'; G.timer = G.order.pickT; setLeg(G.order.from); G.deliveryStart = G.t; ev('accept');
}
function skipOffer() { if (G.state !== 'offer') return; Audio2.click(); G.offer = null; G.state = 'idle'; G.nextOffer = G.t + 2; }
// damage to the goods counts only once they are on board
const carrying = () => !!G.order && (G.state === 'deliver' || G.state === 'dropping');
function hurtOrder(n) { if (carrying()) G.order.fresh = Math.max(0, G.order.fresh - n); }
// toast() shows at once; toastLater() waits its turn, so rank-ups, contracts and achievements never cover each other
const toastQ = [];
function toast(html) { G.toastT = G.t; $('toast').innerHTML = html; }
function toastLater(html, snd) { toastQ.push([html, snd]); }
function updToasts() { if (toastQ.length && G.t - G.toastT > 2.4) { const [h, s] = toastQ.shift(); toast(h); if (s) s(); } }
function arrive() {
  if (G.state === 'pickup') { G.state = 'picking'; G.dwell = 0; ev('arrive'); }
  else if (G.state === 'deliver') { G.state = 'dropping'; G.dwell = 0; ev('arrive'); }
}
function updGame(dt) {
  if (G.mode !== 'city') return;
  RUSH.update(); G.stats.play += dt; G.stats.dist += Math.abs(pl.v) * dt;
  if (G.state === 'offer') { if (G.tut >= 5 || DEMO) G.timer -= dt; // new players get all the time they need
    if (G.timer <= 0) { G.state = 'idle'; G.offer = null; G.nextOffer = G.t + 3; }
  }
  if (G.state === 'idle' && G.nextOffer && G.t > G.nextOffer) { G.nextOffer = 0; if (!DEMO || !G.offered) startOffer(); }
  if (G.state === 'pickup' || G.state === 'deliver') {
    reroute(dt); updStyle(dt);
    G.timer -= dt; const d = Math.hypot(G.target[0] - pl.x, G.target[1] - pl.z);
    if (G.timer < 0 && G.order) G.order.fresh = Math.max(0, G.order.fresh - dt * .6);
    if (FOOT.on) { // on foot: walk up to the door (heavy loads still need a vehicle)
      if (FOOT.phase === 'walk' && d < 10 && FOOT.down <= 0) { if (G.order && G.order.kg > 15 && G.order.type !== 'air') { if (G.t - (G.heavyT || -9) > 4) { G.heavyT = G.t; toast('TOO HEAVY TO CARRY<small>Bring your vehicle closer</small>'); } } else arrive(); }
    } else if (d < 7 && Math.abs(pl.v) < 2.5) arrive();
  }
  if (G.state === 'picking' || G.state === 'dropping') {
    G.dwell += dt;
    if (G.dwell > 1.4) {
      if (G.state === 'picking') {
        if (G.order.type === 'air') { // board the plane
          G.state = 'boarding'; fade(() => startFlight(G.order.to, G.order));
          return;
        }
        G.state = 'deliver'; G.timer = G.order.time; setLeg(G.order.to); buzz(35); toast('ORDER PICKED UP<small>Deliver to ' + G.order.cust + '</small>'); ev('picked'); Audio2.ding();
      } else if (G.order.to2) nextStop(); else completeDelivery();
    }
  }
}
function starsFor(o, late) {
  let s = 5; if (late) s -= late > 30 ? 2 : 1; if (o.fresh < 85) s--; if (o.fresh < 60) s--; if (o.fresh < 35) s--; return clamp(s, 1, 5);
}
// first of two customers served: same trip, next address. A new object, so the first customer knows they are done.
function nextStop() {
  const o = G.order, done = o.cust, left = G.timer;
  G.order = { ...o, to: o.to2, to2: null, cust: o.cust2, d: o.d2, dropName: 'Customer · ' + o.cust2, second: 1 };
  G.state = 'deliver'; G.timer = left + o.time2; G.order.time = Math.max(G.timer, o.time2); setLeg(G.order.to);
  toast('STOP 1 OF 2 DONE<small>' + done + ' is happy. Next: ' + o.cust2 + '</small>'); buzz([30, 40]); Audio2.ding(1.1);
}
function completeDelivery() {
  const o = G.order; const late = Math.max(0, -G.timer); const stars = starsFor(o, late);
  const tl = clamp(G.timer / o.time, 0, 1);
  let tip = Math.round(o.pay * (tl * .3 + (stars === 5 ? .1 : 0)) * (1 + .05 * ((G.upg[G.veh] || {}).bag || 0)));
  if (G.veh === 'cycle') tip += Math.round(o.pay * .3);
  const style = o.style || 0, door = FOOT.on && G.order.kg <= 15 ? Math.round(o.pay * .12) : 0; tip += door;
  const rainB = W.rain > .3 ? Math.round(o.pay * .2) : 0, nightB = LIGHT.night > .5 ? Math.round(o.pay * .15) : 0;
  let pay = late > 0 ? Math.round(o.pay * .6) : o.pay;
  G.streak = stars === 5 ? G.streak + 1 : 0; G.stats.bestStreak = Math.max(G.stats.bestStreak, G.streak);
  const streakB = G.streak >= 3 ? Math.round(pay * Math.min(.5, G.streak * .05)) : 0;
  const total = pay + tip + style + rainB + nightB + streakB;
  G.cashShownFrom = G.cash; G.cash += total; G.orders++; G.ratingSum += stars; G.ratingN++;
  G.stats.deliveries++; G.stats.earned += total; if (stars === 5) G.stats.perfect++; if (LIGHT.night > .5) G.stats.night++; if (W.rain > .3) G.stats.rain++;
  const xp = Math.round(o.xp * (stars / 5) * (1 + G.streak * .02)); G.xpGain(xp);
  G.lastTime = G.t - G.deliveryStart; G.doneAt = G.t; G.lastPay = total;
  if (DEMO) toast(`+${money(total)}<small>${'★'.repeat(stars)}${'☆'.repeat(5 - stars)} · +${xp} XP${tip ? ' · tip ' + money(tip) : ''}</small>`);
  else {
    RECEIPT.show({ stars, xp, total, lines: [[late > 0 ? 'Fare (late, 60%)' : 'Fare', pay], ['Tip', tip - door], ['Style tips', style], ['Doorstep', door], ['Rain bonus', rainB], ['Night bonus', nightB], ['Streak ×' + G.streak, streakB]],
      note: stars === 5 ? (G.streak >= 3 ? 'Perfect! Keep the streak going' : 'Perfect delivery!') : late > 0 ? 'Late. Try boost ⚡ on long straights' : 'Crashes shook up the order' });
    COACH.delivered(); buzz([30, 40, 60]);
  }
  addMastery(G.city);
  ev('delivered'); Audio2.cash(); confetti(pl.x + Math.cos(pl.h) * 2, 1.5, pl.z + Math.sin(pl.h) * 2); G.stats.doorstep = (G.stats.doorstep || 0) + (door ? 1 : 0);
  contractProgress({ type: o.type, stars, total, veh: G.veh });
  G.order = null; G.target = null; G.state = DEMO ? 'done' : 'idle'; G.nextOffer = G.t + 4.4;
  checkAch(); save();
}
function completeAirCargo(o, rings) {
  const bonus = Math.round(o.pay * rings * .04);
  const total = o.pay + bonus; G.cash += total; G.orders++; G.ratingSum += 5; G.ratingN++; G.stats.deliveries++; G.stats.air++; G.stats.earned += total;
  G.xpGain(o.xp + rings * 25);
  toast(`AIR CARGO DELIVERED<small>+${money(total)} · ${rings} rings · welcome to ${CITY.def.name}</small>`); Audio2.cash();
  addMastery(G.city);
  contractProgress({ type: 'air', stars: 5, total, veh: 'plane' });
  checkAch(); save();
}
function onRankUp() {
  const newly = CITIES.filter(c => c.rank === G.rank); const nv = VEHICLES.filter(v => v.rank === G.rank);
  let extra = newly.length ? ' · New city: ' + newly[0].name : nv.length ? ' · New vehicle: ' + nv[0].name : '';
  toastLater(`RANK ${G.rank}<small>${rankTitle(G.rank)}${extra}</small>`, () => Audio2.levelUp());
  checkAch();
}
const unlockedCities = () => CITIES.filter(c => c.rank <= G.rank);

// ---------------- contracts (endless) ----------------
const CONTRACT_TYPES = [
  { k: 'deliver', f: n => `Complete ${n} deliveries`, n: () => 3 + ((rnd() * 6) | 0) },
  { k: 'perfect', f: n => `Get ${n} five-star deliveries`, n: () => 2 + ((rnd() * 4) | 0) },
  { k: 'earn', f: n => `Earn ${money(n)}`, n: () => Math.round((300 + rnd() * 900) * rankMult() * cityMult() / 50) * 50 },
  { k: 'rain', f: n => `Deliver ${n} orders in the rain`, n: () => 1 + ((rnd() * 3) | 0) },
  { k: 'night', f: n => `Deliver ${n} orders at night`, n: () => 1 + ((rnd() * 3) | 0) },
  { k: 'express', f: n => `Deliver ${n} express orders`, n: () => 1 + ((rnd() * 3) | 0), rank: 5 },
  { k: 'cycle', f: n => `Deliver ${n} orders by cycle`, n: () => 2 + ((rnd() * 3) | 0) },
  { k: 'bulk', f: n => `Deliver ${n} van or truck loads`, n: () => 1 + ((rnd() * 3) | 0), rank: 16 },
  { k: 'two', f: n => `Finish ${n} two-stop orders`, n: () => 1 + ((rnd() * 2) | 0), rank: 3 },
  { k: 'rush', f: n => `Deliver ${n} rush hour orders`, n: () => 1 + ((rnd() * 3) | 0), rank: 2 },
  { k: 'close', f: n => `Make ${n} close calls`, n: () => 6 + ((rnd() * 7) | 0), rank: 2 },
  { k: 'clean', f: n => `Earn ${n} clean ride tips`, n: () => 6 + ((rnd() * 7) | 0) },
  { k: 'air', f: n => `Fly ${n} air cargo runs`, n: () => 1, rank: 6 },
];
// 'earn' contracts count money, not deliveries, so their reward is a share of the goal
function contractReward(k, n) {
  if (k === 'close' || k === 'clean') n /= 4; // several in one delivery
  if (k === 'earn') return { cash: Math.max(100, Math.round(n * .25 / 10) * 10), xp: Math.round(150 * (1 + G.rank * .02)) };
  return { cash: Math.round((150 + n * 120) * rankMult() * cityMult() / 10) * 10, xp: Math.round((60 + n * 30) * (1 + G.rank * .02)) };
}
function newContract() {
  const ok = CONTRACT_TYPES.filter(c => (c.rank || 1) <= G.rank && !(c.k === 'air' && !G.owned.includes('plane')) && !G.contracts.some(x => x.k === c.k));
  const c = pick(ok); const n = c.n();
  return { k: c.k, n, p: 0, label: n === 1 ? c.f(n).replace(/(deliveries|orders|loads|runs)\b/, m => m === 'deliveries' ? 'delivery' : m.slice(0, -1)) : c.f(n), ...contractReward(c.k, n) };
}
function ensureContracts() { while (G.contracts.length < 3) G.contracts.push(newContract()); }
function contractProgress(d) {
  for (const c of G.contracts) {
    if (c.k === 'deliver') c.p++; else if (c.k === 'perfect' && d.stars === 5) c.p++; else if (c.k === 'earn') c.p += d.total;
    else if (c.k === 'rain' && W.rain > .3) c.p++; else if (c.k === 'night' && LIGHT.night > .5) c.p++; else if (c.k === 'express' && G.order && G.order.express) c.p++;
    else if (c.k === 'cycle' && d.veh === 'cycle') c.p++; else if (c.k === 'bulk' && (d.type === 'bulk' || d.type === 'freight')) c.p++; else if (c.k === 'air' && d.type === 'air') c.p++;
    else if (c.k === 'two' && G.order && G.order.second) c.p++; else if (c.k === 'rush' && G.order && G.order.rush) c.p++;
  }
  finishContracts();
}
function bumpContract(k) { let hit = 0; for (const c of G.contracts) if (c.k === k) { c.p++; hit = 1; } if (hit) finishContracts(); } // progress made while riding
function finishContracts() {
  const done = G.contracts.filter(c => c.p >= c.n);
  for (const c of done) { G.cash += c.cash; G.xpGain(c.xp); toastLater(`CONTRACT COMPLETE<small>${c.label} · +${money(c.cash)} · +${c.xp} XP</small>`, () => Audio2.levelUp()); }
  G.contracts = G.contracts.filter(c => c.p < c.n); ensureContracts();
}
// ---------------- achievements ----------------
const ACH = [
  ['first', 'First Delivery', () => G.stats.deliveries >= 1], ['d10', '10 Deliveries', () => G.stats.deliveries >= 10], ['d100', '100 Deliveries', () => G.stats.deliveries >= 100],
  ['d500', '500 Deliveries', () => G.stats.deliveries >= 500], ['d1000', '1,000 Deliveries', () => G.stats.deliveries >= 1000], ['d5000', '5,000 Deliveries', () => G.stats.deliveries >= 5000],
  ['r10', 'Rank 10', () => G.rank >= 10], ['r25', 'Rank 25', () => G.rank >= 25], ['r50', 'Rank 50', () => G.rank >= 50], ['r100', 'Rank 100 · Legend', () => G.rank >= 100],
  ['lakh', 'Earn ₹1 lakh', () => G.stats.earned >= 1e5], ['crore', 'Earn ₹1 crore', () => G.stats.earned >= 1e7],
  ['streak10', '10 perfect in a row', () => G.stats.bestStreak >= 10], ['air1', 'First air cargo', () => G.stats.air >= 1], ['air50', '50 air cargo runs', () => G.stats.air >= 50],
  ['globe', 'Visit every city', () => G.visited.length >= CITIES.length], ['fleet', 'Own every vehicle', () => VEHICLES.every(v => v.rental || G.owned.includes(v.id))],
  ['depot1', 'First depot', () => Object.keys(G.depots).length >= 1], ['depotAll', 'A depot in every city', () => Object.keys(G.depots).length >= CITIES.length],
  ['gold1', 'Gold medal in a city', () => CITIES.some(c => medalOf(c.id) >= 3)], ['goldAll', 'Gold medal in every city', () => CITIES.every(c => medalOf(c.id) >= 3)],
  ['night50', '50 night deliveries', () => G.stats.night >= 50], ['rain50', '50 rain deliveries', () => G.stats.rain >= 50],
];
function checkAch() { for (const [id, name, f] of ACH) if (!G.ach.includes(id) && f()) { G.ach.push(id); toastLater('ACHIEVEMENT<small>' + name + '</small>', () => Audio2.ding(1.2)); } }

// ---------------- input ----------------
const keys = {};
addEventListener('keydown', e => {
  if (e.key === 'Escape') { UI.togglePause(); return; }
  if (!e.key || UI.paused || G.mode === 'menu') return; // menus are open: do not ride or answer orders behind them
  keys[e.key] = 1; if (e.key === 'c' || e.key === 'C') G.camTPgoal ^= 1; if (e.key === ' ' || e.key === 'Enter') accept(); if (e.key === 'x' || e.key === 'X') skipOffer();
  if (e.key === 'h' || e.key === 'H') Audio2.playerHorn();
  if (e.key === 'F3') UI.fps = !UI.fps;
});
addEventListener('keyup', e => { if (!e.key) return; keys[e.key] = 0; keys[e.key.toLowerCase()] = 0; keys[e.key.toUpperCase()] = 0; });
// losing focus swallows key-up and touch-end events: let go of everything so the bike does not drive off alone
function releaseInput() { for (const k in keys) keys[k] = 0; for (const k in touch) touch[k] = k === 'steer' ? null : 0; if (JOY.id !== null) { JOY.id = null; JOY.x = JOY.y = 0; $('joyK').style.transform = ''; } }
addEventListener('blur', releaseInput);
// iOS suspends sound after calls and app switches; any tap brings it back. Also keep Space/Enter from re-pressing the last button.
addEventListener('pointerdown', () => { if (Audio2.ctx && Audio2.ctx.state !== 'running' && !document.hidden) Audio2.ctx.resume(); }, true);
addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && e.detail) b.blur(); });
// Android back button (called by MainActivity): true means the game used it, false sends the app to the background
window.onAndroidBack = () => {
  if (!$('panel').classList.contains('hide')) { UI.closePanel(); return true; }
  if (G.mode === 'menu' || UI.paused) return false;
  UI.togglePause(); return true;
};
const touch = {};
function bindHold(id, k) {
  const b = $(id); if (!b) return;
  const on = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) { } touch[k] = 1; Audio2.unlock(); if (k === 'H') Audio2.playerHorn(); };
  const off = e => { e.preventDefault(); touch[k] = 0; };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
for (const [id, k] of [['bL', 'L'], ['bR', 'R'], ['bG', 'G'], ['bB', 'B'], ['bN', 'N'], ['bH', 'H']]) bindHold(id, k);
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

// ---------------- fade transitions ----------------
function fade(fn) { const f = $('fade'); f.style.opacity = 1; setTimeout(() => { fn(); setTimeout(() => f.style.opacity = 0, 250); }, 450); }

// ---------------- UI ----------------
const UI = {
  ...ECON_UI,
  fps: QS.has('fps'), paused: false,
  init() {
    $('accept').onclick = accept; $('skip').onclick = skipOffer;
    $('btnCam').onclick = () => { G.camTPgoal ^= 1; G.settings.cam = G.camTPgoal; Audio2.click(); };
    $('btnMenu').onclick = () => this.togglePause();
    $('play').onclick = () => this.play();
    $('mGarage').onclick = () => this.garage(); $('mMap').onclick = () => this.map(); $('mCareer').onclick = () => this.career(); $('mSettings').onclick = () => this.settings(); $('mHelp').onclick = () => this.help(); $('mDaily').onclick = () => this.daily(); $('mDepots').onclick = () => this.depots(); this.badges();
    $('mCancel').onclick = () => { const b = $('mCancel'); if (!b.dataset.k) { b.dataset.k = 1; b.textContent = 'Tap again to cancel (lowers rating)'; return; } this.togglePause(); cancelOrder(); };
    bindGuide();
    $('panelClose').onclick = () => this.closePanel();
  },
  play() {
    Audio2.unlock(); Audio2.click();
    if (G.mode === 'menu' && !this.paused) this.enterCity(); else { this.paused = false; $('title').classList.add('hide'); }
  },
  enterCity(quick) { // leave the title screen; quick skips the fly-in (travelling straight from the World Map)
    $('title').classList.add('hide'); this.paused = false; if (G.mode !== 'menu') return;
    G.mode = 'city'; G.startAt = quick ? G.t - 3 : G.t; this.intro = 1;
  },
  togglePause() {
    if (G.mode === 'menu' && !this.paused) return;
    this.paused = !this.paused; releaseInput(); $('title').classList.toggle('hide', !this.paused); $('play').textContent = this.paused ? 'RESUME' : 'RIDE';
    $('tag').textContent = this.paused ? 'Paused' : 'A planet-wide delivery career';
    this.badges(); $('mCancel').style.display = this.paused && canCancel() ? '' : 'none'; $('mCancel').textContent = 'Cancel order'; delete $('mCancel').dataset.k;
    if (!this.paused) this.closePanel();
  },
  // short message that stays visible above menus and panels
  snack(html) { const s = $('snack'); s.innerHTML = html; s.classList.add('show'); clearTimeout(this.snackT); this.snackT = setTimeout(() => s.classList.remove('show'), 2400); Audio2.tone(220, 'triangle', Audio2.ctx ? Audio2.ctx.currentTime : 0, .005, .12, .15); },
  openPanel(title, html) {
    const same = !$('panel').classList.contains('hide') && $('panelTitle').textContent.split(' · ')[0] === title.split(' · ')[0], top = same ? $('panelBody').scrollTop : 0; // buying something keeps your place in the list
    $('panelTitle').textContent = title; $('panelBody').innerHTML = html; $('panelBody').scrollTop = top; $('panel').classList.remove('hide'); Audio2.click(); },
  closePanel() { $('panel').classList.add('hide'); this.badges(); },
  showOffer(o) {
    const ty = { food: 'FOOD ORDER', parcel: 'PARCEL', bulk: 'BULK LOAD', freight: 'FREIGHT', air: 'AIR CARGO ✈' }[o.type];
    $('ofType').textContent = ty + (o.to2 ? ' · 2 STOPS' : '') + (o.rush ? ' · RUSH HOUR' : '') + (o.express ? ' · EXPRESS' : '') + (o.fragile ? ' · FRAGILE' : '');
    $('ofRest').textContent = o.rest.name; $('ofIco').textContent = o.type === 'air' ? '✈' : o.rest.name[0]; $('ofItems').textContent = o.rest.items; $('ofPay').textContent = money(o.pay);
    const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km', pk = o.type === 'air' ? 0 : Math.abs(o.from[0] - pl.x) + Math.abs(o.from[1] - pl.z);
    $('ofPick').textContent = 'Pickup ' + km(o.type === 'air' ? Math.hypot(o.from[0] - pl.x, o.from[1] - pl.z) : pk);
    $('ofDrop').textContent = o.type === 'air' ? 'Flight ' + Math.round(o.km).toLocaleString() + ' km' : 'Drop ' + km(o.d) + (o.to2 ? ' + ' + km(o.d2) : '');
    $('ofKg').textContent = o.kg >= 1000 ? (o.kg / 1000).toFixed(1) + ' t' : o.kg.toFixed(o.kg < 10 ? 1 : 0) + ' kg';
  },
  flightStart() { toast('TAKE OFF<small>Fly through the rings to ' + FL.to.name + '</small>'); },
  syncSettings() { if (!$('panel').classList.contains('hide') && $('panelTitle').textContent === 'Settings') this.settings(); },
  // ---- garage ----
  garage() {
    const cur = G.veh === 'plane' ? G.prevVeh : (G.myVeh || G.veh);
    let h = '<div class="sect">Vehicles</div>';
    for (const v of VEHICLES) {
      if (v.rental) continue;
      const own = G.owned.includes(v.id), lock = G.rank < v.rank;
      let btn = own ? (v.kind === 'plane' ? '<span class="tag">Owned · use from airport</span>' : cur === v.id ? (FOOT.on || pl.rental ? `<button data-use="${v.id}">Bring here</button>` : '<span class="tag on">In use</span>') : `<button data-use="${v.id}">Use</button>`) : lock ? `<span class="tag">Rank ${v.rank}</span>` : `<button data-buy="${v.id}" ${G.cash < v.cost ? 'disabled' : ''}>${money(v.cost)}</button>`;
      const pic = vehicleThumb(v);
      h += `<div class="item veh ${lock ? 'locked' : ''}">${pic ? `<img src="${pic}" alt="">` : ''}<div><b>${v.name}</b><small>${v.desc}<br>Top ${Math.round(v.top * 3.6)} km/h · carries ${v.maxKg >= 1000 ? v.maxKg / 1000 + ' t' : v.maxKg + ' kg'}</small></div>${btn}</div>`;
    }
    const vu = G.upg[cur] || {}; const tc = TIERCOST[cur] || 1;
    const dm = Math.round(G.dmg[cur] || 0), rep = Math.round(dm * 12 * tc / 10) * 10;
    h += `<div class="sect">Condition · ${VEH(cur).name}</div><div class="item"><div><b>${100 - dm}% health</b><small>${dm > 50 ? 'Damage is slowing you down' : 'Crashes damage your vehicle'}</small></div>${dm ? `<button data-repair="1" ${G.cash < rep ? 'disabled' : ''}>Repair ${money(rep)}</button>` : '<span class="tag on">Perfect</span>'}</div>`;
    h += `<div class="sect">Upgrades · ${VEH(cur).name}</div>`;
    for (const up of UPGRADES) {
      const lv = vu[up.id] || 0, max = up.max || 5; const cost = Math.round(400 * tc * Math.pow(lv + 1, 1.7) / 50) * 50;
      const req = lv * 6 + 1;
      h += `<div class="item"><div><b>${up.name} ${'●'.repeat(lv)}${'○'.repeat(max - lv)}</b><small>${up.desc}</small></div>${lv >= max ? '<span class="tag on">MAX</span>' : G.rank < req ? `<span class="tag">Rank ${req}</span>` : `<button data-up="${up.id}" ${G.cash < cost ? 'disabled' : ''}>${money(cost)}</button>`}</div>`;
    }
    h += '<div class="sect">Paint</div><div class="sw">' + PAINTS.map(p => `<i data-paint="${p}" style="background:${p}" class="${G.paint === p ? 'on' : ''}"></i>`).join('') + '</div>';
    h += '<div class="sect">Rider jacket</div><div class="sw">' + PAINTS.map(p => `<i data-jacket="${p}" style="background:${p}" class="${G.jacket === p ? 'on' : ''}"></i>`).join('') + '</div>';
    this.openPanel('Garage · ' + money(G.cash), h);
    const body = $('panelBody');
    body.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const v = VEH(b.dataset.buy); if (G.cash >= v.cost) { G.cash -= v.cost; G.owned.push(v.id); if (v.kind !== 'plane' && !busyRide() && !tooHeavyFor(v)) garageUse(v.id); Audio2.cash(); checkAch(); ensureContracts(); save(); this.garage(); } });
    body.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { if (tooHeavyFor(VEH(b.dataset.use))) { this.snack('Too heavy for that vehicle. Finish this order first.'); return; } if (busyRide()) { this.snack('Finish what you are doing first.'); return; } garageUse(b.dataset.use); Audio2.click(); save(); this.garage(); });
    body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const id = b.dataset.up; const lv = (G.upg[cur] || {})[id] || 0; const cost = Math.round(400 * tc * Math.pow(lv + 1, 1.7) / 50) * 50; if (G.cash >= cost) { G.cash -= cost; G.upg[cur] = Object.assign({}, G.upg[cur], { [id]: lv + 1 }); Audio2.cash(); save(); this.garage(); } });
    body.querySelectorAll('[data-repair]').forEach(b => b.onclick = () => { const dm = G.dmg[cur] || 0, rep = Math.round(dm * 12 * tc / 10) * 10; if (G.cash >= rep) { G.cash -= rep; G.dmg[cur] = 0; Audio2.cash(); save(); this.garage(); } });
    body.querySelectorAll('[data-paint]').forEach(b => b.onclick = () => { G.paint = b.dataset.paint; rebuildPlayerMesh(); save(); this.garage(); });
    body.querySelectorAll('[data-jacket]').forEach(b => b.onclick = () => { G.jacket = b.dataset.jacket; rebuildPlayerMesh(); save(); this.garage(); });
  },
  // ---- career ----
  career() {
    const swap = Math.round(50 * rankMult() / 10) * 10; // some contracts depend on weather or vehicles, so allow a change
    const s = G.stats; const hrs = (s.play / 3600).toFixed(1);
    let h = `<div class="rankbig"><b>${G.rank}</b><div>${rankTitle(G.rank)}<small>${fmt(G.xp)} / ${fmt(xpNeed(G.rank))} XP to rank ${G.rank + 1}</small></div></div>`;
    h += `<div class="grid"><div><b>${fmt(s.deliveries)}</b>deliveries</div><div><b>${money(s.earned)}</b>earned</div><div><b>★ ${rating().toFixed(2)}</b>rating</div><div><b>${(s.dist / 1000).toFixed(1)} km</b>ridden</div><div><b>${s.air}</b>air cargo</div><div><b>${hrs} h</b>played</div></div>`;
    h += '<div class="sect">Contracts</div>' + G.contracts.map((c, i) => `<div class="item"><div><b>${c.label}</b><small>Reward ${money(c.cash)} · ${c.xp} XP</small></div><span class="tag">${c.k === 'earn' ? Math.floor(c.p / c.n * 100) + '%' : c.p + '/' + c.n}</span><button class="alt" data-swap="${i}" ${G.cash < swap ? 'disabled' : ''}>Swap ${money(swap)}</button></div>`).join('');
    h += '<div class="sect">Next unlocks</div>';
    const nextC = CITIES.filter(c => c.rank > G.rank).slice(0, 3), nextV = VEHICLES.filter(v => v.rank > G.rank).slice(0, 2);
    for (const c of nextC) h += `<div class="item locked"><div><b>${c.name}</b><small>${c.country} · city</small></div><span class="tag">Rank ${c.rank}</span></div>`;
    for (const v of nextV) h += `<div class="item locked"><div><b>${v.name}</b><small>vehicle</small></div><span class="tag">Rank ${v.rank}</span></div>`;
    h += masteryHtml();
    h += `<div class="sect">Achievements ${G.ach.length}/${ACH.length}</div><div class="achs">` + ACH.map(([id, n]) => `<span class="${G.ach.includes(id) ? 'on' : ''}">${n}</span>`).join('') + '</div>';
    h += `<div class="sect">Credits</div><small class="cred">Engine, city, vehicles, music and sound are generated in code. Built by Claude for jenil.</small>`;
    h += '<div class="sect">Privacy</div><small class="cred">Your career is saved only on this device. The game has no accounts, ads or tracking and sends nothing about you anywhere.</small>';
    h += `<div class="sect"></div><button id="resetSave" class="danger">Reset career</button>`;
    this.openPanel('Career', h);
    $('panelBody').querySelectorAll('[data-swap]').forEach(b => b.onclick = () => { if (G.cash < swap) return; G.cash -= swap; const i = +b.dataset.swap, n = newContract(); G.contracts[i] = n; save(); this.career(); });
    $('resetSave').onclick = () => { if ($('resetSave').dataset.k) { G.wiped = 1; /* or the page-hide save would bring the career back */ try { localStorage.removeItem(Store.key); } catch (e) { } location.reload(); } else { $('resetSave').dataset.k = 1; $('resetSave').textContent = 'Tap again to erase everything'; } };
  },
  help() { this.openPanel('How to play', helpHtml()); $('replayTut').onclick = () => { G.tut = 0; save(); this.closePanel(); this.snack('The guide starts with your next order.'); }; },
  // ---- settings ----
  settings() {
    const opt = (k, vals, labels) => `<div class="seg" data-k="${k}">` + vals.map((v, i) => `<button data-v="${v}" class="${String(G.settings[k]) === String(v) ? 'on' : ''}">${labels[i]}</button>`).join('') + '</div>';
    let h = `<div class="sect">Graphics quality ${R.auto ? '(auto: ' + R.q.name + ', ' + Math.round(R.scale * 100) + '% res)' : ''}</div>` + opt('quality', ['auto', 0, 1, 2, 3], ['Auto', 'Low', 'Med', 'High', 'Ultra']);
    h += '<div class="sect">Time of day</div>' + opt('time', ['auto', 6.5, 12, 18.2, 22], ['Cycle', 'Dawn', 'Noon', 'Sunset', 'Night']);
    h += '<div class="sect">Weather</div>' + opt('weather', ['auto', 'clear', 'rain', 'storm'], ['Live', 'Clear', 'Rain', 'Storm']);
    h += '<div class="sect">Brightness</div>' + opt('bright', [.8, 1, 1.25], ['Dim', 'Normal', 'Bright']);
    h += '<div class="sect">Sound</div>' + opt('sound', [1, 0], ['On', 'Off']) + '<div class="sect">Music</div>' + opt('music', [1, 0], ['On', 'Off']);
    h += '<div class="sect">Steering</div>' + (TOUCH_UI ? opt('steer', ['buttons', 'slide'], ['Buttons ◀ ▶', 'Slider']) + '<div style="height:6px"></div>' : '') + opt('sens', [.75, 1, 1.3], ['Gentle', 'Normal', 'Quick']);
    if (CAN_BUZZ && TOUCH_UI) h += '<div class="sect">Vibration</div>' + opt('haptic', [1, 0], ['On', 'Off']);
    h += `<div class="sect">Device</div><small class="cred">WebGL2 ${HDR ? 'HDR' : 'LDR'} · MSAA ${R.t.samples || 0}x · shadow ${R.t.smSize} · ${Math.round(R.fps)} fps</small>`;
    this.openPanel('Settings', h);
    $('panelBody').querySelectorAll('.seg button').forEach(b => b.onclick = () => {
      const k = b.parentNode.dataset.k; let v = b.dataset.v; if (!isNaN(+v) && v !== '') v = +v; G.settings[k] = v; applySettings(); save(); this.settings();
    });
  },
  // ---- world map (rotating globe) ----
  map() {
    this.openPanel('World Map', `<canvas id="globe" width="640" height="640"></canvas><div id="cityInfo" class="cityinfo">Drag to spin the planet. Tap a city.</div>`);
    const cvs = $('globe'), x = cvs.getContext('2d'); let rot = -CITIES[cityIdx(G.city)].lon * Math.PI / 180, tilt = .35, drag = null, sel = null, vel = 0;
    const proj = (lat, lon) => { const la = lat * Math.PI / 180, lo = lon * Math.PI / 180 + rot; const px = Math.cos(la) * Math.sin(lo), py = Math.sin(la), pz = Math.cos(la) * Math.cos(lo); const y2 = py * Math.cos(tilt) - pz * Math.sin(tilt), z2 = py * Math.sin(tilt) + pz * Math.cos(tilt); return [320 + px * 280, 320 - y2 * 280, z2]; };
    const land = (lat, lon) => { const n = Math.sin(lat * .09 + Math.cos(lon * .05) * 2) + Math.sin(lon * .07 + lat * .03) * .8 + Math.sin(lat * .21 - lon * .13) * .45; return n > .35; };
    const draw = () => {
      if (!document.body.contains(cvs) || $('panel').classList.contains('hide')) return; // stop spinning when the map closes
      if (!drag) { rot += vel; vel *= .95; if (Math.abs(vel) < .0005) rot += .0015; }
      x.clearRect(0, 0, 640, 640);
      const gg = x.createRadialGradient(260, 250, 40, 320, 320, 290); gg.addColorStop(0, '#2f6fa5'); gg.addColorStop(1, '#0b2440'); x.fillStyle = gg; x.beginPath(); x.arc(320, 320, 280, 0, 7); x.fill();
      for (let lat = -80; lat <= 80; lat += 4) for (let lon = -180; lon < 180; lon += 4) { if (!land(lat, lon)) continue; const [px, py, pz] = proj(lat, lon); if (pz < 0) continue; x.fillStyle = `rgba(${90 + pz * 40},${150 + pz * 40},${80},${.4 + pz * .6})`; x.fillRect(px - 5, py - 5, 10, 10); }
      x.strokeStyle = 'rgba(255,255,255,.08)'; for (let lon = -180; lon < 180; lon += 30) { x.beginPath(); let f = 1; for (let lat = -90; lat <= 90; lat += 6) { const [px, py, pz] = proj(lat, lon); if (pz < 0) { f = 1; continue; } if (f) x.moveTo(px, py), f = 0; else x.lineTo(px, py); } x.stroke(); }
      const ag = x.createRadialGradient(320, 320, 270, 320, 320, 300); ag.addColorStop(0, 'rgba(120,180,255,0)'); ag.addColorStop(1, 'rgba(120,180,255,.35)'); x.fillStyle = ag; x.beginPath(); x.arc(320, 320, 300, 0, 7); x.fill();
      for (const c of CITIES) {
        const [px, py, pz] = proj(c.lat, c.lon); if (pz < 0) continue; const un = c.rank <= G.rank, here = c.id === G.city;
        x.fillStyle = here ? '#ffc531' : un ? '#4cd964' : '#8a94a6'; x.beginPath(); x.arc(px, py, here ? 11 : 8, 0, 7); x.fill(); x.strokeStyle = sel === c ? '#fff' : 'rgba(0,0,0,.5)'; x.lineWidth = 3; x.stroke();
        x.fillStyle = '#fff'; x.font = '700 20px Inter,system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(c.name, px, py - 16);
      }
      requestAnimationFrame(draw);
    };
    draw();
    const pos = e => { const r = cvs.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 640, (e.clientY - r.top) / r.height * 640]; };
    cvs.onpointerdown = e => { drag = { p: pos(e), r: rot, t: performance.now(), moved: 0 }; cvs.setPointerCapture(e.pointerId); };
    cvs.onpointermove = e => { if (!drag) return; const p = pos(e); const dx = p[0] - drag.p[0]; if (Math.abs(dx) > 4) drag.moved = 1; const nr = drag.r + dx * .006; vel = nr - rot; rot = nr; };
    cvs.onpointerup = e => {
      const p = pos(e), wasDrag = drag && drag.moved; drag = null; if (wasDrag) return;
      let best = null, bd = 30; for (const c of CITIES) { const [px, py, pz] = proj(c.lat, c.lon); if (pz < 0) continue; const d = Math.hypot(px - p[0], py - p[1]); if (d < bd) { bd = d; best = c; } }
      if (best) { sel = best; this.cityInfo(best); }
    };
  },
  cityInfo(c) {
    const un = c.rank <= G.rank, here = c.id === G.city; const km = Math.round(geoDist(CITY.def, c)); const ticket = Math.round((300 + km * .12) / 10) * 10;
    let h = `<b>${c.name}</b> · ${c.country}<br><small>${c.biome} city · ${c.N}×${c.N} blocks · ${km.toLocaleString()} km away · pay ×${(1 + cityIdx(c.id) * .18).toFixed(2)}${G.visited.includes(c.id) ? '<br>' + masteryText(c.id) : ''}</small><br>`;
    if (here) h += '<span class="tag on">You are here</span>';
    else if (!un) h += `<span class="tag">Unlocks at rank ${c.rank}</span>`;
    else if (G.mode === 'flight') h += '<span class="tag">Land first</span>';
    else { if (G.owned.includes('plane')) h += `<button id="flyBtn">Fly your plane</button> `; h += `<button id="tkBtn" ${G.cash < ticket ? 'disabled' : ''}>Ticket ${money(ticket)}</button>`; }
    $('cityInfo').innerHTML = h; $('cityInfo').scrollIntoView({ block: 'nearest' }); // the buttons would be below the fold in landscape
    if ($('flyBtn')) $('flyBtn').onclick = () => { if (G.order) { this.snack('Finish your order first.'); return; } this.closePanel(); this.enterCity(1); fade(() => startFlight(c, null)); };
    if ($('tkBtn')) $('tkBtn').onclick = () => { if (G.order) { this.snack('Finish your order first.'); return; } if (G.cash < ticket) return; G.cash -= ticket; this.closePanel(); this.enterCity(1); fade(() => { loadCity(c.id); toast('WELCOME TO ' + c.name.toUpperCase() + '<small>' + c.country + '</small>'); }); };
  },
};
function applySettings() {
  const s = G.settings;
  if (s.quality === 'auto') { R.auto = true; } else { R.auto = false; if (R.qi !== s.quality || R.scale !== QUALITY[s.quality].scale) { setQuality(s.quality); } }
  W.timeMode = s.time === 'auto' ? 'auto' : 'fixed'; if (s.time !== 'auto') W.tod = +s.time;
  W.mode = s.weather; if (s.weather !== 'auto') W.nextChange = 0;
  Audio2.setOn(!!s.sound); document.body.classList.toggle('slide', s.steer === 'slide');
}

// ---------------- HUD ----------------
const mini = $('mini').getContext('2d'); let phoneTick = 0;
const mm = s => { const neg = s < 0; s = Math.abs(Math.ceil(s)); return (neg ? '-' : '') + String((s / 60) | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function distLeft() { if (!G.target) return 0; let d = 0, p = [pl.x, pl.z]; for (let k = G.wp; k < G.route.length; k++) { d += Math.hypot(G.route[k][0] - p[0], G.route[k][1] - p[1]); p = G.route[k]; } return d; }
function drawMap(x, cx, cy, Rr, sc, round) {
  x.save(); x.beginPath(); if (round) x.arc(cx, cy, Rr, 0, 7); else x.rect(cx - Rr, cy - Rr * 1.05, Rr * 2, Rr * 2.1); x.clip();
  x.fillStyle = '#5d6577'; x.fillRect(cx - Rr * 1.5, cy - Rr * 1.5, Rr * 3, Rr * 3); x.translate(cx, cy); x.rotate(-Math.PI / 2 - pl.h); x.scale(sc, sc); x.translate(-pl.x, -pl.z);
  x.fillStyle = '#4a4f5c'; x.fillRect(EXT / 2 - 170, -170, 340, 166);
  for (const b of CITY.blocks) { x.fillStyle = b.park ? '#3f7046' : '#2f3644'; x.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); }
  if (G.target && (G.state === 'pickup' || G.state === 'deliver')) { x.strokeStyle = '#36c5ff'; x.lineWidth = 5 / sc; x.lineJoin = 'round'; x.beginPath(); x.moveTo(pl.x, pl.z); for (let k = G.wp; k < G.route.length; k++) x.lineTo(G.route[k][0], G.route[k][1]); x.stroke(); }
  const pin = (p, c) => { // destinations beyond the map edge stay visible on its rim
    const dx = p[0] - pl.x, dz = p[1] - pl.z, d = Math.hypot(dx, dz), m = (Rr - 10) / sc; if (d > m) p = [pl.x + dx / d * m, pl.z + dz / d * m];
    x.fillStyle = c; x.beginPath(); x.arc(p[0], p[1], 7 / sc, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2 / sc; x.stroke(); };
  for (const r of CITY.rests) { x.fillStyle = 'rgba(255,138,61,.6)'; x.beginPath(); x.arc(r.target[0], r.target[1], 3.5 / sc, 0, 7); x.fill(); }
  footMapPins(x, sc);
  const o = G.order || G.offer;
  if (o && ['offer', 'pickup', 'picking'].includes(G.state)) pin(o.from, '#ff8a3d'); if (o && o.type !== 'air' && ['offer', 'pickup', 'picking', 'deliver', 'dropping'].includes(G.state)) pin(o.to, '#4cd964'); if (o && o.to2) pin(o.to2, '#a6e9b2');
  x.restore(); x.save(); x.translate(cx, cy); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -9); x.lineTo(7, 7); x.lineTo(0, 3); x.lineTo(-7, 7); x.closePath(); x.fill(); x.strokeStyle = '#1a6dff'; x.lineWidth = 2; x.stroke(); x.restore();
}
function drawPhone() {
  const x = phoneT.x, Wd = 240; x.fillStyle = '#0f1115'; x.fillRect(0, 0, Wd, 432); x.fillStyle = '#fff'; x.font = '600 13px Inter,system-ui,sans-serif'; x.textAlign = 'left';
  const hh = Math.floor(W.tod), mn = Math.floor((W.tod % 1) * 60); x.fillText(String(hh).padStart(2, '0') + ':' + String(mn).padStart(2, '0'), 14, 20); x.textAlign = 'right'; x.fillText('5G ▮▮▮', Wd - 12, 20); x.textAlign = 'left';
  drawMap(x, Wd / 2, 135, Wd / 2 - 8, .9, false);
  const st = G.state, o = G.order || G.offer; x.fillStyle = st === 'pickup' || st === 'picking' ? '#ff8a3d' : st === 'offer' ? '#ffcc00' : '#4cd964'; x.fillRect(0, 262, Wd, 4);
  x.fillStyle = '#fff'; x.font = '800 19px Inter,system-ui,sans-serif'; x.fillText({ offer: 'NEW ORDER', pickup: 'PICK UP', picking: 'PICKING UP…', deliver: 'DELIVER', dropping: 'HANDING OVER…', done: 'DELIVERED ✓', idle: 'ONLINE' }[st] || '', 14, 295);
  x.font = '600 14px Inter,system-ui,sans-serif'; x.fillStyle = '#aab3c5'; x.fillText(o ? (st === 'deliver' || st === 'dropping' ? o.dropName : o.rest.name) : CITY.def.name, 14, 320);
  if (G.target && (st === 'pickup' || st === 'deliver')) { x.fillStyle = '#fff'; x.font = '900 34px Inter,system-ui,sans-serif'; x.fillText(Math.round(distLeft()) + ' m', 14, 368); }
  else { x.fillStyle = '#4cd964'; x.font = '900 34px Inter,system-ui,sans-serif'; x.fillText(o ? money(o.pay) : money(G.cash), 14, 368); }
  x.fillStyle = '#aab3c5'; x.font = '600 13px Inter,system-ui,sans-serif'; x.fillText(o ? o.rest.items.slice(0, 30) : 'Rank ' + G.rank + ' · ' + rankTitle(G.rank), 14, 398); phoneT.up();
}
let hudCache = {};
const setT = (id, v) => { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } };
function hud() {
  const st = G.state, fl = G.mode === 'flight';
  document.body.classList.toggle('flying', fl);
  setT('obj', fl ? (FL.landing ? 'Landing at ' + FL.to.name : 'Fly to ' + FL.to.name) : { offer: 'New order', pickup: 'Pick up from ' + (G.order ? G.order.rest.name : ''), picking: 'Loading order', deliver: 'Deliver to ' + (G.order ? G.order.cust : ''), dropping: 'Handing over', done: 'Order delivered!', idle: FOOT.on ? 'On foot · waiting for orders' : 'Waiting for orders…', boarding: 'Boarding plane' }[st] || '');
  const showT = !fl && (st === 'pickup' || st === 'deliver' || st === 'offer'); $('timer').style.visibility = showT ? 'visible' : 'hidden'; setT('timer', mm(G.timer)); $('timer').className = G.timer < 10 && showT ? 'low' : '';
  setT('dist', fl ? (FL.landing ? '' : FL.hoop + '/' + FL.route.length + ' rings passed') : (st === 'pickup' || st === 'deliver') ? Math.round(distLeft()) + ' m to go' + (G.order && G.order.style && st === 'deliver' ? ' · tips ' + money(G.order.style) : '') + (G.order && G.order.fresh < 99 ? (G.order.type === 'food' ? ' · fresh ' : ' · condition ') + Math.round(G.order.fresh) + '%' : '') : '');
  guideHud();
  if (G.cashShownFrom !== undefined && G.doneAt && G.t - G.doneAt < 1.2) setT('cash', fmt(lerp(G.cashShownFrom, G.cash, sstep((G.t - G.doneAt) / 1)))); else setT('cash', fmt(G.cash));
  setT('rankN', G.rank); setT('rankT', rankTitle(G.rank)); $('xpbar').style.width = (G.xp / xpNeed(G.rank) * 100).toFixed(1) + '%';
  setT('rating', rating().toFixed(1)); setT('orders', G.orders + (G.orders === 1 ? ' order' : ' orders')); { const r = RUSH.on(); if (hudCache.rush !== r) { hudCache.rush = r; $('cityName').classList.toggle('rush', r); } } setT('cityName', RUSH.on() ? RUSH.label() : CITY.def.name + ' · ' + (FOOT.on ? 'On foot' : pl.rental ? RENT_NAME[G.veh] || VEH(G.veh).name : VEH(G.veh).name));
  const oy = st === 'offer' ? 1 - sstep((G.t - G.offerT) / .35) : 1; $('offer').style.transform = `translateY(calc(${(oy * 100).toFixed(1)}% + ${(oy * 220).toFixed(0)}px))`;
  setT('ofTime', Math.ceil(G.timer) + 's'); $('ofBar').style.width = (st === 'offer' ? G.timer / 15 * 100 : 0) + '%';
  const ta = G.t - G.toastT; $('toast').style.opacity = ta < 2.6 ? Math.min(1, ta * 6) * (1 - sstep((ta - 2.1) / .5)) : 0; $('toast').style.transform = `scale(${ta < 2.6 ? 1 + .25 * Math.max(0, 1 - ta * 5) : 1})`;
  const pr = st === 'picking' || st === 'dropping'; $('prog').style.opacity = pr ? 1 : 0; setT('progtxt', st === 'picking' ? 'Collecting from ' + (G.order ? G.order.rest.name : '') + '…' : 'Handing over to ' + (G.order ? G.order.cust : '') + '…'); $('progbar').style.width = (pr ? G.dwell / 1.4 * 100 : 0) + '%';
  setT('kmh', Math.round(Math.abs(pl.v) * 3.6)); { const hp = FOOT.on || pl.rental ? 100 : 100 - Math.round(G.dmg[G.veh] || 0); setT('hp', hp < 100 ? '🔧 ' + hp + '%' : ''); } $('boostbar').style.width = (pl.boost * 100).toFixed(0) + '%';
  if (fl) { setT('alt', Math.round(pl.y) + ' m'); }
  for (const [id, on] of [['bG', pl.thr > .5], ['bB', pl.brk > .3], ['bL', pl.steer < -.3], ['bR', pl.steer > .3], ['bN', pl.boosting > .3]]) $(id).classList.toggle('on', !!on);
  if (fl) { setT('bG', '▲'); setT('bB', '▼'); } else { setT('bG', 'GAS'); setT('bB', 'BRAKE'); }
  // show the contract closest to done; the full list is in Career
  const top = G.contracts.reduce((a, c) => !a || c.p / c.n > a.p / a.n ? c : a, null), ctr = top && G.tut >= 5 ? `<small>CONTRACT</small>${top.label} <b>${top.k === 'earn' ? Math.floor(top.p / top.n * 100) + '%' : top.p + '/' + top.n}</b><div class="xp"><i style="width:${Math.min(100, top.p / top.n * 100).toFixed(0)}%"></i></div>` : '';
  if (hudCache.ctr !== ctr) { hudCache.ctr = ctr; $('ctr').innerHTML = ctr; $('ctr').style.display = ctr ? '' : 'none'; }
  if (!fl) { mini.clearRect(0, 0, 192, 192); drawMap(mini, 96, 96, 94, .55, true); }
  if ((phoneTick++) % 3 === 0 && !fl && G.camTP < .5) drawPhone(); // the handlebar phone is only visible in first person
  footHud();
  if (UI.fps) setT('fps', Math.round(R.fps) + ' fps · ' + R.q.name + ' ' + Math.round(R.scale * 100) + '%'); else setT('fps', '');
}

// ---------------- demo director (?demo=1) ----------------
const D = { hud: 0, title: 0, end: 0 };
function director(dt) {
  const t = G.t;
  if (t < 3.4) { CAM.aerMode = 'city'; CAM.aer = 1; G.camTP = 1; D.title = sstep(t / .6); }
  else if (t < 6.6) { CAM.aer = 1 - sstep((t - 3.4) / 3.0); G.camTP = 1; D.title = 1 - sstep((t - 3.4) / .8); }
  else if (t < 7.6) { CAM.aer = 0; G.camTP = 1 - sstep((t - 6.6) / 1.0); }
  else if (G.state !== 'done' && !G.outro) CAM.aer = 0;
  if (t > 7.0 && !G.offered) { G.offered = 1; startOffer(); }
  D.hud = sstep((t - 6.9) / .5);
  if (G.state === 'offer' && G.t - G.offerT > 1.7 && !G.tapT) { G.tapT = G.t; ev('tap'); }
  if (G.tapT && G.state === 'offer' && G.t - G.tapT > .25) accept();
  if (G.state === 'deliver') { const e = G.t - G.legStart; G.camTP = e > 2.6 && e < 7.4 ? sstep((e - 2.6) / .7) * (1 - sstep((e - 6.7) / .7)) : 0; }
  if (G.state === 'done') {
    const e = G.t - G.doneAt; if (e > 1.6) { G.outro = 1; CAM.aerMode = 'player'; CAM.aer = sstep((e - 1.6) / 2.2); D.hud = 1 - sstep((e - 1.8) / .6); D.end = sstep((e - 3.2) / .7); }
    if (e > 8.6) window.demoDone = true;
  }
}
function applyDemoUI() {
  $('hud').style.opacity = D.hud; $('title').style.opacity = D.title; $('end').style.opacity = D.end;
  $('eCash').textContent = money(G.lastPay || 0); const lt = G.lastTime || 0; $('eTime').textContent = ((lt / 60) | 0) + ':' + String(Math.round(lt % 60)).padStart(2, '0');
  const tp = $('tap'); if (G.tapT && G.t - G.tapT < .6) { const r = $('accept').getBoundingClientRect(); const k = (G.t - G.tapT) / .6; tp.style.left = (r.left + r.width / 2) + 'px'; tp.style.top = (r.top + r.height / 2) + 'px'; tp.style.opacity = 1 - k; tp.style.transform = `scale(${.6 + k * 1.2})`; } else tp.style.opacity = 0;
}

// ---------------- main loop ----------------
function step(dt) {
  const paused = UI.paused;
  if (G.pausedCls !== paused) { G.pausedCls = paused; document.body.classList.toggle('paused', paused); }
  if (!paused) {
    G.t += dt; updToasts();
    if (DEMO && G.mode !== 'flight') director(dt); else if (DEMO) { CAM.aer = 0; D.title = 0; D.hud = 1; }
    else if (G.mode === 'city') G.camTP += clamp(G.camTPgoal - G.camTP, -dt * 2.5, dt * 2.5);
    if (UI.intro) { const e = G.t - G.startAt; CAM.aer = 1 - sstep(e / 2.5); $('hud').style.opacity = sstep((e - 2) / .5); if (e > 2.6) { UI.intro = 0; CAM.aer = 0; if (!G.order) G.nextOffer = G.t + .5; } }
    updWeather(dt);
    if (G.mode === 'flight') updFlight(dt); else if (G.mode === 'city') { if (FOOT.on) updFoot(dt); else updPlayer(dt); }
    updProps(dt); updCars(dt); updPeds(dt); updGame(dt); updParticles(dt);
  }
  if (paused && !DEMO && (UI.pauseF = (UI.pauseF || 0) + 1) % 6 && R.drawnPaused === R.W + ':' + R.H) { Audio2.update(dt); return; } // paused: redraw rarely to save battery
  R.drawnPaused = paused ? R.W + ':' + R.H : ''; if (!paused) dynamicRes(dt);
  render(paused ? 0 : dt); if (G.mode !== 'menu' || DEMO) hud(); if (DEMO) applyDemoUI();
  Audio2.update(dt);
  if (!DEMO && (G.saveT = (G.saveT || 0) + dt) > 20) { G.saveT = 0; save(); }
}
window.advance = dt => { step(dt); return !!window.demoDone; }; window.G = G;

function boot() {
  loadSave(); ensureContracts();
  // demo / debug URL overrides
  if (DEMO) { G.tut = 5; G.cash = 1240; G.orders = 12; G.rank = 7; G.owned = VEHICLES.map(v => v.id); }
  if (QS.get('city')) G.city = QS.get('city');
  if (QS.get('veh') && VEH(QS.get('veh'))) { G.veh = QS.get('veh'); if (!G.owned.includes(G.veh)) G.owned.push(G.veh); }
  if (QS.get('time')) { const tm = { dawn: 6.5, noon: 12, sunset: 18.2, night: 22 }[QS.get('time')] ?? +QS.get('time'); W.tod = tm; W.timeMode = 'fixed'; }
  if (QS.get('weather')) { W.mode = QS.get('weather'); }
  const qp = QS.get('q');
  let qi = qp !== null ? +qp : (G.settings.quality === 'auto' ? (IS_MOBILE ? 1 : 2) : G.settings.quality);
  if (qp === null && G.settings.quality === 'auto' && IS_MOBILE && Math.min(screen.width, screen.height) * (devicePixelRatio || 1) > 1100 && !IS_IOS) qi = 1;
  R.q = QUALITY[qi]; R.qi = qi; R.scale = R.q.scale; R.auto = G.settings.quality === 'auto' && qp === null;
  initRenderResources(); rebuildPlayerMesh();
  loadCity(G.city);
  setQuality(qi, true);
  applySettings();
  if (QS.get('time')) { W.timeMode = 'fixed'; W.tod = { dawn: 6.5, noon: 12, sunset: 18.2, night: 22 }[QS.get('time')] ?? +QS.get('time'); }
  if (QS.get('weather')) { W.mode = QS.get('weather'); W.nextChange = 0; updWeather(0); W.rain = W.rainT; W.wet = W.rain > .1 ? 1 : 0; }
  G.camTPgoal = G.settings.cam || (VEH(G.veh).kind === 'four' ? 1 : 0); G.camTP = G.camTPgoal;
  UI.init(); bindFootControls(); G.myVeh = G.veh;
  if (DEMO) {
    document.body.classList.add('demo');
    G.mode = 'city'; G.state = 'idle'; G.nextOffer = 0; $('hud').style.opacity = 0; $('title').classList.remove('hide'); $('menuBtns').style.display = 'none';
    pl.x = 16; pl.z = 37.5; pl.h = 0;
    if (QS.has('flight')) { startFlight(CITIES[1], null); }
  } else {
    CAM.aerMode = 'city'; CAM.aer = 1; $('hud').style.opacity = 0;
    if (QS.has('flight')) { G.mode = 'city'; $('title').classList.add('hide'); startFlight(CITIES[1], null); CAM.aer = 0; $('hud').style.opacity = 1; }
    if (QS.has('play')) { UI.play(); }
    if (QS.has('foot')) { G.mode = 'city'; UI.intro = 0; CAM.aer = 0; $('hud').style.opacity = 1; startDismount(); FOOT.t = 9; updFoot(0); }
    let last = performance.now(), hidden = false;
    document.addEventListener('visibilitychange', () => { hidden = document.hidden; if (hidden) { save(); if (Audio2.ctx) Audio2.ctx.suspend(); } else { last = performance.now(); if (Audio2.ctx && G.settings.sound) Audio2.ctx.resume(); } });
    addEventListener('pagehide', save);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => 0); // ask the browser not to clear the career when space is low
    let bad = 0; // frames in a row that failed
    const loop = now => {
      requestAnimationFrame(loop); // first, so an error in one frame cannot freeze the game
      const dt = Math.min(.05, (now - last) / 1000); last = now; if (hidden || window.GL_LOST) return;
      try { step(dt); bad = 0; } catch (e) { console.error(e); if (++bad === 60) recover(); }
    };
    requestAnimationFrame(loop);
  }
  $('loading').classList.add('hide');
  if (!DEMO && G.mode === 'menu') {
    if (dailyReady()) UI.daily(); else if (depotStored() >= depotTotal() / 4 && depotStored() > 0) UI.snack('Your depots earned ' + money(depotStored()) + ' while you were away');
  }
}
// every frame is failing: start again from the saved career, but never in a reload loop
function recover() {
  let t = 0; try { t = +sessionStorage.recovered || 0; sessionStorage.recovered = Date.now(); } catch (e) { return; }
  if (Date.now() - t > 60000) location.reload();
}
boot();
// moments when swapping the vehicle under the player would break the animation or the flight
function busyRide() { return G.mode === 'flight' || pl.fallen > 0 || G.state === 'boarding' || G.state === 'picking' || G.state === 'dropping' || (FOOT.on && FOOT.phase !== 'walk'); }
// garage "Use"/"Buy": switch your own vehicle; when on foot or in a share ride, it is dropped off next to you
function garageUse(id) {
  G.myVeh = id;
  if (!FOOT.on && !pl.rental) { G.veh = id; return; }
  const o = FOOT.own; if (o) { const i = PROPS.solids.indexOf(o); if (i >= 0) PROPS.solids.splice(i, 1); }
  const v = VEH(id), L = v.kind === 'four' ? (id === 'truck' ? [4.7, 1.3] : [2.55, 1.05]) : [.95, .38];
  let x = pl.x + Math.cos(pl.h) * 3.5, z = pl.z + Math.sin(pl.h) * 3.5; if (!walkable(x, z)) { x = pl.x; z = pl.z; }
  const ent = { type: 'ride', x, z, y: 0, h: pl.h, hl: L[0], hw: L[1], m: null, ride: { id, own: true, paid: true } };
  if (FOOT.on) { PROPS.solids.push(ent); FOOT.own = ent; } else { const nx = pl.x - Math.sin(pl.h) * 6, nz = pl.z + Math.cos(pl.h) * 6; ent.x = walkable(nx, nz) ? nx : pl.x - Math.cos(pl.h) * 8; ent.z = walkable(nx, nz) ? nz : pl.z - Math.sin(pl.h) * 8; PROPS.solids.push(ent); FOOT.own = ent; }
  toast('DROPPED OFF<small>Your ' + v.name + ' is parked nearby</small>');
}
