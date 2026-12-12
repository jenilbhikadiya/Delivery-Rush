"use strict";
// ============================================================================
// Delivery Rush — geometry builder, planet/city definitions, procedural city
// ============================================================================
const FACES = [[[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]], [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
[[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]], [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
[[0, 0, 1], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]]], [[0, 0, -1], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]]];

// Geometry builder. Vertices: pos3 nrm3 col3 mat1. Optional chunking by world xz.
class GB {
  constructor(chunk = 0) { this.chunk = chunk; this.parts = new Map(); this.M = M4.I(); this.key = 0; this.cur = this.part(0); }
  part(k) { let p = this.parts.get(k); if (!p) { p = { v: [], mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }; this.parts.set(k, p); } return p; }
  at(x, z) { if (this.chunk) { const k = (Math.floor(x / this.chunk) + 100) * 1000 + Math.floor(z / this.chunk) + 100; this.cur = this.part(k); } return this; }
  global() { this.cur = this.part(-1); return this; }
  vert(p, n, c, m) {
    const M = this.M; const x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], z = M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14];
    let nx = M[0] * n[0] + M[4] * n[1] + M[8] * n[2], ny = M[1] * n[0] + M[5] * n[1] + M[9] * n[2], nz = M[2] * n[0] + M[6] * n[1] + M[10] * n[2]; let l = Math.hypot(nx, ny, nz); if (!(l > 1e-6)) { nx = 0; ny = 1; nz = 0; l = 1; }
    const P = this.cur; P.v.push(x, y, z, nx / l, ny / l, nz / l, c[0], c[1], c[2], m);
    if (x < P.mn[0]) P.mn[0] = x; if (y < P.mn[1]) P.mn[1] = y; if (z < P.mn[2]) P.mn[2] = z;
    if (x > P.mx[0]) P.mx[0] = x; if (y > P.mx[1]) P.mx[1] = y; if (z > P.mx[2]) P.mx[2] = z;
  }
  box(cx, cy, cz, sx, sy, sz, col, m = 0, ao = .72) {
    for (const [n, cs] of FACES) {
      const P = cs.map(q => [cx + q[0] * sx / 2, cy + q[1] * sy / 2, cz + q[2] * sz / 2]);
      const C = cs.map(q => (q[1] < 0 && n[1] === 0) ? shade(col, ao) : col);
      for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[i], n, C[i], m);
    }
  }
  bx(cx, y, cz, sx, sy, sz, col, m = 0, ao) { this.box(cx, y + sy / 2, cz, sx, sy, sz, col, m, ao); }
  // tapered cylinder / cone along Y
  cone(cx, cy, cz, r0, r1, h, col, m = 0, seg = 10, caps = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (a, y, r) => [cx + Math.cos(a) * r, cy + y, cz + Math.sin(a) * r];
      const sl = (r0 - r1) / h; const n = V.norm([Math.cos(am), sl, Math.sin(am)]);
      const A = p(a0, -h / 2, r0), B = p(a0, h / 2, r1), Cc = p(a1, h / 2, r1), D = p(a1, -h / 2, r0);
      const cA = shade(col, .8);
      this.vert(A, n, cA, m); this.vert(B, n, col, m); this.vert(Cc, n, col, m); this.vert(A, n, cA, m); this.vert(Cc, n, col, m); this.vert(D, n, cA, m);
      if (caps) {
        if (r1 > 0) for (const q of [[cx, cy + h / 2, cz], Cc, B]) this.vert(q, [0, 1, 0], col, m);
        if (r0 > 0) for (const q of [[cx, cy - h / 2, cz], A, D]) this.vert(q, [0, -1, 0], col, m);
      }
    }
  }
  cyl(cx, cy, cz, r, h, col, m = 0, seg = 12) { this.cone(cx, cy, cz, r, r, h, col, m, seg); }
  sphere(cx, cy, cz, r, col, m = 0, seg = 8, sy = 1) {
    for (let i = 0; i < seg; i++) for (let j = 0; j < seg / 2; j++) {
      const f = (a, b) => { const th = a / seg * Math.PI * 2, ph = b / (seg / 2) * Math.PI; return [Math.cos(th) * Math.sin(ph), Math.cos(ph), Math.sin(th) * Math.sin(ph)]; };
      const q = [f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) { const d = q[k]; this.vert([cx + d[0] * r, cy + d[1] * r * sy, cz + d[2] * r], d, col, m); }
    }
  }
  with(M, fn) { const o = this.M; this.M = M4.mul(o, M); fn(); this.M = o; }
  build() {
    const out = [];
    for (const [k, p] of this.parts) {
      if (!p.v.length) continue;
      out.push(Object.assign(uploadMesh(new Float32Array(p.v)), { mn: p.mn, mx: p.mx, key: k }));
    }
    return this.chunk ? out : out[0];
  }
}
function uploadMesh(d) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
  gl.bindVertexArray(null);
  return { vao, b, n: d.length / 10 };
}
function freeMesh(m) { if (!m) return; gl.deleteBuffer(m.b); gl.deleteVertexArray(m.vao); }

// ---------------- palette ----------------
const C = {
  asph: hex('#3f4249'), walk: hex('#b5aea2'), dark: hex('#2b2d33'), lamp: [1.6, 1.3, .9],
  awn: ['#c0392b', '#16a085', '#e67e22', '#2c6fbb', '#27ae60', '#8e44ad', '#d4ac0d'].map(hex),
  trunk: hex('#6b4a2f'), skin: [hex('#c68a62'), hex('#8d5a3b'), hex('#e6b89c'), hex('#5a3a28')],
  carCols: ['#d6d9de', '#c0392b', '#1f3b73', '#222326', '#f2f2f2', '#7f8c8d', '#2e86c1', '#b9770e', '#145a32'].map(hex), glass: hex('#1c2530'),
  neon: [[2, .2, .8], [.2, 1.6, 2], [2, 1.2, .2], [.4, 2, .5], [1.8, .3, .3]]
};

