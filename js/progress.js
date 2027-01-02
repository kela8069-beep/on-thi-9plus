// How the scores move from day to day.
import { addDays } from './dates.js';
import { DEFAULT_SUBJECTS } from './exam-format.js';
import { round2 } from './scoring.js';
import { averageScore, real, wholeExams } from './stats.js';

// One entry per day with a full exam. subjects: the ones that make the total. Each subject counts as the average of its latest 5 full exams up to that day.
export function scoreDays(attempts, subjects = DEFAULT_SUBJECTS) {
  const whole = subjects.flatMap((s) => wholeExams(attempts, s));
  const days = [...new Set(whole.map((a) => a.on))].sort();
  let before = null;
  return days.map((on) => {
    const until = whole.filter((a) => a.on <= on);
    const scores = Object.fromEntries(subjects.map((s) => [s, averageScore(until, s)?.value ?? null]));
    const complete = subjects.every((s) => scores[s] !== null);
    const total = complete ? round2(subjects.reduce((sum, s) => sum + scores[s], 0)) : null;
    const change = total !== null && before !== null ? round2(total - before) : null;
    if (total !== null) before = total;
    return { on, scores, total, change };
  });
}

// The total now, and how far it moved in the last 7 days, or since the first total when that is more recent.
export function totalNow(days, today, subjects = DEFAULT_SUBJECTS) {
  const totals = days.filter((d) => d.total !== null);
  if (!totals.length) return { total: null, missing: subjects.filter((s) => (days.at(-1)?.scores[s] ?? null) === null) };
  const last = totals.at(-1);
  const weekAgo = addDays(today, -7);
  const base = totals.findLast((d) => d.on <= weekAgo) || totals[0];
  return { total: last.total, change: base === last ? null : round2(last.total - base.total), since: base.on <= weekAgo ? null : base.on, missing: [] };
}

export const isSkipped = (x) => x.answer === null || x.answer === '' || (Array.isArray(x.answer) && x.answer.every((v) => v === null));

// What was done each day in the app: questions answered, share of the points, and mistakes redone.
export function workDays(attempts, cards) {
  const days = new Map();
  const at = (on) => { if (!days.has(on)) days.set(on, { on, questions: 0, points: 0, max: 0, reviews: 0, right: 0 }); return days.get(on); };
  for (const a of real(attempts)) for (const x of a.answers) { const d = at(a.on); d.questions += isSkipped(x) ? 0 : 1; d.points += x.points; d.max += x.max; }
  // Work without a score: it waits for an answer, or the user left the question out, see countedWork in off.js.
  for (const a of real(attempts)) { const more = (a.waiting?.length || 0) + (a.out || []).filter((x) => !isSkipped(x)).length; if (more) at(a.on).questions += more; }
  for (const c of cards.filter((c) => !c.sample)) for (const h of c.history || []) if (!h.inRun) { const d = at(h.on); d.reviews += 1; d.right += h.correct ? 1 : 0; }
  return [...days.values()].map((d) => ({ ...d, rate: d.max ? Math.round((d.points / d.max) * 100) : null })).sort((a, b) => (a.on < b.on ? 1 : -1));
}

export const PAPER_WORK = 25;     // a paper exam with only a score counts as about this many questions

// How much was done on each day: Map of day to number of questions.
export function studyDays(attempts, cards) {
  const days = new Map(workDays(attempts, cards).map((d) => [d.on, d.questions + d.reviews]).filter(([, n]) => n));
  for (const a of real(attempts)) if (a.kind === 'paper' && !a.answers.length) days.set(a.on, (days.get(a.on) || 0) + PAPER_WORK);
  return days;
}

// Days in a row up to today. A streak is still alive when only today is missing.
export function streakOf(days, today) {
  let on = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(on)) { count += 1; on = addDays(on, -1); }
  return count;
}
