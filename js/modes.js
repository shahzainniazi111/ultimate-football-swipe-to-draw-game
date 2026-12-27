// Controllers for modes that are not a plain 90 minutes: shootout, training drills and challenges.
class Shootout {
  constructor() { this.kicks = [[], []]; this.turn = 0; this.over = false; this.hud = true; }
  init(m, g) { this.m = m; this.g = g; this.i = [0, 0]; this.list = m.teams.map(t => t.players.slice(1).filter(p => !p.out).sort((a, b) => b.d.sho - a.d.sho)); this.next(); }
  next() {
    const m = this.m, t = this.turn % 2, tk = this.list[t][this.i[t]++ % this.list[t].length];
    for (const p of m.all) p.out = !(p === tk || (p.gk && p.tm.i !== t));
    m.forceTaker = tk; m.place('pen', t, 0, m.teams[t].dir * (HL - 11)); this.wait = 0; this.T = 0;
    this.g.hint(t ? 'Swipe to dive when they strike' : 'Draw a line into the goal');
  }
  event(e) {
    if (e.type === 'post') { this.m.dead('post'); return; }
    if (e.type !== 'dead' || this.wait) return;
    const t = this.turn % 2, ok = e.reason === 'goal'; this.kicks[t].push(ok); this.wait = 1.7; this.g.pips(this.kicks);
    this.g.banner(ok ? (t ? 'They score' : 'Scored!') : t ? 'Saved!' : e.reason === 'saved' ? 'Saved' : 'Missed', '', ok === !t);
    if (ok === !t) Sound.roar(.6); else Sound.groan();
    const [a, b] = this.kicks, s = k => k.filter(Boolean).length, n = Math.max(5, Math.max(a.length, b.length)), la = n - a.length, lb = n - b.length;
    if (s(a) > s(b) + lb || s(b) > s(a) + la || (a.length === b.length && a.length >= 5 && s(a) !== s(b))) { this.over = true; this.res = [s(a), s(b)]; }
  }
  tick(dt) {
    if (this.wait) { this.wait -= dt; if (this.wait <= 0) { this.wait = 0; if (this.over) return this.g.finish({ pens: this.res, won: this.res[0] > this.res[1] }); this.turn++; this.g.wipe(() => this.next()); this.wait = 0; } return; }
    if (this.m.phase === 'play') { this.T += dt; if (this.T > 3.2) this.m.dead('slow'); }
  }
}

