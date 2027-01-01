// Remembers where the user was in each tab. Screens stay in memory with everything typed, opened and scrolled to, so changing tabs loses nothing.
import * as db from './db.js';
import { localDate } from './dates.js';
import { isOpenRun } from './open-runs.js';

// Screens that hold unfinished work. They stay until the work is saved or canceled; lists are only kept while the data is the same.
const WORK = ['them-loi', 'on-lai', 'nhap-de', 'cham-bai', 'diem-giay', 'chon-cau'];
const MOST = 8;

const kept = new Map();       // address -> place
const lastOf = new Map();     // tab -> address
let writes = 0;
// Only one exam and one new wrong question are added at a time, whatever else the link names.
const keyOf = (hash) => (!/[?&](id|bai)=/.test(hash) && /^#\/(nhap-de|them-loi)(?=\?|$)/.exec(hash)?.[0]) || hash;

export const dataChanged = () => { writes += 1; };
db.onWrite((store, ids) => {
  if (store === 'settings' && ids.every(isOpenRun)) return;     // an exam in progress is saved all the time
  dataChanged();
  // A form for something that was changed elsewhere would bring the old version back.
  for (const place of [...kept.values()]) if (['id', 'bai'].some((name) => ids.includes(place.params.get(name)))) drop(place);
});

function drop(place) {
  if (kept.get(keyOf(place.hash)) === place) kept.delete(keyOf(place.hash));
  place.stop?.();
}

// The work on this screen is saved or canceled. A screen that finishes while another one is shown does not pull the user away from it.
export function leaveTo(root, hash) {
  root.dataset.done = hash;
  if (root.isConnected) location.hash = hash;
}

export const newPlace = ({ hash, path, tab, params }) => ({ hash, path, tab, params, day: localDate(), writes });

export function leavePlace(place, nextTab) {
  const { hash, path, tab, screen } = place;
  place.top = scrollY;
  const isDone = 'done' in screen.dataset;
  if (path === 'lam') dataChanged();       // lists say how far it is
  if (tab !== nextTab && tab) lastOf.set(tab, isDone ? screen.dataset.done : hash);
  // The home page is always drawn anew, and an exam in progress is saved by itself.
  if (isDone || !tab || path === 'lam' || (tab === nextTab && !WORK.includes(path))) { place.stop?.(); return; }
  if (kept.has(keyOf(hash))) drop(kept.get(keyOf(hash)));
  kept.set(keyOf(hash), place);
  if (kept.size > MOST) drop(kept.values().next().value);
}

// Returns { place, isSame }: the kept screen of this address, and whether it can be shown as it is or only tells what was open.
export function takePlace(hash) {
  const place = kept.get(keyOf(hash));
  if (!place) return {};
  kept.delete(keyOf(hash));
  place.hash = hash;
  const isForm = WORK.includes(place.path) && place.path !== 'on-lai';
  const isSame = !('done' in place.screen.dataset) && (isForm || (place.day === localDate() && (place.path === 'on-lai' || place.writes === writes)));
  if (!isSame) place.stop?.();
  return 'done' in place.screen.dataset ? {} : { place, isSame };
}

// Where a tap on another tab leads: back to what was open there.
export function addressOf(tab) {
  const hash = lastOf.get(tab);
  return kept.get(keyOf(hash))?.screen.dataset.done || hash;
}

// For a list that was drawn again: opens what was open and goes to the same height.
export async function restore(screen, place) {
  // [row, its words], with a number for rows that read the same
  const rows = (root) => { const seen = new Map(); return [...root.querySelectorAll('details > summary')].map((s) => { const n = (seen.get(s.textContent) || 0) + 1; seen.set(s.textContent, n); return [s.parentElement, `${s.textContent} ${n}`]; }); };
  const open = new Set(rows(place.screen).filter(([row]) => row.open).map(([, words]) => words));
  rows(screen).forEach(([row, words]) => { if (open.has(words)) row.open = true; });
  await new Promise((resolve) => { setTimeout(resolve, 60); });     // opened parts are filled a moment later
  if (screen.isConnected) scrollTo(0, place.top);
}