// ---------------- planet: cities ----------------
// lat/lon used for the world map globe; biome drives the procedural style.
const CITIES = [
  { id: 'chaipur', name: 'Chaipur', country: 'India', lat: 19, lon: 73, rank: 1, N: 8, seed: 11, biome: 'tropical', cur: '₹',
    walls: ['#e9dcc0', '#d98e5f', '#9fc3d1', '#e6b7b0', '#b5d3b0', '#f0e6d0', '#c9a27a', '#d9cf9a', '#e8a87c'], ground: '#6f8f4a', tree: 'round', hMul: 1, rain: .35, coast: 0,
    rest: [['Biryani House', 'Chicken Biryani ×2 · Raita'], ['Chai Point', 'Masala Chai ×4 · Samosa'], ['Dosa Express', 'Masala Dosa · Filter Coffee'], ['Tandoor Tales', 'Butter Naan ×3 · Paneer Tikka'], ['Momo Station', 'Veg Momos ×2 · Chutney'], ['Pav Bhaji Co.', 'Pav Bhaji ×2 · Lassi'], ['Thali Junction', 'Gujarati Thali'], ['Kulfi Cart', 'Kulfi ×6']] },
  { id: 'dunes', name: 'Dunesville', country: 'UAE', lat: 25, lon: 55, rank: 6, N: 9, seed: 23, biome: 'desert', cur: '₹',
    walls: ['#e8d2a6', '#d8b98a', '#f1e3c6', '#c9a57a', '#e2c79b', '#bfa27e'], ground: '#d6b98a', tree: 'palm', hMul: 1.6, rain: .05, coast: 1,
    rest: [['Shawarma Sultan', 'Chicken Shawarma ×2'], ['Falafel Oasis', 'Falafel Wrap · Hummus'], ['Date Palace', 'Medjool Dates Box'], ['Mandi Majlis', 'Lamb Mandi'], ['Karak Corner', 'Karak Tea ×3'], ['Luqaimat Lane', 'Luqaimat ×12'], ['Grill Dunes', 'Mixed Grill'], ['Kunafa King', 'Kunafa ×2']] },
  { id: 'sakura', name: 'Sakura Bay', country: 'Japan', lat: 35, lon: 139, rank: 12, N: 10, seed: 37, biome: 'neon', cur: '₹',
    walls: ['#d7d9de', '#b9c2cc', '#e9e4dc', '#8e99a8', '#c4b8a8', '#a8b3bd'], ground: '#5f7f4a', tree: 'cherry', hMul: 1.8, rain: .45, coast: 2,
    rest: [['Ramen Rocket', 'Tonkotsu Ramen ×2'], ['Sushi Sprint', 'Omakase Box'], ['Gyoza Garage', 'Gyoza ×12'], ['Bento Bullet', 'Karaage Bento ×3'], ['Matcha Mode', 'Matcha Latte ×4'], ['Takoyaki Turbo', 'Takoyaki ×8'], ['Udon Union', 'Kitsune Udon'], ['Mochi Mail', 'Daifuku ×6']] },
  { id: 'fjord', name: 'Fjordheim', country: 'Norway', lat: 60, lon: 10, rank: 20, N: 9, seed: 41, biome: 'snow', cur: '₹',
    walls: ['#9b2c2c', '#e8e2d0', '#2f4f6f', '#c9a227', '#4f6f4f', '#d8d0c0'], ground: '#e8eef4', tree: 'pine', hMul: .8, rain: .55, coast: 3, snow: 1,
    rest: [['Salmon Sled', 'Smoked Salmon Plate'], ['Waffle Viking', 'Heart Waffles ×4'], ['Kanelbolle Kart', 'Cinnamon Buns ×6'], ['Reindeer Run', 'Bidos Stew'], ['Fiskesuppe Fast', 'Fish Soup ×2'], ['Brunost Bar', 'Brown Cheese Toast'], ['Aurora Café', 'Hot Cocoa ×4'], ['Troll Pizza', 'Elk Pizza']] },
  { id: 'costa', name: 'Costa Sol', country: 'Brazil', lat: -22, lon: -43, rank: 28, N: 10, seed: 53, biome: 'tropical', cur: '₹',
    walls: ['#f6d55c', '#3caea3', '#ed553b', '#f2e8cf', '#20639b', '#f7a072', '#9bc1bc'], ground: '#5d9b45', tree: 'palm', hMul: 1.3, rain: .4, coast: 0,
    rest: [['Feijoada Flash', 'Feijoada ×2'], ['Açaí Express', 'Açaí Bowl ×3'], ['Pão de Queijo Pro', 'Cheese Bread ×12'], ['Churrasco Chase', 'Picanha Platter'], ['Coxinha Corner', 'Coxinhas ×8'], ['Brigadeiro Bay', 'Brigadeiros ×20'], ['Moqueca Mile', 'Fish Moqueca'], ['Guaraná Go', 'Guaraná ×6']] },
  { id: 'brickton', name: 'Old Brickton', country: 'United Kingdom', lat: 51, lon: 0, rank: 36, N: 10, seed: 67, biome: 'brick', cur: '₹',
    walls: ['#8b3a2b', '#a0522d', '#7a3b2e', '#c8b89a', '#5c3a2e', '#9e6b4a'], ground: '#557a3e', tree: 'round', hMul: 1.1, rain: .7, coast: 0,
    rest: [['Fish & Chip Dash', 'Cod & Chips ×2'], ['Pie Express', 'Steak Pie · Mash'], ['Curry Mile', 'Chicken Tikka Masala'], ['Full English Fast', 'Breakfast Box'], ['Scone Sprint', 'Scones · Clotted Cream'], ['Sunday Roast Run', 'Roast Beef Dinner'], ['Pudding Post', 'Sticky Toffee ×2'], ['Tea Time Taxi', 'Afternoon Tea Set']] },
  { id: 'metro', name: 'Metro Prime', country: 'USA', lat: 40, lon: -74, rank: 45, N: 12, seed: 79, biome: 'modern', cur: '₹',
    walls: ['#8fa9bf', '#a7b8c4', '#7f9bb3', '#c9c3b6', '#6f7f8f', '#b0a89a', '#d9d4c7'], ground: '#5f7f4a', tree: 'round', hMul: 2.6, rain: .35, coast: 1,
    rest: [['Burger Blitz', 'Double Smash ×2 · Fries'], ['Pizza Pronto', 'Pepperoni Pie'], ['Taco Turbo', 'Tacos ×6'], ['Bagel Bolt', 'Lox Bagels ×4'], ['BBQ Boulevard', 'Brisket Plate'], ['Wing Warp', 'Hot Wings ×20'], ['Donut Drive', 'Donuts ×12'], ['Deli Dash', 'Pastrami Sub']] },
  { id: 'savanna', name: 'Savanna Point', country: 'Kenya', lat: -1, lon: 37, rank: 55, N: 9, seed: 83, biome: 'savanna', cur: '₹',
    walls: ['#c97b4a', '#e0b483', '#a35d3a', '#efd9b4', '#7d5a3c', '#d9a066'], ground: '#a8a04a', tree: 'acacia', hMul: 1.0, rain: .25, coast: 0,
    rest: [['Nyama Choma Now', 'Grilled Goat Platter'], ['Ugali Unlimited', 'Ugali · Sukuma Wiki'], ['Chapati Chase', 'Chapati ×6 · Beans'], ['Pilau Pit', 'Beef Pilau ×2'], ['Mandazi Mail', 'Mandazi ×10'], ['Samaki Swift', 'Fried Tilapia'], ['Chai Masai', 'Chai ×4'], ['Mango Rush', 'Mango Juice ×4']] },
  { id: 'lumiere', name: 'Lumière', country: 'France', lat: 48.8, lon: 2.3, rank: 65, N: 11, seed: 97, biome: 'classic', cur: '₹',
    walls: ['#e8e0cc', '#ddd3bd', '#cfc5ad', '#f0ead8', '#d6ccb4'], ground: '#5f8a45', tree: 'round', hMul: 1.0, rain: .4, coast: 0,
    rest: [['Croissant Courier', 'Croissants ×6'], ['Crêpe Craze', 'Nutella Crêpes ×3'], ['Baguette Bolt', 'Baguettes ×4 · Brie'], ['Bistro Blitz', 'Coq au Vin'], ['Macaron Mail', 'Macarons ×12'], ['Ratatouille Run', 'Ratatouille'], ['Fromage Flash', 'Cheese Board'], ['Éclair Express', 'Éclairs ×6']] },
  { id: 'aurora', name: 'Aurora Ridge', country: 'Canada', lat: 62, lon: -114, rank: 76, N: 10, seed: 101, biome: 'snow', cur: '₹',
    walls: ['#6b4a3a', '#a33', '#e8e2d0', '#3d5a6c', '#8c7a5b'], ground: '#eef3f7', tree: 'pine', hMul: .9, rain: .5, coast: 2, snow: 1,
    rest: [['Poutine Patrol', 'Poutine ×2'], ['Maple Mile', 'Pancakes · Maple Syrup'], ['Butter Tart Bus', 'Butter Tarts ×6'], ['Bannock Box', 'Bannock ×4'], ['Tourtière Truck', 'Meat Pie'], ['Nanaimo Now', 'Nanaimo Bars ×8'], ['Caribou Café', 'Hot Cider ×4'], ['Smoked Meat Sprint', 'Smoked Meat Sandwich']] },
  { id: 'pacifica', name: 'Pacifica', country: 'Australia', lat: -33.8, lon: 151, rank: 88, N: 11, seed: 113, biome: 'coastal', cur: '₹',
    walls: ['#f2f2ee', '#e8d8c0', '#9fc3d1', '#f6c28b', '#c9e4de', '#ffd6a5'], ground: '#6a9a45', tree: 'palm', hMul: 1.7, rain: .25, coast: 1,
    rest: [['Meat Pie Mate', 'Aussie Pies ×3'], ['Barbie Blitz', 'Snags ×6 · Onions'], ['Flat White Flyer', 'Flat Whites ×4'], ['Lamington Lane', 'Lamingtons ×8'], ['Fish Taco Surf', 'Fish Tacos ×4'], ['Avo Toast Air', 'Smashed Avo ×2'], ['Pavlova Post', 'Pavlova'], ['Barra Burger', 'Barramundi Burger']] },
  { id: 'nova', name: 'Nova Polis', country: 'Free City', lat: 10, lon: -150, rank: 100, N: 12, seed: 131, biome: 'future', cur: '₹',
    walls: ['#dfe6ee', '#a9b8c8', '#c4d3e0', '#8fa3b8', '#eef2f6'], ground: '#4a6a5a', tree: 'cherry', hMul: 3.0, rain: .3, coast: 3,
    rest: [['Synth Sushi', 'Holo Rolls ×8'], ['Orbit Noodles', 'Zero-G Ramen'], ['Quantum Tacos', 'Tacos ×∞'], ['Fusion Reactor', 'Plasma Curry'], ['Byte Burgers', 'Burger.exe ×2'], ['Neon Bao', 'Bao Buns ×6'], ['Cryo Creamery', 'Nitro Ice Cream'], ['Photon Pizza', 'Light Slice ×4']] },
];

// ---------------- vehicles ----------------
// kind: 'two' (leaning two-wheeler), 'four' (car-like), 'plane'
const VEHICLES = [
  { id: 'cycle', name: 'City Cycle', kind: 'two', rank: 1, cost: 0, top: 10, acc: 3.4, steer: 2.1, grip: 1, cap: 1, maxKg: 6, desc: 'Silent and free. +30% eco tip, only short trips (under 700 m).', eco: 1, maxDist: 700 },
  { id: 'scooter', name: 'Scooter 110', kind: 'two', rank: 1, cost: 0, top: 16.5, acc: 5, steer: 1.75, grip: 1, cap: 1, maxKg: 10, desc: 'Your reliable starter ride for food orders.' },
  { id: 'moto', name: 'Street 250', kind: 'two', rank: 8, cost: 9000, top: 27, acc: 7.5, steer: 1.9, grip: 1.1, cap: 2, maxKg: 25, desc: 'Fast motorbike. Handles food and small parcels.' },
  { id: 'van', name: 'Cargo Van', kind: 'four', rank: 16, cost: 32000, top: 22, acc: 4.8, steer: 1.25, grip: .9, cap: 4, maxKg: 400, desc: 'Bulk orders, catering and parcels up to 400 kg.' },
  { id: 'truck', name: 'Heavy Truck', kind: 'four', rank: 30, cost: 120000, top: 18, acc: 3.0, steer: .95, grip: .85, cap: 8, maxKg: 4000, desc: 'Freight runs worth big money. Wide turns, slow brakes.' },
  { id: 'plane', name: 'Cargo Plane', kind: 'plane', rank: 6, cost: 45000, top: 75, acc: 9, steer: .6, grip: 1, cap: 99, maxKg: 20000, desc: 'Intercity air cargo between airports. Unlocks travel across the planet.' },
];
const VEH = id => VEHICLES.find(v => v.id === id);

// ---------------- city generation ----------------
const S = 40, RW = 12, H = RW / 2;
let N = 8, EXT = 320;
const CITY = { def: null, chunks: [], global: null, blocks: [], rests: [], spots: [], landmark: null, airport: null, signs: null };

