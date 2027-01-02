// The effort score: what a day of work was worth, from 0 to 1000. One half is for how many questions were done, the other for which ones.
// A figure of its own beside the number of questions. It has nothing to do with the marks of the exams.
import { addDays } from './dates.js';
import { keyOf, ownLevel } from './level.js';
import { PAPER_WORK, isSkipped } from './progress.js';
import { OFTEN } from './rank.js';
import { RECENT_DAYS, real } from './stats.js';

export const TOP = 1000;
export const HALF = TOP / 2;

// What one question brings. amount: it was really tried. The rest is for its quality. strong: hard, often missed or new, each as good as the others, with extra on top for two of these at once or 9+.
// A whole exam comes to about 350, so 1000 is a very full day.
export const POINTS = { amount: 6, easy: 2, usual: 4, strong: 12, extra: 3 };
const HARD = 3;               // from this level on, see LEVELS
const WHEN_MISSED = 0.5;      // a wrong answer teaches something too
const NEW = { days: 30, tries: 3 };      // a type is new until it was tried this often in these days
// Doing what is known already over and over is worth less and less: after this many right answers in a row to questions of the same type, and to the same question.
const KNOWN = [1, 1, 1, 1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.2, 0.1];
const KNOWN_DAYS = 14;
const AGAIN = [1, 0.6, 0.3];
const HASTE = { ms: 3000, share: 0.08 };      // a wrong answer given faster than this was not tried

export const GRADES = [[800, 'Xuất sắc'], [600, 'Rất tốt'], [400, 'Tốt'], [200, 'Khá'], [0, 'Khởi động']];
export const gradeOf = (score) => GRADES.find(([from]) => score >= from)[1];

export const SIGNS = { back: 'Câu từng sai', weak: 'Dạng hay sai', hard: 'Câu khó', fresh: 'Dạng mới', again: 'Làm lại câu đã đúng', known: 'Dạng đã quen', haste: 'Trả lời quá nhanh' };
const STRONG = ['back', 'weak', 'hard', 'fresh'];

const at = (list, i) => list[Math.min(i, list.length - 1)];
const topicId = (t) => (t.topic && t.topic !== 'khac' ? `${t.subject} ${t.topic}` : null);

// One question as it counts here. share: how much of it was right, null while it has no answer to check with.
export const tryOf = ({ key, subject, topic, part, level, on, share, ms, expectedMs, isSkipped: skipped = false, isOut = false }, { stars, levels }) => ({
  key, subject, topic, part, on, share, isSkipped: skipped, isOut, level: levels[key] || level || null, isStarred: stars.has(key),
  isMissed: share !== null && share < 1, isHasty: share !== null && share < 1 && !!ms && ms < Math.min(HASTE.ms, (expectedMs || Infinity) * HASTE.share),
});

// Goes through the work from the oldest to the newest and tells what each question was worth at that time.
function newMeter() {
  const types = new Map();        // topic and kind of question -> the tries, the oldest first
  const topics = new Map();
  const questions = new Map();    // key -> { run: times right in a row, isMissed, on }
  let day = null;
  let since = {};
  let often = new Map();          // for this day

  function turnTo(on) {
    if (on === day) return;
    day = on;
    often = new Map();
    since = { recent: addDays(on, -RECENT_DAYS), fresh: addDays(on, -NEW.days), known: addDays(on, -KNOWN_DAYS) };
  }
  // As it stood when the day began, so the first questions of a day do not change what the next ones are worth.
  function isOften(groups, id) {
    if (!id) return false;
    if (!often.has(id)) {
      const past = (groups.get(id) || []).filter((t) => t.on < day && t.on >= since.recent);
      const missed = past.filter((t) => t.isMissed).length;
      often.set(id, past.length >= OFTEN.count && missed >= OFTEN.missed && missed / past.length >= OFTEN.share);
    }
    return often.get(id);
  }
  // Right answers in a row, to questions at least as hard as this one.
  function rowOf(tries, level) {
    let n = 0;
    for (let i = tries.length - 1; i >= 0 && tries[i].on >= since.known; i -= 1) {
      const t = tries[i];
      if (t.share === null) continue;
      if (t.isMissed) { if ((t.level || 2) <= level) break; } else if ((t.level || 2) >= level) n += 1;
    }
    return n;
  }

  function weigh(t, topic, type) {
    const own = questions.get(t.key);
    const isBack = !!own?.isMissed;
    const tries = types.get(type) || [];
    const row = type ? at(KNOWN, rowOf(tries, t.level || 2)) : 1;
    const repeat = own && !isBack && own.on >= since.fresh ? at(AGAIN, own.run) : 1;
    const factor = isBack ? 1 : Math.min(row, repeat);
    const signs = [
      isBack && 'back', !isBack && (isOften(types, type) || isOften(topics, topic)) && 'weak', ((t.level || 0) >= HARD || t.isStarred) && 'hard',
      !!type && !own && tries.filter((x) => !x.isSkipped && x.on < t.on && x.on >= since.fresh).length < NEW.tries && 'fresh',
    ].filter(Boolean);
    const full = signs.length ? POINTS.strong + (signs.length > 1 || t.level === 4 ? POINTS.extra : 0) : t.level === 1 ? POINTS.easy : POINTS.usual;
    if (factor < 1) signs.push(repeat <= row ? 'again' : 'known');
    if (t.isHasty) return { amount: 0, value: 0, signs: ['haste'] };
    return { amount: Math.round(POINTS.amount * (1 + factor) / 2), value: t.isOut ? 0 : Math.round(full * factor * (WHEN_MISSED + (1 - WHEN_MISSED) * (t.share ?? 0))), signs };
  }

  // Gives { amount, value, signs }, or null for a question that was left empty. undo takes it back.
  function add(t) {
    turnTo(t.on);
    const topic = topicId(t);
    const type = topic && `${topic} ${t.part}`;
    const points = t.isSkipped ? null : weigh(t, topic, type);
    const own = questions.get(t.key);
    const lists = [[topics, topic], [types, type]].filter(([, id]) => id).map(([groups, id]) => { if (!groups.has(id)) groups.set(id, []); return groups.get(id); });
    lists.forEach((list) => list.push(t));
    if (t.key && t.share !== null && !t.isOut) questions.set(t.key, { run: t.isMissed ? 0 : (own?.run || 0) + 1, isMissed: t.isMissed, on: t.on });
    const undo = () => { lists.forEach((list) => list.pop()); if (own) questions.set(t.key, own); else questions.delete(t.key); };
    return { points, undo };
  }
  return { add };
}

