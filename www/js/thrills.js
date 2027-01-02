"use strict";
// ============================================================================
// Delivery Rush — reasons to keep riding: style tips, rush hour, city mastery
// and the "next goal" card on the menu.
// ============================================================================
function showPop(txt, bad) { const p = $('pop'); p.textContent = txt; p.classList.toggle('bad', !!bad); p.classList.remove('go'); void p.offsetWidth; p.classList.add('go'); }

// ---------------- style tips ----------------
// Close calls, speed pads and clean riding add to a tip that is paid at the door. A crash drops half of it.
const STYLE_CAP = .5, CLEAN_M = 150;
function styleTip(share) {
  const o = G.order; if (DEMO || !o || G.state !== 'deliver' || G.mode !== 'city' || o.type === 'air') return 0;
  const n = Math.min(Math.round(o.pay * STYLE_CAP) - (o.style || 0), Math.max(1, Math.round(o.pay * share)));
  if (n <= 0) return 0; o.style = (o.style || 0) + n; return n;
}
function dropTips() {
  const o = G.order; if (!o) return; o.clean = 0; if (G.state !== 'deliver' || !(o.style > 1)) return;
  const n = Math.ceil(o.style / 2); o.style -= n; showPop('Tips dropped −' + money(n), true);
}
function updStyle(dt) { // every 150 m ridden at speed without a crash
  const o = G.order; if (!o || G.state !== 'deliver' || FOOT.on || pl.fallen > 0 || pl.v < 6) return;
  o.clean = (o.clean || 0) + pl.v * dt; if (o.clean < CLEAN_M) return;
  o.clean -= CLEAN_M; const n = styleTip(.04); if (n) { showPop('Clean ride  +' + money(n) + ' tip'); bumpContract('clean'); }
}

// ---------------- rush hour ----------------
const RUSH = {
  next: 150, end: 0, pay: 1.5,
  on() { return G.t < this.end; },
  update() {
    if (DEMO || G.tut < 5 || G.t < this.next || this.on() || (G.state !== 'pickup' && G.state !== 'deliver')) return; // never over an order card
    this.end = G.t + 120; this.next = this.end + 300 + rnd() * 120;
    toastLater('RUSH HOUR<small>New orders pay +50% for 2 minutes</small>', () => Audio2.levelUp());
  },
  label() { return 'Rush hour ' + mm(this.end - G.t) + ' · pay +50%'; }
};

// ---------------- city mastery ----------------
const MEDALS = [[10, 'Bronze', 1000], [50, 'Silver', 6000], [150, 'Gold', 25000], [400, 'Diamond', 100000]];
const MEDAL_PAY = .03; // each medal raises order pay in its city for good
const cityCount = id => G.mastery[id] || 0;
const medalOf = id => MEDALS.filter(m => cityCount(id) >= m[0]).length; // 0 none … 4 diamond
const medalPay = id => 1 + MEDAL_PAY * medalOf(id);
function addMastery(id) {
  const a = medalOf(id); G.mastery[id] = cityCount(id) + 1; const b = medalOf(id); if (b === a) return;
  const m = MEDALS[b - 1], cash = Math.round(m[2] * (1 + cityIdx(id) * .18) / 10) * 10; G.cash += cash; G.stats.earned += cash;
  toastLater(`${m[1].toUpperCase()} IN ${CITIES[cityIdx(id)].name.toUpperCase()}<small>+${money(cash)} · orders here now pay +${b * 3}%</small>`, () => Audio2.levelUp());
}
function masteryText(id) {
  const n = cityCount(id), t = medalOf(id), nx = MEDALS[t];
  return (t ? MEDALS[t - 1][1] + ' medal · pay +' + t * 3 + '%' : 'No medal yet') + (nx ? ` · ${n}/${nx[0]} to ${nx[1]}` : ` · ${fmt(n)} deliveries`);
}
function masteryHtml() {
  return '<div class="sect">City mastery</div>' + CITIES.filter(c => G.visited.includes(c.id)).map(c => {
    const t = medalOf(c.id), nx = MEDALS[t], n = cityCount(c.id);
    return `<div class="item"><div><b>${c.name}</b><small>${masteryText(c.id)}</small>${nx ? `<div class="xp wide2"><i style="width:${(n / nx[0] * 100).toFixed(0)}%"></i></div>` : ''}</div><i class="medal m${t}">${t ? MEDALS[t - 1][1][0] : '·'}</i></div>`;
  }).join('');
}
function sanitizeMastery(s) {
  G.mastery = {}; if (s.mastery && typeof s.mastery === 'object') for (const c of CITIES) { const n = Math.floor(s.mastery[c.id]); if (n > 0 && Number.isFinite(n)) G.mastery[c.id] = n; }
}

// ---------------- next goal ----------------
// The goal closest to done: { txt, sub, k: progress 0-1, open: panel to show }
function nextGoal() {
  if (G.tut < 5) return { txt: 'Make your first delivery', sub: 'Tap RIDE to start', k: 0, open: 'play' };
  const L = [], can = VEHICLES.filter(v => !v.rental && v.rank <= G.rank && !G.owned.includes(v.id)).sort((a, b) => a.cost - b.cost)[0];
  if (can) L.push({ txt: (G.cash >= can.cost ? 'You can buy the ' : 'Save for the ') + can.name, sub: money(Math.min(G.cash, can.cost)) + ' of ' + money(can.cost), k: G.cash / can.cost, open: 'garage' });
  const un = [...CITIES.map(c => [c.rank, c.name, 'map']), ...VEHICLES.filter(v => !v.rental).map(v => [v.rank, v.name, 'garage'])].filter(u => u[0] > G.rank).sort((a, b) => a[0] - b[0])[0];
  if (un) L.push({ txt: `Reach rank ${un[0]} for ${un[1]}`, sub: `Rank ${G.rank} · ${fmt(xpNeed(G.rank) - G.xp)} XP to the next`, k: (G.rank - 1 + G.xp / xpNeed(G.rank)) / (un[0] - 1), open: 'career' });
  for (const c of G.contracts) L.push({ txt: c.label, sub: 'Contract · ' + money(c.cash) + ' reward', k: c.p / c.n, open: 'career' });
  const nx = MEDALS[medalOf(G.city)]; if (nx) L.push({ txt: `${nx[1]} medal in ${CITY.def.name}`, sub: `${cityCount(G.city)} of ${nx[0]} deliveries`, k: cityCount(G.city) / nx[0], open: 'career' });
  return L.sort((a, b) => b.k - a.k)[0] || null;
}
function showGoal() {
  const g = DEMO ? null : nextGoal(), b = $('goal'); b.style.display = g ? '' : 'none'; if (!g) return;
  $('goalT').textContent = g.txt; $('goalS').textContent = g.sub; $('goalB').style.width = (clamp(g.k, 0, 1) * 100).toFixed(0) + '%'; b.onclick = () => UI[g.open]();
}
