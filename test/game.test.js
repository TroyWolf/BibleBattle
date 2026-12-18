'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { io: ioc } = require('socket.io-client');
const { createServer } = require('../server');
const { getSet } = require('../src/sets');

const set = getSet('emaw');
const refByText = new Map(set.verses.map((v) => [v.text, v.ref]));

function client(url) {
  const s = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.last = null;
  s.on('state', (st) => { s.last = st; if (process.env.DBG) console.log('state', s.id, st.phase, st.qIndex); });
  return s;
}
const call = (s, ev, data) => new Promise((res) => s.emit(ev, data, res));
function waitFor(s, pred, ms = 8000) {
  return new Promise((resolve, reject) => {
    if (s.last && pred(s.last)) return resolve(s.last);
    const t = setTimeout(() => { s.off('state', on); reject(new Error(`timeout; last phase=${s.last && s.last.phase}`)); }, ms);
    const on = (st) => { if (pred(st)) { clearTimeout(t); s.off('state', on); resolve(st); } };
    s.on('state', on);
  });
}

test('full game: lobby → questions → podium, with scoring, rejoin and early round end', { timeout: 60000 }, async () => {
  const { server, rooms } = createServer({ port: 0 });
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const host = client(url);
  const bots = ['Ace', 'Bea', 'Cal'].map(() => client(url));
  try {
    await Promise.all([host, ...bots].map((s) => new Promise((r) => s.on('connect', r))));
    const created = await call(host, 'host:create', { setId: 'emaw', groups: ['walking-with-god'], count: 5, timeLimit: 10, mode: 'screen', autoAdvance: false });
    assert.ok(created.ok);
    assert.match(created.code, /^[BCDFGHJKMNPQRSTVWXZ]{4}$/);

    // Bad code / duplicate names are rejected
    assert.equal((await call(bots[0], 'player:join', { code: 'ZZZZ', name: 'x' })).ok, false);
    const ids = [];
    for (const [i, name] of ['Ace', 'Bea', 'Cal'].entries()) {
      const r = await call(bots[i], 'player:join', { code: created.code.toLowerCase(), name, avatar: '🦁' });
      assert.ok(r.ok, r.error);
      ids.push(r.playerId);
    }
    assert.equal((await call(host, 'player:join', { code: created.code, name: 'ace' })).ok, false, 'case-insensitive dupes rejected');
    const lobby = await waitFor(host, (s) => s.phase === 'lobby' && s.players.length === 3);
    assert.equal(lobby.isHost, true);
    assert.equal(lobby.me, null, 'big-screen host is not a player');

    // Players cannot drive the game
    assert.equal((await call(bots[0], 'host:start')).ok, false);
    assert.ok((await call(host, 'host:start')).ok);

    let rejoined = false;
    for (let q = 0; q < 5; q++) {
      const st = await waitFor(bots[0], (s) => s.phase === 'question' && s.qIndex === q);
      assert.equal(st.question.correctIndex, undefined, 'answer is never sent before reveal');
      assert.equal(st.question.choices.length, 4);
      const correct = st.question.choices.indexOf(refByText.get(st.question.prompt));
      assert.ok(correct >= 0);

      if (q === 1 && !rejoined) {
        // Bea drops and comes back mid-game with her player id
        const before = (await waitFor(bots[1], (s) => s.qIndex === q)).me.score;
        bots[1].disconnect();
        bots[1] = client(url);
        await new Promise((r) => bots[1].on('connect', r));
        const r = await call(bots[1], 'player:join', { code: created.code, playerId: ids[1] });
        assert.ok(r.ok && r.rejoined);
        const back = await waitFor(bots[1], (s) => s.phase === 'question');
        assert.equal(back.me.score, before, 'score kept after rejoin');
        rejoined = true;
      }

      // Ace: correct, Bea: correct, Cal: wrong. Everyone answers, so the round ends early.
      const t0 = Date.now();
      assert.ok((await call(bots[0], 'player:answer', { qIndex: q, choice: correct })).ok);
      assert.equal((await call(bots[0], 'player:answer', { qIndex: q, choice: correct })).ok, false, 'no double answers');
      await new Promise((r) => setTimeout(r, 150));
      assert.ok((await call(bots[1], 'player:answer', { qIndex: q, choice: correct })).ok);
      assert.ok((await call(bots[2], 'player:answer', { qIndex: q, choice: (correct + 1) % 4 })).ok);

      const rev = await waitFor(host, (s) => s.phase === 'reveal' && s.qIndex === q);
      assert.ok(Date.now() - t0 < 3000, 'round ended early once everyone answered');
      assert.equal(rev.question.correctIndex, correct);
      assert.equal(rev.counts.reduce((a, b) => a + b, 0), 3);
      const ace = await waitFor(bots[0], (s) => s.phase === 'reveal' && s.qIndex === q);
      assert.equal(ace.result.correct, true);
      assert.equal(ace.result.streak, q + 1);
      assert.ok(ace.result.base > 900, `fast answer scores high (${ace.result.base})`);
      if (q === 4) assert.equal(ace.result.base, ace.result.total - ace.result.bonus);
      const cal = await waitFor(bots[2], (s) => s.phase === 'reveal' && s.qIndex === q);
      assert.equal(cal.result.correct, false);
      assert.equal(cal.result.total, 0);

      assert.ok((await call(host, 'host:next')).ok);
      if (q < 4) {
        const lb = await waitFor(host, (s) => s.phase === 'leaderboard');
        assert.equal(lb.leaderboard.rows[0].name, 'Ace', 'fastest correct player leads');
        assert.ok((await call(host, 'host:next')).ok);
      }
    }

    const pod = await waitFor(host, (s) => s.phase === 'podium');
    assert.deepEqual(pod.podium.map((p) => p.name), ['Ace', 'Bea', 'Cal']);
    assert.equal(pod.podium[0].accuracy, 100);
    assert.equal(pod.podium[2].score, 0);
    // Double points finale is on by default: Ace's last question counted double.
    const calPod = await waitFor(bots[2], (s) => s.phase === 'podium');
    assert.ok(calPod.missed.length >= 1, 'missed verses listed for review');
    assert.equal(calPod.myStats.bestStreak, 0);

    // Play again returns everyone to the lobby with scores reset
    assert.ok((await call(host, 'host:lobby')).ok);
    const again = await waitFor(bots[0], (s) => s.phase === 'lobby');
    assert.equal(again.me.score, 0);

    // Kick
    assert.ok((await call(host, 'host:kick', { playerId: ids[2] })).ok);
    await waitFor(host, (s) => s.phase === 'lobby' && s.players.length === 2);
  } finally {
    [host, ...bots].forEach((s) => s.disconnect());
    rooms.close();
    await new Promise((r) => server.close(r));
  }
});

