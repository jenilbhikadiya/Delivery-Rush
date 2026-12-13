"use strict";
// ============================================================================
// Delivery Rush — people. Procedural, GPU-skinned human characters:
// 13-bone skeleton, linear-blend skinning (2 bones per vertex), organic lathe
// geometry with faces, hair, clothing and shoes; gait / idle / gesture
// animation; analytic 2-bone IK for the rider on the bike. Pedestrians walk the
// pavements, cross at crosswalks on red, dodge near misses and can be knocked
// down. Restaurant staff hand over orders, diners eat at the outdoor tables and
// customers come out to meet the rider at the drop-off. All original, no assets.
// ============================================================================
const HN = 13; // 0 pelvis 1 spine 2 head 3 L upper arm 4 L forearm 5 R upper arm 6 R forearm 7 L thigh 8 L shin 9 R thigh 10 R shin 11 L foot 12 R foot
const HPAR = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 8, 10];
const SKIN_TONES = ['#f3d5c0', '#e8bd9c', '#d6a37f', '#c58b63', '#a9714d', '#8c5a3c', '#6d432b', '#4e3022'].map(hex);
const HAIR_COLS = ['#16120f', '#2b1d15', '#47301f', '#6a4a2e', '#9a7446', '#c7a26a', '#8c8a86', '#d8d4cc'].map(hex);
const TOP_COLS = ['#c0392b', '#2471a3', '#1e8449', '#f0b429', '#7d3c98', '#ecf0f1', '#2c3e50', '#d35400', '#e84393', '#16a085', '#95a5a6', '#f5e6cc', '#6c3483', '#1b2631'].map(hex);
const BOT_COLS = ['#1f2a44', '#22262b', '#3b4a63', '#7d6b4f', '#5b5f66', '#2e4a7a', '#a39171', '#3a2d24'].map(hex);
const SHOE_COLS = ['#1a1a1a', '#f2f2f2', '#5a3b22', '#2d3e50', '#8c1c1c', '#c9c2b4'].map(hex);

// ---------------- geometry ----------------
// vertex: pos3 nrm3 col3 mat1 bone0 bone1 weight0  (13 floats)
class HumanBuilder {
  constructor() { this.v = []; }
  // A lathe surface around an axis. rings: {t, a, b, ou, ow, col (rgb or fn(ca,sa)), m, w:[b0,b1,w0]}
  // a = radius along U, b = radius along Wd, ou/ow = centre offsets. keep(t, ca, sa) can cut holes.
  tube(O, Ax, U, Wd, rings, seg, keep) {
    const n = rings.length, P = [];
    for (let i = 0; i < n; i++) {
      const r = rings[i], row = [];
      for (let j = 0; j < seg; j++) {
        const an = j / seg * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
        const u = (r.ou || 0) + ca * r.a, w = (r.ow || 0) + sa * r.b;
        row.push([O[0] + Ax[0] * r.t + U[0] * u + Wd[0] * w, O[1] + Ax[1] * r.t + U[1] * u + Wd[1] * w, O[2] + Ax[2] * r.t + U[2] * u + Wd[2] * w]);
      }
      P.push(row);
    }
    const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1e-6;
    const NR = [];
    for (let i = 0; i < n; i++) {
      const r = rings[i], row = [];
      const c = [O[0] + Ax[0] * r.t + U[0] * (r.ou || 0) + Wd[0] * (r.ow || 0), O[1] + Ax[1] * r.t + U[1] * (r.ou || 0) + Wd[1] * (r.ow || 0), O[2] + Ax[2] * r.t + U[2] * (r.ou || 0) + Wd[2] * (r.ow || 0)];
      const apex = r.a < 1e-5 && r.b < 1e-5;
      for (let j = 0; j < seg; j++) {
        if (apex) { row.push(i === 0 ? [-Ax[0], -Ax[1], -Ax[2]] : [Ax[0], Ax[1], Ax[2]]); continue; }
        let i0 = i - 1, i1 = i + 1;
        while (i0 >= 0 && same(P[i0][j], P[i][j])) i0--;
        while (i1 < n && same(P[i1][j], P[i][j])) i1++;
        const pa = i0 >= 0 ? P[i0][j] : P[i][j], pb = i1 < n ? P[i1][j] : P[i][j];
        const dv = V.sub(pb, pa), du = V.sub(P[i][(j + 1) % seg], P[i][(j + seg - 1) % seg]);
        let nn = V.cross(du, dv); const l = Math.hypot(nn[0], nn[1], nn[2]);
        if (l < 1e-9) nn = V.norm(V.sub(P[i][j], c)); else nn = V.sc(nn, 1 / l);
        if (V.dot(nn, V.sub(P[i][j], c)) < 0) nn = V.sc(nn, -1);
        row.push(nn);
      }
      NR.push(row);
    }
    const out = this.v;
    const put = (i, j) => {
      const r = rings[i], p = P[i][j], nn = NR[i][j], an = j / seg * Math.PI * 2;
      const col = typeof r.col === 'function' ? r.col(Math.cos(an), Math.sin(an)) : r.col;
      const w = r.w || [0, 0, 1];
      out.push(p[0], p[1], p[2], nn[0], nn[1], nn[2], col[0], col[1], col[2], r.m === undefined ? 24 : r.m, w[0], w[1], w[2]);
    };
    for (let i = 0; i < n - 1; i++) {
      if (same(P[i][0], P[i + 1][0]) && same(P[i][(seg / 2) | 0], P[i + 1][(seg / 2) | 0])) continue;
      const tm = (rings[i].t + rings[i + 1].t) / 2;
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg;
        if (keep) { const am = (j + .5) / seg * Math.PI * 2; if (!keep(tm, Math.cos(am), Math.sin(am))) continue; }
        put(i, j); put(i, j1); put(i + 1, j1); put(i, j); put(i + 1, j1); put(i + 1, j);
      }
    }
  }
  // ellipsoid (radii rx, ry, rz) on bone weights w
  ell(c, rx, ry, rz, col, m, w, seg = 8, keep) {
    const K = Math.max(4, seg >> 1), rings = [];
    for (let k = 0; k <= K; k++) { const th = k / K * Math.PI; rings.push({ t: -Math.cos(th) * ry, a: Math.sin(th) * rx, b: Math.sin(th) * rz, col, m, w }); }
    this.tube(c, [0, 1, 0], [1, 0, 0], [0, 0, 1], rings, seg, keep);
  }
  build() { return uploadSkinned(new Float32Array(this.v)); }
}
function uploadSkinned(d) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 52, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 52, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 52, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 52, 36);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 52, 40);
  gl.bindVertexArray(null);
  return { vao, b, n: d.length / 13 };
}

