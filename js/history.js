// The list of everything the user has done, newest first.
import { round2, outOfTen } from './scoring.js';
import { newestFirst, wholeExams } from './stats.js';
import { titleMatches } from './exam-kind.js';

export const WORK_KINDS = { exam: 'Thi thử', practice: 'Luyện', paper: 'Đề giấy' };

// Work whose questions have no answer yet has no score.
export const hasScore = (attempt) => attempt.max > 0;

// A whole exam, with the clock or without.
export const isOfExam = (a) => a.kind !== 'practice' || !!a.untimed;

// Each attempt with its number among the tries of the same exam, and the change since the last scored try. Tries without a clock stand apart.
export function withTries(attempts) {
  const tries = new Map();
  const rows = [...attempts].sort(newestFirst).reverse().map((attempt) => {
    if (attempt.kind === 'practice' || !attempt.packId) return { attempt, no: 1, change: null };
    const before = tries.get(attempt.packId) || { count: 0, score: null };
    const score = hasScore(attempt) ? outOfTen(attempt) : null;
    tries.set(attempt.packId, { count: before.count + 1, score: score ?? before.score });
    return { attempt, no: before.count + 1, change: score === null || before.score === null ? null : round2(score - before.score) };
  });
  return rows.reverse();
}

export const pickRows = (rows, { subject, kind, packId, text }) => rows.filter(({ attempt: a }) => (!subject || a.subject === subject)
  && (!kind || a.kind === kind) && (!packId || (a.packId === packId && isOfExam(a))) && (!text?.trim() || titleMatches(a.title, text)));

// The rows in groups of one month: [['2026-12', rows], ...]
export function byMonth(rows) {
  const months = new Map();
  rows.forEach((r) => { const month = r.attempt.on.slice(0, 7); months.set(month, [...(months.get(month) || []), r]); });
  return [...months];
}

// Average and best of the whole exams, by the same rule as the rest of the app.
export function examScores(rows) {
  const attempts = rows.map((r) => r.attempt);
  const scores = [...new Set(attempts.map((a) => a.subject))].flatMap((s) => wholeExams(attempts, s)).filter(hasScore).map(outOfTen);
  return scores.length ? { count: scores.length, average: round2(scores.reduce((a, b) => a + b, 0) / scores.length), best: Math.max(...scores) } : null;
}

export const minutesOf = (a) => (a.startedAt && a.kind !== 'paper' ? Math.max(1, Math.round((a.took ?? a.finishedAt - a.startedAt) / 60000)) : null);
