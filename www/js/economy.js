"use strict";
// ============================================================================
// Delivery Rush — long-term economy: daily reward ladder and city depots
// (an endless money sink that raises pay and earns while the player is away).
// ============================================================================
const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

// ---------------- daily reward ----------------
const DAILY = [200, 300, 400, 600, 800, 1000, 3500]; // day 7 is worth more than the other six together
const dailyReady = () => G.tut >= 5 && dayKey() > (G.daily.last || '');
function dailyDay() { // which rung (0-6) is next; missing a day starts the ladder again
  const y = new Date(); y.setDate(y.getDate() - 1);
  return G.daily.last && G.daily.last >= dayKey(y) ? G.daily.n % 7 : 0;
}
const dailyCash = i => Math.round(DAILY[i] * rankMult() / 10) * 10;
function claimDaily() {
  if (!dailyReady()) return 0;
  const i = dailyDay(), c = dailyCash(i);
  G.cash += c; G.xpGain(40 + i * 20); if (i === 2 || i === 6) G.dmg = {}; // free service for every vehicle
  G.daily = { last: dayKey(), n: i + 1 }; Audio2.cash(); buzz([30, 40, 60]); save(); return c;
}

// ---------------- depots ----------------
const DEPOT_RANK = 3, DEPOT_MAX = 20, DEPOT_HOURS = 8;
const depotLv = id => G.depots[id] || 0;
const depotCost = id => Math.round(3000 * (1 + cityIdx(id) * .6) * Math.pow(1.55, depotLv(id)) / 100) * 100;
const depotRate = id => 150 * depotLv(id) * (1 + cityIdx(id) * .5); // ₹ per hour
const depotPay = id => 1 + .04 * depotLv(id);
const depotTotal = () => Object.keys(G.depots).reduce((a, id) => a + depotRate(id), 0);
function depotStored() {
  if (!G.depotT) return 0;
  const h = (Date.now() - G.depotT) / 3.6e6; if (h < 0) { G.depotT = Date.now(); return 0; } // clock was moved back
  return Math.floor(depotTotal() * Math.min(DEPOT_HOURS, h));
}
function collectDepots() {
  const n = depotStored(); if (n < 1) return 0;
  G.cash += n; G.stats.earned += n; G.depotT = Date.now(); Audio2.cash(); checkAch(); save(); return n;
}
function buyDepot(id) {
  const c = depotCost(id); if (G.rank < DEPOT_RANK || !G.visited.includes(id) || depotLv(id) >= DEPOT_MAX || G.cash < c) return false;
  collectDepots(); G.cash -= c; G.depots[id] = depotLv(id) + 1; if (!G.depotT) G.depotT = Date.now();
  Audio2.levelUp(); buzz(40); checkAch(); save(); return true;
}
function sanitizeEconomy(s) {
  G.daily = s.daily && typeof s.daily === 'object' && Number.isFinite(s.daily.n) ? { last: String(s.daily.last || ''), n: Math.max(0, s.daily.n | 0) } : { last: '', n: 0 };
  G.depots = {}; if (s.depots && typeof s.depots === 'object') for (const c of CITIES) { const l = s.depots[c.id] | 0; if (l > 0) G.depots[c.id] = Math.min(DEPOT_MAX, l); }
  G.depotT = Number.isFinite(s.depotT) ? s.depotT : 0;
}

// ---------------- panels ----------------
const ECON_UI = {
  daily() {
    const ready = dailyReady(), cur = dailyDay();
    let h = '<div class="days">' + DAILY.map((_, i) => `<div class="${i < cur ? 'got' : i === cur && ready ? 'now' : ''}${i === 6 ? ' big' : ''}"><small>Day ${i + 1}</small><b>${i < cur ? '✓' : money(dailyCash(i))}</b><small>+${40 + i * 20} XP${i === 2 || i === 6 ? '<br>free repairs' : ''}</small></div>`).join('') + '</div>';
    h += ready ? '<button id="claim" class="wide go">Claim day ' + (cur + 1) + '</button>' : `<p class="note">${G.tut < 5 ? 'Finish your first delivery to start collecting.' : 'Collected for today. Come back tomorrow for ' + money(dailyCash(cur)) + '.'}</p>`;
    this.openPanel('Daily reward', h);
    if (ready) $('claim').onclick = () => { const c = claimDaily(); this.daily(); if (c) this.snack('+' + money(c) + ' added to your wallet'); };
  },
  depots() {
    const st = depotStored(), total = depotTotal();
    let h = '<p class="note">Build a depot in every city you visit. Each level raises order pay there by 4% and earns money even while you are away.</p>';
    if (G.rank < DEPOT_RANK) h += `<div class="item locked"><div><b>Depots open at rank ${DEPOT_RANK}</b><small>You are rank ${G.rank}. Keep delivering.</small></div></div>`;
    if (total) h += `<div class="item"><div><b>${money(st)} waiting</b><small>${money(total)} an hour · stores up to ${DEPOT_HOURS} hours</small></div><button id="collect" ${st < 1 ? 'disabled' : ''}>Collect</button></div>`;
    h += '<div class="sect">Cities</div>';
    for (const c of CITIES) {
      const lv = depotLv(c.id), seen = G.visited.includes(c.id), cost = depotCost(c.id);
      const btn = !seen ? `<span class="tag">${G.rank < c.rank ? 'Rank ' + c.rank : 'Visit first'}</span>` : lv >= DEPOT_MAX ? '<span class="tag on">MAX</span>' : `<button data-depot="${c.id}" ${G.cash < cost || G.rank < DEPOT_RANK ? 'disabled' : ''}>${lv ? 'Upgrade' : 'Build'} ${money(cost)}</button>`;
      h += `<div class="item ${seen ? '' : 'locked'}"><div><b>${c.name}${lv ? ' · level ' + lv : ''}</b><small>${lv ? '+' + lv * 4 + '% pay · ' + money(depotRate(c.id)) + ' an hour' : c.country}</small></div>${btn}</div>`;
    }
    this.openPanel('Depots · ' + money(G.cash), h);
    if ($('collect')) $('collect').onclick = () => { const n = collectDepots(); this.depots(); if (n) this.snack('+' + money(n) + ' collected'); };
    $('panelBody').querySelectorAll('[data-depot]').forEach(b => b.onclick = () => { if (buyDepot(b.dataset.depot)) this.depots(); });
  },
  badges() { showGoal(); $('mDaily').classList.toggle('dot', dailyReady()); $('mDepots').classList.toggle('dot', depotStored() >= depotTotal() && depotTotal() > 0); }
};
