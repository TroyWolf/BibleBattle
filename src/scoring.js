'use strict';

const MAX_POINTS = 1000;
const STREAK_STEP = 100;
const STREAK_CAP = 500;

/**
 * Points for one answer.
 * @param {object} a
 * @param {boolean} a.correct
 * @param {number} a.elapsedMs   time from question open to answer
 * @param {number} a.limitMs     question time limit
 * @param {number} a.streak      consecutive correct answers INCLUDING this one
 * @param {number} [a.multiplier=1]
 * @returns {{base:number, bonus:number, total:number}}
 */
function scoreAnswer({ correct, elapsedMs, limitMs, streak, multiplier = 1 }) {
  if (!correct) return { base: 0, bonus: 0, total: 0 };
  const frac = Math.min(1, Math.max(0, elapsedMs / limitMs));
  const base = Math.round(MAX_POINTS * (1 - frac / 2));
  const bonus = Math.min(STREAK_CAP, STREAK_STEP * Math.max(0, streak - 1));
  return { base: base * multiplier, bonus: bonus * multiplier, total: (base + bonus) * multiplier };
}

module.exports = { scoreAnswer, MAX_POINTS, STREAK_STEP, STREAK_CAP };
