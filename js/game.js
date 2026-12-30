// Runs a match on screen: loop, camera, drawing input, HUD, replays and sound cues.
const $ = s => document.querySelector(s);
const ACC = '#ff5430', SUN = '#ffd43a';
const Game = {
  R: null, m: null, state: 'demo', cfg: null, ctl: null, draw: null, ts: 1, loft: 'auto', rec: [], focus: 0, slowF: 0, keys: {},
  boot() {
    this.R = new Renderer($('#pitch')); this.input(); this.demo();
    addEventListener('resize', () => this.R.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') UI.pause(); });
    let last = performance.now();
    const loop = t => { const dt = UF.clamp((t - last) / 1000, 0, .05); this.perf(t - last); last = t; try { this.frame(dt); } catch (e) { console.error(e); if (this.state === 'demo') this.demo(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  },
  perf(ms) { // lower the canvas resolution when a device cannot keep up
    if (ms > 200) return; this.avg = (this.avg || 16) * .97 + ms * .03; this.pt = (this.pt || 0) + 1;
    if (this.pt > 150 && this.avg > 26 && this.R.maxDpr > 1) { this.R.maxDpr = Math.max(1, this.R.maxDpr - .5); this.R.resize(); this.pt = 0; this.avg = 16; }
  },

  // ── Starting and ending
  demo() {
    const a = UF.pick(UF.CLUBS), b = UF.pick(UF.CLUBS.filter(c => c !== a)), st = UF.STADIUMS[2]; this.state = 'demo'; this.ctl = null; this.replay = null; this.draw = null;
    this.m = new Match({ teams: [a, b], user: -1, difficulty: 2, length: 300, goalHold: 4 }); this.R.setStadium(st, this.m.teams[0].kit, this.m.teams[1].kit); this.m.start(0); this.rec = []; document.body.classList.remove('live'); Sound.ctx && Sound.crowd(.16);
  },
  start(cfg) {
    this.cfg = cfg; const s = Save.d.settings, st = UF.STADIUMS.find(x => x.id === cfg.stadium) || UF.STADIUMS[0], c = cfg.ctl ? cfg.ctl() : null;
    this.ctl = c; this.done = false; $('#call').className = '';
    let wx = cfg.weather && cfg.weather !== 'auto' ? cfg.weather : st.light === 'rain' ? 'rain' : UF.pick(['clear', 'clear', 'clear', 'clear', 'clear', 'rain', 'snow', 'wind']); if (cfg.kind === 'drill' || cfg.kind === 'challenge') wx = st.light === 'rain' ? 'rain' : 'clear'; const wind = wx === 'wind' ? (Math.random() < .5 ? -1 : 1) * (4 + Math.floor(Math.random() * 5)) : 0;
    this.m = new Match({ teams: cfg.teams, tactics: cfg.tactics, user: 0, difficulty: cfg.diff ?? s.difficulty, length: cfg.length || s.length, offsides: s.offside, drill: !!cfg.drill, startMinute: cfg.min, score: cfg.score, goalHold: 1e9, weather: wx, wind, celeb: Save.d.celeb });
    this.R.windDir = Math.sign(wind); this.R.ballSkin = Save.d.ball; $('#wind').hidden = !wind; $('#wind b').textContent = Math.abs(wind); $('#wind svg').style.transform = wind < 0 ? 'scaleX(-1)' : ''; this.commT = 0; this.feed = []; this.streak = 0; this.said = 0;
    this.st = st; this.R.setStadium(st, this.m.teams[0].kit, this.m.teams[1].kit, wx); this.caps();
    this.state = 'play'; this.replay = null; this.draw = null; this.loft = 'auto'; this.rec = []; this.focus = 0; this.finger = null; this.ts = 1; this.R.net = null; this.R.bits = [];
    document.body.classList.add('live'); $('#pips').innerHTML = ''; $('#drill').textContent = ''; $('#hint').className = ''; $('#banner').className = '';
    const [h, a] = this.m.teams; $('#bug').hidden = !!cfg.drill && !cfg.shoot && !cfg.bug;
    $('#h-name').textContent = h.info.short; $('#a-name').textContent = a.info.short; for (const [k, t] of [['#h-chip', h], ['#a-chip', a]]) { $(k).style.background = `linear-gradient(135deg,${t.kit.a} 55%,${t.kit.b} 55%)`; }
    this.setLoft('auto'); this.hudT = 0; Sound.init(); Sound.crowd(.25 + .25 * st.fill); this.wipe();
    if (c) c.init(this.m, this); else { this.m.start(0); if (!Save.d.seen.how) { Save.d.seen.how = 1; Save.put(); } this.hint('Draw a line from the ball to a team-mate'); this.tips = 0; }
    this.aim(0); this.R.snap(); this.hud();
  },
  caps() { for (const t of this.m.teams) for (const p of t.players) p.cap = p.d.id === t.tac.captain; },
  finish(res) { if (this.done) return; this.done = true; this.state = 'over'; $('#banner').className = ''; Sound.crowd(.2); document.body.classList.remove('live'); UI.finished(res, this.m, this.cfg); },
  quit() { this.done = true; this.demo(); },

  // ── Loop
  frame(dt) {
    const m = this.m, live = this.state === 'play' || this.state === 'demo';
    if (this.replay) return this.playReplay(dt);
    let want = 1;
    if (this.state === 'play') {
      const s = Save.d.settings.draw;
      if (this.draw) want = s === 'freeze' ? 0 : s === 'slow' ? .1 : .4;
      else if (m.aerial) want = .05; else if (this.focus > 0) { this.focus -= dt; want = s === 'real' ? 1 : .42; }
      this.ts += (want - this.ts) * Math.min(1, dt * 16); if (want < this.ts && this.draw) this.ts = Math.max(want, this.ts * .8);
      if (m.aerial && !this.draw) { m.aerial.t -= dt; if (m.aerial.t <= 0) m.aerialTimeout(); }
      if (this.ctl?.freeze > 0 && !this.draw) this.ts = 0;
      this.keyMove(); if (m.phase !== 'play') m.finger = null; else m.finger = this.finger ? this.R.ground(this.finger.x, this.finger.y) : this.keyF;
    } else this.ts = 1;
    if (live) {
      let sim = dt * this.ts; const total = sim;
      while (sim > 1e-6) { const h = Math.min(sim, 1 / 60); m.step(h); sim -= h; if (this.state !== 'play' && this.state !== 'demo') break; }
      this.events(m.drain()); if (this.m !== m) return;
      if (this.state === 'play') { m.aiSubs(); this.chat(); if (this.ctl) this.ctl.tick(dt, total); if (this.state !== 'play') return; }
      this.record(total);
      if (this.draw && !m.canDraw()) this.draw = null;
      if (this.state === 'play' && m.phase === 'goal' && !this.ctl?.fin && m.goalT > 3.4) { if (Save.d.settings.replay && this.rec.length > 60) this.startReplay(); else this.wipe(() => m.skipGoal()); }
    }
    this.aim(dt); this.R.follow(dt, this.draw ? 1.6 : 3.4);
    this.R.draw(m, { players: m.all.map(p => ({ p, x: p.x, y: p.y, z: p.z, face: p.face, rp: p.rp, spd: p.spd, anim: p.anim })), ball: this.ballView() }, { under: c => this.under(c), over: c => this.over(c, dt) }, dt * (live ? Math.max(this.ts, .15) : .4));
    if (this.state === 'play') { this.hudT -= dt; if (this.hudT <= 0) { this.hudT = .12; this.hud(); } }
  },
  ballView() { const b = this.m.ball, v = Math.hypot(b.vx, b.vy); this.tr = this.tr || []; if (v > 13 && !b.owner && !b.net) { this.tr.push({ x: b.x, y: b.y, z: b.z }); if (this.tr.length > 10) this.tr.shift(); } else this.tr.shift(); return { x: b.x, y: b.y, z: b.z, rot: b.rot, trail: this.tr }; },
  record(sim) {
    if (this.state !== 'play') return; this.rT = (this.rT || 0) + sim; if (this.rT < 1 / 40) return; this.rT = 0; const m = this.m; if (m.phase === 'set' || m.phase === 'wait') { this.rec.length = 0; }
    if (m.phase === 'goal' && m.goalT > 1) return;
    this.rec.push({ b: { x: m.ball.x, y: m.ball.y, z: m.ball.z, rot: m.ball.rot }, p: m.all.map(p => ({ p, x: p.x, y: p.y, z: p.z, face: p.face, rp: p.rp, spd: p.spd, anim: p.anim && { ...p.anim } })) }); if (this.rec.length > 190) this.rec.shift();
  },
  startReplay() { this.wipe(() => { if (this.m.phase !== 'goal') return; this.replay = { i: Math.max(0, this.rec.length - 175) }; this.old = { ...this.R.cam }; $('#rep').hidden = false; }); this.m.goalT = -99; },
  playReplay(dt) {
    const r = this.replay; if (this.state === 'play') r.i += dt * 40 * .62; const f = this.rec[Math.floor(r.i)];
    if (!f || r.i >= this.rec.length - 1) return this.endReplay();
    const s = this.m.scoredBy ? -1 : 1, W = this.R.W, H = this.R.H;
    Object.assign(this.R.want, { x: f.b.x * .7, y: s > 0 ? Math.min(f.b.y + 5, 46) : f.b.y + 2, S: Math.max(this.R.baseScale() * 1.35, Math.min(W / 18, H / 26)), phi: .5, ay: .62 }); if (!r.on) { r.on = 1; this.R.snap(); }
    this.R.follow(dt, 5); r.t = r.t || []; r.t.push(f.b); if (r.t.length > 12) r.t.shift();
    this.R.draw(this.m, { players: f.p, ball: { ...f.b, trail: r.t } }, {}, dt * .6);
  },
  endReplay() { if (!this.replay || this.replay.end) return; this.replay.end = 1; this.wipe(() => { this.replay = null; $('#rep').hidden = true; this.m.skipGoal(); this.aim(0); this.R.snap(); }); this.replay.i = this.rec.length - 2; },
  wipe(fn) { const w = $('#wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); if (fn) { const m = this.m; clearTimeout(this.wt); this.wt = setTimeout(() => { if (this.m === m && !this.done) { fn(); if (!this.replay) { this.aim(0); this.R.snap(); } } }, 260); } },

  // ── Camera
  aim(dt) {
    const m = this.m, b = m.ball, R = this.R, W = R.W, H = R.H, w = R.want, base = R.baseScale(), port = H > W;
    let x = b.x, y = b.y, S = base, phi = .84, ay = port ? .6 : .62;
    const set = m.phase === 'set' ? m.set : null, k = m.kickInfo;
    if (this.state === 'demo') { S = Math.max(base * 1.12, W / 62); ay = .55; y = b.y + 2; x = b.x + (W > 900 ? -W / S * .16 : 0); phi = .74; }
    else if ((set && set.type === 'pen') || (k && k.set === 'pen' && m.phase !== 'wait')) {
      const mine = (set ? set.team : k.team) === m.user; x = 0; S = Math.min(W / 12.5, H / 21); phi = .4; if (mine) { y = 45; ay = port ? .6 : .66; } else { y = -47; ay = port ? .56 : .6; }
    } else if ((set && set.type === 'freekick') || (k && k.set === 'freekick' && k.kind === 'shot')) { const s = set || k, sx = set ? set.x : k.from.x, sy = set ? set.y : k.from.y, t = set ? set.team : k.team, d = Math.hypot(sx, HL * (t ? -1 : 1) - sy); if (d < 34) { if (!t) { x = sx * .5; y = sy + 8; S = Math.max(9.5, Math.min(W / 21, H / 27)); phi = .56; ay = .66; } } }
    else if (set && set.type === 'corner') { S = Math.max(8.5, Math.min(W / 42, H / 30)); x = b.x * (port ? .36 : .42); y = b.y > 0 ? 40 : -40; phi = .72; ay = .55; }
    else if (m.phase === 'goal' && m.scorer && m.goalT > .9) { x = m.scorer.x; y = m.scorer.y + 1; S = base * 1.35; phi = .66; ay = .58; }
    else {
      const q = m.predict(.3); x = b.owner ? b.x + b.owner.vx * .35 : q.x; y = (b.owner ? b.y + b.owner.vy * .35 : q.y) + (b.owner && b.owner.tm.i ? -4 : 5);
      if (m.aerial) { S = base * 1.25; phi = .66; y = b.y + 3; } if (this.ctl instanceof Drill && this.ctl.k === 'pass') { x = 0; y = 2; S = Math.min(W / 30, H / 34); }
      if (this.draw && this.draw.p) { const e = this.draw.p; if (e.x < W * .1) x = R.cam.x - 9; else if (e.x > W * .9) x = R.cam.x + 9; else x = R.cam.x; if (e.y < H * .12 && R.cam.y < 40) y = R.cam.y + 8; else if (e.y > H * .92) y = R.cam.y - 8; else y = R.cam.y; S = R.cam.S; phi = R.cam.phi; ay = R.cam.ay; }
    }
    const lim = Math.max(0, HW + 6 - W / S / 2); if (this.state !== 'demo' && !(set && set.type === 'corner')) x = UF.clamp(x, -lim, lim); y = UF.clamp(y, port ? -42 : -45, 45.5); if (port && this.state === 'play' && phi > .8 && y > 34) y = 34 + (y - 34) * .6;
    Object.assign(w, { x, y, S, phi, ay });
  },

  // ── Input
  input() {
    const cv = $('#pitch'), pos = e => ({ x: e.clientX, y: e.clientY });
    cv.addEventListener('pointerdown', e => {
      e.preventDefault(); Sound.init(); if (this.state !== 'play' || (this.pid !== undefined && this.pid !== e.pointerId && (this.draw || this.finger))) return; if (this.replay) return this.endReplay();
      try { cv.setPointerCapture(e.pointerId); } catch (x) {} this.pid = e.pointerId; const p = pos(e), m = this.m;
      if (m.phase === 'goal' && m.goalT > 1.2 && !this.ctl?.fin) { if (Save.d.settings.replay && this.rec.length > 60) this.startReplay(); else this.wipe(() => m.skipGoal()); return; }
      if (this.oppPen()) { this.dv = p; return; }
      if (m.canDraw()) {
        const b = this.R.p(m.ball.x, m.ball.y, m.ball.z), o = m.ball.owner, q = this.R.p(o.x, o.y, 1.2), near = Math.min(Math.hypot(p.x - b.x, p.y - b.y), Math.hypot(p.x - q.x, p.y - q.y)), free = m.phase === 'set' || m.aerial;
        if (free || near < Math.max(50, this.R.cam.S * 3)) { this.draw = { raw: [{ x: m.ball.x, y: m.ball.y }], scr: [p], p, t0: performance.now(), t1: performance.now(), len: 0, by: o, off: free && near > 60 ? { x: b.x - p.x, y: b.y - p.y } : null }; this.finger = null; return; }
      }
      this.finger = p; this.fT = performance.now();
    });
    cv.addEventListener('pointermove', e => {
      if (e.pointerId !== this.pid) return; const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const q of l.length ? l : [e]) this.move(pos(q));
    });
    const up = e => {
      if (e.pointerId !== this.pid) return; this.pid = undefined; const m = this.m;
      if (this.dv) { const p = pos(e), dx = p.x - this.dv.x, dy = p.y - this.dv.y; if (Math.hypot(dx, dy) > 18 && this.oppPen()) { const q = this.R.plane(p.x, p.y, -HL); m.swipeDive(UF.clamp(Math.abs(q.x) < Math.abs(dx) / this.R.cam.S ? dx / this.R.cam.S * 1.3 : q.x, -GW, GW), Math.max(.2, q.z)); } this.dv = null; return; }
      if (this.draw) { const d = this.draw; if (e.type === 'pointercancel') { this.draw = null; return; } this.move(pos(e)); this.draw = null; if (!m.canDraw() || m.ball.owner !== d.by) return; if (d.len < 22) { if (m.phase === 'play' && !m.aerial && m.skillMove()) { Sound.slide(); } return; } const pl = this.planOf(d); this.focus = 0; m.userKick(pl); if (Save.d.settings.shake && navigator.vibrate) try { navigator.vibrate(12); } catch (x) {} this.hint(''); }
      this.finger = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', e => e.preventDefault());
    for (const t of ['touchstart', 'touchmove', 'gesturestart']) document.addEventListener(t, e => { if (e.target === cv || (t === 'touchmove' && !e.target.closest?.('.scroll'))) e.preventDefault(); }, { passive: false });
    $('#b-loft').onclick = () => this.setLoft({ auto: 'high', high: 'low', low: 'auto' }[this.loft]);
    const press = (id, f) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); f(); });
    press('#b-tackle', () => this.tackle()); press('#b-slide', () => this.slide()); press('#b-switch', () => this.swap()); $('#b-pause').onclick = () => UI.pause();
    addEventListener('keydown', e => { if (this.state !== 'play' || e.target.matches?.('input,select,textarea')) return; const k = e.key.toLowerCase(); if (k.startsWith('arrow') || 'wasd'.includes(k)) { if (!(k === 's' && this.m.active)) this.keys[k] = 1; e.preventDefault(); } if (k === ' ') { e.preventDefault(); if (this.replay) this.endReplay(); else if (this.m.ball.owner?.tm.i === 0) this.m.skillMove(); else this.tackle(); } else if (k === 'x' || k === 'c') this.slide(); else if (k === 'q' || k === 'tab') { e.preventDefault(); this.swap(); } else if (k === 'l') $('#b-loft').click(); });
    addEventListener('keyup', e => { delete this.keys[e.key.toLowerCase()]; }); addEventListener('blur', () => { this.keys = {}; });
  },
  keyMove() { const k = this.keys, dx = (k.arrowright || k.d ? 1 : 0) - (k.arrowleft || k.a ? 1 : 0), dy = (k.arrowup || k.w ? 1 : 0) - (k.arrowdown || k.s ? 1 : 0), m = this.m, p = m.ball.owner?.tm.i === 0 ? m.ball.owner : m.active; this.keyF = p && (dx || dy) ? { x: p.x + dx * 7, y: p.y + dy * 7 } : null; },
  move(p) {
    if (this.draw) { const d = this.draw, l = d.scr[d.scr.length - 1], D = Math.hypot(p.x - l.x, p.y - l.y); d.p = p; if (D < 4) return; d.len += D; d.t1 = performance.now(); d.scr.push(p); const o = d.off || { x: 0, y: 0 }, g = this.R.ground(p.x + (d.off && d.raw.length < 8 ? o.x : 0), p.y + (d.off && d.raw.length < 8 ? o.y : 0)); d.raw.push({ x: UF.clamp(g.x, -46, 46), y: UF.clamp(g.y, -HL - 4, 75) }); }
    else if (this.finger) this.finger = p;
  },
  oppPen() { const m = this.m, k = m.kickInfo; return (m.phase === 'set' && m.set.type === 'pen' && m.set.team !== m.user) || (m.phase === 'play' && k && k.set === 'pen' && k.team !== m.user); },
  planOf(d) { const px = Math.min(this.R.W, this.R.H, 620), T = Math.max(.08, (d.t1 - d.t0) / 1000), e = this.R.plane(d.p.x, d.p.y, HL); return this.m.plan(d.raw, e, { speed: d.len / px / T, loft: this.loft }); },
  setLoft(v) { this.loft = v; $('#b-loft b').textContent = { auto: 'Auto', high: 'Lofted', low: 'Ground' }[v]; $('#b-loft').dataset.v = v; },
  tackle() { if (this.state === 'play' && this.m.userTackle()) Sound.touch(); },
  slide() { const m = this.m; if (this.state === 'play' && m.active && m.ball.owner?.tm.i !== 0 && m.slide(m.active)) Sound.slide(); },
  swap() { const m = this.m; if (!m.active) return; const l = m.on(m.teams[0]).filter(p => !p.gk).sort((a, b) => dist(a, m.ball) - dist(b, m.ball)).slice(0, 4), i = l.indexOf(m.active); m.active = l[(i + 1) % l.length]; m.chaseT = .4; Sound.ui(); },

  // ── Pitch overlays
  under(c) {
    const m = this.m, R = this.R; if (this.state === 'demo') return;
    const ring = (x, y, r, col, w = .09, f) => { const q = R.p(x, y); c.beginPath(); c.ellipse(q.x, q.y, r * q.k, r * q.k * R.sp, 0, 0, 7); if (f) { c.fillStyle = f; c.fill(); } c.strokeStyle = col; c.lineWidth = Math.max(1.5, w * q.k); c.stroke(); };
    const o = m.ball.owner, pulse = 1 + Math.sin(R.time * 9) * .06;
    if (o && o.tm.i === 0 && m.phase !== 'goal') { ring(o.x, o.y, .95 * pulse, '#fff', .11, 'rgba(255,255,255,.14)'); }
    if (m.active && m.phase === 'play') ring(m.active.x, m.active.y, .9, SUN, .11, 'rgba(255,212,58,.15)');
    if (this.ctl instanceof Drill && this.ctl.lit && this.ctl.k === 'pass') { const q = this.ctl.lit; ring(q.x, q.y, 1.5 * pulse, SUN, .16, 'rgba(255,212,58,.35)'); }
    const pl = this.draw && this.draw.raw.length > 2 ? (this.pl = this.planOf(this.draw)) : (this.pl = null);
    if (m.canDraw() && !this.draw && m.phase === 'set') ring(m.ball.x, m.ball.y, .6 + (R.time * 1.2 % 1) * 1.2, `rgba(255,255,255,${.9 - (R.time * 1.2 % 1) * .9})`, .08);
    if (pl) {
      const line = m.offLine(m.teams[0]); if (m.offsides && !m.drill && line < HL - 1 && pl.kind !== 'shot') { const a = R.p(-HW, line), b = R.p(HW, line); c.setLineDash([9, 8]); c.strokeStyle = 'rgba(255,212,58,.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); }
      const f = pl.f; c.strokeStyle = 'rgba(0,22,10,.35)'; c.lineCap = 'round'; c.lineWidth = Math.max(3, R.cam.S * .28); c.beginPath(); f.pts.forEach((p, i) => { const q = R.p(p.x, p.y); i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); }); c.stroke();
      if (pl.target) ring(pl.target.x, pl.target.y, 1.15 * pulse, pl.offside ? '#ff3b3b' : '#fff', .13, pl.offside ? 'rgba(255,59,59,.3)' : 'rgba(255,255,255,.22)');
      if (pl.kind !== 'shot') { const e = f.pts[f.pts.length - 1]; ring(e.x, e.y, .5, '#fff', .08); }
    }
  },
  over(c, dt) {
    const m = this.m, R = this.R, W = R.W, H = R.H; if (this.state === 'demo') return;
    if (m.targets && this.ctl instanceof Drill && this.ctl.k === 'shoot') for (const [x, z] of m.targets) { const q = R.p(x, HL, z); for (const [r, col] of [[.72, ACC], [.48, '#fff'], [.24, ACC]]) { c.fillStyle = col; c.beginPath(); c.arc(q.x, q.y, r * q.k, 0, 7); c.fill(); } }
    if (m.userDive && this.oppPen()) { const q = R.p(m.userDive.x, -HL, m.userDive.z); c.strokeStyle = SUN; c.lineWidth = 3; c.beginPath(); c.arc(q.x, q.y, 16, 0, 7); c.stroke(); }
    const pl = this.pl;
    if (pl) {
      const f = pl.f, q = []; for (let i = 0; i <= 40; i++) { const s = f.L * i / 40, a = m.at({ ...f, idx: 0 }, s); q.push(R.p(a.x, a.y, a.z + .2)); }
      const w = Math.max(4, R.cam.S * .36), rk = pl.kind === 'shot' ? 1 : pl.risk, cut = Math.round(rk * 40), good = pl.kind === 'shot' ? ACC : '#ffffff';
      const stroke = (a, b, col, lw) => { if (b <= a) return; c.strokeStyle = col; c.lineWidth = lw; c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (let i = a; i <= b; i++) i === a ? c.moveTo(q[i].x, q[i].y) : c.lineTo(q[i].x, q[i].y); c.stroke(); };
      stroke(0, 39, 'rgba(4,30,20,.5)', w + 4); stroke(0, Math.min(39, cut), good, w); stroke(Math.min(39, cut), 39, '#ff4b4b', w);
      const pw = this.R.reduced ? 0 : (R.time * 26) % 8; c.setLineDash([2, 14]); c.lineDashOffset = -pw * 2; stroke(0, 39, pl.kind === 'shot' ? 'rgba(255,255,255,.85)' : 'rgba(6,42,32,.55)', w * .34); c.setLineDash([]);
      const e = q[40], p = q[35], a = Math.atan2(e.y - p.y, e.x - p.x), s = w * 2.5; c.fillStyle = rk < 1 ? '#ff4b4b' : good; c.strokeStyle = 'rgba(4,30,20,.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(e.x + Math.cos(a) * s, e.y + Math.sin(a) * s); c.lineTo(e.x + Math.cos(a + 2.3) * s * .8, e.y + Math.sin(a + 2.3) * s * .8); c.lineTo(e.x + Math.cos(a + 3.14) * s * .25, e.y + Math.sin(a + 3.14) * s * .25); c.lineTo(e.x + Math.cos(a - 2.3) * s * .8, e.y + Math.sin(a - 2.3) * s * .8); c.closePath(); c.fill(); c.stroke();
      const txt = pl.offside ? 'Offside' : rk < 1 ? pl.label + ' · risky' : pl.label, lx = UF.clamp(e.x, 80, W - 80), ly = e.y < 120 ? e.y + 58 : e.y - 46; c.font = '700 17px "Barlow Condensed",sans-serif'; const tw = Math.max(74, c.measureText(txt).width + 22);
      c.fillStyle = 'rgba(6,42,32,.9)'; c.beginPath(); c.roundRect(lx - tw / 2, ly - 15, tw, 31, 6); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, lx, ly - 2); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(lx - tw / 2 + 8, ly + 9, tw - 16, 3); c.fillStyle = pl.power > .82 ? '#ff4b4b' : pl.power > .5 ? SUN : '#fff'; c.fillRect(lx - tw / 2 + 8, ly + 9, (tw - 16) * pl.power, 3);
    }
    if (m.aerial && !this.draw) { const q = R.p(m.aerial.p.x, m.aerial.p.y, 3.2), f = m.aerial.t / 1.7; c.strokeStyle = 'rgba(6,42,32,.6)'; c.lineWidth = 7; c.beginPath(); c.arc(q.x, q.y, 25, 0, 7); c.stroke(); c.strokeStyle = SUN; c.lineWidth = 5; c.beginPath(); c.arc(q.x, q.y, 25, -1.57, -1.57 + 6.283 * f); c.stroke(); }
    // Names under key players
    const tag = (p, col) => { const q = R.p(p.x, p.y); c.font = '600 14px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = 'rgba(4,30,20,.75)'; const n = p.d.name.split(' ').pop(); c.strokeText(n, q.x, q.y + 15); c.fillStyle = col; c.fillText(n, q.x, q.y + 15); };
    const o = m.ball.owner; if (o && m.phase !== 'goal') tag(o, o.tm.i ? '#ffd8cc' : '#fff'); if (m.active && m.phase === 'play' && m.active !== o) tag(m.active, SUN); if (pl && pl.target) tag(pl.target, '#fff');
    // Arrows for team-mates just off screen
    if (o && o.tm.i === 0 && (m.phase === 'play' || m.phase === 'set')) for (const p of m.on(m.teams[0])) if (p !== o && !p.gk && p.y > o.y - 12) { const q = R.p(p.x, p.y, 1); if (q.x > 6 && q.x < W - 6 && q.y > 10) continue; const x = UF.clamp(q.x, 15, W - 15), y = UF.clamp(q.y, 76, H - 120), a = Math.atan2(q.y - y, q.x - x); c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = p.run ? SUN : 'rgba(255,255,255,.85)'; c.strokeStyle = 'rgba(4,30,20,.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(10, 0); c.lineTo(-5, -7); c.lineTo(-2, 0); c.lineTo(-5, 7); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    if (this.floats) { this.floats = this.floats.filter(f => (f.t -= dt) > 0); for (const f of this.floats) { const q = R.p(f.x, f.y, 3 + (1 - f.t) * 1.5); c.globalAlpha = Math.min(1, f.t * 2); c.font = '800 30px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.fillStyle = SUN; c.strokeStyle = '#062a20'; c.lineWidth = 5; c.strokeText(f.s, q.x, q.y); c.fillText(f.s, q.x, q.y); c.globalAlpha = 1; } }
    if (!m.drill) this.radar(c);
  },
  radar(c) {
    const m = this.m, R = this.R, port = R.H > R.W, w = port ? 62 : 74, h = w * 1.5, x = Save.d.settings.left ? R.W - w - 14 : 14, y = R.H - h - 14 - (this.safeB || 0); c.fillStyle = 'rgba(6,42,32,.55)'; c.beginPath(); c.roundRect(x, y, w, h, 5); c.fill(); c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 1; c.strokeRect(x + 4, y + 4, w - 8, h - 8); c.beginPath(); c.moveTo(x + 4, y + h / 2); c.lineTo(x + w - 4, y + h / 2); c.stroke();
    const P = q => [x + w / 2 + UF.clamp(q.x / HW, -1, 1) * (w / 2 - 5), y + h / 2 - UF.clamp(q.y / HL, -1, 1) * (h / 2 - 5)];
    for (const p of m.all) if (!p.out) { const [a, b] = P(p); c.fillStyle = p.tm.kit.a; c.strokeStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(a, b, 2.6, 0, 7); c.fill(); c.stroke(); } const [a, b] = P(m.ball); c.fillStyle = '#fff'; c.beginPath(); c.arc(a, b, 2.4, 0, 7); c.fill(); c.strokeStyle = '#000'; c.stroke();
  },

  // ── HUD
  hud() {
    const m = this.m, me = m.ball.owner ? m.ball.owner.tm.i === 0 : (m.kickInfo ? m.kickInfo.team === 0 : !m.active); $('#score').textContent = this.ctl instanceof Shootout ? this.ctl.kicks.map(k => k.filter(Boolean).length).join(' - ') : m.score.join(' - '); $('#clock').textContent = this.ctl instanceof Shootout ? 'Pens' : m.minute() + "'";
    const sh = this.ctl instanceof Shootout; const pen = this.oppPen() || (m.phase === 'set' && m.set.type === 'pen'); $('#atk').hidden = sh || pen || !me; $('#def').hidden = sh || pen || me || m.drill;
  },
  drillHud(d) { const t = d.d.time ? Math.max(0, Math.ceil(d.left)) + 's' : `${Math.min(d.n, d.d.balls)}/${d.d.balls}`, s = d.score + ' pts   ' + t; if (this.ds !== s || !$('#drill').textContent) { this.ds = s; $('#drill').textContent = s; } },
  pips(k) { $('#pips').innerHTML = k.map((a, i) => `<span><b>${i ? $('#a-name').textContent : $('#h-name').textContent}</b>${Array.from({ length: Math.max(5, k[0].length, k[1].length) }, (_, j) => `<i class="${a[j] === undefined ? '' : a[j] ? 'y' : 'n'}"></i>`).join('')}</span>`).join(''); },
  hint(t) { const h = $('#hint'); if (!Save.d.settings.hints && t) return; clearTimeout(this.hT); if (!t) { h.className = ''; return; } h.textContent = t; h.className = 'on'; this.hT = setTimeout(() => { h.className = ''; }, 5200); },
  call(t, cls = '') { const e = $('#call'); e.className = ''; void e.offsetWidth; e.textContent = t; e.className = 'on ' + cls; },
  banner(t, sub = '', good = true) { const b = $('#banner'); b.className = ''; void b.offsetWidth; b.innerHTML = '<strong></strong><span></span>'; b.firstChild.textContent = t; b.lastChild.textContent = sub; b.className = 'on ' + (good ? 'good' : 'bad'); },
  float(s, p) { (this.floats = this.floats || []).push({ s, x: p.x, y: p.y, t: 1 }); },

  // Commentary line, falling back to a short call when commentary is off.
  say(k, v, short, cls) { const on = Save.d.settings.comm, t = on ? Comm.line(k, v) : short; if (!t) return; this.commT = this.R.time; this.call(t, cls); if (on) this.feed.push([this.m.minute(), t]); },
  chat() { // quieter moments between events
    const m = this.m; if (this.ctl && !(this.ctl instanceof Challenge) || !Save.d.settings.comm || m.phase !== 'play') return;
    if (m.min > 80 && this.said < 1) { this.said = 1; this.say(m.score[0] === m.score[1] ? 'level' : 'end10'); }
  },
  events(list) {
    const live = this.state === 'play', m = this.m, R = this.R;
    for (const e of list) {
      if (live && this.ctl) this.ctl.event(e);
      if (e.type === 'goal') { const s = e.team ? -1 : 1; R.net = { s, x: m.ball.x, z: m.ball.z, a: .1, v: 11 }; if (this.state === 'play') { Sound.net(); } R.cheer = e.team ? 1.5 : 5; }
      if (!live) { if (e.type === 'half') m.resumeHalf(); if (e.type === 'full') setTimeout(() => this.state === 'demo' && this.demo(), 1500); continue; }
      const nm = p => p ? p.d.name.split(' ').pop() : '';
      switch (e.type) {
        case 'kick': { const i = e.info; Sound.kick(i.kind === 'shot' ? .6 + i.power * .4 : .15 + i.power * .3); if (i.kind === 'shot') { R.turfBits(i.from.x, i.from.y); if (Save.d.settings.shake && !R.reduced) R.shake = .12 + i.power * .3; this.R.cheer = .5; if (!i.set && !i.header) this.say('shot', { p: i.by.d.name.split(' ').pop() }, ''); else if (i.set === 'freekick') this.say('fk', { p: i.by.d.name.split(' ').pop() }, ''); } if (i.team === 0 && i.kind !== 'shot' && Save.d.settings.hints && this.tips === 0 && !this.ctl) { this.tips = 1; setTimeout(() => this.m === m && this.hint('Hold the pitch to dribble. Tap the ball for a skill'), 5500); setTimeout(() => this.m === m && this.hint('Near goal? Draw your line into the net to shoot'), 14000); } break; }
        case 'receive': Sound.touch(); if (e.p.tm.i === 0 && !e.p.gk) { this.focus = .75; } if (e.inter) { this.streak = 0; this.say('cut', { p: nm(e.p) }, nm(e.p) + (e.p.tm.i ? ' cuts it out' : ' wins it back'), e.p.tm.i ? 'bad' : 'good'); }
          else if (e.same && e.k) { this.streak = this.sT === e.p.tm.i ? this.streak + 1 : 1; this.sT = e.p.tm.i; const quiet = R.time - this.commT > 2.5; if (e.k.label === 'Through ball' && Math.abs(e.p.y) > 18 && e.p.y * e.p.tm.dir > 0 && quiet) this.say('through', { p: nm(e.p) }, ''); else if (this.streak === 6 && quiet) this.say('flow', { t: e.p.tm.info.name }, ''); }
          break;
        case 'goal': { this.hint(''); const mine = e.team === 0; mine ? Sound.roar(1.2) : Sound.groan(); if (!(this.ctl instanceof Shootout || this.ctl instanceof Drill)) { this.banner(mine ? 'Goal!' : 'Goal against', e.own ? 'Own goal, ' + nm(e.p) : `${e.p?.d.name || ''} ${m.minute()}'${e.as ? ' · assist ' + nm({ d: e.as.d }) : ''}`, mine); if (mine) { R.confetti([m.teams[0].kit.a, m.teams[0].kit.b, '#fff', SUN]); if (Save.d.settings.shake && navigator.vibrate) try { navigator.vibrate([40, 40, 90]); } catch (x) {} this.goalFeats(e); }
          if (!e.own && e.p) { const k = e.info || {}, v = { p: nm(e.p), t: m.teams[e.team].info.name }; setTimeout(() => this.m === m && this.say(!mine ? 'against' : m.min > 85 ? 'late' : k.header ? 'head' : k.set === 'pen' ? 'penGoal' : k.dist > 25 ? 'long' : k.curve > 2 ? 'curl' : 'goal', v, '', mine ? 'good' : 'bad'), 1900); } } break; }
        case 'bounce': R.splash(m.ball.x, m.ball.y); break;
        case 'post': Sound.post(); Sound.ooh(); this.say('bar', {}, e.bar ? 'Off the bar!' : 'Off the post!'); if (!R.reduced) R.shake = .3; break;
        case 'save': Sound.gloves(); if (e.info && e.info.kind === 'shot') { Sound.ooh(); this.say(e.caught ? 'hold' : 'save', { p: nm(e.p) }, e.caught ? nm(e.p) + ' holds it' : 'What a save, ' + nm(e.p), e.p.tm.i ? 'bad' : 'good'); } break;
        case 'miss': Sound.ooh(); this.say(e.close ? 'close' : 'wide', { p: nm(e.info.by) }, e.close ? 'So close!' : 'Off target'); break;
        case 'block': Sound.tackle(); this.say('block', { p: nm(e.p) }, 'Blocked'); break;
        case 'tackle': Sound.tackle(); R.turfBits(e.c.x, e.c.y); this.streak = 0; this.say(e.slide ? 'slide' : 'tackle', { p: nm(e.p), q: nm(e.c) }, nm(e.p) + (e.slide ? ' slides in cleanly' : ' wins the ball'), e.p.tm.i ? 'bad' : 'good'); break;
        case 'slide': Sound.slide(); R.turfBits(e.p.x, e.p.y); break;
        case 'skill': if (e.ok) { this.say(e.foe || e.move === 'step' || e.move === 'spin' ? e.move : 'spin', { p: nm(e.p), q: nm(e.foe) }, { step: 'Step-over!', spin: 'Roulette!', nutmeg: 'Nutmeg!', elastic: 'Elastico!', rainbow: 'Rainbow flick!' }[e.move], 'good'); Sound.ooh(); } break;
        case 'aerial': this.hint(''); this.call('Header! Draw at goal', 'good'); break;
        case 'offside': Sound.whistle(1); this.say('off', { p: nm(e.p) }, 'Offside'); break;
        case 'foul': Sound.whistle(1); this.say(e.pen ? 'pen' : 'foul', { p: nm(e.p), q: nm(e.c) }, e.pen ? 'Penalty!' : 'Foul by ' + nm(e.p)); if (e.card) setTimeout(() => this.call((e.card === 'yellow' ? 'Yellow card: ' : e.card === 'second' ? 'Second yellow, off goes ' : 'Red card: ') + nm(e.p), e.card === 'yellow' ? 'yel' : 'red'), 1300); break;
        case 'setpiece': this.finger = null; if (e.kind === 'goalkick' || e.kind === 'throw' || e.kind === 'corner') { if (e.kind !== 'throw') Sound.whistle(2); setTimeout(() => this.m === m && m.phase !== 'goal' && this.call({ goalkick: 'Goal kick', throw: 'Throw-in', corner: 'Corner' }[e.kind]), 500); } this.wipeSet = setTimeout(() => { if (this.m === m) this.wipe(); }, 330); break;
        case 'ready': this.aim(0); R.snap(); if (e.team === 0 && !this.ctl?.hud && !(this.ctl instanceof Drill)) { const t = { corner: 'Draw your corner into the box', freekick: 'Draw a curve round the wall, or pass', pen: 'Draw a line into the goal', throw: 'Draw your throw', goalkick: 'Draw your goal kick' }[e.kind]; if (t) this.hint(t); } else if (e.kind === 'pen' && !this.ctl?.hud) this.hint('Swipe to dive when they strike'); break;
        case 'kickoff': Sound.whistle(1); break;
        case 'half': Sound.whistle(2); this.state = 'half'; Sound.claps(); UI.half(m); break;
        case 'subs': this.call(`${m.teams[1].info.short} make ${e.n} change${e.n > 1 ? 's' : ''}`); break;
        case 'full': Sound.whistle(3); if (this.ctl) break; this.state = 'over'; { const mm = m; setTimeout(() => { if (this.m === mm) this.finish({}); }, 1100); } break;
      }
    }
  },
  goalFeats(e) { if (e.own || !e.info || this.m.drill) return; const k = e.info; Save.d.tot.goals++; Achieve.give('first'); if (k.header) Achieve.give('head'); if (this.m.weather === 'snow') Achieve.give('snow'); if (k.dist > 25) Achieve.give('long'); if (k.curve >= 2.2 && k.kind === 'shot') Achieve.give('curl'); if (this.m.min >= 85) Achieve.give('late'); if (e.p.ms.goals >= 3) Achieve.give('hat'); (this.feat = this.feat || []).push({ m: this.m, id: e.p.d.id, header: k.header, long: k.dist > 18 }); }
};
