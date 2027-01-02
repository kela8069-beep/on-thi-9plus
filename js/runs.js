// Starting, finishing and recording a set of questions.
import * as db from './db.js';
import { PARTS, SUBJECTS, isFullExam, minutesFor } from './exam-format.js';
import { localDate } from './dates.js';
import { LEVELS, LEVEL_IDS, expectedMs, getLevels, keyOf, ownLevel, splitByLevel } from './level.js';
import { rightAnswer } from './paper-work.js';
import { addRun, dropRun, placeOf } from './open-runs.js';
import { forgetClock, timeTaken } from './run-clock.js';
import { hasNote, packCard, starCard } from './card.js';
import { isBlank, round2, scoreQuestion, totalOf } from './scoring.js';
import { getStars } from './star.js';

// Opens a new set, see open-runs.js, and gives its id. minutes: the time limit, or null for no clock.
async function begin(fields, items, minutes = null) {
  const id = db.newId();
  // left: ms on the clock, see run-clock.js. at: when an answer was changed last, set once there is one.
  await addRun({ id, startedAt: Date.now(), minutes, left: minutes ? minutes * 60000 : null, pos: 0, items: items.map((i) => ({ ...i, answer: null, unsure: false, checked: false, ms: 0 })), ...fields });
  return id;
}

// minutes: null for an exam without a clock. That is practice with the whole exam: each answer can be checked at once, and its score stays out of the averages.
export function startExam(pack, minutes) {
  const about = { subject: pack.subject, title: pack.title, packId: pack.id, sample: pack.sample };
  const items = pack.questions.map((question) => ({ packId: pack.id, question }));
  if (minutes === null) return begin({ ...about, kind: 'practice', untimed: true, full: false }, items);
  const standard = minutesFor(pack.subject, pack.questions);
  return begin({ ...about, kind: 'exam', full: isFullExam(pack.subject, pack.questions), standard }, items, minutes || standard);
}

// What the ranking can choose: questions with a star, all that gave trouble, or these and new ones like those the user often misses.
const PERSONAL = { star: (r) => r.starred, missed: (r) => r.isHard, mine: (r) => r.isHard || r.isLikely };

// Questions without an answer are included: the work on them is kept and scored later (gradeWaiting).
// parts: the kinds of question, all when it is empty. level: a number, "hard" for 3 and 4, or one of PERSONAL. rank: see rank.js.
export function pickQuestions(packs, { subject, parts = [], topic, level }, { levels = {}, rank = null } = {}) {
  const fits = (packId, question) => {
    if (!level) return true;
    const key = keyOf(packId, question.id);
    if (Object.hasOwn(PERSONAL, level)) return !!rank && PERSONAL[level](rank.of(key, question));
    const own = levels[key] || ownLevel(question);
    return level === 'hard' ? own >= 3 : own === Number(level);
  };
  const found = packs.filter((p) => p.subject === subject)
    .flatMap((p) => p.questions.map((question) => ({ packId: p.id, sample: p.sample, question })))
    .filter(({ packId, question }) => (!parts.length || parts.includes(question.part)) && (!topic || question.topic === topic) && fits(packId, question));
  // Sample questions only when nothing else fits: a single one would keep the whole set out of the statistics.
  const own = found.filter((f) => !f.sample);
  return own.length ? own : found;
}

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// By chance, but a question that is hard for this user comes sooner: with hardestFirst always, else more often. What was done today comes last.
const inTurn = (rank, hardestFirst) => (found) => {
  const turns = new Map(found.map((f) => {
    const { score, isToday } = rank.of(keyOf(f.packId, f.question.id), f.question);
    return [f, (isToday ? 0 : 1) + (hardestFirst ? score : Math.random() ** (1 / (score + 0.1)))];
  }));
  return shuffle(found).sort((a, b) => turns.get(b) - turns.get(a));
};