function treeMesh(g, x, z, s, type, rng, snow) {
  const lv = type === 'cherry' ? [hex('#f4a7c0'), hex('#f7b8cf'), hex('#e993b0')] : type === 'pine' ? [hex('#2f5d3a'), hex('#36683f'), hex('#284f33')] : type === 'acacia' ? [hex('#7a8a3a'), hex('#6b7d34')] : [hex('#4e8a3a'), hex('#5e9b40'), hex('#3f7a35'), hex('#6aa548')];
  const l = lv[(rng() * lv.length) | 0];
  if (type === 'palm') {
    g.with(M4.chain(M4.T(x, 0, z), M4.RZ((rng() - .5) * .25)), () => {
      g.cone(0, 3 * s, 0, .22 * s, .15 * s, 6 * s, hex('#8a6a45'), 0, 6);
      for (let k = 0; k < 6; k++) g.with(M4.chain(M4.T(0, 6 * s, 0), M4.RY(k / 6 * 6.28 + rng()), M4.RZ(-.45)), () => g.box(1.3 * s, 0, 0, 2.8 * s, .08, .55 * s, hex('#3f8a3a'), 0, .9));
    });
  } else if (type === 'pine') {
    g.bx(x, .2, z, .3 * s, 1.4 * s, .3 * s, C.trunk);
    for (let k = 0; k < 3; k++) g.cone(x, (1.6 + k * 1.4) * s, z, (1.9 - k * .5) * s, .15 * s, 2 * s, snow && k === 2 ? hex('#e8f0f4') : l, 0, 8);
    if (snow) g.cone(x, 5.1 * s, z, .7 * s, .05, .8 * s, hex('#f4f8fb'), 0, 8);
  } else if (type === 'acacia') {
    g.cone(x, 1.6 * s, z, .2 * s, .14 * s, 3.2 * s, C.trunk, 0, 6);
    g.cone(x, 3.5 * s, z, 2.8 * s, 2.2 * s, .7 * s, l, 0, 10);
  } else if (type === 'cactus') {
    g.cyl(x, 1.2 * s, z, .3 * s, 2.4 * s, hex('#4f7d3a'), 0, 8); g.cyl(x + .5 * s, 1.5 * s, z, .18 * s, 1 * s, hex('#4f7d3a'), 0, 6);
  } else {
    g.bx(x, 0.2, z, .28 * s, 2.2 * s, .28 * s, C.trunk);
    g.sphere(x, 3.2 * s, z, 1.6 * s, l, 0, 8, .85);
    g.sphere(x + .5 * s, 3.9 * s, z - .3 * s, 1.1 * s, shade(l, 1.1), 0, 6, .9);
  }
}

