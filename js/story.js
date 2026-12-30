// Superstar story: play the key moments of each match as one player.
const BOOTS = [
  { id: 'old', name: 'Hand-me-downs', cost: 0, s: {} }, { id: 'street', name: 'Street Kings', cost: 400, s: { dri: 4, pac: 2 } }, { id: 'laser', name: 'Laser Strike', cost: 900, s: { sho: 6 } },
  { id: 'wind', name: 'Windrunner', cost: 1600, s: { pac: 7, dri: 3 } }, { id: 'maestro', name: 'Maestro', cost: 2600, s: { pas: 8, dri: 4, sho: 3 } }, { id: 'crown', name: 'Crown Elite', cost: 5200, s: { sho: 8, pac: 6, dri: 6, pas: 5 } }
];
const PERKS = [
  { id: 'curl', name: 'Banana boot', desc: 'Shots can bend much further' }, { id: 'turbo', name: 'Afterburner', desc: 'Skill moves give a longer burst of speed' }, { id: 'magnet', name: 'Velvet touch', desc: 'Reach passes from further away' },
  { id: 'ice', name: 'Ice in the veins', desc: 'Pressure never spoils your aim, and more time for headers' }, { id: 'power', name: 'Hammer foot', desc: 'Shots travel 14% faster' }
];
// Four matches per chapter: [opponent, scene before the match]. The last one must be won.
const CHAPTERS = [
  { name: 'The trial', club: 'park', diff: 0, stad: 'lane', fee: 120, m: [['iron', 'Coach Adler: "I have seen a hundred kids with quick feet. Show me one who can finish."'], ['mist', 'Your sister painted your name on an old shirt. She is in the front row.'], ['celt', 'Coach Adler: "You start again. Do not thank me. Score."'], ['laga', 'A scout with a notebook takes a seat. Win, and Parkside offer you a contract.']] },
  { name: 'First contract', club: 'celt', diff: 0, stad: 'harbour', fee: 200, m: [['park', 'New club, new dressing room. Your old team-mates are first up.'], ['dune', 'Captain Quist: "In this team the ball moves faster than your mouth. Keep up."'], ['saka', 'A bad morning in training. Quist stays late to hit crosses for you.'], ['kron', 'Kronberg have sent their sporting director. This is an audition.']] },
  { name: 'The rival', club: 'kron', diff: 1, stad: 'arena', fee: 320, m: [['sela', 'Viktor Falk of Amstelveld tells the press you are "a highlight clip, not a player".'], ['laga', 'Your agent calls: "Ignore Falk. Let the scoreboard talk."'], ['west', 'The fans have a song for you now. It barely rhymes.'], ['ajar', 'Falk is waiting in the tunnel. "Ready to be found out?" Win this one.']] },
  { name: 'Under pressure', club: 'west', diff: 1, stad: 'storm', fee: 460, m: [['kron', 'The biggest transfer in the club\'s history, and it is you.'], ['ajar', 'Three matches without a goal in training. The papers have noticed.'], ['sela', 'Coach Adler sends a message: "You never needed permission to shoot."'], ['juno', 'Lose and the title is gone. The whole city has stopped to watch.']] },
  { name: 'Big nights', club: 'juno', diff: 2, stad: 'arena', fee: 700, m: [['west', 'Seventy cameras at your presentation. One of them follows you home.'], ['blau', 'Quist, now retired, is in the stands with two grandchildren in your shirt.'], ['real', 'Castellar\'s manager calls you the only player he fears.'], ['port', 'Semi-final under the lights. Port Verano have not lost here in two years.']] },
  { name: 'Superstar', club: 'port', diff: 2, stad: 'crown', fee: 1100, m: [['real', 'You wear the number ten. Children copy your celebration in the park.'], ['blau', 'Falk has signed for Nordhaven. "See you in the final," he writes.'], ['juno', 'Your knee aches. The doctor says rest. You both know you will play.'], ['nord', 'The final. Falk across the halfway line, your sister in the front row. Finish the story.']] }
];
const Story = {
  get s() { return Save.d.story; },
  create(o) { Save.d.story = { name: o.name, skin: o.skin, hair: o.hair, st: { pac: 64, sho: 62, pas: 58, dri: 64, def: 30, phy: 58 }, lv: 1, xp: 0, pts: 2, coins: 100, fans: 40, boots: ['old'], on: 'old', perks: [], ch: 0, m: 0, rec: { p: 0, w: 0, g: 0, a: 0 }, done: false }; Save.put(); },
  need: l => 90 + l * 35,
  hero() { const s = this.s, b = BOOTS.find(x => x.id === s.on), p = { id: 'hero', name: s.name, pos: 'ST', num: 10, age: 18 + s.ch, skin: s.skin, hair: s.hair, hairCol: 0, foot: 'R', wf: Math.min(5, 3 + Math.floor(s.lv / 6)), perks: s.perks, star: true }; for (const [k] of UF.STATS) p[k] = Math.min(99, s.st[k] + (b.s[k] || 0)); p.skill = UF.clamp(Math.round((p.dri - 40) / 11), 2, 5); p.ovr = UF.overall(p); return p; },
  team() { const c = UF.CLUBS.find(x => x.id === CHAPTERS[this.s.ch].club), q = c.squad.slice(); q.forEach((p, i) => { if (p.num === 10) q[i] = { ...p, num: 24 }; }); q[9] = this.hero(); return { ...c, squad: q }; },
  tac() { const t = UF.defaultTactics(); t.order = this.team().squad.map(p => p.id); t.captain = this.team().squad[6].id; return t; },
  cur() { const s = this.s, c = CHAPTERS[s.ch], [o, text] = c.m[s.m]; return { c, text, opp: UF.CLUBS.find(x => x.id === o), big: s.m === 3 }; },
  finish(r) {
    const s = this.s, { c, big } = this.cur(), won = r.sc[0] > r.sc[1], draw = r.sc[0] === r.sc[1], ok = won || (draw && !big), out = { ok, won, draw, big, lines: [] };
    s.rec.p++; if (won) s.rec.w++; s.rec.g += r.goals; s.rec.a += r.assists;
    const pay = Math.round(c.fee * (won ? 1 : draw ? .6 : .3) + r.goals * c.fee * .25 + r.assists * c.fee * .15 + (big && won ? c.fee * 2 : 0)), fans = Math.round((won ? 30 : draw ? 10 : 2) * (s.ch + 1) ** 2 * (1 + r.goals * .5 + r.assists * .25)), xp = 45 + r.goals * 25 + r.assists * 18 + (won ? 25 : 0) + (big && won ? 40 : 0);
    s.coins += pay; s.fans += fans; s.xp += xp; Object.assign(out, { pay, fans, xp, lv: 0 }); while (s.xp >= this.need(s.lv)) { s.xp -= this.need(s.lv); s.lv++; s.pts += 3; out.lv++; }
    if (ok) { if (big) { out.chapter = c.name; if (s.ch === 0) Achieve.give('story1'); if (s.ch === 5) { s.done = true; Achieve.give('story6'); } else { s.ch++; s.m = 0; out.next = CHAPTERS[s.ch]; } } else s.m++; }
    Save.put(); return out;
  }
};
class StoryMatch {
  constructor(info) { this.fin = true; this.i = -1; this.goals = 0; this.assists = 0; this.info = info; this.freeze = 0; this.wait = 0; this.T = 0; }
  init(m, g) {
    this.m = m; this.g = g; const { c, big } = this.info, n = big ? 5 : 4, kinds = ['one', 'edge', 'cross', 'through', 'press', 'free', 'edge', 'one']; if (big) kinds.push('pen');
    this.hero = m.teams[0].players.find(p => p.d.id === 'hero'); this.list = []; while (this.list.length < n) { const k = kinds.splice(Math.floor(Math.random() * kinds.length), 1)[0]; if (!this.list.includes(k)) this.list.push(k); else if (kinds.length < 2) this.list.push(k); }
    this.mins = this.list.map((_, i) => Math.round(8 + i * (78 / n) + Math.random() * 11)); if (big) this.mins[n - 1] = 89;
    const r = Math.random(), a = c.diff; let og = r < .34 - a * .1 ? 0 : r < .84 - a * .12 ? 1 : 2; if (big && !og) og = 1; this.opp = Array.from({ length: og }, () => Math.floor(Math.random() * (n - 1)) + (Math.random() < .3 ? 0 : 1)).map(x => Math.min(n - 1, x)); this.next();
  }
  next() {
    this.i++; const m = this.m; if (this.i >= this.list.length) { m.min = 90; Sound.whistle(3); return this.g.finish({ story: true, sc: m.score.slice(), goals: this.goals, assists: this.assists }); }
    const hit = this.opp.filter(x => x === this.i).length; m.score[1] += hit; m.min = this.mins[this.i]; m.half = m.min > 45 ? 2 : 1; this.setup(this.list[this.i]);
    const T = { one: ['One on one', 'Beat the keeper'], edge: ['Edge of the box', 'Make space and shoot, or slip in a team-mate'], cross: ['Out wide', 'Cross it in and finish the header'], through: ['Your run', 'Draw a pass in behind for yourself'], press: ['Break the press', 'Pass your way through and score'], free: ['Free kick', 'Bend it round the wall'], pen: ['Penalty', 'This is the moment'] }[this.list[this.i]];
    this.freeze = 7; this.g.banner(`${m.min}' ${T[0]}`, (hit ? `${m.teams[1].info.name} have scored. ` : '') + `${m.score[0]}-${m.score[1]}. ${T[1]}`, !hit); if (hit) Sound.groan(); else Sound.crowd(.5); this.g.hint(T[1]);
  }
  setup(k) {
    const m = this.m, [A, B] = m.teams, h = this.hero, r = (a, b) => a + Math.random() * (b - a), s = Math.random() < .5 ? -1 : 1, D = B.players.filter(p => !p.gk && !p.sentOff), F = A.players.filter(p => p !== h && !p.gk), at = (p, x, y) => { p.out = false; p.x = x; p.y = y; p.stam = 100; };
    for (const p of m.all) p.out = true; this.wait = 0; this.T = 0; this.lim = 13; m.offsides = false; m.forceTaker = null; at(B.players[0], 0, HL - 1.2); this.chain = 0;
    if (k === 'one') { const x = s * r(4, 10); at(D[1], x + s * 4, 13); at(D[2], x - s * 5, 15); at(F[9 - 1], -s * 10, 20); m.openPlay(h, x, 20); }
    if (k === 'edge') { const x = s * r(3, 9); at(D[1], x - 3, 37); at(D[2], x + 3.5, 38); at(D[4], x + s * 6, 31); at(F[8], -s * 15, 33); at(F[4], x - s * 9, 23); m.openPlay(h, x, 28); }
    if (k === 'cross') { const w = s < 0 ? F[7] : F[8]; at(h, -s * 3, 39); at(F[4], s * 6, 36); at(D[1], -s * 1, 43); at(D[2], s * 5, 43); at(D[0], s * 17, 43); m.openPlay(w, s * 26, 35); }
    if (k === 'through') { at(h, s * 5, 26); at(D[1], -4, 29); at(D[2], 6, 29.5); at(D[5], s * -3, 17); at(F[7], -20, 24); at(F[8], 20, 24); m.offsides = true; m.openPlay(F[4], -s * 5, 10); h.run = { x: s * 9, deep: true, y: 0, end: m.t + 6 }; }
    if (k === 'press') { at(h, 0, 24); at(F[4], -9, 6); at(F[6], 9, 8); at(F[7], -20, 20); at(F[8], 20, 20); [[-4, 12], [6, 14], [-7, 28], [7, 29], [0, 34]].forEach((q, i) => at(D[i], q[0], q[1])); this.lim = 22; m.openPlay(F[5], 0, 0); }
    if (k === 'free') { at(h, 0, 0); D.slice(0, 4).forEach(p => at(p, 0, 0)); m.forceTaker = h; m.place('freekick', 0, s * r(3, 13), r(27, 33)); }
    if (k === 'pen') { at(h, 0, 0); m.forceTaker = h; m.place('pen', 0, 0, HL - 11); }
    m.all.forEach(p => { p.wx = p.x; p.wy = p.y; });
  }
  event(e) {
    const m = this.m; if (e.type === 'passOk') this.feed = e.from; if (e.type === 'offside' && !this.wait) { m.dead('offside'); return; }
    if (e.type !== 'dead' || this.wait) return;
    if (e.reason === 'goal' && e.team === 0) { this.wait = 3.3; const k = e.info, by = k && k.by; m.phase = 'goal'; m.goalT = 0; m.scoredBy = 0; if (by === this.hero) this.goals++; else if (m.lastPass && m.lastPass.by === this.hero) this.assists++; }
    else { this.wait = 1.7; Sound.groan(); this.g.call({ saved: 'Saved', intercept: 'Chance gone', out: 'Off target', offside: 'Offside', slow: 'Too slow' }[e.reason] || 'Chance gone', 'bad'); }
  }
  tick(dt, sim) {
    if (this.freeze > 0) { this.freeze -= dt; if (this.g.draw || this.g.finger || this.g.keyF) this.freeze = 0; return; }
    if (this.wait) { this.wait -= dt; if (this.wait <= 0) { this.wait = 9; this.g.wipe(() => this.next()); } return; }
    if (this.m.phase === 'play') { this.T += sim; if (this.T > this.lim) this.m.dead('slow'); }
  }
}