// The questions of one round. Two kinds give half each, one after the other as in an exam; what one lacks comes from the other.
export function drawQuestions(found, parts, count, order = shuffle) {
  const mixed = order(found);
  if (parts.length !== 2) return shuffle(mixed.slice(0, count));
  const [first, second] = parts.map((part) => mixed.filter((f) => f.question.part === part));
  const share = Math.max(Math.ceil(count / 2), count - second.length);
  const taken = first.slice(0, share);
  return [...shuffle(taken), ...shuffle(second.slice(0, count - taken.length))];
}

// Questions of the level "near" first, then of the levels next to it. What was done today still comes last.
const closest = (near, levelNow, rank, order) => (found) => {
  const far = new Map(found.map((f) => [f, Math.abs(levelNow(f) - near) + (rank?.of(keyOf(f.packId, f.question.id), f.question).isToday ? LEVEL_IDS.length : 0)]));
  return order(found).sort((a, b) => far.get(a) - far.get(b));
};

// context.near: a level. The set then holds questions around it and goes from easy to hard. Gives null when no question fits.
export const ALL_TOPICS = 'Luyện tổng hợp';
export async function startPractice(packs, filter, count, context = {}, minutes) {
  const { subject, parts = [], topic, level } = filter;
  const { levels = {}, rank, near } = context;
  const order = rank ? inTurn(rank, Object.hasOwn(PERSONAL, level || '')) : shuffle;
  const levelNow = (f) => levels[keyOf(f.packId, f.question.id)] || ownLevel(f.question) || near;
  const found = drawQuestions(pickQuestions(packs, filter, context), parts, count, near ? closest(near, levelNow, rank, order) : order);
  if (near) found.sort((a, b) => levelNow(a) - levelNow(b));
  if (!found.length) return null;
  const what = topic ? SUBJECTS[subject].topics[topic] : { mine: 'Câu khó với bạn', missed: 'Câu khó với bạn', star: 'Câu có sao', hard: 'Câu 8+ và 9+' }[level] || (level ? `Câu ${LEVELS[level].toLowerCase()}` : '');
  const kinds = parts.map((p) => PARTS[p]).join(' và ');
  return begin({
    kind: 'practice', subject, title: [what, kinds].filter(Boolean).join(', ') || ALL_TOPICS, packId: null, full: false,
    sample: found.some((f) => f.sample),
  }, found.map(({ packId, question }) => ({ packId, question })), minutes);
}

const sumOf = ({ subject, sample }, answers) => ({ subject, sample: !!sample, answers, ...totalOf(answers) });

// Scores each answer and makes a mistake card for every missed or unsure one, and for a right one with a star. today: the day the cards count from.
async function markItems(run, items, today) {
  const [levels, stars, saved] = await Promise.all([getLevels(), getStars(), db.all('cards')]);
  const existing = new Map(saved.map((c) => [c.id, c]));
  const cards = [];
  // A question can have a subject of its own, when its exam was moved to another one while the set was open.
  const answers = items.map(({ packId, question, answer, unsure, ms, subject = run.subject }) => {
    const { points, max, correct } = scoreQuestion(subject, question, answer);
    const cardId = keyOf(packId, question.id);
    const old = existing.get(cardId);
    const from = { packId, sample: run.sample, subject, question };
    if (!correct || unsure) {
      cards.push({
        ...packCard(from, today), note: old?.note || '', noteImages: old?.noteImages || [], createdOn: old?.createdOn || today,
        wrong: correct ? old?.wrong || null : { answer: answer ?? null, on: today }, history: [...(old?.history || []), ...(old && !correct ? [{ on: today, correct: false, inRun: true }] : [])],
        reason: correct ? 'chua-chac' : isBlank(question, answer) && run.kind !== 'practice' ? 'het-gio' : old?.reason || null,
      });
    } else if (stars.has(cardId) && !old) cards.push(starCard(from, today));
    return { packId, questionId: question.id, topic: subject === run.subject ? question.topic : null, part: question.part, answer, unsure: !!unsure, points, max,
      ms: ms || 0, level: ownLevel(question), expectedMs: expectedMs(subject, question, levels[cardId]), split: splitByLevel(subject, question, answer) };
  });
  return { answers, cards };
}

