'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const T = require('../src/training');
const { getSet, listSets, parseRef, overlaps } = require('../src/sets');

const NOW = Date.UTC(2026, 0, 15, 12);
const set = getSet('emaw');

test('training: prepareSet matches the server loader', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'sets', 'emaw.json'), 'utf8'));
  const prepared = T.prepareSet(raw);
  assert.deepEqual(prepared.verses, set.verses);
});

test('training: applyResult climbs and drops the ladder', () => {
  let r = T.recordFor({}, 'X');
  assert.equal(r.level, 0);
  r = T.applyResult(r, true, NOW);
  assert.equal(r.level, 2, 'a new verse answered right skips straight to level 2');
  assert.equal(r.right, 1);
  r = T.applyResult(r, true, NOW);
  assert.equal(r.level, 3);
  assert.equal(r.due, NOW + T.INTERVAL[3]);
  r = T.applyResult(r, false, NOW);
  assert.equal(r.level, 2);
  assert.equal(r.due, NOW);
  assert.equal(r.ivl, 0);
  assert.equal(r.wrong, 1);

  const fresh = T.applyResult(T.recordFor({}, 'Y'), false, NOW);
  assert.equal(fresh.level, 1, 'never below level 1 once seen');
  assert.equal(T.applyResult(fresh, false, NOW).level, 1);

  let m = { level: 4, due: 0, ivl: 0, right: 0, wrong: 0, last: 0 };
  m = T.applyResult(m, true, NOW);
  assert.equal(m.level, T.MASTERED);
  const first = m.ivl;
  m = T.applyResult(m, true, NOW);
  assert.equal(m.level, T.MASTERED, 'mastered is the top');
  assert.equal(m.ivl, first * 2, 'review interval doubles');
  for (let i = 0; i < 20; i++) m = T.applyResult(m, true, NOW);
  assert.ok(m.ivl <= 60 * 24 * 3600 * 1000, 'interval is capped');
  assert.equal(T.applyResult(m, false, NOW).level, 4, 'a missed review drops a level');
});

test('training: planRound picks due verses first, caps new ones, never repeats back to back', () => {
  const verses = set.verses.slice(0, 12);
  const progress = {
    [verses[0].ref]: { level: 3, due: NOW - 1000 },
    [verses[1].ref]: { level: 1, due: NOW - 10 },
    [verses[2].ref]: { level: 5, due: NOW + 1e9 },
  };
  for (let run = 0; run < 50; run++) {
    const q = T.planRound(verses, progress, { size: 10, now: NOW });
    assert.equal(q.length, 10);
    assert.ok(q.includes(verses[0].ref) && q.includes(verses[1].ref), 'due verses are in');
    const fresh = new Set(q.filter((r) => !progress[r]));
    assert.ok(fresh.size <= 4, `at most 4 new verses (${fresh.size})`);
    for (let i = 1; i < q.length; i++) assert.notEqual(q[i], q[i - 1]);
  }

  // All new and a small pool: 4 verses cycle to fill the round.
  const small = T.planRound(set.verses.slice(0, 7), {}, { size: 10, now: NOW });
  assert.equal(small.length, 10);
  assert.equal(new Set(small).size, 4);

  // A pool smaller than the round, all seen: everything comes up.
  const tiny = set.verses.slice(0, 2);
  const seen = Object.fromEntries(tiny.map((v) => [v.ref, { level: 2, due: NOW + 1e6 }]));
  const tq = T.planRound(tiny, seen, { size: 5, now: NOW });
  assert.deepEqual(new Set(tq), new Set(tiny.map((v) => v.ref)));
  for (let i = 1; i < tq.length; i++) assert.notEqual(tq[i], tq[i - 1]);

  assert.deepEqual(T.planRound([], {}, { now: NOW }), []);
});

test('training: requeue brings a missed verse back a few prompts later', () => {
  const q = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  assert.deepEqual(T.requeue(q, 0, 'a'), ['a', 'b', 'c', 'd', 'a', 'e', 'f', 'g']);
  assert.deepEqual(T.requeue(q, 5, 'f'), ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'f'], 'near the end it goes last');
  assert.deepEqual(T.requeue(q, 6, 'g'), [...q, 'g'], 'missing the last one asks it again');
  assert.deepEqual(T.requeue(q, 0, 'c'), q, 'not added when it already comes up soon');
  assert.deepEqual(T.requeue(q, 0, 'a', { maxLen: 7 }), q, 'the round stops growing at maxLen');
  assert.deepEqual(T.requeue(['a', 'b', 'c', 'd', 'x', 'e', 'f', 'g', 'h'], 0, 'x'), ['a', 'b', 'c', 'd', 'x', 'e', 'f', 'g', 'h'], 'already soon');
  const near = T.requeue(['a', 'b', 'c', 'd', 'z', 'e', 'f', 'g', 'h'], 1, 'z', { gap: 1 });
  assert.deepEqual(near, ['a', 'b', 'c', 'd', 'z', 'e', 'f', 'g', 'h'], 'already soon with a short gap');
});

