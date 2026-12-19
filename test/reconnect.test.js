'use strict';
// Short timings so the reconnect paths can be exercised quickly. Set before the
// server modules load, since they read these once.
process.env.LOBBY_DROP_MS = '300';
process.env.HOST_HANDOFF_MS = '300';
process.env.EMPTY_ROOM_MS = '500';

const test = require('node:test');
const assert = require('node:assert');
const { io: ioc } = require('socket.io-client');
const { createServer } = require('../server');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (s, ev, data) => new Promise((res) => s.emit(ev, data, res));

function client(url) {
  const s = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.last = null;
  s.on('state', (st) => { s.last = st; });
  s.hostMsgs = [];
  s.on('host', (m) => s.hostMsgs.push(m.msg));
  return s;
}
function waitFor(s, pred, ms = 5000) {
  return new Promise((resolve, reject) => {
    if (s.last && pred(s.last)) return resolve(s.last);
    const t = setTimeout(() => { s.off('state', on); reject(new Error(`timeout; last phase=${s.last && s.last.phase}`)); }, ms);
    const on = (st) => { if (pred(st)) { clearTimeout(t); s.off('state', on); resolve(st); } };
    s.on('state', on);
  });
}
async function until(pred, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error('condition not met');
    await sleep(20);
  }
}

async function setup() {
  const { server, rooms } = createServer({ port: 0 });
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const sockets = [];
  const connect = async () => {
    const s = client(url);
    sockets.push(s);
    await new Promise((r) => s.on('connect', r));
    return s;
  };
  const teardown = async () => {
    sockets.forEach((s) => s.disconnect());
    rooms.close();
    await new Promise((r) => server.close(r));
  };
  return { rooms, connect, teardown };
}

test('empty-room grace counts from when the room emptied, not from last activity', async () => {
  const { rooms, connect, teardown } = await setup();
  try {
    const host = await connect();
    const created = await call(host, 'host:create', { setId: 'emaw', mode: 'play', name: 'Hal' });
    assert.ok(created.ok);
    const g = rooms.get(created.code);
    g.lastActivity = Date.now() - 10 * 60 * 1000; // host sat alone in the lobby a long time

    host.disconnect(); // ...then switched apps to share the link
    await until(() => g.connectedCount() === 0);
    rooms.sweep();
    assert.ok(rooms.get(created.code), 'room survives right after emptying');

    // The host comes back within the grace period and is still the host.
    const back = await connect();
    const res = await call(back, 'host:resume', { code: created.code, hostToken: created.hostToken });
    assert.ok(res.ok);
    assert.equal(g.emptySince, 0);
    const st = await waitFor(back, (s) => s.isHost);
    assert.equal(st.me.name, 'Hal');

    // Empty for longer than EMPTY_ROOM_MS: the room is swept.
    back.disconnect();
    await until(() => g.connectedCount() === 0);
    await sleep(600);
    rooms.sweep();
    assert.equal(rooms.get(created.code), undefined);

    // Resuming or joining a room that's gone says so.
    const late = await connect();
    const r1 = await call(late, 'host:resume', { code: created.code, hostToken: created.hostToken });
    assert.equal(r1.gone, true);
    const r2 = await call(late, 'player:join', { code: created.code, name: 'Ace' });
    assert.equal(r2.gone, true);
  } finally {
    await teardown();
  }
});

test('a player whose lobby seat expired rejoins under the same name', async () => {
  const { connect, teardown } = await setup();
  try {
    const host = await connect();
    const created = await call(host, 'host:create', { setId: 'emaw', mode: 'screen' });
    const p = await connect();
    const joined = await call(p, 'player:join', { code: created.code, name: 'Ace', avatar: '🦁' });
    assert.ok(joined.ok);
    await waitFor(host, (s) => s.players.length === 1);

    p.disconnect();
    await waitFor(host, (s) => s.players.length === 0); // dropped after LOBBY_DROP_MS

    const back = await connect();
    const res = await call(back, 'player:join', { code: created.code, playerId: joined.playerId, name: 'Ace', avatar: '🦁' });
    assert.ok(res.ok, res.error);
    assert.notEqual(res.playerId, joined.playerId);
    const st = await waitFor(host, (s) => s.players.length === 1);
    assert.equal(st.players[0].name, 'Ace');
  } finally {
    await teardown();
  }
});