function generateCity(def) {
  // free previous
  for (const c of CITY.chunks) freeMesh(c); freeMesh(CITY.global);
  const rng = mulberry(def.seed * 7919 + 1);
  N = def.N; EXT = N * S;
  const g = new GB(S * 2);
  const walls = def.walls.map(hex), ground = hex(def.ground);
  const snow = !!def.snow;
  const blocks = [], rests = [], spots = [];
  // restaurant blocks spread over city: deterministic picks
  const restBlocks = [];
  while (restBlocks.length < 8) {
    const bi = (rng() * N) | 0, bj = (rng() * N) | 0;
    if (restBlocks.some(r => Math.abs(r[0] - bi) + Math.abs(r[1] - bj) < 2)) continue;
    restBlocks.push([bi, bj]);
  }
  const lmBlock = [(N / 2 - 1) | 0, (N / 2) | 0];
  const center = (N - 1) / 2;
  const roofC = snow ? hex('#eef3f7') : null;

  function building(x0, z0, x1, z1, h, out, col, opts = {}) {
    const pick = a => a[(rng() * a.length) | 0];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0 - .8, d = z1 - z0 - .8;
    g.at(cx, cz);
    const style = def.biome;
    if (style === 'future' && h > 30 && rng() < .5) {
      // tapered tower
      g.bx(cx, .2, cz, w, 3.4, d, shade(col, .55), 15);
      g.with(M4.T(cx, 0, cz), () => { for (let k = 0; k < 4; k++) { const s = 1 - k * .18; g.bx(0, 3.5 + k * h / 4, 0, w * s, h / 4, d * s, col, 1); g.bx(0, 3.5 + (k + 1) * h / 4 - .3, 0, w * s + .3, .3, d * s + .3, [.3, 1.4, 2], 16); } });
      g.cyl(cx, 3.5 + h + 4, cz, .15, 8, hex('#bbbbbb'), 13, 6);
      return;
    }
    // facade material by city style and height
    let fm = 1;
    if (style === 'brick') fm = rng() < .8 ? 20 : 1;
    else if (style === 'modern' || style === 'future') fm = h > 28 ? 22 : rng() < .5 ? 21 : 1;
    else if (style === 'neon') fm = h > 30 ? 22 : rng() < .6 ? 21 : 1;
    else if (style === 'snow') fm = rng() < .35 ? 20 : 1;
    else if (style === 'coastal' || style === 'tropical') fm = h > 34 ? 22 : rng() < .25 ? 21 : 1;
    else if (style === 'desert') fm = h > 30 ? 22 : 1;
    if (fm === 22) col = hex(pick(['#5f7f99', '#4c6a80', '#7d95a8', '#3e5566', '#8aa0ae']));
    if (fm === 20) col = hex(pick(['#8b3a2b', '#a0522d', '#7a3b2e', '#9e5b3a', '#6e3a2a', '#b5654a']));
    if (fm === 21) col = hex(pick(['#b9b4aa', '#a9a49a', '#c8c2b5', '#9a978f']));
    g.bx(cx, .2, cz, w, h, d, col, fm);
    g.bx(cx, .2, cz, w + .25, 3.4, d + .25, shade(col, .5), 15);
    g.bx(cx, 3.5, cz, w + .35, .35, d + .35, fm === 22 ? hex('#2b3238') : shade(col, 1.12), fm === 22 ? 13 : 0);
    // roof slab + parapet walls + cornice
    const rc2 = roofC || hex('#6a6862');
    g.bx(cx, h + .2, cz, w, .25, d, rc2, 18);
    const pc = fm === 22 ? hex('#3a4148') : shade(col, .92), pt = .25, ph = fm === 22 ? 1.2 : .9;
    g.bx(cx, h + .2, cz - d / 2 + pt / 2, w + .1, ph, pt, pc, fm === 22 ? 13 : 0); g.bx(cx, h + .2, cz + d / 2 - pt / 2, w + .1, ph, pt, pc, fm === 22 ? 13 : 0);
    g.bx(cx - w / 2 + pt / 2, h + .2, cz, pt, ph, d, pc, fm === 22 ? 13 : 0); g.bx(cx + w / 2 - pt / 2, h + .2, cz, pt, ph, d, pc, fm === 22 ? 13 : 0);
    if (fm !== 22) g.bx(cx, h - .1, cz, w + .4, .3, d + .4, shade(col, 1.15));
    // balconies on residential facades
    if ((fm === 1 || fm === 20) && h < 40 && rng() < .45) {
      const rail = hex('#2a2c30'), slab = hex('#cfcac0');
      for (let y = 3.7 + 3.2; y < h - 2; y += 3.2) for (let u = x0 + .4 + 1.3; u < x1 - .4 - 1; u += 5.2) {
        if (out.nz) { g.bx(u, y, z0 + .4 - .55, 2.2, .14, 1.1, slab); g.bx(u, y + .14, z0 + .4 - 1.08, 2.2, .9, .05, rail, 13); }
        if (out.pz) { g.bx(u, y, z1 - .4 + .55, 2.2, .14, 1.1, slab); g.bx(u, y + .14, z1 - .4 + 1.08, 2.2, .9, .05, rail, 13); }
      }
    }
    // ledges every few floors on tall buildings
    if (h > 18) for (let y = 3.7 + 3.2 * 4; y < h - 2; y += 3.2 * 4) g.bx(cx, y - .15, cz, w + .2, .22, d + .2, shade(col, 1.08));
    // awnings
    const aw = opts.awn || C.awn[(rng() * C.awn.length) | 0];
    if (out.nz) g.bx(cx, 2.9, z0 + .4 - .8, w * .85, .18, 1.6, aw); if (out.px) g.bx(x1 - .4 + .8, 2.9, cz, 1.6, .18, d * .85, aw);
    if (out.nx) g.bx(x0 + .4 - .8, 2.9, cz, 1.6, .18, d * .85, aw); if (out.pz) g.bx(cx, 2.9, z1 - .4 + .8, w * .85, .18, 1.6, aw);
    // AC units / balconies on facades
    if (h > 10 && rng() < .6) for (let k = 0; k < 6; k++) {
      const y = 5 + ((rng() * (h - 7) / 3.2) | 0) * 3.2;
      if (out.nz) g.bx(x0 + .4 + rng() * w, y, z0 + .4 - .35, .9, .6, .5, hex('#d0d3d6'), 13);
      if (out.px) g.bx(x1 - .4 + .35, y, z0 + .4 + rng() * d, .5, .6, .9, hex('#d0d3d6'), 13);
    }
    if (style === 'classic' || style === 'brick') {
      // mansard / pitched roof
      g.with(M4.T(cx, h + .8, cz), () => { g.cone(0, .9, 0, Math.min(w, d) * .62, Math.min(w, d) * .3, 1.8, snow ? roofC : hex(style === 'brick' ? '#5a3a30' : '#5d6670'), 18, 4); });
      for (let k = 0; k < 2; k++) g.bx(cx + (rng() - .5) * w * .6, h + .8, cz + (rng() - .5) * d * .6, .7, 2.4, .7, hex('#6b4a3a'));
    } else {
      // roof stuff: water tank, HVAC, stair hut
      g.cyl(cx + (rng() - .5) * w * .5, h + 1.4, cz + (rng() - .5) * d * .5, .85, 1.6, hex('#2d2f33'), 13, 10);
      g.bx(cx + (rng() - .5) * w * .6, h + .8, cz + (rng() - .5) * d * .6, 1.4, .9, 1.1, hex('#9aa0a6'), 13);
      if (rng() < .5) g.bx(cx - w * .2, h + .8, cz + d * .15, w * .35, 2.6, d * .3, shade(col, .95), 1);
      if (h > 40 && rng() < .6) { g.cyl(cx, h + 6, cz, .12, 10, hex('#c0c0c0'), 13, 6); g.bx(cx, h + 11, cz, .3, .3, .3, [2, .2, .1], 10); }
    }
    // neon signs (neon/future/modern biomes)
    if ((style === 'neon' || style === 'future' || (style === 'modern' && rng() < .3)) && rng() < .7 && out.nz) {
      const nc = C.neon[(rng() * C.neon.length) | 0];
      const sh = 2 + rng() * 5; g.bx(x0 + .4 + w * (.15 + rng() * .5), 5 + rng() * Math.max(1, h - 12), z0 + .4 - .5, .5, sh, .2, nc, 16);
    }
    if (style === 'neon' && out.nz && rng() < .5) g.bx(cx, 3.95, z0 + .4 - .15, w * .7, .6, .1, C.neon[(rng() * 5) | 0], 16);
  }

  for (let bi = 0; bi < N; bi++) for (let bj = 0; bj < N; bj++) {
    const x0 = bi * S + H, x1 = (bi + 1) * S - H, z0 = bj * S + H, z1 = (bj + 1) * S - H;
    g.at((x0 + x1) / 2, (z0 + z1) / 2);
    g.bx((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, .2, z1 - z0, C.walk, 14, .7);
    const ix0 = x0 + 3, ix1 = x1 - 3, iz0 = z0 + 3, iz1 = z1 - 3, mx = (ix0 + ix1) / 2, mz = (iz0 + iz1) / 2;
    const ri = restBlocks.findIndex(r => r[0] === bi && r[1] === bj);
    const isLm = bi === lmBlock[0] && bj === lmBlock[1];
    const dc = Math.hypot(bi - center, bj - center) / (N / 2);
    if (isLm || (ri < 0 && rng() < .12)) {
      blocks.push({ bi, bj, x0, z0, x1, z1, park: 1 });
      g.bx(mx, .2, mz, ix1 - ix0 + 4, .08, iz1 - iz0 + 4, snow ? hex('#eef3f7') : ground, 5);
      g.bx(mx, .28, mz, ix1 - ix0 + 4, .02, 2, hex('#c8b48a'), 18); g.bx(mx, .28, mz, 2, .02, iz1 - iz0 + 4, hex('#c8b48a'), 18);
      if (isLm) { landmark(g, mx, mz, def); }
      else {
        g.cyl(mx, .6, mz, 2.4, .7, hex('#a9a39a'), 0, 16); g.cyl(mx, .66, mz, 2.0, .7, hex('#4aa3c9'), 12, 16);
        g.cyl(mx, 1.4, mz, .25, 1.6, hex('#a9a39a'), 0, 8);
        for (let k = 0; k < 10; k++) { const x = lerp(ix0, ix1, rng()), z = lerp(iz0, iz1, rng()); if (Math.abs(x - mx) < 2.5 || Math.abs(z - mz) < 2.5) continue; treeMesh(g, x, z, .9 + rng() * .5, def.tree, rng, snow); }
        for (const [bx2, bz2] of [[mx - 6, mz + 1.6], [mx + 6, mz - 1.6]]) { g.bx(bx2, .2, bz2, 2, .45, .5, hex('#7a5232')); }
      }
      continue;
    }
    blocks.push({ bi, bj, x0, z0, x1, z1 });
    const lay = ri >= 0 ? 0 : rng(); const lots = [];
    if (lay < .55) lots.push([ix0, iz0, mx, mz], [mx, iz0, ix1, mz], [ix0, mz, mx, iz1], [mx, mz, ix1, iz1]);
    else if (lay < .8) lots.push([ix0, iz0, mx, iz1], [mx, iz0, ix1, iz1]); else lots.push([ix0, iz0, ix1, iz1]);
    lots.forEach((L, k) => {
      const out = { nx: L[0] === ix0, px: L[2] === ix1, nz: L[1] === iz0, pz: L[3] === iz1 };
      let col = walls[(rng() * walls.length) | 0];
      if (ri >= 0 && k === 0) {
        const rc = hex(['#e07b3c', '#d35454', '#3b8ea5', '#7d5ba6', '#4a9e5c', '#c98d26', '#d0527a', '#5b7bd5'][ri]);
        building(L[0], L[1], L[2], L[3], 8.5, out, rc, { awn: hex('#c0392b') });
        const tx = (L[0] + L[2]) / 2;
        rests.push({ i: ri, name: def.rest[ri][0], items: def.rest[ri][1], bi, bj, target: [tx, bj * S], sign: [tx, 4.9, L[1] + .4 - .45], col: rc });
        // outdoor tables
        g.at(tx, L[1]);
        for (const dx of [-3, 3]) { const x = tx + dx, z = bj * S + H + 1.6; g.cyl(x, .6, z, .5, .08, hex('#f0f0f0'), 0, 10); g.bx(x, .2, z, .08, .4, .08, C.dark); g.bx(x, .2, z, .06, 2.4, .06, C.dark); g.cone(x, 2.5, z, 1.2, .1, .4, C.awn[ri % 7], 0, 8); }
        return;
      }
      let h = (7 + rng() * 13 + Math.max(0, 1 - dc) * rng() * 22) * def.hMul;
      if (lots.length === 1) h += (10 + rng() * 20) * def.hMul;
      if (def.biome === 'desert' && dc > .5) h = Math.min(h, 12);
      building(L[0], L[1], L[2], L[3], h, out, col);
      // customer door spots on outward faces
      if (out.nz) spots.push([(L[0] + L[2]) / 2, bj * S]);
      if (out.pz) spots.push([(L[0] + L[2]) / 2, (bj + 1) * S]);
      if (out.nx) spots.push([bi * S, (L[1] + L[3]) / 2]);
      if (out.px) spots.push([(bi + 1) * S, (L[1] + L[3]) / 2]);
    });
  }
  // roads
  for (let j = 0; j <= N; j++) for (let i = -1; i <= N; i++) {
    const a = i < 0 ? -200 : i * S + H, b = i >= N ? EXT + 200 : (i + 1) * S - H;
    g.at((a + b) / 2, j * S); g.bx((a + b) / 2, -.1, j * S, b - a, .1, RW, C.asph, 2);
    g.at(j * S, (a + b) / 2); g.bx(j * S, -.1, (a + b) / 2, RW, .1, b - a, C.asph, 3);
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { g.at(i * S, j * S); g.bx(i * S, -.1, j * S, RW, .1, RW, C.asph, 4); }
  // street furniture: lamps (positions must match the analytic lamps in the shader), trees, benches, bins
  for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) for (const sd of [-1, 1]) for (const t of [-.3, .3]) {
    for (const ax of [0, 1]) {
      const al = (i + .5) * S + t * S, ac = j * S + sd * (H + .7); const x = ax ? ac : al, z = ax ? al : ac;
      g.at(x, z);
      if ((j === 0 && sd < 0) || (j === N && sd > 0)) { if (rng() < .5) treeMesh(g, x, z, 1.1, def.tree, rng, snow); continue; }
      g.bx(x, .2, z, .16, 6, .16, C.dark, 13); const ox = ax ? -sd * 1.3 : 0, oz = ax ? 0 : -sd * 1.3;
      g.bx(x + ox / 2, 6, z + oz / 2, ax ? 1.4 : .12, .12, ax ? .12 : 1.4, C.dark, 13); g.bx(x + ox, 5.82, z + oz, ax ? .5 : .3, .12, ax ? .3 : .5, C.lamp, 8);
      if (rng() < .35) { const k = t > 0 ? -.13 : .13; treeMesh(g, ax ? ac : al + k * S, ax ? al + k * S : ac, .8 + rng() * .3, def.tree, rng, snow); }
      else if (rng() < .2) g.bx(ax ? ac : al + 4, .2, ax ? al + 4 : ac, ax ? .5 : 1.6, .5, ax ? 1.6 : .5, hex('#6b4a2f'));
      else if (rng() < .15) g.cyl(ax ? ac : al - 3, .65, ax ? al - 3 : ac, .3, .9, hex('#3d5a3d'), 13, 8);
    }
  }
  // traffic lights at intersections (decorative)
  CITY.signals = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    g.at(i * S, j * S);
    for (const [dx, dz] of [[H + .4, H + .4], [-H - .4, -H - .4]]) {
      const x = i * S + dx, z = j * S + dz;
      if (x < 0 || x > EXT || z < 0 || z > EXT) continue;
      g.bx(x, .2, z, .14, 4.4, .14, C.dark, 13); g.bx(x, 3.3, z, .32, 1.1, .32, hex('#1a1b1e'), 13);
      CITY.signals.push([x, z, Math.sign(dx)]);
    }
  }
  // ---- global (outskirts) ----
  g.global();
  const gc = snow ? hex('#e9eff4') : ground;
  g.bx(EXT / 2, -.45, EXT / 2, 4000, .3, 4000, gc, 5);
  // coast: water on one side
  if (def.coast) {
    const side = def.coast - 1;
    const wc = hex('#1e4a5a');
    const cxw = side === 0 ? EXT + 900 : side === 1 ? -900 : EXT / 2, czw = side === 2 ? EXT + 900 : side === 3 ? -1000 : EXT / 2;
    if (side < 2) g.bx(cxw, -.35, czw, 1500, .3, 4000, wc, 12); else g.bx(cxw, -.35, czw, 4000, .3, 1500, wc, 12);
  }
  // hills / mountains ring + skyline
  for (let k = 0; k < 90; k++) {
    const a = k / 90 * Math.PI * 2 + rng() * .05, r = 700 + rng() * 500;
    const x = EXT / 2 + Math.cos(a) * r, z = EXT / 2 + Math.sin(a) * r;
    if (k % 3 === 0) { const w = 30 + rng() * 50; g.bx(x, 0, z, w, (25 + rng() * 110) * def.hMul, w * (.6 + rng() * .6), hex('#8d9bb0'), 1, .9); }
    else {
      const mh = 60 + rng() * 170; const mcol = def.biome === 'desert' ? hex('#c9a77a') : snow ? hex('#dfe7ee') : hex('#80937f');
      g.cone(x * 1.3 - EXT * .15, mh / 2 - 1, z * 1.3 - EXT * .15, 260 + rng() * 200, snow || mh > 180 ? 14 : 40, mh, mcol, 5, 9);
      if (mh > 190 && !snow) g.cone(x * 1.3 - EXT * .15, mh - 20, z * 1.3 - EXT * .15, 30, 4, 40, hex('#eef2f5'), 0, 7);
    }
  }
  // airport south of the city
  const ap = { x: EXT / 2, z: -110, pickup: [EXT / 2, -40] };
  g.bx(EXT / 2, -.12, -66, 340, .1, 120, hex('#55585e'), 18);
  g.bx(EXT / 2, -.1, -150, 600, .1, 40, hex('#34363b'), 2);
  for (let k = -14; k <= 14; k++) g.bx(EXT / 2 + k * 20, -.04, -150, 9, .02, .6, hex('#e8e8e8'), 0);
  for (let k = -28; k <= 28; k++) { g.bx(EXT / 2 + k * 10, .02, -131, .4, .3, .4, [2, 1.6, .6], 8); g.bx(EXT / 2 + k * 10, .02, -169, .4, .3, .4, [2, 1.6, .6], 8); }
  g.bx(EXT / 2 - 90, 0, -95, 60, 14, 24, hex('#c9d2dc'), 1); g.bx(EXT / 2 - 90, 0, -83, 60.4, 4, .4, hex('#1c2530'), 7);
  g.bx(EXT / 2 + 110, 0, -100, 8, 30, 8, hex('#d9dde2'), 1); g.bx(EXT / 2 + 110, 30, -100, 12, 5, 12, hex('#1c2530'), 7); g.bx(EXT / 2 + 110, 35, -100, 13, .6, 13, hex('#d9dde2'));
  // hangar
  g.with(M4.T(EXT / 2 + 40, 0, -100), () => { g.with(M4.RX(Math.PI / 2), () => g.cone(0, 0, 0, 12, 12, 30, hex('#9aa4ae'), 13, 12, false)); });
  ap.signPos = [EXT / 2 - 90, 16, -82.9];
  CITY.airport = ap;

  const built = g.build();
  CITY.chunks = built.filter(m => m.key !== -1);
  CITY.global = built.find(m => m.key === -1);
  CITY.def = def; CITY.blocks = blocks; CITY.rests = rests; CITY.spots = spots;
  buildSigns(rests, def);
}

