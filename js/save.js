// Local save data. Everything lives under one key in localStorage.
const Save = {
  KEY: 'ultimate-football-save-1',
  fresh: () => ({ v: 1, settings: { sfx: 80, crowd: 60, menu: 60, sound: true, difficulty: 1, length: 240, draw: 'slow', offside: true, replay: true, shake: true, hints: true, comm: true, left: false },
    quick: { me: 'west', opp: 'ajar', stadium: 'arena', wx: 'auto' }, tactics: {}, career: null, cup: null, story: null, kits: {}, ball: 'classic', celeb: 'kneel', stars: {}, drills: {}, ach: {}, tot: { played: 0, won: 0, goals: 0, shoot: 0, cups: 0, titles: 0 }, seen: {} }),
  d: null, ok: true,
  load() { const f = this.fresh(); try { const s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); this.d = s ? { ...f, ...s, settings: { ...f.settings, ...s.settings }, quick: { ...f.quick, ...s.quick }, tot: { ...f.tot, ...s.tot } } : f; } catch (e) { this.d = f; this.ok = false; } return this.d; },
  put() { try { localStorage.setItem(this.KEY, JSON.stringify(this.d)); this.ok = true; } catch (e) { this.ok = false; } },
  code() { return btoa(unescape(encodeURIComponent(JSON.stringify(this.d)))); },
  restore(t) { try { const s = JSON.parse(decodeURIComponent(escape(atob(t.trim())))); if (s.v !== 1 || !s.settings || !s.tot) return false; const f = this.fresh(); this.d = { ...f, ...s, settings: { ...f.settings, ...s.settings } }; this.put(); return true; } catch (e) { return false; } },
  tactics(id) { return this.d.tactics[id] || (this.d.tactics[id] = UF.defaultTactics()); }
};