// Build one character. d: {fem, sw, hw, girth, skin, hairCol, hair, top, topCol, top2, bot, botCol, shoe, helmet, gloves, band}
function humanGeometry(d, hi) {
  const g = new HumanBuilder();
  const SEG_T = hi ? 14 : 8, SEG_L = hi ? 9 : 6, SEG_H = hi ? 14 : 8;
  const sw = d.sw, hw = d.hw, gi = d.girth || 1, fem = d.fem;
  const J = [[0, .98, 0], [0, 1.09, 0], [0, 1.47, 0], [0, 1.415, sw], [0, 1.13, sw + .012], [0, 1.415, -sw], [0, 1.13, -sw - .012], [0, .93, hw], [0, .51, hw], [0, .93, -hw], [0, .51, -hw], [0, .085, hw], [0, .085, -hw]];
  const skin = d.skin, top = d.topCol, bot = d.botCol, top2 = d.top2 || top;
  const lips = mixc(skin, [.62, .28, .27], .35);
  const longTop = d.top === 'kurta';
  const skirt = d.bot === 'skirt' || longTop;
  // ---- torso (pelvis + spine) ----
  const tw = y => y < 1.0 ? [0, 0, 1] : y < 1.17 ? [1, 0, (y - 1.0) / .17] : [1, 1, 1];
  const waist = 1.03;
  const torsoCol = y => (ca, sa) => {
    if (y < waist - .001) return skirt && !longTop ? bot : (longTop ? top : bot);
    if (d.top === 'apron' && ca > .3 && y < 1.34) return top2;
    if (d.top === 'jacket' && ca > .93) return top2;
    if (d.top === 'vest' && ca > .55 && y > 1.12 && y < 1.36) return top2;
    if (d.band && y > 1.19 && y < 1.235) return d.band;
    if ((d.top === 'tee' || d.top === 'apron') && y > 1.405 && ca > .72) return skin;
    return top;
  };
  const prof = fem
    ? [[.845, 0, 0, -.008], [.87, .125, .09, -.008], [.92, .182, .118, -.016], [.98, .19, .12, -.016], [waist, .172, .108, -.006], [waist, .172, .108, -.006], [1.10, .128, .092, .004], [1.17, .138, .098, .014], [1.235, .158, .122, .03], [1.29, .162, .118, .03], [1.34, .17, .098, .012], [1.385, sw + .018, .09, .004], [1.425, sw - .01, .08, -.004], [1.455, .13, .07, -.008], [1.475, .085, .06, -.006], [1.495, .058, .054, -.002]]
    : [[.845, 0, 0, -.005], [.87, .12, .086, -.006], [.92, .166, .108, -.012], [.98, .172, .112, -.012], [waist, .162, .105, -.006], [waist, .162, .105, -.006], [1.10, .146, .098 * gi, .006 + (gi - 1) * .1], [1.17, .154, .102 * gi, .014 + (gi - 1) * .08], [1.25, .172, .108, .02], [1.32, .186, .106, .016], [1.38, sw + .022, .098, .006], [1.425, sw - .006, .087, -.004], [1.455, .145, .075, -.008], [1.475, .095, .066, -.006], [1.495, .062, .058, -.002]];
  const ringsT = prof.map((p, i) => {
    const isLowerSeam = i > 0 && prof[i - 1][0] === p[0];
    const y = isLowerSeam ? p[0] + .0001 : p[0];
    return { t: p[0], a: p[2] * (p[0] < 1.3 && p[0] > .9 ? gi : 1), b: p[1] * (p[0] < 1.2 && p[0] > .95 ? (gi * .6 + .4) : 1), ou: p[3], col: torsoCol(isLowerSeam ? waist : (p[0] === waist ? waist - .01 : y)), m: 24, w: tw(p[0]) };
  });
  // belt for trousers
  g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], ringsT, SEG_T);
  if (!skirt && hi) g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: waist - .012, a: (fem ? .108 : .106) * gi + .003, b: (fem ? .174 : .164) * (gi * .6 + .4) + .003, ou: -.006, col: hex('#2a211b'), m: 17, w: tw(waist) }, { t: waist + .014, a: (fem ? .104 : .104) * gi + .003, b: (fem ? .166 : .16) * (gi * .6 + .4) + .003, ou: -.004, col: hex('#2a211b'), m: 17, w: tw(waist) }], SEG_T);
  // skirt / tunic / apron skirt (follow the pelvis)
  if (skirt) {
    const c = longTop ? top : bot, low = longTop ? .56 : .5;
    g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: low, a: .2, b: .27, ou: .0, col: shade(c, .85), w: [0, 0, 1] }, { t: .8, a: .16, b: .24, col: c, w: [0, 0, 1] }, { t: .95, a: .125, b: .2, ou: -.012, col: c, w: [0, 0, 1] }, { t: 1.06, a: .108, b: .17, ou: -.004, col: c, w: [0, 0, 1] }], SEG_T);
  }
  if (d.top === 'apron') g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: .58, a: .17, b: .24, col: top2, w: [0, 0, 1] }, { t: .9, a: .135, b: .2, col: top2, w: [0, 0, 1] }, { t: 1.04, a: .115, b: .17, col: top2, w: [0, 0, 1] }], SEG_T, (t, ca) => ca > .35);
  // ---- neck ----
  const nw = y => [2, 1, clamp((y - 1.44) / .13, 0, 1)];
  g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: 1.43, a: .062, b: .066, col: skin, w: nw(1.43), m: 23 }, { t: 1.5, a: .056, b: .058, ou: .006, col: skin, w: nw(1.5), m: 23 }, { t: 1.585, a: .054, b: .054, ou: .012, col: skin, w: nw(1.585), m: 23 }], SEG_L);
  if (d.top === 'jacket') g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: 1.43, a: .085, b: .1, col: top, w: [1, 1, 1] }, { t: 1.5, a: .07, b: .075, ou: -.008, col: top, w: nw(1.5) }], SEG_L, (t, ca) => ca < .6);
  // ---- head ----
  const HW = [2, 2, 1];
  const scalp = (d.hair === 'buzz' || d.hair === 'bald');
  const headCol = y => (ca, sa) => (d.hair === 'buzz' && y > 1.69 && ca < .55) ? mixc(skin, d.hairCol, .75) : skin;
  const headP = [[1.535, 0, 0, .05], [1.54, .028, .03, .052], [1.56, .058, .057, .036], [1.59, .07, .08, .016], [1.625, .074, .096, .004], [1.665, .078, .1, -.002], [1.70, .075, .096, -.008], [1.735, .06, .078, -.01], [1.758, .034, .046, -.01], [1.768, 0, 0, -.01]];
  g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], headP.map(p => ({ t: p[0], a: p[2], b: p[1], ou: p[3], col: headCol(p[0]), m: 23, w: HW })), SEG_H);
  // ears, nose
  for (const s of [1, -1]) g.ell([-.004, 1.638, s * .077], .02, .03, .012, shade(skin, .92), 23, HW, hi ? 8 : 4);
  g.ell([.1, 1.63, 0], .014, .021, .011, skin, 23, HW, hi ? 8 : 4);
  if (hi) {
    for (const s of [1, -1]) {
      g.ell([.083, 1.656, s * .033], .011, .007, .012, [.9, .88, .85], 11, HW, 8);
      g.ell([.094, 1.656, s * .033], .005, .006, .006, d.eye || [.18, .11, .07], 11, HW, 6);
      g.ell([.095, 1.678, s * .034], .006, .004, .019, shade(d.hairCol, .9), 25, HW, 6);
    }
    g.ell([.093, 1.592, 0], .009, .007, .024, lips, 23, HW, 8);
    if (d.beard) g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], headP.slice(0, 5).map(p => ({ t: p[0], a: p[2] + .004, b: p[1] + .004, ou: p[3], col: d.hairCol, m: 25, w: HW })), SEG_H, (t, ca) => ca > .2 && t < 1.6);
  }
  // ---- hair / headwear: shells over the cranium ----
  const shell = (k, y0, col, m, keep, extra = 0) => {
    const rr = headP.filter(p => p[0] >= y0 - .001);
    g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: y0, a: headP[5][2] * k + extra, b: headP[5][1] * k + extra, ou: -.006, col, m, w: HW }, ...rr.map(p => ({ t: p[0] + (p[0] > 1.7 ? (k - 1) * .09 : 0), a: p[2] * k + extra, b: p[1] * k + extra, ou: p[3] - .006, col, m, w: HW }))], SEG_H, keep);
  };
  const hc = d.hairCol;
  if (d.helmet) {
    shell(1.2, 1.585, d.helmet, 11, (t, ca) => !(ca > .5 && t < 1.705), .008);
    shell(1.23, 1.61, [.04, .045, .05], 7, (t, ca) => ca > .5 && t < 1.705 && t > 1.6, .008);
    if (hi) g.ell([-.035, 1.62, 0], .05, .05, .085, shade(d.helmet, .6), 17, HW, 8);
  } else if (d.hair === 'scarf') {
    shell(1.1, 1.53, top2, 24, (t, ca) => !(ca > .42 && t < 1.71), .01);
    g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: 1.4, a: .1, b: .17, ou: -.01, col: top2, w: [1, 1, 1] }, { t: 1.47, a: .085, b: .1, ou: -.006, col: top2, w: [1, 1, 1] }, { t: 1.56, a: .09, b: .088, ou: .0, col: top2, w: HW }], SEG_L, (t, ca) => !(ca > .5 && t > 1.5));
  } else if (!scalp) {
    const front = d.hair === 'cap' ? 1.69 : 1.708;
    shell(1.07, 1.6, hc, 25, (t, ca, sa) => t > front || (ca < .3 && (t > 1.61 || ca < -.2)), .005);
    if (d.hair === 'long') g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: 1.33, a: .03, b: .07, ou: -.075, col: shade(hc, .9), m: 25, w: [1, 1, 1] }, { t: 1.42, a: .045, b: .085, ou: -.07, col: hc, m: 25, w: [2, 1, .3] }, { t: 1.55, a: .06, b: .09, ou: -.06, col: hc, m: 25, w: HW }, { t: 1.66, a: .07, b: .09, ou: -.045, col: hc, m: 25, w: HW }], SEG_L, (t, ca) => ca < .25);
    if (d.hair === 'bun') g.ell([-.1, 1.725, 0], .045, .042, .045, hc, 25, HW, hi ? 8 : 5);
    if (d.hair === 'cap') {
      shell(1.1, 1.66, d.capCol || top, 24, null, .006);
      g.ell([.1, 1.708, 0], .075, .008, .085, d.capCol || top, 24, HW, hi ? 10 : 6, (t, ca) => ca > -.2);
    }
  }
  // ---- arms ----
  const sleeveLong = d.top === 'long' || d.top === 'jacket' || d.top === 'kurta' || d.helmet;
  const sleeveEnd = sleeveLong ? 1 : d.top === 'vest' ? 0 : .13;
  for (const [ua, fa, side] of [[3, 4, 1], [5, 6, -1]]) {
    const S = J[ua], E = J[fa];
    const uw = t => [ua, 1, clamp(.35 + t * 10, 0, 1)];
    const ucol = t => t < sleeveEnd ? top : skin, um = t => t < sleeveEnd ? 24 : 23;
    const UR = [[-.045, .022, .022], [-.035, .046, .048], [-.01, .061, .059], [.05, .062, .056], [.13, .054, .05], [.13, .054, .05], [.22, .046, .044], [.29, .04, .039], [.31, 0, 0]];
    g.tube(S, [0, -1, 0], [1, 0, 0], [0, 0, side], UR.map((r, i) => { const seam = i > 0 && UR[i - 1][0] === r[0]; const tt = seam ? r[0] + .001 : r[0] - .001; return { t: r[0], a: r[1] + (ucol(tt) === top && sleeveEnd < 1 ? .004 : 0), b: r[2] + (ucol(tt) === top && sleeveEnd < 1 ? .004 : 0), ow: r[0] < .05 ? -.004 : 0, col: ucol(tt), m: um(tt), w: uw(r[0]) }; }), SEG_L);
    const fw = t => [fa, ua, clamp(.5 + t * 15, 0, 1)];
    const cuff = sleeveEnd >= 1 ? .235 : -1;
    const hand = d.gloves || skin, hm = d.gloves ? 17 : 23;
    const FR = [[-.03, .035, .035], [0, .044, .043], [.06, .046, .044], [.15, .038, .035], [.235, .028, .025], [.235, .028, .025], [.25, .025, .022], [.27, .036, .02], [.32, .044, .021], [.37, .039, .018], [.405, .026, .013], [.42, 0, 0]];
    g.tube(E, [0, -1, 0], [1, 0, 0], [0, 0, side], FR.map((r, i) => { const seam = i > 0 && FR[i - 1][0] === r[0]; const tt = seam ? r[0] + .001 : r[0] - .001; const isHand = tt > .236; const sl = tt < cuff; return { t: r[0], a: r[1] + (sl ? .004 : 0), b: r[2] + (sl ? .004 : 0), ou: r[0] > .26 ? .006 : 0, col: sl ? top : isHand ? hand : skin, m: sl ? 24 : isHand ? hm : 23, w: fw(r[0]) }; }), SEG_L);
    g.ell([E[0] + .03, E[1] - .3, E[2] + side * .012], .012, .028, .012, hand, hm, [fa, fa, 1], hi ? 6 : 4);
  }
  // ---- legs ----
  const shortsEnd = d.bot === 'shorts' ? .22 : skirt ? -1 : 1;
  const legCol = t => t < shortsEnd ? bot : skin;
  for (const [th, sh, ft, side] of [[7, 8, 11, 1], [9, 10, 12, -1]]) {
    const Hh = J[th], K = J[sh];
    const TR = [[-.06, .07, .07, 0], [0, .088, .085, -.004], [.08, .087, .082, 0], [.2, .075, .07, .004], [.22, .073, .068, .004], [.22, .073, .068, .004], [.32, .061, .057, .004], [.4, .053, .051, 0], [.43, .05, .049, 0]];
    g.tube(Hh, [0, -1, 0], [1, 0, 0], [0, 0, side], TR.map((r, i) => { const seam = i > 0 && TR[i - 1][0] === r[0]; const tt = seam ? r[0] + .001 : r[0] - .001; const c = legCol(tt); return { t: r[0], a: r[1] * (fem && !skirt ? 1.02 : 1), b: r[2], ou: r[3], ow: r[0] < .05 ? -side * .006 * 0 : 0, col: c, m: c === skin ? 23 : 24, w: [th, 0, clamp(.5 + r[0] * 6, 0, 1)] }; }), SEG_L);
    const SR = [[-.03, .05, .048, 0], [0, .052, .048, 0], [.07, .056, .05, -.012], [.15, .052, .046, -.01], [.27, .04, .036, -.004], [.37, .032, .03, 0], [.425, .031, .029, 0], [.44, 0, 0, 0]];
    const pantsLow = shortsEnd >= 1, sock = d.sock;
    g.tube(K, [0, -1, 0], [1, 0, 0], [0, 0, side], SR.map(r => ({ t: r[0], a: r[1] + (pantsLow ? .006 : 0) * (r[0] > .2 ? 1.6 : 1), b: r[2] + (pantsLow ? .006 : 0) * (r[0] > .2 ? 1.6 : 1), ou: r[3], col: pantsLow ? (r[0] > .4 ? shade(bot, .8) : bot) : (sock && r[0] > .37 ? sock : skin), m: pantsLow ? 24 : 23, w: [sh, th, clamp(.5 + r[0] * 12, 0, 1)] })), SEG_L);
    // shoe
    const A = J[ft], shoe = d.shoe, sole = d.sole || shade(shoe, .55);
    const shoeC = (ca, sa) => ca < -.6 ? sole : shoe;
    const SH = [[-.068, 0, 0, .0], [-.062, .034, .032, .0], [-.03, .046, .041, .004], [.03, .044, .046, .0], [.09, .034, .047, -.008], [.15, .024, .041, -.015], [.185, .016, .032, -.019], [.2, 0, 0, -.021]];
    g.tube([A[0], .045, A[2]], [1, 0, 0], [0, 1, 0], [0, 0, side], SH.map(r => ({ t: r[0], a: r[1], b: r[2], ou: r[3], col: shoeC, m: 17, w: [ft, ft, 1] })), SEG_L);
  }
  // backpack for some pedestrians
  if (d.pack) g.tube([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [{ t: 1.02, a: 0, b: 0, ou: -.2, col: d.pack, w: [1, 1, 1] }, { t: 1.05, a: .06, b: .13, ou: -.2, col: d.pack, w: [1, 1, 1] }, { t: 1.2, a: .075, b: .15, ou: -.2, col: d.pack, w: [1, 1, 1] }, { t: 1.36, a: .06, b: .13, ou: -.19, col: d.pack, w: [1, 1, 1] }, { t: 1.4, a: 0, b: 0, ou: -.17, col: d.pack, w: [1, 1, 1] }], SEG_L);
  return { mesh: g.build(), J };
}
function makeHuman(d) {
  const hi = humanGeometry(d, true), lo = humanGeometry(d, false);
  const J = hi.J; const L = b => Math.hypot(J[b][0] - J[b + 1][0], J[b][1] - J[b + 1][1], J[b][2] - J[b + 1][2]);
  return { hi: hi.mesh, lo: lo.mesh, J, d, lUA: L(3), lFA: .25, lTH: L(7), lSH: J[8][1] - J[11][1] };
}
function freeHuman(h) { if (h) { freeMesh(h.hi); freeMesh(h.lo); } }

