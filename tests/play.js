// Plays the real game in headless Chromium and fails on script errors, WebGL errors or broken game flow.
//   npm i --no-save playwright && npx playwright install chromium && node tests/play.js
// Runs are repeatable; SEED=2 node tests/play.js plays a different game.
// The draw loop is replaced by manual stepping, so minutes of play take seconds.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'www');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const IGNORE = /GPU stall|ReadPixels|AudioContext was not allowed|Service Worker registration blocked/;
const VETERAN = { cash: 1e6, rank: 60, orders: 50, ratingSum: 240, ratingN: 50, stats: { deliveries: 50 }, tut: 5, owned: ['cycle', 'scooter', 'moto', 'van', 'truck', 'plane'], daily: { last: '2999-01-01', n: 1 } };
let browser, base;

async function open(query, save, size = [390, 844]) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.stack || String(e)));
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !IGNORE.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await p.addInitScript(([s, seed]) => {
    if (s && !sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem('deliveryRush.save.v2', s); } // once, so a reload keeps what the game wrote
    let r = seed * 7919 + 1 | 0; Math.random = () => { r = r + 0x6D2B79F5 | 0; let t = Math.imul(r ^ r >>> 15, 1 | r); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    window.requestAnimationFrame = f => { window.nextFrame = f; return 0; };
  }, [save && JSON.stringify(save), +process.env.SEED || 1]);
  await p.goto(base + '?q=1&' + query);
  await p.waitForFunction(() => window.G && document.getElementById('loading').classList.contains('hide'), null, { timeout: 90000 });
  // ff(seconds): run the game logic without drawing
  await p.evaluate(() => { window.ff = (sec, dt = 1 / 30) => { const r = render; render = () => { computeCamera(dt); computeLighting(); }; try { for (let i = 0; i < sec / dt; i++) step(dt); } finally { render = r; } }; });
  return { p, errors, close: () => ctx.close() };
}
const ok = (c, m) => { if (!c) throw new Error(m); };

// Drives like a player: follows the route with left/right/gas/brake, avoids traffic and roadworks.
function drive(secs, want = 0, max = secs) { // drives for secs, then up to max while fewer than `want` deliveries are done
  const start = G.orders; let still = 0, at = [pl.x, pl.z];
  readInput = () => {
    const r = { thr: 0, brk: 0, st: 0, boost: 0 };
    if (!G.target || (G.state !== 'pickup' && G.state !== 'deliver')) { r.brk = pl.v > .3 ? 1 : 0; return r; }
    let w = G.route[G.wp], d = Math.hypot(w[0] - pl.x, w[1] - pl.z); if (d < 5 && G.route[G.wp + 1]) w = G.route[G.wp + 1];
    const e = wrapA(Math.atan2(w[1] - pl.z, w[0] - pl.x) - pl.h), fx = Math.cos(pl.h), fz = Math.sin(pl.h);
    r.st = Math.abs(e) < .05 ? 0 : Math.sign(e) * (Math.abs(e) < .3 ? .4 : 1);
    for (const o of PROPS.solids) { const ax = o.x - pl.x, az = o.z - pl.z, ah = ax * fx + az * fz, l = -ax * fz + az * fx; if (ah > 0 && ah < 16 && Math.abs(l) < 2.2) r.st = l >= 0 ? -.6 : .6; }
    if (still > 8 && still % 12 > 8) return { ...r, brk: 1, st: still % 24 > 12 ? .8 : -.8 }; // stuck: back out
    const left = distLeft(), max = Math.abs(e) > .5 ? 4 : left < 30 ? Math.max(1.2, left * .3) : d < 25 ? 7 : vehStats().top * .8;
    if (pl.v < max) r.thr = 1; else if (pl.v > max + 1) r.brk = 1;
    for (const q of cars) { const [cx, cz] = carPos(q), ax = cx - pl.x, az = cz - pl.z, ah = ax * fx + az * fz, l = Math.abs(-ax * fz + az * fx); if (ah > 0 && ah < 10 + pl.v * .6 && l < 2.1 && pl.v > q.v - 1) { r.thr = 0; r.brk = 1; } }
    return r;
  };
  for (let s = 0; s < secs * 2 || (G.orders - start < want && s < max * 2); s++) {
    ff(.5); if (G.state === 'offer') accept();
    for (const k of ['x', 'z', 'h', 'v']) if (!Number.isFinite(pl[k])) throw new Error('player ' + k + ' is ' + pl[k]);
    if (!Number.isFinite(G.cash) || G.cash < 0) throw new Error('cash is ' + G.cash);
    still = Math.hypot(pl.x - at[0], pl.z - at[1]) < 3 && (G.state === 'pickup' || G.state === 'deliver') ? still + 1 : 0; if (!still) at = [pl.x, pl.z];
    if (still > 60) { still = 0; const w = G.route[G.wp], d = Math.hypot(w[0] - pl.x, w[1] - pl.z), q = Math.min(1, 14 / d); pl.x += (w[0] - pl.x) * q; pl.z += (w[1] - pl.z) * q; } // half a minute in one place: squeeze past
  }
  return G.orders - start;
}