function landmark(g, x, z, def) {
  const b = def.biome;
  g.at(x, z);
  if (b === 'tropical' && def.id === 'chaipur') { // gateway arch
    const c = hex('#d9a46a');
    g.bx(x - 8, .2, z, 4, 18, 4, c, 1); g.bx(x + 8, .2, z, 4, 18, 4, c, 1); g.bx(x, 18, z, 22, 5, 5, c, 0); g.bx(x, 23, z, 16, 2, 4, shade(c, .9));
    g.sphere(x, 25, z, 2.4, c, 0, 10);
  } else if (b === 'desert') { // tall spire
    g.cone(x, 45, z, 6, .6, 90, hex('#c9d6e3'), 1, 6); g.cone(x, 95, z, .6, .05, 12, hex('#e0e0e0'), 13, 6);
    for (let k = 0; k < 6; k++) g.cone(x, 8 + k * 14, z, 7 - k * .8, 6 - k * .8, 1, [.3, 1.2, 2], 16, 6);
  } else if (b === 'neon') { // torii + pagoda
    const r = hex('#c0392b');
    g.bx(x - 5, .2, z - 8, 1, 9, 1, r); g.bx(x + 5, .2, z - 8, 1, 9, 1, r); g.bx(x, 9, z - 8, 14, .8, 1.4, hex('#222')); g.bx(x, 7.6, z - 8, 11, .5, .8, r);
    for (let k = 0; k < 5; k++) { const s = 1 - k * .15; g.bx(x, k * 4.5 + .2, z + 3, 8 * s, 3.4, 8 * s, hex('#e8dcc8'), 1); g.cone(x, k * 4.5 + 4, z + 3, 7.5 * s, 4 * s, 1.2, hex('#3d3d3d'), 0, 4); }
  } else if (b === 'snow') { // stave church / lighthouse
    g.cyl(x, 12, z, 3, 24, hex('#e8e2d0'), 1, 12); for (let k = 0; k < 3; k++) g.cyl(x, 4 + k * 8, z, 3.05, 1.5, hex('#b03030'), 0, 12);
    g.cyl(x, 25.5, z, 2.2, 3, hex('#1c2530'), 7, 12); g.bx(x, 25, z, .8, .8, .8, [3, 2.6, 1.6], 8); g.cone(x, 28.5, z, 2.8, .2, 3, hex('#b03030'), 0, 12);
  } else if (b === 'brick') { // clock tower
    g.bx(x, .2, z, 6, 40, 6, hex('#c8b089'), 1); g.bx(x, 30, z, 6.6, 6, 6.6, hex('#b39a72'));
    for (const [dx, dz] of [[0, -3.35], [0, 3.35], [-3.35, 0], [3.35, 0]]) g.bx(x + dx, 31.5, z + dz, dx ? .1 : 3.6, 3.6, dz ? .1 : 3.6, [1.8, 1.6, 1.1], 16);
    g.cone(x, 44, z, 4.5, .2, 8, hex('#3d4a3d'), 0, 4);
  } else if (b === 'modern') { // skyscraper with spire
    g.bx(x, .2, z, 12, 120, 12, hex('#9fb3c8'), 1); g.bx(x, 120, z, 9, 20, 9, hex('#a9bccf'), 1); g.cyl(x, 150, z, .4, 40, hex('#d0d0d0'), 13, 6);
  } else if (b === 'classic') { // lattice tower
    for (let k = 0; k < 10; k++) { const s = 1 - k / 11; g.bx(x, k * 7, z, 16 * s * s + 1, .6, 16 * s * s + 1, hex('#6b5a45'), 13); for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.bx(x + dx * (8 * s * s), k * 7, z + dz * (8 * s * s), .8, 7, .8, hex('#6b5a45'), 13); }
    g.cyl(x, 75, z, .3, 10, hex('#6b5a45'), 13, 6); g.bx(x, 80, z, .5, .5, .5, [2, 1.6, 1], 8);
  } else if (b === 'savanna') { // giant baobab
    g.cone(x, 6, z, 4, 3, 12, hex('#8a7058'), 0, 10); g.sphere(x, 14, z, 8, hex('#6b7d34'), 0, 10, .45);
  } else if (b === 'coastal') { // shell opera house
    for (let k = 0; k < 4; k++) g.with(M4.chain(M4.T(x - 9 + k * 6, 0, z), M4.RZ(.5)), () => g.cone(0, 6, 0, 6, .5, 14, hex('#f4f1ea'), 11, 3));
  } else if (b === 'future') { // orbital ring tower
    g.cyl(x, 50, z, 2.5, 100, hex('#dfe6ee'), 13, 10);
    for (let k = 0; k < 24; k++) { const a = k / 24 * 6.28; g.bx(x + Math.cos(a) * 14, 70, z + Math.sin(a) * 14, 4, .8, 4, [.3, 1.5, 2.2], 16); }
    g.sphere(x, 100, z, 6, hex('#c4d3e0'), 7, 12);
  } else { // ferris wheel
    for (let k = 0; k < 16; k++) { const a = k / 16 * 6.28; g.bx(x + Math.cos(a) * 14, 16 + Math.sin(a) * 14, z, 1.6, 1.6, 1.6, C.awn[k % 7], 0); }
    g.bx(x - 3, 0, z, .8, 16, .8, hex('#ddd'), 13); g.bx(x + 3, 0, z, .8, 16, .8, hex('#ddd'), 13);
  }
}

