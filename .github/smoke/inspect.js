// Asks the running Android app (through the WebView's DevTools socket, forwarded to port 9222) what it draws on Low
// and Medium graphics (the emulator takes 15 s a frame there and dies on High). Fails when a level draws a blank picture, invalid colours or GL errors.
const ASK = q => `(() => {
  const n = ${q}; setQuality(n); gl.getError(); const t0 = performance.now(); render(); const k = Math.min(R.W, 540), h = Math.round(k * R.H / R.W);
  const c = document.createElement('canvas'); c.width = 150; c.height = Math.round(150 * R.H / R.W); const x = c.getContext('2d'); x.drawImage(cv, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data; let s = 0, s2 = 0, m = d.length / 4; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; }
  const scene = {}; if (HDR) { gl.bindFramebuffer(gl.FRAMEBUFFER, R.t.resF); const f = new Float32Array(R.rw * 4); let bad = 0, max = 0, sum = 0, cnt = 0;
    for (let j = 1; j < 16; j++) { gl.readPixels(0, (R.rh * j / 16) | 0, R.rw, 1, gl.RGBA, gl.FLOAT, f); for (let i = 0; i < f.length; i++) { if (i % 4 === 3) continue; if (!Number.isFinite(f[i])) bad++; else { max = Math.max(max, f[i]); sum += f[i]; cnt++; } } }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); Object.assign(scene, { invalid: bad, max, mean: sum / cnt }); }
  return { q: n, size: [R.W, R.H, R.rw, R.rh], samples: R.t.samples, mean: s / m, spread: Math.sqrt(Math.max(0, s2 / m - (s / m) ** 2)), scene, ms: Math.round(performance.now() - t0), err: gl.getError(), exposure: LIGHT.exposure, jpg: c.toDataURL('image/jpeg', .6).split(',')[1] };
})()`;
const INFO = `(() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return { ua: navigator.userAgent, gpu: e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL), hdr: HDR, samples: MAX_SAMPLES, frames: R.frames, fps: R.fps, qi: R.qi, scale: R.scale, t: G.t, mode: G.mode, state: G.state }; })()`;
(async () => {
  const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(p => p.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, e) => { ws.onopen = r; ws.onerror = e; });
  let id = 0; const wait = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (wait[d.id]) wait[d.id](d); };
  const ask = expression => new Promise((r, e) => { const k = ++id; wait[k] = d => d.result && !d.result.exceptionDetails ? r(d.result.result.value) : e(new Error(JSON.stringify(d).slice(0, 600))); setTimeout(() => e(new Error('no answer in 3 minutes')), 180000); ws.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); });
  console.log('INFO', JSON.stringify(await ask(INFO))); let failed = 0;
  for (const q of [0, 1]) {
    const r = await ask(ASK(q)), jpg = r.jpg; delete r.jpg; const bad = r.spread < 12 || r.mean > 235 || r.mean < 6 || r.err || r.scene.invalid > 0; failed += bad ? 1 : 0;
    console.log((bad ? 'BAD ' : 'good ') + JSON.stringify(r)); console.log('BEGIN level' + q + '\n' + jpg + '\nEND level' + q);
  }
  console.log('INFO', JSON.stringify(await ask(INFO))); process.exit(failed ? 1 : 0);
})().catch(e => { console.log('inspect failed: ' + (e.message || e)); process.exit(1); });
