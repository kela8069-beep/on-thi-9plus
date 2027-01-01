// What to do next in each subject: an exam as hard as the last results allow, and the topic that needs work.
// Subjects with fewer exams lately come first, so none falls behind.
import { isDaily } from './daily.js';
import { addDays, daysBetween } from './dates.js';
import { PART_ORDER, SUBJECTS, isFullExam } from './exam-format.js';
import { kindOf } from './exam-kind.js';
import { hasExtraTime } from './exam-time.js';
import { hasScore } from './history.js';
import { LEVEL_IDS, keyOf, rateExam, shiftLevel } from './level.js';
import { isSolved } from './pack.js';
import { USUAL } from './rank.js';
import { outOfTen } from './scoring.js';
import { RECENT_DAYS, averageScore, newestFirst, real } from './stats.js';

// How hard an exam is, in the numbers of rateExam
const OFFICIAL = 2.4;               // an official exam, and one whose questions are not in the app
const FIRST = 2.2;                  // a subject without results starts a little easier
const FOR_AN_8 = 2.5;               // what helps somebody who gets 8 at an official exam, and how much more for every point above
const PER_POINT = 0.4;
const STEP = 0.3;                   // at most this much harder than the hardest of the last exams
const EASIEST = 1.7;
const LIKE_OFFICIAL = [2.2, 2.8];
const FINAL_WEEKS = 30;             // days before the final exam in which only exams like the real one are useful
const LAST_EXAMS = 3;               // those that say how strong the user is now, each half as much as the one after it

const BALANCE_DAYS = 14;
const HALF_LIFE = 7;                // days until an exam counts half as much for the balance
const TOPIC_HALF_LIFE = 14;         // the same for an answer in its topic
const HALF_EXAM = 5;                // points; a shorter exam says too little about the level
const MOST = 8;                     // exams to choose from
const ENOUGH_TO_PRACTISE = 3;       // questions of one topic
const ENOUGH_TO_MIX = 10;           // questions of all topics together
const SAFE = 0.8;                   // share of the points at which a level needs no more practice
const FEW = 2;                      // points that weigh as much as what is usual

// Added to the distance from the wanted level. The exam with the lowest sum is suggested.
const COST = { download: 0.1, short: 0.2, tiny: 3, seen: 1, firstTerm: 0.2, notTaught: 3 };      // tiny: less than half an exam
const WRONG_WAY = 1.5;              // times the distance: an easier exam after a good score, a harder one after a weak score

const within = (value, [low, high]) => Math.min(high, Math.max(low, value));
const sum = (list, of) => list.reduce((s, x, i) => s + of(x, i), 0);
const round1 = (value) => Math.round(value * 10) / 10;
const isExam = (a) => a.kind !== 'practice';
const partsOf = (subject) => SUBJECTS[subject].parts;
const pointsOf = (pack) => sum(pack.questions, (q) => partsOf(pack.subject)[q.part].points);
const fullCount = (subject) => sum(PART_ORDER, (part) => partsOf(subject)[part].count);

// The score to expect at an official exam. What somebody loses grows with how hard the exam is, so 7,75 at a hard one is worth more than at an easy one.
export const strengthOf = ({ score, rate }) => 10 - (10 - score) * (OFFICIAL / rate);

// How hard the next exam should be: a little above what the user can do now, one small step at a time. results: [{ score, rate }], the oldest first.
export function nextLevel(results) {
  const last = results.slice(-LAST_EXAMS).reverse();
  if (!last.length) return FIRST;
  const strength = sum(last, (r, i) => strengthOf(r) * 0.5 ** i) / sum(last, (_, i) => 0.5 ** i);
  return Math.max(EASIEST, round1(Math.min(FOR_AN_8 + (strength - 8) * PER_POINT, Math.max(...last.map((r) => r.rate)) + STEP)));
}

const costOfLength = (isWhole, isHalf) => (isWhole ? 0 : isHalf ? COST.short : COST.tiny);

// The second term is taught from February on. From March to the summer, exams of the first term cover too little.
function costOfTerm(title, today) {
  const month = Number(today.slice(5, 7));
  const term = kindOf(title).slice(-1);
  if (term === '2') return month === 1 || month > 7 ? COST.notTaught : 0;
  return term === '1' && month >= 3 && month <= 7 ? COST.firstTerm : 0;
}

// The lowest level that is not safe yet. Few answers in the topic lean on the whole subject, and those on what is usual.
function levelToWork(answers, levels, topic = null) {
  const pieces = answers.flatMap((a) => (a.split || []).map((p) => ({ ...p, topic: a.topic, level: shiftLevel(p.level, a.level, levels[keyOf(a.packId, a.questionId)]) })));
  const share = (list, level, before) => {
    const at = list.filter((p) => p.level === level);
    return (sum(at, (p) => p.max - p.lost) + before * FEW) / (sum(at, (p) => p.max) + FEW);
  };
  const own = pieces.filter((p) => p.topic === topic);
  return LEVEL_IDS.find((level) => share(own, level, share(pieces, level, 1 - USUAL[level])) < SAFE) || LEVEL_IDS.at(-1);
}

