// Career and tournament progression. Pure logic on the save object; no DOM.
const Career = {
  get c() { return Save.d.career; },
  OBJ: [
    ['wins', 'Win 4 league matches', 4, 500], ['goals', 'Score 10 league goals', 10, 450], ['clean', 'Keep 2 clean sheets', 2, 400], ['star', 'Score 4 goals with your star', 4, 550],
    ['head', 'Score a header', 1, 300], ['long', 'Score from outside the box', 1, 350], ['pass', 'Complete 15 passes in one match', 15, 300, 'max'], ['tack', 'Win 12 tackles', 12, 350]
  ],
  create(o) {
    const kit = { a: o.a, b: o.b, pat: o.pat, sho: o.b, sock: o.a }, squad = UF.makeSquad('career' + Date.now(), 53);
    const star = squad.find(p => p.pos === o.pos) || squad[9];
    Object.assign(star, UF.makePlayer(o.pos, 61), { id: star.id, num: 10, name: o.star, star: true, skill: 3, wf: 3, age: 18, skin: o.skin, hair: o.hair });
    squad.forEach(p => { if (p !== star && p.num === 10) p.num = 16; });
    Save.d.career = { club: { id: 'me', name: o.name, short: o.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X'), kit, alt: { a: '#f2f2ec', b: o.a, pat: 'plain', sho: '#f2f2ec', sock: '#f2f2ec' } }, squad, tac: UF.defaultTactics(), coins: 600, league: 0, season: 1, stadium: 'lane', stadiums: ['lane'], xp: 0, level: 1, points: 0, trophies: [], st: { w: 0, d: 0, l: 0, gf: 0, ga: 0, star: 0 } };
    this.newSeason(); Save.put();
  },
  team() { const c = this.c; return { ...c.club, squad: c.squad, ovr: 0 }; },
  star() { return this.c.squad.find(p => p.star); },
  xpNeed: l => 100 + l * 45,
  newSeason() {
    const c = this.c, ts = UF.leagueTeams(c.league, c.season); c.round = 0; c.table = ['me', ...ts.map(t => t.id)].map(id => ({ id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 })); c.results = [];
    const pool = this.OBJ.slice(), o = []; while (o.length < 3) o.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); c.obj = o.map(x => ({ k: x[0], n: 0, done: false }));
    this.refreshMarket();
  },
  teams() { return UF.leagueTeams(this.c.league, this.c.season); },
  byId(id) { return id === 'me' ? this.team() : this.teams().find(t => t.id === id); },
  fixtures(r) { // circle method
    const ids = ['me', ...this.teams().map(t => t.id)], a = ids.slice(1), rot = a.map((_, i) => a[(i + r) % 7]), l = [ids[0], ...rot], o = [];
    for (let i = 0; i < 4; i++) o.push(r % 2 && !i ? [l[7 - i], l[i]] : [l[i], l[7 - i]]); return o;
  },
  next() { const f = this.fixtures(this.c.round).find(x => x.includes('me')), home = f[0] === 'me'; return { opp: this.byId(home ? f[1] : f[0]), home }; },
  sim(a, b) { const go = l => { let k = 0, p = Math.random(); const e = Math.exp(-l); while (p > e) { p *= Math.random(); k++; } return Math.min(k, 7); }, d = (a - b) / 11; return [go(Math.max(.25, 1.45 + d)), go(Math.max(.25, 1.15 - d))]; },
  add(id, f, a) { const t = this.c.table.find(x => x.id === id); t.p++; t.gf += f; t.ga += a; if (f > a) { t.w++; t.pts += 3; } else if (f === a) { t.d++; t.pts++; } else t.l++; },
  table() { return this.c.table.slice().sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf); },
  ovr(id) { return id === 'me' ? UF.teamRating(this.team(), this.c.tac) : this.teams().find(t => t.id === id).ovr; },
  finish(res) { // res: {score:[me,opp], goals:[{id,header,long}], passOk, tackles, rating}
    const c = this.c, [f, a] = res.score, L = UF.LEAGUES[c.league], S = UF.STADIUMS.find(s => s.id === c.stadium), nx = this.next(), out = { lines: [], news: [] };
    for (const [h, w] of this.fixtures(c.round)) { let s; if (h === 'me') s = [f, a]; else if (w === 'me') s = [a, f]; else s = this.sim(this.ovr(h), this.ovr(w)); this.add(h, s[0], s[1]); this.add(w, s[1], s[0]); c.results.push({ r: c.round, h, w, s }); }
    const res3 = f > a ? 'w' : f === a ? 'd' : 'l'; c.st[res3]++; c.st.gf += f; c.st.ga += a;
    const pay = (t, n) => { n = Math.round(n); if (n) { c.coins += n; out.lines.push([t, n]); } };
    pay(f > a ? 'Win bonus' : f === a ? 'Draw bonus' : 'Match fee', f > a ? L.win : f === a ? L.win * .45 : L.win * .2); pay('Goals', f * L.win * .08); if (!a) pay('Clean sheet', L.win * .15); if (nx.home) pay('Ticket sales', L.win * (.15 + S.bonus));
    const sg = res.goals.filter(g => g.id === this.star().id).length; c.st.star += sg;
    const xp = 40 + (f > a ? 35 : f === a ? 15 : 0) + sg * 30 + Math.round((res.starRating || 6) * 3); c.xp += xp; out.xp = xp;
    while (c.xp >= this.xpNeed(c.level)) { c.xp -= this.xpNeed(c.level); c.level++; c.points += 3; out.news.push(`${this.star().name} reached level ${c.level}. 3 skill points to spend`); }
    const inc = { wins: f > a ? 1 : 0, goals: f, clean: a ? 0 : 1, star: sg, head: res.goals.filter(g => g.header).length, long: res.goals.filter(g => g.long).length, pass: res.passOk, tack: res.tackles };
    for (const o of c.obj) { const d = this.OBJ.find(x => x[0] === o.k); if (o.done) continue; o.n = d[4] ? Math.max(o.n, inc[o.k]) : o.n + inc[o.k]; if (o.n >= d[2]) { o.done = true; pay('Objective: ' + d[1], d[3] * (1 + c.league * .5)); } }
    c.round++; this.refreshMarket();
    if (c.round >= 7) out.season = this.endSeason(pay);
    Save.put(); return out;
  },
  endSeason(pay) {
    const c = this.c, tb = this.table(), pos = tb.findIndex(t => t.id === 'me') + 1, L = UF.LEAGUES[c.league], s = { pos, league: L.name, season: c.season };
    pay('Season prize', L.prize * [1, .65, .45, .3, .22, .16, .12, .08][pos - 1]);
    if (pos === 1) { c.trophies.push({ name: L.name, season: c.season }); Save.d.tot.titles++; s.trophy = L.name; }
    if (pos <= 2 && c.league < 4) { c.league++; s.up = UF.LEAGUES[c.league].name; } else if (pos === 8 && c.league > 0) { c.league--; s.down = UF.LEAGUES[c.league].name; }
    if (pos === 1 && L === UF.LEAGUES[4]) s.super = true;
    c.season++; c.squad.forEach(p => { p.age++; }); this.newSeason(); return s;
  },
  refreshMarket() {
    const c = this.c, L = UF.LEAGUES[c.league], pos = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'LM', 'RM'];
    c.market = Array.from({ length: 9 }, (_, i) => { const p = UF.makePlayer(UF.pick(pos), UF.clamp(Math.round(L.ovr + 1 + Math.random() * (i < 2 ? 13 : 8)), 45, 94)); p.num = 0; return p; }).sort((a, b) => b.ovr - a.ovr);
  },
  price: p => Math.round(((p.ovr - 38) ** 2 * 1.55 + 60) * (p.age < 22 ? 1.15 : p.age > 30 ? .75 : 1) / 10) * 10,
  buy(id) { const c = this.c, i = c.market.findIndex(p => p.id === id); if (i < 0) return 'Gone'; const p = c.market[i], pr = this.price(p); if (c.coins < pr) return `You need ${pr - c.coins} more coins`; if (c.squad.length >= 25) return 'Squad is full (25). Sell someone first'; c.coins -= pr; c.market.splice(i, 1); const used = new Set(c.squad.map(q => q.num)); let n = 12; while (used.has(n)) n++; p.num = n; c.squad.push(p); Save.put(); return null; },
  sell(id) { const c = this.c, p = c.squad.find(q => q.id === id); if (!p || p.star) return 'Your star is not for sale'; if (c.squad.length <= 14) return 'You need at least 14 players'; if (p.pos === 'GK' && c.squad.filter(q => q.pos === 'GK').length < 2) return 'You need a goalkeeper'; c.coins += Math.round(this.price(p) * .45); c.squad = c.squad.filter(q => q !== p); c.tac.order = (c.tac.order || []).filter(x => x !== id); if (c.tac.captain === id) c.tac.captain = null; Save.put(); return null; },
  trainCost: p => Math.round((60 + (p.ovr - 35) ** 2 * .22) / 5) * 5,
  train(id, k) { const c = this.c, p = c.squad.find(q => q.id === id), free = p.star && c.points > 0, cost = this.trainCost(p); if (p[k] >= 97) return 'Already at the maximum'; if (!free && c.coins < cost) return `You need ${cost - c.coins} more coins`; if (free) c.points--; else c.coins -= cost; p[k] = Math.min(97, p[k] + (free ? 3 : 2)); p.ovr = UF.overall(p); if (k === 'dri') p.skill = Math.max(p.skill, Math.min(5, Math.round((p.dri - 40) / 11))); Save.put(); return null; },
  buyStadium(id) { const c = this.c, s = UF.STADIUMS.find(x => x.id === id); if (c.stadiums.includes(id)) { c.stadium = id; Save.put(); return null; } if (c.league < s.league) return `Reach the ${UF.LEAGUES[s.league].name} first`; if (c.coins < s.cost) return `You need ${s.cost - c.coins} more coins`; c.coins -= s.cost; c.stadiums.push(id); c.stadium = id; Save.put(); return null; }
};

