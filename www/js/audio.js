"use strict";
// ============================================================================
// Delivery Rush — synthesized audio (WebAudio). No audio files needed.
// iOS: AudioContext is created/resumed inside the first user gesture.
// ============================================================================
const Audio2 = {
  ctx: null, on: true, master: null, eng: null, ready: false,
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    // iOS silent-switch workaround: play a 1-sample buffer inside the gesture
    const b = c.createBuffer(1, 1, 22050); const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);
    this.master = c.createGain(); this.master.gain.value = this.on ? .8 : 0; this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.connect(this.master); this.out = comp;
    this.loops = c.createGain(); this.loops.connect(comp); this.ducked = false;
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nb.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = w * .5 + last * 3; }
    this.noise = nb;
    const loopNoise = (type, freq, q) => { const n = c.createBufferSource(); n.buffer = nb; n.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(this.loops); n.start(); return { f, g }; };
    // engine: two detuned saws + square sub through a lowpass, with tremolo
    const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'sawtooth'; o3.type = 'square';
    const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 400; ef.Q.value = 3;
    const eg = c.createGain(); eg.gain.value = 0; const trem = c.createGain(); trem.gain.value = 1;
    const lfo = c.createOscillator(); lfo.frequency.value = 18; const lg = c.createGain(); lg.gain.value = .3; lfo.connect(lg); lg.connect(trem.gain); lfo.start();
    for (const o of [o1, o2, o3]) { o.connect(ef); o.start(); }
    ef.connect(trem); trem.connect(eg); eg.connect(this.loops);
    this.eng = { o1, o2, o3, ef, eg, lfo };
    this.wind = loopNoise('bandpass', 800, .7);
    this.rain = loopNoise('highpass', 1200, .3);
    this.rainLow = loopNoise('lowpass', 400, .5);
    this.city = loopNoise('lowpass', 250, .5);
    this.ready = true;
  },
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? .8 : 0; },
  update(dt) {
    if (!this.ready) return;
    if (UI.paused !== this.ducked) { this.ducked = UI.paused; this.loops.gain.setTargetAtTime(UI.paused ? 0 : 1, this.ctx.currentTime, .08); } // engine, wind and rain go quiet while paused
    const c = this.ctx, t = c.currentTime; MUSIC.update(c);
    const v = Math.abs(pl.v), kind = VEH(G.veh).kind, id = G.veh;
    const e = this.eng; const plane = G.mode === 'flight';
    let base = id === 'cycle' ? 0 : id === 'moto' ? 70 : id === 'truck' ? 38 : id === 'van' ? 48 : plane ? 90 : 55;
    const rpm = plane ? 1 + pl.boosting * .3 : .6 + (v / Math.max(1, vehStats().top)) * 1.4 + pl.thr * .2;
    const f = base * rpm;
    e.o1.frequency.setTargetAtTime(f, t, .05); e.o2.frequency.setTargetAtTime(f * 1.01, t, .05); e.o3.frequency.setTargetAtTime(f * .5, t, .05);
    e.ef.frequency.setTargetAtTime(300 + rpm * 700 + pl.thr * 400, t, .08);
    e.lfo.frequency.setTargetAtTime(plane ? 40 : 10 + rpm * 14, t, .1);
    const eng = id === 'cycle' || G.mode === 'menu' ? 0 : (.05 + pl.thr * .05 + (plane ? .06 : 0)) * (id === 'truck' ? 1.4 : 1);
    e.eg.gain.setTargetAtTime(eng, t, .1);
    this.wind.g.gain.setTargetAtTime(Math.min(.25, (plane ? 60 : v) * v * .0006 + (plane ? .08 : 0)), t, .2); this.wind.f.frequency.setTargetAtTime(400 + v * 40, t, .2);
    this.rain.g.gain.setTargetAtTime(W.rain * .13, t, .5); this.rainLow.g.gain.setTargetAtTime(W.rain * .1, t, .5);
    this.city.g.gain.setTargetAtTime(G.mode === 'city' ? .05 : 0, t, .5);
  },
  env(node, t0, a, peak, d) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(.0001, t0 + a + d); node.connect(g); g.connect(this.out); return g; },
  tone(f, type, t0, a, peak, d, f2) { if (!this.ready) return; const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + a + d); this.env(o, t0, a, peak, d); o.start(t0); o.stop(t0 + a + d + .05); },
  noiseHit(t0, freq, peak, d, type = 'lowpass') { if (!this.ready) return; const n = this.ctx.createBufferSource(); n.buffer = this.noise; const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; n.connect(f); this.env(f, t0, .005, peak, d); n.start(t0, Math.random()); n.stop(t0 + d + .1); },
  ding(p = 1) { if (!this.ready) return; const t = this.ctx.currentTime; this.tone(880 * p, 'sine', t, .005, .2, .4); this.tone(1320 * p, 'sine', t + .09, .005, .18, .5); },
  offer() { if (!this.ready) return; const t = this.ctx.currentTime; [660, 880, 990].forEach((f, i) => this.tone(f, 'triangle', t + i * .08, .005, .15, .25)); },
  cash() { if (!this.ready) return; const t = this.ctx.currentTime; [1200, 1600, 2000, 2400].forEach((f, i) => this.tone(f, 'square', t + i * .05, .003, .05, .15)); this.tone(523, 'triangle', t, .01, .2, .6); this.tone(784, 'triangle', t + .12, .01, .2, .7); },
  levelUp() { if (!this.ready) return; const t = this.ctx.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 'triangle', t + i * .1, .01, .2, .5)); },
  click() { if (!this.ready) return; this.tone(600, 'square', this.ctx.currentTime, .002, .05, .05); },
  crash(k) { if (!this.ready) return; const t = this.ctx.currentTime; this.noiseHit(t, 900, .6 * k + .2, .4); this.tone(90, 'sine', t, .005, .5 * k + .2, .3, 40); },
  horn(x, z) {
    if (!this.ready || G.mode !== 'city') return; const d = Math.hypot(x - pl.x, z - pl.z); if (d > 60) return; const g = Math.max(0, 1 - d / 60) * .12; const t = this.ctx.currentTime;
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    for (const f of [392, 494]) { const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; const gg = this.ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(g, t + .02); gg.gain.setValueAtTime(g, t + .35); gg.gain.linearRampToValueAtTime(0, t + .45); o.connect(gg); if (p) { gg.connect(p); } else gg.connect(this.out); o.start(t); o.stop(t + .5); }
    if (p) { const rel = Math.atan2(z - pl.z, x - pl.x) - pl.h; p.pan.value = clamp(Math.sin(rel), -1, 1); p.connect(this.out); }
  },
  playerHorn() { if (!this.ready) return; const t = this.ctx.currentTime; for (const f of [440, 554]) this.tone(f, 'square', t, .01, .09, .35); },
  thunder(delay) { if (!this.ready) return; const t = this.ctx.currentTime + delay; this.noiseHit(t, 160, .9, 2.8); this.noiseHit(t, 500, .3, .6); },
};
