'use strict';
const crypto = require('crypto');
const { buildQuestions } = require('./questions');
const { scoreAnswer } = require('./scoring');

const GET_READY_MS = 3000; // exactly 3-2-1
const AUTO_REVEAL_MS = 9000;
const AUTO_LEADERBOARD_MS = 6500;
// How long a player who drops in the lobby keeps their seat (e.g. after switching apps).
const LOBBY_DROP_MS = Number(process.env.LOBBY_DROP_MS) || 90 * 1000;
// How long a dropped host keeps sole control before a player can run the game.
const HOST_HANDOFF_MS = Number(process.env.HOST_HANDOFF_MS) || 20 * 1000;
const MAX_PLAYERS = 100;

const newId = () => crypto.randomBytes(9).toString('base64url');

function cleanName(name) {
  return String(name || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

function cleanAvatar(avatar) {
  const a = String(avatar || '').trim();
  return a && [...a].length <= 4 ? a : '🛡️';
}

class Game {
  /**
   * @param {object} o
   * @param {string} o.code
   * @param {object} o.set        loaded verse set
   * @param {object} o.settings
   * @param {import('socket.io').Server} o.io
   */
  constructor({ code, set, settings, io }) {
    this.code = code;
    this.set = set;
    this.settings = settings;
    this.io = io;
    this.hostToken = newId();
    this.hostSocketId = null;
    this.hostPlayerId = null;
    this.hostTabId = null; // browser tab the host is using, so a stale tab can't take hosting back
    this.players = new Map();
    this.sockets = new Map(); // socketId -> { playerId, isHost }
    this.phase = 'lobby';
    this.questions = [];
    this.qIndex = -1;
    this.timer = null;
    this.phaseEndsAt = 0;
    this.questionStartedAt = 0;
    this.lastReveal = null;
    this.lastActivity = Date.now();
    this.createdAt = Date.now();
    this.emptySince = 0; // when the last connection left; 0 while anyone is connected
    this.actingHostId = null; // player running the game while the host is away
    this.hostTimer = null;
    this.handoffDue = false; // the host has been gone long enough to hand control on
  }

  // ---------- connection management ----------

  /** Is this tab the host's, or is the host's own connection gone (so any host tab may resume)? */
  isHostTab(tabId) {
    if (!this.hostSocketId || !this.io.sockets.sockets.has(this.hostSocketId)) return true;
    return typeof tabId === 'string' && !!tabId && tabId.slice(0, 64) === this.hostTabId;
  }

  attachHost(socket, tabId = null) {
    // The host opened the game in another tab or browser window: retire the old one.
    const old = this.hostSocketId && this.hostSocketId !== socket.id && this.io.sockets.sockets.get(this.hostSocketId);
    if (old) {
      this.sockets.delete(old.id);
      old.leave(this.code);
      old.data.code = null;
      old.emit('replaced');
    }
    this.hostTabId = typeof tabId === 'string' && tabId ? tabId.slice(0, 64) : null;
    clearTimeout(this.hostTimer);
    this.handoffDue = false;
    const acting = this.actingHostId && this.players.get(this.actingHostId);
    this.actingHostId = null;
    if (acting && acting.connected) this.io.to(acting.socketId).emit('host', { msg: 'The host is back.' });
    this.hostSocketId = socket.id;
    this.emptySince = 0;
    this.sockets.set(socket.id, { playerId: this.hostPlayerId, isHost: true });
    socket.join(this.code);
    socket.data.code = this.code;
    socket.data.isHost = true;
    socket.data.playerId = this.hostPlayerId;
    if (this.hostPlayerId) {
      const p = this.players.get(this.hostPlayerId);
      if (p) {
        p.socketId = socket.id;
        p.connected = true;
      }
    }
    this.touch();
  }

  /** Add (or re-attach) a player. Returns { ok, playerId } or { ok:false, error }. */
  join(socket, { name, avatar, playerId }) {
    const existing = playerId && this.players.get(playerId);
    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      clearTimeout(existing.dropTimer);
      if (name && this.phase === 'lobby') {
        const n = cleanName(name);
        if (n && !this.nameTaken(n, existing.id)) existing.name = n;
      }
      if (avatar && this.phase === 'lobby') existing.avatar = cleanAvatar(avatar);
      this.bindSocket(socket, existing.id);
      this.broadcast();
      return { ok: true, playerId: existing.id, rejoined: true };
    }
    const n = cleanName(name);
    if (!n) return { ok: false, error: 'Please enter a name.' };
    if (this.nameTaken(n)) return { ok: false, error: 'That name is taken. Try another!' };
    if (this.players.size >= MAX_PLAYERS) return { ok: false, error: 'This game is full.' };
    const p = {
      id: newId(),
      name: n,
      avatar: cleanAvatar(avatar),
      socketId: socket.id,
      connected: true,
      joinedLate: this.phase !== 'lobby',
      ...Game.freshStats(),
    };
    this.players.set(p.id, p);
    this.bindSocket(socket, p.id);
    this.broadcast();
    return { ok: true, playerId: p.id };
  }

  static freshStats() {
    return {
      score: 0,
      streak: 0,
      bestStreak: 0,
      correct: 0,
      correctTimeMs: 0,
      answers: {},
      missed: [],
      rank: 0,
      prevRank: 0,
      lastPoints: null,
    };
  }

  bindSocket(socket, playerId) {
    const isHost = socket.id === this.hostSocketId;
    this.sockets.set(socket.id, { playerId, isHost });
    socket.join(this.code);
    socket.data.code = this.code;
    socket.data.playerId = playerId;
    this.emptySince = 0;
    if (this.handoffDue && !this.actingHostId) this.pickActingHost();
    this.touch();
  }

  nameTaken(name, exceptId) {
    const lower = name.toLowerCase();
    for (const p of this.players.values()) {
      if (p.id !== exceptId && p.name.toLowerCase() === lower) return true;
    }
    return false;
  }

  disconnect(socket) {
    const info = this.sockets.get(socket.id);
    this.sockets.delete(socket.id);
    if (!info) return;
    if (info.isHost && this.hostSocketId === socket.id) {
      this.hostSocketId = null;
      clearTimeout(this.hostTimer);
      this.hostTimer = setTimeout(() => {
        this.handoffDue = true;
        this.pickActingHost();
        this.broadcast();
      }, HOST_HANDOFF_MS);
    }
    const p = info.playerId && this.players.get(info.playerId);
    if (p && p.socketId === socket.id) {
      p.connected = false;
      if (p.id === this.actingHostId) {
        this.actingHostId = null;
        this.pickActingHost();
      }
      if (this.phase === 'lobby' && p.id !== this.hostPlayerId) {
        p.dropTimer = setTimeout(() => {
          if (!p.connected && this.phase === 'lobby') {
            this.players.delete(p.id);
            this.broadcast();
          }
        }, LOBBY_DROP_MS);
      }
    }
    if (this.connectedCount() === 0 && !this.emptySince) this.emptySince = Date.now();
    this.broadcast();
    if (this.phase === 'question') this.checkAllAnswered();
  }

  /** The host is away: let the earliest-joined connected player run the game. */
  pickActingHost() {
    if (this.hostSocketId || !this.handoffDue) return;
    for (const p of this.players.values()) {
      if (p.connected && p.id !== this.hostPlayerId && this.sockets.has(p.socketId)) {
        this.actingHostId = p.id;
        this.io.to(p.socketId).emit('host', { msg: "The host disconnected. You're running the game now." });
        return;
      }
    }
    this.actingHostId = null;
  }

  /** May this socket use host controls? The host, or the acting host while the host is away. */
  canHost(socketId) {
    if (socketId === this.hostSocketId) return true;
    if (this.hostSocketId || !this.actingHostId) return false;
    const p = this.players.get(this.actingHostId);
    return !!p && p.socketId === socketId;
  }

  kick(playerId) {
    const p = this.players.get(playerId);
    if (!p || p.id === this.hostPlayerId) return;
    clearTimeout(p.dropTimer);
    this.players.delete(playerId);
    if (p.id === this.actingHostId) {
      this.actingHostId = null;
      this.pickActingHost();
    }
    if (p.socketId) {
      this.io.to(p.socketId).emit('kicked');
      this.sockets.delete(p.socketId);
      const s = this.io.sockets.sockets.get(p.socketId);
      if (s) {
        s.leave(this.code);
        s.data.code = null;
      }
    }
    this.broadcast();
  }

  connectedCount() {
    let n = 0;
    for (const s of this.sockets.keys()) if (this.io.sockets.sockets.has(s)) n++;
    return n;
  }

  touch() {
    this.lastActivity = Date.now();
  }

  // ---------- flow ----------

  start() {
    if (this.phase !== 'lobby' && this.phase !== 'podium') return { ok: false, error: 'Game already running.' };
    if (this.players.size === 0) return { ok: false, error: 'Wait for at least one player to join.' };
    this.questions = buildQuestions(this.set, this.settings);
    this.qIndex = -1;
    for (const p of this.players.values()) Object.assign(p, Game.freshStats());
    this.next();
    return { ok: true };
  }

  /** Host pressed "next" (or an auto timer fired). */
  next() {
    this.touch();
    switch (this.phase) {
      case 'lobby':
      case 'leaderboard':
        return this.toGetReady();
      case 'question':
        return this.toReveal();
      case 'reveal':
        return this.qIndex >= this.questions.length - 1 ? this.toPodium() : this.toLeaderboard();
      case 'getready':
        return this.toQuestion();
      default:
        return undefined;
    }
  }

  setPhase(phase, ms, then) {
    clearTimeout(this.timer);
    this.phase = phase;
    this.phaseEndsAt = ms ? Date.now() + ms : 0;
    if (ms && then) this.timer = setTimeout(then, ms);
    this.broadcast();
  }

  toGetReady() {
    this.qIndex++;
    this.setPhase('getready', GET_READY_MS, () => this.toQuestion());
  }

  toQuestion() {
    this.questionStartedAt = Date.now();
    this.setPhase('question', this.settings.timeLimit * 1000, () => this.toReveal());
  }

  isDouble(i = this.qIndex) {
    return !!this.settings.doubleFinal && i === this.questions.length - 1 && this.questions.length > 1;
  }

  answer(playerId, { qIndex, choice }) {
    if (this.phase !== 'question' || qIndex !== this.qIndex) return { ok: false };
    const p = this.players.get(playerId);
    if (!p || p.answers[this.qIndex]) return { ok: false };
    const c = Number(choice);
    if (!Number.isInteger(c) || c < 0 || c > 3) return { ok: false };
    p.answers[this.qIndex] = { choice: c, elapsedMs: Date.now() - this.questionStartedAt };
    this.touch();
    this.io.to(this.code).emit('progress', this.progress());
    this.checkAllAnswered();
    return { ok: true };
  }

  progress() {
    let answered = 0;
    let total = 0;
    for (const p of this.players.values()) {
      if (p.connected || p.answers[this.qIndex]) total++;
      if (p.answers[this.qIndex]) answered++;
    }
    return { answered, total };
  }

  checkAllAnswered() {
    if (this.phase !== 'question') return;
    const { answered, total } = this.progress();
    if (total > 0 && answered >= total) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.toReveal(), 700);
    }
  }

  toReveal() {
    if (this.phase !== 'question') return;
    const q = this.questions[this.qIndex];
    const limitMs = this.settings.timeLimit * 1000;
    const counts = [0, 0, 0, 0];
    for (const p of this.players.values()) p.prevRank = p.rank;
    for (const p of this.players.values()) {
      const a = p.answers[this.qIndex];
      if (a) counts[a.choice]++;
      const correct = !!a && a.choice === q.correctIndex;
      p.streak = correct ? p.streak + 1 : 0;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      const pts = scoreAnswer({
        correct,
        elapsedMs: a ? a.elapsedMs : limitMs,
        limitMs,
        streak: p.streak,
        multiplier: this.isDouble() ? 2 : 1,
      });
      p.score += pts.total;
      if (correct) {
        p.correct++;
        p.correctTimeMs += a.elapsedMs;
      } else if (!p.missed.some((m) => m.ref === q.ref)) {
        p.missed.push({ ref: q.ref, text: q.text, translation: q.translation });
      }
      p.lastPoints = { answered: !!a, choice: a ? a.choice : null, correct, ...pts, streak: p.streak };
    }
    this.rank();
    this.lastReveal = { counts };
    const auto = this.settings.autoAdvance ? AUTO_REVEAL_MS : 0;
    this.setPhase('reveal', auto, () => this.next());
  }

  rank() {
    const sorted = this.sortedPlayers();
    let rank = 0;
    let prevScore = null;
    sorted.forEach((p, i) => {
      if (p.score !== prevScore) rank = i + 1;
      p.rank = rank;
      prevScore = p.score;
    });
    return sorted;
  }

  sortedPlayers() {
    return [...this.players.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  toLeaderboard() {
    const auto = this.settings.autoAdvance ? AUTO_LEADERBOARD_MS : 0;
    this.setPhase('leaderboard', auto, () => this.next());
  }

  toPodium() {
    this.setPhase('podium', 0);
  }

  backToLobby() {
    clearTimeout(this.timer);
    this.qIndex = -1;
    this.questions = [];
    for (const p of this.players.values()) Object.assign(p, Game.freshStats());
    // Drop players who left during the game
    for (const p of [...this.players.values()]) {
      if (!p.connected && p.id !== this.hostPlayerId) this.players.delete(p.id);
    }
    this.setPhase('lobby', 0);
  }

  destroy() {
    clearTimeout(this.timer);
    clearTimeout(this.hostTimer);
    for (const p of this.players.values()) clearTimeout(p.dropTimer);
    this.io.to(this.code).emit('ended');
  }

  // ---------- views ----------

  publicPlayer(p) {
    return { id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank: p.rank, connected: p.connected };
  }

  leaderboard(limit = 5) {
    const sorted = this.sortedPlayers();
    const rows = sorted.slice(0, limit).map((p) => ({
      ...this.publicPlayer(p),
      prevRank: p.prevRank,
      streak: p.streak,
      gained: p.lastPoints ? p.lastPoints.total : 0,
    }));
    let climber = null;
    if (this.qIndex > 0) {
      for (const p of sorted) {
        const climb = (p.prevRank || sorted.length) - p.rank;
        if (climb >= 2 && (!climber || climb > climber.climb)) {
          climber = { name: p.name, avatar: p.avatar, climb };
        }
      }
    }
    return { rows, climber };
  }

  meView(p) {
    if (!p) return null;
    const sorted = this.sortedPlayers();
    const idx = sorted.indexOf(p);
    let ahead = null;
    for (let i = idx - 1; i >= 0; i--) {
      if (sorted[i].score > p.score) {
        ahead = { name: sorted[i].name, gap: sorted[i].score - p.score };
        break;
      }
    }
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      rank: p.rank,
      streak: p.streak,
      ahead,
      answered: this.qIndex >= 0 && !!p.answers[this.qIndex],
      myChoice: this.qIndex >= 0 && p.answers[this.qIndex] ? p.answers[this.qIndex].choice : null,
    };
  }

  podium() {
    const qCount = this.questions.length || 1;
    return this.sortedPlayers().map((p) => ({
      ...this.publicPlayer(p),
      accuracy: Math.round((100 * p.correct) / qCount),
      correct: p.correct,
      avgTime: p.correct ? +(p.correctTimeMs / p.correct / 1000).toFixed(1) : null,
      bestStreak: p.bestStreak,
    }));
  }

  viewFor(socketId) {
    const info = this.sockets.get(socketId) || {};
    const isHost = this.canHost(socketId);
    const p = info.playerId ? this.players.get(info.playerId) : null;
    const q = this.questions[this.qIndex];
    const now = Date.now();
    const v = {
      code: this.code,
      phase: this.phase,
      isHost,
      mode: this.settings.mode,
      setName: this.set.name,
      groupNames: this.groupNames(),
      translation: this.set.translation,
      copyright: this.set.copyright || '',
      qIndex: this.qIndex,
      qCount: this.questions.length || this.settings.count,
      timeLimit: this.settings.timeLimit,
      autoAdvance: !!this.settings.autoAdvance,
      remainingMs: this.phaseEndsAt ? Math.max(0, this.phaseEndsAt - now) : 0,
      playerCount: this.players.size,
      me: this.meView(p),
    };
    if (this.phase === 'lobby') {
      v.players = [...this.players.values()].map((x) => this.publicPlayer(x));
    }
    if (q && this.phase === 'getready') {
      v.question = { index: this.qIndex, type: q.type, double: this.isDouble() };
    }
    if (q && (this.phase === 'question' || this.phase === 'reveal')) {
      v.question = {
        index: this.qIndex,
        type: q.type,
        prompt: q.prompt,
        choices: q.choices,
        double: this.isDouble(),
      };
      v.progress = this.progress();
    }
    if (q && this.phase === 'reveal') {
      Object.assign(v.question, { correctIndex: q.correctIndex, ref: q.ref, text: q.text, translation: q.translation });
      v.counts = this.lastReveal.counts;
      v.result = p ? p.lastPoints : null;
      v.leaderboard = this.leaderboard(5);
    }
    if (this.phase === 'leaderboard') v.leaderboard = this.leaderboard(5);
    if (this.phase === 'podium') {
      v.podium = this.podium();
      if (p) {
        v.missed = p.missed;
        v.myStats = v.podium.find((x) => x.id === p.id);
      }
    }
    return v;
  }

  groupNames() {
    const g = this.settings.groups;
    if (!g || !g.length || g.length === this.set.groups.length) return 'All verses';
    return this.set.groups.filter((x) => g.includes(x.id)).map((x) => x.name).join(' · ');
  }

  broadcast() {
    for (const sid of this.sockets.keys()) {
      const s = this.io.sockets.sockets.get(sid);
      if (s) s.emit('state', this.viewFor(sid));
    }
  }
}

module.exports = { Game, cleanName, MAX_PLAYERS };