const DRILLS = {
  shoot: { name: 'Finishing', desc: 'Ten shots. Corner targets are worth three.', balls: 10, marks: [8, 14, 20], icon: 'goal' },
  pass: { name: 'Quick passing', desc: '45 seconds. Find the lit team-mate and avoid the press.', time: 45, marks: [8, 13, 18], icon: 'pass' },
  cross: { name: 'Crossing', desc: 'Eight deliveries from the wing. Headers are worth three.', balls: 8, marks: [5, 9, 14], icon: 'cross' },
  free: { name: 'Free kicks', desc: 'Eight free kicks. Bend it past the wall.', balls: 8, marks: [3, 5, 7], icon: 'wall' }
};
class Drill {
  constructor(k) { this.k = k; this.d = DRILLS[k]; this.score = 0; this.n = 0; this.left = this.d.time || 0; }
  init(m, g) { this.m = m; this.g = g; m.offsides = false; this.next(); }
  next() {
    const m = this.m, [A, B] = m.teams, at = (p, x, y) => { p.out = false; p.x = x; p.y = y; p.fix = null; }, r = (a, b) => a + Math.random() * (b - a);
    for (const p of m.all) { p.out = true; p.fix = null; } this.wait = 0; this.T = 0; this.n++; this.last = null;
    const st = A.players.find(p => p.fy === 1), D = B.players.filter(p => !p.gk);
    if (this.k === 'shoot') {
      at(B.players[0], 0, HL - 1); const x = r(-15, 15), y = r(28, 37); at(st, x, y); if (this.n > 3) at(D[1], x * .6 + r(-2, 2), y + 9); if (this.n > 7) at(D[2], x + r(-4, 4), y + 7);
      m.targets = [[-3.4, .7], [3.4, .7], [-3.3, 2.2], [3.3, 2.2]]; m.openPlay(st, x, y); this.g.hint('Draw into the corners');
    } else if (this.k === 'pass') {
      const f = A.players.slice(5, 11); f.forEach((p, i) => { const a = i / 6 * 6.283 + .3; at(p, Math.cos(a) * 11.5, Math.sin(a) * 12.5 + 2); p.fix = { x: p.x, y: p.y }; });
      [[2, 3], [-3, 1], [0, 6]].slice(0, this.score > 7 ? 3 : 2).forEach((q, i) => at(D[i + 4], q[0], q[1]));
      m.openPlay(f[0], f[0].x, f[0].y); this.light(f[0]); this.g.hint('Pass to the lit player');
    } else if (this.k === 'cross') {
      const s = Math.random() < .5 ? -1 : 1, w = A.players.find(p => p.pos === (s < 0 ? 'LW' : 'RW')) || A.players[8]; at(w, s * 26, 36); at(B.players[0], 0, HL - 1);
      A.players.filter(p => p !== w && !p.gk).slice(-4).forEach((p, i) => at(p, [-6, 5, 0, 11][i] * -s, [38, 39, 33, 34][i])); [[-3, 44], [4, 45], [s * 17, 43]].forEach((q, i) => at(D[i + 1], q[0], q[1])); m.openPlay(w, s * 26, 36); this.g.hint('Curl it onto a head, then draw at goal');
    } else {
      const x = r(-15, 15), y = r(25, 34); at(st, 0, 0); at(B.players[0], 0, 0); D.slice(0, 4).forEach(p => at(p, 0, 0)); m.forceTaker = st; m.place('freekick', 0, x, y); this.g.hint('Curve your line round the wall');
    }
    this.g.drillHud(this);
  }
  light(from) { const o = this.m.teams[0].players.filter(p => !p.out && p !== from); this.lit = UF.pick(o); }
  event(e) {
    const m = this.m;
    if (this.k === 'pass') {
      if (e.type === 'receive' && e.same && e.p.tm.i === 0) { const hit = e.p === this.lit; if (hit) { this.score += e.k && e.k.label === 'Lofted pass' ? 1 : 1; Sound.ui('coin'); this.g.float('+1', e.p); } this.light(e.p); this.g.drillHud(this); }
      if (e.type === 'dead' && !this.wait) { this.wait = .8; this.g.call('Lost it'); } return;
    }
    if (e.type === 'kick') this.last = e.info;
    if (e.type === 'receive' && this.k === 'shoot' && e.p.tm.i === 0 && e.k) return;
    if (e.type === 'dead' && !this.wait) {
      this.wait = 1.5; if (e.reason === 'goal' && e.team === 0) { let p = this.k === 'cross' ? (e.info?.header ? 3 : 2) : 1; if (this.k === 'shoot' && m.targets.some(t => Math.hypot(m.ball.x - t[0], m.ball.z - t[1]) < .95)) p = 3; this.score += p; Sound.roar(.4); this.g.banner('+' + p, p === 3 ? (this.k === 'cross' ? 'Header!' : 'Target hit') : 'Goal', true); }
      else this.g.call(e.reason === 'saved' ? 'Saved' : e.reason === 'intercept' ? 'Cut out' : 'Missed');
      this.g.drillHud(this);
    }
  }
  tick(dt, sim) {
    const m = this.m;
    if (this.k === 'pass') { this.left -= sim; this.g.drillHud(this); if (this.left <= 0) return this.g.finish({ drill: this.k, score: this.score }); }
    if (this.wait) { this.wait -= dt; if (this.wait <= 0) { this.wait = 0; if (this.d.balls && this.n >= this.d.balls) return this.g.finish({ drill: this.k, score: this.score }); this.g.wipe(() => this.next()); } return; }
    if (this.k !== 'pass' && m.phase === 'play') { this.T += sim; if (this.T > 11) m.dead('slow'); }
  }
}

