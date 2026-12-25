// Spaced review: a missed question comes back after 1, 3, 7, then 21 days.
// Getting it wrong again sends it back to the first step.
import { addDays } from './dates.js';

export const STEPS = [1, 3, 7, 21];

export const firstStep = (today) => ({ step: 0, dueOn: addDays(today, STEPS[0]), mastered: false });

export function afterReview(card, correct, today) {
  const history = [...(card.history || []), { on: today, correct }];
  if (!correct) return { ...card, ...firstStep(today), history };
  const step = card.step + 1;
  if (step >= STEPS.length) return { ...card, step, dueOn: null, mastered: true, history };
  return { ...card, step, dueOn: addDays(today, STEPS[step]), mastered: false, history };
}

export const isDue = (card, today) => !card.mastered && card.dueOn <= today;
