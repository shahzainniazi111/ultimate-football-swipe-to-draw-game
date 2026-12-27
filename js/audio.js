// All sound is synthesised with Web Audio, so there are no files to download.
const Sound = {
  ctx: null, vol: { sfx: .8, crowd: .6, menu: .6 }, on: true,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx, mk = () => { const g = c.createGain(); g.connect(this.master); return g; };
    this.master = c.createGain(); const lim = c.createDynamicsCompressor(); this.master.connect(lim); lim.connect(c.destination);
    this.g = { sfx: mk(), crowd: mk(), menu: mk() };
    const n = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = n.getChannelData(0); let l = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = l * .55 + w * .45; d[i] = l; } this.noise = n;
    // Crowd bed: two noise bands that swell slowly.
    this.bed = c.createGain(); this.bed.gain.value = 0; this.bed.connect(this.g.crowd);
    for (const [f, q, v, r] of [[420, .7, .5, .9], [950, .9, .32, 1.13], [230, .8, .35, .7]]) { const s = c.createBufferSource(); s.buffer = n; s.loop = true; s.playbackRate.value = r; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = v; const o = c.createOscillator(), og = c.createGain(); o.frequency.value = .07 + r * .06; og.gain.value = v * .35; o.connect(og); og.connect(g.gain); o.start(); s.connect(b); b.connect(g); g.connect(this.bed); s.start(); }
    this.apply();
  },
  apply() { if (!this.ctx) return; for (const k in this.g) this.g[k].gain.setTargetAtTime(this.on ? this.vol[k] : 0, this.ctx.currentTime, .05); },
  burst(ch, f, q, v, a, d, type = 'bandpass', f2) { const c = this.ctx; if (!c) return; const t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + a + d); b.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); s.connect(b); b.connect(g); g.connect(this.g[ch]); s.start(t, Math.random() * 2); s.stop(t + a + d + .05); },
  tone(ch, type, f, f2, v, d, at = 0) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(this.g[ch]); o.start(t); o.stop(t + d + .02); },
  kick(p = .5) { this.tone('sfx', 'sine', 150 + p * 40, 48, .75 + p * .3, .13); this.burst('sfx', 1500 + p * 1200, .8, .35 + p * .5, .002, .05); },
  touch() { this.tone('sfx', 'sine', 170, 80, .22, .06); },
  tackle() { this.burst('sfx', 500, .7, .8, .004, .16); this.tone('sfx', 'sine', 110, 45, .5, .12); },
  slide() { this.burst('sfx', 2600, .5, .28, .04, .4, 'bandpass', 700); },
  post() { for (const [f, v] of [[830, .4], [1370, .25], [2210, .14]]) this.tone('sfx', 'sine', f, f * .985, v, .7); },
  net() { this.burst('sfx', 3800, .6, .5, .01, .28, 'bandpass', 1500); },
  gloves() { this.burst('sfx', 900, .8, .9, .002, .08); this.tone('sfx', 'sine', 130, 60, .5, .1); },
  whistle(n = 1) {
    const c = this.ctx; if (!c) return;
    for (let i = 0; i < n; i++) { const d = i === n - 1 && n !== 2 ? .55 : .2, t = c.currentTime + i * .32, g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.2, t + .015); g.gain.setValueAtTime(.2, t + d - .05); g.gain.linearRampToValueAtTime(.0001, t + d); g.connect(this.g.sfx); const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 38; lg.gain.value = 130; l.connect(lg); for (const f of [2350, 2790]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; lg.connect(o.frequency); o.connect(g); o.start(t); o.stop(t + d); } l.start(t); l.stop(t + d); }
  },
  crowd(v) { if (this.ctx) this.bed.gain.setTargetAtTime(v, this.ctx.currentTime, .7); },
  roar(big = 1) { this.burst('crowd', 620, .5, 1.5 * big, .18, 3.6 * big, 'bandpass', 480); this.burst('crowd', 1500, .6, .7 * big, .12, 2.8 * big, 'bandpass', 900); for (let i = 0; i < 5 * big; i++) this.tone('crowd', 'sawtooth', 210 + Math.random() * 190, 180, .035, 1.6, Math.random() * .7); },
  ooh() { this.burst('crowd', 700, 1.2, .9, .12, 1.1, 'bandpass', 330); },
  groan() { this.burst('crowd', 420, 1.1, .8, .2, 1.4, 'bandpass', 220); },
  claps() { for (let i = 0; i < 5; i++) setTimeout(() => this.ctx && this.burst('crowd', 1700, .7, .5, .003, .09), [0, 330, 660, 830, 1000][i]); },
  ui(k = 'tap') { if (k === 'tap') { this.tone('menu', 'triangle', 520, 700, .2, .07); } else if (k === 'back') this.tone('menu', 'triangle', 480, 300, .18, .09); else if (k === 'no') { this.tone('menu', 'square', 170, 130, .1, .16); } else if (k === 'coin') { [880, 1175, 1568].forEach((f, i) => this.tone('menu', 'triangle', f, f, .2, .16, i * .07)); } else if (k === 'win') [523, 659, 784, 1047].forEach((f, i) => this.tone('menu', 'triangle', f, f, .24, .34, i * .12)); }
};