// restaurant signs: one 1024x512 atlas (2 cols x 4 rows of 512x128)
function buildSigns(rests, def) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640; const x = c.getContext('2d');
  rests.forEach((r, i) => {
    const ox = (i % 2) * 512, oy = ((i / 2) | 0) * 128;
    const g2 = x.createLinearGradient(0, oy, 0, oy + 128); const col = r.col; const cs = `rgb(${col.map(v => v * 255 | 0)})`;
    g2.addColorStop(0, cs); g2.addColorStop(1, `rgb(${col.map(v => v * 150 | 0)})`); x.fillStyle = g2; x.fillRect(ox, oy, 512, 128);
    x.strokeStyle = '#ffd34d'; x.lineWidth = 8; x.strokeRect(ox + 6, oy + 6, 500, 116);
    x.fillStyle = '#fff'; let fs = 60; x.font = `900 ${fs}px "Archivo Black",Inter,sans-serif`;
    while (x.measureText(r.name.toUpperCase()).width > 470 && fs > 20) { fs -= 2; x.font = `900 ${fs}px "Archivo Black",Inter,sans-serif`; }
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(r.name.toUpperCase(), ox + 256, oy + 68);
  });
  // airport sign row
  x.fillStyle = '#123'; x.fillRect(0, 512, 1024, 128); x.fillStyle = '#fff'; x.font = '900 64px Inter,sans-serif'; x.textAlign = 'center'; x.fillText(def.name.toUpperCase() + ' AIRPORT', 512, 580);
  if (!CITY.signs) {
    CITY.signs = gl.createTexture();
  }
  gl.bindTexture(gl.TEXTURE_2D, CITY.signs); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
}

// ---------------- vehicle meshes (forward +x) ----------------
// Extrude a closed side-view profile (x forward, y up; CCW) across the car's width.
// hw(i) gives the half-width at each profile vertex (tapering the roofline). Smooth normals for curved panels.
function extrude(g, pts, hw, col, mat, smoothDeg = 50) {
  const n = pts.length, en = [];
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; en.push([dy / l, -dx / l]); }
  const cosT = Math.cos(smoothDeg * Math.PI / 180);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = pts[i], b = pts[j], e = en[i];
    const na = (e[0] * en[(i - 1 + n) % n][0] + e[1] * en[(i - 1 + n) % n][1]) > cosT ? V.norm([e[0] + en[(i - 1 + n) % n][0], e[1] + en[(i - 1 + n) % n][1], 0]) : [e[0], e[1], 0];
    const nb = (e[0] * en[j][0] + e[1] * en[j][1]) > cosT ? V.norm([e[0] + en[j][0], e[1] + en[j][1], 0]) : [e[0], e[1], 0];
    const ha = hw(i), hb = hw(j);
    const A = [a[0], a[1], ha], B = [b[0], b[1], hb], C2 = [b[0], b[1], -hb], D = [a[0], a[1], -ha];
    const sh = a[1] < .45 && b[1] < .45 ? shade(col, .7) : col;
    g.vert(A, na, sh, mat); g.vert(B, nb, sh, mat); g.vert(C2, nb, sh, mat); g.vert(A, na, sh, mat); g.vert(C2, nb, sh, mat); g.vert(D, na, sh, mat);
  }
  let cx = 0, cy = 0; for (const p of pts) { cx += p[0] / n; cy += p[1] / n; }
  let chw = 0; for (let i = 0; i < n; i++) chw += hw(i) / n;
  for (const sd of [1, -1]) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; const P = [[cx, cy, chw * sd], [pts[i][0], pts[i][1], hw(i) * sd], [pts[j][0], pts[j][1], hw(j) * sd]];
    const ord = sd > 0 ? [0, 1, 2] : [0, 2, 1];
    for (const k of ord) { const p = P[k]; const lowc = p[1] < .45 ? shade(col, .78) : col; g.vert(p, [0, 0, sd], lowc, mat); }
  }
}
const CAR_T = {
  sedan: { body: [[-2.25, .28], [2.2, .28], [2.33, .45], [2.29, .68], [2.0, .82], [1.0, .92], [-1.5, .98], [-2.15, .93], [-2.33, .72], [-2.3, .42]], cab: [[1.02, .9], [.22, 1.38], [-.95, 1.42], [-1.62, .97]], hw: .9, chw: [.84, .7], wf: 1.38, wr: -1.42, r: .34, L: 4.6, W: 1.9 },
  hatch: { body: [[-1.95, .3], [1.9, .3], [2.02, .46], [1.97, .7], [1.66, .86], [.8, .95], [-1.86, 1.0], [-1.99, .76], [-1.99, .42]], cab: [[.85, .93], [.08, 1.42], [-1.58, 1.46], [-1.88, .99]], hw: .86, chw: [.8, .68], wf: 1.22, wr: -1.3, r: .32, L: 4.0, W: 1.8 },
  suv: { body: [[-2.3, .42], [2.25, .42], [2.36, .6], [2.33, .95], [2.0, 1.08], [1.1, 1.15], [-2.2, 1.18], [-2.36, 1.0], [-2.36, .55]], cab: [[1.12, 1.13], [.45, 1.72], [-2.0, 1.74], [-2.22, 1.17]], hw: .96, chw: [.9, .8], wf: 1.45, wr: -1.5, r: .4, L: 4.7, W: 2.0 },
  pickup: { body: [[-2.6, .45], [2.4, .45], [2.5, .62], [2.46, .95], [2.1, 1.08], [1.2, 1.12], [-2.6, 1.12], [-2.66, .62]], cab: [[1.2, 1.1], [.6, 1.7], [-.62, 1.72], [-.78, 1.12]], hw: .97, chw: [.9, .82], wf: 1.65, wr: -1.75, r: .42, L: 5.3, W: 2.0, bed: 1 },
  sports: { body: [[-2.2, .24], [2.2, .24], [2.36, .38], [2.27, .54], [1.6, .7], [.5, .8], [-1.8, .86], [-2.25, .76], [-2.31, .4]], cab: [[.62, .78], [-.18, 1.14], [-1.1, 1.15], [-1.88, .85]], hw: .95, chw: [.86, .66], wf: 1.4, wr: -1.4, r: .34, L: 4.6, W: 1.95 },
};
CAR_T.taxi = CAR_T.sedan;
function carMesh(col, type = 'sedan') {
  const g = new GB(), tyre = hex('#121212'), rim = hex('#a7adb4'), blk = hex('#0e0f11'), chrome = hex('#c9ccd0');
  const wheel = (x, z, r = .36, w = .26) => g.with(M4.chain(M4.T(x, r, z), M4.RX(Math.PI / 2)), () => {
    g.cyl(0, 0, 0, r, w, tyre, 17, 14); g.cyl(0, z > 0 ? -w / 2 - .005 : w / 2 + .005, 0, r * .66, .02, rim, 13, 12);
    for (let k = 0; k < 5; k++) g.with(M4.RY(k / 5 * 6.283), () => g.box(r * .33, z > 0 ? -w / 2 - .012 : w / 2 + .012, 0, r * .55, .02, .07, chrome, 13));
  });
  const T = CAR_T[type];
  if (T) {
    const hw = T.hw;
    extrude(g, T.body, i => T.body[i][1] > .85 ? hw * .95 : T.body[i][1] < .35 ? hw * .97 : hw, col, 11);
    extrude(g, T.cab, i => T.cab[i][1] > T.cab[0][1] + .2 ? T.chw[1] : T.chw[0], C.glass, 7);
    // roof cap in body colour
    const c = T.cab; const rf = [[c[1][0] - .05, c[1][1] - .02], [c[2][0] + .02, c[2][1] - .02], [c[2][0] + .02, c[2][1] + .035], [c[1][0] - .05, c[1][1] + .03]];
    extrude(g, rf, () => T.chw[1] + .015, col, 11, 10);
    // pillars
    const bx = (c[1][0] + c[2][0]) / 2 + .05;
    for (const sd of [1, -1]) {
      g.bx(bx, c[0][1], sd * (T.chw[0] - .02), .1, c[1][1] - c[0][1], .04, col, 11);
      // wheel arches (dark shadow discs) + door seams + handles + mirrors
      for (const wx of [T.wf, T.wr]) g.with(M4.chain(M4.T(wx, T.r, sd * (hw + .004)), M4.RX(Math.PI / 2)), () => g.cyl(0, 0, 0, T.r * 1.2, .01, blk, 17, 14));
      g.bx(bx, .4, sd * (hw + .003), .02, .5, .01, shade(col, .45), 0);
      if (type !== 'sports' && type !== 'hatch') g.bx(bx - 1.2, .45, sd * (hw * .99 + .003), .02, .45, .01, shade(col, .45), 0);
      g.bx(bx + .45, .78, sd * (hw + .01), .16, .04, .02, chrome, 13); g.bx(bx - .7, .78, sd * (hw * .99 + .01), .16, .04, .02, chrome, 13);
      g.bx(c[0][0] - .1, c[0][1] - .02, sd * (T.chw[0] + .14), .16, .1, .2, col, 11); g.bx(c[0][0] - .1, c[0][1] + .02, sd * (T.chw[0] + .22), .02, .08, .12, C.glass, 7);
    }
    const f = T.body[2][0], rb = T.body[T.body.length - 1][0], yb = T.body[0][1];
    // front: headlights, grille, bumper, plate
    for (const sd of [1, -1]) { g.bx(f - .06, T.body[3][1] - .14, sd * (hw - .26), .1, .1, .36, [1.6, 1.55, 1.4], 9); g.bx(f - .05, yb + .16, sd * (hw - .2), .08, .06, .2, [1.3, .9, .3], 9); }
    g.bx(f - .02, yb + .2, 0, .06, .2, hw * .9, blk, 17); g.bx(f, yb - .02, 0, .1, .16, hw * 1.95, hex('#1e1f22'), 17);
    g.bx(f + .04, yb + .03, 0, .02, .11, .5, hex('#f2f2f2'), 0);
    // rear: tail lights, bumper, plate
    for (const sd of [1, -1]) g.bx(rb - .02, T.body[T.body.length - 2][1] - .1, sd * (hw - .24), .08, .12, .42, [1.4, .08, .06], 10);
    g.bx(rb - .04, yb - .02, 0, .1, .18, hw * 1.95, hex('#1e1f22'), 17); g.bx(rb - .07, yb + .22, 0, .02, .11, .5, hex(type === 'taxi' ? '#f7d23a' : '#f2f2f2'), 0);
    for (const x of [T.wf, T.wr]) for (const z of [hw - .08, -(hw - .08)]) wheel(x, z, T.r, .24);
    if (T.bed) { g.bx(-1.7, 1.12, hw - .06, 1.8, .38, .1, col, 11); g.bx(-1.7, 1.12, -(hw - .06), 1.8, .38, .1, col, 11); g.bx(-2.6, 1.12, 0, .1, .38, hw * 2, col, 11); g.bx(-1.7, 1.0, 0, 1.8, .12, hw * 1.8, blk, 17); }
    if (type === 'taxi') { g.bx((c[1][0] + c[2][0]) / 2, c[1][1] + .05, 0, .7, .2, .28, [1.6, 1.4, .3], 16); g.bx(.2, .62, hw + .01, 1.6, .12, .01, hex('#111'), 0); g.bx(.2, .62, -hw - .01, 1.6, .12, .01, hex('#111'), 0); }
    if (type === 'sports') { g.bx(rb + .15, .98, 0, .3, .04, hw * 1.8, blk, 17); for (const sd of [1, -1]) g.bx(rb + .2, .85, sd * .6, .06, .14, .05, blk, 17); }
  } else if (type === 'auto') {
    const y = hex('#f4c20d'), gr = hex('#1d7a3a');
    extrude(g, [[-1.3, .3], [.9, .3], [1.25, .55], [1.25, 1.0], [-1.3, 1.0]], () => .67, gr, 11);
    extrude(g, [[-1.3, 1.0], [1.2, 1.0], [1.1, 1.85], [.6, 2.05], [-1.3, 2.05]], i => i >= 2 ? .66 : .68, y, 11);
    g.bx(-.1, 1.15, .69, 1.6, .7, .02, C.glass, 7); g.bx(-.1, 1.15, -.69, 1.6, .7, .02, C.glass, 7); g.bx(1.2, 1.25, 0, .02, .6, 1.1, C.glass, 7);
    wheel(1.0, 0, .3, .18); for (const z of [.6, -.6]) wheel(-.8, z, .3, .18); g.bx(1.3, .8, 0, .05, .2, .2, [1.6, 1.5, 1.2], 9); g.bx(-1.31, .6, .5, .04, .12, .15, [1.4, .1, .08], 10); g.bx(-1.31, .6, -.5, .04, .12, .15, [1.4, .1, .08], 10);
  } else if (type === 'bus') {
    const cr = hex('#efe3c8');
    extrude(g, [[-5.05, .35], [5, .35], [5.12, .6], [5.12, 2.7], [4.95, 3.1], [-4.95, 3.1], [-5.07, 2.8], [-5.07, .6]], i => i === 4 || i === 5 ? 1.2 : 1.27, col, 11);
    g.bx(.2, 1.5, 1.275, 9.2, 1.05, .02, C.glass, 7); g.bx(.2, 1.5, -1.275, 9.2, 1.05, .02, C.glass, 7); g.bx(5.13, 1.3, 0, .02, 1.3, 2.2, C.glass, 7);
    g.bx(.2, 2.65, 1.28, 10, .35, .01, cr, 0); g.bx(.2, 2.65, -1.28, 10, .35, .01, cr, 0);
    for (let k = -4; k <= 4; k++) { g.bx(k * 1.05, 1.5, 1.285, .06, 1.05, .01, blk, 0); g.bx(k * 1.05, 1.5, -1.285, .06, 1.05, .01, blk, 0); }
    for (const x of [3.4, -3.2]) for (const z of [1.1, -1.1]) wheel(x, z, .5, .3);
    for (const z of [.85, -.85]) { g.bx(5.1, .8, z, .06, .2, .4, [1.6, 1.5, 1.2], 9); g.bx(-5.07, .8, z, .06, .25, .3, [1.4, .1, .08], 10); }
    g.bx(5.13, 2.85, 0, .05, .3, 1.6, [1.6, 1, .2], 16);
  } else if (type === 'van') {
    extrude(g, [[-2.5, .35], [2.45, .35], [2.55, .6], [2.5, 1.05], [1.6, 1.6], [1.3, 2.4], [-2.5, 2.45], [-2.56, .6]], i => i >= 5 ? 1.0 : 1.05, col, 11);
    extrude(g, [[2.3, 1.12], [1.62, 1.6], [1.38, 2.25], [1.2, 2.2], [1.2, 1.12]], () => 1.06, C.glass, 7);
    g.bx(-.6, .9, 1.06, 3.2, 1.0, .02, hex('#ffffff'), 0); g.bx(-.6, .9, -1.06, 3.2, 1.0, .02, hex('#ffffff'), 0);
    for (const x of [1.6, -1.7]) for (const z of [.95, -.95]) wheel(x, z, .4, .28);
    for (const z of [.72, -.72]) { g.bx(2.52, .85, z, .05, .16, .35, [1.6, 1.5, 1.2], 9); g.bx(-2.53, .9, z, .05, .3, .18, [1.4, .1, .08], 10); }
    g.bx(2.56, .45, 0, .1, .18, 2.0, hex('#1e1f22'), 17);
  } else if (type === 'truck') {
    extrude(g, [[2.0, .5], [4.35, .5], [4.45, .8], [4.4, 2.0], [4.1, 2.95], [2.0, 2.95]], () => 1.22, col, 11);
    g.bx(4.42, 1.6, 0, .02, .9, 2.1, C.glass, 7); g.bx(3.4, 1.8, 1.23, 1.4, .8, .02, C.glass, 7); g.bx(3.4, 1.8, -1.23, 1.4, .8, .02, C.glass, 7);
    g.bx(4.46, .9, 0, .05, .5, 1.6, hex('#2a2a2a'), 13);
    g.bx(-1.4, .9, 0, 6.6, 3.0, 2.5, hex('#e8e8e8'), 0); g.bx(-1.4, 1.9, 1.26, 6, 1, .02, col, 0); g.bx(-1.4, 1.9, -1.26, 6, 1, .02, col, 0); g.bx(.5, .4, 0, 9.6, .3, 1.2, hex('#222'), 13);
    for (const x of [3.4, -0.6, -2, -3.6]) for (const z of [1.05, -1.05]) wheel(x, z, .5, .4);
    for (const z of [.85, -.85]) { g.bx(4.46, .9, z, .05, .25, .4, [1.6, 1.5, 1.2], 9); g.bx(-4.72, .8, z, .05, .25, .3, [1.4, .1, .08], 10); }
    g.cyl(2.2, 3.4, .9, .12, 1.6, hex('#bbb'), 13, 6);
  }
  return g.build();
}
const TRAFFIC_TYPES = [['sedan', 5], ['hatch', 4], ['suv', 3], ['taxi', 2], ['pickup', 1], ['sports', 1], ['auto', 2], ['bus', 1], ['van', 1], ['truck', 1]];
const LEN = { sedan: 4.7, hatch: 4.05, suv: 4.75, taxi: 4.7, pickup: 5.4, sports: 4.7, auto: 2.7, bus: 10.2, van: 5.1, truck: 9.4 };
const WID = { sedan: 1.9, hatch: 1.8, suv: 2.0, taxi: 1.9, pickup: 2.0, sports: 1.95, auto: 1.4, bus: 2.6, van: 2.2, truck: 2.6 };
let TRAFFIC_MESHES = null;
function buildTrafficMeshes() {
  TRAFFIC_MESHES = {};
  for (const [t] of TRAFFIC_TYPES) {
    TRAFFIC_MESHES[t] = [];
    const cols = t === 'taxi' ? [hex('#f4c20d')] : t === 'bus' ? [hex('#c0392b'), hex('#2e86c1'), hex('#27ae60')] : t === 'auto' ? [0] : C.carCols;
    for (const c of cols.slice(0, 5)) TRAFFIC_MESHES[t].push(carMesh(c, t));
  }
}

