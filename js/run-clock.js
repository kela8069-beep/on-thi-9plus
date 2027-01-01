// The time of a set of questions. It runs only while the set is on screen: leaving the app, the page or the set stops it.
const KEY = 'runClock';
const ASLEEP = 5000;     // no tick for so long: the device slept or the page was frozen, so that time is not counted

// The rest is written down at every tick, in a place that is saved at once: a phone may close the app without a word.
const note = (run) => { try { localStorage.setItem(KEY, `${run.id} ${Math.round(run.left)}`); } catch { /* the run itself keeps it too */ } };
const noted = () => { try { const [id, left] = (localStorage.getItem(KEY) || '').split(' '); return { id, left: Number(left) }; } catch { return {}; } };
export const forgetClock = (runId) => { if (noted().id === runId) localStorage.removeItem(KEY); };

// Sets run.left, in ms. Runs of older versions had an end time instead.
export function openClock(run, now = Date.now()) {
  if (!run.minutes) return;
  run.left ??= run.endsAt ? run.endsAt - now : run.minutes * 60000;
  delete run.endsAt;
  const { id, left } = noted();
  if (id === run.id && left < run.left) run.left = left;
}

// count(ms) gets the time that passed since the last tick.
export function stopwatch(count, now = Date.now) {
  let last = null;
  const tick = () => {
    if (last === null) return;
    const at = now();
    const passed = at - last;
    last = at;
    if (passed > 0 && passed < ASLEEP) count(passed);
  };
  return { tick, get isOn() { return last !== null; }, start() { last ??= now(); }, stop() { tick(); last = null; } };
}

// For a run with a time limit and one without.
export function countOn(run, ms) {
  const item = run.items[run.pos];
  const used = run.minutes ? Math.min(ms, Math.max(0, run.left)) : ms;
  if (!item.checked) item.ms = (item.ms || 0) + used;
  if (!run.minutes) return;
  run.left -= used;
  note(run);
}

// How long the user worked on it, in ms.
export const timeTaken = (run) => (run.minutes ? run.minutes * 60000 - Math.max(0, run.left ?? 0) : run.items.reduce((sum, i) => sum + (i.ms || 0), 0));