// The topic where much was lost lately compared with what was done, so it changes once practice helps.
function weakTopic(answers, questions, levels) {
  const groups = new Map();
  for (const a of answers.filter((x) => x.topic && x.topic !== 'khac')) {
    const g = groups.get(a.topic) || { id: a.topic, lost: 0, max: 0 };
    g.lost += a.weight * (a.max - a.points);
    g.max += a.weight * a.max;
    groups.set(a.topic, g);
  }
  const [first] = [...groups.values()].filter((g) => g.lost > 0).sort((a, b) => b.lost ** 2 / b.max - a.lost ** 2 / a.max)
    .map((g) => ({ id: g.id, available: questions.filter((q) => q.topic === g.id).length })).filter((g) => g.available >= ENOUGH_TO_PRACTISE);
  return first ? { ...first, level: levelToWork(answers, levels, first.id) } : null;
}

// attempts: as they count, see off.js. off: keys of the questions the user left out. store: the list of the exam store, empty when it could not be read.
// open: ids of the exams that are being done now. picked: subject -> the exam the user wants next.
export function suggest({ subjects, packs, attempts, off = new Set(), store = [], levels = {}, today, target, examDate, open: started = [], picked = new Map() }) {
  const left = daysBetween(today, examDate);
  const isFinal = left > 0 && left <= FINAL_WEEKS;

  return subjects.map((subject) => {
    const own = packs.filter((p) => p.subject === subject && !p.sample);
    const stored = store.filter((e) => e.subject === subject);
    const work = real(attempts).filter((a) => a.subject === subject);
    const exams = work.filter(isExam).sort(newestFirst);

    const rates = new Map([...stored.map((e) => [e.id, e.rating]), ...own.map((p) => [p.id, rateExam(p, levels)?.score])]);
    const results = exams.filter((a) => hasScore(a) && a.max >= HALF_EXAM && !hasExtraTime(a))
      .map((a) => ({ on: a.on, score: outOfTen(a), rate: rates.get(a.packId) ?? OFFICIAL, isRated: (rates.get(a.packId) ?? null) !== null }));
    const [last = null] = results;
    const level = nextLevel([...results].reverse());
    const wanted = isFinal ? within(level, LIKE_OFFICIAL) : level;
    const direction = last && !isFinal ? Math.sign(round1(wanted - last.rate)) : 0;
    const distance = (rate) => { const by = (rate ?? OFFICIAL) - wanted; return Math.abs(by) * (by * direction < 0 ? WRONG_WAY : 1); };

    const done = new Set([...exams.map((a) => a.packId), ...started]);
    const seen = new Set(work.flatMap((a) => a.answers.map((x) => keyOf(x.packId, x.questionId))));
    const open = own.filter((p) => !done.has(p.id) && !isDaily(p));
    const all = [
      ...open.filter((p) => isSolved(p, off)).sort((a, b) => b.addedAt - a.addedAt).map((pack) => ({
        id: pack.id, title: pack.title, rate: rates.get(pack.id) ?? null, pack,
        cost: costOfLength(isFullExam(subject, pack.questions), pointsOf(pack) >= HALF_EXAM) + COST.seen * (pack.questions.filter((q) => seen.has(keyOf(pack.id, q.id))).length / pack.questions.length),
      })),
      ...stored.filter((e) => !done.has(e.id) && !own.some((p) => p.id === e.id)).map((entry) => ({
        id: entry.id, title: entry.title, rate: entry.rating ?? null, entry,
        cost: COST.download + costOfLength(entry.count >= fullCount(subject), entry.count >= fullCount(subject) / 2),
      })),
    ].map((c) => ({ ...c, cost: Math.round((c.cost + costOfTerm(c.title, today) + distance(c.rate)) * 100) / 100 }))
      .sort((a, b) => a.cost - b.cost);
    const choices = all.slice(0, MOST);
    const next = choices.find((c) => c.id === picked.get(subject)) || choices[0] || null;

    // For practice: what is in the app besides the next exam, which stays unseen, and how the last weeks went.
    const questions = own.filter((p) => p.id !== next?.id).flatMap((p) => p.questions.filter((q) => !q.unsolved && !off.has(keyOf(p.id, q.id))));
    const since = addDays(today, -RECENT_DAYS);
    const answers = work.filter((a) => a.on >= since)
      .flatMap((a) => a.answers.map((x) => ({ ...x, weight: 0.5 ** (Math.max(0, daysBetween(a.on, today)) / TOPIC_HALF_LIFE) })));

    // A subject far from its target gets its turn more often, up to twice as often as one that has reached it.
    const average = averageScore(attempts, subject);
    const share = 1 + within(average ? target - average.value : 0, [0, 3]) / 3;
    const load = sum(exams, (a) => 0.5 ** (Math.max(0, daysBetween(a.on, today)) / HALF_LIFE));
    return {
      subject, next, choices, last, wanted, isFinal, isNew: !exams.length, turn: load / share,
      hasHarder: !!last && all.some((c) => c.rate > last.rate),
      recent: exams.filter((a) => a.on > addDays(today, -BALANCE_DAYS)).length,
      unsolved: open.filter((p) => !isSolved(p, off)).length,
      weak: weakTopic(answers, questions, levels),
      // Without an exam to do, a set of all topics keeps the subject going.
      mixed: !next && questions.length >= ENOUGH_TO_MIX ? { available: questions.length, level: levelToWork(answers, levels) } : null,
    };
  }).sort((a, b) => !a.next - !b.next || a.turn - b.turn);
}
