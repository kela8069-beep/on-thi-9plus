// Answers worked out by Claude for questions that came without one. The app only fills what is empty and never replaces what the user set.
// A paper: dap-an/<pack id>.json
// { "id": "...", "answers": { "1": { "answer": "B", "explain": "...", "level": 2, "topic": "..." }, "13": { "answer": [true, false, true, true] }, "17": { "answer": "4,8" } } }
// Questions the user added to the mistake book: dap-an/so-loi-sai.json, same shape, keyed by card id, with every answer as plain text.
import * as db from './db.js';
import { isWaiting } from './card.js';
import { SUBJECTS } from './exam-format.js';
import { isLevel } from './level.js';
import { checkPack, isSolved } from './pack.js';

const BOOK = 'so-loi-sai';

async function readAnswers(id) {
  const response = await fetch(`dap-an/${encodeURIComponent(id)}.json`);
  if (!response.ok) return null;
  const data = await response.json();
  if (data.id !== id) throw new Error('it belongs to another paper');
  return data.answers;
}

async function solvePack(pack) {
  const answers = await readAnswers(pack.id);
  if (!answers) return false;
  const questions = pack.questions.map((q) => {
    const given = q.unsolved && answers[q.id];
    if (!given) return q;
    const { unsolved, ...rest } = q;
    const solved = { ...rest, answerBy: 'claude', explain: given.explain || q.explain };
    if (!q.topicByHand && SUBJECTS[pack.subject].topics[given.topic]) solved.topic = given.topic;
    if (q.part !== 'truefalse') return { ...solved, answer: given.answer, ...(q.guessed && given.level ? { level: given.level } : {}) };
    if (!Array.isArray(given.answer) || given.answer.length !== 4) throw new Error(`question ${q.id} needs 4 answers`);
    return { ...solved, statements: q.statements.map((s, i) => ({ ...s, answer: s.answer ?? given.answer[i] })) };
  });
  const { pack: checked, errors } = checkPack({ ...pack, questions });
  if (!checked) throw new Error(errors.join('. '));
  if (JSON.stringify(checked.questions) === JSON.stringify(pack.questions)) return false;
  await db.put('packs', { ...checked, addedAt: pack.addedAt });
  return true;
}

// Returns the card with Claude's answer, or null when there is nothing to take.
export function solveCard(card, given) {
  if (!isWaiting(card) || typeof given?.answer !== 'string' || !given.answer.trim()) return null;
  const answer = [given.answer, given.explain].filter(Boolean).join('\n').trim();
  if (answer === card.rejected) return null;     // the user deleted this very answer
  const solved = { ...card, answer, answerBy: 'claude', updatedAt: Date.now() };
  const mayFill = (name) => card.guessed?.includes(name);
  const filled = [];
  if (mayFill('topic') && SUBJECTS[card.subject].topics[given.topic]) { solved.topic = given.topic; filled.push('topic'); }
  if (mayFill('level') && isLevel(given.level)) { solved.level = given.level; filled.push('level'); }
  solved.guessed = (card.guessed || []).filter((name) => !filled.includes(name));
  return solved;
}

async function solveBook(waiting) {
  const answers = await readAnswers(BOOK);
  if (!answers) return false;
  const cards = waiting.map((c) => solveCard(c, answers[c.id])).filter(Boolean);
  if (cards.length) await db.commit({ put: { cards } });
  return cards.length > 0;
}

export async function syncSolutions() {
  const [packs, cards] = await Promise.all([db.all('packs'), db.all('cards')]);
  const waiting = cards.filter(isWaiting);
  const jobs = packs.filter((p) => !isSolved(p)).map((p) => [p.id, () => solvePack(p)]);
  if (waiting.length) jobs.push([BOOK, () => solveBook(waiting)]);
  let changed = false;
  for (const [id, job] of jobs) {
    try { changed = await job() || changed; } catch (error) { console.warn(`dap-an/${id}.json was not used:`, error.message); }
  }
  return changed;
}

function download(data) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify({ note: 'Solve these questions, then write dap-an/<id>.json as described in js/solutions.js', ...data })], { type: 'application/json' }));
  link.download = `can-giai-${data.id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return link.download;
}

// The questions without an answer, as one file for Claude to work through.
export const saveForClaude = (pack) => download({ id: pack.id, subject: pack.subject, title: pack.title, questions: pack.questions.filter((q) => q.unsolved).map(({ id, part, topic, image }) => ({ id, part, topic, image })) });
export const saveBookForClaude = (cards) => download({ id: BOOK, title: 'Sổ lỗi sai', questions: cards.filter(isWaiting).map(({ id, subject, part, topic, text, image }) => ({ id, subject, part, topic, text, image })) });