test('training: cloze gaps are real words and the bank holds every answer', () => {
  for (const meta of listSets()) {
    const s = getSet(meta.id);
    for (const v of s.verses) {
      for (const hard of [false, true]) {
        const c = T.makeCloze(v, s, { hard });
        assert.ok(c.blanks.length >= 1 && c.blanks.length <= 6, `${v.ref}: ${c.blanks.length} gaps`);
        assert.equal(new Set(c.blanks).size, c.blanks.length);
        assert.equal(c.tokens.map((t) => t.pre + t.word + t.post).join(' '), v.text.trim().split(/\s+/).join(' '), 'tokens rebuild the verse');
        c.blanks.forEach((i, k) => {
          assert.equal(c.tokens[i].word, c.answers[k]);
          assert.ok(T.norm(c.answers[k]).length >= 2);
        });
        const bank = c.bank.map(T.norm);
        for (const a of c.answers) {
          const n = T.norm(a);
          assert.ok(bank.includes(n), `${v.ref}: bank has ${a}`);
          bank.splice(bank.indexOf(n), 1);
        }
        const verseWords = new Set(c.tokens.map((t) => T.norm(t.word)));
        for (const d of bank) assert.ok(!verseWords.has(d), `${v.ref}: decoy ${d} is not in the verse`);
        assert.ok(T.checkCloze(c, c.answers.map((a) => a.toUpperCase() + '!')), 'case and punctuation ignored');
        if (bank.length) assert.ok(!T.checkCloze(c, [bank[0], ...c.answers.slice(1)]));
      }
    }
  }
});

test('training: Name it accepts only the exact reference', () => {
  const v = set.verses.find((x) => x.ref === '2 Timothy 3:16-17');
  const p = T.makePrompt(v, 4, set);
  assert.equal(p.type, 'build');
  assert.ok(p.books.includes('2 Timothy'));
  assert.equal(new Set(p.books).size, p.books.length);
  assert.ok(p.books.length >= 2 && p.books.length <= 4);
  assert.ok(T.checkBuild(p, { book: '2 Timothy', text: '3:16-17' }));
  assert.ok(T.checkBuild(p, { book: '2 Timothy', text: '3:16–17' }), 'an en dash is fine');
  assert.ok(!T.checkBuild(p, { book: '2 Timothy', text: '3:16' }), 'part of the range is not enough');
  assert.ok(!T.checkBuild(p, { book: '1 Timothy', text: '3:16-17' }), 'wrong book');
  assert.ok(!T.checkBuild(p, { book: '2 Timothy', text: '3:' }));
  assert.ok(!T.checkBuild(p, { book: '', text: '3:16-17' }));
});

test('training: every verse gets a valid prompt at every level', () => {
  for (const meta of listSets()) {
    const s = getSet(meta.id);
    for (const v of s.verses) {
      for (let level = 0; level <= T.MASTERED; level++) {
        const p = T.makePrompt(v, level, s);
        assert.equal(p.ref, v.ref);
        if (p.type === 'pick-ref' || p.type === 'pick-verse') {
          assert.ok(level <= 2);
          assert.equal(p.choices.length, 4);
          assert.equal(new Set(p.choices).size, 4);
          if (p.type === 'pick-ref') {
            assert.equal(p.choices[p.correctIndex], v.ref);
            const parsed = p.choices.map(parseRef);
            for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.ok(!overlaps(parsed[a], parsed[b]));
          } else {
            assert.equal(p.prompt, v.ref);
          }
        } else if (p.type === 'cloze') {
          assert.ok(level >= 3);
        } else {
          assert.equal(p.type, 'build');
          assert.ok(level >= 4);
          assert.ok(T.checkBuild(p, { book: v.parsed.book, text: v.ref.slice(v.parsed.book.length + 1) }));
        }
      }
    }
  }
});

test('training: day streak', () => {
  assert.deepEqual(T.touchStreak(null, '2026-03-01'), { last: '2026-03-01', count: 1 });
  assert.deepEqual(T.touchStreak({ last: '2026-02-28', count: 4 }, '2026-03-01'), { last: '2026-03-01', count: 5 }, 'across a month end');
  assert.deepEqual(T.touchStreak({ last: '2026-03-01', count: 5 }, '2026-03-01'), { last: '2026-03-01', count: 5 });
  assert.deepEqual(T.touchStreak({ last: '2026-02-25', count: 9 }, '2026-03-01'), { last: '2026-03-01', count: 1 });
  assert.equal(T.currentStreak({ last: '2026-02-28', count: 4 }, '2026-03-01'), 4);
  assert.equal(T.currentStreak({ last: '2026-02-26', count: 4 }, '2026-03-01'), 0);
  assert.equal(T.dayKey(new Date(2026, 0, 5)), '2026-01-05');
});