// ---------------- character catalogue ----------------
const HUM = { peds: [], staff: [], rider: null, bag: null, chair: null };
function randomPerson(rng, fem) {
  const pk = a => a[(rng() * a.length) | 0];
  const d = { fem, sw: fem ? .158 + rng() * .014 : .182 + rng() * .018, hw: fem ? .094 : .086, girth: 1 + (rng() < .3 ? rng() * .25 : 0), skin: pk(SKIN_TONES), hairCol: pk(HAIR_COLS.slice(0, rng() < .85 ? 6 : 8)), shoe: pk(SHOE_COLS), eye: rng() < .8 ? [.17, .1, .06] : [.2, .32, .42] };
  d.hair = fem ? pk(['long', 'long', 'bun', 'short', 'scarf', 'long']) : pk(['short', 'short', 'buzz', 'cap', 'short', 'bald']);
  d.top = fem ? pk(['tee', 'long', 'kurta', 'jacket', 'tee']) : pk(['tee', 'tee', 'long', 'jacket']);
  d.topCol = pk(TOP_COLS); d.top2 = pk(TOP_COLS); d.capCol = pk(TOP_COLS);
  d.bot = fem ? (d.top === 'kurta' ? 'pants' : pk(['pants', 'skirt', 'pants', 'shorts'])) : pk(['pants', 'pants', 'shorts', 'pants']);
  d.botCol = d.top === 'kurta' ? pk([hex('#f2efe8'), hex('#22262b'), ...BOT_COLS.slice(0, 3)]) : pk(BOT_COLS);
  if (d.bot === 'shorts') d.sock = rng() < .5 ? [.92, .92, .9] : null;
  d.beard = !fem && rng() < .3; d.pack = rng() < .18 ? pk(TOP_COLS) : null;
  return d;
}
function initHumans() {
  for (const h of HUM.peds) freeHuman(h); for (const h of HUM.staff) freeHuman(h);
  HUM.peds = []; HUM.staff = [];
  const rng = mulberry(4242);
  for (let k = 0; k < 16; k++) HUM.peds.push(makeHuman(randomPerson(rng, k % 2 === 1)));
  const rc = ['#e07b3c', '#d35454', '#3b8ea5', '#7d5ba6', '#4a9e5c', '#c98d26', '#d0527a', '#5b7bd5'].map(hex);
  for (let k = 0; k < 8; k++) {
    const d = randomPerson(rng, k % 2 === 0);
    d.top = 'apron'; d.topCol = rc[k]; d.top2 = [.95, .94, .9]; d.bot = 'pants'; d.botCol = hex('#22262b'); d.pack = null;
    if (d.hair === 'scarf' || rng() < .5) { d.hair = 'cap'; d.capCol = rc[k]; }
    HUM.staff.push(makeHuman(d));
  }
  // paper delivery bag (handles at the origin, hangs below)
  const g = new GB(), kr = hex('#b98a55');
  g.bx(0, -.36, 0, .14, .28, .24, kr, 24); g.bx(0, -.24, 0, .145, .05, .245, hex('#e8572a'), 24); g.bx(0, -.37, 0, .146, .015, .246, shade(kr, .8), 24);
  for (const z of [.06, -.06]) { g.bx(0, -.08, z, .015, .01, .015, shade(kr, .7)); g.bx(0, -.09, z, .015, .01, .015, shade(kr, .7)); }
  g.with(M4.T(0, -.06, 0), () => { g.box(0, 0, -.06, .012, .14, .012, shade(kr, .7)); g.box(0, 0, .06, .012, .14, .012, shade(kr, .7)); g.box(0, .07, 0, .012, .012, .13, shade(kr, .7)); });
  HUM.bag = g.build();
  const c = new GB(), w = hex('#6b4a2f'), mt = hex('#2b2d33');
  c.bx(0, .43, 0, .44, .05, .44, w, 24); c.bx(-.2, .45, 0, .04, .5, .42, w, 24);
  for (const x of [.19, -.19]) for (const z of [.19, -.19]) c.bx(x, 0, z, .035, .44, .035, mt, 13);
  HUM.chair = c.build();
}
function buildRider(jacket) {
  if (HUM.rider) freeHuman(HUM.rider);
  const rng = mulberry(77);
  const d = randomPerson(rng, false);
  Object.assign(d, { skin: SKIN_TONES[3], top: 'jacket', topCol: jacket, top2: shade(jacket, .55), bot: 'pants', botCol: hex('#23262c'), shoe: hex('#151515'), sole: hex('#3a3a3a'), helmet: hex('#d63031'), gloves: hex('#1d1e21'), band: [.92, .94, .95], pack: null, beard: false, sw: .19 });
  HUM.rider = makeHuman(d);
}

