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
    Save.d.career = { club: { id: 'me', name: o.name, short: o.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X'), kit, alt: { a: '#f2f2ec', b: o.a, pat: 'plain', sho: '#f2f2ec', sock: '#f2f2ec' } }, squad, tac: UF.defaultTactics(), coins: 600, league: 0, season: 1, stadium: 'lane', stadiums: ['lane'], xp: 0, level: 1, points: 0, form: {}, trophies: [], st: { w: 0, d: 0, l: 0, gf: 0, ga: 0, star: 0 } };
    this.newSeason(); Save.put();
  },
  // Saves made before contracts, injuries, form and the cup existed are filled in here.
  fix() {
    const c = this.c; if (!c) return; for (const p of c.squad) { p.con ??= p.star ? 99 : Math.random() < .15 ? 1 : 2 + Math.floor(Math.random() * 2); p.inj ??= 0; p.ban ??= 0; p.form ??= 0; p.ss ??= { g: 0, a: 0, n: 0, r: 0 }; }
    if (!c.cup) this.newCup(); c.st.clean ??= 0; c.cups ??= 0;
  },
  CUP: ['Quarter-final', 'Semi-final', 'Final'], CUPAT: [2, 4, 6],
  newCup() { const c = this.c, pick = (l, i) => { const li = Math.min(4, l), t = UF.leagueTeams(li, c.season); return { li, i, id: t[i].id }; }, r = n => Math.floor(Math.random() * n); c.cup = { r: 0, out: false, won: false, from: c.round, opps: [pick(c.league, r(4)), pick(c.league, 4 + r(3)), pick(c.league + 1, r(5))], res: [] }; while (c.cup.r < 3 && this.CUPAT[c.cup.r] < c.round) c.cup.r++; if (c.cup.r) c.cup.out = true; },
  out: p => p.inj > 0 || p.ban > 0,
  // The squad as it takes the field: unavailable players left out, form added to every stat.
  matchTeam() {
    const c = this.c; let l = c.squad.filter(p => !this.out(p)); if (!l.some(p => p.pos === 'GK')) l.push(c.squad.find(p => p.pos === 'GK')); for (const p of c.squad) if (l.length < 13 && !l.includes(p)) l.push(p);
    return { ...c.club, ovr: 0, squad: l.map(p => { const q = { ...p }; for (const [k] of UF.STATS) q[k] = UF.clamp(q[k] + p.form * 1.5, 15, 99); return q; }) };
  },
  matchTac() { // keep the chosen eleven, replacing anyone unavailable with the best fit
    const c = this.c, t = JSON.parse(JSON.stringify(c.tac)), ids = new Set(this.matchTeam().squad.map(p => p.id)), all = UF.lineup(this.team(), t), xi = all.slice(0, 11), rest = all.slice(11).filter(p => ids.has(p.id)), slots = ['GK', ...UF.FORMATIONS[t.formation].map(s => s[0])], ch = [];
    xi.forEach((p, i) => { if (ids.has(p.id)) return; const b = rest.sort((a, q) => UF.fit(q, slots[i]) - UF.fit(a, slots[i])).shift(); if (b) { xi[i] = b; ch.push([p, b]); } });
    t.order = [...xi, ...rest].map(p => p.id); if (!t.order.includes(t.captain)) t.captain = null; return { tac: t, ch };
  },
  team() { const c = this.c; return { ...c.club, squad: c.squad, ovr: 0 }; },
  star() { return this.c.squad.find(p => p.star); },
  xpNeed: l => 100 + l * 45,
  newSeason() {
    const c = this.c, ts = UF.leagueTeams(c.league, c.season); c.round = 0; c.table = ['me', ...ts.map(t => t.id)].map(id => ({ id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 })); c.results = [];
    const pool = this.OBJ.slice(), o = []; while (o.length < 3) o.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); c.obj = o.map(x => ({ k: x[0], n: 0, done: false }));
    this.fix(); for (const p of c.squad) p.ss = { g: 0, a: 0, n: 0, r: 0 }; c.st.clean = 0; this.newCup(); this.refreshMarket();
  },
  teams() { return UF.leagueTeams(this.c.league, this.c.season); },
  byId(id) { return id === 'me' ? this.team() : this.teams().find(t => t.id === id); },
  fixtures(r) { // circle method
    const ids = ['me', ...this.teams().map(t => t.id)], a = ids.slice(1), rot = a.map((_, i) => a[(i + r) % 7]), l = [ids[0], ...rot], o = [];
    for (let i = 0; i < 4; i++) o.push(r % 2 && !i ? [l[7 - i], l[i]] : [l[i], l[7 - i]]); return o;
  },
  cupDue() { const c = this.c, q = c.cup; return !!q && !q.out && !q.won && this.CUPAT[q.r] === c.round; },
  next() { if (this.cupDue()) { const q = this.c.cup, o = q.opps[q.r]; return { opp: UF.leagueTeams(o.li, this.c.season)[o.i], home: true, cup: this.CUP[q.r] }; } const f = this.fixtures(this.c.round).find(x => x.includes('me')), home = f[0] === 'me'; return { opp: this.byId(home ? f[1] : f[0]), home }; },
  sim(a, b) { const go = l => { let k = 0, p = Math.random(); const e = Math.exp(-l); while (p > e) { p *= Math.random(); k++; } return Math.min(k, 7); }, d = (a - b) / 11; return [go(Math.max(.25, 1.45 + d)), go(Math.max(.25, 1.15 - d))]; },
  add(id, f, a) { const t = this.c.table.find(x => x.id === id); t.p++; t.gf += f; t.ga += a; if (f > a) { t.w++; t.pts += 3; } else if (f === a) { t.d++; t.pts++; } else t.l++; },
  table() { return this.c.table.slice().sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf); },
  ovr(id) { return id === 'me' ? UF.teamRating(this.team(), this.c.tac) : this.teams().find(t => t.id === id).ovr; },
  // Everything that follows any match: form, fitness, bans, season stats and star experience.
  post(res, out, f, a) {
    const c = this.c, by = new Map((res.players || []).map(p => [p.id, p])); let hurt = 0;
    for (const p of c.squad) {
      if (p.inj) p.inj--; if (p.ban) p.ban--; const m = by.get(p.id);
      if (!m) { p.form = Math.round(p.form * .6); continue; }
      p.form = UF.clamp(Math.round(p.form * .5 + (m.rating - 6.6) * 1.5), -3, 3); p.ss.g += m.goals; p.ss.a += m.assists; p.ss.n++; p.ss.r += m.rating;
      if (m.red) { p.ban = 1; out.news.push(`${p.name} is banned for one match`); }
      else if (!hurt && Math.random() < .018 + (100 - m.stam) * .0006) { hurt = 1; p.inj = 1 + Math.floor(Math.random() * (p.star ? 2 : 4)); out.news.push(`${p.name} is injured for ${p.inj} match${p.inj > 1 ? 'es' : ''}`); }
    }
    c.st.gf += f; c.st.ga += a; if (!a) c.st.clean++;
    const sg = res.goals.filter(g => g.id === this.star().id).length; c.st.star += sg;
    const xp = 40 + (f > a ? 35 : f === a ? 15 : 0) + sg * 30 + Math.round((res.starRating || 6) * 3); c.xp += xp; out.xp = xp;
    while (c.xp >= this.xpNeed(c.level)) { c.xp -= this.xpNeed(c.level); c.level++; c.points += 3; out.news.push(`${this.star().name} reached level ${c.level}. 3 skill points to spend`); }
    return sg;
  },
  finishCup(res, won, pens) {
    const c = this.c, q = c.cup, L = UF.LEAGUES[c.league], [f, a] = res.score, out = { lines: [], news: [] }, pay = (t, n) => { n = Math.round(n); c.coins += n; out.lines.push([t, n]); };
    q.res.push({ s: [f, a], pens, won }); pay(won ? this.CUP[q.r] + ' win' : 'Cup match fee', L.win * (won ? [1, 1.5, 3][q.r] : .3)); this.post(res, out, f, a);
    if (!won) q.out = true; else if (++q.r === 3) { q.won = true; c.cups++; c.trophies.push({ name: 'National Cup', season: c.season }); Save.d.tot.cups++; out.news.push('You have won the National Cup!'); }
    out.cup = true; Save.put(); return out;
  },
  renewCost: p => Math.max(40, Math.round(Career.price(p) * .22 / 10) * 10),
  renew(id) { const c = this.c, p = c.squad.find(q => q.id === id), n = this.renewCost(p); if (p.con >= 4) return 'Already on a long contract'; if (c.coins < n) return `You need ${n - c.coins} more coins`; c.coins -= n; p.con = Math.min(4, p.con + 2); Save.put(); return null; },
  scoutCost() { return 120 + this.c.league * 90; },
  scout(g) { const c = this.c, n = this.scoutCost(); if (c.scout) return 'Your scout is already travelling'; if (c.coins < n) return `You need ${n - c.coins} more coins`; c.coins -= n; c.scout = g; Save.put(); return null; },
  report(t, tac) { // what the scouts say about the next opponent
    const l = UF.lineup(t, tac).slice(0, 11), avg = g => { const x = l.filter(p => UF.POS_GROUP[p.pos] === g); return x.reduce((s, p) => s + p.ovr, 0) / x.length; }, G = [['DEF', 'defence'], ['MID', 'midfield'], ['ATT', 'attack']].map(([k, n]) => [n, avg(k)]).sort((a, b) => b[1] - a[1]), back = l.filter(p => /B$/.test(p.pos)).sort((a, b) => a.pac - b.pac)[0], key = l.slice(1).sort((a, b) => b.ovr - a.ovr)[0], gk = l[0];
    const tips = { attack: 'They push up. Through balls behind them will pay.', possession: 'They keep the ball. Press early and cut the lanes.', balanced: 'They are hard to surprise. Stretch them out wide.', counter: 'They wait and break. Do not lose the ball in midfield.', defend: 'They sit deep. Shoot from range and cross early.' };
    return { key, back, gk, best: G[0][0], worst: G[2][0], tip: tips[tac.style] };
  },
  finish(res) { // res: {score:[me,opp], goals:[{id,header,long}], passOk, tackles, rating}
    const c = this.c, [f, a] = res.score, L = UF.LEAGUES[c.league], S = UF.STADIUMS.find(s => s.id === c.stadium), nx = this.next(), out = { lines: [], news: [] };
    for (const [h, w] of this.fixtures(c.round)) { let s; if (h === 'me') s = [f, a]; else if (w === 'me') s = [a, f]; else s = this.sim(this.ovr(h), this.ovr(w)); this.add(h, s[0], s[1]); this.add(w, s[1], s[0]); c.results.push({ r: c.round, h, w, s }); }
    const res3 = f > a ? 'w' : f === a ? 'd' : 'l'; c.st[res3]++;
    const pay = (t, n) => { n = Math.round(n); if (n) { c.coins += n; out.lines.push([t, n]); } };
    pay(f > a ? 'Win bonus' : f === a ? 'Draw bonus' : 'Match fee', f > a ? L.win : f === a ? L.win * .45 : L.win * .2); pay('Goals', f * L.win * .08); if (!a) pay('Clean sheet', L.win * .15); if (nx.home) pay('Ticket sales', L.win * (.15 + S.bonus));
    const sg = this.post(res, out, f, a), inc = { wins: f > a ? 1 : 0, goals: f, clean: a ? 0 : 1, star: sg, head: res.goals.filter(g => g.header).length, long: res.goals.filter(g => g.long).length, pass: res.passOk, tack: res.tackles };
    for (const o of c.obj) { const d = this.OBJ.find(x => x[0] === o.k); if (o.done) continue; o.n = d[4] ? Math.max(o.n, inc[o.k]) : o.n + inc[o.k]; if (o.n >= d[2]) { o.done = true; pay('Objective: ' + d[1], d[3] * (1 + c.league * .5)); } }
    c.round++; this.refreshMarket();
    if (c.round >= 7) out.season = this.endSeason(pay, out);
    Save.put(); return out;
  },
  awards(pos) {
    const c = this.c, by = f => c.squad.slice().sort((a, b) => f(b) - f(a))[0], av = p => p.ss.n > 2 ? p.ss.r / p.ss.n : 0, L = UF.LEAGUES[c.league], r = UF.rng('aw' + c.season + c.league), l = [], T = this.teams(), rival = () => UF.pick(UF.pick(T, r).squad.slice(8, 11), r);
    const add = (t, mine, val, need, rv) => { const ok = need; const w = ok ? mine : rival(); l.push({ t, name: w.name, mine: ok, val: ok ? val : rv }); if (ok) { c.coins += L.win; if (mine.star) c.points += 1; } };
    const g = by(p => p.ss.g), rg = 4 + Math.floor(r() * 4); add('Golden boot', g, g.ss.g + ' goals', g.ss.g >= rg, Math.max(rg, g.ss.g + 1) + ' goals');
    const b = by(av), rr = 7.3 + r() * .7; add('Player of the season', b, av(b).toFixed(1) + ' average', av(b) >= rr, Math.max(rr, av(b) + .1).toFixed(1) + ' average');
    const y = c.squad.filter(p => p.age <= 21).sort((a, q) => av(q) - av(a))[0]; if (y) add('Best young player', y, av(y).toFixed(1) + ' average', av(y) > 6.9, 'Breakthrough season');
    const k = c.squad.filter(p => p.pos === 'GK').sort((a, q) => q.ss.n - a.ss.n)[0]; add('Golden glove', k, c.st.clean + ' clean sheets', c.st.clean >= 3, Math.max(3, c.st.clean + 1) + ' clean sheets');
    if (pos <= 2) l.push({ t: 'Manager of the season', name: c.club.name, mine: true, val: pos === 1 ? 'Champions' : 'Runners-up' });
    c.awards = { season: c.season, league: L.name, list: l, pay: L.win };
  },
  contracts(out) {
    const c = this.c, gone = []; c.squad = c.squad.filter(p => { if (p.star) return true; if (--p.con > 0) return true; gone.push(p.name); return false; }); if (gone.length) out.news.push(`Contracts ended: ${gone.join(', ')} left the club`);
    const need = ['GK', 'GK', 'CB', 'CB', 'LB', 'RB', 'CM', 'CDM', 'CM', 'LW', 'RW', 'ST', 'ST', 'CB', 'CM', 'RW'], up = []; const have = {}; for (const p of c.squad) have[p.pos] = (have[p.pos] || 0) + 1;
    for (const q of need) { if (have[q] > 0) { have[q]--; continue; } if (q !== 'GK' && c.squad.length >= 16) continue; if (q === 'GK' && c.squad.filter(p => p.pos === 'GK').length >= 2) continue; const p = UF.makePlayer(q, Math.max(46, UF.LEAGUES[c.league].ovr - 7)); p.age = 17; p.con = 3; const used = new Set(c.squad.map(x => x.num)); let n = 12; while (used.has(n)) n++; p.num = n; c.squad.push(p); up.push(p.name); }
    if (up.length) out.news.push(`Joined from the academy: ${up.join(', ')}`);
  },
  endSeason(pay, out) {
    const c = this.c, tb = this.table(), pos = tb.findIndex(t => t.id === 'me') + 1, L = UF.LEAGUES[c.league], s = { pos, league: L.name, season: c.season };
    pay('Season prize', L.prize * [1, .65, .45, .3, .22, .16, .12, .08][pos - 1]);
    this.awards(pos); this.contracts(out);
    if (pos === 1) { c.trophies.push({ name: L.name, season: c.season }); Save.d.tot.titles++; s.trophy = L.name; }
    if (pos <= 2 && c.league < 4) { c.league++; s.up = UF.LEAGUES[c.league].name; } else if (pos === 8 && c.league > 0) { c.league--; s.down = UF.LEAGUES[c.league].name; }
    if (pos === 1 && L === UF.LEAGUES[4]) s.super = true;
    c.season++; c.squad.forEach(p => { p.age++; }); this.newSeason(); return s;
  },
  refreshMarket() {
    const c = this.c, L = UF.LEAGUES[c.league], pos = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'LM', 'RM'];
    c.market = Array.from({ length: 9 }, (_, i) => { const p = UF.makePlayer(UF.pick(pos), UF.clamp(Math.round(L.ovr + 1 + Math.random() * (i < 2 ? 13 : 8)), 45, 94)); p.num = 0; return p; });
    if (c.scout) { const g = Object.keys(UF.POS_GROUP).filter(k => UF.POS_GROUP[k] === c.scout && pos.includes(k)); for (let i = 0; i < 4; i++) { const p = UF.makePlayer(UF.pick(g), UF.clamp(L.ovr + 5 + Math.round(Math.random() * 9), 48, 95)); p.num = 0; p.age = Math.min(p.age, 27); p.sc = true; c.market.push(p); } c.scout = null; c.found = true; }
    c.market.sort((a, b) => b.ovr - a.ovr);
  },
  price: p => Math.round(((p.ovr - 38) ** 2 * 1.55 + 60) * (p.age < 22 ? 1.15 : p.age > 30 ? .75 : 1) / 10) * 10,
  buy(id) { const c = this.c, i = c.market.findIndex(p => p.id === id); if (i < 0) return 'Gone'; const p = c.market[i], pr = this.price(p); if (c.coins < pr) return `You need ${pr - c.coins} more coins`; if (c.squad.length >= 25) return 'Squad is full (25). Sell someone first'; c.coins -= pr; c.market.splice(i, 1); const used = new Set(c.squad.map(q => q.num)); let n = 12; while (used.has(n)) n++; p.num = n; Object.assign(p, { con: 3, inj: 0, ban: 0, form: 0, sc: false, ss: { g: 0, a: 0, n: 0, r: 0 } }); c.squad.push(p); Save.put(); return null; },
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
  L: [['first', 'Off the mark', 'Score your first goal'], ['win', 'Three points', 'Win a match'], ['hat', 'Hat-trick hero', 'Score three with one player in a match'], ['curl', 'Bend it', 'Score with a big curve on the shot'], ['head', 'Air mail', 'Score a header'], ['long', 'Thunderbolt', 'Score from over 25 metres'], ['late', 'Never give up', 'Score a goal after the 85th minute'], ['clean', 'Shut out', 'Win without conceding'], ['pens', 'Ice cold', 'Win a penalty shootout'], ['cup', 'Knockout king', 'Win a tournament'], ['promo', 'Going up', 'Earn promotion in career'], ['legend', 'Giant killer', 'Beat a Legendary opponent'], ['super', 'Football superstar', 'Win the Superstar League'], ['ncup', 'National treasure', 'Win the National Cup in career'], ['award', 'Best in the league', 'Win an end-of-season award'], ['story1', 'Turning pro', 'Finish chapter one of the story'], ['story6', 'The legend', 'Finish the superstar story'], ['snow', 'Cold feet', 'Score in the snow']],
  got: [],
  give(k) { if (Save.d.ach[k]) return; Save.d.ach[k] = Date.now(); this.got.push(k); Save.put(); const a = this.L.find(x => x[0] === k); if (typeof UI !== 'undefined') UI.toast('Achievement: ' + a[1]); }
};
