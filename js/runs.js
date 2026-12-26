// Starting, finishing and recording a set of questions.
import * as db from './db.js';
import { PARTS, SUBJECTS, isFullExam, minutesFor } from './exam-format.js';
import { localDate } from './dates.js';
import { LEVELS, expectedMs, getLevels, keyOf, ownLevel, splitByLevel } from './level.js';
import { rightAnswer } from './paper-work.js';
import { forgetClock, timeTaken } from './run-clock.js';
import { firstStep } from './schedule.js';
import { isBlank, round2, scoreQuestion } from './scoring.js';

export const getRun = () => db.getSetting('run');
export const saveRun = (run) => db.setSetting('run', run);
export const dropRun = () => { forgetClock(); return db.remove('settings', 'run'); };

// minutes: the time limit, or null for no clock.
function newRun(fields, items, minutes = null) {
  // left: ms on the clock, see run-clock.js.
  return { id: db.newId(), startedAt: Date.now(), minutes, left: minutes ? minutes * 60000 : null, pos: 0, items: items.map((i) => ({ ...i, answer: null, unsure: false, checked: false, ms: 0 })), ...fields };
}

export async function startExam(pack, minutes) {
  const standard = minutesFor(pack.subject, pack.questions);
  const run = newRun({
    kind: 'exam', subject: pack.subject, title: pack.title, packId: pack.id, sample: pack.sample,
    full: isFullExam(pack.subject, pack.questions), standard,
  }, pack.questions.map((question) => ({ packId: pack.id, question })), minutes || standard);
  await saveRun(run);
}

