// Match engine: physics, rules and AI. No DOM access, so it can be simulated headless.
// Units are metres and seconds. The user's side is team 0 and always attacks towards +y.
const PITCH = { HW: 34, HL: 52.5, GW: 4.2, GH: 2.9, BW: 20.16, BD: 16.5 };
const { HW, HL, GW, GH, BW, BD } = PITCH;
const G = 9.8;
const clamp = UF.clamp, hyp = Math.hypot;
const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * .87;
const rnd = (a, b) => a + Math.random() * (b - a);

class Match {
  constructor(o) {
    this.o = o;
    this.user = o.user === undefined ? 0 : o.user; // -1 lets the AI run both sides
    this.diff = UF.DIFFS[o.difficulty ?? 1];
    this.mate = UF.DIFFS[2];
    this.len = o.length || 240; // real seconds for 90 minutes
    this.min = o.startMinute || 0;
    this.half = this.min >= 45 ? 2 : 1;
    this.added = 1 + Math.floor(Math.random() * 3);
    this.offsides = o.offsides !== false;
    this.drill = !!o.drill;
    // Weather: wet grass runs faster, snow holds the ball up, wind (m/s, sideways) pushes balls in the air.
    this.weather = o.weather || 'clear'; this.fr = { rain: 2.6, snow: 4.7 }[this.weather] || 3.5; this.wind = o.wind || 0;
    this.t = 0; this.phase = 'idle'; this.events = []; this.log = [];
    this.kickId = 0; this.kickInfo = null; this.lastPass = null;
    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, path: null, rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], last: null };
    this.score = (o.score || [0, 0]).slice();
    const kits = UF.kits(o.teams[0], o.teams[1]);
    this.teams = o.teams.map((info, i) => {
      const tac = o.tactics?.[i] || UF.defaultTactics();
      const list = UF.lineup(info, tac);
      const tm = { i, info, kit: kits[i], tac, dir: i ? -1 : 1, bench: list.slice(11, 18), gone: [], subs: 0, chase: [], press: [],
        st: { shots: 0, on: 0, poss: 0, pass: 0, passOk: 0, corners: 0, fouls: 0, yellow: 0, red: 0, tackles: 0, off: 0 } };
      tm.players = list.slice(0, 11).map((d, k) => this.mk(d, tm, k));
      return tm;
    });
    this.all = [...this.teams[0].players, ...this.teams[1].players];
    this.active = null; this.finger = null; this.aerial = null; this.chaseT = 0;
    this.stoppage = false;
  }
  mk(d, tm, k) {
    const slot = k ? UF.FORMATIONS[tm.tac.formation][k - 1] : ['GK', 0, 0];
    return { d, tm, k, gk: k === 0, pos: slot[0], fx: slot[1], fy: slot[2], x: 0, y: 0, z: 0, vx: 0, vy: 0, face: tm.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
      wx: 0, wy: 0, wf: .6, rp: Math.random() * 6, spd: 0, anim: null, stun: 0, cd: 0, prot: 0, stam: 100, yel: 0, out: false, think: Math.random() * .15, dec: 0, run: null, seen: 0,
      ms: { goals: 0, assists: 0, shots: 0, pass: 0, ok: 0, tackles: 0, saves: 0 } };
  }
  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  opp(tm) { return this.teams[1 - tm.i]; }
  on(tm) { return tm.players.filter(p => !p.out); }
  skill(tm) { return tm.i === 1 || this.user < 0 ? this.diff : this.mate; }
  isUser(tm) { return this.user === tm.i; }
  get carrier() { return this.ball.owner; }
  canDraw() {
    if (this.user < 0) return false;
    if (this.aerial) return true;
    const o = this.ball.owner;
    return !!o && o.tm.i === this.user && (this.phase === 'play' || (this.phase === 'set' && this.set.ready));
  }

  // ───────────────────────── Flow
  start(kickTeam = 0) { this.firstKick = kickTeam; this.kickoff(kickTeam); }
  kickoff(team) { this.place('kickoff', team, 0, 0); this.emit('kickoff'); }
  setPiece(type, team, x, y, info) {
    if (this.drill) return this.dead(type);
    this.phase = 'wait'; this.waitT = 0; this.pending = { type, team, x, y };
    this.aerial = null; this.ball.path = null; this.ball.owner = null;
    if (type === 'corner') this.teams[team].st.corners++;
    this.emit('setpiece', { kind: type, team, ...info });
  }
  dead(reason, extra) {
    if (this.phase === 'dead') return;
    this.phase = 'dead'; this.deadT = 0; this.aerial = null;
    this.emit('dead', { reason, ...extra });
  }
  place(type, team, x, y) {
    const b = this.ball, tm = this.teams[team], op = this.opp(tm), d = tm.dir;
    Object.assign(b, { x, y, z: 0, vx: 0, vy: 0, vz: 0, path: null, owner: null, net: 0 });
    this.kickInfo = null; this.aerial = null; this.lastPass = null; this.pending = null;
    for (const p of this.all) { p.vx = p.vy = p.z = 0; p.anim = null; p.stun = 0; p.run = null; p.dive = null; p.prot = 0; p.offs = false; p.wall = 0; p.penLock = 0; p.fly = false; p.face = p.tm.dir * Math.PI / 2; }
    for (const t of this.teams) for (const p of this.on(t)) {
      const s = this.shape(p, t === tm); p.x = s.x; p.y = s.y;
      if (p.gk) { p.x = 0; p.y = -t.dir * (HL - (type === 'goalkick' && t !== tm ? 8 : 1.2)); }
    }
    const field = this.on(tm).filter(p => !p.gk), def = this.on(op).filter(p => !p.gk);
    let taker;
    const best = f => field.slice().sort((a, c) => f(c) - f(a))[0];
    const goalD = hyp(x, HL * d - y);
    if (type === 'kickoff') {
      for (const p of this.all) if (!p.gk && !p.out) { const own = p.tm.dir; p.y = -own * clamp(-p.y * own, p.tm === tm ? 1 : 10, 44); p.y = -own * Math.max(2 + (1 - p.fy) * 28, p.tm === tm ? 1 : 9.5); p.x = p.fx * own * 27; }
      taker = best(p => p.fy * 10 - Math.abs(p.fx));
      const mate = field.filter(p => p !== taker).sort((a, c) => c.fy - a.fy || Math.abs(a.fx) - Math.abs(c.fx))[0];
      mate.x = 6; mate.y = -d * 3;
    } else if (type === 'goalkick') taker = this.on(tm).find(p => p.gk) || field[0];
    else if (type === 'throw') taker = field.slice().sort((a, c) => dist(a, b) - dist(c, b))[0];
    else if (this.forceTaker && !this.forceTaker.out) taker = this.forceTaker;
    else taker = best(p => type === 'pen' ? p.d.sho : p.d.sho * .5 + p.d.pas * .7 + p.d.wf);
    if (type === 'corner') {
      const slots = [[-3.5, 5], [3.5, 5.5], [0, 9], [-7, 10], [7, 9.5], [0, 18], [-14, 20]];
      const at = field.filter(p => p !== taker).sort((a, c) => c.d.phy + c.fy * 40 - a.d.phy - a.fy * 40);
      at.forEach((p, i) => { if (slots[i]) { p.x = slots[i][0] + rnd(-1, 1); p.y = d * (HL - slots[i][1]); } else { p.x = (i % 2 ? 9 : -9); p.y = d * (HL - 46 - i); } });
      const mk = def.slice().sort((a, c) => a.fy - c.fy);
      mk.forEach((p, i) => { if (i < 6) { p.x = slots[i][0] * .92 + rnd(-.7, .7); p.y = d * (HL - slots[i][1] + 1.5); } else if (i === 6) { p.x = Math.sign(x) * 4; p.y = d * (HL - 1.5); } else { p.x = (i % 2 ? 10 : -10); p.y = d * (HL - 24 - i * 1.6); } });
    }
    if (type === 'throw') { const near = field.filter(p => p !== taker).sort((a, c) => dist(a, b) - dist(c, b)); [[-7, 5], [-9, -5], [-13, 11]].forEach(([ox, oy], i) => { if (near[i]) { near[i].x = x + Math.sign(x) * ox; near[i].y = clamp(y + oy * d, -HL + 3, HL - 3); } }); }
    if (type === 'freekick') {
      const line = d * Math.min(HL - 9, Math.max(y * d + 9, 8));
      field.forEach(p => { if (p !== taker && p.y * d > line * d) p.y = line - d * rnd(.6, 2); });
      if (goalD < 34) {
        const a = Math.atan2(HL * d - y, -x), n = goalD < 28 ? 4 : 3, w = def.slice().sort((p, q) => dist(p, b) - dist(q, b)).slice(0, n);
        w.forEach((p, i) => { const o = (i - (n - 1) / 2) * .95; p.x = x + Math.cos(a) * 9.2 - Math.sin(a) * o + Math.sign(x || 1) * .5; p.y = y + Math.sin(a) * 9.2 + Math.cos(a) * o; p.wall = this.t + 99; p.wx = p.x; p.wy = p.y; });
      }
    }
    if (type === 'pen') for (const p of this.all) if (!p.gk && p !== taker) { p.x = p.fx * 17 + rnd(-1, 1); p.y = d * (HL - 18.5 - Math.random() * 5 - (p.tm.dir === d ? 1 - p.fy : p.fy) * 5); }
    const minD = type === 'throw' ? 3.5 : 9.4;
    for (const p of def) { const q = dist(p, b); if (q < minD && !(p.wall > this.t)) { const a = q > .1 ? Math.atan2(p.y - y, p.x - x) : -d * Math.PI / 2; p.x = clamp(x + Math.cos(a) * minD, -HW + 1, HW - 1); p.y = clamp(y + Math.sin(a) * minD, -HL + 2, HL - 2); } }
    const ga = type === 'throw' ? Math.atan2(d * 6, -x) : type === 'corner' ? Math.atan2(-d * 9, -x) : Math.atan2(HL * d - y, -x);
    taker.x = x - Math.cos(ga) * (type === 'pen' ? 1.9 : .8); taker.y = y - Math.sin(ga) * (type === 'pen' ? 1.9 : .8); taker.face = ga;
    for (const p of this.all) { p.wx = p.x; p.wy = p.y; if (p !== taker) p.face = Math.atan2(b.y - p.y, b.x - p.x); }
    if (type === 'throw') { b.z = 2.1; taker.anim = { type: 'throwhold', t: 0, d: 99 }; taker.x = Math.sign(x) * (HW + .5); taker.y = y; }
    this.set = { type, team, taker, t: 0, ready: true, x, y };
    this.phase = 'set'; b.owner = taker; b.last = taker; this.userDive = null;
    this.emit('ready', { kind: type, team });
  }
  // Start straight in open play with a given player on the ball.
  openPlay(p, x, y) {
    const b = this.ball; Object.assign(b, { x, y, z: 0, vx: 0, vy: 0, vz: 0, path: null, owner: p, last: p, net: 0 });
    for (const q of this.all) { q.vx = q.vy = q.z = 0; q.anim = null; q.stun = 0; q.run = null; q.dive = null; q.cd = 0; q.offs = false; q.wall = 0; q.penLock = 0; q.wx = q.x; q.wy = q.y; q.think = 0; }
    p.x = x; p.y = y - p.tm.dir * .5; p.face = Math.atan2(HL * p.tm.dir - y, -x); p.prot = .8; p.got = this.t;
    this.kickInfo = null; this.lastPass = null; this.aerial = null; this.pending = null; this.set = null; this.finger = null; this.chaseT = 0; this.phase = 'play';
  }
  skipGoal() { if (this.phase === 'goal') this.kickoff(this.conceded); }
  resumeHalf() { this.half = 2; this.min = 45; this.added = 1 + Math.floor(Math.random() * 4); for (const p of this.all) p.stam = Math.min(100, p.stam + 12); this.kickoff(1 - (this.firstKick || 0)); }

  step(dt) {
    this.t += dt;
    const ph = this.phase;
    if (ph === 'idle' || ph === 'half' || ph === 'full') return;
    if (ph === 'play') this.clock(dt);
    if (this.phase !== ph) return;
    if (ph === 'wait') { this.waitT += dt; if (this.waitT > .62) { const p = this.pending; return this.place(p.type, p.team, p.x, p.y); } }
    if (ph === 'goal') { this.goalT += dt; if (this.goalT > (this.o.goalHold || 5)) return this.drill ? 0 : this.kickoff(this.conceded); }
    if (ph === 'set') {
      this.set.t += dt; const s = this.set;
      if (!this.isUser(this.teams[s.team]) && s.t > (s.type === 'pen' ? 2.1 : 1.15)) this.aiSet();
    }
    if (ph === 'play' || ph === 'dead') this.chaseCalc(dt);
    for (const p of this.all) if (!p.out) this.updatePlayer(p, dt);
    this.separate();
    this.updateBall(dt);
    if (this.phase === 'play') this.duels(dt);
  }
  clock(dt) {
    if (this.drill || this.o.noClock) return;
    const b = this.ball;
    this.min += dt * 90 / this.len;
    const o = b.owner; if (o) this.teams[o.tm.i].st.poss += dt;
    const end = this.half === 1 ? 45 : 90, hot = this.aerial || (b.path && b.path.kind === 'shot') || (o && Math.abs(b.y) > 34 && this.min < end + this.added + 2);
    if (this.min >= end + this.added && !hot) {
      this.phase = this.half === 1 ? 'half' : 'full'; b.path = null; b.vx = b.vy = 0;
      this.emit(this.phase);
    }
  }

  // ───────────────────────── Kicking
  smooth(raw, max = .34) {
    const N = 30; let L = 0; const cum = [0];
    for (let i = 1; i < raw.length; i++) { L += dist(raw[i], raw[i - 1]); cum.push(L); }
    if (L < .01) return [raw[0], { x: raw[0].x, y: raw[0].y + .01 }];
    let pts = [], j = 0;
    for (let i = 0; i <= N; i++) {
      const s = L * i / N; while (j < cum.length - 2 && cum[j + 1] < s) j++;
      const u = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
      pts.push({ x: UF.lerp(raw[j].x, raw[j + 1].x, clamp(u, 0, 1)), y: UF.lerp(raw[j].y, raw[j + 1].y, clamp(u, 0, 1)) });
    }
    for (let k = 0; k < 7; k++) pts = pts.map((p, i) => i && i < N ? { x: (pts[i - 1].x + 2 * p.x + pts[i + 1].x) / 4, y: (pts[i - 1].y + 2 * p.y + pts[i + 1].y) / 4 } : p);
    // A ball can only bend so much: limit sideways travel relative to the straight line.
    const a = pts[0], e = pts[N], C = Math.max(1, dist(a, e)), ux = (e.x - a.x) / C, uy = (e.y - a.y) / C;
    let mx = 0; for (const p of pts) mx = Math.max(mx, Math.abs((p.x - a.x) * -uy + (p.y - a.y) * ux));
    const lim = C * max;
    if (mx > lim) { const f = lim / mx; pts = pts.map((p, i) => { const l = (p.x - a.x) * -uy + (p.y - a.y) * ux, m = clamp((p.x - a.x) * ux + (p.y - a.y) * uy, 0, C); return { x: a.x + ux * m - uy * l * f, y: a.y + uy * m + ux * l * f }; }); }
    return pts;
  }
  bend(a, e, c) { // curved path from a to e, c = sideways bow in metres
    const L = Math.max(.1, dist(a, e)), nx = -(e.y - a.y) / L, ny = (e.x - a.x) / L, out = [];
    for (let i = 0; i <= 30; i++) { const u = i / 30, w = 4 * u * (1 - u) * c; out.push({ x: UF.lerp(a.x, e.x, u) + nx * w, y: UF.lerp(a.y, e.y, u) + ny * w }); }
    return out;
  }
  flight(pts, kind, o) { // turn a line into a ball flight
    const cum = [0]; let L = 0;
    for (let i = 1; i < pts.length; i++) { L += dist(pts[i], pts[i - 1]); cum.push(L); }
    const f = { pts, cum, L, kind, s: 0, z0: o.z0 || 0, z1: 0, a: 0, h: 0, idx: 0 }, pw = o.power;
    if (kind === 'shot') { f.v = (o.header ? 13 + pw * 7 : 22.5 + pw * 12) * (o.boost || 1); f.a = 1.5; f.z1 = o.zt; const T = L / f.v; f.h = o.header ? .1 : G * T * T / 8 + (o.over || 0); }
    else if (o.loft) {
      const h = kind === 'throw' ? clamp(L * .05, .4, 1.4) : clamp(1.3 + L * .105, 1.6, 7) * (1.12 - pw * .35);
      f.h = h; f.v = Math.min(kind === 'throw' ? 18 : 30, L / (2 * Math.sqrt(2 * h / G))); f.a = 0;
    } else { f.a = this.fr; const ve = 5.2 + pw * 7; f.v = Math.min(25, Math.sqrt(ve * ve + 2 * f.a * L)); }
    f.v0 = f.v;
    return f;
  }
  at(f, s) {
    if (s >= f.L) s = f.L;
    let i = f.idx < f.pts.length - 1 && f.cum[f.idx] <= s ? f.idx : 0; while (i < f.pts.length - 2 && f.cum[i + 1] < s) i++;
    const u = (s - f.cum[i]) / Math.max(1e-6, f.cum[i + 1] - f.cum[i]), k = s / Math.max(.01, f.L), a = f.pts[i], b = f.pts[i + 1], l = Math.max(1e-6, f.cum[i + 1] - f.cum[i]);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: Math.max(0, f.z0 + (f.z1 - f.z0) * k + 4 * f.h * k * (1 - k)), tx: (b.x - a.x) / l, ty: (b.y - a.y) / l, dz: ((f.z1 - f.z0) + 4 * f.h * (1 - 2 * k)) / Math.max(.01, f.L), i };
  }
  flightAt(f, t) { // position t seconds ahead
    const v = f.v; let s = f.s + v * t - .5 * f.a * t * t;
    if (s <= f.L) return this.at(f, s);
    const e = this.at(f, f.L), over = Math.min(s - f.L, 18) * (f.h > 1.2 ? .55 : 1);
    return { x: e.x + e.tx * over, y: e.y + e.ty * over, z: f.kind === 'shot' ? f.z1 : 0 };
  }
  predict(t) {
    const b = this.ball;
    if (b.path) return this.flightAt(b.path, t);
    const v = hyp(b.vx, b.vy), a = b.z > .3 ? .6 : this.fr + .1, T = Math.min(t, v / a), s = v > .01 ? (v * T - .5 * a * T * T) / v : 0;
    return { x: b.x + b.vx * s, y: b.y + b.vy * s, z: Math.max(0, b.z + b.vz * t - G / 2 * t * t) };
  }
  offLine(tm) { // the y (in this team's direction) of the offside line
    const ys = this.on(this.opp(tm)).map(p => p.y * tm.dir).sort((a, b) => b - a);
    return Math.max(ys[1] ?? 0, this.ball.y * tm.dir, 0);
  }

  // Turn a drawn line into a kick. end = where the pointer meets the goal plane.
  plan(raw, end, o) {
    const b = this.ball, by = this.aerial ? this.aerial.p : b.owner, tm = by.tm, d = tm.dir, start = { x: b.x, y: b.y };
    const type = this.phase === 'set' ? this.set.type : null, header = !!this.aerial, perk = k => by.d.perks?.includes(k);
    let last = raw[raw.length - 1], len = 0;
    for (let i = 1; i < raw.length; i++) len += dist(raw[i], raw[i - 1]);
    const goalD = hyp(b.x, HL * d - b.y);
    const swipe = clamp((o.speed - .25) / 1.9, 0, 1);
    const power = clamp(.18 + swipe * .55 + clamp(len / 45, 0, 1) * .3, 0, 1);
    let shot = null;
    if (type !== 'throw' && type !== 'goalkick' && !by.gk) {
      if (end && Math.abs(end.x) < GW + 3 && end.z >= 0 && end.z < GH + 2.6 && last.y >= HL - .4) shot = { x: end.x, z: end.z };
      else if (Math.abs(last.x) < GW + 1.2 && last.y > HL - 4 && goalD < 40) shot = { x: last.x, z: .25 };
      else if (goalD < 33 && raw.length > 2 && (swipe > .35 || header || type === 'pen')) {
        // A quick flick at goal counts even when it stops short.
        const q = raw[Math.max(0, raw.length - 6)], dx = last.x - q.x, dy = last.y - q.y;
        if (dy > .3 && last.y - start.y > (HL - start.y) * .38) {
          const gx = last.x + dx / dy * (HL - last.y);
          const near = this.on(tm).some(p => p !== by && dist(p, last) < 3.2);
          if (Math.abs(gx) < GW + 1.5 && (!near || header)) shot = { x: gx, z: .3 + power * 1.3 };
        }
      }
      if (type === 'pen' && !shot) shot = { x: clamp(last.x * 1.2, -GW - 1, GW + 1), z: .4 + power };
      if (header && !shot) shot = { x: clamp(last.x, -GW + .4, GW - .4), z: 1 };
    }
    let pts = [start, ...raw.slice(1)];
    if (pts.length < 2) pts.push({ x: start.x, y: start.y + .1 });
    if (shot) {
      const e = pts[pts.length - 1], n = pts.length - 1, ox = shot.x - e.x, oy = HL - e.y;
      pts = this.smooth(pts.map((p, i) => ({ x: p.x + ox * i / n, y: p.y + oy * i / n })), perk('curl') ? .48 : .34);
      pts.forEach(p => { p.y = Math.min(p.y, HL); });
      const wall = type === 'freekick' && goalD < 34 ? .9 : 0;
      const f = this.flight(pts, 'shot', { power, zt: shot.z, header, z0: b.z, over: wall, boost: perk('power') ? 1.14 : 1 });
      return { f, kind: 'shot', label: header ? 'Header' : type === 'pen' ? 'Penalty' : type === 'freekick' ? 'Free kick' : 'Shot', power, target: null, risk: this.risk(f, tm), aim: shot, header };
    }
    // Passing
    const max = type === 'throw' ? 24 : 70;
    let e = pts[pts.length - 1];
    const wide = Math.abs(b.x) > 13 && b.y * d > 22 && Math.abs(e.x) < 16 && e.y * d > HL - 18;
    const loft = type === 'throw' || type === 'corner' ? true : o.loft === 'high' ? true : o.loft === 'low' ? false : dist(start, e) > 29 || (wide && dist(start, e) > 13);
    const C = dist(start, e); if (C > max) pts = pts.map(p => ({ x: start.x + (p.x - start.x) * max / C, y: start.y + (p.y - start.y) * max / C }));
    e = pts[pts.length - 1];
    let target = null, bd = 1e9; const T = C / 15;
    for (const p of this.on(tm)) if (p !== by) {
      const q = hyp(p.x + p.vx * T * .6 - e.x, p.y + p.vy * T * .6 - e.y); if (q < bd) { bd = q; target = p; }
    }
    if (target && bd < 3.4) { // gentle aim assist towards the runner
      const lx = clamp(target.vx * T * .8, -4, 4), ly = clamp(target.vy * T * .8, -4, 4), n = pts.length - 1, ox = (target.x + lx - e.x) * .75, oy = (target.y + ly - e.y) * .75;
      pts = pts.map((p, i) => ({ x: p.x + ox * i / n, y: p.y + oy * i / n }));
    }
    pts = this.smooth(pts); e = pts[pts.length - 1];
    if (bd > 24) target = null;
    const f = this.flight(pts, type === 'throw' ? 'throw' : 'pass', { power, loft, z0: b.z });
    const ahead = target ? (e.y - target.y) * d : 0;
    const label = type === 'throw' ? 'Throw-in' : type === 'corner' ? 'Corner' : wide && loft ? 'Cross' : ahead > 5 ? 'Through ball' : loft ? 'Lofted pass' : 'Pass';
    return { f, kind: f.kind, label, power, target, loft, risk: this.risk(f, tm), offside: !!target && this.offsides && type !== 'throw' && type !== 'corner' && type !== 'goalkick' && target.y * d > this.offLine(tm) + .3 };
  }
  risk(f, tm) { // first point along the line an opponent can reach, 0..1, or 1 when clear
    const op = this.on(this.opp(tm)).filter(p => !p.gk), sk = this.skill(this.opp(tm));
    for (let i = 2; i <= 30; i++) {
      const s = f.L * i / 30, q = this.at(f, s), t = f.a ? (f.v - Math.sqrt(Math.max(0, f.v * f.v - 2 * f.a * s))) / f.a : s / f.v;
      if (q.z > 2.2) continue;
      for (const p of op) if (hyp(p.x - q.x, p.y - q.y) < .9 + Math.max(0, t - sk.react - .1) * this.maxSpd(p) * .8) return i / 30;
    }
    return 1;
  }
  userKick(plan) {
    const by = this.aerial ? this.aerial.p : this.ball.owner; if (!by) return;
    this.aerial = null; this.kick(by, plan);
  }
  kick(p, plan) {
    const b = this.ball, tm = p.tm, f = plan.f, set = this.phase === 'set' ? this.set.type : null, sk = this.skill(tm), shot = plan.kind === 'shot';
    const e = f.pts[f.pts.length - 1], a = f.pts[0], T0 = f.L / Math.max(6, f.v), blow = f.h > .5 ? this.wind * T0 * T0 * .15 : 0, ang = Math.atan2(e.y - a.y, e.x - a.x);
    // Technique: rating, pressure, power and weak foot all widen the error.
    const st = shot ? (plan.header ? (p.d.phy + p.d.sho) / 2 : p.d.sho) : p.d.pas;
    const right = Math.sin(ang - p.face), weak = (p.d.foot === 'R' ? right > .35 : right < -.35) ? (5 - p.d.wf) * .12 : 0;
    const press = set || p.d.perks?.includes('ice') ? 0 : this.on(this.opp(tm)).some(q => dist(q, p) < 1.9) ? .35 : 0;
    const base = (this.isUser(tm) ? .62 : sk.noise) * (1.55 - st / 75) * (1 + weak + press) * (shot ? .55 + plan.power * .75 : .6);
    const usr = this.isUser(tm), err = gauss() * f.L * (shot ? (usr ? .055 : .24) : usr ? .03 : .05) * Math.max(usr ? .18 : .4, base), n = f.pts.length - 1;
    const pts = f.pts.map((q, i) => { const u = i / n; return { x: q.x - Math.sin(ang) * err * u * u + blow * u * u, y: q.y + Math.cos(ang) * err * u * u }; });
    if (shot) pts.forEach(q => { q.y = tm.dir > 0 ? Math.min(q.y, HL) : Math.max(q.y, -HL); });
    const g = Object.assign({}, f, { pts, s: 0, idx: 0 }); g.cum = [0]; g.L = 0;
    for (let i = 1; i <= n; i++) { g.L += dist(pts[i], pts[i - 1]); g.cum.push(g.L); }
    if (shot) g.z1 = Math.max(.12, g.z1 + gauss() * f.L * (usr ? .03 : .07) * Math.max(.18, base) + (plan.power > .9 ? .25 : 0));
    let mx = 0; for (const q of pts) mx = Math.max(mx, Math.abs((q.x - a.x) * -Math.sin(ang) + (q.y - a.y) * Math.cos(ang)));
    g.curve = mx;
    b.path = g; b.owner = null; b.last = p; b.spin = mx;
    const line = this.offLine(tm), exempt = set === 'throw' || set === 'corner' || set === 'goalkick';
    for (const q of this.on(tm)) q.offs = this.offsides && !exempt && !this.drill && q !== p && q.y * tm.dir > line + .3;
    this.kickInfo = { id: ++this.kickId, by: p, team: tm.i, kind: plan.kind, target: plan.target, t: this.t, from: { x: a.x, y: a.y }, header: !!plan.header, label: plan.label, set, curve: mx, power: plan.power, dist: hyp(a.x, HL * tm.dir - a.y) };
    p.face = ang; p.cd = .45; p.prot = 0;
    p.anim = { type: set === 'throw' ? 'throw' : plan.header ? 'header' : shot || plan.loft ? 'kick' : 'pass', t: 0, d: set === 'throw' ? .4 : plan.header ? .45 : shot || plan.loft ? .48 : .32 };
    if (shot) { tm.st.shots++; p.ms.shots++; const on = Math.abs(e.x) < GW && g.z1 < GH; if (on) tm.st.on++; this.kickInfo.on = on; }
    else { tm.st.pass++; p.ms.pass++; this.lastPass = { by: p, team: tm.i }; }
    if (this.phase === 'set') {
      this.phase = 'play';
      if (set === 'pen') this.penDive(tm, g);
      for (const q of this.all) q.wall = q.wall ? this.t + .7 : 0;
    }
    this.chaseT = 0;
    this.emit('kick', { info: this.kickInfo });
  }
  penDive(tm, f) {
    const op = this.opp(tm), gk = this.on(op).find(p => p.gk); if (!gk) return;
    const sk = this.skill(op); gk.penLock = this.t + 1.4;
    if (this.isUser(op)) {
      if (this.userDive) this.dive(gk, this.userDive.x, this.userDive.z, .02); else gk.penLock = this.t + .22; // still time to swipe
    } else {
      const side = Math.abs(f.pts[30].x) < 1 ? 0 : Math.sign(f.pts[30].x), ok = Math.random() < sk.pen;
      const s = ok ? side : UF.pick([-1, 0, 1].filter(q => q !== side));
      this.dive(gk, s * rnd(1.8, 3.5), ok ? f.z1 + rnd(-.5, .5) : rnd(.3, 1.8), .04);
    }
  }
  swipeDive(x, z) { // user goalkeeper on penalties
    this.userDive = { x: clamp(x, -GW, GW), z: clamp(z, 0, GH) };
    const k = this.kickInfo;
    if (this.phase === 'play' && k && k.set === 'pen' && this.t - k.t < .3) { const gk = this.teams[this.user].players[0]; if (!gk.dive && !gk.out) this.dive(gk, this.userDive.x, this.userDive.z, 0); gk.penLock = this.t + 1; }
  }
  dive(gk, x, z, delay = 0) {
    if (gk.dive) return;
    const side = x - gk.x;
    gk.dive = { x, z, t: -delay, side: Math.sign(side) || 1, far: Math.abs(side) > .9 };
  }

  // ───────────────────────── AI decisions
  aiKick(p, to, o) { // o: kind, power, loft, curve, zt, header, label, target
    const b = this.ball, a = { x: b.x, y: b.y };
    const f = this.flight(this.bend(a, to, o.curve || 0), o.kind || 'pass', { power: o.power ?? .4, loft: o.loft, zt: o.zt, header: o.header, z0: b.z, over: o.over });
    this.kick(p, { f, kind: f.kind, label: o.label || '', power: o.power ?? .4, target: o.target, loft: o.loft, header: o.header });
  }
  aiShoot(p, o = {}) {
    const d = p.tm.dir, sk = this.skill(p.tm), gk = this.on(this.opp(p.tm)).find(q => q.gk);
    let side = gk && Math.abs(gk.x) > .5 ? -Math.sign(gk.x) : Math.random() < .5 ? -1 : 1;
    const x = side * rnd(1.6, GW - .35), z = o.header ? rnd(.4, 2) : Math.random() < .55 ? rnd(.15, .8) : rnd(1.2, 2.5);
    this.aiKick(p, { x, y: HL * d }, { kind: 'shot', power: o.header ? .5 : rnd(.35, .85), zt: z, curve: o.header ? 0 : gauss() * 1.4, header: o.header, over: o.over, label: o.header ? 'Header' : 'Shot' });
  }
  aiSet() {
    const s = this.set, p = s.taker, tm = p.tm, d = tm.dir, gd = hyp(s.x, HL * d - s.y);
    if (s.type === 'pen') { return this.aiKick(p, { x: UF.pick([-1, 1, 1, -1, 0]) * rnd(2, GW - .4), y: HL * d }, { kind: 'shot', power: rnd(.35, .8), zt: Math.random() < .6 ? rnd(.2, .8) : rnd(1.1, 2.3), label: 'Penalty' }); }
    if (s.type === 'freekick' && gd < 29) return this.aiShoot(p, { over: .9 });
    if (s.type === 'corner' || (s.type === 'freekick' && gd < 42)) {
      const m = this.on(tm).filter(q => q !== p && !q.gk && (HL - q.y * d) < 14 && Math.abs(q.x) < 13).sort((a, c) => c.d.phy * Math.random() - a.d.phy * Math.random())[0];
      if (m) return this.aiKick(p, { x: m.x + rnd(-1, 1), y: m.y + d * .5 }, { loft: true, power: .5, curve: -Math.sign(s.x) * rnd(0, 3) * d, target: m, label: 'Cross' });
    }
    const best = this.bestPass(p, s.type === 'throw' ? 20 : s.type === 'goalkick' ? 60 : 45, true);
    if (best) this.doPass(p, best, s.type === 'throw'); else this.aiKick(p, { x: p.x * .6, y: p.y + d * 20 }, { loft: true, kind: s.type === 'throw' ? 'throw' : 'pass' });
  }
  bestPass(p, max = 38, force) {
    const tm = p.tm, d = tm.dir, ops = this.on(this.opp(tm)), line = this.offsides ? this.offLine(tm) : 99, sk = this.skill(tm); let best = null;
    for (const m of this.on(tm)) {
      if (m === p || (m.gk && !(p.y * d < -20 && !force))) continue;
      const D = dist(p, m); if (D < 5 || D > max) continue;
      if (m.y * d > line + .2 && !(this.phase === 'set' && this.set.type !== 'freekick')) continue;
      const T = D / 16, runs = m.run && m.vy * d > 2.5;
      const tx = clamp(m.x + m.vx * T * .9, -HW + 1.5, HW - 1.5), ty = clamp(m.y + m.vy * T * .9 + (runs ? d * 5 : 0), -HL + 2, HL - 5);
      let lane = 9, open = 12; const L = Math.max(1, hyp(tx - p.x, ty - p.y)), ux = (tx - p.x) / L, uy = (ty - p.y) / L;
      for (const o of ops) {
        const al = (o.x - p.x) * ux + (o.y - p.y) * uy; open = Math.min(open, hyp(o.x - tx, o.y - ty));
        if (al > .5 && al < L) lane = Math.min(lane, Math.abs((o.x - p.x) * -uy + (o.y - p.y) * ux) - al * .16);
      }
      const loft = D > 24 && lane < 1.2;
      let sc = Math.min(open, 8) * .28 + clamp(loft ? 1.2 : lane, -2, 4) * .75 + (ty - p.y) * d * .13 - D * .03 + (runs ? 1.1 : 0) - (loft ? .8 : 0) - (m.gk ? 2.2 : 0) + gauss() * sk.noise * .5;
      const gx = HL - ty * d; if (gx < 20 && Math.abs(tx) < 14) sc += 1.3;
      if (tm.tac.style === 'possession') sc -= D * .02; if (tm.tac.style === 'counter' && ty * d > p.y * d) sc += .5;
      if (!best || sc > best.sc) best = { m, x: tx, y: ty, sc, lane, open, loft, D: L, runs };
    }
    return best;
  }
  doPass(p, b, thr) {
    this.aiKick(p, b, { kind: thr ? 'throw' : 'pass', loft: thr || b.loft, power: clamp(.2 + b.D / 60 + Math.random() * .2, 0, .8), curve: b.lane < 1.5 && !b.loft ? gauss() * b.D * .06 : 0, target: b.m, label: b.runs ? 'Through ball' : 'Pass' });
  }
  steer(p) { // best dribble direction
    const d = p.tm.dir, ops = this.on(this.opp(p.tm)), ga = Math.atan2(HL * d - p.y, -p.x * .7); let best = -1e9, ba = ga;
    for (let i = -5; i <= 5; i++) {
      const a = ga + i * .3, cx = Math.cos(a), cy = Math.sin(a); let s = Math.cos(i * .3) * 1.5;
      for (const o of ops) { const dx = o.x + o.vx * .2 - p.x, dy = o.y + o.vy * .2 - p.y, D = hyp(dx, dy); if (D < 9) { const al = (dx * cx + dy * cy) / Math.max(.1, D); if (al > .2) s -= al * (9 - D) * .34; } }
      const nx = p.x + cx * 4, ny = p.y + cy * 4; if (Math.abs(nx) > HW - 1.5) s -= 4; if (Math.abs(ny) > HL - 2) s -= 4;
      s += Math.cos(a - p.face) * .35;
      if (s > best) { best = s; ba = a; }
    }
    return ba;
  }
  carrierThink(p, dt) {
    const tm = p.tm, d = tm.dir, user = this.isUser(tm);
    if (p.gk) { p.wx = p.x; p.wy = p.y; p.wf = .3; p.hold = (p.hold || 0) + dt; if (!user && p.hold > 1.3) { p.hold = 0; const b = this.bestPass(p, 45); if (b && b.sc > .6) this.doPass(p, b); else this.aiKick(p, { x: rnd(-16, 16), y: p.y + d * 46 }, { loft: true, power: .5, label: 'Long ball' }); } return; }
    if (user) {
      if (p.fix && !this.finger) { p.wx = p.x; p.wy = p.y; p.wf = .3; }
      else if (this.finger) { p.wx = this.finger.x; p.wy = this.finger.y; p.wf = p.burst > this.t ? 1.22 : 1; }
      else { p.st = (p.st || 0) - dt; if (p.st <= 0) { p.st = .12; p.sa = this.steer(p); } p.wx = p.x + Math.cos(p.sa) * 5; p.wy = p.y + Math.sin(p.sa) * 5; p.wf = p.burst > this.t ? 1.2 : .6; }
      return;
    }
    p.st = (p.st || 0) - dt; if (p.st <= 0) { p.st = .12; p.sa = this.steer(p); }
    p.wx = p.x + Math.cos(p.sa) * 5; p.wy = p.y + Math.sin(p.sa) * 5; p.wf = .92;
    p.dec -= dt; if (p.dec > 0) return;
    const sk = this.skill(tm); p.dec = sk.think * rnd(.6, 1.2);
    const gd = hyp(p.x, HL * d - p.y), ang = Math.abs(Math.atan2(p.x, HL - p.y * d)), ops = this.on(this.opp(tm));
    let near = 99, block = 0; const ga = Math.atan2(HL * d - p.y, -p.x);
    for (const o of ops) { const D = dist(o, p); near = Math.min(near, D); if (!o.gk && D < 9 && D < gd) { const da = Math.abs(Math.atan2(Math.sin(Math.atan2(o.y - p.y, o.x - p.x) - ga), Math.cos(Math.atan2(o.y - p.y, o.x - p.x) - ga))); if (da < .22) block++; } }
    if (gd < 30 && ang < 1.05) {
      const want = clamp((32 - gd) / 19, 0, 1) * (1 - ang * .4) * (block ? .5 / block : 1) * sk.shoot * (.7 + p.d.sho / 260);
      if (Math.random() < want || (gd < 11 && ang < .8)) return this.aiShoot(p);
    }
    const b = this.bestPass(p); if (!b) return;
    if (Math.abs(p.x) > 17 && p.y * d > 32) { // cross
      const m = this.on(tm).filter(q => q !== p && !q.gk && HL - q.y * d < 15 && Math.abs(q.x) < 11 && q.y * d <= this.offLine(tm) + .2)[0];
      if (m && Math.random() < .6) return this.aiKick(p, { x: m.x, y: m.y + d }, { loft: true, power: .6, target: m, label: 'Cross', curve: gauss() * 2 });
    }
    const held = this.t - (p.got || 0), need = (near < 2.4 ? .3 : near < 4.5 ? 2 : 3.7) - Math.max(0, held - 1.2) * .6;
    if (b.sc > need) this.doPass(p, b);
    else if (near < 2 && p.y * d < -30) this.aiKick(p, { x: p.x + rnd(-8, 8), y: p.y + d * 40 }, { loft: true, power: .5, label: 'Clearance' });
  }
  shape(p, att) {
    const tm = p.tm, d = tm.dir, st = UF.STYLES[tm.tac.style], by = this.ball.y * d, bx = this.ball.x;
    const back = clamp(by - (att ? 20 : 15) + st.line, -43, att ? 14 : 4);
    let front = clamp(by + (att ? 28 : 14) + st.front, -8, 47);
    front = Math.max(front, back + 18);
    const y = clamp(back + p.fy * (front - back), -46, 48), x = clamp(p.fx * d * (att ? 29 : 21) + bx * (att ? .2 : .38), -32, 32);
    return { x, y: y * d };
  }
  support(p) {
    const tm = p.tm, d = tm.dir, b = this.ball, h = this.shape(p, true), c = b.owner || this.kickInfo?.target || b;
    const line = this.offsides ? this.offLine(tm) : 48;
    p.wf = .72; let tx = h.x, ty = h.y;
    const grp = UF.POS_GROUP[p.pos], by = b.y * d;
    if (p.run) { if (this.t > p.run.end) p.run = null; else { tx = p.run.x; ty = p.run.y * d; if (p.run.deep) ty = Math.min(line - .5, 48) * d; p.wf = 1.02; } }
    else if (by > 24 && (grp === 'ATT' || p.fy > .45)) { // fill the box
      const far = -Math.sign(b.x || 1), ps = [[far * 5, 7], [Math.sign(b.x || 1) * 2.5, 6.5], [0, 11.5], [far * 11, 13], [Math.sign(b.x || 1) * 9, 19]];
      const rank = tm.players.filter(q => !q.out && !q.gk && q !== c && (UF.POS_GROUP[q.pos] === 'ATT' || q.fy > .45)).sort((a, q) => q.fy - a.fy || a.k - q.k).indexOf(p);
      if (ps[rank]) { tx = ps[rank][0] + Math.sin(this.t * .8 + p.k) * 2; ty = d * (HL - ps[rank][1]); p.wf = .85; }
    } else if (dist(p, c) < 26 && !p.gk) { // find a passing lane
      let bs = -1e9; const ops = this.on(this.opp(tm));
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * 6.283 + p.k, R = i ? 5 : 0, x = clamp(h.x + Math.cos(a) * R, -32, 32), y = h.y + Math.sin(a) * R; let near = 9;
        const L = Math.max(1, hyp(x - c.x, y - c.y)), ux = (x - c.x) / L, uy = (y - c.y) / L;
        for (const o of ops) { near = Math.min(near, hyp(o.x - x, o.y - y)); const al = (o.x - c.x) * ux + (o.y - c.y) * uy; if (al > 0 && al < L) near = Math.min(near, Math.abs((o.x - c.x) * -uy + (o.y - c.y) * ux) * 1.4); }
        const s = near - hyp(x - p.x, y - p.y) * .12 - (hyp(x - c.x, y - c.y) < 7 ? 3 : 0); if (s > bs) { bs = s; tx = x; ty = y; }
      }
    }
    if (!p.run && b.owner && grp !== 'DEF' && p.fy > .4 && by > -25 && Math.random() < (grp === 'ATT' ? .1 : .035) * (tm.tac.style === 'attack' ? 1.5 : 1)) {
      p.run = { x: clamp(p.x * (Math.random() < .6 ? .55 : 1.05) + rnd(-5, 5), -30, 30), y: 0, deep: true, end: this.t + rnd(1.6, 3) };
    }
    if (ty * d > line - .5 && by < line) ty = (line - .5 - (p.k % 3) * .3) * d;
    p.wx = tx; p.wy = ty;
  }
  defend(p) {
    const tm = p.tm, d = tm.dir, b = this.ball, c = b.owner || b, rk = tm.press.indexOf(p), st = UF.STYLES[tm.tac.style];
    const h = this.shape(p, false), gx = 0, gy = -HL * d;
    if (rk === 0 && !(c.gk)) {
      const L = Math.max(1, hyp(gx - c.x, gy - c.y)), off = tm.i === this.user ? .9 : .8, lead = .28;
      p.wx = c.x + (c.vx || 0) * lead + (gx - c.x) / L * off; p.wy = c.y + (c.vy || 0) * lead + (gy - c.y) / L * off;
      p.wf = dist(p, c) > 26 / st.press * .9 && c.y * d > 10 ? .7 : 1.04; return;
    }
    if (rk === 1 && !(c.gk)) { const L = Math.max(1, hyp(gx - c.x, gy - c.y)); p.wx = c.x + (gx - c.x) / L * 6; p.wy = c.y + (gy - c.y) / L * 6; p.wf = .92; return; }
    let mk = null, md = 13;
    for (const o of this.on(this.opp(tm))) if (o !== c && !o.gk) { const D = hyp(o.x - h.x, o.y - h.y); if (D < md) { md = D; mk = o; } }
    let tx = h.x, ty = h.y;
    if (mk) { const w = mk.y * d < -18 ? .85 : .5, L = Math.max(1, hyp(gx - mk.x, gy - mk.y)); tx = UF.lerp(h.x, mk.x + (gx - mk.x) / L * 1.6, w); ty = UF.lerp(h.y, mk.y + (gy - mk.y) / L * 1.6, w); }
    p.wx = tx; p.wy = ty; p.wf = hyp(tx - p.x, ty - p.y) > 7 ? .95 : .75;
  }
  gkThink(p, dt) {
    const tm = p.tm, d = tm.dir, b = this.ball, gy = -HL * d, sk = this.skill(tm), k = this.kickInfo;
    if (p.penLock > this.t || (this.phase === 'set' && this.set.type === 'pen' && this.set.team !== tm.i)) { p.wx = p.x + (this.phase === 'set' ? Math.sin(this.t * 5) * .5 : 0); if (this.phase === 'set') p.wx = Math.sin(this.t * 3) * .7; p.wy = gy + d * .3; p.wf = .5; p.y = gy + d * .3; return; }
    const ty = b.path ? this.at(b.path, b.path.s).ty * b.path.v : b.vy;
    if (!b.owner && ty * d < -5 && Math.abs(b.y - gy) < 45) { // ball coming at goal
      let hit = null;
      for (let t = 0; t < 1.7; t += .04) { const q = this.predict(t); if (q.y * d <= p.y * d + .1) { hit = { ...q, t }; break; } }
      if (hit && Math.abs(hit.x) < GW + 1 && hit.z < GH + .8 && (this.t - (k?.t ?? 0)) > sk.gkReact * (1.25 - p.d.def / 260)) {
        if (p.readId !== this.kickId || !p.read) { // read the shot once: curve and pace make it harder
          const L = b.path ? b.path.L - b.path.s : 1, tan = b.path ? this.at(b.path, b.path.s) : null;
          const straight = tan && Math.abs(tan.ty) > .1 ? b.x + tan.tx / tan.ty * (p.y - b.y) : hit.x;
          const q = clamp((p.d.def - 45) / 50, .1, .95);
          p.read = { e: clamp(straight - hit.x, -5, 5) * .5 * (1 - q * .6) + gauss() * sk.gkErr * (1.3 - q) }; p.readId = this.kickId;
        }
        const x = clamp(hit.x + p.read.e, -GW - .4, GW + .4);
        if (Math.abs(x - p.x) > .85 && hit.t < .62) this.dive(p, x, hit.z); else { p.wx = x; p.wy = p.y; p.wf = 1.1; }
        return;
      }
    }
    // Claim loose balls and close down one-on-ones.
    const ch = tm.chase[0], bd = hyp(b.x, b.y - gy);
    const inBox = q => Math.abs(q.x) < BW - 1 && Math.abs(q.y - gy) < BD - 1;
    if (!b.owner && inBox(b) && this.gkT !== undefined) {
      const o = this.opp(tm).chase[0]; const mine = this.eta(p); if (mine && inBox(mine) && mine.t < (o ? o.t : 9) - .1 && mine.t < (ch ? ch.t + .5 : 9)) { p.wx = mine.x; p.wy = mine.y; p.wf = 1.15; return; }
    }
    const c = b.owner;
    if (c && c.tm !== tm && bd < 17 && inBox(b)) {
      const cover = this.on(tm).some(q => !q.gk && hyp(q.x, q.y - gy) < bd - .5 && dist(q, b) < 4.5);
      if (!cover) { p.wx = b.x * .55; p.wy = gy + (b.y - gy) * .5; p.wf = .85; return; }
    }
    const out = clamp(bd * .11, .8, c && c.tm === tm ? 12 : 4.6), a = Math.atan2(b.y - gy, b.x);
    p.wx = clamp(Math.cos(a) * out, -3.4, 3.4); p.wy = gy + d * Math.max(.6, Math.abs(Math.sin(a) * out)); p.wf = .75;
  }
  eta(p) { // earliest place this player can meet the ball
    const v = this.maxSpd(p) * .95;
    for (let t = 0; t < 4; t += .12) { const q = this.predict(t); if (q.z > (p.gk ? 2.7 : 2.3)) continue; if (Math.abs(q.x) > HW + 1 || Math.abs(q.y) > HL + .5) return null; if (hyp(q.x - p.x, q.y - p.y) < .7 + v * Math.max(0, t - .05)) return { p, x: q.x, y: q.y, t }; }
    return null;
  }
  chaseCalc(dt) {
    this.chaseT -= dt; if (this.chaseT > 0) return; this.chaseT = .1; this.gkT = 1;
    const b = this.ball, k = this.kickInfo;
    for (const tm of this.teams) {
      const ps = this.on(tm).filter(p => !p.gk && p.stun <= 0 && p.cd < .3);
      if (b.owner && b.owner.tm !== tm) { const c = b.owner; const g = -HL * tm.dir; tm.press = ps.slice().sort((a, q) => (hyp(a.x - c.x, a.y - (c.y + (g - c.y) * .06)) - (a === this.active && tm.i === this.user ? 2 : 0)) - (hyp(q.x - c.x, q.y - (c.y + (g - c.y) * .06)) - (q === this.active && tm.i === this.user ? 2 : 0))); }
      tm.chase = [];
      if (b.owner) continue;
      if (k && k.team !== tm.i && this.t - k.t < this.skill(tm).react) continue;
      const list = ps.map(p => p.offs ? null : this.eta(p)).filter(Boolean).sort((a, q) => a.t - q.t);
      if (k && k.team === tm.i && k.target) { const i = list.findIndex(e => e.p === k.target); if (i > 0 && list[i].t < list[0].t + .7) list.unshift(...list.splice(i, 1)); }
      tm.chase = list.slice(0, tm.i === k?.team ? 1 : 2);
    }
    const t0 = this.teams[this.user];
    if (t0 && (!b.owner || b.owner.tm !== t0)) {
      const best = b.owner ? t0.press[0] : t0.chase[0]?.p || this.on(t0).filter(p => !p.gk).sort((a, q) => dist(a, b) - dist(q, b))[0];
      if (!this.active || this.active.out || this.active.gk || (best && !this.finger && dist(this.active, b) > dist(best, b) + 3)) this.active = best;
    } else this.active = null;
  }

  // ───────────────────────── Movement
  maxSpd(p) { return (4.7 + p.d.pac * .034) * (.86 + .14 * p.stam / 100) * (p.tm.i === 1 || this.user < 0 ? this.diff.spd : 1); }
  updatePlayer(p, dt) {
    const b = this.ball, ph = this.phase;
    if (p.anim) { p.anim.t += dt; if (p.anim.t > p.anim.d) p.anim = null; }
    p.cd -= dt; p.stun -= dt; p.prot -= dt;
    if (p.dive) { // goalkeeper in the air
      const v = p.dive; v.t += dt;
      if (v.t >= 0) {
        const sp = this.skill(p.tm).gkDive * (.8 + p.d.def / 400);
        if (v.t < .5 && v.far) { const dx = v.x - v.side * 1.25 - p.x; if (dx * v.side > 0) p.x += Math.min(Math.abs(dx), sp * dt) * v.side; }
        if (!p.anim) p.anim = { type: v.far ? 'dive' : 'block', t: 0, d: 1.05, side: v.side, z: v.z };
      }
      p.face = Math.atan2(b.y - p.y, b.x - p.x) * 0 + p.tm.dir * Math.PI / 2; p.spd = 0; p.vx = p.vy = 0;
      if (v.t > 1.05) { p.dive = null; p.anim = null; }
      return;
    }
    if (p.stun > 0 || (p.anim && p.anim.type === 'slide')) { p.vx *= Math.pow(.05, dt); p.vy *= Math.pow(.05, dt); p.x += p.vx * dt; p.y += p.vy * dt; p.spd = hyp(p.vx, p.vy) * .3; return; }
    if (ph === 'play' || ph === 'dead') {
      if (p.wall > this.t) { p.wx = p.x; p.wy = p.y; }
      else if (b.owner === p) { if (ph === 'play' && !this.aerial) this.carrierThink(p, dt); }
      else if (p.gk) this.gkThink(p, dt);
      else {
        const ch = p.tm.chase.findIndex(c => c.p === p), chaseHim = ch === 0 || (ch === 1);
        if (p === this.active && this.finger && p.tm.i === this.user) { p.wx = this.finger.x; p.wy = this.finger.y; p.wf = 1.12; }
        else if (!b.owner && chaseHim) { const c = p.tm.chase[ch]; p.wx = c.x; p.wy = c.y; p.wf = 1.12; }
        else if (p.fix) { p.wx = p.fix.x; p.wy = p.fix.y; p.wf = .8; }
        else { p.think -= dt; if (p.think <= 0) { p.think = .14 + Math.random() * .05; const mine = b.owner ? b.owner.tm === p.tm : this.kickInfo?.team === p.tm.i; mine ? this.support(p) : this.defend(p); } }
      }
    } else if (ph === 'goal') this.celebrate(p);
    else if (ph === 'set') {
      if (p.gk) this.gkThink(p, dt);
      else if (p !== this.set.taker && !(p.wall > this.t)) { p.wx += Math.sin(this.t * 1.3 + p.k * 2) * dt * .8; p.wf = .3; }
      if (p === this.set.taker) return;
    } else if (ph === 'wait') { p.wx = p.x; p.wy = p.y; }
    if (p.anim && Match.CELEB.includes(p.anim.type)) { p.vx *= .92; p.vy *= .92; p.x += p.vx * dt; p.y += p.vy * dt; p.spd = 0; return; }
    const dx = p.wx - p.x, dy = p.wy - p.y, D = hyp(dx, dy), mx = this.maxSpd(p) * p.wf * (b.owner === p ? .9 : 1), v = D < .15 ? 0 : Math.min(mx, D * 3.2);
    const tx = D > .01 ? dx / D * v : 0, ty = D > .01 ? dy / D * v : 0, ax = tx - p.vx, ay = ty - p.vy, A = hyp(ax, ay), ma = (b.owner === p ? 24 : 19) * dt, f = A > ma ? ma / A : 1;
    p.vx += ax * f; p.vy += ay * f; p.x += p.vx * dt; p.y += p.vy * dt;
    p.spd = hyp(p.vx, p.vy); p.rp += p.spd * dt * 2.1;
    if (ph === 'play') p.stam = Math.max(20, p.stam - p.spd * dt * .055 * (240 / this.len) * (1.5 - p.d.phy / 130));
    const wantF = p.spd > 1.2 ? Math.atan2(p.vy, p.vx) : Math.atan2(b.y - p.y, b.x - p.x);
    let da = Math.atan2(Math.sin(wantF - p.face), Math.cos(wantF - p.face)); p.face += da * Math.min(1, dt * (b.owner === p ? 11 : 9));
    if (Math.abs(p.x) > HW + 4) p.x = Math.sign(p.x) * (HW + 4); if (Math.abs(p.y) > HL + 4) p.y = Math.sign(p.y) * (HL + 4);
  }
  celebrate(p) {
    const s = this.scorer; if (!s) return;
    if (p.tm.i !== this.scoredBy) { p.wx = p.fx * p.tm.dir * 20; p.wy = -p.tm.dir * (10 + (1 - p.fy) * 20); p.wf = .3; return; }
    if (p === s) {
      if (this.goalT < 1.9) { p.wx = Math.sign(p.x || 1) * 27; p.wy = p.tm.dir * 46; p.wf = 1; p.fly = p.tm.i === 0 ? this.o.celeb === 'plane' : p.k % 2; }
      else if (!p.anim) p.anim = { type: this.isUser(p.tm) && this.o.celeb ? this.o.celeb : Match.CELEB[(s.d.num || p.k) % Match.CELEB.length], t: 0, d: 9 };
    } else if (!p.gk) { const a = p.k * 1.3; p.wx = s.x + Math.cos(a) * 2.2; p.wy = s.y + Math.sin(a) * 2.2; p.wf = .95; if (this.goalT > 2 && dist(p, s) < 3.4 && !p.anim) p.anim = { type: 'celebrate', t: Math.random(), d: 9 }; }
    else if (!p.anim) p.anim = { type: 'celebrate', t: 0, d: 9 };
  }
  separate() {
    const a = this.all, R = .95;
    for (let i = 0; i < a.length; i++) { const p = a[i]; if (p.out) continue; for (let j = i + 1; j < a.length; j++) { const q = a[j]; if (q.out) continue; const dx = q.x - p.x, dy = q.y - p.y; if (Math.abs(dx) > R || Math.abs(dy) > R) continue; const D = hyp(dx, dy); if (D < R && D > .001) { const m = (R - D) / 2 / D * .5; const pf = p.dive || p === this.ball.owner ? .3 : 1, qf = q.dive || q === this.ball.owner ? .3 : 1; p.x -= dx * m * pf; p.y -= dy * m * pf; q.x += dx * m * qf; q.y += dy * m * qf; } } }
  }

  // ───────────────────────── Ball
  updateBall(dt) {
    const b = this.ball, px = b.x, py = b.y; b.px = px; b.py = py;
    if (this.aerial) { const p = this.aerial.p; b.x = p.x; b.y = p.y + .1; b.z = 2.25; return; }
    if (b.owner) {
      const p = b.owner;
      if (this.phase === 'set') { if (this.set.type !== 'throw') { b.x = this.set.x; b.y = this.set.y; b.z = 0; } else { b.x = Math.sign(p.x) * (HW - .1); b.y = p.y; b.z = 2.2; } return; }
      const hold = p.gk, r = hold ? .35 : .62 + .22 * Math.abs(Math.sin(p.rp * .5)) * clamp(p.spd / 5, 0, 1);
      const tx = p.x + Math.cos(p.face) * r, ty = p.y + Math.sin(p.face) * r, k = Math.min(1, dt * 22);
      b.x += (tx - b.x) * k; b.y += (ty - b.y) * k; b.hop = Math.max(0, (b.hop || 0) - dt); b.z += ((hold ? 1.1 : b.hop ? Math.sin(b.hop / .6 * Math.PI) * 2.3 : 0) - b.z) * k; b.vx = p.vx; b.vy = p.vy; b.vz = 0;
      this.roll(b.x - px, b.y - py);
      if (this.phase === 'play') this.bounds(px, py);
      return;
    }
    if (b.path) {
      const f = b.path; f.s += f.v * dt; f.v = Math.max(2.5, f.v - f.a * dt);
      const q = this.at(f, f.s); f.idx = q.i; b.x = q.x; b.y = q.y; b.z = q.z; b.vx = q.tx * f.v; b.vy = q.ty * f.v; b.vz = q.dz * f.v;
      if (f.s >= f.L) { b.path = null; if (f.h > 1.2 && f.kind !== 'shot') { b.vx *= .62; b.vy *= .62; } }
    } else {
      b.vz -= G * dt; b.z += b.vz * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.z < 0) { b.z = 0; if (b.vz < -1.3) { b.vz *= -.5; b.vx *= .8; b.vy *= .8; this.emit('bounce'); } else b.vz = 0; }
      const v = hyp(b.vx, b.vy), a = (b.z > .05 ? .5 : this.fr + .1) * dt; if (v > 0) { const s = Math.max(0, v - a) / v; b.vx *= s; b.vy *= s; }
    }
    this.roll(b.x - px, b.y - py);
    if (b.net) { // caught in the net
      const s = Math.sign(b.net); b.x = clamp(b.x, -GW + .15, GW - .15); if (b.y * s > HL + 1.7) { b.y = s * (HL + 1.7); b.vy *= -.15; b.vx *= .3; } b.vx *= Math.pow(.02, dt); if (b.y * s < HL + .2) b.y = s * (HL + .2);
      if (b.z > GH - .3) { b.z = GH - .3; b.vz = Math.min(0, b.vz); } return;
    }
    if (this.phase === 'play' || this.phase === 'dead') { this.frame(px, py); if (this.phase === 'play') { this.touches(px, py); if (!b.owner && !b.net) this.bounds(px, py); } }
  }
  roll(dx, dy) { // spin the ball texture
    const r = this.ball.rot, L = hyp(dx, dy); if (L < 1e-4) return;
    const a = Math.min(.9, L / .3), ax = -dy / L, ay = dx / L, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
    const m = [t * ax * ax + c, t * ax * ay, s * ay, t * ax * ay, t * ay * ay + c, -s * ax, -s * ay, s * ax, c], o = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = m[i * 3] * r[j] + m[i * 3 + 1] * r[3 + j] + m[i * 3 + 2] * r[6 + j];
    this.ball.rot = o;
  }
  loose(vx, vy, vz = 0) { const b = this.ball; b.path = null; b.owner = null; b.vx = vx; b.vy = vy; b.vz = vz; this.chaseT = 0; }
  frame(px, py) { // posts and bar
    const b = this.ball;
    for (const s of [1, -1]) {
      if (!((py * s < HL && b.y * s >= HL))) continue;
      const u = (HL - py * s) / Math.max(1e-6, (b.y - py) * s), x = px + (b.x - px) * u;
      const post = Math.abs(Math.abs(x) - GW) < .17 && b.z < GH + .1, bar = Math.abs(b.z - GH) < .15 && Math.abs(x) < GW;
      if (post || bar) { const v = Math.max(6, hyp(b.vx, b.vy) * .55); b.x = x; b.y = s * (HL - .2); this.loose(post ? Math.sign(Math.abs(x) - GW) * Math.sign(x) * v * .5 + rnd(-2, 2) : b.vx * .5, -s * v, bar ? 1 : 1.5); this.emit('post', { bar }); return; }
      if (Math.abs(x) < GW && b.z < GH) { this.goal(s > 0 ? 0 : 1); return; }
    }
  }
  bounds() {
    const b = this.ball; if (this.phase !== 'play') return;
    if (Math.abs(b.x) <= HW + .12 && Math.abs(b.y) <= HL + .12) return;
    const lt = b.last ? b.last.tm.i : 0, k = this.kickInfo, shot = k && k.kind === 'shot' && b.last === k.by;
    if (shot && Math.abs(b.y) > HL) this.emit('miss', { info: k, close: Math.abs(b.x) < GW + 2.2 });
    if (this.drill) return this.dead('out');
    if (Math.abs(b.y) > HL + .1) {
      const s = Math.sign(b.y), defTeam = s > 0 ? 1 : 0;
      if (lt === defTeam) this.setPiece('corner', 1 - defTeam, Math.sign(b.x || 1) * (HW - .3), s * (HL - .3));
      else this.setPiece('goalkick', defTeam, Math.sign(b.x || 1) * 5, s * (HL - 5.5));
    } else this.setPiece('throw', 1 - lt, Math.sign(b.x) * HW, clamp(b.y, -HL + 3, HL - 3));
  }
  touches(px, py) {
    const b = this.ball, sp = b.path ? b.path.v : hyp(b.vx, b.vy), k = this.kickInfo;
    let best = null, bd = 9;
    for (const p of this.all) {
      if (p.out || p.stun > 0 || (p.cd > 0 && b.last === p)) continue;
      if (p.gk) { if (this.save(p, px, py, sp)) return; if (p.dive) continue; }
      // distance from the player to the segment the ball just travelled
      const dx = b.x - px, dy = b.y - py, L2 = dx * dx + dy * dy, u = L2 ? clamp(((p.x - px) * dx + (p.y - py) * dy) / L2, 0, 1) : 0, D = hyp(p.x - px - dx * u, p.y - py - dy * u);
      const R = p.anim && p.anim.type === 'slide' ? 1.7 : p.wall > this.t ? .55 : k && k.team === p.tm.i ? (p.d.perks?.includes('magnet') ? 1.6 : 1.15) : .95;
      if (D < R && D < bd && b.z < 2.65) { bd = D; best = p; }
    }
    if (!best) return;
    const p = best, same = k && k.team === p.tm.i;
    if (k && !same && p.seen === k.id) return; // already had a go at this ball
    if (k && !same && this.t - k.t < .06) return;
    if (k && !same && (b.path || sp > 9)) {
      p.seen = k.id;
      const wall = p.wall > this.t, shot = k.kind === 'shot';
      const ch = shot ? (wall ? .75 : .42 + p.d.def / 500) : clamp(.62 + (p.d.def - 62) / 170 + this.skill(p.tm).icp - Math.max(0, sp - 15) * .025 - (b.z > 1.4 ? .12 : 0), .12, .93);
      if (Math.random() > ch) return;
      if (shot) { if (b.z > 2.1) return; b.last = p; p.anim = { type: 'pass', t: 0, d: .3 }; const a = Math.atan2(-b.vy, -b.vx) + rnd(-1.2, 1.2), v = sp * rnd(.2, .4); this.loose(Math.cos(a) * v, Math.sin(a) * v, rnd(1, 4)); this.emit('block', { p }); return; }
    }
    if (p.offs && same) { p.tm.st.off++; this.emit('offside', { p }); return this.setPiece('freekick', 1 - p.tm.i, clamp(p.x, -HW + 1, HW - 1), clamp(p.y, -HL + 6, HL - 6)); }
    if (b.z > 1.35 && !p.gk) return this.air(p, same, k);
    this.control(p, same, k);
  }
  air(p, same, k) {
    const b = this.ball, d = p.tm.dir, gd = hyp(b.x, HL * d - b.y), user = this.isUser(p.tm);
    // Aerial duel
    if (!same) p.seen = this.kickId;
    const foe = this.on(this.opp(p.tm)).find(q => !q.gk && q.stun <= 0 && dist(q, p) < 1.5);
    if (foe) { const w = .5 + (p.d.phy - foe.d.phy) / 130 + (user ? .06 : 0) + (this.skill(p.tm).icp - this.skill(foe.tm).icp) * .4; if (Math.random() > w) { const t = p; p = foe; foe.seen = this.kickId; same = k && k.team === p.tm.i; if (p.offs && same) return; return this.air2(p, same, k); } }
    this.air2(p, same, k);
  }
  air2(p, same, k) {
    const b = this.ball, d = p.tm.dir, gd = hyp(b.x, HL * d - b.y);
    if (same && k.kind !== 'shot') this.completed(p, k);
    b.last = p;
    if (gd < 17 && Math.abs(b.x) < 14 && (!k || same || Math.random() < .5)) {
      if (this.isUser(p.tm)) { this.aerial = { p, t: p.d.perks?.includes('ice') ? 2.6 : 1.7 }; b.path = null; b.owner = p; p.anim = { type: 'header', t: 0, d: .5 }; p.z = 0; this.emit('aerial', { p }); return; }
      b.z = Math.min(b.z, 2.2); return this.aiShoot(p, { header: true });
    }
    if (p.y * d < -22 || (!same && Math.random() < .55)) { // defensive header
      p.anim = { type: 'header', t: 0, d: .45 }; p.cd = .4; const a = Math.atan2(d * 10, rnd(-12, 12)); this.loose(Math.cos(a) * 11, Math.sin(a) * 11, 4.5); this.kickInfo = null; this.clearOff(); this.emit('headed', { p }); return;
    }
    b.z = Math.min(b.z, 1.2); this.control(p, same, k, true);
  }
  aerialTimeout() { const a = this.aerial; if (!a) return; this.aerial = null; this.ball.owner = null; this.aiShoot(a.p, { header: true }); }
  completed(p, k) { if (k.done || p === k.by) return; k.done = true; const tm = p.tm; tm.st.passOk++; k.by.ms.ok++; this.emit('passOk', { from: k.by, to: p, info: k }); }
  clearOff() { for (const q of this.all) q.offs = false; }
  control(p, same, k) {
    const b = this.ball, prev = b.last;
    if (same && k.kind !== 'shot') this.completed(p, k);
    if (!same || p === k.by) this.lastPass = same ? this.lastPass : null;
    const inter = k && !same && k.kind !== 'shot';
    b.owner = p; b.path = null; b.last = p; p.prot = same ? .55 : .35; p.got = this.t; p.dec = this.skill(p.tm).think * rnd(.5, 1) + rnd(.15, .5); p.st = 0; p.hold = 0; p.run = null; p.burst = 0;
    this.clearOff(); this.chaseT = 0;
    if (inter) p.ms.tackles++;
    this.emit('receive', { p, same, inter, k });
    this.kickInfo = null;
    if (this.drill && p.tm.i !== 0) this.dead(p.gk ? 'saved' : 'intercept');
  }
  save(p, px, py, sp) {
    const b = this.ball, k = this.kickInfo, d = p.tm.dir;
    if (k && k.by === p && this.t - k.t < .6) return false;
    const shot = sp > 11 && (b.vy * d < 0);
    if (!shot) { // gather
      if (dist(p, b) < 1.35 && b.z < 2.6 && Math.abs(p.x) < BW && p.y * d < -HL + BD && !(k && k.team === p.tm.i && k.by !== p && 0)) { this.control(p, k && k.team === p.tm.i, k); return true; }
      return false;
    }
    const y0 = py * d, y1 = b.y * d, py_ = p.y * d; if (!(y0 >= py_ - .05 && y1 <= py_ + .55)) return false;
    if (p.beat === this.kickId) return false;
    const dx = b.x - p.x, v = p.dive && p.dive.t >= 0 ? p.dive : null, q = p.d.def;
    let reach = 1.0, low = 0;
    if (v && v.far) { reach = dx * v.side > -.35 ? .75 + Math.min(1, v.t / .22) * 1.45 : .3; if (Math.abs(b.z - v.z) > 1.15) reach *= .55; }
    if (b.z > 2.75 - Math.abs(dx) * .3) reach = 0;
    if (Math.abs(dx) > reach) { p.beat = this.kickId; return false; }
    const edge = Math.abs(dx) / reach, chance = .985 - Math.max(0, sp - 24) * .022 - edge * .16 + (q - 75) * .0035;
    if (Math.random() > chance) { p.beat = this.kickId; return false; }
    p.ms.saves++; b.last = p; b.x = p.x + dx * .8; b.y = p.y + d * .3;
    if (!p.dive) p.anim = { type: 'block', t: 0, d: .6, side: Math.sign(dx) || 1, z: b.z };
    const caught = sp < 25 && Math.abs(dx) < 1.15 && Math.random() < .35 + q / 160 - (this.weather === 'rain' ? .22 : this.weather === 'snow' ? .1 : 0);
    this.emit('save', { p, caught, info: k });
    if (caught && this.drill) { b.path = null; b.owner = p; this.dead('saved'); return true; }
    if (caught) { this.kickInfo = null; this.control(p, false, null); if (p.dive) p.dive.t = Math.max(p.dive.t, .45); return true; }
    const s = Math.sign(dx) || 1; b.path = null; this.loose(s * rnd(5, 10), Math.random() < .55 ? -d * rnd(1, 4) : d * rnd(3, 7), rnd(1, 4)); p.cd = .5; this.lastPass = null;
    if (this.drill) this.dead('saved');
    return true;
  }
  goal(team) {
    const b = this.ball, k = this.kickInfo; let s = b.last;
    if (this.phase !== 'play') { b.net = team ? -1 : 1; b.path = null; b.vx *= .4; b.vy *= .4; return; }
    if (k && k.team === team) s = k.by;
    const own = s && s.tm.i !== team, vx = b.vx, vy = b.vy; let as = null;
    if (!own && s) { s.ms.goals++; if (this.lastPass && this.lastPass.team === team && this.lastPass.by !== s) { as = this.lastPass.by; as.ms.assists++; } }
    this.score[team]++; this.scoredBy = team; this.conceded = 1 - team; this.scorer = own ? this.teams[team].players.find(p => p.fy === 1) || this.teams[team].players[9] : s;
    b.path = null; b.net = team ? -1 : 1; b.vx = vx * .45; b.vy = vy * .45;
    this.log.push({ min: this.minute(), team, name: s ? s.d.name : '', id: s?.d.id, own, as: as?.d.name });
    this.phase = 'goal'; this.goalT = 0; this.aerial = null;
    this.emit('goal', { team, p: s, own, as, info: k });
    if (this.drill) { this.phase = 'dead'; this.emit('dead', { reason: 'goal', team, info: k }); }
  }
  minute() { const e = this.half === 1 ? 45 : 90; return this.min > e ? e + '+' + Math.max(1, Math.ceil(this.min - e)) : String(Math.max(1, Math.ceil(this.min))); }

  // ───────────────────────── Challenges for the ball
  duels() {
    const b = this.ball, c = b.owner; if (!c || c.gk || this.aerial || this.phase !== 'play') return;
    for (const p of this.on(this.opp(c.tm))) {
      if (p.stun > 0 || p.cd > 0 || p.gk && Math.abs(p.y) < HL - BD) continue;
      const D = dist(p, c), slide = p.anim && p.anim.type === 'slide';
      if (slide) { if (dist(p, b) < 1.45 || D < 1.2) return this.slideHit(p, c); continue; }
      if (D < 1.45 && c.prot <= 0) {
        p.cd = this.isUser(p.tm) ? .6 : .62 + this.diff.think * .3;
        this.tackle(p, c, this.isUser(p.tm) ? -.12 : 0); return;
      }
    }
  }
  tackle(p, c, bonus) {
    let ch = .4 + (p.d.def - c.d.dri) / 170 + (p.d.phy - c.d.phy) / 500 + this.skill(p.tm).tackle * (this.isUser(p.tm) ? 0 : 1) + bonus;
    if (p.gk) ch = .55 + (p.d.def - 70) / 200; if (c.burst > this.t) ch *= .28;
    if (this.isUser(c.tm)) ch *= .85;
    p.anim = { type: 'tackle', t: 0, d: .35 }; p.face = Math.atan2(c.y - p.y, c.x - p.x);
    if (Math.random() < clamp(ch, .07, .85)) return this.win(p, c);
    if (Math.random() < .09) return this.foul(p, c, .12);
    p.stun = .55; p.cd = 1; c.prot = .45; this.emit('beaten', { p, c });
  }
  win(p, c) {
    const b = this.ball; p.tm.st.tackles++; p.ms.tackles++; c.stun = .5; this.lastPass = null; this.kickInfo = null;
    this.emit('tackle', { p, c });
    if (Math.random() < .7) { b.last = p; this.control(p, false, null); }
    else { b.last = p; const a = p.face + rnd(-1, 1); this.loose(Math.cos(a) * 6, Math.sin(a) * 6); }
  }
  userTackle() {
    const p = this.active, c = this.ball.owner; if (!p || p.stun > 0 || this.phase !== 'play') return false;
    if (p.userCd > this.t) return false; p.userCd = this.t + .7;
    if (!c || c.tm === p.tm) { p.wf = 1.2; return false; }
    const D = dist(p, c);
    if (D < 2.5 && !c.gk) { p.cd = .6; if (c.prot > .2) c.prot = 0; this.tackle(p, c, .2 - Math.max(0, D - 1.4) * .15); return true; }
    p.anim = { type: 'tackle', t: 0, d: .3 }; const a = Math.atan2(c.y - p.y, c.x - p.x); p.vx = Math.cos(a) * 7.5; p.vy = Math.sin(a) * 7.5; return true;
  }
  slide(p, a) {
    if (!p || p.stun > 0 || p.anim?.type === 'slide' || this.phase !== 'play' || this.ball.owner === p) return false;
    const c = this.ball; if (a === undefined) { const t = clamp(dist(p, c) / 11, 0, .5), q = this.predict(t), o = c.owner; a = Math.atan2(q.y + (o ? o.vy * t : 0) - p.y, q.x + (o ? o.vx * t : 0) - p.x); }
    p.face = a; p.vx = Math.cos(a) * 11.5; p.vy = Math.sin(a) * 11.5; p.anim = { type: 'slide', t: 0, d: .75 }; p.cd = 0; this.emit('slide', { p });
    p.slideT = this.t; return true;
  }
  slideHit(p, c) {
    const b = this.ball, first = dist(p, b) <= dist(p, c) + .15, behind = Math.cos(p.face - c.face) > .5;
    p.cd = 1.2;
    const ch = clamp((first ? .78 : .3) - (behind ? .3 : 0) + (p.d.def - 65) / 160, .06, .92);
    if (Math.random() < ch) { c.stun = .8; c.anim = { type: 'fall', t: 0, d: .8 }; p.tm.st.tackles++; p.ms.tackles++; b.last = p; this.lastPass = null; this.kickInfo = null; this.loose(Math.cos(p.face) * 8, Math.sin(p.face) * 8, 1); this.emit('tackle', { p, c, slide: true }); }
    else this.foul(p, c, behind ? .65 : .38);
  }
  foul(p, c, sev) {
    const tm = p.tm, d = c.tm.dir; tm.st.fouls++; c.anim = { type: 'fall', t: 0, d: 1.2 }; c.stun = 1;
    let card = null; const r = Math.random();
    const last = !this.on(tm).some(q => q !== p && !q.gk && q.y * d > c.y * d + 1) && c.y * d > 15;
    if (last && sev > .3 && r < .7) card = 'red'; else if (r < sev * .1) card = 'red'; else if (r < sev) card = 'yellow';
    if (card === 'yellow') { p.yel++; tm.st.yellow++; if (p.yel > 1) card = 'second'; }
    if (card === 'red' || card === 'second') { tm.st.red++; if (this.on(tm).length > 7) p.sentOff = true; }
    const pen = Math.abs(c.x) < BW && c.y * d > HL - BD, x = c.x, y = c.y;
    this.emit('foul', { p, c, card, pen });
    if (this.drill) return this.dead('foul');
    if (p.sentOff && !p.gk) { p.out = true; if (this.active === p) this.active = null; }
    if (pen) this.setPiece('pen', c.tm.i, 0, d * (HL - 11), { card }); else this.setPiece('freekick', c.tm.i, clamp(x, -HW + 1, HW - 1), clamp(y, -HL + 6, HL - 4), { card });
  }
  // Tap the ball while dribbling. The move depends on where the defenders are and how skilful the player is.
  skillMove() {
    const p = this.ball.owner; if (!p || p.gk || this.phase !== 'play' || p.skT > this.t || p.stam < 25) return false;
    p.skT = this.t + 2.6 - p.d.skill * .25; const ok = Math.random() < .5 + p.d.skill * .085;
    const foe = this.on(this.opp(p.tm)).filter(q => !q.gk).sort((a, c) => dist(a, p) - dist(c, p))[0], D = foe ? dist(foe, p) : 99, rel = foe ? Math.atan2(foe.y - p.y, foe.x - p.x) - p.face : 0, ahead = Math.cos(rel);
    const mv = D > 4 ? 'step' : ahead > .7 ? (p.d.skill >= 5 ? 'rainbow' : p.d.skill >= 3 ? 'nutmeg' : 'step') : ahead > 0 ? (p.d.skill >= 4 ? 'elastic' : 'spin') : 'spin';
    p.anim = { type: mv, t: 0, d: { step: .5, rainbow: .6, nutmeg: .4, elastic: .4, spin: .42 }[mv] }; p.stam -= 2;
    if (ok) {
      p.burst = this.t + (p.d.perks?.includes('turbo') ? 2 : 1.1); p.prot = .6; if (mv === 'rainbow') this.ball.hop = .6;
      if (mv === 'elastic') { const s = Math.sin(rel) > 0 ? 1 : -1; p.vx += Math.sin(p.face) * s * 5; p.vy -= Math.cos(p.face) * s * 5; }
      for (const q of this.on(this.opp(p.tm))) if (dist(p, q) < (mv === 'spin' ? 3 : 2.6) && !q.gk) q.stun = Math.max(q.stun, mv === 'rainbow' || mv === 'nutmeg' ? .8 : .45);
    }
    this.emit('skill', { p, ok, move: mv, foe: D < 4 ? foe : null }); return true;
  }

  // ───────────────────────── Team changes during the match
  applyLineup(i, order, tac) { // order: list of player data, first eleven on the pitch
    const tm = this.teams[i], old = tm.players, used = new Set(); let subs = 0;
    const rt = new Map(old.map(p => [p.d.id, p]));
    const slots = [['GK', 0, 0], ...UF.FORMATIONS[tac.formation]], next = [], spare = old.filter(p => !order.slice(0, 11).some(d => d.id === p.d.id));
    order.slice(0, 11).forEach((d, k) => {
      let p = rt.get(d.id);
      if (!p) { const o = spare.shift(); p = this.mk(d, tm, k); if (o) { p.x = o.x; p.y = o.y; p.out = o.out; tm.gone.push(o.d.id); if (this.ball.owner === o) this.ball.owner = p; if (this.set?.taker === o) this.set.taker = p; if (this.ball.last === o) this.ball.last = p; if (this.active === o) this.active = p; } subs++; }
      p.k = k; p.gk = k === 0; [p.pos, p.fx, p.fy] = slots[k]; next[k] = p;
    });
    tm.players = next; tm.tac = tac; tm.subs += subs; tm.bench = order.slice(11).filter(d => !tm.gone.includes(d.id));
    this.all = [...this.teams[0].players, ...this.teams[1].players];
    return subs;
  }
  aiSubs() {
    const tm = this.teams[1]; if (tm.aiSubbed || this.min < 65) return; tm.aiSubbed = true;
    const on = tm.players.slice(1).filter(p => !p.out).sort((a, b) => a.stam - b.stam).slice(0, 2), order = tm.players.map(p => p.d);
    for (const p of on) { const s = tm.bench.filter(d => UF.POS_GROUP[d.pos] === UF.POS_GROUP[p.pos] && !order.includes(d))[0]; if (s) order[p.k] = s; }
    const n = this.applyLineup(1, [...order, ...tm.bench.filter(d => !order.includes(d))], tm.tac); if (n) this.emit('subs', { team: 1, n });
  }
  rating(p) {
    const m = p.ms, won = this.score[p.tm.i] - this.score[1 - p.tm.i], acc = m.pass ? m.ok / m.pass : .7;
    return clamp(6 + m.goals * 1.1 + m.assists * .8 + m.saves * .3 + m.tackles * .14 + (acc - .65) * Math.min(m.pass, 12) * .08 + clamp(won, -3, 3) * .18 - p.yel * .4 - (p.out ? 1.5 : 0) + (p.gk || p.fy < .1 ? (this.score[1 - p.tm.i] ? -.12 * this.score[1 - p.tm.i] : .7) : 0), 3, 10);
  }
}
Match.CELEB = ['celebrate', 'kneel', 'plane', 'flip', 'robot', 'heart', 'calm'];
if (typeof module !== 'undefined') module.exports = { Match, PITCH };
