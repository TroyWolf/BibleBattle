/* Question building and distractor selection. Shared by the server and the browser (global BBQuestions). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./refs'));
  else root.BBQuestions = factory(root.BBRefs);
})(typeof self !== 'undefined' ? self : this, function (refs) {
'use strict';
const { overlaps } = refs;

function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** How "confusable" a distractor is with the answer. Higher = sneakier. */
function similarity(answer, other) {
  const a = answer.parsed;
  const b = other.parsed;
  let s = 0;
  if (a.book === b.book) s += 4;
  if (a.book === b.book && a.chapter === b.chapter) s += 3;
  if (a.chapter === b.chapter) s += 1;
  if (Math.abs(a.start - b.start) <= 3) s += 1;
  if ((a.start !== a.end) === (b.start !== b.end)) s += 0.5; // both ranges or both single verses
  // Books that share a name ("1 Peter"/"2 Peter", "1 Corinthians"/"2 Corinthians")
  const base = (x) => x.replace(/^\d\s+/, '');
  if (a.book !== b.book && base(a.book) === base(b.book)) s += 2.5;
  return s;
}

/**
 * Pick 3 distractors from the full set.
 * difficulty 0..1: chance each slot is filled with one of the most similar references.
 */
function pickDistractors(answer, allVerses, difficulty, rng = Math.random) {
  const pool = allVerses.filter((v) => v.ref !== answer.ref && !overlaps(v.parsed, answer.parsed));
  const ranked = shuffle(pool, rng).sort((x, y) => similarity(answer, y) - similarity(answer, x));
  const chosen = [];
  while (chosen.length < 3 && ranked.length) {
    let idx;
    if (rng() < difficulty) {
      idx = Math.floor(rng() * Math.min(3, ranked.length)); // one of the sneakiest
    } else {
      idx = Math.floor(rng() * ranked.length);
    }
    const [pick] = ranked.splice(idx, 1);
    // Distractors shouldn't overlap each other either (e.g. 1 Cor 6:20 and 1 Cor 6:18-20)
    if (chosen.some((c) => overlaps(c.parsed, pick.parsed))) continue;
    chosen.push(pick);
  }
  return chosen;
}

/** Opening words of a verse, for "reference → verse" questions. */
function snippet(text, words = 10) {
  const w = text.replace(/[“”‘"]/g, '').split(/\s+/);
  return w.length <= words ? w.join(' ') : w.slice(0, words).join(' ') + '…';
}

/**
 * Build the question list for a game.
 * @param {object} set      loaded set (from sets.js)
 * @param {object} opts
 * @param {string[]} opts.groups   group ids to draw answers from (empty = all)
 * @param {number}   opts.count
 * @param {boolean}  [opts.mix]    include "reference → verse" questions
 */
function buildQuestions(set, { groups, count, mix = false }, rng = Math.random) {
  const all = set.verses;
  const chosenGroups = groups && groups.length ? new Set(groups) : null;
  const answerPool = chosenGroups ? all.filter((v) => chosenGroups.has(v.group)) : all;
  if (!answerPool.length) throw new Error('No verses in the selected groups');

  // Fill the question list, reshuffling when we run out, never repeating back-to-back.
  const order = [];
  while (order.length < count) {
    let batch = shuffle(answerPool, rng);
    if (order.length && batch.length > 1 && batch[0].ref === order[order.length - 1].ref) {
      batch.push(batch.shift());
    }
    order.push(...batch);
  }
  order.length = count;

  return order.map((answer, i) => {
    const difficulty = count > 1 ? 0.15 + 0.75 * (i / (count - 1)) : 0.5;
    const distractors = pickDistractors(answer, all, difficulty, rng);
    const options = shuffle([answer, ...distractors], rng);
    const correctIndex = options.indexOf(answer);
    const reverse = mix && rng() < 0.3;
    return {
      type: reverse ? 'ref' : 'verse',
      ref: answer.ref,
      text: answer.text,
      group: answer.group,
      translation: answer.translation || set.translation,
      prompt: reverse ? answer.ref : answer.text,
      choices: options.map((o) => (reverse ? snippet(o.text) : o.ref)),
      correctIndex,
    };
  });
}

return { buildQuestions, pickDistractors, similarity, shuffle, snippet };
});
