// What the saved work says beyond the scores: how the time is shared out, whether it goes up, and where the points are lost.
import { isOnlyStar } from './card.js';
import { addDays } from './dates.js';
import { LEVEL_IDS } from './level.js';
import { studyDays } from './progress.js';
import { outOfTen, round2 } from './scoring.js';
import { lossesByLevel, lossesByPart, lossesByTopic, recentAnswers, wholeExams } from './stats.js';

export const WORK_DAYS = 30;
const LAST_EXAMS = 8;
const FEW_ANSWERS = 5;      // fewer timed answers say nothing about the pace

const sumBy = (list, key) => list.reduce((sum, x) => sum + x[key], 0);

// How many questions each subject got in the last weeks, counted as on the page of the days.
export function workBySubject(attempts, cards, subjects, today) {
  const since = addDays(today, 1 - WORK_DAYS);
  return subjects.map((subject) => {
    const [work, own] = [attempts, cards].map((list) => list.filter((x) => x.subject === subject));
    return { subject, count: [...studyDays(work, own)].reduce((sum, [on, count]) => sum + (on >= since ? count : 0), 0) };
  });
}

// The latest whole exams of a subject, the oldest first.
export const lastScores = (attempts, subject) => wholeExams(attempts, subject).slice(0, LAST_EXAMS).reverse().map((a) => ({ on: a.on, value: outOfTen(a), title: a.title || '' }));

// The average of the latest of them beside that of as many before. size: how many on each side, at most three. Null for a single exam.
export function changeOf(scores) {
  const size = Math.min(3, Math.floor(scores.length / 2));
  if (!size) return null;
  const average = (from, to) => Math.round((sumBy(scores.slice(from, to), 'value') / size) * 10) / 10;
  const [before, now] = [average(-2 * size, -size), average(-size)];
  return { size, before, now, value: round2(now - before) };
}

// The topics that cost most over all subjects, with the whole loss and the kind of question behind most of it.
export function biggestLosses(attempts, subjects, today, count = 5) {
  const over = (losses) => subjects.flatMap((subject) => losses(attempts, subject, today).map((g) => ({ ...g, subject })));
  const kinds = new Map();
  over(lossesByPart).forEach((g) => kinds.set(g.id, (kinds.get(g.id) || 0) + g.lost));
  const [part = null] = [...kinds].filter(([id, lost]) => id && lost > 0).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return {
    topics: over(lossesByTopic).filter((t) => t.lost > 0 && t.id !== 'khac').sort((a, b) => b.lost - a.lost).slice(0, count),
    total: round2([...kinds.values()].reduce((a, b) => a + b, 0)), part,
  };
}

// The share of the points won at each of the four levels, in percent. Null where nothing was asked.
export function shareByLevel(attempts, subject, today, levels) {
  const groups = lossesByLevel(attempts, subject, today, levels);
  return LEVEL_IDS.map((id) => {
    const g = groups.find((x) => x.id === id);
    return { id, max: g?.max || 0, lost: g?.lost || 0, share: g ? Math.round((1 - g.lost / g.max) * 100) : null };
  });
}

// The usual time for one question beside the expected one. slowest: the kind of question furthest above it. Null after too few answers.
export function paceOf(attempts, subject, today) {
  const timed = recentAnswers(attempts, subject, today).filter((a) => a.ms && a.expectedMs);
  const usual = (list) => (list.length < FEW_ANSWERS ? null : { count: list.length, ms: sumBy(list, 'ms') / list.length, expectedMs: sumBy(list, 'expectedMs') / list.length });
  const all = usual(timed);
  if (!all) return null;
  const kinds = [...new Set(timed.map((a) => a.part))].map((part) => ({ part, ...usual(timed.filter((a) => a.part === part)) })).filter((k) => k.ms > k.expectedMs);
  return { ...all, slowest: kinds.sort((a, b) => b.ms / b.expectedMs - a.ms / a.expectedMs)[0] || null };
}

// Where the mistakes of a subject stand. learned: needs no review any more. better: right when it was last done again.
export function mistakesOf(cards, subject) {
  const mine = cards.filter((c) => c.subject === subject && !c.sample && !isOnlyStar(c));
  const learned = mine.filter((c) => c.mastered).length;
  const better = mine.filter((c) => !c.mastered && c.history?.length && c.history[c.history.length - 1].correct).length;
  return { all: mine.length, learned, better, left: mine.length - learned - better };
}
