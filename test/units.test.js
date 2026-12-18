'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { scoreAnswer } = require('../src/scoring');
const { getSet, parseRef, overlaps, listSets } = require('../src/sets');
const { buildQuestions } = require('../src/questions');

test('scoring: speed and streaks', () => {
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 0, limitMs: 20000, streak: 1 }).total, 1000);
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 20000, limitMs: 20000, streak: 1 }).total, 500);
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 10000, limitMs: 20000, streak: 1 }).total, 750);
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 0, limitMs: 20000, streak: 3 }).bonus, 200);
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 0, limitMs: 20000, streak: 20 }).bonus, 500);
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 0, limitMs: 20000, streak: 1, multiplier: 2 }).total, 2000);
  assert.equal(scoreAnswer({ correct: false, elapsedMs: 0, limitMs: 20000, streak: 0 }).total, 0);
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 99999, limitMs: 20000, streak: 1 }).total, 500);
});

test('refs: parse and overlap', () => {
  assert.deepEqual(parseRef('1 Corinthians 6:18-20'), { book: '1 Corinthians', chapter: 6, start: 18, end: 20 });
  assert.deepEqual(parseRef('Psalm 62:8'), { book: 'Psalm', chapter: 62, start: 8, end: 8 });
  assert.ok(overlaps(parseRef('1 Corinthians 6:18-20'), parseRef('1 Corinthians 6:20')));
  assert.ok(!overlaps(parseRef('1 Peter 3:7'), parseRef('1 Peter 3:8-9')));
});

test('data: every set is well formed', () => {
  const sets = listSets();
  assert.ok(sets.length >= 1);
  for (const meta of sets) {
    const set = getSet(meta.id);
    assert.ok(set.verses.length >= 4, 'need at least 4 verses for 4 choices');
    const refs = new Set();
    const texts = new Set();
    for (const v of set.verses) {
      assert.ok(!texts.has(v.text), `${v.ref} text duplicated`);
      texts.add(v.text);
      assert.ok(v.text && v.text.length > 10, `${v.ref} has text`);
      assert.ok(!refs.has(v.ref), `${v.ref} duplicated`);
      refs.add(v.ref);
    }
  }
  const emaw = getSet('emaw');
  assert.equal(emaw.verses.length, 52);
  assert.deepEqual(emaw.groups.map((g) => g.label), ['Book 1', 'Book 2', 'Book 3', 'Book 4']);
  assert.deepEqual(emaw.groups.map((g) => g.verses.length), [7, 13, 9, 23]);
});

test('questions: 4 unique real choices, exactly one correct, no overlaps', () => {
  const set = getSet('emaw');
  const allRefs = new Set(set.verses.map((v) => v.ref));
  for (let run = 0; run < 200; run++) {
    const groups = [['walking-with-god'], ['marriage-and-raising-children'], ['money-sex-work-hard-times'], [], ['every-man-a-pure-warrior', 'walking-with-god']][run % 5];
    const qs = buildQuestions(set, { groups, count: 20, mix: false });
    assert.equal(qs.length, 20);
    qs.forEach((q, i) => {
      assert.equal(q.choices.length, 4);
      assert.equal(new Set(q.choices).size, 4);
      q.choices.forEach((c) => assert.ok(allRefs.has(c), `${c} is a real ref`));
      assert.equal(q.choices[q.correctIndex], q.ref);
      if (groups.length) assert.ok(groups.includes(q.group));
      const parsed = q.choices.map(parseRef);
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.ok(!overlaps(parsed[a], parsed[b]), `${q.choices} overlap`);
      if (i > 0) assert.notEqual(q.ref, qs[i - 1].ref, 'no back-to-back repeats');
    });
  }
});

test('questions: mix mode produces reverse questions with snippet choices', () => {
  const set = getSet('emaw');
  let sawRef = false;
  for (let run = 0; run < 20; run++) {
    for (const q of buildQuestions(set, { groups: [], count: 20, mix: true })) {
      if (q.type === 'ref') {
        sawRef = true;
        assert.equal(q.prompt, q.ref);
        assert.equal(new Set(q.choices).size, 4);
      }
    }
  }
  assert.ok(sawRef);
});