export const sumPoints = (list) => list.reduce((sum, p) => (p ? { amount: sum.amount + p.amount, value: sum.value + p.value } : sum), { amount: 0, value: 0 });
export const pointsIn = (p) => p.amount + p.value;

// attempts: as they count, see countedWork. cards: with the reviews of deleted questions, see getGone. stars: a set of keys.
// days: Map of day to { on, amount, value, score, count, strong, known }, where amount and value are at most 500 each. ofWork(id): the points of each answer of one set.
// preview(list): the points of some more tries on top of all this, nothing is kept.
export function effortOf({ attempts, cards, stars = new Set(), levels = {} }) {
  const meter = newMeter();
  const about = { stars, levels };
  const work = [];       // [day, time, tries or the questions of a paper exam, id]
  for (const a of real(attempts)) {
    const from = (x, more) => tryOf({ ...x, key: x.cardId || (x.packId ? keyOf(x.packId, x.questionId) : null), subject: x.subject || a.subject, on: a.on, isSkipped: isSkipped(x), ...more }, about);
    work.push({ on: a.on, at: a.finishedAt, id: a.id, paper: a.kind === 'paper' && !a.answers.length ? PAPER_WORK : 0,
      tries: [...a.answers.map((x) => from(x, { share: x.max ? x.points / x.max : 0 })), ...(a.waiting || []).map((x) => from(x, { share: null })), ...(a.out || []).map((x) => from(x, { share: null, isOut: true }))] });
  }
  for (const c of cards) {
    if (c.sample) continue;
    const q = c.question || c;
    const level = c.level || (c.question ? ownLevel(c.question) : null);
    // Older reviews have no time of their own and stand at the end of their day.
    for (const h of c.history || []) if (!h.inRun) work.push({ on: h.on, at: h.at || Infinity, paper: 0, tries: [tryOf({ key: c.id, subject: c.subject, topic: c.topic, part: q.part, level, on: h.on, share: h.correct ? 1 : 0 }, about)] });
  }
  work.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : a.at === b.at ? 0 : a.at - b.at));

  const days = new Map();
  const sets = new Map();
  for (const w of work) {
    const points = w.tries.map((t) => meter.add(t).points);
    if (w.id) sets.set(w.id, points);
    const d = days.get(w.on) || { on: w.on, amount: 0, value: 0, count: 0, strong: 0, known: 0 };
    for (const p of points) {
      if (!p) continue;
      d.amount += p.amount;
      d.value += p.value;
      d.count += 1;
      if (p.signs.some((s) => STRONG.includes(s))) d.strong += 1;
      if (p.signs.includes('known') || p.signs.includes('again')) d.known += 1;
    }
    d.amount += w.paper * POINTS.amount;
    d.value += w.paper * POINTS.usual;
    d.count += w.paper;
    if (d.count) days.set(w.on, d);
  }
  for (const d of days.values()) { d.amount = Math.min(HALF, d.amount); d.value = Math.min(HALF, d.value); d.score = d.amount + d.value; }

  function preview(list) {
    const done = list.map((t) => meter.add(tryOf(t, about)));
    done.reverse().forEach((x) => x.undo());
    return done.reverse().map((x) => x.points);
  }
  return { days, ofWork: (id) => sets.get(id) || [], preview };
}

export const EASY_WORK = 0.65;      // from this share of the quality in the amount down, most of the work was easy or known already
// The day in a few words. d: an entry of days, or nothing when nothing was done.
export function judge(d) {
  if (!d) return '';
  if (d.count < 8) return 'Mới làm ít câu, làm thêm vài câu nữa là thấy rõ mức hiệu quả.';
  if (d.score >= 900) return 'Đã gần kịch thang 1000. Nghỉ cho lại sức rồi mai học tiếp.';
  const isMany = d.amount >= HALF / 2;
  if (d.value >= d.amount * 1.25) return `${isMany ? 'Làm nhiều và chất lượng cao' : 'Ít mà chất'}: ${d.strong}/${d.count} câu là câu khó, dạng hay sai hoặc dạng mới.`;
  if (d.value <= d.amount * EASY_WORK) return `${d.known * 3 >= d.count ? `${d.known}/${d.count} câu thuộc dạng bạn đã quen.` : isMany ? 'Làm nhiều nhưng ít câu khó.' : 'Phần lớn là câu dễ.'} Thêm câu khó, dạng hay sai hoặc dạng mới thì điểm lên nhanh hơn.`;
  return `Số lượng và chất lượng cân nhau, có ${d.strong}/${d.count} câu khó, hay sai hoặc mới.`;
}