test('phones-only mode: host plays as a player', { timeout: 30000 }, async () => {
  const { server, rooms } = createServer({ port: 0 });
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const host = client(url);
  try {
    await new Promise((r) => host.on('connect', r));
    const created = await call(host, 'host:create', { setId: 'emaw', count: 5, timeLimit: 10, mode: 'play', name: 'Hosty', avatar: '👑' });
    assert.ok(created.ok);
    assert.ok(created.playerId);
    const st = await waitFor(host, (s) => s.phase === 'lobby' && s.players.length === 1);
    assert.equal(st.isHost, true);
    assert.equal(st.me.name, 'Hosty');
    assert.ok((await call(host, 'host:start')).ok);
    const q = await waitFor(host, (s) => s.phase === 'question');
    assert.ok((await call(host, 'player:answer', { qIndex: q.qIndex, choice: 0 })).ok);
    await waitFor(host, (s) => s.phase === 'reveal');
    // Host reconnects with token and keeps both roles
    host.disconnect();
    const h2 = client(url);
    await new Promise((r) => h2.on('connect', r));
    const r = await call(h2, 'host:resume', { code: created.code, hostToken: created.hostToken });
    assert.ok(r.ok);
    const back = await waitFor(h2, (s) => s.phase === 'reveal');
    assert.equal(back.isHost, true);
    assert.equal(back.me.name, 'Hosty');
    assert.ok((await call(h2, 'host:next')).ok);
    h2.disconnect();
  } finally {
    host.disconnect();
    rooms.close();
    await new Promise((r) => server.close(r));
  }
});
