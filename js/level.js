// Difficulty: four levels per question (per statement in true/false), and one rating per exam.
// Levels in a pack are estimates. The user can replace them; those choices live in the "levels" setting as { "packId/questionId": 1..4 }.
import * as db from './db.js';
import { SUBJECTS } from './exam-format.js';
import { round2, scoreQuestion } from './scoring.js';

// Named after the score a question decides. In the terms of the exam: nhận biết, thông hiểu, vận dụng, vận dụng cao.
export const LEVELS = { 1: 'Cơ bản', 2: '7+', 3: '8+', 4: '9+' };
export const LEVEL_IDS = [1, 2, 3, 4];
export const isLevel = (v) => LEVEL_IDS.includes(v);
export const keyOf = (packId, questionId) => `${packId}/${questionId}`;

export const getLevels = async () => (await db.getSetting('levels')) || {};
export async function setLevel(key, level) {
  const levels = await getLevels();
  if (isLevel(level)) levels[key] = level;
  else delete levels[key];
  await db.setSetting('levels', levels);
}

// Before byWords the app guessed from the place in the paper, so d) always came out as the hardest. Such statements all count as usual ones.
const USUAL_STATEMENT = 2;
export const isByPlace = (q) => !!q.guessed && !q.byWords && q.part === 'truefalse';
// One level, or four for a true/false question
export const levelsOf = (q) => (q.part === 'truefalse' ? q.statements.map((s) => (isByPlace(q) ? USUAL_STATEMENT : s.level || q.level || null)) : [q.level || null]);

// The level the pack gives: a true/false question is as hard as its hardest statement.
export function ownLevel(q) {
  if (q.level) return q.level;
  const levels = q.part === 'truefalse' ? levelsOf(q) : [null];
  return levels.every(Boolean) ? Math.max(...levels) : null;
}
export const levelOf = (q, chosen) => chosen || ownLevel(q);

// Moving a question up or down a level moves each of its statements with it.
export function shiftLevel(level, own, chosen) {
  if (!chosen) return level;
  return level && own ? Math.min(4, Math.max(1, level + chosen - own)) : chosen;
}

// Levels written as digits, one for each question and four for true/false, in the order of the exam.
// Gives a Map of question id to its levels, or null when they belong to another version of the exam.
export function readLevels(questions, digits = '') {
  let at = 0;
  const found = new Map(questions.map((q) => [q.id, [...digits.slice(at, at += q.part === 'truefalse' ? 4 : 1)].map(Number)]));
  return digits && at === digits.length ? found : null;
}
// Only a guess gives way to them, not what the user chose.
export function relevel(q, found) {
  const levels = q.guessed && found?.get(q.id);
  if (!levels || (q.part === 'truefalse') !== (levels.length === 4)) return q;
  return { ...q, byWords: true, ...(q.part === 'truefalse' ? { level: null, statements: q.statements.map((s, i) => ({ ...s, level: levels[i] })) } : { level: levels[0] }) };
}

// Where the points of one answer were lost, by the pack's own levels.
export function splitByLevel(subject, q, answer) {
  const { points, max } = scoreQuestion(subject, q, answer);
  const levels = levelsOf(q);
  if (q.part !== 'truefalse') return [{ level: levels[0], lost: round2(max - points), max }];
  const wrong = q.statements.filter((s, i) => answer?.[i] !== s.answer).length;
  return q.statements.map((s, i) => ({ level: levels[i], lost: answer?.[i] === s.answer ? 0 : (max - points) / wrong, max: max / 4 }));
}

// Rough minutes for a 9+ student in a 90-minute Toán exam; Hóa and Sinh scale with their shorter time.
const MINUTES = {
  choice: { 1: 0.75, 2: 1.5, 3: 3.5, 4: 6 },
  truefalse: { 1: 0.5, 2: 1, 3: 2.5, 4: 4 },     // each statement
  short: { 1: 1.5, 2: 3, 3: 5, 4: 8 },
};
export const SLOW = 1.5;

export function expectedMs(subject, q, chosen) {
  const own = ownLevel(q);
  const levels = levelsOf(q).map((l) => shiftLevel(l, own, chosen));
  if (levels.some((l) => !l)) return null;
  return levels.reduce((sum, l) => sum + MINUTES[q.part][l], 0) * (SUBJECTS[subject].minutes / 90) * 60000;
}
export const isSlow = (a) => !!a.expectedMs && a.ms > a.expectedMs * SLOW;

// The share of the points that somebody around 8 loses at each level. In Toán more points sit in hard questions, also in the official exams.
const LOST = { 1: 0.08, 2: 0.25, 3: 0.6, 4: 0.9 };
const AGAINST_USUAL = { toan: 0.8 };
const RATINGS = [[2.2, '7+'], [2.9, '8+'], [Infinity, '9+']];     // 8+ is about as hard as an official exam
export const ratingName = (score) => RATINGS.find(([top]) => score < top)[1];

// score: how many points out of ten the exam costs somebody around 8, from what its questions ask. Null until every question has a level.
export function rateExam(pack, levels = {}) {
  const at = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let ms = 0;
  let total = 0;
  for (const q of pack.questions) {
    const chosen = levels[keyOf(pack.id, q.id)];
    const time = expectedMs(pack.subject, q, chosen);
    if (time === null) return null;
    ms += time;
    const own = ownLevel(q);
    const pieces = levelsOf(q).map((l) => shiftLevel(l, own, chosen));
    const points = SUBJECTS[pack.subject].parts[q.part].points;
    total += points;
    pieces.forEach((l) => { at[l] += points / pieces.length; });
  }
  const lost = (LEVEL_IDS.reduce((s, l) => s + at[l] * LOST[l], 0) / total) * 10 * (AGAINST_USUAL[pack.subject] || 1);
  const score = Math.round(lost * 10) / 10;
  return { score, name: ratingName(score), hardPoints: round2(at[3] + at[4]), minutes: Math.round(ms / 60000) };
}

export function showTime(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return m ? `${m} phút${s % 60 ? ` ${s % 60} giây` : ''}` : `${s} giây`;
}
