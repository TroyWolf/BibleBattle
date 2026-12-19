'use strict';
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { Rooms } = require('./src/rooms');
const { listSets, getSet } = require('./src/sets');

// Pure modules the browser shares with the server (Training Camp runs client-side).
const SHARED_LIBS = new Set(['refs', 'questions', 'training']);

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return null;
}

/** The site's own absolute base URL, for link previews: PUBLIC_URL, else the request's host. */
function siteBase(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  return `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
}

/** Base URL phones should use to join (localhost is useless to a phone). */
function publicBase(req, port) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const host = req.get('host') || `localhost:${port}`;
  const proto = req.get('x-forwarded-proto') || req.protocol;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host)) {
    const ip = lanAddress();
    if (ip) return `${proto}://${ip}:${port}`;
  }
  return `${proto}://${host}`;
}

function createServer({ port = 3000 } = {}) {
  const app = express();
  app.set('trust proxy', true);
  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });
  const rooms = new Rooms(io);

  // index.html is served through here so link-preview tags get absolute URLs (crawlers require them).
  const indexHtml = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
  const sendIndex = (req, res) => {
    const base = siteBase(req).replace(/[<>"&]/g, '');
    res.type('html').set('Cache-Control', 'no-cache').send(indexHtml.replaceAll('__BASE_URL__', base));
  };
  app.get(['/', '/index.html'], sendIndex);

  app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: '1h' }));

  app.get('/api/sets', (req, res) => res.json(listSets()));

  // A whole verse set, for solo Training Camp in the browser.
  app.get('/api/sets/:id', (req, res) => {
    const set = getSet(String(req.params.id));
    if (!set) return res.status(404).json({ error: 'Unknown verse set.' });
    const { verses, ...raw } = set; // the raw file shape: groups with their verses
    res.set('Cache-Control', 'public, max-age=3600').json(raw);
  });

  app.get('/lib/:name.js', (req, res) => {
    const name = String(req.params.name);
    if (!SHARED_LIBS.has(name)) return res.status(404).end();
    res.type('application/javascript').set('Cache-Control', 'public, max-age=3600');
    res.sendFile(path.join(__dirname, 'src', `${name}.js`));
  });

  app.get('/api/join-url/:code', (req, res) => {
    const code = String(req.params.code).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    res.json({ url: `${publicBase(req, port)}/?code=${code}` });
  });

  app.get('/qr/:code.svg', async (req, res) => {
    const code = String(req.params.code).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    const svg = await QRCode.toString(`${publicBase(req, port)}/?code=${code}`, {
      type: 'svg',
      margin: 1,
      color: { dark: '#0b1030', light: '#ffffff' },
    });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  });

  app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.games.size }));

  io.on('connection', (socket) => {
    const ack = (cb, data) => typeof cb === 'function' && cb(data);
    const game = () => rooms.get(socket.data.code);
    const leaveCurrent = () => {
      const g = game();
      if (g) {
        g.disconnect(socket);
        socket.leave(g.code);
      }
      socket.data.code = null;
    };

    socket.on('host:create', (settings, cb) => {
      leaveCurrent();
      ack(cb, rooms.create(socket, settings || {}));
    });

    socket.on('host:resume', ({ code, hostToken, tabId, takeover } = {}, cb) => {
      const g = rooms.get(code);
      if (!g) return ack(cb, { ok: false, gone: true, error: 'Game not found.' });
      if (g.hostToken !== hostToken) return ack(cb, { ok: false, error: 'Game not found.' });
      // A tab reconnecting after another tab took over hosting must not grab it back
      // while that tab is still connected. A freshly opened tab (`takeover`) always wins.
      if (!takeover && !g.isHostTab(tabId)) return ack(cb, { ok: false, replaced: true });
      leaveCurrent();
      g.attachHost(socket, tabId);
      g.broadcast();
      ack(cb, { ok: true, code: g.code, playerId: g.hostPlayerId });
    });

    socket.on('player:check', ({ code } = {}, cb) => {
      const g = rooms.get(code);
      ack(cb, g ? { ok: true, phase: g.phase, setName: g.set.name } : { ok: false, error: 'No game with that code.' });
    });

    socket.on('player:join', ({ code, name, avatar, playerId } = {}, cb) => {
      const g = rooms.get(code);
      if (!g) return ack(cb, { ok: false, gone: true, error: 'No game with that code. Check it and try again.' });
      if (socket.data.code !== g.code) leaveCurrent();
      ack(cb, { ...g.join(socket, { name, avatar, playerId }), code: g.code });
    });

    socket.on('player:answer', (data = {}, cb) => {
      const g = game();
      if (!g || !socket.data.playerId) return ack(cb, { ok: false });
      ack(cb, g.answer(socket.data.playerId, data));
    });

    const hostOnly = (fn) => (data, cb) => {
      const g = game();
      if (!g || !g.canHost(socket.id)) return ack(cb, { ok: false, error: 'Only the host can do that.' });
      ack(cb, fn(g, data || {}) || { ok: true });
    };

    socket.on('host:start', hostOnly((g) => g.start()));
    socket.on('host:next', hostOnly((g) => (g.phase === 'lobby' ? g.start() : g.next())));
    socket.on('host:kick', hostOnly((g, { playerId }) => g.kick(playerId)));
    socket.on('host:lobby', hostOnly((g) => g.backToLobby()));
    socket.on(
      'host:end',
      hostOnly((g) => {
        g.destroy();
        rooms.games.delete(g.code);
      })
    );

    socket.on('leave', () => leaveCurrent());
    socket.on('disconnect', () => {
      const g = game();
      if (g) g.disconnect(socket);
    });
  });

  return { app, server, io, rooms, port };
}

if (require.main === module) {
  const port = +process.env.PORT || 3000;
  const { server } = createServer({ port });
  server.listen(port, () => {
    const ip = lanAddress();
    console.log(`⚔️  Bible Battle running at http://localhost:${port}`);
    if (ip) console.log(`📱 Phones on your Wi-Fi can join at http://${ip}:${port}`);
  });
}

module.exports = { createServer };
