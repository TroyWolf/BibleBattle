// Synthesized sound effects + light background music (WebAudio, no files) and haptics.
(function () {
  'use strict';
  let ctx = null;
  let master = null;
  let musicGain = null;
  let muted = localStorage.getItem('bb:muted') === '1';

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.22;
      musicGain.connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // Browsers need a user gesture before audio can play.
  const unlock = () => ensure();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);

  function tone(freq, start, dur, { type = 'sine', vol = 0.3, to = null, dest = null, attack = 0.005 } = {}) {
    if (!ensure()) return;
    const t = ctx.currentTime + start;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function noise(start, dur, { vol = 0.2, filter = 1200, q = 1, type = 'bandpass' } = {}) {
    if (!ensure()) return;
    const t = ctx.currentTime + start;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filter;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }

  const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note → Hz

  const sfx = {
    tap() { tone(660, 0, 0.08, { type: 'triangle', vol: 0.2 }); },
    pop() { tone(500, 0, 0.12, { type: 'sine', vol: 0.3, to: 1100 }); },
    tick() { tone(1200, 0, 0.04, { type: 'square', vol: 0.06 }); },
    tickUrgent() { tone(1500, 0, 0.06, { type: 'square', vol: 0.12 }); tone(1000, 0.08, 0.05, { type: 'square', vol: 0.08 }); },
    count() { tone(N(72), 0, 0.18, { type: 'triangle', vol: 0.35 }); },
    go() { [72, 76, 79, 84].forEach((n, i) => tone(N(n), i * 0.05, 0.3, { type: 'triangle', vol: 0.3 })); },
    lock() { tone(N(79), 0, 0.09, { type: 'square', vol: 0.12 }); tone(N(84), 0.07, 0.14, { type: 'square', vol: 0.12 }); },
    correct() {
      [76, 80, 83, 88].forEach((n, i) => tone(N(n), i * 0.08, 0.35, { type: 'triangle', vol: 0.32 }));
      tone(N(88), 0.32, 0.6, { type: 'sine', vol: 0.2 });
    },
    wrong() {
      tone(220, 0, 0.35, { type: 'sawtooth', vol: 0.18, to: 110 });
      tone(233, 0.02, 0.35, { type: 'sawtooth', vol: 0.12, to: 116 });
    },
    timesUp() { tone(N(67), 0, 0.2, { type: 'square', vol: 0.15 }); tone(N(60), 0.2, 0.4, { type: 'square', vol: 0.15 }); },
    whoosh() { noise(0, 0.45, { vol: 0.25, filter: 900, q: 0.6 }); },
    drumroll(dur = 2.6) {
      for (let t = 0; t < dur; t += 0.045) noise(t, 0.05, { vol: 0.08 + (t / dur) * 0.22, filter: 400, q: 0.8, type: 'lowpass' });
      noise(dur, 0.6, { vol: 0.5, filter: 3000, q: 0.3 });
      tone(80, dur, 0.4, { type: 'sine', vol: 0.6, to: 40 });
    },
    fanfare() {
      const seq = [[67, 0], [72, 0.15], [76, 0.3], [79, 0.45], [76, 0.7], [79, 0.85]];
      seq.forEach(([n, t]) => { tone(N(n), t, 0.3, { type: 'sawtooth', vol: 0.12 }); tone(N(n - 12), t, 0.3, { type: 'triangle', vol: 0.18 }); });
      [72, 76, 79, 84].forEach((n) => tone(N(n), 1.0, 1.4, { type: 'triangle', vol: 0.16 }));
    },
    place() { tone(N(60), 0, 0.25, { type: 'triangle', vol: 0.3 }); tone(N(67), 0.1, 0.35, { type: 'triangle', vol: 0.3 }); },
  };

  // ---- Background music: a looping step sequencer ----
  const PATTERNS = {
    // Bright, bouncy lobby loop
    lobby: { bpm: 112, bass: [48, 48, 55, 55, 53, 53, 55, 55], lead: [72, null, 76, 79, null, 76, 74, null, 72, null, 76, 79, 81, 79, 76, 74] },
    // Driving "thinking" loop
    think: { bpm: 132, bass: [45, 45, 45, 45, 41, 41, 43, 43], lead: [69, 72, 76, 72, 69, 72, 76, 72, 65, 69, 72, 69, 67, 71, 74, 71] },
  };
  let musicTimer = null;
  let current = null;

  function startMusic(name) {
    if (current === name) return;
    stopMusic();
    if (!ensure()) return;
    const p = PATTERNS[name];
    if (!p) return;
    current = name;
    const step = 60 / p.bpm / 2; // eighth notes
    let i = 0;
    let next = ctx.currentTime + 0.05;
    musicTimer = setInterval(() => {
      while (next < ctx.currentTime + 0.25) {
        const off = next - ctx.currentTime;
        const lead = p.lead[i % p.lead.length];
        if (lead) tone(N(lead), off, step * 0.9, { type: 'triangle', vol: 0.18, dest: musicGain });
        if (i % 2 === 0) {
          const b = p.bass[(i / 2) % p.bass.length];
          tone(N(b - 12), off, step * 1.8, { type: 'sine', vol: 0.4, dest: musicGain });
        }
        if (i % 4 === 2) noise(off, 0.05, { vol: 0.05, filter: 7000, q: 1, type: 'highpass' });
        i++;
        next += step;
      }
    }, 60);
  }

  function stopMusic() {
    clearInterval(musicTimer);
    musicTimer = null;
    current = null;
  }

  function setMuted(m) {
    muted = m;
    localStorage.setItem('bb:muted', m ? '1' : '0');
    if (master) master.gain.value = m ? 0 : 0.8;
  }

  function vibrate(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (e) { /* ignore */ }
    }
  }

  window.Sound = {
    sfx,
    startMusic,
    stopMusic,
    setMuted,
    isMuted: () => muted,
    vibrate,
  };
})();
