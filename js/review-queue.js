// Which mistakes to redo today: a limited number, the most useful first.
import { daysBetween } from './dates.js';
import { SUBJECT_IDS } from './exam-format.js';
import { FINAL_DAYS, dueDay, isDue } from './schedule.js';
import { lossesByTopic } from './stats.js';

export function reviewQueue({ cards, attempts, today, examDate, limit }) {
  const lost = new Map(SUBJECT_IDS.flatMap((s) => lossesByTopic(attempts, s, today).map((t) => [`${s}/${t.id}`, t.lost])));
  // Missed often, in a topic that costs points, or waiting long. Waiting always counts, so no question is put off forever.
  const weight = (c) => 3 * (c.history || []).filter((h) => !h.correct).length
    + Math.min(5, lost.get(`${c.subject}/${c.topic}`) || 0)
    + 0.5 * daysBetween(dueDay(c, today, examDate), today) - (c.mastered ? 4 : 0);
  const due = cards.filter((c) => isDue(c, today, examDate)).map((c) => [weight(c), c]).sort((a, b) => b[0] - a[0]).map(([, c]) => c);
  // A question missed again inside an exam is not a review.
  const done = cards.filter((c) => c.history?.some((h) => h.on === today && !h.inRun)).length;
  const left = daysBetween(today, examDate);
  // Close to the exam the day's share grows when needed, so everything still gets its turn.
  const share = left > 0 && left <= FINAL_DAYS ? Math.max(limit, Math.ceil((due.length + done) / left)) : limit;
  const now = due.slice(0, Math.max(0, share - done));
  return { now, later: due.slice(now.length), done, final: left > 0 && left <= FINAL_DAYS };
}
