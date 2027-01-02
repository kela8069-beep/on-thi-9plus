import { SUBJECTS, TRUE_FALSE_POINTS } from './exam-format.js';

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// "−2,50" and "-2.5" are the same answer.
export function normalizeShort(value) {
  const text = String(value ?? '').replace(/\s+/g, '').replace(/[−–]/g, '-').replace(',', '.').toLowerCase();
  return /^-?\d+(\.\d+)?$/.test(text) ? String(Number(text)) : text;
}

export function isBlank(question, answer) {
  if (question.part === 'truefalse') return !Array.isArray(answer) || answer.every((a) => a === null || a === undefined);
  return answer === null || answer === undefined || answer === '';
}

export function scoreQuestion(subject, question, answer) {
  const max = SUBJECTS[subject].parts[question.part].points;
  let points = 0;
  if (question.part === 'truefalse') {
    const right = question.statements.filter((s, i) => answer?.[i] === s.answer).length;
    points = TRUE_FALSE_POINTS[right];
  } else if (!isBlank(question, answer)) {
    const same = question.part === 'choice' ? answer === question.answer : normalizeShort(answer) === normalizeShort(question.answer);
    points = same ? max : 0;
  }
  return { points, max, correct: points === max };
}

// What some answers bring together, and the most they could have brought
export const totalOf = (answers) => ({ score: round2(answers.reduce((s, a) => s + a.points, 0)), max: round2(answers.reduce((s, a) => s + a.max, 0)) });

export const outOfTen = (attempt) => (attempt.max ? round2((attempt.score / attempt.max) * 10) : 0);

// A true/false question with one statement left open still needs work.
export const isComplete = (question, answer) => !isBlank(question, answer) && (question.part !== 'truefalse' || question.statements.every((_, i) => typeof answer[i] === 'boolean'));
