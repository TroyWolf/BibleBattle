'use strict';
const { Game } = require('./game');
const { getSet } = require('./sets');

// Consonants only: no lookalikes (no I/L/O/0) and no accidental words.
const CODE_CHARS = 'BCDFGHJKMNPQRSTVWXZ';
// A room survives this long with nobody connected, so a host who switched apps
// to share the link (or lost signal) can still come back to it.
const EMPTY_ROOM_MS = Number(process.env.EMPTY_ROOM_MS) || 5 * 60 * 1000;
const MAX_IDLE_MS = 2 * 60 * 60 * 1000;

const TIME_LIMITS = [10, 20, 30];
const COUNTS = [5, 10, 15, 20];

class Rooms {
  constructor(io) {
    this.io = io;
    this.games = new Map();
    this.sweeper = setInterval(() => this.sweep(), 30 * 1000);
    this.sweeper.unref();
  }

  newCode() {
    for (let tries = 0; tries < 1000; tries++) {
      let c = '';
      for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.games.has(c)) return c;
    }
    throw new Error('Could not allocate a room code');
  }

  static normalizeSettings(raw, set) {
    const r = raw || {};
    const validGroups = new Set(set.groups.map((g) => g.id));
    const groups = Array.isArray(r.groups) ? r.groups.filter((g) => validGroups.has(g)) : [];
    return {
      setId: set.id,
      groups,
      count: COUNTS.includes(+r.count) ? +r.count : 10,
      timeLimit: TIME_LIMITS.includes(+r.timeLimit) ? +r.timeLimit : 20,
      mode: r.mode === 'play' ? 'play' : 'screen',
      mix: !!r.mix,
      doubleFinal: r.doubleFinal !== false,
      autoAdvance: r.autoAdvance === undefined ? r.mode === 'play' : !!r.autoAdvance,
    };
  }

  create(socket, raw) {
    const set = getSet(raw && raw.setId) || getSet('emaw');
    if (!set) return { ok: false, error: 'Unknown verse set.' };
    const settings = Rooms.normalizeSettings(raw, set);
    const code = this.newCode();
    const game = new Game({ code, set, settings, io: this.io });
    this.games.set(code, game);
    game.attachHost(socket, raw && raw.tabId);
    let playerId = null;
    if (settings.mode === 'play') {
      const res = game.join(socket, { name: raw.name, avatar: raw.avatar });
      if (!res.ok) {
        this.games.delete(code);
        return res;
      }
      playerId = res.playerId;
      game.hostPlayerId = playerId;
      game.sockets.set(socket.id, { playerId, isHost: true });
    }
    game.broadcast();
    return { ok: true, code, hostToken: game.hostToken, playerId };
  }

  get(code) {
    return this.games.get(String(code || '').toUpperCase().trim());
  }

  sweep() {
    const now = Date.now();
    for (const [code, g] of this.games) {
      if (g.connectedCount() > 0) g.emptySince = 0;
      else if (!g.emptySince) g.emptySince = now;
      if ((g.emptySince && now - g.emptySince > EMPTY_ROOM_MS) || now - g.lastActivity > MAX_IDLE_MS) {
        g.destroy();
        this.games.delete(code);
      }
    }
  }

  close() {
    clearInterval(this.sweeper);
    for (const g of this.games.values()) g.destroy();
    this.games.clear();
  }
}

module.exports = { Rooms, CODE_CHARS };