const TESTS = {
  async 'first delivery with the guide'() {
    const g = await open('time=noon&weather=clear'); await g.p.click('#play'); await g.p.evaluate(() => { ff(25); step(1 / 60); });
    ok(await g.p.evaluate(() => G.state) === 'offer', 'the first offer must wait for the player'); await g.p.click('#accept');
    ok(await g.p.evaluate(drive, 200) >= 1, 'no delivery'); ok(await g.p.evaluate(() => G.tut) === 5, 'guide not finished'); return g;
  },
  async 'first goal starts the ride, depots report earnings'() {
    let g = await open(''); await g.p.click('#goal'); ok(await g.p.evaluate(() => G.mode) === 'city', 'goal did not start the ride'); await g.close();
    g = await open('', { ...VETERAN, depots: { chaipur: 3 }, depotT: Date.now() - 4 * 3.6e6 }); ok((await g.p.textContent('#snack')).includes('depots earned'), 'no depot message'); return g;
  },
  async 'pause and every menu in each order state'() {
    const g = await open('time=noon', { ...VETERAN, owned: ['cycle', 'scooter'] }); await g.p.click('#play'); await g.p.evaluate(() => ff(4));
    for (const st of ['offer', 'pickup', 'picking', 'deliver', 'dropping']) {
      await g.p.evaluate(st => {
        G.order = G.offer = null; G.state = 'idle'; G.nextOffer = 0; startOffer(); if (st === 'offer') return; accept();
        const go = () => { pl.x = G.target[0]; pl.z = G.target[1]; pl.v = 0; ff(.3); };
        if (st === 'pickup') return; go(); if (st === 'picking') return; ff(8); if (st === 'deliver') return; go();
      }, st);
      await g.p.click('#btnMenu');
      for (const b of ['mDaily', 'mGarage', 'mDepots', 'mMap', 'mCareer', 'mSettings', 'mHelp']) { await g.p.click('#' + b); await g.p.evaluate(() => { ff(.2); onAndroidBack(); }); }
      ok(await g.p.evaluate(() => G.state) === st, st + ' changed while paused'); await g.p.click('#play'); await g.p.evaluate(() => ff(.1));
    }
    return g;
  },
  async 'swap vehicles, hop off and on'() {
    const g = await open('time=noon', VETERAN); await g.p.click('#play'); await g.p.evaluate(() => ff(4));
    for (const v of ['cycle', 'moto', 'van', 'truck', 'scooter']) {
      await g.p.evaluate(() => { G.order = null; G.state = 'idle'; UI.togglePause(); UI.garage(); }); await g.p.click(`[data-use=${v}]`);
      const r = await g.p.evaluate(() => { UI.togglePause(); ff(1); step(1 / 60); footAction(); ff(3); const off = FOOT.on; footAction(); ff(4); return [off, FOOT.on, G.veh]; });
      ok(r[0] && !r[1] && r[2] === v, v + ': ' + r);
    }
    return g;
  },
  async 'crashes spoil only an order that is on board'() {
    const g = await open('time=noon', { ...VETERAN, owned: ['scooter'] }); await g.p.click('#play');
    const r = await g.p.evaluate(() => { ff(4); G.order = null; G.state = 'idle'; startOffer(); accept(); crash(1, 'car'); fallOff(0, 5); const a = G.order.fresh; ff(4); G.timer = 99;
      pl.x = G.target[0]; pl.z = G.target[1]; pl.v = 0; for (let i = 0; i < 20 && G.state !== 'deliver'; i++) ff(.5); crash(1, 'car'); return [a, G.state, G.order.fresh]; });
    ok(r[0] === 100 && r[1] === 'deliver' && r[2] < 90, r.join()); return g;
  },
  async 'style tips, rush hour, medals and the next goal'() {
    const g = await open('time=noon&weather=clear', { ...VETERAN, rank: 5, cash: 9000, owned: ['scooter'], mastery: { chaipur: 9, nowhere: 5, dunes: 'x' } }); await g.p.click('#goal'); await g.p.evaluate(() => onAndroidBack()); await g.p.click('#play');
    const r = await g.p.evaluate(() => {
      ff(4); G.contracts = []; ensureContracts(); G.order = null; G.state = 'idle'; startOffer(); accept(); G.t = RUSH.next; ff(.1); const rush = RUSH.on(); G.order = null; G.state = 'idle'; startOffer(); accept(); const o = G.order, early = styleTip(.1);
      G.state = 'deliver'; G.timer = 60; setLeg(o.to); for (let i = 0; i < 40; i++) styleTip(.1); const cap = o.style === Math.round(o.pay * .5); crash(1, 'car'); const left = o.style;
      o.fresh = 100; const cash = G.cash; completeDelivery(); const medal = medalOf('chaipur'), paid = G.cash - cash; save(); const s = Store.load(); ff(3); hud(); return { rush, offer: o.rush, early, cap, half: left === Math.floor(Math.round(o.pay * .5) / 2), medal, paidAll: paid >= o.pay + left + 1000, saved: s.mastery.chaipur === 10 && !('nowhere' in s.mastery) && !('dunes' in s.mastery), hud: $('cityName').textContent.startsWith('Rush hour') };
    });
    ok(r.rush && r.offer && r.early === 0 && r.cap && r.half && r.medal === 1 && r.paidAll && r.saved && r.hud, JSON.stringify(r)); await g.p.evaluate(() => { ff(125); ok2 = RUSH.on(); }); ok(await g.p.evaluate(() => ok2) === false, 'rush hour never ends'); return g;
  },
  async 'an order with two stops'() {
    const g = await open('time=noon', { ...VETERAN, rank: 10, owned: ['scooter'] }); await g.p.click('#play');
    const r = await g.p.evaluate(() => { ff(4); G.order = null; G.state = 'idle'; for (let i = 0; i < 200; i++) { startOffer(); if (G.offer.to2) break; } const a = G.offer.cust; if (!G.offer.to2) return ['no two-stop offer']; accept();
      const go = s => { pl.x = G.target[0]; pl.z = G.target[1]; pl.v = 0; for (let i = 0; i < 40 && G.state !== s; i++) ff(.5); }; const n = G.orders; go('picking'); go('deliver'); const t1 = G.target; go('dropping'); go('deliver'); step(1 / 60); const mid = [G.orders - n, G.target !== t1, G.order.cust !== a, G.timer > 20]; go('dropping'); go('idle'); return [...mid, G.orders - n]; });
    ok(r.join() === '0,true,true,true,1', r.join()); return g;
  },
  async 'contracts for riding well'() {
    const g = await open('time=noon', { ...VETERAN, rank: 10, owned: ['scooter'] }); await g.p.click('#play');
    const r = await g.p.evaluate(() => { ff(4); G.contracts = [{ k: 'close', n: 2, p: 0, label: 'x', cash: 100, xp: 5 }, { k: 'clean', n: 1, p: 0, label: 'y', cash: 100, xp: 5 }, { k: 'rush', n: 1, p: 0, label: 'z', cash: 100, xp: 5 }]; G.order = null; G.state = 'idle'; startOffer(); accept(); G.state = 'deliver'; setLeg(G.order.to); G.order.rush = true;
      const has = k => G.contracts.some(c => 'xyz'.includes(c.label) && c.k === k), c0 = G.cash; closeCall(); const a = has('close'); closeCall(); const b = has('close'); pl.v = 10; updStyle(20); const c = has('clean'); const cash = G.cash - c0; completeDelivery(); return [a, b, c, cash, has('rush'), G.contracts.length]; });
    ok(r.join() === 'true,false,false,200,false,3', r.join()); return g;
  },
  async 'fly to another city'() {
    const g = await open('time=noon', VETERAN); await g.p.click('#play');
    await g.p.evaluate(() => { ff(4); G.offer = null; G.state = 'idle'; startFlight(CITIES[3], null); G.auto = true; ff(3); step(1 / 60); ff(200); G.auto = false; step(1 / 60); });
    ok(await g.p.evaluate(() => G.mode + G.city) === 'cityfjord', 'did not land'); return g;
  },
  async 'travel from the title screen, damaged save, reset career'() {
    let g = await open('', VETERAN); await g.p.evaluate(() => { UI.map(); UI.cityInfo(CITIES[2]); $('tkBtn').click(); }); await g.p.waitForTimeout(900);
    ok(await g.p.evaluate(() => { ff(3); return [G.mode, G.city, CAM.aer, $('hud').style.opacity].join(); }) === 'city,sakura,0,1', 'stuck after travelling');
    await g.p.evaluate(() => { save(); UI.career(); $('resetSave').click(); $('resetSave').click(); }); await g.p.waitForTimeout(2500);
    await g.p.waitForFunction(() => window.G && G.contracts.length); ok(await g.p.evaluate(() => G.rank) !== 60, 'career was not reset'); await g.close();
    g = await open('', { cash: null, rank: 'x', stats: { dist: null }, owned: 'no', contracts: [{ k: 'zz' }], upg: 3, depots: 7, daily: 'x' });
    ok(await g.p.evaluate(() => G.cash === 500 && G.rank === 1 && G.contracts.length === 3), 'damaged save not repaired'); return g;
  },
  async 'one broken frame does not stop the game, constant errors restart it'() {
    const g = await open('', VETERAN); await g.p.click('#play');
    const r = await g.p.evaluate(() => { const real = step; let n = 0; const run = k => { for (let i = 0; i < k; i++) nextFrame(performance.now() + i * 16); };
      step = () => { throw new Error('planned'); }; run(1); step = () => n++; run(5); window.old = 1; step = () => { throw new Error('planned'); }; run(60); return n; });
    ok(r === 5, 'game loop stopped'); await g.p.waitForFunction(() => !window.old && window.G && G.rank === 60, null, { timeout: 60000 });
    g.errors.splice(0, g.errors.length, ...g.errors.filter(e => !e.includes('planned'))); return g;
  },
  async 'landscape, night storm, every quality level'() {
    const g = await open('time=night&weather=storm', VETERAN, [844, 390]); await g.p.click('#play');
    for (let q = 0; q < 4; q++) await g.p.evaluate(q => { ff(3); setQuality(q); step(1 / 60); step(1 / 60); }, q); return g;
  },
};
for (const c of ['chaipur', 'dunes', 'sakura', 'fjord', 'costa', 'brickton', 'metro', 'savanna', 'lumiere', 'aurora', 'pacifica', 'nova'])
  TESTS['drive in ' + c] = async () => {
    const v = { sakura: 'truck', fjord: 'van', brickton: 'cycle', metro: 'moto', nova: 'moto' }[c] || 'scooter', g = await open('city=' + c + '&veh=' + v, VETERAN, [240, 360]);
    await g.p.evaluate(() => { G.owned = G.owned.filter(x => x !== 'plane'); UI.play(); ff(4); step(1 / 60); });
    const n = await g.p.evaluate(`(${drive})(300, 2, 900)`); await g.p.evaluate(() => step(1 / 60)); ok(n >= 2, 'only ' + n + ' deliveries'); return g;
  };

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0]))); fs.readFile(f.endsWith(path.sep) ? f + 'index.html' : f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'text/html' }); r.end(e ? '' : d); }); }).listen(0);
  await new Promise(r => srv.on('listening', r)); base = `http://localhost:${srv.address().port}/`;
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const names = Object.keys(TESTS).filter(n => !process.argv[2] || n.includes(process.argv[2])); let failed = 0;
  const worker = async () => { for (let n; (n = names.shift());) { try { const g = await TESTS[n](); await g.close(); ok(!g.errors.length, [...new Set(g.errors)].join('\n')); console.log('ok   ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).slice(0, 1200)); } } };
  await Promise.all([worker(), worker(), worker()]);
  await browser.close(); srv.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