// A question that has no right answer yet: what the user did is kept aside, outside every score and statistic.
const keepAside = ({ packId, question, answer, unsure, ms, place, subject }) => ({ packId, questionId: question.id, topic: subject ? null : question.topic, part: question.part, level: ownLevel(question), answer, unsure: !!unsure, ms: ms || 0, place, ...(subject && { subject }) });

const markPlaced = async (run, items, today) => {
  const { answers, cards } = await markItems(run, items, today);
  return { answers: answers.map((a, i) => ({ ...a, place: items[i].place })), cards };
};

// Scores the work that was kept aside, for questions that have an answer by now. Gives how many were scored.
export async function gradeWaiting() {
  const open = (await db.all('attempts')).filter((a) => a.waiting?.length);
  if (!open.length) return 0;
  const solved = new Map((await db.all('packs')).flatMap((p) => p.questions.filter((q) => !q.unsolved).map((q) => [keyOf(p.id, q.id), q])));
  let count = 0;
  // Oldest first and one at a time: the same question can be waiting in two sets, and each adds to the same mistake card.
  for (const attempt of open.sort((a, b) => a.finishedAt - b.finishedAt)) {
    const ready = attempt.waiting.filter((w) => solved.has(keyOf(w.packId, w.questionId)));
    if (!ready.length) continue;
    const { answers, cards } = await markPlaced(attempt, ready.map((w) => ({ ...w, question: solved.get(keyOf(w.packId, w.questionId)) })), localDate());
    const all = [...attempt.answers, ...answers].sort((a, b) => a.place - b.place);
    await db.commit({ put: { attempts: [{ ...attempt, ...sumOf(attempt, all), waiting: attempt.waiting.filter((w) => !ready.includes(w)), updatedAt: Date.now() }], cards } });
    count += ready.length;
  }
  return count;
}

const hasSameAnswer = (a, b) => JSON.stringify(rightAnswer(a)) === JSON.stringify(rightAnswer(b));

// The right answer of some questions was corrected: work scored with the old one gets its points again, and the mistake book follows.
// before: the questions of this exam as they were. Gives how many answers are worth more or less than they were.
export async function gradeAgain(pack, before) {
  const old = new Map(before.map((q) => [q.id, q]));
  const changed = new Map(pack.questions.filter((q) => { const was = old.get(q.id); return was?.part === q.part && !was.unsolved && !q.unsolved && !hasSameAnswer(was, q); }).map((q) => [q.id, q]));
  if (!changed.size) return 0;
  const [attempts, cards, stars] = await Promise.all([db.all('attempts'), db.all('cards'), getStars()]);
  const isHere = (x) => x.packId === pack.id && changed.has(x.questionId);
  const tries = new Map([...changed.keys()].map((id) => [id, []]));      // the user's answers to each of them, the oldest first
  let count = 0;
  const work = attempts.filter((a) => a.answers.some(isHere)).sort((a, b) => a.finishedAt - b.finishedAt).map((a) => {
    const answers = a.answers.map((x) => {
      if (!isHere(x)) return x;
      const question = changed.get(x.questionId);
      const { points, max } = scoreQuestion(pack.subject, question, x.answer);
      const now = { ...x, points: round2((points / max) * x.max), ...(x.split && { split: splitByLevel(pack.subject, question, x.answer) }) };
      tries.get(x.questionId).push({ ...now, on: a.on });
      if (now.points !== x.points) count += 1;
      return now;
    });
    return { ...a, answers, ...totalOf(answers), updatedAt: Date.now() };
  });

  const book = new Map(cards.map((c) => [c.id, c]));
  const [put, remove] = [[], []];
  for (const [id, question] of changed) {
    const key = keyOf(pack.id, id);
    const card = book.get(key);
    const missed = tries.get(id).filter((x) => x.points < x.max).at(-1);
    const isStillWrong = card?.wrong && !scoreQuestion(pack.subject, question, card.wrong.answer).correct;
    const wrong = isStillWrong ? card.wrong : missed ? { answer: missed.answer, on: missed.on } : null;
    // Nothing speaks for a card any more that was only there because of the wrong key.
    const isWanted = () => hasNote(card) || stars.has(key) || tries.get(id).some((x) => x.unsure) || card.history?.some((h) => !h.inRun);
    if (!card) { if (wrong) put.push({ ...packCard({ packId: pack.id, sample: pack.sample, subject: pack.subject, question }, localDate()), wrong }); }
    else if (wrong || isWanted()) put.push({ ...card, wrong, updatedAt: Date.now() });
    else remove.push(key);
  }
  await db.commit({ put: { attempts: work, cards: put }, remove: { cards: remove } });
  return count;
}

