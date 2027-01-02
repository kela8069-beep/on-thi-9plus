// What to do on one day. It is made from the work of the days before, so the plan that is shown in the evening is still the same the next morning.
// The effort score of the last day of work tells what is needed most. The weak topics and the exams come from suggest.js.
import { daysBetween } from './dates.js';
import { EASY_WORK } from './effort.js';
import { PART_ORDER, SUBJECTS } from './exam-format.js';
import { isOfExam } from './history.js';
import { expectedMs } from './level.js';
import { isSkipped } from './progress.js';
import { reviewQueue } from './review-queue.js';
import { outOfTen } from './scoring.js';
import { real } from './stats.js';
import { suggest } from './suggest.js';

const FULL_DAY = 800;         // points, see effort.js
const SMALL_DAY = 400;
const BREAK = 3;              // days without work, after which the user starts again lightly
const DRILL = 10;             // questions of one topic
const LONG_DRILL = 15;
const MIXED = 20;
const EACH = { review: 14, drill: 15, mixed: 13, exam: 13 };      // points one question brings on average
const DRILL_MINUTES = { 1: 1, 2: 2, 3: 3.5, 4: 5 };               // one question of each level in Toán, the other subjects have less time
const CARD_MINUTES = 2;                                           // a question the user added as a picture

const sum = (list, of) => list.reduce((s, x) => s + of(x), 0);
const perMinute = (subject) => SUBJECTS[subject].minutes / 90;

// last: the last day of work before this one, an entry of effortOf().days
export function needAfter(last, on) {
  if (!last) return 'start';
  if (daysBetween(last.on, on) > BREAK) return 'again';
  if (last.score >= FULL_DAY) return 'rest';
  if (last.value <= last.amount * EASY_WORK) return 'quality';
  return last.score < SMALL_DAY ? 'amount' : 'keep';
}
// The work besides the mistakes that come back. After a very full day, and after a break, there is no whole exam.
const WORK = { start: ['exam'], again: ['drill'], rest: ['drill'], quality: ['drill', 'drill'], amount: ['exam', 'drill'], keep: ['exam', 'drill'] };

// attempts, cards, gone, off: as on the first page, see off.js and gone.js. open: ids of the exams that were started before this day. effort: see effortOf.
// Gives { on, need, last, items }. An item: { kind, subject, topic, level, count, done, minutes, points, score }, where done counts what was done on that day.
export function dayPlan({ on, subjects, packs, attempts, cards, gone = [], off, stars, levels, store = [], open = [], target, examDate, limit, effort }) {
  const last = [...effort.days.values()].filter((d) => d.on < on).at(-1) || null;
  const need = needAfter(last, on);
  const list = suggest({ subjects, packs, attempts: attempts.filter((a) => a.on < on), off, store, levels, today: on, target, examDate, open });
  const today = real(attempts).filter((a) => a.on === on);
  const answers = (subject, topic) => today.filter((a) => a.subject === subject).flatMap((a) => a.answers).filter((x) => (!topic || x.topic === topic) && !isSkipped(x)).length;
  const make = (kind, count, done, minutes, more) => ({ kind, count, done: Math.min(done, count), minutes, points: count * EACH[kind], ...more });

  const exam = list.find((s) => s.next);
  const mixed = list.find((s) => s.mixed);
  // The topics of another subject than the one of the exam come first, so a day is not all about one.
  const main = WORK[need].includes('exam') ? exam || mixed : null;
  const weak = list.filter((s) => s.weak).sort((a, b) => (a === main) - (b === main));
  const wholeExam = ({ subject }) => {
    const handedIn = today.find((a) => a.subject === subject && isOfExam(a));
    const count = sum(PART_ORDER, (part) => SUBJECTS[subject].parts[part].count);
    return make('exam', count, handedIn ? count : 0, SUBJECTS[subject].minutes, { subject, score: handedIn?.max ? outOfTen(handedIn) : null });
  };
  const ofTopic = ({ subject, weak: { id, available, level } }, size) => {
    const count = Math.min(size, available);
    return make('drill', count, answers(subject, id), count * DRILL_MINUTES[level] * perMinute(subject), { subject, topic: id, level });
  };
  const ofAll = ({ subject, mixed: { available, level } }) => {
    const count = Math.min(MIXED, available);
    return make('mixed', count, answers(subject), count * DRILL_MINUTES[level] * perMinute(subject), { subject, level });
  };

  const items = WORK[need].map((kind) => (kind === 'exam' ? (exam && wholeExam(exam)) || (mixed && ofAll(mixed)) : weak.length && ofTopic(weak.shift(), need === 'quality' ? LONG_DRILL : DRILL))).filter(Boolean);
  if (!items.length && (exam || mixed)) items.push(exam ? wholeExam(exam) : ofAll(mixed));
  const { now, done } = reviewQueue({ cards, gone, attempts, today: on, examDate, limit, stars, levels });
  if (now.length + done) items.unshift(make('review', now.length + done, done, sum(now, (c) => (c.question && expectedMs(c.subject, c.question, levels[c.id]) / 60000) || CARD_MINUTES)));
  return { on, need, last, items };
}
