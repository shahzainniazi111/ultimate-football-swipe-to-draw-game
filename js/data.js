// Static data and generators: clubs, players, formations, stadiums.
const UF = {};

UF.rng = function (seed) {
  let s = 0;
  for (const c of String(seed)) s = (Math.imul(s, 31) + c.charCodeAt(0)) >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
UF.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
UF.lerp = (a, b, t) => a + (b - a) * t;
UF.pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];

UF.FIRST = 'Leo,Mateo,Idris,Kofi,Jonas,Emil,Rafa,Tariq,Yuto,Min-jun,Luca,Enzo,Owen,Callum,Bruno,Nico,Samir,Hugo,Viktor,Pavel,Andre,Diego,Tomas,Isak,Amadou,Cheikh,Felix,Marek,Danilo,Theo,Omar,Zain,Rayan,Jamal,Aaron,Ivan,Stefan,Kenji,Santi,Joel,Milan,Oskar,Dele,Ruben,Elias,Malik,Noah,Anton,Gael,Femi'.split(',');
UF.LAST = 'Moreau,Okoro,Lindqvist,Ferreira,Tanaka,Novak,Adeyemi,Castell,Brandt,Haddad,Rossi,Kowal,Mensah,Duarte,Petrov,Sato,Larsen,Vega,Osei,Marin,Khan,Dumont,Keller,Bianco,Traore,Hughes,Santos,Ilic,Park,Diallo,Romero,Berg,Farouk,Costa,Weiss,Barrow,Nakata,Quist,Molina,Arslan,Doyle,Fofana,Rivas,Horvat,Aziz,Sorel,Mbeki,Lund,Pinto,Carrick,Sterlin,Vidal,Roche,Amari,Tello,Winter,Cissoko,Jansen,Falk,Bello'.split(',');