// Saves the result and puts every missed or unsure question into the mistake book.
export async function finishRun(run) {
  const finishedAt = Date.now();
  const today = localDate(new Date(finishedAt));
  // An exam opened by mistake says nothing about the user.
  if (run.items.every((i) => isBlank(i.question, i.answer) && !i.checked)) { await dropRun(run.id); return null; }
  // In practice, questions never reached are left out rather than counted as wrong.
  const items = (run.kind === 'practice' ? run.items.filter((i) => i.checked || !isBlank(i.question, i.answer)) : run.items).map((i, n) => ({ ...i, place: n + 1 }));
  const { answers, cards } = await markPlaced(run, items.filter((i) => !i.question.unsolved), today);
  const waiting = items.filter((i) => i.question.unsolved).map(keepAside);
  const attempt = {
    id: run.id, title: run.title, kind: run.kind, packId: run.packId, full: run.full, ...sumOf(run, answers),
    startedAt: run.startedAt, finishedAt, took: timeTaken(run), on: today, minutes: run.minutes || null, standard: run.standard || null, ...(run.untimed && { untimed: true }), leftOut: run.items.length - items.length,
    ...(waiting.length ? { waiting } : {}),
  };
  await db.commit({ put: { attempts: [attempt], cards }, remove: { settings: [placeOf(run.id)] } });
  forgetClock(run.id);
  return attempt;
}

// An answer to a paper that is not in the app: it keeps the right answer itself, and has no topic until the user adds the question by photo.
function bareAnswer(subject, { question, place, answer }) {
  const { points, max } = scoreQuestion(subject, question, answer);
  return { packId: null, questionId: question.id, topic: null, part: question.part, place, answer, right: rightAnswer(question), unsure: false, points, max, ms: 0 };
}

// An exam done on paper. With the paper in the app it counts like one done here, mistakes included.
export async function savePaper({ subject, title, on, pack = null, items }) {
  const run = { subject, sample: !!pack?.sample, kind: 'paper' };
  const { answers, cards } = pack ? await markItems(run, items.map((i) => ({ ...i, packId: pack.id })), localDate())
    : { answers: items.map((i) => bareAnswer(subject, i)), cards: [] };
  const attempt = { id: db.newId(), title, kind: 'paper', packId: pack?.id || null, full: isFullExam(subject, items.map((i) => i.question)), ...sumOf(run, answers), finishedAt: Date.now(), on };
  await db.commit({ put: { attempts: [attempt], cards } });
  return attempt;
}

// Questions picked by hand from one paper, in the order of the paper.
export const startChosen = (pack, questions, minutes) => begin({ kind: 'practice', subject: pack.subject, title: `${pack.title}, ${questions.length} câu tự chọn`, packId: null, full: false, sample: pack.sample }, questions.map((question) => ({ packId: pack.id, question })), minutes);