// player two-wheelers: cycle / scooter / moto, with rider
function twoWheelerMesh(kind, paint, jacket) {
  const g = new GB(), blk = hex('#1b1c1f'), fr = paint, rim = hex('#9aa0a6');
  const R = kind === 'cycle' ? .36 : kind === 'moto' ? .34 : .28;
  for (const x of [.62, -.62]) g.with(M4.chain(M4.T(x * (kind === 'moto' ? 1.15 : 1), R, 0), M4.RX(Math.PI / 2)), () => { g.cyl(0, 0, 0, R, kind === 'cycle' ? .05 : .12, blk, 17, 16); g.cyl(0, 0, 0, R * (kind === 'cycle' ? .9 : .6), kind === 'cycle' ? .03 : .13, rim, 13, 10); });
  if (kind === 'cycle') {
    g.with(M4.chain(M4.T(0, .62, 0), M4.RZ(-.1)), () => g.box(0, 0, 0, 1.0, .06, .06, fr, 11));
    g.with(M4.chain(M4.T(-.3, .45, 0), M4.RZ(.9)), () => g.box(0, 0, 0, .7, .06, .06, fr, 11));
    g.with(M4.chain(M4.T(.5, .55, 0), M4.RZ(-.3)), () => g.box(0, 0, 0, .06, .8, .06, fr, 11));
    g.bx(.6, .95, 0, .04, .04, .6, blk, 13); g.bx(-.25, .92, 0, .3, .06, .14, blk);
    g.cyl(0, .35, 0, .12, .1, rim, 13, 8);
  } else if (kind === 'scooter') {
    g.bx(0, .32, 0, 1.0, .16, .4, fr, 11); g.with(M4.chain(M4.T(.55, .6, 0), M4.RZ(.3)), () => g.box(0, 0, 0, .22, .7, .42, fr, 11));
    g.bx(-.35, .45, 0, .75, .4, .44, fr, 11); g.bx(-.3, .86, 0, .7, .1, .32, blk); g.bx(.55, 1.08, 0, .06, .06, .7, blk, 13);
    g.bx(.68, .9, 0, .06, .16, .22, [1.6, 1.5, 1.2], 9); g.bx(-.73, .62, 0, .04, .1, .2, [1.4, .1, .08], 10);
  } else {
    g.bx(.1, .55, 0, .9, .35, .3, hex('#2a2c30'), 13); g.bx(.2, .85, 0, .6, .3, .4, fr, 11); g.with(M4.chain(M4.T(.62, .95, 0), M4.RZ(.5)), () => g.box(0, 0, 0, .3, .3, .45, fr, 11));
    g.bx(-.35, .85, 0, .6, .12, .3, blk); g.with(M4.chain(M4.T(.6, .7, 0), M4.RZ(.35)), () => g.box(0, 0, 0, .06, .7, .06, rim, 13)); g.bx(.5, 1.1, 0, .06, .06, .7, blk, 13);
    g.bx(.78, .95, 0, .06, .16, .2, [1.6, 1.5, 1.2], 9); g.bx(-.65, .82, 0, .04, .1, .2, [1.4, .1, .08], 10);
    g.with(M4.chain(M4.T(-.4, .4, .2), M4.RZ(.15)), () => g.box(0, 0, 0, .7, .08, .08, rim, 13));
  }
  // rider
  const jn = hex('#2c3e6b');
  g.with(M4.chain(M4.T(-.05, .7, .15), M4.RZ(.6)), () => g.box(0, 0, 0, .6, .2, .18, jn, 19)); g.with(M4.chain(M4.T(-.05, .7, -.15), M4.RZ(-.2)), () => g.box(0, 0, 0, .6, .2, .18, jn, 19));
  g.with(M4.chain(M4.T(-.12, 1.35, 0), M4.RZ(-.35)), () => g.box(0, 0, 0, .36, .62, .5, jacket, 19));
  g.bx(.02, 1.7, 0, .24, .26, .24, C.skin[0], 19); g.sphere(.02, 1.9, 0, .2, hex('#d63031'), 11, 8, .9); g.bx(.17, 1.86, 0, .06, .1, .3, hex('#222'), 7);
  for (const z of [.24, -.24]) g.with(M4.chain(M4.T(.25, 1.38, z * 1.1), M4.RZ(-1.0)), () => g.box(0, 0, 0, .12, .5, .12, jacket, 19));
  // delivery box
  g.bx(-.62, 1.05, 0, .62, .62, .62, hex('#f4c20d'), 11); g.bx(-.62, 1.3, 0, .64, .1, .64, hex('#e8572a'), 11);
  return g.build();
}
function planeMesh(paint) {
  const g = new GB(), w = hex('#eef1f4');
  g.with(M4.RZ(Math.PI / 2), () => { g.cone(0, 0, 0, 1.6, 1.6, 16, w, 11, 12); g.cone(0, 9.5, 0, 1.6, .4, 3, w, 11, 12); g.cone(0, -9.5, 0, 1.6, .5, 3, w, 11, 12); });
  g.bx(8.3, .5, 0, 1.2, .5, 2, C.glass, 7);
  g.bx(.5, -.5, 0, 4, .35, 26, w, 11); g.bx(.5, -.5, 12.5, 4.2, .4, 1.4, paint, 11); g.bx(.5, -.5, -12.5, 4.2, .4, 1.4, paint, 11);
  g.bx(-9, 0, 0, 2.6, .25, 9, w, 11); g.bx(-9.2, 0, 0, 2.6, 5, .3, paint, 11);
  for (const z of [5, -5]) g.with(M4.chain(M4.T(1.5, -1.3, z), M4.RZ(Math.PI / 2)), () => { g.cyl(0, 0, 0, .8, 3, hex('#9aa4ae'), 13, 10); g.cyl(0, 1.55, 0, .5, .1, hex('#222'), 0, 10); });
  g.bx(.5, -.3, 13.2, .3, .3, .3, [.2, 2, .3], 10); g.bx(.5, -.3, -13.2, .3, .3, .3, [2, .2, .2], 10);
  g.bx(-9.2, 2.6, 0, .3, .3, .3, [2, 2, 2], 9);
  g.bx(-.5, 0, 1.62, 12, .5, .02, paint, 0); g.bx(-.5, 0, -1.62, 12, .5, .02, paint, 0);
  for (const x of [6, -1]) g.with(M4.chain(M4.T(x, -2.2, 0), M4.RX(Math.PI / 2)), () => g.cyl(0, 0, 0, .45, x > 0 ? .3 : 3, hex('#151515'), 17, 8));
  return g.build();
}
function playerFourMesh(kind, paint) { return carMesh(paint, kind); }

