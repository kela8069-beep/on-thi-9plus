import { PART_ORDER } from './exam-format.js';
import { addDays } from './dates.js';
import { hasExtraTime } from './exam-time.js';
import { LEVEL_IDS, keyOf, shiftLevel } from './level.js';
import { outOfTen, round2 } from './scoring.js';

export const RECENT_DAYS = 60;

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

// Every answer of a subject in the last weeks, from exams and practice.
export function recentAnswers(attempts, subject, today) {
  const since = addDays(today, -RECENT_DAYS);
  return real(attempts).filter((a) => a.subject === subject && a.on >= since).flatMap((a) => a.answers);
}

function groupLosses(answers, key) {
  const groups = new Map();
  for (const a of answers) {
    const g = groups.get(a[key]) || { id: a[key], lost: 0, max: 0, count: 0, ms: 0, expectedMs: 0 };
    g.lost += a.max - a.points;
    g.max += a.max;
    g.count += 1;
    if (a.ms && a.expectedMs) { g.ms += a.ms; g.expectedMs += a.expectedMs; }
    groups.set(a[key], g);
  }
  return [...groups.values()].map((g) => ({ ...g, lost: round2(g.lost), max: round2(g.max) }));
}

export const lossesByTopic = (attempts, subject, today) => groupLosses(recentAnswers(attempts, subject, today).filter((a) => a.topic), 'topic').sort((a, b) => b.lost - a.lost);
export const lossesByPart = (attempts, subject, today) => groupLosses(recentAnswers(attempts, subject, today), 'part')
  .sort((a, b) => PART_ORDER.indexOf(a.id) - PART_ORDER.indexOf(b.id));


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
