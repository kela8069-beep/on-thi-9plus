// The subjects the user studies, ticked in Cài đặt. The others keep their data but are not shown.
import * as db from './db.js';
import { DEFAULT_SUBJECTS, SUBJECTS, SUBJECT_IDS, isSchool } from './exam-format.js';

let ids = DEFAULT_SUBJECTS;
let byUser = false;

export const cleanSubjects = (value) => SUBJECT_IDS.filter((s) => Array.isArray(value) && value.includes(s));

// Called before every screen, so the functions below can answer at once.
export async function loadChosen() {
  const saved = cleanSubjects(await db.getSetting('subjects'));
  byUser = saved.length > 0;
  ids = byUser ? saved : DEFAULT_SUBJECTS;
}

export const chosenIds = () => ids;
// Those of the final exam make the total and have news. The others are only for the tests at school.
export const mainIds = () => { const main = ids.filter((s) => !isSchool(s)); return main.length ? main : DEFAULT_SUBJECTS; };
export const schoolIds = () => ids.filter(isSchool);
export const isChosenByUser = () => byUser;
export const isChosen = (record) => ids.includes(record.subject);

// The subject in the address, or the first chosen one. A link to a hidden subject still opens it.
export const subjectOf = (params) => (Object.hasOwn(SUBJECTS, params.get('mon') || '') ? params.get('mon') : ids[0]);
// For tabs and lists: the chosen subjects, and the current one even when it is hidden.
export const shownSubjects = (current) => Object.fromEntries(SUBJECT_IDS.filter((s) => ids.includes(s) || s === current).map((s) => [s, SUBJECTS[s]]));
export const subjectEntries = (current) => Object.entries(shownSubjects(current)).map(([id, s]) => [id, s.name]);
