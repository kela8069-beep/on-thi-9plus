// Which mistakes to redo today: a limited number, the most useful first.
import { daysBetween } from './dates.js';
import { SUBJECT_IDS } from './exam-format.js';
import { rankFor } from './rank.js';
import { FINAL_DAYS, dueDay, isDue } from './schedule.js';

// The ranking of a card in its subject. The user can have given it another topic than its question has.
export function rankCards({ cards, attempts, stars, levels, today }) {
  const ranks = new Map(SUBJECT_IDS.filter((s) => cards.some((c) => c.subject === s)).map((s) => [s, rankFor(s, { attempts, cards, stars, levels, today })]));
  return (c) => ranks.get(c.subject).of(c.id, { ...(c.question || c), topic: c.topic });
}

// gone: the reviews of deleted questions, see gone.js. They count for today's share, or a deleted question would bring another one in its place.
export function reviewQueue({ cards, gone = [], attempts, today, examDate, limit, stars, levels }) {
  const rank = rankCards({ cards, attempts, stars, levels, today });
  // Hard for this user, or waiting long. Waiting always counts, so no question is put off forever.
  const weight = (c) => 10 * rank(c).score + 0.5 * daysBetween(dueDay(c, today, examDate), today) - (c.mastered ? 4 : 0);
  const due = cards.filter((c) => isDue(c, today, examDate)).map((c) => [weight(c), c]).sort((a, b) => b[0] - a[0]).map(([, c]) => c);
  // A question missed again inside an exam is not a review.
  const done = [...cards, ...gone].filter((c) => c.history?.some((h) => h.on === today && !h.inRun)).length;
  const left = daysBetween(today, examDate);
  // Close to the exam the day's share grows when needed, so everything still gets its turn.
  const share = left > 0 && left <= FINAL_DAYS ? Math.max(limit, Math.ceil((due.length + done) / left)) : limit;
  const now = due.slice(0, Math.max(0, share - done));
  return { now, later: due.slice(now.length), done, final: left > 0 && left <= FINAL_DAYS };
}
