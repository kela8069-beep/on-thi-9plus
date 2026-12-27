// Moves a saved exam to another subject, together with everything that was done on it.
import { SUBJECTS, isFullExam, isSchool, minutesFor } from './exam-format.js';
import { expectedMs } from './level.js';
import { round2 } from './scoring.js';

const LOST = 0.55;       // share of questions without a topic; 0 to 25% in exams filed right, 60% and more in the others
const MIN = 10;

// Questions cut from a file get their topic from its words. When most of them fit no topic of the subject, the subject is probably wrong.
// The words of the school subjects were not tried on enough exams to say that.
export function looksMisfiled(pack) {
  if (isSchool(pack.subject)) return false;
  const own = pack.questions.filter((q) => q.inImage && !q.topicByHand);
  return own.length >= MIN && own.filter((q) => q.topic === 'khac').length / own.length >= LOST;
}

// pack: the exam with its new subject and topics. from: the old subject.
// Returns the records to store; run is undefined when it stays as it is, null when nothing is left of it.
export function moveWork(pack, from, { attempts, cards, run }, now = Date.now()) {
  const to = pack.subject;
  const question = new Map(pack.questions.map((q) => [q.id, q]));
  const isHere = (a) => a.packId === pack.id && question.has(a.questionId);
  // A right answer stays right, but it can be worth more or less.
  const worth = (part) => SUBJECTS[to].parts[part].points / SUBJECTS[from].parts[part].points;
  const topicOf = (a) => question.get(a.questionId).topic;
  const moveAnswer = (a) => {
    const by = worth(a.part);
    return { ...a, topic: topicOf(a), points: round2(a.points * by), max: round2(a.max * by), expectedMs: expectedMs(to, question.get(a.questionId), a.level), ...(a.split && { split: a.split.map((s) => ({ ...s, lost: s.lost * by, max: s.max * by })) }) };
  };
  const sum = (answers, key) => round2(answers.reduce((n, a) => n + a[key], 0));

  const moved = attempts.filter((a) => a.subject === from && (a.packId === pack.id || [...a.answers, ...(a.waiting || [])].some(isHere))).map((a) => {
    const all = [...a.answers, ...(a.waiting || [])];
    if (all.length && all.every(isHere)) {
      const answers = a.answers.map(moveAnswer);
      const exam = a.packId ? { full: isFullExam(to, pack.questions), ...(a.standard && { standard: minutesFor(to, pack.questions) }) } : {};
      return { ...a, subject: to, ...exam, answers, score: sum(answers, 'points'), max: sum(answers, 'max'), ...(a.waiting && { waiting: a.waiting.map((w) => ({ ...w, topic: topicOf(w) })) }), updatedAt: now };
    }
    // A mixed practice keeps its score, but these questions say nothing about the topics of its subject.
    return { ...a, answers: a.answers.map((x) => (isHere(x) ? { ...x, topic: null } : x)), ...(a.waiting && { waiting: a.waiting.map((w) => (isHere(w) ? { ...w, topic: null, subject: to } : w)) }), updatedAt: now };
  });

  const own = cards.filter((c) => c.packId === pack.id && question.has(c.question?.id)).map((c) => {
    const q = question.get(c.question.id);
    return { ...c, subject: to, topic: q.topic, part: q.part, question: q, updatedAt: now };
  });
  return { attempts: moved, cards: own, run: moveRun(pack, from, run) };
}

function moveRun(pack, from, run) {
  const isHere = (i) => i.packId === pack.id;
  if (!run || run.subject !== from || !run.items.some(isHere)) return undefined;
  const fresh = new Map(pack.questions.map((q) => [q.id, q]));
  const items = run.items.map((i) => (isHere(i) ? { ...i, question: fresh.get(i.question.id) || i.question } : i));
  if (items.every(isHere)) return { ...run, subject: pack.subject, items, ...(run.kind === 'exam' && { full: isFullExam(pack.subject, pack.questions), standard: minutesFor(pack.subject, pack.questions) }) };
  // Not answered yet: out of the set. Answered: it stays, and is scored under its own subject.
  const isOpen = (i) => isHere(i) && !i.checked && (i.answer === null || i.answer === undefined || i.answer === '' || (Array.isArray(i.answer) && i.answer.every((v) => v === null || v === undefined)));
  const left = items.filter((i) => !isOpen(i)).map((i) => (isHere(i) ? { ...i, subject: pack.subject } : i));
  const pos = items.slice(0, run.pos).filter((i) => !isOpen(i)).length;
  return left.length ? { ...run, items: left, pos: Math.min(pos, left.length - 1) } : null;
}
