/* Bible Battle client */
(function () {
  'use strict';

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const app = $('#app');
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ordinal = (n) => {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  const fmt = (n) => Number(n || 0).toLocaleString();
  // Keep "3:16-17" together so references never wrap at the hyphen.
  const refHtml = (ref) => {
    const m = /^(.*\S)\s+(\d+:[\d-]+)$/.exec(String(ref));
    return m ? `${esc(m[1])} <span class="nw">${esc(m[2])}</span>` : esc(ref);
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const { sfx } = window.Sound;

  const AVATARS = ['🦁', '🐑', '🕊️', '🦅', '🐟', '🐻', '🐺', '🦊', '🐯', '🐴', '🐫', '🦉', '🐝', '🐢', '🦌', '🐘', '🐳', '🦖', '⚔️', '🛡️', '👑', '🔥', '⚡', '🏹', '📜', '🗡️', '⛵', '🍇', '🌟', '🎺'];
  const ADJ = ['Mighty', 'Brave', 'Valiant', 'Bold', 'Faithful', 'Swift', 'Fearless', 'Noble', 'Humble', 'Wise', 'Zealous', 'Joyful', 'Loyal', 'Steady', 'Gentle', 'Epic'];
  const NAMES = ['Gideon', 'Barnabas', 'Deborah', 'David', 'Esther', 'Samson', 'Ruth', 'Elijah', 'Joshua', 'Caleb', 'Daniel', 'Peter', 'Paul', 'Lydia', 'Miriam', 'Boaz', 'Jonah', 'Timothy', 'Silas', 'Abigail', 'Josiah', 'Hannah', 'Moses', 'Noah', 'Gabriel', 'Isaiah'];
  const funName = () => {
    for (let i = 0; i < 50; i++) {
      const n = `${pick(ADJ)} ${pick(NAMES)}`;
      if (n.length <= 16) return n;
    }
    return pick(NAMES);
  };

  const CHEERS_RIGHT = ['Nailed it!', 'Correct!', 'Boom!', 'Well done!', 'Spot on!', 'You know it!', 'Sharp sword!'];
  const CHEERS_WRONG = ['Not quite!', 'So close!', 'Oops!', 'Next one!', 'Shake it off!'];

  // Answer tile icons: sword, shield, crown, flame (with colors)
  const ICONS = [
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 2H22v1.5L10.6 14.9l1.9 1.9-1.6 1.6-1.9-1.9-3.2 3.2.9.9-1.5 1.5L2 18.9l1.5-1.5.9.9 3.2-3.2-1.9-1.9 1.6-1.6 1.9 1.9z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l8.5 3.2v6.3c0 5.3-3.6 9.9-8.5 11.6-4.9-1.7-8.5-6.3-8.5-11.6V5z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 7.5l5 4.2L12 4l4.5 7.7 5-4.2L19.4 20H4.6z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.6 1.5c.9 3.8 5.9 6 5.9 11.6A6.5 6.5 0 0 1 12 19.6a6.5 6.5 0 0 1-6.5-6.5c0-3 1.5-4.7 2.8-6.1.3 2 1.2 3.2 2.4 3.6-.6-3.6.6-6.6 1.9-9.1z"/></svg>',
  ];
  const TILE_NAMES = ['Sword', 'Shield', 'Crown', 'Flame'];

  // ---------- local state ----------
  const store = {
    get(k, d) {
      try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
    },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  // Per-tab storage: survives reloads (and the phone discarding the page) but not other tabs.
  const tabStore = {
    get(k, d) {
      try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
    },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const TAB_ID = tabStore.get('bb:tab', null) || Math.random().toString(36).slice(2) + Date.now().toString(36);
  tabStore.set('bb:tab', TAB_ID);
  const SESSION_MAX_MS = 6 * 3600 * 1000;

  // Host keys per room, shared by every tab of this browser, so a host who lost
  // their tab can open the game again (new tab, new window, the join link) and
  // be the host again.
  function hostKeys() {
    const m = store.get('bb:hosts', {}) || {};
    for (const c of Object.keys(m)) if (!(Date.now() - (m[c].at || 0) < SESSION_MAX_MS)) delete m[c];
    return m;
  }
  const hostTokenFor = (code) => (code && hostKeys()[code] ? hostKeys()[code].token : null);
  function rememberHost(code, token) {
    const m = hostKeys();
    m[code] = { token, at: Date.now() };
    store.set('bb:hosts', m);
  }
  function forgetHost(code) {
    const m = hostKeys();
    delete m[code];
    store.set('bb:hosts', m);
  }

  const L = {
    view: 'home',
    S: null,
    prevS: null,
    sets: null,
    joinCode: '',
    session: null, // { code, playerId, hostToken, at }
    takeover: false, // this tab is picking up hosting from another tab or window
    profile: store.get('bb:profile', { name: '', avatar: pick(AVATARS) }),
    setup: Object.assign(
      { setId: 'emaw', groups: [], count: 10, timeLimit: 20, mode: 'screen', mix: false, doubleFinal: true, autoAdvance: null },
      store.get('bb:setup', {})
    ),
    deadline: 0,
    screenKey: '',
    seen: new Set(),
    message: null,
    lastSecond: null,
    podiumTimers: [],
    // Training Camp (solo, runs in the browser)
    campSetup: Object.assign({ setId: 'emaw', groups: [], size: 10 }, store.get('bb:campSetup', {})),
    campSets: {}, // full verse sets by id, prepared by BBTraining
    camp: null, // the round in progress
    installPrompt: null, // the browser's saved install prompt, when it offers one
  };
  const urlCode = (new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  L.session = initialSession();

  /**
   * Which game this tab should be in: its own (after a reload), else, for a new
   * tab, a game this browser hosts (from the link, or the last one played), else
   * the last game it played in. A join link for a different game wins.
   */
  function initialSession() {
    const fresh = (x) => (x && Date.now() - (x.at || 0) < SESSION_MAX_MS ? x : null);
    const own = fresh(tabStore.get('bb:session', null));
    if (own && (!urlCode || urlCode === own.code)) return own;
    const last = fresh(store.get('bb:session', null));
    if (last && last.hostToken && !hostTokenFor(last.code)) rememberHost(last.code, last.hostToken); // saved by an older version
    const code = urlCode || (last && last.code);
    const token = hostTokenFor(code);
    if (token) {
      // A tab that another tab took hosting from only asks again (and gets it if
      // that tab is gone); a fresh tab takes over.
      L.takeover = tabStore.get('bb:replaced', null) !== code;
      return { code, hostToken: token, at: Date.now() };
    }
    if (last && !last.hostToken && (!urlCode || urlCode === last.code)) return last;
    return null;
  }

  function saveSession(s) {
    const prev = L.session;
    L.session = s ? Object.assign({ at: Date.now() }, s) : null;
    if (s) {
      tabStore.set('bb:session', L.session);
      store.set('bb:session', L.session); // the browser's last game, for a new tab
      if (s.hostToken) rememberHost(s.code, s.hostToken);
    } else {
      tabStore.del('bb:session');
      const last = store.get('bb:session', null);
      if (prev && last && last.code === prev.code) store.del('bb:session');
    }
  }

  /** Keep the session fresh while playing (in place: resume() compares by identity). */
  function touchSession() {
    const s = L.session;
    s.at = Date.now();
    tabStore.set('bb:session', s);
    store.set('bb:session', s);
    if (s.hostToken) rememberHost(s.code, s.hostToken);
  }

  /** The game ended (or the host ended it): this browser no longer hosts it. */
  function endSession() {
    if (L.session && L.session.hostToken) forgetHost(L.session.code);
    saveSession(null);
  }

  // ---------- socket ----------
  const socket = io({ transports: ['websocket', 'polling'] });
  let everConnected = false;

  socket.on('connect', () => {
    $('#conn').hidden = true;
    if (L.session) resume();
    else if (!everConnected) boot();
    everConnected = true;
  });
  socket.on('disconnect', () => {
    if (L.view === 'game') $('#conn').hidden = false;
  });
  socket.on('state', (s) => onState(s));
  socket.on('progress', (p) => {
    if (L.S) L.S.progress = p;
    const el = $('#answered');
    if (el) {
      el.textContent = `${p.answered}/${p.total}`;
      el.parentElement.classList.remove('bump');
      void el.offsetWidth;
      el.parentElement.classList.add('bump');
    }
  });
  socket.on('host', (m) => toast(m.msg, 4000));
  socket.on('replaced', () => showReplaced());
  socket.on('kicked', () => {
    saveSession(null);
    showMessage('👋', 'You were removed from the game', 'The host removed you. You can join again with the code.');
  });
  socket.on('ended', () => {
    if (L.view !== 'game') return;
    endSession();
    showMessage('🏁', 'Game over', 'The host ended this game. Thanks for playing!');
  });

  function emit(ev, data) {
    return new Promise((resolve) => socket.timeout(8000).emit(ev, data, (err, res) => resolve(err ? { ok: false, transport: true, error: 'Connection problem, try again.' } : res)));
  }

  let resumeTimer = 0;
  function resume() {
    clearTimeout(resumeTimer);
    const s = L.session;
    if (!s || !socket.connected) return;
    const ev = s.hostToken ? 'host:resume' : 'player:join';
    // Name and avatar let a player whose seat expired rejoin under the same name.
    const data = { code: s.code, hostToken: s.hostToken, playerId: s.playerId, name: L.profile.name, avatar: L.profile.avatar, tabId: TAB_ID, takeover: L.takeover };
    emit(ev, data).then((res) => {
      if (L.session !== s) return; // left, or joined something else, meanwhile
      if (res && res.replaced) return showReplaced();
      if (res && res.ok) {
        L.takeover = false;
        tabStore.del('bb:replaced');
        if (s.hostToken) touchSession(); // this tab is the host's now
        if (!s.hostToken && res.playerId && res.playerId !== s.playerId) {
          store.set(`bb:pid:${s.code}`, res.playerId);
          saveSession({ code: s.code, playerId: res.playerId });
        }
        $('#conn').hidden = true;
        L.view = 'game';
        return;
      }
      if (res && res.transport) {
        // Slow or flaky connection: keep the seat and try again.
        if (L.view === 'game') $('#conn').hidden = false;
        resumeTimer = setTimeout(resume, 2000);
        return;
      }
      L.takeover = false;
      endSession();
      if (res && res.gone) {
        if (L.view === 'game') showMessage('🏁', 'That game has ended', 'Start a new one or join another!');
        else boot();
        return;
      }
      // The game is still on but we couldn't get back in (name taken, game full...):
      // send them to the join screen for it.
      toast((res && res.error) || 'Could not rejoin. Try again.');
      checkCode(s.code);
    });
  }

  // ---------- boot / routing ----------
  function boot() {
    const params = new URLSearchParams(location.search);
    const code = (params.get('code') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (code) {
      history.replaceState(null, '', '/');
      L.joinCode = code;
      checkCode(code);
      return;
    }
    if (L.view === 'home') go('home'); // don't pull a solo trainer out of Training Camp
  }

  function go(view) {
    L.view = view;
    L.screenKey = '';
    clearPodium();
    if (view !== 'game') {
      L.S = null;
      window.Sound.stopMusic();
      $('#topCode').hidden = true;
    }
    render();
  }

  function showMessage(icon, title, body, action) {
    L.message = { icon, title, body, action };
    go('message');
  }

  /** Another tab or window of this browser is hosting this game now. */
  function showReplaced() {
    const s = L.session;
    L.replacedSession = s;
    L.session = null;
    tabStore.del('bb:session'); // the browser-wide host key stays for the other tab
    if (s) tabStore.set('bb:replaced', s.code);
    showMessage('📺', 'Hosting in another window', 'This game is being hosted from another tab or window.', s && s.hostToken ? { act: 'hostHere', label: 'Host from here instead' } : null);
  }

  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, ms);
  }

  async function checkCode(code) {
    const token = hostTokenFor(code);
    if (token) {
      // This browser hosts that game: go back in as the host.
      saveSession({ code, hostToken: token });
      L.takeover = true;
      resume();
      return;
    }
    const res = await emit('player:check', { code });
    if (!res.ok) {
      toast(res.error || 'No game with that code.');
      go('join');
      return;
    }
    L.joinCode = code;
    L.joinSetName = res.setName;
    go('profile');
  }

  // ---------- state handling ----------
  function onState(s) {
    L.prevS = L.S;
    L.S = s;
    if (L.view !== 'game') L.view = 'game';
    if (s.phase === 'question' || s.phase === 'getready') L.deadline = performance.now() + s.remainingMs;
    $('#topCode').hidden = false;
    $('#topCode').textContent = s.code;
    if (L.session) touchSession();
    render();
  }

  const isScreen = () => L.S && L.S.isHost && !L.S.me; // big-screen host display
  const isHostDevice = () => L.S && L.S.isHost;

  function keyFor(s) {
    let k = `${s.phase}:${s.qIndex}`;
    if (s.phase === 'question' && s.me) k += s.me.answered ? ':a' : ':q';
    if (s.isHost) k += ':h'; // host controls appear or vanish when hosting is handed over
    return k;
  }

  // ---------- rendering ----------
  function render() {
    if (L.view !== 'game') {
      const html = { home: viewHome, join: viewJoin, profile: viewProfile, setup: viewSetup, message: viewMessage, camp: viewCamp, drill: viewDrill, campDone: viewCampDone }[L.view]();
      app.innerHTML = html;
      // Re-renders within the same view (picking chips, toggles) shouldn't replay the enter animation.
      const same = L.view === L.renderedView;
      L.renderedView = L.view;
      app.className = `view-${L.view}${same ? ' stay' : ''}`;
      afterRender();
      return;
    }
    L.renderedView = 'game';
    const s = L.S;
    if (!s) return;
    const key = keyFor(s);
    if (key === L.screenKey) {
      update(s);
      return;
    }
    const prevKey = L.screenKey;
    L.screenKey = key;
    clearPodium();
    app.className = `view-game phase-${s.phase} ${isScreen() ? 'screen' : 'phone'} ${s.isHost ? 'is-host' : ''}`;
    const fn = { lobby: viewLobby, getready: viewGetReady, question: viewQuestion, reveal: viewReveal, leaderboard: viewLeaderboard, podium: viewPodium }[s.phase];
    app.innerHTML = fn ? fn(s) : '';
    // Only host status changed: redraw, but don't replay this phase's sounds.
    const hostOnly = prevKey.replace(/:h$/, '') === key.replace(/:h$/, '');
    if (!hostOnly || !['getready', 'reveal', 'leaderboard'].includes(s.phase)) onEnterPhase(s, prevKey);
    afterRender();
  }

  /** Light updates within the same screen (lobby joins, etc.). */
  function update(s) {
    if (s.phase === 'lobby') {
      const list = $('#playerList');
      if (list) list.innerHTML = lobbyPlayers(s);
      const c = $('#playerCount');
      if (c) c.textContent = s.players.length;
      const start = $('#startBtn');
      if (start) start.disabled = s.players.length === 0;
      for (const p of s.players) {
        if (!L.seen.has(p.id)) {
          L.seen.add(p.id);
          if (isHostDevice()) sfx.pop();
        }
      }
    }
    if (s.phase === 'question' && s.progress) {
      const el = $('#answered');
      if (el) el.textContent = `${s.progress.answered}/${s.progress.total}`;
    }
  }

  function onEnterPhase(s, prevKey) {
    const host = isHostDevice();
    const music = window.Sound;
    if (host) {
      if (s.phase === 'lobby') music.startMusic('lobby');
      else if (s.phase === 'question') music.startMusic('think');
      else music.stopMusic();
    }
    switch (s.phase) {
      case 'lobby':
        L.seen = new Set((s.players || []).map((p) => p.id));
        if (s.isHost) loadJoinHost(s.code);
        break;
      case 'getready':
        L.lastSecond = null;
        sfx.whoosh();
        break;
      case 'question':
        if (!prevKey.startsWith('question')) {
          L.lastSecond = null;
          if (host || !s.me.answered) sfx.go();
        }
        break;
      case 'reveal':
        if (s.result) {
          if (s.result.correct) { sfx.correct(); window.Sound.vibrate([30, 40, 60]); if (s.result.streak >= 3) burst(60); }
          else if (!s.result.answered) { sfx.timesUp(); window.Sound.vibrate(200); }
          else { sfx.wrong(); window.Sound.vibrate([120, 60, 120]); }
        } else if (host) {
          sfx.correct();
        }
        animateCounts();
        break;
      case 'leaderboard':
        sfx.whoosh();
        break;
      case 'podium':
        runPodium(s);
        break;
      default:
    }
  }

  function afterRender() {
    requestAnimationFrame(fitAll);
    const autofocus = $('[autofocus]', app);
    if (autofocus && !('ontouchstart' in window)) autofocus.focus();
  }

  // Shrink text until it fits its box (verses vary from 10 to 80+ words).
  function fitAll() {
    for (const el of $$('[data-fit]', app)) {
      const max = +el.dataset.max || 40;
      const min = +el.dataset.min || 13;
      let size = max;
      el.style.fontSize = size + 'px';
      // Measure the inner span: centered flex content overflows both ways, which scrollHeight misses.
      const inner = el.firstElementChild || el;
      const over = () => inner.offsetHeight > el.clientHeight + 1 || inner.offsetWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      while (size > min && over()) {
        size -= size > 24 ? 2 : 1;
        el.style.fontSize = size + 'px';
      }
    }
  }
  window.addEventListener('resize', () => requestAnimationFrame(fitAll));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => requestAnimationFrame(fitAll));

  // ---------- views: pre-game ----------
  function logo(small) {
    return `
      <div class="logo ${small ? 'small' : ''}">
        <div class="logo-emblem">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#e0a21a"/></linearGradient>
            </defs>
            <path d="M60 8l40 15v29c0 26-17 48-40 58C37 100 20 78 20 52V23z" fill="url(#sg)" stroke="#7a5200" stroke-width="3"/>
            <path d="M60 18l31 11.5v23c0 20-13 37.5-31 45.5-18-8-31-25.5-31-45.5v-23z" fill="#1b2160"/>
            <rect x="55" y="32" width="10" height="52" rx="2" fill="#ffe08a"/>
            <rect x="42" y="45" width="36" height="10" rx="2" fill="#ffe08a"/>
          </svg>
        </div>
        <h1><span>Bible</span><span>Battle</span></h1>
      </div>`;
  }

  function viewHome() {
    return `
      <section class="home">
        ${logo()}
        <p class="tagline">The memory verse showdown</p>
        <div class="home-actions">
          <button class="btn btn-gold btn-xl" data-act="toJoin">⚔️ Join a Game</button>
          <button class="btn btn-ghost btn-xl" data-act="toSetup">👑 Host a Game</button>
          <button class="btn btn-ghost btn-xl btn-camp" data-act="toCamp">🏕️ Training Camp <small>Practice solo</small></button>
        </div>
        ${canInstall() ? '<button class="link install" data-act="install">📲 Install app</button>' : ''}
        <ul class="how">
          <li><b>1</b> Host starts a game on any screen</li>
          <li><b>2</b> Everyone joins on their phone with the code</li>
          <li><b>3</b> See a verse, tap the right reference, fast!</li>
        </ul>
        <p class="fine">No app needed, no account. Just play.</p>
        <p class="copyright">${esc(copyrightText())}</p>
      </section>`;
  }

  function copyrightText() {
    if (!L.sets) {
      fetch('/api/sets').then((r) => r.json()).then((d) => { L.sets = d; if (L.view === 'home') render(); }).catch(() => {});
      return '';
    }
    return [...new Set(L.sets.map((x) => x.copyright).filter(Boolean))].join(' ');
  }

  function viewJoin() {
    return `
      <section class="join card-panel">
        ${logo(true)}
        <h2>Enter game code</h2>
        <form data-form="code" autocomplete="off">
          <input id="codeInput" class="code-input" maxlength="4" inputmode="text" autocapitalize="characters" spellcheck="false"
                 placeholder="ABCD" value="${esc(L.joinCode)}" autofocus aria-label="Game code">
          <button class="btn btn-gold btn-xl" type="submit">Next ➜</button>
        </form>
        <button class="link" data-act="home">← Back</button>
      </section>`;
  }

  function avatarGrid(selected) {
    return `<div class="avatar-grid" role="radiogroup" aria-label="Choose an avatar">${AVATARS.map(
      (a) => `<button type="button" class="avatar ${a === selected ? 'sel' : ''}" data-act="avatar" data-v="${a}" role="radio" aria-checked="${a === selected}">${a}</button>`
    ).join('')}</div>`;
  }

  function nameFields() {
    return `
      <label class="field-label" for="nameInput">Your battle name</label>
      <div class="name-row">
        <input id="nameInput" class="text-input" maxlength="16" placeholder="Your name" value="${esc(L.profile.name)}" autocomplete="nickname" enterkeyhint="go">
        <button type="button" class="btn btn-icon" data-act="dice" aria-label="Random name" title="Random name">🎲</button>
      </div>
      <label class="field-label">Pick your avatar</label>
      ${avatarGrid(L.profile.avatar)}`;
  }

  function viewProfile() {
    return `
      <section class="profile card-panel">
        <div class="code-chip">Game <b>${esc(L.joinCode)}</b>${L.joinSetName ? ` · ${esc(L.joinSetName)}` : ''}</div>
        <div class="big-avatar" id="bigAvatar">${L.profile.avatar}</div>
        <form data-form="profile" autocomplete="off">
          ${nameFields()}
          <button class="btn btn-gold btn-xl" type="submit">Let's Battle! ⚔️</button>
        </form>
        <button class="link" data-act="toJoin">← Different code</button>
      </section>`;
  }

  function seg(name, values, current, labelFn = (v) => v) {
    return `<div class="seg" role="radiogroup">${values
      .map((v) => `<button type="button" class="${String(v) === String(current) ? 'sel' : ''}" data-act="setup" data-k="${name}" data-v="${v}">${labelFn(v)}</button>`)
      .join('')}</div>`;
  }

  function toggle(name, on, label, sub) {
    return `<button type="button" class="toggle ${on ? 'on' : ''}" data-act="setupToggle" data-k="${name}" role="switch" aria-checked="${on}">
      <span class="t-text"><b>${label}</b><small>${sub}</small></span><span class="t-knob"></span></button>`;
  }

  function viewSetup() {
    const sets = L.sets;
    if (!sets) {
      fetch('/api/sets').then((r) => r.json()).then((d) => { L.sets = d; if (L.view === 'setup') render(); });
      return `<section class="setup card-panel"><p class="loading">Loading verse sets…</p></section>`;
    }
    const st = L.setup;
    const set = sets.find((x) => x.id === st.setId) || sets[0];
    st.setId = set.id;
    st.groups = st.groups.filter((id) => set.groups.some((g) => g.id === id)); // drop ids from older set files
    const all = !st.groups.length;
    const verseCount = all ? set.groups.reduce((a, g) => a + g.count, 0) : set.groups.filter((g) => st.groups.includes(g.id)).reduce((a, g) => a + g.count, 0);
    const auto = st.autoAdvance == null ? st.mode === 'play' : st.autoAdvance;
    return `
      <section class="setup card-panel">
        <h2>Host a Game</h2>
        <div class="setup-block">
          <div class="field-label">Verse set</div>
          <div class="set-list">${sets
            .map((x) => `<button type="button" class="set-card ${x.id === set.id ? 'sel' : ''}" data-act="setup" data-k="setId" data-v="${x.id}">
              <b>${esc(x.name)}</b><small>${esc(x.description)} (${esc(x.translation)})</small></button>`)
            .join('')}
            <div class="set-card soon"><b>More sets coming soon</b><small>Romans Road, Fighter Verses, Navigators TMS…</small></div>
          </div>
        </div>
        <div class="setup-block">
          <div class="field-label">Which verses? <span class="muted">${verseCount} verses</span></div>
          <div class="chips">
            <button type="button" class="chip ${all ? 'sel' : ''}" data-act="group" data-v="">All</button>
            ${set.groups.map((g) => `<button type="button" class="chip ${st.groups.includes(g.id) ? 'sel' : ''}" data-act="group" data-v="${g.id}">${g.label ? `<em>${esc(g.label)}</em>` : ''}${esc(g.name)} <small>${g.count}</small></button>`).join('')}
          </div>
        </div>
        <div class="setup-row">
          <div class="setup-block"><div class="field-label">Questions</div>${seg('count', [5, 10, 15, 20], st.count)}</div>
          <div class="setup-block"><div class="field-label">Seconds each</div>${seg('timeLimit', [10, 20, 30], st.timeLimit, (v) => v + 's')}</div>
        </div>
        <div class="setup-block">
          <div class="field-label">How are you playing?</div>
          <div class="mode-cards">
            <button type="button" class="mode-card ${st.mode === 'screen' ? 'sel' : ''}" data-act="setup" data-k="mode" data-v="screen">
              <span class="mode-ico">📺</span><b>Big screen</b><small>Show this screen on a TV or projector. Everyone plays on their phones.</small></button>
            <button type="button" class="mode-card ${st.mode === 'play' ? 'sel' : ''}" data-act="setup" data-k="mode" data-v="play">
              <span class="mode-ico">📱</span><b>I'm playing too</b><small>No big screen. You host from your phone and play along.</small></button>
          </div>
        </div>
        ${st.mode === 'play' ? `<div class="setup-block host-profile"><div class="big-avatar sm" id="bigAvatar">${L.profile.avatar}</div>${nameFields()}</div>` : ''}
        <div class="setup-block toggles">
          ${toggle('mix', st.mix, '🔀 Mix it up', 'Sometimes show a reference and ask which verse it is')}
          ${toggle('doubleFinal', st.doubleFinal, '⚡ Double points finale', 'The last question is worth twice as much')}
          ${toggle('autoAdvance', auto, '⏩ Auto-advance', 'Move on automatically after each answer reveal')}
        </div>
        <button class="btn btn-gold btn-xl" data-act="create">Create Game 🚀</button>
        <button class="link" data-act="home">← Back</button>
      </section>`;
  }

  function viewMessage() {
    const m = L.message || { icon: '🙂', title: '', body: '' };
    return `
      <section class="message card-panel">
        <div class="msg-icon">${m.icon}</div>
        <h2>${esc(m.title)}</h2>
        <p>${esc(m.body)}</p>
        ${m.action ? `<button class="btn btn-gold btn-xl" data-act="${m.action.act}">${esc(m.action.label)}</button>` : ''}
        <button class="btn ${m.action ? 'btn-ghost' : 'btn-gold'} btn-xl" data-act="home">Home</button>
      </section>`;
  }

  // ---------- views: game ----------
  function joinUrl(code) {
    return `${location.host}/?code=${code}`;
  }

  // The server knows the address phones can actually reach (LAN IP or PUBLIC_URL), not "localhost".
  function loadJoinHost(code) {
    fetch(`/api/join-url/${code}`).then((r) => r.json()).then((d) => {
      try {
        L.joinHost = new URL(d.url).host;
        const el = $('#joinHost');
        if (el) el.textContent = L.joinHost;
      } catch (e) { /* keep location.host */ }
    }).catch(() => {});
  }

  function lobbyPlayers(s) {
    if (!s.players.length) return `<div class="waiting-dots">Waiting for warriors<span>.</span><span>.</span><span>.</span></div>`;
    return s.players
      .map((p) => {
        const isNew = !L.seen.has(p.id);
        const me = s.me && s.me.id === p.id;
        const kick = s.isHost && !me ? `<button class="kick" data-act="kick" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">×</button>` : '';
        return `<div class="lp ${isNew ? 'pop' : ''} ${me ? 'me' : ''} ${p.connected ? '' : 'off'}"><span class="lp-av">${p.avatar}</span><span class="lp-name">${esc(p.name)}</span>${kick}</div>`;
      })
      .join('');
  }

  function viewLobby(s) {
    const settings = `<div class="lobby-meta"><span>📖 ${esc(s.setName)}</span><span>${esc(s.groupNames)}</span><span>❓ ${s.qCount} questions</span><span>⏱️ ${s.timeLimit}s</span></div>`;
    if (s.isHost) {
      const big = isScreen();
      return `
        <section class="lobby host-lobby ${big ? 'big' : ''}">
          <div class="join-panel">
            <div class="join-how">Join at <b id="joinHost">${esc(L.joinHost || location.host)}</b> with code</div>
            <div class="room-code" aria-label="Game code ${s.code.split('').join(' ')}">${s.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
            <div class="qr-wrap"><img class="qr" src="/qr/${s.code}.svg" alt="QR code to join game ${s.code}"></div>
            <button class="link small" data-act="share">📤 Share invite link</button>
          </div>
          <div class="players-panel">
            <div class="players-head"><h3><span id="playerCount">${s.players.length}</span> warriors ready</h3></div>
            <div id="playerList" class="player-list">${lobbyPlayers(s)}</div>
            ${settings}
            <button id="startBtn" class="btn btn-gold btn-xl" data-act="start" ${s.players.length ? '' : 'disabled'}>Start Battle ⚔️</button>
          </div>
        </section>`;
    }
    return `
      <section class="lobby player-lobby">
        <div class="you-in">You're in!</div>
        <div class="big-avatar bob">${s.me ? s.me.avatar : '🛡️'}</div>
        <div class="me-name">${esc(s.me ? s.me.name : '')}</div>
        <p class="waiting">Waiting for the host to start<span>.</span><span>.</span><span>.</span></p>
        <div class="mini-players"><b id="playerCount">${s.players.length}</b> players joined</div>
        <div id="playerList" class="player-list compact">${lobbyPlayers(s)}</div>
        ${settings}
        <p class="tip">💡 Tip: faster correct answers earn more points. Keep a streak going for bonus points!</p>
      </section>`;
  }

  function qLabel(s) {
    return `Question ${s.qIndex + 1} <span>of ${s.qCount}</span>`;
  }

  function viewGetReady(s) {
    const q = s.question || {};
    const hint = q.type === 'ref' ? 'Which verse is it?' : 'Name that reference!';
    return `
      <section class="getready">
        <div class="gr-label">${qLabel(s)}</div>
        ${q.double ? `<div class="double-banner">⚡ DOUBLE POINTS ⚡</div>` : ''}
        <div class="gr-count" id="grCount"></div>
        <div class="gr-hint">${hint}</div>
        ${s.me ? `<div class="gr-me">${s.me.avatar} ${fmt(s.me.score)} pts${s.me.streak >= 2 ? ` · 🔥${s.me.streak}` : ''}</div>` : ''}
      </section>`;
  }

  const RING_C = 2 * Math.PI * 26;
  function timerRing() {
    return `<div class="timer" id="timer"><svg viewBox="0 0 60 60"><circle class="tr-bg" cx="30" cy="30" r="26"/><circle class="tr-fg" id="ringFg" cx="30" cy="30" r="26"
      stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg><span id="timerNum"></span></div>`;
  }

  function promptBlock(s, revealText) {
    const q = s.question;
    const big = isScreen();
    if (revealText) {
      return `<div class="prompt reveal-verse"><div class="prompt-text verse" data-fit data-max="${big ? 46 : 26}" data-min="12"><span>${esc(q.text)}</span></div>
        <div class="prompt-ref">— ${refHtml(q.ref)} <small>${esc(q.translation || s.translation)}</small></div></div>`;
    }
    if (q.type === 'ref') {
      return `<div class="prompt ref-prompt"><div class="prompt-kicker">Which verse is…</div><div class="prompt-text big-ref" data-fit data-max="${big ? 90 : 46}" data-min="20"><span>${refHtml(q.prompt)}</span></div></div>`;
    }
    return `<div class="prompt"><div class="prompt-kicker">Name that reference!</div><div class="prompt-text verse" data-fit data-max="${big ? 50 : 28}" data-min="12"><span>${esc(q.prompt)}</span></div></div>`;
  }

  function tiles(s, { interactive, reveal }) {
    const q = s.question;
    const myChoice = s.me ? (s.result ? s.result.choice : s.me.myChoice) : null;
    const total = reveal && s.counts ? Math.max(1, s.counts.reduce((a, b) => a + b, 0)) : 1;
    return `<div class="tiles ${q.type === 'ref' ? 'snippets' : ''} ${reveal ? 'revealed' : ''}">${q.choices
      .map((c, i) => {
        const cls = [`t${i}`];
        if (reveal) cls.push(i === q.correctIndex ? 'correct' : 'wrong');
        if (myChoice === i) cls.push('mine');
        if (!reveal && myChoice != null && myChoice !== i) cls.push('dim');
        const count = reveal && s.counts ? `<span class="t-count" data-count="${s.counts[i]}">0</span><span class="t-bar" style="--pct:${(100 * s.counts[i]) / total}%"></span>` : '';
        const mark = reveal ? (i === q.correctIndex ? '<span class="t-mark">✓</span>' : '') : '';
        return `<button class="tile ${cls.join(' ')}" ${interactive ? `data-act="answer" data-i="${i}"` : 'tabindex="-1"'} aria-label="${TILE_NAMES[i]}: ${esc(c)}">
          <span class="t-ico">${ICONS[i]}</span><span class="t-text">${q.type === 'ref' ? esc(c) : refHtml(c)}</span>${mark}${count}</button>`;
      })
      .join('')}</div>`;
  }

  function hostBar(s, label = 'Next ➜') {
    if (!s.isHost) return '';
    const auto = s.autoAdvance && (s.phase === 'reveal' || s.phase === 'leaderboard');
    return `<div class="host-bar"><button class="btn btn-gold" data-act="next">${label}</button>${auto ? '<span class="auto-note">auto-advancing…</span>' : ''}</div>`;
  }

  function viewQuestion(s) {
    const answered = s.me && s.me.answered;
    const interactive = !!s.me && !answered;
    const prog = s.progress || { answered: 0, total: s.playerCount };
    return `
      <section class="question ${answered ? 'locked' : ''}">
        <div class="q-top">
          <div class="q-label">${qLabel(s)}${s.question.double ? ' <em class="x2">×2</em>' : ''}</div>
          ${timerRing()}
          <div class="q-answered"><span id="answered">${prog.answered}/${prog.total}</span><small>answered</small></div>
        </div>
        ${promptBlock(s)}
        ${tiles(s, { interactive })}
        ${answered ? `<div class="locked-msg"><span class="spinner"></span> Locked in! Waiting for others…</div>` : ''}
        ${s.isHost ? `<div class="host-bar"><button class="btn btn-ghost small" data-act="next">Skip timer ⏭</button></div>` : ''}
      </section>`;
  }

  function rankLine(me) {
    if (!me) return '';
    if (me.rank === 1) return `<div class="rank-line lead">👑 You're in the lead!</div>`;
    const gap = me.ahead ? `<div class="gap">${fmt(me.ahead.gap)} pts behind <b>${esc(me.ahead.name)}</b></div>` : '';
    return `<div class="rank-line">You're in <b>${ordinal(me.rank)}</b> place</div>${gap}`;
  }

  function viewReveal(s) {
    const q = s.question;
    if (isScreen()) {
      return `
        <section class="reveal screen-reveal">
          <div class="q-top"><div class="q-label">${qLabel(s)}</div><div class="q-answered"><span>${s.counts.reduce((a, b) => a + b, 0)}/${s.playerCount}</span><small>answered</small></div></div>
          ${promptBlock(s, true)}
          ${tiles(s, { reveal: true })}
          ${hostBar(s, s.qIndex >= s.qCount - 1 ? 'Final results 🏆' : 'Leaderboard ➜')}
        </section>`;
    }
    const r = s.result || { answered: false, correct: false, total: 0 };
    const cls = r.correct ? 'good' : r.answered ? 'bad' : 'late';
    const title = r.correct ? pick(CHEERS_RIGHT) : r.answered ? pick(CHEERS_WRONG) : "Time's up!";
    const icon = r.correct ? '✅' : r.answered ? '❌' : '⏰';
    return `
      <section class="reveal phone-reveal ${cls}">
        <div class="result-card">
          <div class="result-icon">${icon}</div>
          <div class="result-title">${title}</div>
          ${r.correct ? `<div class="result-points">+<span data-countup="${r.total}">0</span></div>` : `<div class="result-points zero">+0</div>`}
          ${r.correct && r.bonus ? `<div class="streak-badge">🔥 ${r.streak} in a row · +${fmt(r.bonus)} bonus</div>` : ''}
          ${!r.correct && L.prevS && L.prevS.me && L.prevS.me.streak >= 2 ? `<div class="streak-lost">💔 Streak lost</div>` : ''}
        </div>
        <div class="standing">
          ${rankLine(s.me)}
          <div class="score-total">${fmt(s.me ? s.me.score : 0)} pts</div>
        </div>
        <div class="answer-card">
          <div class="answer-label">Correct answer</div>
          <div class="answer-ref">${refHtml(q.ref)} <small>${esc(q.translation || s.translation)}</small></div>
          <div class="answer-verse">${esc(q.text)}</div>
        </div>
        ${hostBar(s, s.qIndex >= s.qCount - 1 ? 'Final results 🏆' : 'Leaderboard ➜')}
      </section>`;
  }

  function lbRows(s, highlightId) {
    const lb = s.leaderboard;
    return lb.rows
      .map((p, i) => {
        const from = p.prevRank ? Math.min(6, p.prevRank - 1) - i : 6 - i;
        const moved = p.prevRank && p.prevRank > p.rank ? `<span class="up">▲${p.prevRank - p.rank}</span>` : '';
        return `<div class="lb-row ${p.id === highlightId ? 'me' : ''} ${i === 0 ? 'first' : ''}" style="--from:${from};--i:${i}">
          <span class="lb-rank">${p.rank}</span><span class="lb-av">${p.avatar}</span>
          <span class="lb-name">${esc(p.name)}${p.streak >= 3 ? ` <span class="lb-fire">🔥${p.streak}</span>` : ''}</span>${moved}
          <span class="lb-score" data-from="${p.score - (p.gained || 0)}" data-to="${p.score}">${fmt(p.score - (p.gained || 0))}</span></div>`;
      })
      .join('');
  }

  function viewLeaderboard(s) {
    const lb = s.leaderboard;
    const climber = lb.climber ? `<div class="climber">🚀 <b>${esc(lb.climber.name)}</b> climbed ${lb.climber.climb} spots!</div>` : '';
    const me = s.me;
    const meOutside = me && !lb.rows.some((r) => r.id === me.id);
    return `
      <section class="leaderboard ${isScreen() ? 'big' : ''}">
        <h2 class="lb-title">🏆 Leaderboard</h2>
        <div class="lb-sub">After ${s.qIndex + 1} of ${s.qCount} questions</div>
        ${me ? `<div class="my-rank">${rankLine(me)}</div>` : ''}
        <div class="lb-list">${lbRows(s, me && me.id)}</div>
        ${meOutside ? `<div class="lb-row me solo"><span class="lb-rank">${me.rank}</span><span class="lb-av">${me.avatar}</span><span class="lb-name">${esc(me.name)}</span><span class="lb-score">${fmt(me.score)}</span></div>` : ''}
        ${climber}
        ${hostBar(s, 'Next question ➜')}
      </section>`;
  }

  function viewPodium(s) {
    const top = s.podium.slice(0, 3);
    const order = [1, 0, 2]; // 2nd, 1st, 3rd
    const ped = order
      .filter((i) => top[i])
      .map((i) => {
        const p = top[i];
        return `<div class="ped ped-${i + 1}" data-place="${i + 1}">
          <div class="ped-av">${p.avatar}${i === 0 ? '<span class="crown">👑</span>' : ''}</div>
          <div class="ped-name">${esc(p.name)}</div>
          <div class="ped-score">${fmt(p.score)}</div>
          <div class="ped-block"><span>${i + 1}</span></div></div>`;
      })
      .join('');

    let below = '';
    if (s.me && s.myStats) {
      const st = s.myStats;
      const place = st.rank;
      const msg = place === 1 ? 'Champion! 🏆' : place <= 3 ? 'On the podium! 🎉' : `You finished ${ordinal(place)}`;
      below += `
        <div class="final-me">
          <div class="fm-title">${msg}</div>
          <div class="stats">
            <div><b>${fmt(st.score)}</b><small>points</small></div>
            <div><b>${st.accuracy}%</b><small>accuracy</small></div>
            <div><b>${st.avgTime != null ? st.avgTime + 's' : '–'}</b><small>avg speed</small></div>
            <div><b>🔥${st.bestStreak}</b><small>streak</small></div>
          </div>
        </div>`;
      if (s.missed && s.missed.length) {
        below += `<div class="review"><h3>📖 Verses to review</h3>${s.missed
          .map((m) => `<details class="rv"><summary>${esc(m.ref)}</summary><p>${esc(m.text)} <small>${esc(m.translation || '')}</small></p></details>`)
          .join('')}</div>`;
      } else {
        below += `<div class="review perfect">🌟 Perfect game! You knew every verse.</div>`;
      }
    }
    if (isScreen() || (s.isHost && s.podium.length > 3)) {
      below += `<div class="standings"><h3>Final standings</h3>${s.podium
        .map((p) => `<div class="st-row"><span class="lb-rank">${p.rank}</span><span class="lb-av">${p.avatar}</span><span class="lb-name">${esc(p.name)}</span>
          <span class="st-acc">${p.accuracy}%</span><span class="lb-score">${fmt(p.score)}</span></div>`)
        .join('')}</div>`;
    }
    const hostBtns = s.isHost
      ? `<div class="host-bar end"><button class="btn btn-gold" data-act="again">Play again 🔁</button><button class="btn btn-ghost" data-act="end">End game</button></div>`
      : `<p class="fine">Waiting for the host… or <button class="link inline" data-act="home">leave</button></p>`;
    return `
      <section class="podium ${isScreen() ? 'big' : ''}">
        <h2 class="pod-title">Battle Results</h2>
        <div class="peds">${ped}</div>
        <div class="pod-below">${below}${hostBtns}<p class="copyright">${esc(s.copyright)}</p></div>
      </section>`;
  }

  // ---------- animations ----------
  function countUp(el, from, to, ms = 900) {
    const start = performance.now();
    const stepFn = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(stepFn);
    };
    requestAnimationFrame(stepFn);
  }

  function animateCounts() {
    requestAnimationFrame(() => {
      $$('[data-countup]', app).forEach((el) => countUp(el, 0, +el.dataset.countup, 800));
      $$('.t-count', app).forEach((el) => countUp(el, 0, +el.dataset.count, 700));
    });
  }

  function clearPodium() {
    L.podiumTimers.forEach(clearTimeout);
    L.podiumTimers = [];
  }

  function runPodium(s) {
    const peds = $('.peds', app);
    const below = $('.pod-below', app);
    const host = isHostDevice();
    const at = (ms, fn) => L.podiumTimers.push(setTimeout(fn, ms));
    const show = (place) => {
      const el = $(`.ped-${place}`, app);
      if (el) el.classList.add('show');
    };
    const has = (n) => s.podium.length >= n;
    if (has(3)) at(500, () => { show(3); sfx.place(); });
    if (has(2)) at(1300, () => { show(2); sfx.place(); });
    // The empty 1st-place pedestal rises and pulses during the drumroll, so the pause reads as suspense.
    at(2000, () => {
      const first = $('.ped-1', app);
      if (first) first.classList.add('teaser');
      if (host || s.me) sfx.drumroll(1.3);
    });
    at(3350, () => {
      show(1);
      peds.classList.add('done');
      sfx.fanfare();
      burst(220);
      window.Sound.vibrate([60, 60, 60, 60, 200]);
    });
    at(4300, () => below && below.classList.add('show'));
  }

  // Leaderboard scores count up when the leaderboard shows
  const lbObserver = new MutationObserver(() => {
    $$('.lb-score[data-to]', app).forEach((el) => {
      if (el.dataset.done) return;
      el.dataset.done = '1';
      setTimeout(() => countUp(el, +el.dataset.from, +el.dataset.to, 1000), 500);
    });
  });
  lbObserver.observe(app, { childList: true });

  // ---------- confetti ----------
  const cv = $('#confetti');
  const cx = cv.getContext('2d');
  let parts = [];
  let confettiRunning = false;
  function burst(n = 150) {
    cv.width = innerWidth * devicePixelRatio;
    cv.height = innerHeight * devicePixelRatio;
    const colors = ['#ffd34d', '#ff5d73', '#4d8bff', '#38d39f', '#ffffff', '#b98cff'];
    for (let i = 0; i < n; i++) {
      parts.push({
        x: cv.width / 2 + (Math.random() - 0.5) * cv.width * 0.3,
        y: cv.height * 0.35,
        vx: (Math.random() - 0.5) * 26 * devicePixelRatio,
        vy: (-Math.random() * 22 - 8) * devicePixelRatio,
        s: (6 + Math.random() * 8) * devicePixelRatio,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        c: pick(colors),
        life: 0,
      });
    }
    if (!confettiRunning) {
      confettiRunning = true;
      requestAnimationFrame(confettiLoop);
    }
  }
  function confettiLoop() {
    cx.clearRect(0, 0, cv.width, cv.height);
    const g = 0.6 * devicePixelRatio;
    parts = parts.filter((p) => p.y < cv.height + 50 && p.life < 400);
    for (const p of parts) {
      p.vy += g;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      p.life++;
      cx.save();
      cx.translate(p.x, p.y);
      cx.rotate(p.r);
      cx.fillStyle = p.c;
      cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      cx.restore();
    }
    if (parts.length) requestAnimationFrame(confettiLoop);
    else { confettiRunning = false; cx.clearRect(0, 0, cv.width, cv.height); }
  }

  // ---------- timer loop ----------
  function frame() {
    requestAnimationFrame(frame);
    const s = L.S;
    if (!s || L.view !== 'game') return;
    const rem = Math.max(0, L.deadline - performance.now());
    if (s.phase === 'question') {
      const limit = s.timeLimit * 1000;
      const fg = $('#ringFg');
      const num = $('#timerNum');
      if (!fg || !num) return;
      fg.style.strokeDashoffset = String(RING_C * (1 - rem / limit));
      const sec = Math.ceil(rem / 1000);
      if (num.textContent !== String(sec)) {
        num.textContent = sec;
        const timer = $('#timer');
        timer.classList.toggle('urgent', sec <= 5);
        if (L.lastSecond !== null && sec !== L.lastSecond && sec > 0) {
          if (isHostDevice()) (sec <= 5 ? sfx.tickUrgent : sfx.tick)();
          else if (s.me && !s.me.answered && sec <= 3) sfx.tick();
        }
        L.lastSecond = sec;
      }
    } else if (s.phase === 'getready') {
      const el = $('#grCount');
      if (!el) return;
      const n = Math.min(3, Math.max(1, Math.ceil(rem / 1000)));
      if (el.textContent !== String(n)) {
        el.textContent = n;
        el.classList.remove('beat');
        void el.offsetWidth;
        el.classList.add('beat');
        if (isHostDevice()) sfx.count();
      }
      L.lastSecond = n;
    }
  }
  requestAnimationFrame(frame);

  // ---------- wake lock ----------
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { /* not allowed, ignore */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && L.view === 'game') keepAwake();
  });

  // ---------- install to home screen ----------
  const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // iPads can report themselves as Macs, but Macs have no touch screen.
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // iOS never offers a prompt, so there the button explains the manual steps.
  const canInstall = () => !isInstalled() && (!!L.installPrompt || isIOS());

  function setInstallPrompt(e) {
    L.installPrompt = e;
    if (L.view === 'home') render();
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // offer it from our own button instead
    setInstallPrompt(e);
  });
  window.addEventListener('appinstalled', () => setInstallPrompt(null));

  // ---------- actions ----------
  function readName() {
    const el = $('#nameInput');
    const name = el ? el.value.trim() : L.profile.name;
    L.profile.name = name;
    store.set('bb:profile', L.profile);
    return name;
  }

  const actions = {
    home() {
      if (L.view === 'game' && L.S && L.S.phase !== 'podium' && !confirm('Leave this game?')) return;
      if (L.view === 'drill' && !confirm('Leave this round? Your progress so far is saved.')) return;
      if (L.view === 'drill' || L.view === 'campDone') endRound();
      socket.emit('leave');
      saveSession(null);
      go('home');
    },
    toJoin() { go('join'); },
    toSetup() { go('setup'); },
    install() {
      const e = L.installPrompt;
      if (e) {
        setInstallPrompt(null); // each prompt works only once
        e.prompt();
        return;
      }
      showMessage('📲', 'Add to your home screen', "Open your browser's Share menu, then choose “Add to Home Screen”. Training Camp progress saved in this browser won't carry over to the app.");
    },
    avatar(t) {
      L.profile.avatar = t.dataset.v;
      store.set('bb:profile', L.profile);
      $$('.avatar', app).forEach((b) => { b.classList.toggle('sel', b === t); b.setAttribute('aria-checked', b === t); });
      const big = $('#bigAvatar');
      if (big) { big.textContent = t.dataset.v; big.classList.remove('beat'); void big.offsetWidth; big.classList.add('beat'); }
      sfx.tap();
    },
    dice() {
      const el = $('#nameInput');
      el.value = funName();
      L.profile.name = el.value;
      sfx.pop();
    },
    setup(t) {
      readNameIfPresent();
      const k = t.dataset.k;
      let v = t.dataset.v;
      if (k === 'count' || k === 'timeLimit') v = +v;
      L.setup[k] = v;
      if (k === 'setId') L.setup.groups = [];
      if (k === 'mode') L.setup.autoAdvance = null;
      store.set('bb:setup', L.setup);
      sfx.tap();
      rerenderKeepScroll(t);
    },
    setupToggle(t) {
      readNameIfPresent();
      const k = t.dataset.k;
      if (k === 'autoAdvance') {
        const cur = L.setup.autoAdvance == null ? L.setup.mode === 'play' : L.setup.autoAdvance;
        L.setup.autoAdvance = !cur;
      } else {
        L.setup[k] = !L.setup[k];
      }
      store.set('bb:setup', L.setup);
      sfx.tap();
      rerenderKeepScroll(t);
    },
    group(t) {
      readNameIfPresent();
      const v = t.dataset.v;
      const set = L.sets.find((x) => x.id === L.setup.setId);
      if (!v) L.setup.groups = [];
      else {
        const g = new Set(L.setup.groups);
        g.has(v) ? g.delete(v) : g.add(v);
        L.setup.groups = g.size === set.groups.length ? [] : [...g];
      }
      store.set('bb:setup', L.setup);
      sfx.tap();
      rerenderKeepScroll(t);
    },
    async create(t) {
      const st = L.setup;
      const payload = Object.assign({}, st, { tabId: TAB_ID, autoAdvance: st.autoAdvance == null ? st.mode === 'play' : st.autoAdvance });
      if (st.mode === 'play') {
        const name = readName();
        if (!name) { toast('Enter your name so you can play too!'); $('#nameInput').focus(); return; }
        payload.name = name;
        payload.avatar = L.profile.avatar;
      }
      t.disabled = true;
      const res = await emit('host:create', payload);
      t.disabled = false;
      if (!res.ok) return toast(res.error || 'Could not create game.');
      saveSession({ code: res.code, hostToken: res.hostToken, playerId: res.playerId });
      L.view = 'game';
      keepAwake();
    },
    async start(t) {
      t.disabled = true;
      const res = await emit('host:start');
      if (!res.ok) { t.disabled = false; toast(res.error); }
    },
    async next(t) {
      t.disabled = true;
      const res = await emit('host:next');
      if (!res.ok) { t.disabled = false; if (res.error) toast(res.error); }
    },
    kick(t) {
      const p = L.S.players.find((x) => x.id === t.dataset.id);
      if (p && confirm(`Remove ${p.name} from the game?`)) emit('host:kick', { playerId: t.dataset.id });
    },
    async answer(t) {
      const s = L.S;
      if (!s || s.phase !== 'question' || s.me.answered) return;
      const i = +t.dataset.i;
      s.me.answered = true;
      s.me.myChoice = i;
      sfx.lock();
      window.Sound.vibrate(25);
      // instant feedback while the server confirms
      $$('.tile', app).forEach((b, j) => { b.classList.add(j === i ? 'mine' : 'dim'); b.removeAttribute('data-act'); });
      t.classList.add('pressed');
      const res = await emit('player:answer', { qIndex: s.qIndex, choice: i });
      if (!res.ok && L.S && L.S.phase === 'question') toast('Too late!');
      if (L.S && L.S.phase === 'question') {
        L.S.me.answered = true;
        L.S.me.myChoice = i;
        render();
      }
    },
    again() { emit('host:lobby'); },
    hostHere() {
      if (!L.replacedSession) return go('home');
      saveSession(L.replacedSession);
      L.replacedSession = null;
      L.takeover = true;
      resume();
    },
    end() {
      if (!confirm('End the game for everyone?')) return;
      emit('host:end');
      endSession();
      go('home');
    },
    async share() {
      const url = `${location.protocol}//${joinUrl(L.S.code)}`;
      let shareUrl = url;
      try {
        const r = await fetch(`/api/join-url/${L.S.code}`).then((x) => x.json());
        shareUrl = r.url || url;
      } catch (e) { /* use local url */ }
      if (navigator.share) {
        navigator.share({ title: 'Join my Bible Battle!', text: `Join my Bible Battle game with code ${L.S.code}`, url: shareUrl }).catch(() => {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(shareUrl).then(() => toast('Link copied!'));
      } else {
        toast(shareUrl, 5000);
      }
    },
  };

  function readNameIfPresent() {
    const el = $('#nameInput');
    if (el) { L.profile.name = el.value; store.set('bb:profile', L.profile); }
  }

  function rerenderKeepScroll(tapped) {
    const y = window.scrollY;
    const sel = tapped && ['act', 'k', 'v'].filter((n) => tapped.dataset[n] != null).map((n) => `[data-${n}="${CSS.escape(tapped.dataset[n])}"]`).join('');
    render();
    window.scrollTo(0, y);
    // The tapped button was replaced by the re-render: pop its replacement instead.
    const el = sel && $(sel, app);
    if (el) el.classList.add('tapped');
  }

  // ---------- Training Camp (solo practice, all in the browser) ----------
  const TR = window.BBTraining;
  const DRILL_NAMES = { 'pick-ref': 'Recognize', 'pick-verse': 'Recall the words', cloze: 'Fill the gaps', build: 'Name it' };
  const DRILL_KICKERS = { 'pick-ref': 'Which reference is this?', 'pick-verse': 'Which verse is…', cloze: 'Fill the gaps', build: 'Name the reference' };
  const THEME = { text: 'I have hidden your word in my heart that I might not sin against you.', ref: 'Psalm 119:11' };

  const progressKey = (setId) => `bb:camp:${setId}`;
  const loadProgress = (setId) => store.get(progressKey(setId), {}) || {};
  const saveProgress = (setId, p) => store.set(progressKey(setId), p);
  const saveCampSetup = () => store.set('bb:campSetup', L.campSetup);

  function loadCampSet(id) {
    if (L.campSets[id]) return Promise.resolve(L.campSets[id]);
    return fetch(`/api/sets/${encodeURIComponent(id)}`)
      .then((r) => { if (!r.ok) throw new Error('set'); return r.json(); })
      .then((raw) => (L.campSets[id] = TR.prepareSet(raw)));
  }

  function loadSetsMeta() {
    if (L.sets) return Promise.resolve(L.sets);
    return fetch('/api/sets').then((r) => r.json()).then((d) => (L.sets = d));
  }

  /** The verses picked on the camp screen. */
  function campVerses(set) {
    const g = L.campSetup.groups;
    return g.length ? set.verses.filter((v) => g.includes(v.group)) : set.verses;
  }

  function openCamp() {
    go('camp');
    loadSetsMeta()
      .then((sets) => {
        if (!sets.some((x) => x.id === L.campSetup.setId)) L.campSetup.setId = sets[0].id;
        return loadCampSet(L.campSetup.setId);
      })
      .then(() => { if (L.view === 'camp') rerenderKeepScroll(); })
      .catch(() => { if (L.view === 'camp') toast('Could not load the verses. Check your connection.'); });
  }

  function viewCamp() {
    const st = L.campSetup;
    const set = L.campSets[st.setId];
    if (!L.sets || !set) return `<section class="camp card-panel"><p class="loading">Loading verses…</p></section>`;
    st.groups = st.groups.filter((id) => set.groups.some((g) => g.id === id));
    const all = !st.groups.length;
    const progress = loadProgress(set.id);
    const now = Date.now();
    const verses = campVerses(set);
    const recs = verses.map((v) => TR.recordFor(progress, v.ref));
    const mastered = recs.filter((r) => r.level >= TR.MASTERED).length;
    const due = recs.filter((r) => r.level > 0 && r.due <= now).length;
    const fresh = recs.filter((r) => r.level === 0).length;
    const streak = TR.currentStreak(store.get('bb:camp:streak', null));
    const anyProgress = Object.keys(progress).length > 0;

    const map = set.groups
      .map((g) => {
        const on = all || st.groups.includes(g.id);
        const dots = g.verses
          .map((v) => {
            const lvl = TR.recordFor(progress, v.ref).level;
            return `<button type="button" class="dot l${lvl}" data-act="dot" data-ref="${esc(v.ref)}" data-l="${lvl}" title="${esc(v.ref)} · ${esc(TR.LEVELS[lvl].name)}" aria-label="${esc(v.ref)}: ${esc(TR.LEVELS[lvl].name)}"></button>`;
          })
          .join('');
        return `<div class="pm-group ${on ? '' : 'off'}"><div class="pm-name">${g.label ? `<em>${esc(g.label)}</em> ` : ''}${esc(g.name)}</div><div class="pm-dots">${dots}</div></div>`;
      })
      .join('');
    const legend = TR.LEVELS.map((l, i) => `<span><i class="dot l${i}"></i>${esc(l.name)}</span>`).join('');

    const setPicker =
      L.sets.length > 1
        ? `<div class="setup-block"><div class="field-label">Verse set</div><div class="set-list">${L.sets
            .map((x) => `<button type="button" class="set-card ${x.id === set.id ? 'sel' : ''}" data-act="campSet" data-v="${esc(x.id)}"><b>${esc(x.name)}</b><small>${esc(x.translation)}</small></button>`)
            .join('')}</div></div>`
        : '';

    let nextUp = 'Start with a few new verses.';
    if (due) nextUp = `${due} verse${due === 1 ? '' : 's'} ready for review.`;
    else if (fresh && anyProgress) nextUp = `${fresh} new verse${fresh === 1 ? '' : 's'} to learn.`;
    else if (!fresh && mastered === verses.length) nextUp = 'Every verse mastered! Keep them sharp.';
    else if (anyProgress) nextUp = 'Keep climbing the ladder.';

    return `
      <section class="camp card-panel">
        <div class="camp-ico">🏕️</div>
        <h2>Training Camp</h2>
        <p class="camp-sub">Solo practice with no timer and no scores. Learn each verse with its reference, one step at a time.</p>
        <blockquote class="theme-verse"><p>“${esc(THEME.text)}”</p><cite>${esc(THEME.ref)}</cite></blockquote>
        <div class="camp-stats">
          <div><b>${mastered}<small>/${verses.length}</small></b><span>mastered</span></div>
          <div><b>${due}</b><span>to review</span></div>
          <div><b>🔥${streak}</b><span>day streak</span></div>
        </div>
        ${setPicker}
        <div class="setup-block">
          <div class="field-label">Which verses? <span class="muted">${verses.length} verses</span></div>
          <div class="chips">
            <button type="button" class="chip ${all ? 'sel' : ''}" data-act="campGroup" data-v="">All</button>
            ${set.groups.map((g) => `<button type="button" class="chip ${st.groups.includes(g.id) ? 'sel' : ''}" data-act="campGroup" data-v="${esc(g.id)}">${g.label ? `<em>${esc(g.label)}</em>` : ''}${esc(g.name)} <small>${g.verses.length}</small></button>`).join('')}
          </div>
        </div>
        <div class="setup-block">
          <div class="field-label">Your progress</div>
          <div class="pmap">${map}</div>
          <div class="pm-legend">${legend}</div>
        </div>
        <div class="setup-block">
          <div class="field-label">Prompts per round</div>
          ${seg('size', [5, 10, 20], st.size).replace(/data-act="setup"/g, 'data-act="campSize"')}
        </div>
        <p class="next-up">${esc(nextUp)}</p>
        <button class="btn btn-gold btn-xl" data-act="campStart">Start training 💪</button>
        ${anyProgress ? `<button class="link small" data-act="campReset">Reset progress for this set</button>` : ''}
        <button class="link" data-act="home">← Back</button>
        <p class="copyright">${esc(set.copyright || '')}</p>
      </section>`;
  }

  // ----- a round -----

  function saveRound() {
    const c = L.camp;
    if (!c) return tabStore.del('bb:campRound');
    tabStore.set('bb:campRound', { setId: c.setId, size: c.size, queue: c.queue, pos: c.pos, answered: !!c.answer, results: c.results, right: c.right, total: c.total, at: Date.now() });
  }

  function endRound() {
    L.camp = null;
    tabStore.del('bb:campRound');
  }

  function startRound() {
    const st = L.campSetup;
    const set = L.campSets[st.setId];
    if (!set) return;
    const verses = campVerses(set);
    const queue = TR.planRound(verses, loadProgress(set.id), { size: st.size });
    if (!queue.length) return toast('Pick some verses first.');
    L.camp = { setId: set.id, size: st.size, queue, pos: 0, results: {}, right: 0, total: 0 };
    nextPrompt();
    sfx.go();
    keepAwake();
    go('drill');
  }

  function nextPrompt() {
    const c = L.camp;
    const set = L.campSets[c.setId];
    const ref = c.queue[c.pos];
    const verse = set.verses.find((v) => v.ref === ref);
    const level = TR.recordFor(loadProgress(c.setId), ref).level;
    c.prompt = TR.makePrompt(verse, level, set);
    c.answer = null;
    c.fill = c.prompt.type === 'cloze' ? c.prompt.blanks.map(() => null) : null;
    c.entry = { book: null, text: '' };
    saveRound();
  }

  /** Score an answer, save progress, and show the feedback. */
  function submitAnswer(correct, detail = {}) {
    const c = L.camp;
    if (!c || c.answer) return;
    const p = c.prompt;
    const progress = loadProgress(c.setId);
    const before = TR.recordFor(progress, p.ref);
    const after = TR.applyResult(before, correct, Date.now());
    progress[p.ref] = after;
    saveProgress(c.setId, progress);
    store.set('bb:camp:streak', TR.touchStreak(store.get('bb:camp:streak', null)));

    const r = c.results[p.ref] || (c.results[p.ref] = { start: before.level, end: before.level, missed: false });
    r.end = after.level;
    if (!correct) r.missed = true;
    c.total++;
    if (correct) c.right++;
    let again = false;
    if (!correct) {
      const q = TR.requeue(c.queue, c.pos, p.ref, { maxLen: c.size * 2 });
      again = q.length > c.queue.length;
      c.queue = q;
    }
    c.answer = Object.assign({ correct, before: before.level, after: after.level, ivl: after.ivl, again }, detail);
    saveRound();

    if (correct) {
      sfx.correct();
      window.Sound.vibrate([30, 40, 60]);
      if (after.level >= TR.MASTERED && before.level < TR.MASTERED) {
        setTimeout(() => { sfx.fanfare(); burst(120); }, 350);
      } else if (after.level > before.level) {
        setTimeout(() => sfx.place(), 350);
      }
    } else {
      sfx.wrong();
      window.Sound.vibrate([120, 60, 120]);
    }
    render();
  }

  function continueRound() {
    const c = L.camp;
    if (!c || !c.answer) return;
    c.pos++;
    if (c.pos >= c.queue.length) {
      c.answer = null;
      saveRound();
      sfx.fanfare();
      go('campDone');
      return;
    }
    nextPrompt();
    sfx.whoosh();
    render();
  }

  function levelBadge(p) {
    if (p.review) return `<div class="lvl-badge l5">⭐ Review · ${esc(DRILL_NAMES[p.type])}</div>`;
    if (p.level === 0) return `<div class="lvl-badge l0">✨ New verse · ${esc(DRILL_NAMES[p.type])}</div>`;
    return `<div class="lvl-badge l${p.level}">Level ${p.level} · ${esc(TR.LEVELS[p.level].name)}</div>`;
  }

  function viewDrill() {
    const c = L.camp;
    if (!c || !c.prompt) return `<section class="drill"><p class="loading">Loading…</p></section>`;
    const p = c.prompt;
    const pct = Math.round((100 * (c.pos + (c.answer ? 1 : 0))) / c.queue.length);
    const top = `
      <div class="drill-top">
        <div class="drill-count">${Math.min(c.pos + 1, c.queue.length)} <span>of ${c.queue.length}</span></div>
        <div class="drill-bar"><i style="width:${pct}%"></i></div>
      </div>
      ${levelBadge(p)}`;
    return `<section class="drill ${c.answer ? 'answered' : ''} drill-${p.type}">${top}${c.answer ? feedbackHtml(c) : drillWork(c)}</section>`;
  }

  function drillWork(c) {
    const p = c.prompt;
    const set = L.campSets[c.setId];
    if (p.type === 'pick-ref' || p.type === 'pick-verse') {
      const reverse = p.type === 'pick-verse';
      const prompt = reverse
        ? `<div class="prompt ref-prompt"><div class="prompt-kicker">${DRILL_KICKERS[p.type]}</div><div class="prompt-text big-ref" data-fit data-max="46" data-min="20"><span>${refHtml(p.prompt)}</span></div></div>`
        : `<div class="prompt"><div class="prompt-kicker">${DRILL_KICKERS[p.type]}</div><div class="prompt-text verse" data-fit data-max="28" data-min="12"><span>${esc(p.prompt)}</span></div></div>`;
      const tiles = p.choices
        .map((ch, i) => `<button class="tile t${i}" data-act="campPick" data-i="${i}" aria-label="${TILE_NAMES[i]}: ${esc(ch)}"><span class="t-ico">${ICONS[i]}</span><span class="t-text">${reverse ? esc(ch) : refHtml(ch)}</span></button>`)
        .join('');
      return `${prompt}<div class="tiles ${reverse ? 'snippets' : ''}">${tiles}</div>`;
    }
    if (p.type === 'cloze') {
      return `<div id="drillWork" class="drill-work">${clozeWork(c, set)}</div>`;
    }
    return `
      <div class="prompt"><div class="prompt-kicker">${DRILL_KICKERS.build}</div><div class="prompt-text verse" data-fit data-max="26" data-min="12"><span>${esc(p.text)}</span></div></div>
      <div id="drillWork" class="drill-work">${buildWork(c)}</div>`;
  }

  function clozeWork(c, set) {
    const p = c.prompt;
    const used = new Set(c.fill.filter((x) => x != null));
    const next = c.fill.indexOf(null);
    const words = p.tokens
      .map((t, i) => {
        const k = p.blanks.indexOf(i);
        if (k < 0) return esc(t.pre + t.word + t.post);
        const f = c.fill[k];
        const slot = f == null
          ? `<button type="button" class="gap ${k === next ? 'next' : ''}" data-act="gapClear" data-k="${k}" aria-label="Gap ${k + 1}">&nbsp;</button>`
          : `<button type="button" class="gap filled" data-act="gapClear" data-k="${k}" aria-label="${esc(p.bank[f])}, tap to clear">${esc(p.bank[f])}</button>`;
        return `${esc(t.pre)}${slot}${esc(t.post)}`;
      })
      .join(' ');
    const bank = p.bank
      .map((w, i) => `<button type="button" class="wchip" data-act="chip" data-i="${i}" ${used.has(i) ? 'disabled' : ''}>${esc(w)}</button>`)
      .join('');
    return `
      <div class="prompt cloze-card">
        <div class="prompt-kicker">${DRILL_KICKERS.cloze}</div>
        <div class="cloze-text">${words}</div>
        <div class="prompt-ref">— ${refHtml(p.ref)} <small>${esc(translationOf(set, p.ref))}</small></div>
      </div>
      <div class="wbank">${bank}</div>
      <button class="btn btn-gold btn-xl" data-act="checkCloze" ${next === -1 ? '' : 'disabled'}>Check ✓</button>`;
  }

  function buildWork(c) {
    const p = c.prompt;
    const e = c.entry;
    const books = p.books.map((b) => `<button type="button" class="chip ${e.book === b ? 'sel' : ''}" data-act="book" data-v="${esc(b)}">${esc(b)}</button>`).join('');
    const keys = ['1', '2', '3', '⌫', '4', '5', '6', ':', '7', '8', '9', '-', '0'];
    const pad = keys.map((k) => `<button type="button" class="key ${/\d/.test(k) ? '' : 'sym'}" data-act="key" data-v="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`).join('');
    const ready = e.book && /^\d+:\d+(-\d+)?$/.test(e.text);
    return `
      <div class="book-chips">${books}</div>
      <div class="ref-entry"><span class="re-book ${e.book ? '' : 'empty'}">${e.book ? esc(e.book) : 'Pick the book'}</span> <span class="re-num">${esc(e.text)}<i class="caret"></i></span></div>
      <div class="keypad">${pad}<button type="button" class="key check btn-gold" data-act="checkBuild" ${ready ? '' : 'disabled'}>Check ✓</button></div>`;
  }

  /** Redraw only the working area (cloze or keypad), so taps don't replay the screen's entrance. */
  function paintWork() {
    const c = L.camp;
    const el = $('#drillWork');
    if (!c || !el) return render();
    el.innerHTML = c.prompt.type === 'cloze' ? clozeWork(c, L.campSets[c.setId]) : buildWork(c);
  }

  function translationOf(set, ref) {
    const v = set.verses.find((x) => x.ref === ref);
    return (v && v.translation) || set.translation || '';
  }

  function daysText(ms) {
    const d = Math.round(ms / (24 * 3600 * 1000));
    return d <= 1 ? 'tomorrow' : `in ${d} days`;
  }

  function feedbackHtml(c) {
    const a = c.answer;
    const p = c.prompt;
    const set = L.campSets[c.setId];
    let title;
    let sub;
    if (a.correct) {
      title = pick(CHEERS_RIGHT);
      if (a.after >= TR.MASTERED && a.before < TR.MASTERED) sub = '🏆 Mastered! This verse is hidden in your heart.';
      else if (p.review) sub = `⭐ Still sharp. It comes back for review ${daysText(a.ivl)}.`;
      else sub = `⬆ Level ${a.after}: ${esc(TR.LEVELS[a.after].name)}`;
    } else {
      title = pick(CHEERS_WRONG);
      sub = a.after < a.before ? `⬇ Back to level ${a.after}: ${esc(TR.LEVELS[a.after].name)}.` : 'Read it through once more.';
      if (a.again) sub += ' It will come back this round.';
    }
    let yours = '';
    if (!a.correct && a.picked != null) yours = `<div class="fb-yours">You picked: <b>${p.type === 'pick-ref' ? refHtml(a.picked) : esc(a.picked)}</b></div>`;
    if (!a.correct && a.entered) yours = `<div class="fb-yours">You entered: <b>${esc(a.entered)}</b></div>`;
    let verse = esc(p.text);
    if (p.type === 'cloze') {
      verse = p.tokens
        .map((t, i) => {
          const k = p.blanks.indexOf(i);
          if (k < 0) return esc(t.pre + t.word + t.post);
          const ok = a.filled && TR.norm(a.filled[k]) === TR.norm(t.word);
          return `${esc(t.pre)}<mark class="${ok ? 'ok' : 'miss'}">${esc(t.word)}</mark>${!ok && a.filled ? ` <s>${esc(a.filled[k])}</s>` : ''}${esc(t.post)}`;
        })
        .join(' ');
    }
    const last = c.pos >= c.queue.length - 1;
    return `
      <div class="fb ${a.correct ? 'good' : 'bad'}">
        <div class="fb-banner"><span class="fb-icon">${a.correct ? '✅' : '❌'}</span><div><div class="fb-title">${title}</div><div class="fb-sub">${sub}</div></div></div>
        ${yours}
        <div class="answer-card fb-card">
          <div class="answer-ref">${refHtml(p.ref)} <small>${esc(translationOf(set, p.ref))}</small></div>
          <div class="answer-verse">${verse}</div>
        </div>
        <button class="btn btn-gold btn-xl" data-act="campNext" autofocus>${last ? 'Finish round 🏁' : 'Continue ➜'}</button>
      </div>`;
  }

  function viewCampDone() {
    const c = L.camp;
    if (!c) return `<section class="camp-done card-panel"><p class="loading">…</p></section>`;
    const set = L.campSets[c.setId];
    const progress = loadProgress(c.setId);
    const refs = Object.keys(c.results);
    const newlyMastered = refs.filter((r) => c.results[r].end >= TR.MASTERED && c.results[r].start < TR.MASTERED);
    const masteredAll = campVerses(set).filter((v) => TR.recordFor(progress, v.ref).level >= TR.MASTERED).length;
    const streak = TR.currentStreak(store.get('bb:camp:streak', null));
    const rows = refs
      .map((ref) => {
        const r = c.results[ref];
        const d = r.end - r.start;
        const arrow = d > 0 ? `<span class="up">⬆${d}</span>` : d < 0 ? `<span class="down">⬇${-d}</span>` : '<span class="same">•</span>';
        return `<div class="lc-row"><span class="dot l${r.end}"></span><span class="lc-ref">${refHtml(ref)}</span><span class="lc-lvl">${esc(TR.LEVELS[r.end].name)}</span>${arrow}</div>`;
      })
      .join('');
    const missed = refs.filter((r) => c.results[r].missed);
    const review = missed.length
      ? `<div class="review"><h3>📖 Verses to review</h3>${missed
          .map((ref) => {
            const v = set.verses.find((x) => x.ref === ref);
            return `<details class="rv"><summary>${esc(ref)}</summary><p>${esc(v ? v.text : '')} <small>${esc(translationOf(set, ref))}</small></p></details>`;
          })
          .join('')}</div>`
      : `<div class="review perfect">🌟 No misses this round!</div>`;
    return `
      <section class="camp-done card-panel">
        <div class="camp-ico">${newlyMastered.length ? '🏆' : '🏕️'}</div>
        <h2>Round complete</h2>
        ${newlyMastered.length ? `<p class="camp-sub gold">You mastered ${newlyMastered.length} verse${newlyMastered.length === 1 ? '' : 's'}!</p>` : ''}
        <div class="camp-stats">
          <div><b>${c.right}<small>/${c.total}</small></b><span>right</span></div>
          <div><b>${masteredAll}</b><span>mastered</span></div>
          <div><b>🔥${streak}</b><span>day streak</span></div>
        </div>
        <div class="lc-list">${rows}</div>
        ${review}
        <button class="btn btn-gold btn-xl" data-act="campStart">Keep training 💪</button>
        <button class="btn btn-ghost btn-xl" data-act="toCamp">Back to camp</button>
      </section>`;
  }

  Object.assign(actions, {
    toCamp() {
      endRound();
      openCamp();
    },
    campSet(t) {
      L.campSetup.setId = t.dataset.v;
      L.campSetup.groups = [];
      saveCampSetup();
      sfx.tap();
      openCamp();
    },
    campGroup(t) {
      const set = L.campSets[L.campSetup.setId];
      const v = t.dataset.v;
      if (!v) L.campSetup.groups = [];
      else {
        const g = new Set(L.campSetup.groups);
        g.has(v) ? g.delete(v) : g.add(v);
        L.campSetup.groups = g.size === set.groups.length ? [] : [...g];
      }
      saveCampSetup();
      sfx.tap();
      rerenderKeepScroll(t);
    },
    campSize(t) {
      L.campSetup.size = +t.dataset.v;
      saveCampSetup();
      sfx.tap();
      rerenderKeepScroll(t);
    },
    dot(t) {
      toast(`${t.dataset.ref} · ${TR.LEVELS[+t.dataset.l].name}`);
    },
    campReset() {
      const set = L.campSets[L.campSetup.setId];
      if (!set || !confirm(`Reset all your Training Camp progress for ${set.name}?`)) return;
      store.del(progressKey(set.id));
      rerenderKeepScroll();
    },
    campStart() {
      startRound();
    },
    campPick(t) {
      const c = L.camp;
      if (!c || c.answer) return;
      const i = +t.dataset.i;
      const correct = i === c.prompt.correctIndex;
      submitAnswer(correct, { picked: c.prompt.choices[i] });
    },
    chip(t) {
      const c = L.camp;
      const k = c.fill.indexOf(null);
      if (k < 0) return;
      c.fill[k] = +t.dataset.i;
      sfx.tap();
      paintWork();
    },
    gapClear(t) {
      const c = L.camp;
      const k = +t.dataset.k;
      if (c.fill[k] == null) return;
      c.fill[k] = null;
      sfx.tap();
      paintWork();
    },
    checkCloze() {
      const c = L.camp;
      if (!c || c.answer || c.fill.includes(null)) return;
      const filled = c.fill.map((i) => c.prompt.bank[i]);
      submitAnswer(TR.checkCloze(c.prompt, filled), { filled });
    },
    book(t) {
      L.camp.entry.book = t.dataset.v;
      sfx.tap();
      paintWork();
    },
    key(t) {
      typeKey(t.dataset.v);
    },
    checkBuild() {
      const c = L.camp;
      if (!c || c.answer) return;
      const e = c.entry;
      if (!e.book || !/^\d+:\d+(-\d+)?$/.test(e.text)) return;
      submitAnswer(TR.checkBuild(c.prompt, e), { entered: `${e.book} ${e.text}` });
    },
    campNext() {
      continueRound();
    },
  });

  /** One key on the reference keypad: digits, then ":" once, then "-" once. */
  function typeKey(k) {
    const c = L.camp;
    if (!c || c.answer || c.prompt.type !== 'build') return;
    let t = c.entry.text;
    if (k === '⌫') t = t.slice(0, -1);
    else if (/\d/.test(k)) { if (t.length < 9 && !/^0$|[:-]0$/.test(t)) t += k; }
    else if (k === ':') { if (/^\d+$/.test(t)) t += ':'; }
    else if (k === '-') { if (/^\d+:\d+$/.test(t)) t += '-'; }
    if (t === c.entry.text) return;
    c.entry.text = t;
    sfx.tap();
    paintWork();
  }

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const c = L.camp;
    if (L.view !== 'drill' || !c || !c.prompt) return;
    if (e.target.closest('input, textarea')) return;
    // Enter or Space on a focused button already clicks it.
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button')) return;
    if (c.answer) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); continueRound(); }
      return;
    }
    const p = c.prompt;
    let handled = true;
    if ((p.type === 'pick-ref' || p.type === 'pick-verse') && /^[1-4]$/.test(e.key)) {
      const t = $(`.tile[data-i="${+e.key - 1}"]`, app);
      if (t) actions.campPick(t);
    } else if (p.type === 'build' && /^[\d:-]$/.test(e.key)) typeKey(e.key);
    else if (p.type === 'build' && e.key === 'Backspace') typeKey('⌫');
    else if (p.type === 'build' && e.key === 'Enter') actions.checkBuild();
    else if (p.type === 'cloze' && e.key === 'Enter') actions.checkCloze();
    else handled = false;
    // The feedback's Continue button takes focus: stop this same key from pressing it.
    if (handled) e.preventDefault();
  });

  /** A reload (or the phone discarding the page) mid-round picks the round up again. */
  function restoreRound() {
    const saved = tabStore.get('bb:campRound', null);
    if (!saved || L.session || urlCode || !(Date.now() - (saved.at || 0) < SESSION_MAX_MS)) return;
    L.view = 'camp';
    loadCampSet(saved.setId)
      .then(() => {
        if (L.view !== 'camp') return;
        L.camp = Object.assign({}, saved);
        if (L.camp.answered) L.camp.pos++; // that answer is already saved: move on
        if (L.camp.pos >= L.camp.queue.length) return go('campDone');
        nextPrompt();
        go('drill');
      })
      .catch(() => { endRound(); go('home'); });
  }
  restoreRound();

  app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    const fn = actions[t.dataset.act];
    if (fn) {
      e.preventDefault();
      fn(t);
    }
  });

  app.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target.dataset.form;
    if (form === 'code') {
      const code = $('#codeInput').value.toUpperCase().replace(/[^A-Z]/g, '');
      if (code.length !== 4) return toast('Game codes are 4 letters.');
      checkCode(code);
    } else if (form === 'profile') {
      const name = readName();
      if (!name) { toast('Pick a battle name first!'); return; }
      const btn = $('button[type=submit]', e.target);
      btn.disabled = true;
      const prev = store.get(`bb:pid:${L.joinCode}`, null);
      const res = await emit('player:join', { code: L.joinCode, name, avatar: L.profile.avatar, playerId: prev });
      btn.disabled = false;
      if (!res.ok) return toast(res.error || 'Could not join.');
      store.set(`bb:pid:${res.code}`, res.playerId);
      saveSession({ code: res.code, playerId: res.playerId });
      L.view = 'game';
      sfx.go();
      keepAwake();
    }
  });

  app.addEventListener('input', (e) => {
    if (e.target.id === 'codeInput') {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      e.target.value = v;
      if (v.length === 4) checkCode(v);
    }
  });

  $('#homeBtn').addEventListener('click', () => actions.home());
  const muteBtn = $('#muteBtn');
  const paintMute = () => { muteBtn.textContent = window.Sound.isMuted() ? '🔇' : '🔊'; };
  muteBtn.addEventListener('click', () => { window.Sound.setMuted(!window.Sound.isMuted()); paintMute(); });
  paintMute();

  // Initial paint while connecting
  render();
})();
