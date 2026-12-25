// Spaced review: a missed question comes back after 1, 3, 7, then 21 days.
// Getting it wrong again sends it back to the first step. The gaps shrink when the exam is too close for all of them.
import { addDays, daysBetween } from './dates.js';

export const STEPS = [1, 3, 7, 21];
export const FINAL_DAYS = 21;      // in this last stretch, learned questions come back once more

export const firstStep = (today) => ({ step: 0, dueOn: addDays(today, STEPS[0]), mastered: false });

// Days until the next review. All gaps still to come should end the day before the exam.
export function gapFor(step, today, examDate) {
  const room = examDate ? daysBetween(today, examDate) - 1 : Infinity;
  const rest = STEPS.slice(step).reduce((a, b) => a + b, 0);
  return room < 0 || rest <= room ? STEPS[step] : Math.max(1, Math.floor((STEPS[step] * room) / rest));
}

export function afterReview(card, correct, today, examDate) {
  const history = [...(card.history || []), { on: today, correct }];
  if (!correct) return { ...card, ...firstStep(today), history };
  const step = card.mastered ? card.step : card.step + 1;
  if (step >= STEPS.length) return { ...card, step, dueOn: null, mastered: true, history };
  return { ...card, step, dueOn: addDays(today, gapFor(step, today, examDate)), mastered: false, history };
}

// The day a card should be reviewed, or null when it is learned and needs nothing more.
export function dueDay(card, today, examDate) {
  const left = examDate ? daysBetween(today, examDate) : Infinity;
  if (!card.mastered) {
    const last = left > 0 && examDate ? addDays(examDate, -1) : null;     // the exam date may have moved closer
    return last && card.dueOn > last ? last : card.dueOn;
  }
  if (!(left > 0 && left <= FINAL_DAYS)) return null;
  const start = addDays(examDate, -FINAL_DAYS);
  return (card.history?.at(-1)?.on || '') < start ? start : null;
}

export const isDue = (card, today, examDate) => {
  const day = dueDay(card, today, examDate);
  return !!day && day <= today;
};