UF.POS_GROUP = { GK: 'GK', LB: 'DEF', CB: 'DEF', RB: 'DEF', LWB: 'MID', RWB: 'MID', CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', LW: 'ATT', RW: 'ATT', ST: 'ATT' };
UF.STATS = [['pac', 'Pace'], ['sho', 'Shooting'], ['pas', 'Passing'], ['dri', 'Dribbling'], ['def', 'Defending'], ['phy', 'Physical']];
// How far each stat sits from the overall, per position.
const BIAS = {
  GK: [-22, -40, -12, -24, 4, 4], CB: [-8, -26, -8, -12, 6, 7], LB: [6, -16, 1, 1, 2, -1], RB: [6, -16, 1, 1, 2, -1],
  LWB: [7, -12, 2, 3, 0, 0], RWB: [7, -12, 2, 3, 0, 0], CDM: [-6, -10, 3, -1, 5, 6], CM: [-2, -3, 6, 3, -4, 0],
  CAM: [1, 2, 6, 7, -22, -8], LM: [6, -2, 3, 5, -14, -5], RM: [6, -2, 3, 5, -14, -5],
  LW: [9, 1, 0, 8, -32, -9], RW: [9, 1, 0, 8, -32, -9], ST: [3, 8, -6, 3, -36, 3]
};
const WEIGHT = {
  GK: [.02, 0, .04, .02, .72, .2], CB: [.08, .01, .08, .05, .5, .28], CDM: [.05, .04, .25, .13, .33, .2], CM: [.08, .13, .36, .22, .11, .1],
  CAM: [.12, .22, .3, .32, .01, .03], ST: [.18, .46, .08, .17, .01, .1], W: [.27, .22, .16, .32, .01, .02], FB: [.22, .02, .16, .15, .34, .11], WM: [.22, .13, .23, .27, .08, .07]
};
const wkey = { LB: 'FB', RB: 'FB', LWB: 'FB', RWB: 'FB', LM: 'WM', RM: 'WM', LW: 'W', RW: 'W' };
UF.overall = function (p) {
  const w = WEIGHT[wkey[p.pos] || p.pos];
  let s = 0;
  UF.STATS.forEach(([k], i) => { s += p[k] * w[i]; });
  return Math.round(UF.clamp(s, 20, 99));
};
let pid = 0;
UF.makePlayer = function (pos, ovr, r = Math.random, id) {
  const p = { id: id || 'p' + Date.now().toString(36) + (pid++).toString(36) + Math.floor(Math.random() * 1e6).toString(36), pos };
  p.name = UF.pick(UF.FIRST, r) + ' ' + UF.pick(UF.LAST, r);
  UF.STATS.forEach(([k], i) => { p[k] = Math.round(UF.clamp(ovr + BIAS[pos][i] + (r() - .5) * 10, 18, 98)); });
  const diff = ovr - UF.overall(p);
  UF.STATS.forEach(([k]) => { p[k] = Math.round(UF.clamp(p[k] + diff, 18, 99)); });
  p.ovr = UF.overall(p);
  p.wf = 1 + Math.floor(r() * 4.99);
  p.skill = Math.round(UF.clamp((p.dri - 40) / 11 + (r() - .5), 1, 5));
  p.foot = r() < (/^L/.test(pos) ? .8 : .22) ? 'L' : 'R';
  p.age = 17 + Math.floor(r() * 17);
  p.skin = Math.floor(r() * 5); p.hair = Math.floor(r() * 4); p.hairCol = Math.floor(r() * 5);
  return p;
};
UF.SKINS = ['#f2c9a5', '#dba377', '#b97a4e', '#8a5433', '#5c3723'];
UF.HAIRS = ['#1b1512', '#3a2417', '#6d4522', '#c99a4b', '#a8431e'];

UF.FORMATIONS = {
  '4-3-3': [['LB', -.85, .08], ['CB', -.3, 0], ['CB', .3, 0], ['RB', .85, .08], ['CM', -.46, .47], ['CDM', 0, .3], ['CM', .46, .47], ['LW', -.8, .86], ['ST', 0, 1], ['RW', .8, .86]],
  '4-4-2': [['LB', -.85, .08], ['CB', -.3, 0], ['CB', .3, 0], ['RB', .85, .08], ['LM', -.82, .52], ['CM', -.26, .4], ['CM', .26, .4], ['RM', .82, .52], ['ST', -.25, .96], ['ST', .25, 1]],
  '4-2-3-1': [['LB', -.85, .08], ['CB', -.3, 0], ['CB', .3, 0], ['RB', .85, .08], ['CDM', -.28, .3], ['CDM', .28, .3], ['LW', -.8, .72], ['CAM', 0, .66], ['RW', .8, .72], ['ST', 0, 1]],
  '3-5-2': [['CB', -.52, .02], ['CB', 0, 0], ['CB', .52, .02], ['LWB', -.92, .42], ['CM', -.4, .46], ['CDM', 0, .3], ['CM', .4, .46], ['RWB', .92, .42], ['ST', -.25, .97], ['ST', .25, 1]]
};
UF.STYLES = {
  attack: { name: 'All-out attack', line: 7, front: 5, press: 1.25, desc: 'High line, more runners in the box' },
  possession: { name: 'Possession', line: 3, front: 0, press: 1.1, desc: 'Close support, patient passing' },
  balanced: { name: 'Balanced', line: 0, front: 0, press: 1, desc: 'Solid at both ends' },
  counter: { name: 'Counter-attack', line: -5, front: 5, press: .8, desc: 'Sit in, then break fast' },
  defend: { name: 'Park the bus', line: -9, front: -7, press: .75, desc: 'Deep block, few risks' }
};
UF.defaultTactics = () => ({ formation: '4-3-3', style: 'balanced', order: null, captain: null });

// Fit score of a player in a slot.
UF.fit = function (p, slot) {
  if (p.pos === slot) return p.ovr;
  if (p.pos === 'GK' || slot === 'GK') return p.ovr - 45;
  const near = [['LB', 'LWB'], ['RB', 'RWB'], ['LW', 'LM', 'LWB'], ['RW', 'RM', 'RWB'], ['CDM', 'CM'], ['CM', 'CAM'], ['LW', 'RW'], ['LB', 'RB'], ['LM', 'RM'], ['CAM', 'ST'], ['CB', 'CDM']];
  if (near.some(g => g.includes(p.pos) && g.includes(slot))) return p.ovr - 3;
  return p.ovr - (UF.POS_GROUP[p.pos] === UF.POS_GROUP[slot] ? 6 : 13);
};
UF.autoPick = function (squad, formation) {
  const slots = ['GK', ...UF.FORMATIONS[formation].map(s => s[0])];
  const left = squad.slice(), out = [];
  for (const s of slots) {
    left.sort((a, b) => UF.fit(b, s) - UF.fit(a, s));
    out.push(left.shift());
  }
  left.sort((a, b) => b.ovr - a.ovr);
  // Keep a goalkeeper on the bench if there is one.
  const g = left.findIndex(p => p.pos === 'GK');
  if (g > 6) left.splice(0, 0, left.splice(g, 1)[0]);
  return [...out, ...left].map(p => p.id);
};
// Ordered squad: first 11 in slot order (GK first), then the bench.
UF.lineup = function (team, tac) {
  const by = new Map(team.squad.map(p => [p.id, p]));
  let order = (tac.order || []).filter(id => by.has(id));
  if (order.length < 11) order = UF.autoPick(team.squad, tac.formation);
  for (const p of team.squad) if (!order.includes(p.id)) order.push(p.id);
  tac.order = order;
  if (!tac.captain || !by.has(tac.captain)) tac.captain = order.slice(0, 11).map(i => by.get(i)).sort((a, b) => b.ovr + b.age - a.ovr - a.age)[0].id;
  return order.map(id => by.get(id));
};
UF.teamRating = function (team, tac) {
  const l = UF.lineup(team, tac || UF.defaultTactics()).slice(0, 11);
  return Math.round(l.reduce((s, p) => s + p.ovr, 0) / 11);
};

UF.SQUAD_SHAPE = ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CDM', 'CM', 'LW', 'ST', 'RW', 'GK', 'CB', 'LM', 'CAM', 'ST', 'RB', 'CM'];
UF.makeSquad = function (key, ovr) {
  const r = UF.rng(key), nums = [1, 3, 4, 5, 2, 8, 6, 10, 11, 9, 7, 13, 15, 17, 20, 19, 22, 14];
  return UF.SQUAD_SHAPE.map((pos, i) => {
    const p = UF.makePlayer(pos, UF.clamp(ovr + (r() - .5) * 7 - (i > 10 ? 4 : 0) + (i === 9 || i === 7 ? 2 : 0), 30, 95), r, key + '-' + i);
    p.num = nums[i];
    return p;
  });
};
const T = (id, name, short, ovr, a, b, pat, alt) => ({ id, name, short, ovr, kit: { a, b, pat, sho: b, sock: a }, alt: { a: alt[0], b: alt[1], pat: 'plain', sho: alt[0], sock: alt[0] } });
UF.CLUBS = [
  T('port', 'Port Verano', 'PVE', 88, '#e23a2e', '#ffffff', 'plain', ['#f3f3ee', '#e23a2e']),
  T('nord', 'Nordhaven', 'NOR', 87, '#7cc3ee', '#ffffff', 'plain', ['#1d2433', '#7cc3ee']),
  T('real', 'Castellar', 'CAS', 86, '#f7f5ee', '#5b2a86', 'plain', ['#5b2a86', '#ffffff']),
  T('blau', 'Blaugart', 'BLG', 85, '#1d3fae', '#a3173c', 'stripes', ['#ffd23c', '#1d3fae']),
  T('juno', 'Junova', 'JUN', 84, '#ffffff', '#16161a', 'stripes', ['#e88cae', '#16161a']),
  T('west', 'Westmoor', 'WES', 82, '#7b1631', '#8fd0f5', 'sleeves', ['#8fd0f5', '#7b1631']),
  T('ajar', 'Amstelveld', 'AMS', 81, '#ffffff', '#d2122e', 'band', ['#0d2b52', '#ffffff']),
  T('sela', 'Selva Azul', 'SEL', 80, '#ffd400', '#0a7d3f', 'plain', ['#1e55c4', '#ffffff']),
  T('kron', 'Kronberg', 'KRO', 79, '#f2c500', '#111111', 'sleeves', ['#111111', '#f2c500']),
  T('dune', 'Al Dunah', 'DUN', 78, '#0f7a4c', '#ffffff', 'hoops', ['#ffffff', '#0f7a4c']),
  T('saka', 'Sakura City', 'SAK', 77, '#e45c93', '#1c1c30', 'plain', ['#1c1c30', '#e45c93']),
  T('laga', 'Lagos Harbour', 'LAG', 76, '#ef6c1a', '#ffffff', 'plain', ['#14532d', '#ffffff']),
  T('celt', 'Glenmore', 'GLE', 74, '#12894b', '#ffffff', 'hoops', ['#f4d03f', '#12894b']),
  T('mist', 'Mistral OM', 'MIS', 73, '#ffffff', '#22a7dd', 'band', ['#22a7dd', '#ffffff']),
  T('iron', 'Ironbridge', 'IRO', 71, '#c62828', '#ffffff', 'stripes', ['#222222', '#c62828']),
  T('park', 'Parkside Rovers', 'PAR', 68, '#1f4fd1', '#ffffff', 'plain', ['#f28c28', '#ffffff'])
];
UF.CLUBS.forEach(c => { let q; Object.defineProperty(c, 'squad', { get: () => q || (q = UF.makeSquad(c.id, c.ovr)) }); });

UF.LEAGUES = [
  { name: 'Sunday League', ovr: 56, win: 220, prize: 900, diff: 0 },
  { name: 'County Division', ovr: 63, win: 340, prize: 1600, diff: 1 },
  { name: 'National League', ovr: 70, win: 500, prize: 2800, diff: 1 },
  { name: 'Premier Division', ovr: 77, win: 750, prize: 4800, diff: 2 },
  { name: 'Superstar League', ovr: 84, win: 1100, prize: 9000, diff: 3 }
];
const TOWNS = 'Ashford Mill,Brackley,Coldwater,Dunmere,Eastvale,Foxbury,Grimsdale,Hartwell,Inverlea,Kingsmere,Larkhill,Marlowe,Northgate,Oakhurst,Pennington,Quayside,Redcliff,Stonebeck,Thornbury,Underwood,Valemont,Whitcombe,Yarrow,Zennor,Alderney,Birchfield,Crowmoor,Danesford,Elmstead,Fairholt,Granton,Holloway,Isleford,Jarrow Bay,Kelso Park'.split(',');
const SUFF = ['United', 'Town', 'Athletic', 'FC', 'Rovers', 'City', 'Wanderers'];
const COLS = [['#d32f2f', '#ffffff'], ['#1e5bd6', '#ffffff'], ['#f4c20d', '#1a1a1a'], ['#0d8a4f', '#ffffff'], ['#6a2c91', '#ffffff'], ['#f3f3ee', '#1a1a1a'], ['#ef6c1a', '#1a1a1a'], ['#7b1631', '#f4c20d'], ['#21a5d8', '#10233f']];
UF.leagueTeams = function (li, season) {
  const L = UF.LEAGUES[li], out = [];
  for (let i = 0; i < 7; i++) {
    const n = li * 7 + i, r = UF.rng('lg' + n), c = COLS[(n * 4) % COLS.length], ovr = L.ovr + Math.round(-3 + i * 1.1) + Math.min(3, Math.floor(season / 8));
    const id = 'L' + n, pat = UF.pick(['plain', 'stripes', 'hoops', 'sleeves', 'band'], r);
    const t = { id, name: TOWNS[n] + ' ' + SUFF[n % 7], short: TOWNS[n].replace(/\W/g, '').slice(0, 3).toUpperCase(), ovr, kit: { a: c[0], b: c[1], pat, sho: c[1], sock: c[0] }, alt: { a: '#e9ecef', b: '#23303a', pat: 'plain', sho: '#23303a', sock: '#e9ecef' } };
    let q; Object.defineProperty(t, 'squad', { get: () => q || (q = UF.makeSquad(id + 'o' + ovr, ovr)) });
    out.push(t);
  }
  return out;
};

UF.STADIUMS = [
  { id: 'lane', name: 'Mill Lane', cap: 2400, cost: 0, league: 0, bonus: 0, tiers: 1, fill: .55, grass: ['#4f9a3c', '#478e36'], sky: ['#8ecdf0', '#dff1fa'], light: 'day', desc: 'A muddy, friendly place to start' },
  { id: 'harbour', name: 'Harbour Ground', cap: 14000, cost: 2500, league: 1, bonus: .15, tiers: 1, fill: .8, grass: ['#3f9742', '#36893a'], sky: ['#f7a65a', '#fbe0b4'], light: 'dusk', desc: 'Golden evening light by the docks' },
  { id: 'arena', name: 'Union Arena', cap: 32000, cost: 6500, league: 2, bonus: .3, tiers: 2, fill: .9, grass: ['#37933f', '#2f8638'], sky: ['#0e2038', '#24466b'], light: 'night', desc: 'Floodlit nights, full stands' },
  { id: 'storm', name: 'Stormgate', cap: 48000, cost: 12000, league: 3, bonus: .45, tiers: 2, fill: .95, grass: ['#2f8440', '#28773a'], sky: ['#46525c', '#7d8b95'], light: 'rain', desc: 'Rain, noise and slick passing' },
  { id: 'crown', name: 'The Crown', cap: 81000, cost: 24000, league: 4, bonus: .7, tiers: 3, fill: 1, grass: ['#329a3e', '#298c36'], sky: ['#0a1526', '#1c3558'], light: 'night', desc: 'Where superstars lift trophies' }
];
UF.DIFFS = [
  { name: 'Easy', react: .48, spd: .91, icp: -.15, tackle: -.11, think: .75, noise: 1.7, shoot: 1, gkReact: .36, gkDive: 5, gkErr: .85, pen: .3 },
  { name: 'Medium', react: .36, spd: .95, icp: -.06, tackle: -.06, think: .65, noise: 1.35, shoot: .95, gkReact: .27, gkDive: 6, gkErr: .55, pen: .42 },
  { name: 'Hard', react: .22, spd: 1, icp: .05, tackle: .03, think: .42, noise: .9, shoot: 1.1, gkReact: .21, gkDive: 6.8, gkErr: .34, pen: .52 },
  { name: 'Legendary', react: .12, spd: 1.05, icp: .15, tackle: .1, think: .28, noise: .55, shoot: 1.2, gkReact: .16, gkDive: 7.6, gkErr: .2, pen: .62 }
];
// Choose kits that do not clash.
UF.kits = function (h, a) {
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const far = (x, y) => { const p = rgb(x), q = rgb(y); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  let k = a.kit;
  if (far(h.kit.a, a.kit.a) < 150) k = far(h.kit.a, a.alt.a) > 110 ? a.alt : { a: '#20242c', b: '#ffffff', pat: 'plain', sho: '#20242c', sock: '#20242c' };
  if (k !== a.kit && far(h.kit.a, k.a) < 110) k = { a: '#f4f4f0', b: '#20242c', pat: 'plain', sho: '#20242c', sock: '#f4f4f0' };
  return [h.kit, k];
};
if (typeof module !== 'undefined') module.exports = UF;