// Questions without an answer are included: the work on them is kept and scored later (gradeWaiting).
// parts: the kinds of question, all when it is empty. level: a number, "hard" for 3 and 4, or "mine" for the ones that are hard for this user.
export function pickQuestions(packs, { subject, parts = [], topic, level }, { levels = {}, personal = new Set() } = {}) {
  const fits = (packId, question) => {
    if (!level) return true;
    const key = keyOf(packId, question.id);
    if (level === 'mine') return personal.has(key);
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

// The questions of one round, by chance. Two kinds give half each, one after the other as in an exam; what one lacks comes from the other.
export function drawQuestions(found, parts, count) {
  const mixed = shuffle(found);
  if (parts.length !== 2) return mixed.slice(0, count);
  const [first, second] = parts.map((part) => mixed.filter((f) => f.question.part === part));
  const share = Math.max(Math.ceil(count / 2), count - second.length);
  const taken = first.slice(0, share);
  return [...taken, ...second.slice(0, count - taken.length)];
}

export async function startPractice(packs, filter, count, context, minutes) {
  const { subject, parts = [], topic, level } = filter;
  const found = drawQuestions(pickQuestions(packs, filter, context), parts, count);
  if (!found.length) return false;
  const what = topic ? SUBJECTS[subject].topics[topic] : { mine: 'Câu khó với bạn', hard: 'Câu 8+ và 9+' }[level] || (level ? `Câu ${LEVELS[level].toLowerCase()}` : '');
  const kinds = parts.map((p) => PARTS[p]).join(' và ');
  await saveRun(newRun({
    kind: 'practice', subject, title: [what, kinds].filter(Boolean).join(', ') || 'Luyện tổng hợp', packId: null, full: false,
    sample: found.some((f) => f.sample),
  }, found.map(({ packId, question }) => ({ packId, question })), minutes));
  return true;
}

const sumOf = ({ subject, sample }, answers) => ({
  subject, sample: !!sample, answers, score: round2(answers.reduce((s, a) => s + a.points, 0)), max: round2(answers.reduce((s, a) => s + a.max, 0)),
});

// Scores each answer and makes a mistake card for every missed or unsure one. today: the day the cards count from.
async function markItems(run, items, today) {
  const now = Date.now();
  const levels = await getLevels();
  const existing = new Map((await db.all('cards')).map((c) => [c.id, c]));
  const cards = [];
  // A question can have a subject of its own, when its exam was moved to another one while the set was open.
  const answers = items.map(({ packId, question, answer, unsure, ms, subject = run.subject }) => {
    const { points, max, correct } = scoreQuestion(subject, question, answer);
    const cardId = keyOf(packId, question.id);
    if (!correct || unsure) {
      const old = existing.get(cardId);
      cards.push({
        id: cardId, packId, sample: !!run.sample, subject, topic: question.topic, part: question.part, question,
        note: old?.note || '', noteImages: old?.noteImages || [], wrong: correct ? old?.wrong || null : { answer: answer ?? null, on: today }, history: [...(old?.history || []), ...(old && !correct ? [{ on: today, correct: false, inRun: true }] : [])], createdOn: old?.createdOn || today,
        reason: correct ? 'chua-chac' : isBlank(question, answer) && run.kind !== 'practice' ? 'het-gio' : old?.reason || null,
        ...firstStep(today), updatedAt: now,
      });
    }
    return { packId, questionId: question.id, topic: subject === run.subject ? question.topic : null, part: question.part, answer, unsure: !!unsure, points, max,
      ms: ms || 0, level: ownLevel(question), expectedMs: expectedMs(subject, question, levels[cardId]), split: splitByLevel(subject, question, answer) };
  });
  return { answers, cards };
}

// A question that has no right answer yet: what the user did is kept aside, outside every score and statistic.
const keepAside = ({ packId, question, answer, unsure, ms, place, subject }) => ({ packId, questionId: question.id, topic: subject ? null : question.topic, part: question.part, answer, unsure: !!unsure, ms: ms || 0, place, ...(subject && { subject }) });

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

// An answer can be filled in while the set is still open.
export async function freshen(run) {
  const old = run.items.filter((i) => i.question.unsolved);
  if (!old.length) return;
  const packs = new Map((await db.all('packs')).map((p) => [p.id, p]));
  old.forEach((i) => { i.question = packs.get(i.packId)?.questions.find((q) => q.id === i.question.id) || i.question; });
}

// Saves the result and puts every missed or unsure question into the mistake book.
export async function finishRun(run) {
  const finishedAt = Date.now();
  const today = localDate(new Date(finishedAt));
  // An exam opened by mistake says nothing about the user.
  if (run.items.every((i) => isBlank(i.question, i.answer) && !i.checked)) { await dropRun(); return null; }
  // In practice, questions never reached are left out rather than counted as wrong.
  const items = (run.kind === 'practice' ? run.items.filter((i) => i.checked || !isBlank(i.question, i.answer)) : run.items).map((i, n) => ({ ...i, place: n + 1 }));
  const { answers, cards } = await markPlaced(run, items.filter((i) => !i.question.unsolved), today);
  const waiting = items.filter((i) => i.question.unsolved).map(keepAside);
  const attempt = {
    id: run.id, title: run.title, kind: run.kind, packId: run.packId, full: run.full, ...sumOf(run, answers),
    startedAt: run.startedAt, finishedAt, took: timeTaken(run), on: today, minutes: run.minutes || null, standard: run.standard || null, leftOut: run.items.length - items.length,
    ...(waiting.length ? { waiting } : {}),
  };
  await db.commit({ put: { attempts: [attempt], cards }, remove: { settings: ['run'] } });
  forgetClock();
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

export const startSingle = async ({ subject, pack, question }, title) => saveRun(newRun({ kind: 'practice', subject, title, packId: null, full: false, sample: false }, [{ packId: pack.id, question }]));

// Questions picked by hand from one paper, in the order of the paper.
export const startChosen = async (pack, questions, minutes) => saveRun(newRun({ kind: 'practice', subject: pack.subject, title: `${pack.title}, ${questions.length} câu tự chọn`, packId: null, full: false, sample: pack.sample }, questions.map((question) => ({ packId: pack.id, question })), minutes));