test('host controls pass to a player while the host is away, and come back', async () => {
  const { rooms, connect, teardown } = await setup();
  try {
    const host = await connect();
    const created = await call(host, 'host:create', { setId: 'emaw', mode: 'play', name: 'Hal', autoAdvance: false });
    const ace = await connect();
    const bea = await connect();
    assert.ok((await call(ace, 'player:join', { code: created.code, name: 'Ace' })).ok);
    assert.ok((await call(bea, 'player:join', { code: created.code, name: 'Bea' })).ok);
    await waitFor(host, (s) => s.players.length === 3);

    host.disconnect();
    await sleep(100);
    assert.equal((await call(ace, 'host:start')).ok, false, 'no handoff during the grace period');

    // After HOST_HANDOFF_MS the earliest-joined player gets control.
    await waitFor(ace, (s) => s.isHost && !!s.me);
    assert.equal(bea.last.isHost, false);
    assert.match(ace.hostMsgs.at(-1), /running the game/);
    assert.ok((await call(ace, 'host:start')).ok);
    await waitFor(bea, (s) => s.phase === 'getready');
    assert.equal((await call(bea, 'host:next')).ok, false);

    // The acting host drops too: control moves on right away.
    ace.disconnect();
    await waitFor(bea, (s) => s.isHost);
    assert.ok((await call(bea, 'host:next')).ok);

    // The real host comes back and takes control again.
    const back = await connect();
    assert.ok((await call(back, 'host:resume', { code: created.code, hostToken: created.hostToken })).ok);
    await waitFor(back, (s) => s.isHost && s.me && s.me.name === 'Hal');
    await waitFor(bea, (s) => !s.isHost);
    assert.match(bea.hostMsgs.at(-1), /host is back/);
    assert.equal((await call(bea, 'host:next')).ok, false);
    assert.ok((await call(back, 'host:next')).ok);
    assert.equal(rooms.get(created.code).actingHostId, null);
  } finally {
    await teardown();
  }
});

test('host reopening the game in a new tab or window takes hosting back; the old tab stays out', async () => {
  const { rooms, connect, teardown } = await setup();
  try {
    const tabA = await connect();
    const created = await call(tabA, 'host:create', { setId: 'emaw', mode: 'play', name: 'Hal', autoAdvance: false, tabId: 'tab-a' });
    assert.ok(created.ok);
    const ace = await connect();
    assert.ok((await call(ace, 'player:join', { code: created.code, name: 'Ace' })).ok);
    await waitFor(tabA, (s) => s.players.length === 2);

    // While tab A still looks connected, a newly opened tab B takes over.
    const replaced = new Promise((r) => tabA.once('replaced', r));
    const tabB = await connect();
    const res = await call(tabB, 'host:resume', { code: created.code, hostToken: created.hostToken, tabId: 'tab-b', takeover: true });
    assert.ok(res.ok);
    await replaced;
    const st = await waitFor(tabB, (s) => s.isHost && s.me && s.me.name === 'Hal');
    assert.equal(st.players.length, 2, 'same host player, no duplicate');
    assert.equal((await call(tabA, 'host:start')).ok, false, 'old tab lost host controls');

    // Tab A reconnecting on its own can't grab hosting back while B is connected...
    const tabA2 = await connect();
    const back = await call(tabA2, 'host:resume', { code: created.code, hostToken: created.hostToken, tabId: 'tab-a', takeover: false });
    assert.equal(back.replaced, true);
    assert.ok((await call(tabB, 'host:start')).ok);

    // ...but once B is gone, it can.
    tabB.disconnect();
    await until(() => !rooms.get(created.code).hostSocketId);
    const again = await call(tabA2, 'host:resume', { code: created.code, hostToken: created.hostToken, tabId: 'tab-a', takeover: false });
    assert.ok(again.ok);
    await waitFor(tabA2, (s) => s.isHost);
  } finally {
    await teardown();
  }
});
