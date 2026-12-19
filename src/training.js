/*
 * Training Camp: solo memorization logic. Pure functions, shared by the
 * browser (global BBTraining) and the tests.
 *
 * Each verse sits on a level of the recall ladder:
 *   0 New · 1 Recognize · 2 Recall the words · 3 Fill the gaps · 4 Name it · 5 Mastered
 * The level is the drill the verse is on now. A right answer moves it up one
 * level, a wrong answer moves it down one (never below 1).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./refs'), require('./questions'));
  else root.BBTraining = factory(root.BBRefs, root.BBQuestions);
})(typeof self !== 'undefined' ? self : this, function (refs, questions) {
  'use strict';
  const { parseRef } = refs;
  const { pickDistractors, snippet, shuffle } = questions;

  const LEVELS = [
    { name: 'New', hint: 'Not started yet' },
    { name: 'Recognize', hint: 'See the verse, pick its reference' },
    { name: 'Recall the words', hint: 'See the reference, pick its verse' },
    { name: 'Fill the gaps', hint: 'Put the missing words back' },
    { name: 'Name it', hint: 'Give the book, chapter and verse' },
    { name: 'Mastered', hint: 'Hidden in your heart' },
  ];
  const MASTERED = 5;

  const MIN = 60 * 1000;
  const DAY = 24 * 60 * MIN;
  // When a verse is due again after a right answer, by its new level.
  const INTERVAL = [0, 0, 0, 10 * MIN, DAY, 3 * DAY];
  const MAX_IVL = 60 * DAY;

  const STOP = new Set(
    ('the and that this with from your have will they them their there then than what when which who whom whose ' +
      'into unto upon were been being shall should would could also only over such very just like each other ' +
      'about after before because does done for are was not but you all any can his her him its our out has had')
      .split(' ')
  );

  // ---------- sets ----------

  /** Flatten a raw set file ({ groups: [{ verses }] }) into the loaded shape the question code expects. */
  function prepareSet(raw) {
    const verses = [];
    for (const g of raw.groups) {
      for (const v of g.verses) verses.push({ ...v, group: g.id, parsed: parseRef(v.ref) });
    }
    return { ...raw, verses };
  }

  // ---------- progress ----------

  function blankRecord() {
    return { level: 0, due: 0, ivl: 0, right: 0, wrong: 0, last: 0 };
  }

  function recordFor(progress, ref) {
    return Object.assign(blankRecord(), progress && progress[ref]);
  }

  /** The record after one answer. Returns a new object. */
  function applyResult(rec, correct, now = Date.now()) {
    const r = Object.assign(blankRecord(), rec);
    r.last = now;
    if (correct) {
      r.right++;
      if (r.level >= MASTERED) {
        r.ivl = Math.min(MAX_IVL, Math.max(INTERVAL[MASTERED], (r.ivl || 0) * 2));
      } else {
        r.level = Math.max(1, r.level) + 1;
        r.ivl = INTERVAL[r.level];
      }
      r.due = now + r.ivl;
    } else {
      r.wrong++;
      r.level = Math.max(1, r.level - 1);
      r.ivl = 0;
      r.due = now;
    }
    return r;
  }

  function isDue(rec, now) {
    return rec.level > 0 && rec.due <= now;
  }

  /**
   * The verse refs for one round, in the order to ask them.
   * Priority: verses that are due (lowest level, then most overdue), then up to
   * `maxNew` new verses, then verses not yet due. When fewer distinct verses
   * are picked than `size`, they repeat (so new verses climb the ladder within
   * the round), never twice in a row.
   */
  function planRound(verses, progress, { size = 10, now = Date.now(), maxNew = 4, rng = Math.random } = {}) {
    const recs = verses.map((v) => ({ v, r: recordFor(progress, v.ref) }));
    const due = shuffle(recs.filter((x) => isDue(x.r, now)), rng).sort((a, b) => a.r.level - b.r.level || a.r.due - b.r.due);
    const fresh = shuffle(recs.filter((x) => x.r.level === 0), rng).slice(0, maxNew);
    const later = shuffle(recs.filter((x) => x.r.level > 0 && !isDue(x.r, now)), rng).sort((a, b) => a.r.level - b.r.level || a.r.due - b.r.due);
    const picked = [...due, ...fresh, ...later].slice(0, size).map((x) => x.v.ref);
    if (!picked.length) return [];

    const queue = [];
    while (queue.length < size) {
      const batch = shuffle(picked, rng);
      if (queue.length && batch.length > 1 && batch[0] === queue[queue.length - 1]) batch.push(batch.shift());
      queue.push(...batch);
    }
    queue.length = size;
    return queue;
  }

  /**
   * A missed verse comes back about `gap` prompts later. Returns a new queue.
   * Nothing is added if it already comes up again soon, or the round has grown
   * to `maxLen`.
   */
  function requeue(queue, pos, ref, { gap = 3, maxLen = Infinity } = {}) {
    const q = queue.slice();
    const soon = q.slice(pos + 1, pos + 1 + gap + 2);
    if (soon.includes(ref) || q.length >= maxLen) return q;
    let at = Math.min(pos + 1 + gap, q.length);
    // Don't land right next to another copy of the same verse.
    while (at < q.length && (q[at - 1] === ref || q[at] === ref)) at++;
    q.splice(at, 0, ref);
    return q;
  }

  // ---------- prompts ----------

  /** Which drill a verse at this level gets. Mastered verses review with the two hardest drills. */
  function drillFor(level, rng = Math.random) {
    if (level <= 1) return 'pick-ref';
    if (level === 2) return 'pick-verse';
    if (level === 3) return 'cloze';
    if (level === 4) return 'build';
    return rng() < 0.5 ? 'cloze' : 'build';
  }

  /** Letters and digits only, lowercased, for comparing words. */
  function norm(w) {
    return String(w || '')
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^\p{L}\p{N}']/gu, '')
      .replace(/^'+|'+$/g, '');
  }

  /** Split a verse into words, keeping the punctuation around each word apart. */
  function tokenize(text) {
    return String(text)
      .trim()
      .split(/\s+/)
      .map((t) => {
        const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(t);
        return { pre: m[1], word: m[2], post: m[3] };
      });
  }

  const isContent = (w) => norm(w).length >= 4 && !STOP.has(norm(w));

  function makeCloze(verse, set, { hard = false, rng = Math.random } = {}) {
    const tokens = tokenize(verse.text);
    const frac = hard ? 0.35 : 0.2;
    const want = Math.max(1, Math.min(6, Math.round(tokens.length * frac)));
    let pool = tokens.map((t, i) => i).filter((i) => isContent(tokens[i].word));
    if (pool.length < want) pool = tokens.map((t, i) => i).filter((i) => norm(tokens[i].word).length >= 2);
    pool = shuffle(pool, rng);
    // Spread the gaps out: skip words right next to one already chosen, unless we run short.
    const chosen = [];
    for (const i of pool) {
      if (chosen.length >= want) break;
      if (!chosen.some((c) => Math.abs(c - i) <= 1)) chosen.push(i);
    }
    for (const i of pool) {
      if (chosen.length >= want) break;
      if (!chosen.includes(i)) chosen.push(i);
    }
    const blanks = chosen.sort((a, b) => a - b);
    const answers = blanks.map((i) => tokens[i].word);

    // Decoys: content words from other verses that don't appear in this one.
    const inVerse = new Set(tokens.map((t) => norm(t.word)));
    const decoyPool = [];
    const seen = new Set();
    for (const v of shuffle(set.verses, rng)) {
      if (v.ref === verse.ref) continue;
      for (const t of tokenize(v.text)) {
        const n = norm(t.word);
        if (isContent(t.word) && !inVerse.has(n) && !seen.has(n)) {
          seen.add(n);
          decoyPool.push(t.word);
        }
      }
      if (decoyPool.length > 40) break;
    }
    const decoys = shuffle(decoyPool, rng).slice(0, hard ? 3 : 2);
    return { type: 'cloze', tokens, blanks, answers, bank: shuffle([...answers, ...decoys], rng) };
  }

  /** Books to choose from in a "Name it" drill: the answer's book and up to 3 others from the set, look-alikes first. */
  function bookChoices(verse, set, rng = Math.random) {
    const book = verse.parsed.book;
    const base = (b) => b.replace(/^\d\s+/, '');
    const others = shuffle([...new Set(set.verses.map((v) => v.parsed.book))].filter((b) => b !== book), rng);
    others.sort((a, b) => (base(b) === base(book)) - (base(a) === base(book)));
    return shuffle([book, ...others.slice(0, 3)], rng);
  }

  /**
   * One prompt for a verse at a level.
   * @returns {{type:'pick-ref'|'pick-verse', prompt, choices, correctIndex}
   *         | {type:'cloze', tokens, blanks, answers, bank}
   *         | {type:'build', books, answer}}
   */
  function makePrompt(verse, level, set, rng = Math.random) {
    const drill = drillFor(level, rng);
    let p;
    if (drill === 'pick-ref' || drill === 'pick-verse') {
      const difficulty = drill === 'pick-ref' ? 0.35 : 0.65;
      const options = shuffle([verse, ...pickDistractors(verse, set.verses, difficulty, rng)], rng);
      const reverse = drill === 'pick-verse';
      p = {
        type: drill,
        prompt: reverse ? verse.ref : verse.text,
        choices: options.map((o) => (reverse ? snippet(o.text) : o.ref)),
        correctIndex: options.indexOf(verse),
      };
    } else if (drill === 'cloze') {
      p = makeCloze(verse, set, { hard: level >= MASTERED, rng });
    } else {
      p = { type: 'build', books: bookChoices(verse, set, rng), answer: { ...verse.parsed } };
    }
    return Object.assign(p, { ref: verse.ref, text: verse.text, level, review: level >= MASTERED });
  }

  /** Are the words put into the gaps right? Case and punctuation don't matter. */
  function checkCloze(prompt, filled) {
    return prompt.answers.length === (filled || []).length && prompt.answers.every((a, i) => norm(a) === norm(filled[i]));
  }

  /** Is "book" + "chapter:verse[-end]" exactly the answer's reference? */
  function checkBuild(prompt, { book, text }) {
    const t = String(text || '').replace(/[–—]/g, '-').replace(/\s+/g, '');
    if (!book || !/^\d+:\d+(-\d+)?$/.test(t)) return false;
    let p;
    try {
      p = parseRef(`${book} ${t}`);
    } catch (e) {
      return false;
    }
    const a = prompt.answer;
    return p.book === a.book && p.chapter === a.chapter && p.start === a.start && p.end === a.end;
  }

  // ---------- day streak ----------

  /** Local calendar day as YYYY-MM-DD. */
  function dayKey(d = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /** The streak after training today. Days that follow on from the last one add to it. */
  function touchStreak(streak, today = dayKey()) {
    const s = streak && streak.last ? streak : { last: '', count: 0 };
    if (s.last === today) return { last: today, count: s.count };
    const [y, m, d] = today.split('-').map(Number);
    const yesterday = dayKey(new Date(y, m - 1, d - 1));
    return { last: today, count: s.last === yesterday ? s.count + 1 : 1 };
  }

  /** The streak as it stands today: 0 once a day has been missed. */
  function currentStreak(streak, today = dayKey()) {
    if (!streak || !streak.last) return 0;
    const [y, m, d] = today.split('-').map(Number);
    return streak.last === today || streak.last === dayKey(new Date(y, m - 1, d - 1)) ? streak.count : 0;
  }

  return {
    LEVELS,
    MASTERED,
    INTERVAL,
    prepareSet,
    recordFor,
    applyResult,
    planRound,
    requeue,
    drillFor,
    makePrompt,
    makeCloze,
    tokenize,
    norm,
    checkCloze,
    checkBuild,
    dayKey,
    touchStreak,
    currentStreak,
  };
});
