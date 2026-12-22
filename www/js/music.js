"use strict";
// ============================================================================
// Delivery Rush — generated background music: a slow lo-fi loop (pads, bass,
// soft drums, sparse melody) scheduled a little ahead of the audio clock.
// ============================================================================
const MUSIC = {
  bus: null, next: 0, i: 0, bpm: 82, mel: 0,
  CH: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 65], [57, 60, 64, 67], [50, 57, 60, 65], [53, 57, 60, 67], [52, 56, 59, 62]], // Am7 F^7 C^7 G7 Am7 Dm7 F E7
  SC: [69, 72, 74, 76, 79, 81],
  hz: m => 440 * Math.pow(2, (m - 69) / 12),
  start(c) {
    this.bus = c.createGain(); this.bus.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; this.bus.connect(lp); lp.connect(Audio2.out); this.next = 0;
  },
  voice(c, f, type, t, a, peak, d) {
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + a + d); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + a + d + .05);
  },
  hit(c, t, type, f, peak, d) {
    const n = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); n.buffer = Audio2.noise; q.type = type; q.frequency.value = f;
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); n.connect(q); q.connect(g); g.connect(this.bus); n.start(t, Math.random()); n.stop(t + d + .02);
  },
  update(c) {
    if (!this.bus) this.start(c);
    const on = G.settings.music !== 0, vol = on ? (UI.paused || G.mode === 'menu' ? .5 : .32) : 0;
    this.bus.gain.setTargetAtTime(vol, c.currentTime, .4); if (!on || c.state !== 'running') { this.next = 0; return; }
    const st = 60 / this.bpm / 4; if (this.next < c.currentTime) this.next = c.currentTime + .06;
    while (this.next < c.currentTime + .25) { this.tick(c, this.next + (this.i % 2 ? st * .16 : 0), this.i, st); this.i++; this.next += st; }
  },
  tick(c, t, i, st) {
    const s = i % 16, bar = Math.floor(i / 16), ch = this.CH[bar % 8];
    if (s === 0) for (const m of ch) this.voice(c, this.hz(m), 'triangle', t, .25, .085, st * 15);
    if (s === 0 || s === 7 || s === 10) this.voice(c, this.hz(ch[0] - 24 + (s === 7 ? 12 : 0)), 'sine', t, .01, .3, st * 3);
    if (bar % 16 > 1) {
      if (s === 0 || s === 10) this.voice(c, 52, 'sine', t, .004, .4, .16);
      if (s === 4 || s === 12) this.hit(c, t, 'bandpass', 1700, .2, .14);
      if (s % 2 === 0) this.hit(c, t, 'highpass', 6500, s % 4 ? .07 : .04, .04);
    }
    if (bar % 4 !== 3 && s % 2 === 0 && Math.random() < .17) { this.mel = clamp(this.mel + ((Math.random() * 5) | 0) - 2, 0, 5); this.voice(c, this.hz(this.SC[this.mel]), 'sine', t, .008, .11, .7); }
  }
};
