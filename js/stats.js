import { isDaily } from './daily.js';
import { PART_ORDER, SUBJECT_IDS } from './exam-format.js';
import { addDays, daysBetween } from './dates.js';
import { hasExtraTime } from './exam-time.js';
import { LEVEL_IDS, isSlow, keyOf, rateExam, shiftLevel } from './level.js';
import { isSolved } from './pack.js';
import { outOfTen, round2 } from './scoring.js';

export const RECENT_DAYS = 60;
const ENOUGH_FOR_PRACTICE = 3;
const DAYS_BETWEEN_EXAMS = 5;

export const real = (attempts) => attempts.filter((a) => !a.sample);
export const newestFirst = (a, b) => (a.on === b.on ? b.finishedAt - a.finishedAt : a.on < b.on ? 1 : -1);

// Whole exams within the official time only: short practice sets say little about the real score.
export const wholeExams = (attempts, subject) => real(attempts)
  .filter((a) => a.subject === subject && ((a.kind === 'paper' && a.full !== false) || (a.kind === 'exam' && a.full && !hasExtraTime(a))))
  .sort(newestFirst);

export function averageScore(attempts, subject, last = 5) {
  const scores = wholeExams(attempts, subject).slice(0, last).map(outOfTen);
  return scores.length ? { value: round2(scores.reduce((a, b) => a + b, 0) / scores.length), count: scores.length } : null;
}

function recentAnswers(attempts, subject, today) {
  const since = addDays(today, -RECENT_DAYS);
  return real(attempts).filter((a) => a.subject === subject && a.on >= since).flatMap((a) => a.answers);
}

function groupLosses(answers, key) {
  const groups = new Map();
  for (const a of answers) {
    const g = groups.get(a[key]) || { id: a[key], lost: 0, max: 0, count: 0 };
    g.lost += a.max - a.points;
    g.max += a.max;
    g.count += 1;
    groups.set(a[key], g);
  }
  return [...groups.values()].map((g) => ({ ...g, lost: round2(g.lost), max: round2(g.max) }));
}

export const lossesByTopic = (attempts, subject, today) => groupLosses(recentAnswers(attempts, subject, today).filter((a) => a.topic), 'topic').sort((a, b) => b.lost - a.lost);
export const lossesByPart = (attempts, subject, today) => groupLosses(recentAnswers(attempts, subject, today), 'part')
  .sort((a, b) => PART_ORDER.indexOf(a.id) - PART_ORDER.indexOf(b.id));

// What to do today besides the due reviews: one weak topic, and an exam when the last one is a while ago, easier exams first.
export function planToday({ packs, attempts, today, levels = {} }) {
  const own = packs.filter((p) => !p.sample);

  const weak = SUBJECT_IDS.flatMap((subject) => lossesByTopic(attempts, subject, today).map((t) => ({ subject, ...t })))
    .filter((t) => t.lost > 0)
    .map((t) => ({ ...t, available: own.filter((p) => p.subject === t.subject).flatMap((p) => p.questions).filter((q) => q.topic === t.id && !q.unsolved).length }))
    .filter((t) => t.available >= ENOUGH_FOR_PRACTICE)
    .sort((a, b) => b.lost - a.lost)[0] || null;

  const done = new Set(attempts.filter((a) => a.kind !== 'practice').map((a) => a.packId));
  const exam = own.filter((p) => !done.has(p.id) && !isDaily(p) && isSolved(p)).map((pack) => {
    const last = wholeExams(attempts, pack.subject)[0];
    return { pack, waited: last ? daysBetween(last.on, today) : Infinity, score: rateExam(pack, levels)?.score ?? 5 };
  }).filter((e) => e.waited >= DAYS_BETWEEN_EXAMS).sort((a, b) => (a.waited === b.waited ? a.score - b.score : b.waited - a.waited))[0]?.pack || null;

  return { weak, exam };
}

// Lost points by difficulty. True/false questions are split by statement; older results without levels are left out.
export function lossesByLevel(attempts, subject, today, levels = {}) {
  const groups = new Map(LEVEL_IDS.map((id) => [id, { id, lost: 0, max: 0, count: 0, ms: 0 }]));
  for (const a of recentAnswers(attempts, subject, today)) {
    const chosen = levels[keyOf(a.packId, a.questionId)];
    for (const piece of a.split || []) {
      const g = groups.get(shiftLevel(piece.level, a.level, chosen));
      if (g) { g.lost += piece.lost; g.max += piece.max; }
    }
    const whole = groups.get(chosen || a.level);
    if (whole && a.ms) { whole.count += 1; whole.ms += a.ms; }
  }
  return [...groups.values()].filter((g) => g.max).map((g) => ({ ...g, lost: round2(g.lost), max: round2(g.max) }));
}

// Questions whose latest answer was wrong, unsure or slow: most points lost first, then slowest.
export function hardForMe(attempts, subject) {
  const latest = new Map();
  for (const attempt of [...real(attempts)].filter((a) => !subject || a.subject === subject).sort((a, b) => a.finishedAt - b.finishedAt)) {
    for (const a of attempt.answers) if (a.packId) latest.set(keyOf(a.packId, a.questionId), a);
  }
  return [...latest].map(([key, a]) => ({ key, ...a, wrong: a.points < a.max, slow: isSlow(a) }))
    .filter((a) => a.wrong || a.slow || a.unsure)
    .sort((a, b) => (b.max - b.points) - (a.max - a.points) || (b.expectedMs ? b.ms / b.expectedMs : 0) - (a.expectedMs ? a.ms / a.expectedMs : 0));
}
