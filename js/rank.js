// How hard each question is for this user: a number from 0 to 1 that puts questions in order, in lists, reviews and practice.
// The start is a guess from the topic, the kind and the level of the question, measured on the user's answers of the last weeks.
// Their own answers to the question then move it up or down, with the time they took. A star puts it above all but the ones missed again and again.
import { daysBetween } from './dates.js';
import { isSlow, keyOf, ownLevel } from './level.js';
import { RECENT_DAYS, real } from './stats.js';

const TIME_PART = 0.25;       // of the trouble with one answer. The rest is right or wrong.
const NOT_SURE = 0.5;         // a right answer the user doubted, or gave a star, counts as half a wrong one
const HALF_LIFE = 30;         // days until an answer says half as much about a topic
export const USUAL = { 1: 0.08, 2: 0.18, 3: 0.35, 4: 0.5, none: 0.25 };      // trouble at each level, until the user has answers of their own
const ENOUGH = 4;             // answers that weigh as much as the usual value
export const OFTEN = { count: 3, missed: 2, share: 1 / 3, factor: 1.15 };    // from here on a topic or kind counts as often missed
const LIKELY = 0.4;           // a new question of such a topic or kind is called hard from here on
const STEP = 2;               // how far one answer moves the number of its question
const FADE = 0.7;             // what an older answer counts against the next one
const NEUTRAL = 0.3;          // less trouble than this moves it down
const MISS = 1 - TIME_PART;   // a miss of unknown time
const STARRED = 0.8;          // the least a question with a star gets

const between = (v, low, high) => Math.min(high, Math.max(low, v));
// Bends the numbers above a half, so they stay apart and below 1.
const soften = (v) => (v > 0.5 ? 1 - 0.25 / v : v);

// 0 for a right answer in the expected time, 1 for a wrong one that took twice as long.
export function troubleOf(a, isStarred = false) {
  const lost = Math.max((a.max - a.points) / a.max, a.unsure || isStarred ? NOT_SURE : 0);
  const over = a.expectedMs ? between((a.ms || 0) / a.expectedMs - 1, 0, 1) : 0;
  return (1 - TIME_PART) * lost + TIME_PART * over;
}

// How many times the expected trouble each group of answers gave. Both sums start at 1, so a few answers change little.
function factors(answers, idOf, expected) {
  const groups = new Map();
  for (const a of answers) {
    const id = idOf(a);
    if (!id) continue;
    const g = groups.get(id) || { found: 1, expected: 1, count: 0, missed: 0 };
    g.found += a.weight * a.trouble;
    g.expected += a.weight * expected(a);
    g.count += 1;
    g.missed += a.isMissed;
    groups.set(id, g);
  }
  const factor = (g) => (g ? g.found / g.expected : 1);
  return {
    of: (q) => factor(groups.get(idOf(q))),
    isOften: (q) => { const g = groups.get(idOf(q)); return !!g && g.count >= OFTEN.count && g.missed >= OFTEN.missed && g.missed / g.count >= OFTEN.share && factor(g) >= OFTEN.factor; },
  };
}

// "khac" holds everything without a topic, so it says nothing.
const topicId = (q) => (q.topic && q.topic !== 'khac' ? q.topic : null);

function habitsOf(answers) {
  const sums = new Map();
  for (const a of answers) {
    const s = sums.get(a.level) || { found: 0, weight: 0 };
    s.found += a.weight * a.trouble;
    s.weight += a.weight;
    sums.set(a.level, s);
  }
  const atLevel = ({ level }) => { const s = sums.get(level) || { found: 0, weight: 0 }; return (s.found + ENOUGH * (USUAL[level] ?? USUAL.none)) / (s.weight + ENOUGH); };
  const kind = factors(answers, (a) => a.part, atLevel);
  const topic = factors(answers, topicId, (a) => atLevel(a) * kind.of(a));
  // A topic can go well in one kind of question and badly in another.
  const both = factors(answers, (a) => topicId(a) && `${a.topic} ${a.part}`, (a) => atLevel(a) * kind.of(a) * topic.of(a));
  return {
    guess: (q) => Math.max(0.03, soften(atLevel(q) * kind.of(q) * topic.of(q) * both.of(q))),
    often: (q) => ({ topic: topic.isOften(q), kind: kind.isOften(q), both: both.isOften(q) }),
  };
}

// The ranking of one subject. cards: for the reviews and the questions the user added, with those of gone.js. stars: keys of the questions with a star.
export function rankFor(subject, { attempts, cards = [], stars = new Set(), levels = {}, today }) {
  const given = new Map();      // key of the question -> the user's answers to it, the oldest first
  const add = (key, answer) => { if (given.has(key)) given.get(key).push(answer); else given.set(key, [answer]); };
  const recent = [];
  for (const attempt of real(attempts).filter((a) => a.subject === subject).sort((a, b) => a.finishedAt - b.finishedAt)) {
    const age = daysBetween(attempt.on, today);
    for (const a of attempt.answers) {
      const key = a.cardId || (a.packId ? keyOf(a.packId, a.questionId) : null);
      const isMissed = a.points < a.max;
      if (key) add(key, { on: attempt.on, trouble: troubleOf(a), isMissed, isSlow: isSlow(a), unsure: !!a.unsure, lost: a.max - a.points, ms: a.ms, expectedMs: a.expectedMs });
      if (age <= RECENT_DAYS) recent.push({ topic: a.topic, part: a.part, level: levels[key] || a.level || null, isMissed, trouble: troubleOf(a, stars.has(key)), weight: 0.5 ** (Math.max(0, age) / HALF_LIFE) });
    }
  }
  for (const card of cards.filter((c) => c.subject === subject && !c.sample)) {
    const plain = (on, isRight) => ({ on, trouble: isRight ? 0 : MISS, isMissed: !isRight, isSlow: false, unsure: false });
    // Why the card is there, when no saved result tells it
    if (!given.has(card.id) && (card.wrong || !card.question)) add(card.id, plain(card.wrong?.on || card.createdOn, false));
    const reviews = (card.history || []).filter((h) => !h.inRun);
    if (!reviews.length) continue;
    reviews.forEach((h) => add(card.id, plain(h.on, h.correct)));
    given.get(card.id).sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  }
  const habits = habitsOf(recent);

  // item: a question or a card
  function of(key, item) {
    const q = { topic: item.topic, part: item.part, level: levels[key] || item.level || (item.statements ? ownLevel(item) : null) };
    const answers = given.get(key) || [];
    const last = answers[answers.length - 1] || null;
    const starred = stars.has(key);
    const guess = habits.guess(q);
    const moved = answers.reduce((sum, a) => sum * FADE + a.trouble - NEUTRAL, 0) * STEP;
    const own = 1 / (1 + ((1 - guess) / guess) * Math.exp(-moved));
    const often = habits.often(q);
    return {
      key, last, starred, often, score: starred ? STARRED + (1 - STARRED) * own : own, misses: answers.filter((a) => a.isMissed).length, isToday: last?.on === today,
      isHard: starred || (!!last && (last.isMissed || last.unsure || last.isSlow)),
      isLikely: !last && guess >= LIKELY && (often.topic || often.kind || often.both),      // not done yet
    };
  }
  return { of, often: habits.often };
}
