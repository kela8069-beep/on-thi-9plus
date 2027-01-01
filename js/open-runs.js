// The sets of questions that are not handed in yet. Several can wait at the same time, and the sync brings them to the user's other devices.
// Each one is a setting "open/<id>". A question is saved there by its id only: the exam holds it, and every device has the exam.
import * as db from './db.js';
import { isFullExam, minutesFor } from './exam-format.js';
import { forgetClock, openClock } from './run-clock.js';

const PLACE = 'open/';
export const placeOf = (id) => PLACE + id;
export const isOpenRun = (settingId) => typeof settingId === 'string' && settingId.startsWith(PLACE);
export const runPage = (id) => `#/lam?bai=${encodeURIComponent(id)}`;

const isNothing = (v) => v === null || v === undefined || v === '';
export const isUntouched = ({ answer, checked }) => !checked && (isNothing(answer) || (Array.isArray(answer) && answer.every(isNothing)));

// The device a set was worked on last goes with it, so the other one can say where that was.
const DEVICE = 'deviceId';
const isPhone = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
function thisDevice() {
  const id = localStorage.getItem(DEVICE) || db.newId();
  localStorage.setItem(DEVICE, id);
  return { id, isPhone };
}
const isFromHere = (run) => !run.device || run.device.id === thisDevice().id;
// The name of that device, empty when it is this one.
export const whereDone = (run) => (isFromHere(run) ? '' : run.device.isPhone === isPhone ? 'máy kia' : run.device.isPhone ? 'điện thoại' : 'máy tính');

// whole: a question that is in no exam any more, so the set has to keep it itself.
const toSave = ({ items, ...run }) => ({ ...run, device: thisDevice(), items: items.map(({ question, whole, ...item }) => ({ ...item, part: question.part, question: whole ? question : question.id })) });

// The set with its questions as they are in the exams by now. packs: Map of id to exam, with every exam it needs. Null when nothing is left of it.
export function withQuestions(run, packs) {
  const found = run.items.map(({ subject: own = run.subject, ...i }) => {
    if (typeof i.question !== 'string') return { item: { ...i, whole: true }, subject: own };
    const pack = packs.get(i.packId);
    const question = pack.questions.find((q) => q.id === i.question);
    // Another kind of question by now: the answer does not fit it any more.
    return question && { item: { ...i, question, ...(i.part && i.part !== question.part && { answer: null, checked: false }) }, subject: pack.subject };
  });
  // An exam can have moved to another subject. A set of that exam alone moves with it. In a mixed one its questions stay when they are answered, and count under their own subject.
  const subjects = new Set(found.filter(Boolean).map((f) => f.subject));
  const subject = subjects.size === 1 ? [...subjects][0] : run.subject;
  const stays = (f) => !!f && (f.subject === subject || !isUntouched(f.item));
  const items = found.filter(stays).map((f) => (f.subject === subject ? f.item : { ...f.item, subject: f.subject }));
  if (!items.length) return null;
  const questions = items.map((i) => i.question);
  return { ...run, subject, items, pos: Math.min(found.slice(0, run.pos).filter(stays).length, items.length - 1),
    ...(run.kind === 'exam' && { full: isFullExam(subject, questions), standard: minutesFor(subject, questions) }) };
}

const keyIn = (i) => `${i.packId}/${typeof i.question === 'string' ? i.question : i.question.id}`;

// Two versions of one set, worked on apart. For every question the later answer counts, a question taken out on one side is out, and the clock has as little left as the lower one.
// Changes run, and gives whether the question on screen is another one or has another answer now.
export function catchUp(run, other) {
  const theirs = new Map(other.items.map((i) => [keyIn(i), i]));
  const shown = run.items[run.pos];
  let isChanged = false;
  for (const mine of run.items) {
    const its = theirs.get(keyIn(mine));
    if (!its) continue;
    mine.ms = Math.max(mine.ms || 0, its.ms || 0);
    if ((its.at || 0) <= (mine.at || 0)) continue;
    Object.assign(mine, { answer: its.answer, unsure: its.unsure, checked: its.checked, at: its.at });
    isChanged ||= mine === shown;
  }
  const left = run.items.filter((i) => theirs.has(keyIn(i)));
  if (left.length && left.length < run.items.length) {
    run.pos = Math.min(run.items.slice(0, run.pos).filter((i) => left.includes(i)).length, left.length - 1);
    run.items = left;
    isChanged ||= run.items[run.pos] !== shown;
  }
  if (run.minutes) run.left = Math.min(run.left ?? Infinity, other.left ?? Infinity);
  return isChanged;
}