// ---------------- matrices (allocation free) ----------------
const _HL = new Float32Array(16), _HW = new Float32Array(16), _HG = new Float32Array(HN * 16), _HGV = [];
for (let b = 0; b < HN; b++) _HGV.push(_HG.subarray(b * 16, b * 16 + 16));
function mTRS(o, tx, ty, tz, rx, ry, rz) { // T * RY * RZ * RX
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  o[0] = cy * cz; o[1] = sz; o[2] = -sy * cz; o[3] = 0;
  o[4] = -cy * sz * cx + sy * sx; o[5] = cz * cx; o[6] = sy * sz * cx + cy * sx; o[7] = 0;
  o[8] = cy * sz * sx + sy * cx; o[9] = -cz * sx; o[10] = -sy * sz * sx + cy * cx; o[11] = 0;
  o[12] = tx; o[13] = ty; o[14] = tz; o[15] = 1;
}
function mMul(o, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3; o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3; o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
}
const mPt = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
// bone frame from a joint P0 towards child P1 (bone runs along local -Y), x axis from hint, uniform scale s
function boneFrame(G, P0, P1, hint, s) {
  let y = V.norm(V.sub(P0, P1)); let x = V.sub(hint, V.sc(y, V.dot(hint, y))); const l = Math.hypot(x[0], x[1], x[2]);
  x = l < 1e-5 ? V.norm(V.cross(y, [0, 0, 1])) : V.sc(x, 1 / l); const z = V.cross(x, y);
  G[0] = x[0] * s; G[1] = x[1] * s; G[2] = x[2] * s; G[3] = 0; G[4] = y[0] * s; G[5] = y[1] * s; G[6] = y[2] * s; G[7] = 0;
  G[8] = z[0] * s; G[9] = z[1] * s; G[10] = z[2] * s; G[11] = 0; G[12] = P0[0]; G[13] = P0[1]; G[14] = P0[2]; G[15] = 1;
}
// analytic two-bone IK; returns the end point actually reached
function ik2(Ga, Gb, A, T, l1, l2, pole, flip, s) {
  let d = V.sub(T, A); let c = Math.hypot(d[0], d[1], d[2]) || 1e-4; d = V.sc(d, 1 / c);
  c = clamp(c, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * .999);
  let bd = V.sub(pole, V.sc(d, V.dot(pole, d))); const bl = Math.hypot(bd[0], bd[1], bd[2]); bd = bl < 1e-5 ? [0, 1, 0] : V.sc(bd, 1 / bl);
  const ca = clamp((l1 * l1 + c * c - l2 * l2) / (2 * l1 * c), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const E = V.add(A, V.add(V.sc(d, l1 * ca), V.sc(bd, l1 * sa))); const T2 = V.add(A, V.sc(d, c));
  const hint = flip ? V.sc(bd, -1) : bd;
  boneFrame(Ga, A, E, hint, s); boneFrame(Gb, E, T2, hint, s);
  return T2;
}
// FK + optional IK → skin matrices (bone world matrix × inverse bind)
function computeSkin(H, W, ikFn) {
  const J = H.M.J, r = H.rot;
  for (let b = 0; b < HN; b++) {
    const p = HPAR[b];
    if (p < 0) { mTRS(_HL, J[0][0] + H.ox, J[0][1] + H.oy, J[0][2], r[0], r[1], r[2]); mMul(_HGV[0], W, _HL); }
    else { mTRS(_HL, J[b][0] - J[p][0], J[b][1] - J[p][1], J[b][2] - J[p][2], r[b * 3], r[b * 3 + 1], r[b * 3 + 2]); mMul(_HGV[b], _HGV[p], _HL); }
  }
  if (ikFn) ikFn(H, _HGV);
  const S = H.skin;
  for (let b = 0; b < HN; b++) {
    const G = _HGV[b], o = b * 16, jx = J[b][0], jy = J[b][1], jz = J[b][2];
    for (let i = 0; i < 12; i++) S[o + i] = G[i];
    S[o + 12] = G[12] - (G[0] * jx + G[4] * jy + G[8] * jz); S[o + 13] = G[13] - (G[1] * jx + G[5] * jy + G[9] * jz); S[o + 14] = G[14] - (G[2] * jx + G[6] * jy + G[10] * jz); S[o + 15] = 1;
  }
  // world position of the right hand (for carried bags / handovers)
  const F = _HGV[6]; H.hand = mPt(F, 0, -.34, 0); const F2 = _HGV[4]; H.handL = mPt(F2, 0, -.34, 0);
  H.headP = mPt(_HGV[2], .05, .17, 0);
}

// ---------------- animation ----------------
const _TP = new Float32Array(HN * 3);
function poseWalk(T, ph, a, run) {
  const s = Math.sin(ph), c = Math.cos(ph);
  const A = .4 * a + .22 * run;
  for (const [th, sh, ft, ua, fa, sg] of [[7, 8, 11, 3, 4, 1], [9, 10, 12, 5, 6, -1]]) {
    const p = sg > 0 ? ph : ph + Math.PI, ls = Math.sin(p), lc = Math.cos(p);
    const thigh = A * ls + .05 * run;
    const knee = -(.07 * a + (1.0 * a + .9 * run) * Math.pow(Math.max(0, Math.cos(p + .35)), 1.6) + .12 * a * Math.max(0, ls));
    T[th * 3 + 2] = thigh; T[sh * 3 + 2] = knee;
    T[ft * 3 + 2] = -(thigh + knee) * .85 - .35 * a * Math.max(0, -Math.sin(p - .5)) * (1 - Math.max(0, lc)) + .12 * a * Math.max(0, ls);
    T[ua * 3 + 2] = -(.32 * a + .35 * run) * ls + .05 + .25 * run; T[ua * 3] = -sg * (.09 + .04 * run);
    T[fa * 3 + 2] = .22 + .28 * a * Math.max(0, -ls) + 1.2 * run;
  }
  T[0 * 3 + 1] = .1 * a * s; T[0 * 3] = .03 * a * Math.sin(2 * ph); T[0 * 3 + 2] = -.04 * run;
  T[1 * 3 + 1] = -.17 * a * s; T[1 * 3 + 2] = -.03 - .22 * run; T[1 * 3] = -.02 * a * Math.sin(2 * ph);
  T[2 * 3 + 1] = .07 * a * s; T[2 * 3 + 2] = .03 + .2 * run;
}
function poseIdle(T, t, k, seed) {
  if (k <= 0) return;
  const br = Math.sin(t * 1.6 + seed) * .018, sh = Math.sin(t * .37 + seed * 3) * .035;
  T[0 * 3] += sh * k; T[1 * 3] += -sh * .6 * k; T[1 * 3 + 2] += br * k; T[2 * 3 + 2] += (-br + Math.sin(t * .23 + seed) * .06) * k; T[2 * 3 + 1] += Math.sin(t * .31 + seed * 7) * .25 * k;
  T[3 * 3] += -.08 * k; T[5 * 3] += .08 * k; T[4 * 3 + 2] += .14 * k; T[6 * 3 + 2] += .14 * k; T[3 * 3 + 2] += .03 * k; T[5 * 3 + 2] += .03 * k;
  T[7 * 3 + 2] += .04 * k; T[8 * 3 + 2] += -.06 * k + sh * .3 * k; T[9 * 3 + 2] += .02 * k; T[10 * 3 + 2] += -.04 * k; T[11 * 3 + 2] += .02 * k; T[12 * 3 + 2] += .02 * k;
  T[7 * 3] += -.03 * k; T[9 * 3] += .05 * k;
}
function gesture(T, g, t, H) {
  if (g === 'wave' || g === 'happy') {
    T[5 * 3 + 2] = 2.45; T[5 * 3] = .5; T[6 * 3 + 2] = .35; T[6 * 3] = .5 * Math.sin(t * 10); T[2 * 3 + 2] += .08;
    if (g === 'happy') { T[3 * 3 + 2] = 2.45; T[3 * 3] = -.5; T[4 * 3 + 2] = .35; T[4 * 3] = -.5 * Math.sin(t * 10 + 1); }
  } else if (g === 'phone') {
    T[5 * 3 + 2] = .42; T[5 * 3] = -.22; T[6 * 3 + 2] = 1.95; T[6 * 3 + 1] = .4; T[2 * 3 + 2] = -.38; T[2 * 3 + 1] = 0; T[1 * 3 + 2] -= .05;
  } else if (g === 'hold') { // carrying a bag at the side
    T[5 * 3 + 2] = .08; T[5 * 3] = .16; T[6 * 3 + 2] = .25;
  } else if (g === 'give') {
    T[5 * 3 + 2] = 1.05; T[5 * 3] = .02; T[6 * 3 + 2] = .45; T[3 * 3 + 2] = .8; T[3 * 3] = -.05; T[4 * 3 + 2] = .7; T[1 * 3 + 2] -= .1; T[2 * 3 + 2] -= .15;
  } else if (g === 'startle') {
    T[3 * 3 + 2] = 1.3; T[3 * 3] = -.55; T[4 * 3 + 2] = 1.9; T[5 * 3 + 2] = 1.3; T[5 * 3] = .55; T[6 * 3 + 2] = 1.9; T[1 * 3 + 2] += .3; T[2 * 3 + 2] += .15;
    T[7 * 3 + 2] += .25; T[8 * 3 + 2] -= .45; T[9 * 3 + 2] += .1; T[10 * 3 + 2] -= .3;
  } else if (g === 'angry') {
    T[5 * 3 + 2] = 1.75; T[5 * 3] = .35; T[6 * 3 + 2] = 1.5 + .45 * Math.sin(t * 15); T[3 * 3] = -.7; T[3 * 3 + 2] = -.25; T[4 * 3 + 2] = 1.7; T[4 * 3 + 1] = -.8; T[1 * 3 + 2] -= .12; T[2 * 3 + 2] += .1;
  } else if (g === 'eat') {
    const e = Math.max(0, Math.sin(t * .9 + H.seed)) ** 6;
    T[5 * 3 + 2] = .5 + .35 * e; T[5 * 3] = -.12; T[6 * 3 + 2] = 1.05 + 1.0 * e; T[3 * 3 + 2] = .55; T[3 * 3] = .05; T[4 * 3 + 2] = 1.05; T[2 * 3 + 2] = -.2 + .12 * e;
  } else if (g === 'look') { T[2 * 3 + 1] = H.lookYaw || 0; }
}
function poseSit(T) {
  T[7 * 3 + 2] = 1.5; T[9 * 3 + 2] = 1.48; T[8 * 3 + 2] = -1.45; T[10 * 3 + 2] = -1.5; T[11 * 3 + 2] = -.05; T[12 * 3 + 2] = .02;
  T[7 * 3] = -.08; T[9 * 3] = .08; T[1 * 3 + 2] = -.08;
}
function poseDown(T, t, H) { // lying on the back, limbs splayed, a little twitch
  T[3 * 3 + 2] = 2.2; T[3 * 3] = -.7; T[4 * 3 + 2] = .6; T[5 * 3 + 2] = 1.6; T[5 * 3] = .9; T[6 * 3 + 2] = .9;
  T[7 * 3 + 2] = .35; T[8 * 3 + 2] = -.7; T[9 * 3 + 2] = .1; T[10 * 3 + 2] = -.2; T[7 * 3] = -.15; T[9 * 3] = .2; T[2 * 3 + 1] = .6 * Math.sin(H.seed);
}
function poseCrouch(T) {
  T[7 * 3 + 2] = 1.7; T[8 * 3 + 2] = -2.2; T[9 * 3 + 2] = 1.2; T[10 * 3 + 2] = -1.9; T[11 * 3 + 2] = .5; T[12 * 3 + 2] = .7;
  T[1 * 3 + 2] = -.55; T[0 * 3 + 2] = -.3; T[3 * 3 + 2] = .9; T[4 * 3 + 2] = .5; T[5 * 3 + 2] = .7; T[6 * 3 + 2] = .6; T[2 * 3 + 2] = .4;
}
function newHuman(M, x, z, h, hs) {
  return { M, x, z, h, hd: h, hs: hs || 1, ph: rnd() * 6.28, spd: 0, mv: 0, rot: new Float32Array(HN * 3), skin: new Float32Array(HN * 16), ox: 0, oy: 0, fall: 0, st: 'walk', g: '', t: 0, seed: rnd() * 10, vis: false, hand: [x, 1, z], ex: 0, ez: 0 };
}
// advance a human's animation; the caller has set H.mv (moving speed), H.g (gesture) and H.low ('' | 'sit' | 'down' | 'getup')
function animHuman(H, dt) {
  H.t += dt;
  H.spd = lerp(H.spd, H.mv, Math.min(1, dt * 6));
  const stride = 1.45 * H.hs * (1 + clamp((H.spd - 2) * .25, 0, .6));
  H.ph += H.spd * dt * Math.PI * 2 / stride;
  H.hd += wrapA(H.h - H.hd) * Math.min(1, dt * 7);
  const T = _TP; T.fill(0);
  let oy = 0, fallT = 0;
  if (H.low === 'sit') { poseSit(T); oy = -.43; }
  else if (H.low === 'down') { poseDown(T, H.t, H); fallT = 1.5; oy = .02; }
  else if (H.low === 'getup') {
    const k = clamp(H.lt / 1.3, 0, 1);
    if (k < .55) { poseCrouch(T); fallT = 1.5 * (1 - sstep(k / .55)); oy = lerp(.02, -.42, sstep(k / .55)); }
    else { poseCrouch(T); const q = sstep((k - .55) / .45); for (let i = 0; i < T.length; i++) T[i] *= 1 - q; oy = -.42 * (1 - q); }
  } else {
    const a = clamp(H.spd / 1.3, 0, 1), run = clamp((H.spd - 2.3) / 1.8, 0, 1);
    if (a > .02) poseWalk(T, H.ph, a, run);
    poseIdle(T, H.t, 1 - a, H.seed);
    oy = (.018 * a + .02 * run) * Math.cos(2 * H.ph) - .012 * a - .03 * run;
  }
  if (H.g) gesture(T, H.g, H.t, H);
  if (H.g === 'startle') oy -= .04;
  const k = Math.min(1, dt * (H.low === 'down' ? 6 : 12)), r = H.rot;
  for (let i = 0; i < T.length; i++) r[i] += (T[i] - r[i]) * k;
  H.oy = lerp(H.oy, oy, k); H.fall = lerp(H.fall, fallT, Math.min(1, dt * (H.low === 'down' ? 7 : 5)));
  H.ox = 0;
  // world root: position, heading, fall pivot at the feet, uniform scale
  mTRS(_HW, H.x + H.ex, H.fall > .01 ? Math.sin(H.fall) * .1 : 0, H.z + H.ez, 0, -H.hd, H.fall);
  for (let i = 0; i < 3; i++) { _HW[i] *= H.hs; _HW[4 + i] *= H.hs; _HW[8 + i] *= H.hs; }
  computeSkin(H, _HW, null);
}

// ---------------- the rider ----------------
const RIDE = {
  cycle: { seat: [-.25, 1.0], lean: -.62, grip: [.58, .98, .27], pedal: true },
  scooter: { seat: [-.22, .96], lean: -.22, grip: [.5, 1.11, .3], foot: [.1, .56, .15] },
  moto: { seat: [-.3, .98], lean: -.5, grip: [.48, 1.13, .29], foot: [-.12, .52, .2] },
};
const RIDER = { H: null, foot: 0, reach: 0, reachP: null, carry: 0, prevFall: 0 };
function riderIK(H, Gv) {
  const C = RIDER.cfg, PM = RIDER.PM, s = H.hs;
  const up = V.norm([PM[4], PM[5], PM[6]]), fw = V.norm([PM[0], PM[1], PM[2]]), sd = V.norm([PM[8], PM[9], PM[10]]);
  const J = H.M.J;
  // arms → grips
  for (const [ua, fa, sg] of [[3, 4, 1], [5, 6, -1]]) {
    const A = mPt(Gv[1], J[ua][0] - J[1][0], J[ua][1] - J[1][1], J[ua][2] - J[1][2]);
    let T = mPt(PM, C.grip[0] - .02, C.grip[1] + .02, C.grip[2] * sg);
    if (sg < 0 && RIDER.reach > .01 && RIDER.reachP) T = V.lerp(T, RIDER.reachP, RIDER.reach);
    const pole = V.add(V.add(V.sc(fw, -.7), V.sc(up, -.35)), V.sc(sd, .5 * sg));
    ik2(Gv[ua], Gv[fa], A, T, H.M.lUA * s, (H.M.lFA + .07) * s, pole, true, s);
  }
  // legs → pegs / floorboard / pedals, or a foot on the ground when stopped
  for (const [th, sh, ft, sg] of [[7, 8, 11, 1], [9, 10, 12, -1]]) {
    const A = mPt(Gv[0], J[th][0] - J[0][0], J[th][1] - J[0][1], J[th][2] - J[0][2]);
    let L;
    if (C.pedal) { const a = RIDER.crank + (sg > 0 ? 0 : Math.PI); L = [Math.cos(a) * .17, .35 + Math.sin(a) * .17 + .085, .13 * sg]; }
    else L = [C.foot[0], C.foot[1], C.foot[2] * sg];
    let T = mPt(PM, L[0], L[1], L[2]);
    if (sg > 0 && RIDER.foot > .01) { const g = [pl.x + Math.cos(pl.h) * .05 - Math.sin(pl.h) * .42, .09, pl.z + Math.sin(pl.h) * .05 + Math.cos(pl.h) * .42]; T = V.lerp(T, g, RIDER.foot); }
    const pole = V.add(V.add(fw, V.sc(up, .25)), V.sc(sd, .25 * sg));
    const E = ik2(Gv[th], Gv[sh], A, T, H.M.lTH * s, H.M.lSH * s, pole, false, s);
    const F = Gv[ft];
    F[0] = fw[0] * s; F[1] = fw[1] * s; F[2] = fw[2] * s; F[3] = 0; F[4] = up[0] * s; F[5] = up[1] * s; F[6] = up[2] * s; F[7] = 0;
    F[8] = sd[0] * s; F[9] = sd[1] * s; F[10] = sd[2] * s; F[11] = 0; F[12] = E[0]; F[13] = E[1]; F[14] = E[2]; F[15] = 1;
  }
}
function updRider(dt) {
  const v = VEH(G.veh);
  if (!HUM.rider || v.kind !== 'two' || (FOOT.on && FOOT.phase !== 'mount' && FOOT.phase !== 'dismount')) { RIDER.on = false; return; }
  if (!RIDER.H || RIDER.H.M !== HUM.rider) RIDER.H = newHuman(HUM.rider, pl.x, pl.z, pl.h, 1.0);
  const H = RIDER.H; RIDER.on = true;
  const kind = G.veh === 'cycle' ? 'cycle' : G.veh === 'moto' ? 'moto' : 'scooter', C = RIDE[kind];
  if (pl.fallen > 0) { // thrown off: tumble, lie, get up
    const p = 1 - pl.fallen / 2.8;
    if (!RIDER.prevFall) { H.t = 0; H.low = 'down'; H.fall = .3; }
    H.low = p < .68 ? 'down' : 'getup'; H.lt = (p - .68) * 2.8; H.g = p < .68 ? '' : (p > .9 ? 'angry' : '');
    H.h = pl.fallDir + Math.PI; H.mv = 0;
    const off = .9 + Math.min(1, p * 4) * .9; H.x = pl.x + Math.cos(pl.fallDir) * off; H.z = pl.z + Math.sin(pl.fallDir) * off;
    RIDER.prevFall = 1; animHuman(H, dt); return;
  }
  if (RIDER.prevFall) { RIDER.prevFall = 0; H.low = ''; H.fall = 0; H.g = ''; }
  H.hd = pl.h;
  RIDER.crank = pl.odo * 1.9;
  const spd = Math.abs(pl.v), stopped = spd < .7 && G.mode === 'city';
  RIDER.foot = lerp(RIDER.foot, stopped ? 1 : 0, Math.min(1, dt * 6));
  // reach for the bag at hand-overs
  const nh = HANDOFF.H && (G.state === 'picking' || G.state === 'dropping') ? HANDOFF.H : null;
  RIDER.reach = lerp(RIDER.reach, nh && Math.hypot(nh.x - pl.x, nh.z - pl.z) < 2.2 ? .85 : 0, Math.min(1, dt * 4));
  if (nh) RIDER.reachP = nh.hand;
  const r = H.rot; r.fill(0);
  const acc = clamp(pl.thr - pl.brk, -1, 1);
  const lean = C.lean - (kind === 'cycle' ? Math.min(spd / 10, 1) * .12 : 0) - acc * .05 + RIDER.foot * .1;
  r[0 * 3 + 2] = lean * .35; r[1 * 3 + 2] = lean * .65 + Math.sin(G.t * 1.5) * .01; r[1 * 3] = -pl.lean * .25 + (kind === 'cycle' && spd > 1 ? Math.sin(RIDER.crank) * .04 : 0);
  r[2 * 3 + 2] = -lean * .92 - .05; r[2 * 3 + 1] = -pl.steer * .35 + RIDER.reach * -.5; r[2 * 3] = pl.lean * .3;
  const s = H.hs;
  RIDER.PM = playerMatrix(); RIDER.cfg = C;
  mMul(_HW, RIDER.PM, (mTRS(_HL, C.seat[0], C.seat[1] + .09 - .98 * s, 0, 0, 0, 0), _HL));
  for (let i = 0; i < 3; i++) { _HW[i] *= s; _HW[4 + i] *= s; _HW[8 + i] *= s; }
  H.ox = 0; H.oy = 0; H.x = pl.x; H.z = pl.z;
  computeSkin(H, _HW, riderIK);
}

// ---------------- pedestrians ----------------
const peds = [];
const PEDS = { n: 0, seg: [[1, 0], [0, 1], [-1, 0], [0, -1]], onRoad: [] };
function blockAt(x, z) { for (const b of CITY.blocks) if (x > b.x0 - .01 && x < b.x1 + .01 && z > b.z0 - .01 && z < b.z1 + .01) return b; return null; }
function pedPlace(p, b, inset, s) {
  p.blk = b; p.inset = inset; p.b = [b.x0 + inset, b.z0 + inset, b.x1 - inset, b.z1 - inset];
  p.per = 2 * ((p.b[2] - p.b[0]) + (p.b[3] - p.b[1])); p.s = s; p.seg = pedSeg(p);
}
function pedSeg(p) { const w = p.b[2] - p.b[0], d = p.b[3] - p.b[1]; let s = ((p.s % p.per) + p.per) % p.per; return s < w ? 0 : s < w + d ? 1 : s < 2 * w + d ? 2 : 3; }
function pedPos(p) {
  const [x0, z0, x1, z1] = p.b, w = x1 - x0, d = z1 - z0; let s = ((p.s % p.per) + p.per) % p.per;
  if (s < w) return [x0 + s, z0]; s -= w; if (s < d) return [x1, z0 + s]; s -= d; if (s < w) return [x1 - s, z1]; s -= w; return [x0, z1 - s];
}
function pedSFor(p, x, z) { // perimeter coordinate of a point on p.b
  const [x0, z0, x1, z1] = p.b, w = x1 - x0, d = z1 - z0;
  if (Math.abs(z - z0) < .05) return x - x0; if (Math.abs(x - x1) < .05) return w + (z - z0); if (Math.abs(z - z1) < .05) return w + d + (x1 - x); return 2 * w + d + (z1 - z);
}
function spawnPed(p, near) {
  const bl = CITY.blocks; if (!bl.length) return;
  let b = null;
  for (let k = 0; k < 30 && !b; k++) {
    const c = bl[(rnd() * bl.length) | 0]; const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2; const d = Math.hypot(cx - pl.x, cz - pl.z);
    if (!near || (d < 150 && d > 30)) b = c;
  }
  if (!b) b = bl[(rnd() * bl.length) | 0];
  pedPlace(p, b, 1.3 + rnd() * .9, rnd() * 400);
  p.dir = rnd() < .5 ? 1 : -1; p.sp = 1.05 + rnd() * .55; p.st = 'walk'; p.t = 0; p.low = ''; p.g = ''; p.ex = p.ez = 0; p.cd = 0; p.wait = 0;
  p.H.M = HUM.peds[(rnd() * HUM.peds.length) | 0]; p.H.hs = (p.H.M.d.fem ? .93 : .98) + rnd() * .09;
  const q = pedPos(p); p.H.x = q[0]; p.H.z = q[1]; p.seg = pedSeg(p); p.H.h = p.H.hd = Math.atan2(PEDS.seg[p.seg][1] * p.dir, PEDS.seg[p.seg][0] * p.dir);
}
function spawnPeds(n) {
  peds.length = 0;
  if (!HUM.peds.length || !CITY.blocks || !CITY.blocks.length) return;
  for (let i = 0; i < n; i++) { const p = { H: newHuman(HUM.peds[0], 0, 0, 0, 1) }; spawnPed(p, false); peds.push(p); }
  // near the player first: half the crowd starts close
  for (let i = 0; i < n / 2; i++) spawnPed(peds[i], true);
  spawnNPCs();
}
// red time remaining for traffic moving along an axis (see sigState)
function redLeft(ax) { const t = G.t % 16; return ax === 'x' ? (t >= 7 ? 16 - t : 0) : (t >= 15 ? 16 - t + 8 : t < 8 ? 8 - t : 0); }
function shout(x, z, pitch) {
  if (!Audio2.ready || G.mode !== 'city') return; const d = Math.hypot(x - pl.x, z - pl.z); if (d > 30) return;
  const c = Audio2.ctx, t = c.currentTime, g = c.createGain(), o = c.createOscillator(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(190 * pitch, t); o.frequency.linearRampToValueAtTime(290 * pitch, t + .08); o.frequency.exponentialRampToValueAtTime(170 * pitch, t + .32);
  f1.type = 'bandpass'; f1.frequency.setValueAtTime(600, t); f1.frequency.linearRampToValueAtTime(820, t + .1); f1.Q.value = 5;
  f2.type = 'bandpass'; f2.frequency.setValueAtTime(1800, t); f2.frequency.linearRampToValueAtTime(2300, t + .12); f2.Q.value = 7;
  const v = Math.max(0, 1 - d / 30) * .35; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + .36);
  o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(Audio2.out); o.start(t); o.stop(t + .4);
}
function playerBox() { const v = VEH(G.veh); return v.kind === 'four' ? (G.veh === 'truck' ? [3.4, 1.3] : [2.3, 1.05]) : [.9, .35]; }
// returns true if the human was struck
function pedVsPlayer(p, H, dt) {
  if (G.mode !== 'city' || pl.fallen > 0 || FOOT.on) return false;
  const spd = Math.abs(pl.v); const px = H.x + H.ex, pz = H.z + H.ez;
  const dx = px - pl.x, dz = pz - pl.z; if (Math.abs(dx) > 14 || Math.abs(dz) > 14) return false;
  const c = Math.cos(pl.h), s = Math.sin(pl.h); const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  const [hl, hw] = playerBox();
  if (p.st === 'down' || p.st === 'getup') return false;
  // contact
  if (Math.abs(lx) < hl + .28 && Math.abs(lz) < hw + .28) {
    if (spd > 2.4 && p.cd <= 0) {
      p.st = 'down'; p.t = 0; p.cd = 6; H.low = 'down'; H.g = ''; H.t = 0;
      const dirv = Math.sign(pl.v) || 1; p.vx = c * pl.v * .55 + (rnd() - .5) * 1.2; p.vz = s * pl.v * .55 + (rnd() - .5) * 1.2;
      H.h = Math.atan2(-s * dirv, -c * dirv); H.hd = H.h; // face the impact, fall backwards
      const k = Math.min(.8, spd / 15);
      if (pl.crashCd < 0) { crash(k, 'ped'); if (VEH(G.veh).kind === 'two' && spd > 9) fallOff(pl.h, spd * .4); }
      pl.v *= .45;
      const fine = Math.round(40 * cityMult() / 5) * 5 + 10; G.cash = Math.max(0, G.cash - fine); G.stats.pedHits = (G.stats.pedHits || 0) + 1;
      toast('PEDESTRIAN HIT!<small>−' + money(fine) + ' fine · watch the pavement</small>');
      shout(px, pz, H.M.d.fem ? 1.5 : 1);
      for (let i = 0; i < 10; i++) emit(px, .4, pz, [(rnd() - .5) * 3, rnd() * 2, (rnd() - .5) * 3], .12, [.55, .5, .45, .5], .7, 0, .8);
      return true;
    }
    // slow bump: shove aside
    const push = (hw + .28 - Math.abs(lz)) * Math.sign(lz || 1); H.ex += -s * push * .5; H.ez += c * push * .5;
    if (p.st !== 'startle' && p.cd <= 0) { p.st = 'startle'; p.t = 0; p.cd = 3; H.g = 'startle'; shout(px, pz, H.M.d.fem ? 1.5 : 1); }
    return false;
  }
  // near miss / predicted conflict → jump out of the way
  if (spd > 3.5 && p.cd <= 0 && p.st !== 'startle') {
    const vx = c * pl.v, vz = s * pl.v; const tca = (dx * vx + dz * vz) / (spd * spd);
    if (tca > 0 && tca < .85) {
      const mx = dx - vx * tca, mz = dz - vz * tca; const miss = Math.hypot(mx, mz);
      if (miss < hw + 1.1) {
        p.st = 'startle'; p.t = 0; p.cd = 4; H.g = 'startle';
        let side = Math.sign(-vx * dz + vz * dx) || 1; p.dvx = -s * side * Math.sign(pl.v || 1); p.dvz = c * side * Math.sign(pl.v || 1);
        if (miss > .1) { p.dvx = mx / miss; p.dvz = mz / miss; }
        H.h = Math.atan2(-dz, -dx); shout(px, pz, (H.M.d.fem ? 1.5 : 1) * (.9 + rnd() * .2));
        G.stats.nearMiss = (G.stats.nearMiss || 0) + 1;
      }
    }
  }
  return false;
}
function updPed(p, dt) {
  const H = p.H; p.cd -= dt; p.t += dt;
  let mv = 0;
  if (p.st === 'walk' || p.st === 'idle' || p.st === 'phone') {
    if (p.st === 'walk') {
      const s0 = p.seg; p.s += p.sp * p.dir * dt; mv = p.sp; const sn = pedSeg(p);
      if (sn !== s0) { // reached a corner: maybe cross the street
        const dd = PEDS.seg[s0], d = [dd[0] * p.dir, dd[1] * p.dir];
        const q = pedPos(p);
        if (rnd() < .35 && G.mode !== "flight") {
          const cx = d[0] > 0 ? p.b[2] : d[0] < 0 ? p.b[0] : q[0], cz = d[1] > 0 ? p.b[3] : d[1] < 0 ? p.b[1] : q[1];
          const span = 2 * (RW / 2 + p.inset), Dx = cx + d[0] * span, Dz = cz + d[1] * span; const nb = blockAt(Dx - d[0] * p.inset, Dz - d[1] * p.inset);
          if (nb && nb !== p.blk) { p.st = 'wait'; p.t = 0; p.cross = { x0: cx, z0: cz, x1: Dx, z1: Dz, d, ax: d[0] !== 0 ? 'z' : 'x', nb }; p.s -= p.sp * p.dir * dt; H.h = Math.atan2(d[1], d[0]); }
        }
      }
      if (p.st === 'walk' && rnd() < dt * .025) { p.st = rnd() < .5 ? 'phone' : 'idle'; p.t = 0; p.dur = 2 + rnd() * 5; }
      if (p.st === 'walk' && rnd() < dt * .006) p.dir *= -1;
    } else if (p.t > p.dur) p.st = 'walk';
    const q = pedPos(p); H.x = q[0]; H.z = q[1];
    if (p.st === 'walk') { const sg = PEDS.seg[pedSeg(p)]; H.h = Math.atan2(sg[1] * p.dir, sg[0] * p.dir); }
    H.g = p.st === 'phone' ? 'phone' : ''; H.low = '';
    H.ex *= 1 - Math.min(1, dt * .8); H.ez *= 1 - Math.min(1, dt * .8);
  } else if (p.st === 'wait') { // at the kerb, wait for the cars to get a red light
    const c = p.cross; H.g = p.t > 3 ? 'look' : ''; H.lookYaw = Math.sin(p.t * .9) * .7;
    if (redLeft(c.ax === 'z' ? 'z' : 'x') > 5.5 || p.t > 14) { p.st = 'cross'; p.t = 0; H.g = ''; }
  } else if (p.st === 'cross') {
    const c = p.cross; const L = Math.hypot(c.x1 - c.x0, c.z1 - c.z0); const sp = p.sp * 1.3; mv = sp;
    const k = clamp(p.t * sp / L, 0, 1); H.x = lerp(c.x0, c.x1, k); H.z = lerp(c.z0, c.z1, k); H.h = Math.atan2(c.d[1], c.d[0]); H.g = '';
    H.ex *= 1 - Math.min(1, dt * .8); H.ez *= 1 - Math.min(1, dt * .8);
    if (k >= 1) {
      pedPlace(p, c.nb, p.inset, 0); p.s = pedSFor(p, c.x1, c.z1); p.st = 'walk'; p.cross = null;
      const segAt = v => { const o = p.s; p.s = v; const r = PEDS.seg[pedSeg(p)]; p.s = o; return r; };
      const a = segAt(p.s + .05), b = segAt(p.s - .05);
      p.dir = a[0] * c.d[0] + a[1] * c.d[1] > .5 ? 1 : -(b[0] * c.d[0] + b[1] * c.d[1]) > .5 ? -1 : (rnd() < .5 ? 1 : -1);
      p.seg = pedSeg(p);
    }
  } else if (p.st === 'startle') {
    const k = p.t < .35 ? 1 : 0; const j = 2.6 * k; H.ex += (p.dvx || 0) * j * dt; H.ez += (p.dvz || 0) * j * dt; mv = 0;
    if (p.t > .9) { p.st = 'angry'; p.t = 0; H.g = 'angry'; }
  } else if (p.st === 'angry') {
    H.g = 'angry'; H.h = Math.atan2(pl.z - H.z - H.ez, pl.x - H.x - H.ex); if (p.t > 1.6) { p.st = p.cross ? 'cross' : 'walk'; p.t = 0; H.g = ''; if (p.cross) p.t = 0; }
  } else if (p.st === 'down') {
    H.ex += p.vx * dt; H.ez += p.vz * dt; const f = Math.max(0, 1 - dt * 3.5); p.vx *= f; p.vz *= f;
    if (p.t > 3) { p.st = 'getup'; p.t = 0; H.low = 'getup'; H.lt = 0; }
  } else if (p.st === 'getup') {
    H.lt = p.t; if (p.t > 1.35) { H.low = ''; p.st = 'angry'; p.t = 0; if (p.cross) { p.cross.x0 = H.x + H.ex; p.cross.z0 = H.z + H.ez; H.ex = H.ez = 0; } }
  }
  H.mv = mv;
  pedVsPlayer(p, H, dt);
}

// ---------------- restaurant staff, diners, customers ----------------
const NPCS = { staff: [], diners: [], cust: null };
const HANDOFF = { H: null, wait: 0 };
function spawnNPCs() {
  NPCS.staff = []; NPCS.diners = []; NPCS.cust = null; HANDOFF.H = null;
  if (!CITY.rests) return;
  for (const r of CITY.rests) {
    const tz = r.target[1], tx = r.target[0];
    const home = [tx + 1.4, tz + H + 2.85];
    const st = newHuman(HUM.staff[r.i % HUM.staff.length], home[0], home[1], -Math.PI / 2, HUM.staff[r.i % 8].d.fem ? .96 : 1.01);
    st.home = home; st.rest = r; st.low = ''; NPCS.staff.push(st);
    for (const sd of [-1, 1]) {
      if (rnd() < .3) continue;
      const x = tx + sd * 3 - sd * .78, z = tz + H + 1.6;
      const dn = newHuman(HUM.peds[(rnd() * HUM.peds.length) | 0], x, z, sd > 0 ? 0 : Math.PI, .97 + rnd() * .07);
      dn.low = 'sit'; dn.g = 'eat'; dn.chair = true; NPCS.diners.push(dn);
    }
  }
}
function walkTo(Hh, x, z, sp, dt) {
  const dx = x - Hh.x, dz = z - Hh.z, d = Math.hypot(dx, dz);
  if (d < (Hh.arr ? .7 : .12)) { Hh.mv = 0; Hh.arr = 1; return true; }
  Hh.arr = 0;
  const v = Math.min(sp, d * 3); Hh.x += dx / d * v * dt; Hh.z += dz / d * v * dt; Hh.h = Math.atan2(dz, dx); Hh.mv = v; return false;
}
function spotNormal(t) { // which side of the road the building is on (spots/targets sit on the road centre line)
  if (t.length > 3) return [t[2], t[3]];
  const onX = Math.abs(t[1] / S - Math.round(t[1] / S)) < .01; // on a road running along x
  if (onX) { const b = blockAt(t[0], t[1] + H + 1); return b ? [0, 1] : [0, -1]; }
  const b = blockAt(t[0] + H + 1, t[1]); return b ? [1, 0] : [-1, 0];
}
// keep the rider waiting at the kerb until the person handing over the order has walked up (max ~5 s)
function holdDwell(dt) { if (G.dwell > .9 && HANDOFF.wait < 5) { G.dwell = .9; HANDOFF.wait += dt; } }
function updNPCs(dt) {
  HANDOFF.H = null; if (G.state !== 'picking' && G.state !== 'dropping') HANDOFF.wait = 0;
  const o = G.order, cityOn = G.mode === 'city' || G.mode === 'menu';
  if (!cityOn) return;
  for (const s of NPCS.staff) {
    const mine = o && o.from === s.rest.target && (G.state === 'pickup' || G.state === 'picking');
    const dP = Math.hypot(pl.x - s.home[0], pl.z - s.home[1]);
    s.bag = mine;
    if (mine && G.state === 'picking') {
      const n = [0, 1]; const tx = pl.x + n[0] * 1.05, tz = pl.z + n[1] * 1.05;
      if (walkTo(s, tx, tz, 2.3, dt)) { s.h = Math.atan2(pl.z - s.z, pl.x - s.x); s.g = 'give'; } else { s.g = 'hold'; holdDwell(dt); }
      HANDOFF.H = s;
    } else if (mine && dP < 40) {
      const cx = clamp(pl.x, s.rest.target[0] - 7, s.rest.target[0] + 7), cz = s.rest.target[1] + H + .45;
      if (walkTo(s, cx, cz, 1.7, dt)) { s.h = Math.atan2(pl.z - s.z, pl.x - s.x); s.g = dP > 9 ? 'wave' : 'give'; } else s.g = 'hold';
    } else {
      s.left = (s.left || 0) - dt;
      if (s.left > 0) { s.mv = 0; s.h = Math.atan2(pl.z - s.z, pl.x - s.x); s.g = 'wave'; }
      else if (walkTo(s, s.home[0], s.home[1], 1.4, dt)) { s.h = -Math.PI / 2 + Math.sin(G.t * .2 + s.seed) * .5; s.g = ''; } else s.g = '';
    }
    if (s.wasMine && !mine && o && G.state === 'deliver') s.left = 2.5;
    s.wasMine = mine;
  }
  // the customer comes out to meet the rider
  const c = NPCS.cust;
  const want = o && o.type !== 'air' && o.type !== 'freight' && (G.state === 'deliver' || G.state === 'dropping');
  if (want && !c) {
    const t = o.to; const d = Math.hypot(t[0] - pl.x, t[1] - pl.z);
    if (d < 75) {
      const n = spotNormal(t); const door = [t[0] + n[0] * (H + 2.9), t[1] + n[1] * (H + 2.9)];
      const cu = newHuman(HUM.peds[(rnd() * HUM.peds.length) | 0], door[0], door[1], Math.atan2(-n[1], -n[0]), .95 + rnd() * .1);
      cu.order = o; cu.n = n; cu.door = door; cu.low = ''; cu.st = 'wait'; NPCS.cust = cu;
    }
  }
  if (NPCS.cust) {
    const cu = NPCS.cust, n = cu.n, t = cu.order.to;
    const dP = Math.hypot(pl.x - t[0], pl.z - t[1]);
    if (cu.order === o && G.state === 'dropping') {
      cu.st = 'meet'; const tx = pl.x + n[0] * 1.05, tz = pl.z + n[1] * 1.05;
      if (walkTo(cu, tx, tz, 2.3, dt)) { cu.h = Math.atan2(pl.z - cu.z, pl.x - cu.x); cu.g = 'give'; } else { cu.g = ''; holdDwell(dt); }
      HANDOFF.H = cu; cu.bag = false;
    } else if (cu.order === o && G.state === 'deliver') {
      if (dP < 30) { const cx = t[0] + n[0] * (H + .5) + (n[0] === 0 ? clamp(pl.x - t[0], -5, 5) : 0), cz = t[1] + n[1] * (H + .5) + (n[1] === 0 ? clamp(pl.z - t[1], -5, 5) : 0); if (walkTo(cu, cx, cz, 1.6, dt)) { cu.h = Math.atan2(pl.z - cu.z, pl.x - cu.x); cu.g = dP > 8 ? 'wave' : ''; } else cu.g = ''; }
      else { cu.mv = 0; cu.g = 'phone'; }
    } else { // delivered (or cancelled): happy, then home
      if (cu.st === 'meet') { cu.st = 'happy'; cu.t2 = 0; cu.bag = !o; }
      if (cu.st === 'wait') cu.st = 'leave';
      cu.t2 = (cu.t2 || 0) + dt;
      if (cu.st === 'happy') { cu.mv = 0; cu.g = cu.t2 < 1.8 ? (cu.bag ? 'hold' : 'happy') : ''; if (cu.bag && cu.t2 < 1.8) cu.g = 'happy'; if (cu.t2 > 1.8) cu.st = 'leave'; }
      else { cu.g = cu.bag ? 'hold' : ''; if (walkTo(cu, cu.door[0], cu.door[1], 1.3, dt) || cu.t2 > 20) NPCS.cust = null; }
    }
  }
}

// ---------------- per-frame update + drawing ----------------
const HUM_ALL = [];
function updPeds(dt) {
  if (G.mode === 'flight' || !CITY.blocks) return;
  const ex = CAM.eye[0], ez = CAM.eye[2];
  PEDS.onRoad.length = 0;
  for (const p of peds) {
    updPed(p, dt);
    const H2 = p.H, x = H2.x + H2.ex, z = H2.z + H2.ez;
    // keep the crowd around the player: recycle far-away walkers
    if (Math.hypot(x - pl.x, z - pl.z) > 175 && p.st === 'walk' && CAM.aer < .5) { spawnPed(p, true); continue; }
    const d = Math.hypot(x - ex, z - ez); H2.vis = d < 130;
    if (H2.vis) animHuman(H2, dt);
    const rx = Math.abs(x - Math.round(x / S) * S), rz = Math.abs(z - Math.round(z / S) * S);
    if (rx < H || rz < H) PEDS.onRoad.push(x, z);
  }
  updNPCs(dt);
  for (const s of [...NPCS.staff, ...NPCS.diners, ...(NPCS.cust ? [NPCS.cust] : [])]) {
    const d = Math.hypot(s.x - ex, s.z - ez); s.vis = d < 130;
    if (s.vis) animHuman(s, dt);
    const rx = Math.abs(s.x - Math.round(s.x / S) * S), rz = Math.abs(s.z - Math.round(s.z / S) * S);
    if (rx < H || rz < H) PEDS.onRoad.push(s.x, s.z);
  }
  if (G.mode === 'city' || G.mode === 'menu') updRider(dt); else RIDER.on = false;
  if (G.mode === 'city') footPost(dt);
}
// cars give way to anybody standing in their lane
function pedBlocks(c, cx, cz, fx, fz) {
  const a = PEDS.onRoad;
  for (let i = 0; i < a.length; i += 2) { const ax = a[i] - cx, az = a[i + 1] - cz; const ah = ax * fx + az * fz, lt = Math.abs(-ax * fz + az * fx); if (ah > 0 && ah < c.L / 2 + 9 && lt < 2.2) return 0; }
  return 1e9;
}
function drawOneHuman(Hh, u, mesh) { gl.uniformMatrix4fv(u.uBones, false, Hh.skin); gl.bindVertexArray(mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, mesh.n); }
const _BAGM = new Float32Array(16);
function drawHumans(pass, eye, planes) {
  if (!HUM.bag) return;
  const u = curProg.u; const shadow = pass === 'shadow';
  if (shadow && R.qi < 1) { drawRiderOnly(u, pass); return; }
  const maxD = shadow ? 45 : pass === 'refl' ? 60 : 125, lodD = R.qi >= 2 ? 32 : 20;
  gl.uniformMatrix4fv(u.uM, false, ID); gl.uniform1f(u.uSkin, 1);
  const list = HUM_ALL; list.length = 0;
  for (const p of peds) list.push(p.H);
  for (const s of NPCS.staff) list.push(s); for (const s of NPCS.diners) list.push(s); if (NPCS.cust) list.push(NPCS.cust);
  const withBag = [];
  for (const Hh of list) {
    if (!Hh.vis) continue; const x = Hh.x + (Hh.ex || 0), z = Hh.z + (Hh.ez || 0);
    const d = Math.hypot(x - eye[0], z - eye[2]); if (d > maxD) continue;
    if (planes && !aabbVisible(planes, [x - 1.2, 0, z - 1.2], [x + 1.2, 2.1, z + 1.2])) continue;
    drawOneHuman(Hh, u, d < lodD && !shadow ? Hh.M.hi : Hh.M.lo);
    if (Hh.bag || Hh.chair) withBag.push(Hh);
  }
  drawRiderOnly(u, pass, true);
  gl.uniform1f(u.uSkin, 0);
  for (const Hh of withBag) {
    if (Hh.chair) { mTRS(_BAGM, Hh.x - Math.cos(Hh.h) * .08, 0, Hh.z - Math.sin(Hh.h) * .08, 0, -Hh.h, 0); drawM(HUM.chair, _BAGM); }
    if (Hh.bag) { mTRS(_BAGM, Hh.hand[0], Hh.hand[1] + .04, Hh.hand[2], 0, -Hh.hd + Math.PI / 2, 0); drawM(HUM.bag, _BAGM); }
  }
  drawFootBag();
  if (RIDER.on && RIDER.H && (G.state === 'dropping' && RIDER.reach > .3)) { const h = RIDER.H.hand; mTRS(_BAGM, h[0], h[1] + .04, h[2], 0, -pl.h + Math.PI / 2, 0); drawM(HUM.bag, _BAGM); }
}
function drawRiderOnly(u, pass, skinOn) {
  if (!skinOn && FOOT.on) { gl.uniformMatrix4fv(u.uM, false, ID); gl.uniform1f(u.uSkin, 1); drawFoot(u); gl.uniform1f(u.uSkin, 0); } else if (FOOT.on) drawFoot(u);
  if (!RIDER.on || !RIDER.H || G.mode === 'flight') return;
  const fpVis = pass === 'main' && sstep(G.camTP) < .12 && CAM.aer < .05 && pl.fallen <= 0 && !window.CAMO;
  if (fpVis) return;
  if (!skinOn) { gl.uniformMatrix4fv(u.uM, false, ID); gl.uniform1f(u.uSkin, 1); }
  const d = Math.hypot(pl.x - CAM.eye[0], pl.z - CAM.eye[2]);
  drawOneHuman(RIDER.H, u, d < 30 && pass !== 'shadow' ? HUM.rider.hi : HUM.rider.lo);
  if (!skinOn) gl.uniform1f(u.uSkin, 0);
}