// pedestrians
function pedMeshes() {
  const out = [];
  const shirts = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#ecf0f1', '#34495e', '#d35400'].map(hex);
  for (let k = 0; k < 8; k++) {
    const g = new GB(), sk = C.skin[k % 4];
    g.bx(0, .85, 0, .3, .62, .42, shirts[k], 19); g.bx(0, 1.48, 0, .22, .24, .22, sk, 19); g.bx(0, 1.62, 0, .24, .08, .24, hex(['#1b1b1b', '#5a3a1a', '#d6b36a', '#222'][k % 4]), 19);
    for (const z of [.27, -.27]) g.bx(0, .82, z, .12, .56, .12, shirts[k], 19);
    out.push({ body: g.build() });
  }
  const lg = new GB(); lg.bx(0, -.85, 0, .14, .85, .16, hex('#2c3e50'), 19); lg.bx(.05, -.9, 0, .22, .08, .16, hex('#111'), 17);
  return { bodies: out, leg: lg.build() };
}

// first-person handlebars + phone
function fpMesh(jacket) {
  const g = new GB(), blk = hex('#17181b'), met = hex('#5b6068');
  g.box(0, 0, 0, .6, .035, .035, met, 13); for (const x of [.27, -.27]) g.box(x, 0, 0, .12, .05, .05, blk, 17);
  g.with(M4.RX(.25), () => g.box(0, -.18, .0, .05, .4, .05, met, 13)); g.box(0, .01, -.02, .12, .06, .08, met, 13);
  for (const s of [1, -1]) {
    g.box(s * .24, .06, -.02, .012, .14, .012, met, 13); g.with(M4.T(s * .24, .15, -.02), () => g.box(0, 0, 0, .11, .07, .02, blk, 7));
    g.with(M4.chain(M4.T(s * .27, .02, .02), M4.RY(s * .3)), () => { g.box(0, 0, 0, .09, .075, .1, C.skin[0], 19, .9); g.box(0, -.02, .13, .1, .09, .18, shade(jacket, .8), 19, .9); });
    g.with(M4.chain(M4.T(s * .3, -.09, .32), M4.RX(.65)), () => g.box(0, 0, 0, .13, .12, .5, jacket, 19, .85));
  }
  g.box(0, -.08, -.04, .13, .02, .05, blk); g.box(0, -.05, -.18, .16, .14, .1, hex('#2d3e50'), 11); g.box(0, -.04, -.235, .11, .08, .01, [1.5, 1.45, 1.2], 9);
  return g.build();
}
function simpleMeshes() {
  const PHG = new GB(); PHG.box(0, 0, 0, .125, .225, .014, hex('#0d0e10'), 11); PHG.box(0, -.115, .012, .04, .03, .03, hex('#2a2a2a'));
  const MKG = new GB(); MKG.cyl(0, 15, 0, 1.3, 30, [1, 1, 1], 6, 16);
  const RG = new GB(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; RG.with(M4.chain(M4.T(Math.cos(a) * 3.2, .08, Math.sin(a) * 3.2), M4.RY(-a)), () => RG.box(0, 0, 0, .35, .06, .9, [1, 1, 1], 6)); }
  const HG = new GB(); for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; HG.with(M4.chain(M4.T(0, Math.cos(a) * 30, Math.sin(a) * 30), M4.RX(a)), () => HG.box(0, 0, 0, 1.2, 1.2, 6.2, [1, 1, 1], 6)); }
  const AR = new GB(); AR.with(M4.RX(0), () => { AR.box(0, 0, 0, .5, .12, 1.4, [1, 1, 1], 6); AR.with(M4.chain(M4.T(0, 0, -.8), M4.RY(.785)), () => AR.box(0, 0, 0, .9, .12, .9, [1, 1, 1], 6)); });
  // flight-world islands
  const IG = new GB();
  const r2 = mulberry(5);
  for (let k = 0; k < 40; k++) {
    const x = (r2() - .5) * 12000, z = (r2() - .5) * 12000, s = 80 + r2() * 300;
    IG.cone(x, s * .2, z, s, s * .25, s * .4, hex('#5d8a45'), 5, 9); IG.cone(x, s * .55, z, s * .3, 4, s * .4, hex('#6f7f5a'), 5, 7);
    IG.cone(x, -1, z, s * 1.08, s * 1.02, 2.4, hex('#d9c79a'), 18, 9);
  }
  const LG = new GB(); LG.box(0, 0, 0, .12, .2, .12, [1, 1, 1], 6);
  return { LAMP: LG.build(), PHONE: PHG.build(), MARK: MKG.build(), RING: RG.build(), HOOP: HG.build(), ARROW: AR.build(), ISLANDS: IG.build() };
}