// The same for two saved versions, { value, at }: gives the value that both devices go on with. The user is where the later one was left.
export function joinRuns(mine, theirs) {
  const value = { ...mine.value };
  catchUp(value, theirs.value);
  const later = theirs.at > mine.at ? theirs.value : mine.value;
  return { ...value, device: later.device, pos: Math.min(later.pos, value.items.length - 1) };
}

// Before version 38 there was only one such set, saved with all of its questions.
async function takeOldRun() {
  const old = await db.get('settings', 'run');
  if (!old) return;
  const run = old.value;
  if (!Array.isArray(run?.items)) { await db.remove('settings', 'run'); return; }
  openClock(run);
  await db.commit({ put: { settings: [{ id: placeOf(run.id), value: { ...await asSaved(run), device: thisDevice() }, at: old.at || Date.now() }] }, remove: { settings: ['run'] } });
}
// The same for one that comes from a file: whatever this device has in an exam is not kept twice. packs: exams that are about to be saved.
export async function asSaved(run, packs = new Map()) {
  const items = [];
  for (const i of run.items) {
    if (typeof i.question === 'string') { items.push(i); continue; }
    if (!packs.has(i.packId)) packs.set(i.packId, await db.get('packs', i.packId));
    const whole = !packs.get(i.packId)?.questions.some((q) => q.id === i.question.id);
    items.push({ ...i, part: i.question.part, question: whole ? i.question : i.question.id });
  }
  return { ...run, items };
}

let ready = null;
// As they are saved: { id, value, at }
export async function openRecords() {
  await (ready ||= takeOldRun().catch((e) => { ready = null; console.warn('The set of an older version was not read:', e); }));
  return db.startingWith('settings', PLACE);
}
// The one worked on last comes first. at: when that was. Their questions are ids.
export const openRuns = async () => (await openRecords()).map(({ value, at }) => ({ ...value, at })).sort((a, b) => b.at - a.at);
export const savedRun = async (id) => (await db.get('settings', placeOf(id)))?.value ?? null;

const readAt = new WeakMap();      // a set on screen -> the time of the version it was read from or saved as

// A set with its questions, ready to go on with. Without an id the one worked on last. isAbsent: this device does not have all of its exams.
export async function openRun(id) {
  const records = await openRecords();
  const record = id ? records.find((r) => r.value.id === id) : records.reduce((a, b) => (a && a.at > b.at ? a : b), null);
  if (!record) return {};
  const ids = [...new Set(record.value.items.filter((i) => typeof i.question === 'string').map((i) => i.packId))];
  const packs = new Map((await Promise.all(ids.map((p) => db.get('packs', p)))).filter(Boolean).map((p) => [p.id, p]));
  if (packs.size < ids.length) return { isAbsent: true };
  const run = withQuestions(record.value, packs);
  if (run) readAt.set(run, record.at); else await dropRun(record.value.id);
  return { run };
}

// What another window or the sync saved since then is brought in first, in one step with the saving, so nothing is lost.
export const saveRun = (run) => db.update('settings', placeOf(run.id), (saved) => {
  if (saved && saved.at !== readAt.get(run)) catchUp(run, saved.value);
  const at = Math.max(Date.now(), (saved?.at || 0) + 1);
  readAt.set(run, at);
  return { id: placeOf(run.id), value: toSave(run), at };
});

export const dropRun = (id) => { forgetClock(id); return db.remove('settings', placeOf(id)); };

// A new set. One that was opened here before and left without an answer gives way to it.
export async function addRun(run) {
  const idle = (await openRuns()).filter((r) => isFromHere(r) && r.items.every(isUntouched));
  await saveRun(run);
  if (idle.length) await db.commit({ remove: { settings: idle.map((r) => placeOf(r.id)) } });
}

// An exam is about to be deleted: a set of its questions alone goes with it, others lose them. Gives the settings to save and to delete.
export async function withoutExam(packId) {
  const out = { put: [], remove: [] };
  for (const { id, value } of await openRecords()) {
    const stays = (i) => i.packId !== packId;
    const items = value.items.filter(stays);
    if (!items.length) out.remove.push(id);
    else if (items.length < value.items.length) out.put.push({ id, value: { ...value, items, pos: Math.min(value.items.slice(0, value.pos).filter(stays).length, items.length - 1) }, at: Date.now() });
  }
  return out;
}

// Some of them changed behind the page: by the sync, or dropped in a list. fn gets their ids. Gives the function that ends this.
const EVENT = 'open-runs';
export const tellOpenRuns = (ids) => dispatchEvent(new CustomEvent(EVENT, { detail: ids }));
export function followOpenRuns(fn) {
  const hear = ({ detail }) => fn(detail);
  addEventListener(EVENT, hear);
  return () => removeEventListener(EVENT, hear);
}