const Cup = {
  get c() { return Save.d.cup; },
  ROUNDS: ['Round of 16', 'Quarter-final', 'Semi-final', 'Final'],
  start(me) { const ids = UF.CLUBS.map(c => c.id).sort(() => Math.random() - .5); Save.d.cup = { me, rounds: [ids], scores: [], out: false, won: false, r: 0 }; Save.put(); },
  pairs(r) { const l = this.c.rounds[r], o = []; for (let i = 0; i < l.length; i += 2) o.push([l[i], l[i + 1]]); return o; },
  opp() { const p = this.pairs(this.c.r).find(x => x.includes(this.c.me)); return p[0] === this.c.me ? p[1] : p[0]; },
  finish(won, score, pens) {
    const c = this.c, next = [], sc = [];
    for (const [a, b] of this.pairs(c.r)) { let s, w, p = null; if (a === c.me || b === c.me) { s = a === c.me ? score : [score[1], score[0]]; p = pens && (a === c.me ? pens : [pens[1], pens[0]]); w = won ? c.me : a === c.me ? b : a; } else { const A = UF.CLUBS.find(x => x.id === a).ovr, B = UF.CLUBS.find(x => x.id === b).ovr; s = Career.sim(A, B); w = s[0] > s[1] ? a : s[1] > s[0] ? b : (p = Math.random() < .5 ? [5, 4] : [3, 4], p[0] > p[1] ? a : b); } sc.push({ s, p }); next.push(w); }
    c.scores[c.r] = sc; c.rounds.push(next); c.r++; if (!won) c.out = true; else if (c.r === 4) { c.won = true; Save.d.tot.cups++; } Save.put();
  }
};
const Achieve = {
  L: [['first', 'Off the mark', 'Score your first goal'], ['win', 'Three points', 'Win a match'], ['hat', 'Hat-trick hero', 'Score three with one player in a match'], ['curl', 'Bend it', 'Score with a big curve on the shot'], ['head', 'Air mail', 'Score a header'], ['long', 'Thunderbolt', 'Score from over 25 metres'], ['late', 'Never give up', 'Score a goal after the 85th minute'], ['clean', 'Shut out', 'Win without conceding'], ['pens', 'Ice cold', 'Win a penalty shootout'], ['cup', 'Knockout king', 'Win a tournament'], ['promo', 'Going up', 'Earn promotion in career'], ['legend', 'Giant killer', 'Beat a Legendary opponent'], ['super', 'Football superstar', 'Win the Superstar League']],
  got: [],
  give(k) { if (Save.d.ach[k]) return; Save.d.ach[k] = Date.now(); this.got.push(k); Save.put(); const a = this.L.find(x => x[0] === k); if (typeof UI !== 'undefined') UI.toast('Achievement: ' + a[1]); }
};
