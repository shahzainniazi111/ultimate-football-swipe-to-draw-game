// Canvas renderer: tilted perspective camera, textured grass, jointed 3D-ish players, crowd and nets.
class Renderer {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d', { alpha: false });
    this.cam = { x: 0, y: 0, S: 14, phi: .84, ay: .62 }; this.want = { ...this.cam };
    this.D = 58; this.shake = 0; this.bits = []; this.net = null; this.cheer = 0; this.maxDpr = 2; this.time = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, this.maxDpr);
    this.W = w; this.H = h; this.dpr = d; this.cv.width = Math.round(w * d); this.cv.height = Math.round(h * d);
    const v = document.createElement('canvas'); v.width = 64; v.height = 64; const g = v.getContext('2d'), r = g.createRadialGradient(32, 30, 14, 32, 32, 46);
    r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,12,8,.4)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); this.vig = v;
  }
  baseScale() { return Math.max(11.5, Math.min(this.W / 27, this.H / 34)); }

  // ── Stadium art
  setStadium(st, kitA, kitB, wx = 'clear') {
    this.st = st; this.wx = wx; const T = 10, w = 104, h = 125, t = document.createElement('canvas'); t.width = w * T; t.height = h * T; this.texS = T;
    const g = t.getContext('2d'); g.fillStyle = st.grass[1]; g.fillRect(0, 0, t.width, t.height);
    const Y = y => (62.5 - y) * T, X = x => (x + 52) * T;
    for (let i = 0; i < 20; i++) { g.fillStyle = st.grass[i % 2]; const a = 52.5 - i * 5.25; g.fillRect(X(-37), Y(a), 74 * T, 5.25 * T + 1); }
    if (st.tiers > 1) { g.globalAlpha = .07; for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(X(-37 + i * 5.3), Y(52.5), 5.3 * T, 105 * T); } g.globalAlpha = 1; }
    const wear = (x, y, r, a) => { const q = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * T); q.addColorStop(0, `rgba(126,104,52,${a})`); q.addColorStop(1, 'rgba(126,104,52,0)'); g.fillStyle = q; g.fillRect(X(x - r), Y(y + r), 2 * r * T, 2 * r * T); };
    const k = st.id === 'lane' ? 2 : 1; wear(0, 49, 7, .22 * k); wear(0, -49, 7, .22 * k); wear(0, 0, 5, .1 * k); wear(0, 41.5, 2, .2 * k); wear(0, -41.5, 2, .2 * k); if (k > 1) { wear(-9, 12, 9, .14); wear(12, -18, 10, .12); }
    if (wx === 'snow') { const r = UF.rng('snow'); g.fillStyle = 'rgba(236,243,247,.42)'; g.fillRect(0, 0, t.width, t.height); for (let i = 0; i < 320; i++) { const x = r() * t.width, y = r() * t.height, q = 14 + r() * 46, d = g.createRadialGradient(x, y, 0, x, y, q); d.addColorStop(0, `rgba(246,250,253,${.12 + r() * .22})`); d.addColorStop(1, 'rgba(246,250,253,0)'); g.fillStyle = d; g.fillRect(x - q, y - q, q * 2, q * 2); } }
    if (wx === 'rain') { g.fillStyle = 'rgba(8,30,34,.16)'; g.fillRect(0, 0, t.width, t.height); }
    const im = g.getImageData(0, 0, t.width, t.height), px = im.data;
    for (let i = 0; i < px.length; i += 4) { const n = (Math.random() - .5) * 17; px[i] += n; px[i + 1] += n * 1.1; px[i + 2] += n * .6; }
    g.putImageData(im, 0, 0); this.grass = t;
    this.crowd = [0, 1, 2].map(v => this.crowdTex(st, kitA, kitB, v));
    const ads = ['ULTIMATE FOOTBALL', 'VOLTRA', 'KESTREL AIR', 'NORTH&CO', 'PULSE COLA', 'ORBIT BANK'];
    this.ads = ads.map((a, i) => { const q = document.createElement('canvas'); q.width = 256; q.height = 32; const c = q.getContext('2d'); c.fillStyle = ['#f4f1e6', '#e5482d', '#10352b', '#f2c230', '#1d4fb8', '#f4f1e6'][i]; c.fillRect(0, 0, 256, 32); c.fillStyle = ['#10352b', '#fff', '#fff', '#10352b', '#fff', '#c22b52'][i]; c.font = '800 23px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(a, 128, 17); return q; });
  }
  crowdTex(st, a, b, v) {
    const q = document.createElement('canvas'); q.width = 160; q.height = 160; const c = q.getContext('2d'), r = UF.rng(st.id + 'crowd'), dark = st.light === 'night' || st.light === 'rain';
    for (let y = 0; y < 10; y++) { c.fillStyle = y % 2 ? (dark ? '#1d2a33' : '#5d6970') : (dark ? '#18232b' : '#525d64'); c.fillRect(0, y * 16, 160, 16); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, y * 16 + 13, 160, 3); }
    const cols = [a.a, a.a, a.b, a.a, '#e9e4d6', '#2b3440', '#7d2f2a', '#36597a', b.a];
    for (let y = 0; y < 10; y++) for (let i = 0; i < 14; i++) {
      const seat = r() < st.fill, x = i * 11.5 + 5 + r() * 3, col = UF.pick(cols, r), sk = UF.pick(UF.SKINS, r), up = r(), j = r();
      if (!seat) { c.fillStyle = dark ? '#33454f' : '#8d989d'; c.fillRect(x - 3, y * 16 + 6, 7, 6); continue; }
      const jump = v && (v === 1 ? up > .4 : up < .65), Y = y * 16 + 5 + (jump ? -2.5 : 0) + (v === 2 ? j * 2 : 0);
      c.fillStyle = col; c.beginPath(); c.roundRect(x - 4, Y + 1.5, 8, 9, 3); c.fill();
      if (jump) { c.strokeStyle = sk; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 3.5, Y + 3); c.lineTo(x - 5, Y - 4); c.moveTo(x + 3.5, Y + 3); c.lineTo(x + 5, Y - 4); c.stroke(); if (j > .82) { c.fillStyle = a.a; c.fillRect(x - 6, Y - 7, 12, 3); } }
      c.fillStyle = sk; c.beginPath(); c.arc(x, Y - .6, 2.9, 0, 7); c.fill(); c.fillStyle = UF.pick(UF.HAIRS, r); c.beginPath(); c.arc(x, Y - 1.5, 2.7, Math.PI, 0); c.fill();
    }
    if (dark) { c.fillStyle = 'rgba(6,14,26,.12)'; c.fillRect(0, 0, 160, 160); }
    return q;
  }

  // ── Projection
  setup() {
    const c = this.cam; this.cp = Math.cos(c.phi); this.sp = Math.sin(c.phi); this.f = c.S * this.D; this.cx = this.W / 2; this.cy = this.H * c.ay;
    if (this.shake > .01) { this.cx += (Math.random() - .5) * this.shake * 14; this.cy += (Math.random() - .5) * this.shake * 14; }
    this.ex = c.x; this.ey = c.y - this.D * this.cp; this.ez = this.D * this.sp;
  }
  p(x, y, z = 0) { const ry = y - this.ey, rz = z - this.ez, d = Math.max(2, ry * this.cp - rz * this.sp), k = this.f / d; return { x: this.cx + (x - this.ex) * k, y: this.cy - (ry * this.sp + rz * this.cp) * k, k, d }; }
  ground(sx, sy) { const a = (this.cy - sy) / this.f, dy = this.cp + a * this.sp, dz = Math.min(-.02, -this.sp + a * this.cp), t = this.ez / -dz; return { x: this.ex + (sx - this.cx) / this.f * t, y: this.ey + t * dy }; }
  plane(sx, sy, Y) { const a = (this.cy - sy) / this.f, dy = this.cp + a * this.sp, dz = -this.sp + a * this.cp, t = (Y - this.ey) / Math.max(.02, dy); return { x: this.ex + (sx - this.cx) / this.f * t, z: this.ez + t * dz }; }
  follow(dt, rate = 3.2) { const k = 1 - Math.exp(-dt * rate); for (const i in this.want) this.cam[i] += (this.want[i] - this.cam[i]) * k; }
  snap() { Object.assign(this.cam, this.want); }

  // ── Frame
  draw(m, view, o, dt) {
    const c = this.c, d = this.dpr; this.time += dt; this.shake *= Math.pow(.02, dt); this.cheer = Math.max(0, this.cheer - dt); this.setup();
    c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#17271f'; c.fillRect(0, 0, this.W, this.H);
    const hz = this.cy - this.f * Math.tan(this.cam.phi);
    if (hz > -10) { const g = c.createLinearGradient(0, 0, 0, hz + 10); g.addColorStop(0, this.st.sky[0]); g.addColorStop(1, this.st.sky[1]); c.fillStyle = g; c.fillRect(0, 0, this.W, hz + 10); }
    this.turf(Math.max(0, hz + 14)); this.lines(); this.stands();
    if (o.under) o.under(c, this);
    const items = [];
    for (const v of view.players) if (!v.p.out) items.push({ y: v.y, v });
    items.push({ y: view.ball.y - (view.ball.z > 1 ? .4 : 0), b: view.ball });
    for (const v of view.players) if (!v.p.out) this.shadow(v);
    this.ballShadow(view.ball);
    this.goalBack(1); this.goalBack(-1);
    items.sort((a, b) => b.y - a.y);
    let near = false;
    for (const it of items) { if (!near && it.y < -HL) { this.goalFront(-1); near = true; } if (it.y <= HL && !this._f) { this.goalFront(1); this._f = 1; } it.v ? this.player(it.v, o) : this.ball(it.b); }
    if (!this._f) this.goalFront(1); if (!near) this.goalFront(-1); this._f = 0;
    if (o.over) o.over(c, this);
    this.weather(dt); this.particles(dt);
    if (this.st.light === 'dusk') { c.fillStyle = 'rgba(255,150,60,.09)'; c.fillRect(0, 0, this.W, this.H); }
    c.drawImage(this.vig, 0, 0, this.W, this.H);
  }
  turf(top) {
    const c = this.c, T = this.texS, g = this.grass, step = Math.max(2, 3 / this.dpr * 1.4), W = this.W;
    c.imageSmoothingEnabled = true;
    for (let sy = top; sy < this.H; sy += step) {
      const a = this.ground(0, sy + step / 2), b = this.ground(0, sy + step); if (a.y > 75 || a.y < -75) continue;
      const x0 = a.x, x1 = x0 + W / this.f * (this.ez / Math.max(.02, this.sp - (this.cy - sy - step / 2) / this.f * this.cp));
      const v = (62.5 - a.y) * T, hh = Math.max(1, Math.abs(a.y - b.y) * 2 * T); if (v < 0 || v > g.height) continue;
      const sx = (x0 + 52) * T, sw = (x1 - x0) * T, l = Math.max(0, sx), r = Math.min(g.width, sx + sw); if (r <= l) continue;
      const q = W / sw; c.drawImage(g, l, Math.min(v, g.height - hh), r - l, hh, (l - sx) * q, sy, (r - l) * q, step + .6);
    }
  }
  strip(pts, w) { // painted line of constant width on the grass
    const c = this.c, L = [], R = [], n = pts.length;
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * w / 2, ny = (b[0] - a[0]) / l * w / 2; if (pts[i][1] < this.ey + 6) continue; L.push(this.p(pts[i][0] + nx, pts[i][1] + ny)); R.push(this.p(pts[i][0] - nx, pts[i][1] - ny)); }
    if (L.length < 2) return; c.moveTo(L[0].x, L[0].y); for (const q of L) c.lineTo(q.x, q.y); for (let i = R.length - 1; i >= 0; i--) c.lineTo(R[i].x, R[i].y); c.closePath();
  }
  lines() {
    const c = this.c, w = .16; c.fillStyle = this.wx === 'snow' ? 'rgba(24,78,190,.85)' : 'rgba(248,252,246,.9)'; c.beginPath();
    const S = (...p) => { const o = []; for (let i = 0; i < p.length - 1; i++) { const n = Math.ceil(Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 12); for (let j = 0; j < n; j++) o.push([UF.lerp(p[i][0], p[i + 1][0], j / n), UF.lerp(p[i][1], p[i + 1][1], j / n)]); } o.push(p[p.length - 1]); this.strip(o, w); };
    const arc = (x, y, r, a, b, n = 40) => { const o = []; for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; o.push([x + Math.cos(t) * r, y + Math.sin(t) * r]); } this.strip(o, w); };
    for (const s of [1, -1]) {
      S([-HW, -HL * s], [HW, -HL * s]); S([HW * s, -HL], [HW * s, HL]);
      const g = HL * s;
      if (Math.abs(this.cam.y - g) < 75) {
        S([-BW, g], [-BW, g - BD * s]); S([-BW, g - BD * s], [BW, g - BD * s]); S([BW, g - BD * s], [BW, g]);
        S([-9.2, g], [-9.2, g - 5.5 * s]); S([-9.2, g - 5.5 * s], [9.2, g - 5.5 * s]); S([9.2, g - 5.5 * s], [9.2, g]);
        const h = Math.acos(5.5 / 9.15); arc(0, g - 11 * s, 9.15, -s * Math.PI / 2 - h, -s * Math.PI / 2 + h, 18);
        arc(0, g - 11 * s, .14, 0, 6.29, 10); for (const e of [1, -1]) arc(HW * e, g, 1, 0, 6.29, 14);
      }
    }
    S([-HW, 0], [HW, 0]); arc(0, 0, 9.15, 0, 6.2832, 56); arc(0, 0, .16, 0, 6.29, 10); c.fill();
    for (const x of [-HW, HW]) for (const y of [-HL, HL]) { const a = this.p(x, y), b = this.p(x, y, 1.6), t = this.p(x + .8, y + Math.sin(this.time * 5) * .15, 1.35), e = this.p(x, y, 1.1); if (a.k < 1) continue; c.strokeStyle = '#f7f3dd'; c.lineWidth = a.k * .07; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.fillStyle = '#e5482d'; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(t.x, t.y); c.lineTo(e.x, e.y); c.fill(); }
  }
  patch(img, tl, tr, bl) { const c = this.c, d = this.dpr, w = img.width, h = img.height; c.setTransform((tr.x - tl.x) / w * d, (tr.y - tl.y) / w * d, (bl.x - tl.x) / h * d, (bl.y - tl.y) / h * d, tl.x * d, tl.y * d); c.drawImage(img, 0, 0, w + .8, h + .8); }
  stands() {
    const c = this.c, d = this.dpr, W = this.W, H = this.H, on = (...p) => p.some(q => q.x > -60 && q.x < W + 60) && p.some(q => q.y > -60 && q.y < H + 60) && p.every(q => q.d > 9);
    const hop = this.cheer > 0, tex = i => this.crowd[hop ? 1 + (Math.floor(this.time * 5 + i * .7) % 2) : (Math.floor(this.time * .6 + i * 1.7) % 9 === 0 ? 1 : 0)];
    for (let t = this.st.tiers - 1; t >= 0; t--) { // behind the far goal
      const y0 = HL + 10 + t * 11.5, z0 = 1 + t * 10, y1 = y0 + 10.5, z1 = z0 + 7.5;
      for (let x = -60, i = 0; x < 60; x += 10, i++) { const tl = this.p(x, y1, z1), tr = this.p(x + 10, y1, z1), bl = this.p(x, y0, z0), br = this.p(x + 10, y0, z0); if (!on(tl, tr, bl, br)) continue; this.patch(tex(i + t * 3), tl, tr, bl); const g = this.p(x, y0, z0 - 2.4); this.quad(bl, br, this.p(x + 10, y0, z0 - 2.4), g, t ? '#22323b' : '#2c3d38'); }
    }
    for (const s of [-1, 1]) for (let t = Math.min(2, this.st.tiers) - 1; t >= 0; t--) {
      const x0 = HW + 9 + t * 11.5, z0 = 1 + t * 9, x1 = x0 + 10.5, z1 = z0 + 6.5;
      for (let y = 57, i = 0; y > -72; y -= 5, i++) {
        const a = this.p(x1 * s, y + (s < 0 ? -5 : 0), z1), b = this.p(x1 * s, y + (s < 0 ? 0 : -5), z1), e = this.p(x0 * s, y + (s < 0 ? -5 : 0), z0), h = this.p(x0 * s, y + (s < 0 ? 0 : -5), z0);
        if (!on(a, b, e, h)) continue; const T = tex(i + t * 5 + (s > 0 ? 2 : 0));
        const w = T.width / 2, off = i % 2 ? w : 0; c.setTransform((b.x - a.x) / w * d, (b.y - a.y) / w * d, (e.x - a.x) / T.height * d, (e.y - a.y) / T.height * d, a.x * d, a.y * d); c.drawImage(T, off, 0, w, T.height, 0, 0, w + .8, T.height + 1);
      }
    }
    // Advertising boards
    for (let x = -36, i = 0; x < 36; x += 9, i++) { const tl = this.p(x, HL + 6, 1.05), tr = this.p(x + 9, HL + 6, 1.05), bl = this.p(x, HL + 6, 0); if (on(tl, tr, bl)) this.patch(this.ads[(i + Math.floor(this.time / 7)) % 6], tl, tr, bl); }
    for (const s of [-1, 1]) for (let y = 54, i = 0; y > -60; y -= 9, i++) { const ya = s < 0 ? y - 9 : y, yb = s < 0 ? y : y - 9, tl = this.p(s * (HW + 5.5), ya, 1.05), tr = this.p(s * (HW + 5.5), yb, 1.05), bl = this.p(s * (HW + 5.5), ya, 0); if (on(tl, tr, bl)) this.patch(this.ads[(i + 2 + s + Math.floor(this.time / 7)) % 6], tl, tr, bl); }
    c.setTransform(d, 0, 0, d, 0, 0);
  }
  quad(a, b, e, f, col) { const c = this.c, d = this.dpr; c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = col; c.beginPath(); c.moveTo(a.x - .5, a.y); c.lineTo(b.x + .5, b.y); c.lineTo(e.x + .5, e.y); c.lineTo(f.x - .5, f.y); c.fill(); }

  // ── Goals
  goalBack(s) {
    const y = HL * s; if (Math.abs(this.cam.y - y) > 70) return; const c = this.c, D = 2.1 * s, n = this.net && this.net.s === s ? this.net : null;
    const P = (x, z, back) => { let q = back; if (n && back) { const r = Math.hypot(x - n.x, z - n.z); q += Math.exp(-r * r / 2.4) * n.a * .45; } return this.p(x, y + D * q * (1 - .35 * z / GH * (back ? 1 : 0)), z); };
    c.strokeStyle = 'rgba(255,255,255,.36)'; c.lineWidth = Math.max(.6, this.p(0, y).k * .028); c.beginPath();
    const poly = a => a.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y));
    for (let i = 0; i <= 14; i++) { const x = -GW + i * GW / 7, a = []; for (let j = 0; j <= 6; j++) a.push(P(x, GH * j / 6, 1)); a.push(P(x, GH, 0)); poly(a); }
    for (let j = 0; j <= 6; j++) { const a = [P(-GW, GH * j / 6, 0)]; for (let i = 0; i <= 14; i++) a.push(P(-GW + i * GW / 7, GH * j / 6, 1)); a.push(P(GW, GH * j / 6, 0)); poly(a); }
    c.stroke();
    if (n) { n.v += -n.a * 160 * .016; n.v *= .9; n.a += n.v * .016; if (Math.abs(n.a) < .01 && Math.abs(n.v) < .05) this.net = null; }
  }
  goalFront(s) {
    const y = HL * s; if (Math.abs(this.cam.y - y) > 70) return; const c = this.c, a = this.p(-GW, y), b = this.p(-GW, y, GH), d = this.p(GW, y, GH), e = this.p(GW, y); c.lineJoin = 'round'; c.lineCap = 'round';
    for (const [w, col] of [[.24, 'rgba(20,40,30,.55)'], [.17, '#fbfbf6']]) { c.strokeStyle = col; c.lineWidth = Math.max(1.5, a.k * w); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(d.x, d.y); c.lineTo(e.x, e.y); c.stroke(); }
  }

  // ── Ball
  ballShadow(b) { const q = this.p(b.x, b.y), c = this.c, r = .3 * q.k; if (q.y > this.H + 60) return; c.fillStyle = `rgba(0,20,8,${.42 - Math.min(.25, b.z * .03)})`; c.beginPath(); c.ellipse(q.x + b.z * q.k * .16, q.y + r * .25, r * (1.1 + b.z * .05), r * .66 * (1 + b.z * .05), 0, 0, 7); c.fill(); }
  ball(b) {
    const c = this.c, q = this.p(b.x, b.y, b.z + .22), r = Math.max(3, .29 * q.k);
    if (b.trail) { const n = b.trail.length; for (let i = 1; i < n; i++) { const t = b.trail[i], z = this.p(t.x, t.y, t.z + .22); c.fillStyle = `rgba(255,255,255,${.22 * i / n})`; c.beginPath(); c.arc(z.x, z.y, r * (.35 + .6 * i / n), 0, 7); c.fill(); } }
    const g = c.createRadialGradient(q.x - r * .35, q.y - r * .45, r * .1, q.x, q.y, r); const sk = this.wx === 'snow' ? Renderer.BALLS.snow : Renderer.BALLS[this.ballSkin] || Renderer.BALLS.classic; g.addColorStop(0, sk[0]); g.addColorStop(.65, sk[1]); g.addColorStop(1, sk[2]);
    c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.fill(); c.save(); c.clip(); c.fillStyle = sk[3];
    const R = b.rot, F = 1.618, V = Renderer.ICO || (Renderer.ICO = [[0, 1, F], [0, -1, F], [0, 1, -F], [0, -1, -F], [1, F, 0], [-1, F, 0], [1, -F, 0], [-1, -F, 0], [F, 0, 1], [-F, 0, 1], [F, 0, -1], [-F, 0, -1]].map(v => v.map(x => x / 1.902)));
    for (const v of V) { const x = R[0] * v[0] + R[1] * v[1] + R[2] * v[2], y = R[3] * v[0] + R[4] * v[1] + R[5] * v[2], z = R[6] * v[0] + R[7] * v[1] + R[8] * v[2], to = -y * this.cp + z * this.sp; if (to < .05) continue; const up = y * this.sp + z * this.cp; c.beginPath(); c.ellipse(q.x + x * r, q.y - up * r, r * .3, r * .3 * Math.max(.25, to), Math.atan2(-up, x) + 1.57, 0, 7); c.fill(); }
    c.restore(); c.strokeStyle = 'rgba(10,25,18,.55)'; c.lineWidth = Math.max(.7, r * .09); c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.stroke();
  }

  // ── Players
  shadow(v) { const q = this.p(v.x, v.y), c = this.c; if (q.y < -30 || q.y > this.H + 60 || q.x < -40 || q.x > this.W + 40) return; const k = q.k, lie = v.anim && (v.anim.type === 'slide' || v.anim.type === 'dive' || v.anim.type === 'fall'); c.fillStyle = 'rgba(0,22,8,.33)'; c.beginPath(); c.ellipse(q.x + k * .22, q.y + k * .02, k * (lie ? 1.25 : .62), k * .32, 0, 0, 7); c.fill(); if (this.st.light === 'night') { c.fillStyle = 'rgba(0,22,8,.13)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(q.x + s * k * .7, q.y - k * .35, k * .95, k * .17, -s * .5, 0, 7); c.fill(); } } }
  player(v, o) {
    const b = this.p(v.x, v.y); if (b.y < -20 || b.y > this.H + 110 || b.x < -60 || b.x > this.W + 60) return;
    const c = this.c, P = v.p, gk = P.gk, kit = gk ? (P.tm.i ? Renderer.GK2 : Renderer.GK1) : P.tm.kit, d = P.d, k = b.k * 1.62 * UF.clamp(16.5 / this.cam.S, 1, 1.32), t = this.time, an = v.anim, u = an ? UF.clamp(an.t / an.d, 0, 1) : 0, ty = an ? an.type : '';
    const run = UF.clamp(v.spd / 7.5, 0, 1), ph = v.rp, idle = Math.sin(t * 2 + P.k) * .015;
    let pitch = run * .24, roll = 0, z = Math.abs(Math.sin(ph)) * .05 * run + (v.z || 0), hip = .9 - run * .03 + idle * .3, fc = v.face;
    const amp = .2 + run * .85;
    // [thigh swing, knee bend] left/right; arms [swing, elbow, spread]
    let L = [Math.sin(ph) * amp * (run > .04 ? 1 : 0), Math.max(.12, .25 + Math.cos(ph) * 1.15) * run + .06], R = [-Math.sin(ph) * amp * (run > .04 ? 1 : 0), Math.max(.12, .25 - Math.cos(ph) * 1.15) * run + .06];
    let A = [-Math.sin(ph) * amp * .9 * (run > .04 ? 1 : 0), .35 + run * 1.1, .16 + (P.tm && run < .05 ? .06 : 0)], B = [Math.sin(ph) * amp * .9 * (run > .04 ? 1 : 0), .35 + run * 1.1, .16];
    if (gk && !an && run < .3) { L = [.45, .75]; R = [.3, .75]; A = [.6, .8, .7]; B = [.6, .8, .7]; hip = .8; pitch = .18; }
    if (ty === 'kick' || ty === 'pass') { const w = ty === 'kick' ? 1.5 : .95, s = u < .3 ? UF.lerp(-.9, w, u / .3) : UF.lerp(w, .1, (u - .3) / .7), kn = u < .2 ? 1.1 : .15; if (d.foot === 'L') { L = [s, kn]; R = [-.15, .2]; } else { R = [s, kn]; L = [-.15, .2]; } pitch = -.12 * w; A = [.2, .4, .9]; B = [-.5, .4, .9]; }
    if (ty === 'tackle') { const s = Math.sin(u * Math.PI); R = [s * 1.2, .1]; L = [-.3, .7 * s]; hip -= .12 * s; A = [.1, .3, .9]; B = [.1, .3, .9]; }
    if (ty === 'slide') { const s = Math.min(1, u * 5) * (u > .8 ? (1 - u) * 5 : 1); pitch = -1.12 * s; hip = UF.lerp(.9, .3, s); R = [.35 * s, .06]; L = [.55 * s, 1.4 * s]; A = [-.5, .3, 1.1]; B = [-.4, .3, .8]; }
    if (ty === 'fall') { const s = Math.min(1, u * 4) * (u > .8 ? (1 - u) * 5 : 1); pitch = 1.4 * s; hip = UF.lerp(.9, .25, s); L = [-.2, .5]; R = [.3, .9]; A = [1.8, .4, .5]; B = [1.6, .4, .6]; }
    if (ty === 'header') { z += Math.sin(Math.min(1, u * 1.15) * Math.PI) * .5; pitch = u < .45 ? -.35 : .5; L = [-.4, .9]; R = [-.2, .7]; A = [.6, .9, .9]; B = [.6, .9, .9]; }
    if (ty === 'throwhold' || ty === 'throw') { const s = ty === 'throw' ? UF.lerp(2.9, 1.2, u) : 2.95; A = [s, .5, .05]; B = [s, .5, .05]; pitch = ty === 'throw' ? u * .35 : -.12; }
    if (ty === 'step') { const s = Math.sin(u * 12.5); L = [s * .7, .3 + Math.max(0, s) * .5]; R = [-s * .7, .3 + Math.max(0, -s) * .5]; A = [.2, .5, .9]; B = [.2, .5, .9]; roll = s * .16; }
    if (ty === 'elastic') { const s = Math.sin(u * Math.PI * 2); R = [.6, .2]; L = [-.3, .5]; roll = s * .38; A = [.1, .4, 1.1]; B = [.1, .4, 1.1]; }
    if (ty === 'nutmeg') { const s = Math.sin(u * Math.PI); R = [s * .9, .2]; L = [-.4 * s, .5]; pitch = .3; }
    if (ty === 'rainbow') { const s = Math.sin(u * Math.PI); R = [-1.1 * s, 1.6 * s]; L = [.3 * s, .3]; pitch = .4 * s; z += s * .15; A = [.3, .4, 1.1]; B = [.3, .4, 1.1]; }
    if (v.p.fly && run > .3 && !an) { A = [.1, .05, 1.5]; B = [.1, .05, 1.5]; roll = Math.sin(t * 5) * .25; }
    if (ty === 'plane') { fc = -Math.PI / 2 + Math.sin(an.t * 2) * .5; roll = Math.sin(an.t * 4) * .4; A = [.1, .05, 1.5]; B = [.1, .05, 1.5]; }
    if (ty === 'flip') { const q = (an.t % 1.9) / .75; fc = -Math.PI / 2 + .9; if (q < 1) { pitch = -q * 6.283; z += Math.sin(q * Math.PI) * 1.25; L = [.7, 1.3]; R = [.7, 1.3]; A = [1.2, .6, .2]; B = [1.2, .6, .2]; } else { A = [2.7, .2, .5]; B = [2.7, .2, .5]; } }
    if (ty === 'robot') { const s = Math.floor(an.t * 3) % 4; fc = -Math.PI / 2 + [0, .5, 0, -.5][s]; A = [s % 2 ? 1.5 : .1, 1.5, .15]; B = [s % 2 ? .1 : 1.5, 1.5, .15]; }
    if (ty === 'heart') { fc = -Math.PI / 2; const s = Math.sin(an.t * 5) * .06; A = [2.1 + s, 1.5, .9]; B = [2.1 + s, 1.5, .9]; }
    if (ty === 'calm') { fc = -Math.PI / 2; const s = Math.min(1, an.t * 3); A = [.5 * s, 1.9 * s, .1]; B = [.6 * s, 1.8 * s, .1]; pitch = -.06; }
    if (ty === 'spin') { fc += u * 6.283; A = [.1, .3, 1.1]; B = [.1, .3, 1.1]; }
    if (ty === 'dive') { const s = Math.min(1, u * 4.2), dn = u > .82 ? (1 - u) / .18 : 1, hi = UF.clamp((an.z || .5) / 2.2, .15, 1); roll = an.side * 1.38 * s * dn * P.tm.dir; z += Math.sin(Math.min(1, u * 2.1) * Math.PI) * (.25 + hi * .75); hip = UF.lerp(.85, .28, s * dn); const q = 2.7 * s; A = [q, .1, .15]; B = [q, .1, .15]; L = [.1, .35]; R = [-.25, .7]; }
    if (ty === 'block') { const s = Math.sin(u * Math.PI); if ((an.z || 0) > 1.2) { A = [2.8 * s, .2, .2]; B = [2.8 * s, .2, .2]; z += s * .35; } else { hip -= .3 * s; L = [.7 * s, 1.3 * s]; R = [.4 * s, 1.2 * s]; A = [.6, .1, .7]; B = [.6, .1, .7]; } }
    if (ty === 'celebrate') { z += Math.abs(Math.sin(an.t * 6)) * .32; const w = Math.sin(an.t * 9) * .25; A = [2.75 + w, .25, .35]; B = [2.75 - w, .25, .35]; fc = -Math.PI / 2 + Math.sin(an.t * 2) * .6; }
    if (ty === 'kneel') { const s = Math.min(1, an.t * 3); hip = UF.lerp(.9, .5, s); L = [.12, 1.5 * s]; R = [.12, 1.5 * s]; pitch = -.22 * s; A = [1.9, .1, 1.1]; B = [1.9, .1, 1.1]; fc = -Math.PI / 2; }
    const cf = Math.cos(fc), sf = Math.sin(fc), ca = Math.cos(pitch), sa = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), cp = this.cp, sp = this.sp;
    // local (forward, right, up relative to hip) -> screen
    const J = (f, r, h, body) => { let F = f, H = h; if (body) { F = f * ca + h * sa; H = -f * sa + h * ca; } const r2 = r * cr + H * sr, h2 = H * cr - r * sr, dy = F * sf - r2 * cf; return { x: b.x + (F * cf + r2 * sf) * k, y: b.y - ((Math.max(.03, h2 + hip) + z) * cp + dy * sp) * k, d: dy }; };
    const lie = ty === 'slide' || ty === 'fall' || (ty === 'flip' && pitch);
    const leg = (s, a) => { const h = J(0, s * .11, 0, lie), kx = Math.sin(a[0]) * .43, ky = -Math.cos(a[0]) * .43, n = J(kx, s * .12, ky, lie), q = a[0] - a[1], fx = kx + Math.sin(q) * .43, fy = ky - Math.cos(q) * .43; return { h, n, f: J(fx, s * .12, fy, lie), t: J(fx + Math.cos(q) * .2, s * .13, fy + Math.sin(q) * .2 - .02, lie), d: h.d + n.d }; };
    const arm = (s, a) => { const h = J(0, s * .23, .53, 1), o = Math.sin(a[2]) * .28, ex = Math.sin(a[0]) * .28, ey = .53 - Math.cos(a[0]) * .28 * Math.cos(a[2] * .6), n = J(ex, s * (.25 + o), ey, 1), q = a[0] + a[1]; return { h, n, f: J(ex + Math.sin(q) * .27, s * (.25 + o * 1.5), ey - Math.cos(q) * .27, 1), d: h.d + n.d }; };
    const l1 = leg(-1, L), l2 = leg(1, R), a1 = arm(-1, A), a2 = arm(1, B), sL = J(0, -.2, .55, 1), sR = J(0, .2, .55, 1), hL = J(0, -.13, -.02, 1), hR = J(0, .13, -.02, 1), nk = J(0, 0, .6, 1), hd = J(.03, 0, .79, 1), hb = J(-.05, 0, .84, 1);
    const S = (a, e, w, col) => { c.strokeStyle = col; c.lineWidth = w * k; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(e.x, e.y); c.stroke(); };
    c.lineCap = 'round'; c.lineJoin = 'round'; const sk = UF.SKINS[d.skin], ink = 'rgba(8,22,16,.62)', far = '#0003';
    // Outline pass
    c.strokeStyle = ink; c.lineWidth = .2 * k; c.beginPath(); for (const q of [l1, l2]) { c.moveTo(q.h.x, q.h.y); c.lineTo(q.n.x, q.n.y); c.lineTo(q.f.x, q.f.y); c.lineTo(q.t.x, q.t.y); } c.stroke();
    c.lineWidth = .155 * k; c.beginPath(); for (const q of [a1, a2]) { c.moveTo(q.h.x, q.h.y); c.lineTo(q.n.x, q.n.y); c.lineTo(q.f.x, q.f.y); } c.stroke();
    c.lineWidth = .28 * k; c.beginPath(); c.moveTo(sL.x, sL.y); c.lineTo(sR.x, sR.y); c.lineTo(hR.x, hR.y); c.lineTo(hL.x, hL.y); c.closePath(); c.stroke(); c.fillStyle = '#0b1c14'; c.beginPath(); c.arc(hd.x, hd.y, .175 * k, 0, 7); c.fill();
    const mid = (a, e, t) => ({ x: a.x + (e.x - a.x) * t, y: a.y + (e.y - a.y) * t });
    const DL = q => { S(q.n, q.f, .115, kit.sock); S(mid(q.n, q.f, .02), mid(q.n, q.f, .16), .12, kit.b); S(q.h, q.n, .135, sk); S(q.h, mid(q.h, q.n, .62), .2, kit.sho); S(q.f, q.t, .105, d.wf > 3 ? '#ff5a36' : '#f5f5f0'); };
    const slv = kit.pat === 'sleeves' ? kit.b : kit.a;
    const DA = q => { S(q.h, q.n, .1, sk); S(q.n, q.f, .085, sk); S(q.h, mid(q.h, q.n, .72), .145, slv); if (gk) { c.fillStyle = '#f7f7ee'; c.beginPath(); c.arc(q.f.x, q.f.y, .085 * k, 0, 7); c.fill(); } };
    const legs = l1.d > l2.d ? [l1, l2] : [l2, l1], arms = a1.d > a2.d ? [a1, a2] : [a2, a1];
    DL(legs[0]); if (arms[0].d > sL.d + sR.d - .02) DA(arms[0]); DL(legs[1]);
    // Shorts and shirt
    c.strokeStyle = kit.sho; c.fillStyle = kit.sho; c.lineWidth = .17 * k; c.beginPath(); c.moveTo(hL.x, hL.y); c.lineTo(hR.x, hR.y); c.stroke();
    c.strokeStyle = c.fillStyle = kit.a; c.lineWidth = .19 * k; const wL = mid(hL, sL, .2), wR = mid(hR, sR, .2);
    c.beginPath(); c.moveTo(sL.x, sL.y); c.lineTo(sR.x, sR.y); c.lineTo(wR.x, wR.y); c.lineTo(wL.x, wL.y); c.closePath(); c.fill(); c.stroke();
    if (kit.pat === 'stripes') for (const i of [.12, .5, .88]) S(mid(sL, sR, i), mid(wL, wR, i), .065, kit.b);
    if (kit.pat === 'hoops') for (const i of [.15, .55, .95]) S(mid(sL, wL, i), mid(sR, wR, i), .075, kit.b);
    if (kit.pat === 'band') S(mid(sL, wL, .4), mid(sR, wR, .4), .12, kit.b);
    if (kit.pat === 'halves') { c.fillStyle = kit.b; c.strokeStyle = kit.b; c.lineWidth = .1 * k; c.beginPath(); const m1 = mid(sL, sR, .58), m2 = mid(wL, wR, .58); c.moveTo(m1.x, m1.y); c.lineTo(sR.x, sR.y); c.lineTo(wR.x, wR.y); c.lineTo(m2.x, m2.y); c.closePath(); c.fill(); c.stroke(); }
    if (kit.pat === 'sash') S(mid(sL, wL, .05), mid(sR, wR, .95), .13, kit.b);
    if (kit.pat === 'pins') for (const i of [.02, .27, .5, .73, .98]) S(mid(sL, sR, i), mid(wL, wR, i), .022, kit.b);
    const lit = this.st.light === 'dusk' ? 'rgba(255,190,110,.3)' : 'rgba(255,255,255,.2)', ls = sL.x < sR.x ? [sL, wL, sR, wR] : [sR, wR, sL, wL];
    S(ls[0], ls[1], .06, lit); S(ls[2], ls[3], .1, 'rgba(0,0,0,.16)');
    if (sf > .35 && k > 19 && !lie) { const q = mid(mid(sL, sR, .5), mid(wL, wR, .5), .42); c.fillStyle = kit.pat === 'plain' || kit.pat === 'sleeves' || kit.pat === 'pins' ? kit.b : '#fff'; c.font = `800 ${.31 * k}px "Barlow Condensed",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (kit.pat !== 'plain' && kit.pat !== 'sleeves' && kit.pat !== 'pins') { c.lineWidth = .05 * k; c.strokeStyle = '#10201a'; c.strokeText(d.num || P.k + 1, q.x, q.y); } c.fillText(d.num || P.k + 1, q.x, q.y); }
    if (arms[0].d <= sL.d + sR.d - .02) DA(arms[0]); DA(arms[1]);
    if (P.cap) S(mid(a1.h, a1.n, .5), mid(a1.h, a1.n, .62), .16, '#ffd43a');
    // Head
    S(nk, hd, .1, sk); const hr = .15 * k, hc = UF.HAIRS[d.hairCol]; c.fillStyle = sk; c.beginPath(); c.arc(hd.x, hd.y, hr, 0, 7); c.fill();
    if (d.hair !== 3) { const back = sf > -.2; c.fillStyle = hc; c.beginPath(); if (back) c.arc(hb.x, hb.y, hr * (d.hair === 2 ? 1.12 : .98), 0, 7); else { const a = Math.atan2(hb.y - hd.y, hb.x - hd.x); c.arc(hd.x + (hb.x - hd.x) * .3, hd.y + (hb.y - hd.y) * .3, hr * (d.hair === 2 ? 1.12 : 1.02), a - 1.35, a + 1.35); } c.fill(); if (d.hair === 1) { c.fillStyle = kit.b; c.fillRect(hd.x - hr, hd.y - hr * .35, hr * 2, hr * .22); } }
  }

  // ── Effects
  weather(dt) {
    const c = this.c, W = this.W, H = this.H; if (this.wx === 'snow') { c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); for (let i = 0; i < 90; i++) { const r = 1 + i % 4 * .7, x = (i * 137.5 + Math.sin(this.time + i) * 22 + this.time * (18 + i % 5 * 6)) % (W + 40) - 20, y = (i * 91.7 + this.time * (55 + i % 6 * 14)) % (H + 20); c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); } c.fill(); }
    if (this.wx === 'wind') { c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 1.5; c.beginPath(); const s = this.windDir || 1; for (let i = 0; i < 9; i++) { let x = (i * 211 + this.time * (300 + i * 31)) % (W + 400) - 200; if (s < 0) x = W - x; const y = (i * 97 + 40) % H; c.moveTo(x, y); c.quadraticCurveTo(x - 45 * s, y - 7, x - 110 * s, y + 2); } c.stroke(); }
    if (this.wx !== 'rain') return; c.strokeStyle = 'rgba(215,232,240,.33)'; c.lineWidth = 1; c.beginPath();
    for (let i = 0; i < 80; i++) { const x = (i * 137.5 + this.time * 130) % (W + 60), y = (i * 91.7 + this.time * (900 + i % 7 * 60)) % (H + 40); c.moveTo(x, y); c.lineTo(x - 4, y - 19); } c.stroke();
  }
  confetti(cols) { if (this.reduced) return; for (let i = 0; i < 110; i++) this.bits.push({ x: Math.random() * this.W, y: -20 - Math.random() * this.H * .5, vx: (Math.random() - .5) * 60, vy: 110 + Math.random() * 130, r: Math.random() * 6, w: 5 + Math.random() * 5, c: UF.pick(cols), t: 5 }); }
  splash(x, y) { if (this.wx !== 'rain' && this.wx !== 'snow') return; for (let i = 0; i < 6; i++) this.bits.push({ g: 1, x3: x, y3: y, z: .1, vx: (Math.random() - .5) * 5, vy: (Math.random() - .5) * 5, vz: 1.5 + Math.random() * 2.5, w: 2.2, c: this.wx === 'snow' ? '#fff' : '#cfe6ee', t: .5 }); }
  turfBits(x, y) { this.splash(x, y); for (let i = 0; i < 7; i++) this.bits.push({ g: 1, x3: x, y3: y, z: .1, vx: (Math.random() - .5) * 4, vy: (Math.random() - .5) * 4, vz: 2 + Math.random() * 2.5, w: 2.4, c: i % 2 ? '#5b4a26' : '#2c6b2c', t: .7 }); }
  particles(dt) {
    const c = this.c; this.bits = this.bits.filter(b => (b.t -= dt) > 0 && (b.g || b.y < this.H + 20));
    for (const b of this.bits) { c.fillStyle = b.c; if (b.g) { b.x3 += b.vx * dt; b.y3 += b.vy * dt; b.vz -= 9.8 * dt; b.z = Math.max(0, b.z + b.vz * dt); const q = this.p(b.x3, b.y3, b.z); c.fillRect(q.x, q.y, b.w, b.w); } else { b.x += b.vx * dt + Math.sin(b.t * 4 + b.r) * .7; b.y += b.vy * dt; b.r += dt * 5; c.save(); c.translate(b.x, b.y); c.rotate(b.r); c.fillRect(-b.w / 2, -b.w / 4 * Math.abs(Math.cos(b.r * 1.7)), b.w, b.w / 2 * Math.abs(Math.cos(b.r * 1.7)) + 1); c.restore(); } }
  }
}
Renderer.BALLS = { classic: ['#ffffff', '#eceee9', '#a9b2ac', '#1b2321'], flare: ['#ffe2d6', '#ff6a3d', '#b1300f', '#3a0d02'], gold: ['#fff6c9', '#ffcf3a', '#b07a08', '#5b3b00'], retro: ['#e9b987', '#a8672f', '#5d3413', '#3c1f0a'], ocean: ['#e6f7ff', '#4cb8ea', '#135a86', '#ffffff'], night: ['#6b7480', '#252b35', '#07090d', '#ffd43a'], snow: ['#ffd2a8', '#ff7a1f', '#b84500', '#3a1500'] };
Renderer.GK1 = { a: '#f7d51d', b: '#141a17', pat: 'plain', sho: '#141a17', sock: '#f7d51d' };
Renderer.GK2 = { a: '#6fe07a', b: '#141a17', pat: 'plain', sho: '#1f3d27', sock: '#6fe07a' };