// Challenges. now = instant win test, end = test at full time.
const G0 = m => m.score[0], G1 = m => m.score[1];
const CHALLENGES = [
  { id: 'late', name: 'Last-minute winner', desc: '1-1 in the 88th minute. Find a goal before the whistle.', me: 'west', opp: 'mist', diff: 0, min: 87, score: [1, 1], start: [0, 8], now: m => G0(m) > 1, pay: 250 },
  { id: 'fk', name: 'Free-kick hero', desc: 'Three tries from 22 metres. Score one.', me: 'port', opp: 'laga', diff: 1, tries: 3, set: ['freekick', 6, 31], pay: 250 },
  { id: 'head', name: 'Heads up', desc: 'Score a header before full time.', me: 'kron', opp: 'park', diff: 0, min: 60, score: [0, 0], corner: true, now: (m, s) => s.header, pay: 300 },
  { id: 'long', name: 'From distance', desc: 'Score from outside the penalty area.', me: 'sela', opp: 'celt', diff: 1, min: 65, score: [0, 0], start: [0, 14], now: (m, s) => s.long, pay: 300 },
  { id: 'back', name: 'The comeback', desc: 'Two goals down with 30 minutes left. Do not lose.', me: 'juno', opp: 'iron', diff: 1, min: 60, score: [0, 2], start: [0, 0], now: m => G0(m) >= G1(m) + 1, end: m => G0(m) >= G1(m), pay: 450 },
  { id: 'ten', name: 'Ten men standing', desc: 'A goal up and a player down. Hold on.', me: 'blau', opp: 'dune', diff: 1, min: 75, score: [1, 0], start: [0, -10], red: 1, end: m => G0(m) > G1(m), pay: 400 },
  { id: 'curl', name: 'Bend it', desc: 'Score with a shot that curves at least 1.5 metres.', me: 'real', opp: 'saka', diff: 1, min: 60, score: [0, 0], start: [8, 20], now: (m, s) => s.curl, pay: 350 },
  { id: 'tiki', name: 'Tiki-taka', desc: 'Complete eight passes in a row, then score in the same move.', me: 'blau', opp: 'laga', diff: 0, min: 45, score: [0, 0], start: [0, 0], now: (m, s) => s.tiki, pay: 450 },
  { id: 'hat', name: 'Hat-trick', desc: 'Score three times in one half.', me: 'nord', opp: 'park', diff: 0, min: 45, score: [0, 0], start: [0, 0], now: m => G0(m) >= 3, pay: 500 },
  { id: 'spot', name: 'Nerves of steel', desc: 'Bury two penalties from three against a top keeper.', me: 'ajar', opp: 'port', diff: 3, tries: 3, need: 2, set: ['pen', 0, 41.5], pay: 350 },
  { id: 'giant', name: 'Giant killers', desc: 'Parkside against the best club here. Win from 0-0 with 25 minutes left.', me: 'park', opp: 'port', diff: 2, min: 65, score: [0, 0], start: [0, 0], end: m => G0(m) > G1(m), pay: 700 },
  { id: 'legend', name: 'Legend status', desc: 'Beat Nordhaven on Legendary. Final 30 minutes.', me: 'port', opp: 'nord', diff: 3, min: 60, score: [0, 0], start: [0, 0], end: m => G0(m) > G1(m), pay: 1000 }
];
class Challenge {
  constructor(c) { this.c = c; this.s = { streak: 0 }; this.try = 0; this.hits = 0; }
  init(m, g) {
    this.m = m; this.g = g; const c = this.c; this.min0 = c.min || 0;
    if (c.tries) { this.next(); return; }
    m.start(0); if (c.red) { const p = m.teams[0].players[6]; p.out = true; p.sentOff = true; }
    if (c.corner) m.place('corner', 0, HW - .3, HL - .3);
    else { m.place('kickoff', 0, 0, 0); if (c.start[1] || c.start[0]) { m.ball.x = c.start[0]; m.ball.y = c.start[1]; for (const p of m.all) if (!p.out && !p.gk) { const s = m.shape(p, p.tm.i === 0); p.x = s.x; p.y = s.y; } const p = m.teams[0].players.filter(q => !q.out && !q.gk).sort((a, b) => dist(a, m.ball) - dist(b, m.ball))[0]; m.openPlay(p, c.start[0], c.start[1]); } }
    g.hint(c.desc);
  }
  next() { const c = this.c, m = this.m; this.try++; this.wait = 0; this.T = 0; for (const p of m.all) p.out = c.set[0] === 'pen' ? !((p.tm.i && p.gk) || (!p.tm.i && p.fy === 1)) : p.tm.i ? !(p.k < 6) : !(p.k > 6); m.place(c.set[0], 0, c.set[1] * (this.try % 2 ? 1 : -1), c.set[2]); this.g.hint(`Try ${this.try} of ${c.tries}`); }
  event(e) {
    const c = this.c, s = this.s, m = this.m;
    if (c.tries) { if (e.type === 'dead' && !this.wait) { if (e.reason === 'goal') { this.hits++; Sound.roar(.6); this.g.banner('Goal!', '', true); } else this.g.call(e.reason === 'saved' ? 'Saved' : 'No goal'); this.wait = 1.6; } return; }
    if (e.type === 'passOk' && e.from.tm.i === 0) { s.streak++; if (c.id === 'tiki') this.g.call(s.streak < 8 ? `${s.streak} of 8 passes` : 'Now score!'); }
    if ((e.type === 'receive' && e.p.tm.i === 1) || e.type === 'tackle' || e.type === 'setpiece') s.streak = 0;
    if (e.type === 'goal' && e.team === 0 && !e.own) { const k = e.info; if (k) { if (k.header) s.header = true; if (k.dist > 17.5 && (k.from.y < HL - BD || Math.abs(k.from.x) > BW)) s.long = true; if (k.curve >= 1.5) s.curl = true; } if (s.streak >= 8) s.tiki = true; }
    if (e.type === 'goal') { s.streak = 0; if (!this.done && c.now && c.now(m, s)) { this.done = true; this.fin = 2.6; } }
    if (e.type === 'full' && !this.done) { this.done = true; const ok = c.end ? c.end(m, s) : false; this.result(ok); }
  }
  result(ok) { const c = this.c, m = this.m; let st = 0; if (ok) { if (c.tries) st = c.need ? (this.try === c.need ? 3 : 2) : 4 - this.try; else if (c.end && !(c.now && c.now(m, this.s))) st = UF.clamp(m.score[0] - m.score[1] + 1, 1, 3); else { const f = (m.min - this.min0) / (90 - this.min0 || 1); st = f < .4 ? 3 : f < .75 ? 2 : 1; } } this.g.finish({ challenge: c, ok, stars: st }); }
  tick(dt, sim) {
    const c = this.c;
    if (this.fin) { this.fin -= dt; if (this.fin <= 0) { this.fin = 0; this.result(true); } return; }
    if (!c.tries) return;
    if (this.wait) { this.wait -= dt; if (this.wait <= 0) { this.wait = 0; const need = c.need || 1; if (this.hits >= need) this.result(true); else if (this.try >= c.tries || need - this.hits > c.tries - this.try) this.result(false); else this.g.wipe(() => this.next()); } return; }
    if (this.m.phase === 'play') { this.T += sim; if (this.T > 4) this.m.dead('slow'); }
  }
}
