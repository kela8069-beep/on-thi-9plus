// New exam papers from other sites: titles and links only. The app reads each site's own public listing.
import * as db from './db.js';
import { chosenIds, isChosen } from './chosen.js';
import { addDays, localDate } from './dates.js';
import { kindOf } from './exam-kind.js';
import { DEFAULT_PLACES, joinCopies } from './paper-source.js';

const FRESH_MS = 3 * 3600000;
const KEEP_DAYS = 120;
const LIMIT = 40;       // per subject
const FEW = 20;         // a subject with fewer exams this year also shows those of the year before
const OLDER_DAYS = 400;

const wordpress = (host, query, type = 'posts') => ({ host, kind: 'wordpress', url: `https://${host}/wp-json/wp/v2/${type}?per_page=40&_fields=date,title,link&${new URLSearchParams(query)}` });
const blogger = (host, label) => ({ host, kind: 'blogger', url: `https://${host}/feeds/posts/summary/-/${encodeURIComponent(label)}?alt=json-in-script&max-results=40&callback=got` });

// Category numbers of toanmath.com: term tests of grade 12, then mock exams and surveys. Of tailieuonthi.edu.vn: grade 12, national mock exams and surveys of each subject.
// Of dethi247.com: the four term tests of grade 12, then national mock exams. huongnghiep.hocmai.vn: its exam papers, by subject.
const dethi247 = (categories) => wordpress('dethi247.com', { categories });
const hocmai = (mon) => wordpress('huongnghiep.hocmai.vn', { mon, loai_tai_lieu: '2023' }, 'tai_lieu');
const LISTINGS = {
  toan: [wordpress('toanmath.com', { categories: '56,272,279,37' }), wordpress('toanmath.com', { categories: '23,20' }), wordpress('tailieuonthi.edu.vn', { categories: '3,51,140' }), blogger('www.mathvn.com', 'Toán 12'), blogger('de.math.vn', 'Môn Toán'), dethi247('126,127,128,129,7'), hocmai('1318')],
  ly: [blogger('de.math.vn', 'Môn Vật lí'), blogger('de.math.vn', 'Môn Vật lý'), wordpress('tailieuonthi.edu.vn', { categories: '8,128,148' }), dethi247('150,151,152,153,18'), hocmai('1321')],
  hoa: [blogger('de.math.vn', 'Môn Hóa học'), wordpress('tailieuonthi.edu.vn', { categories: '5,130,147' }), dethi247('162,163,164,165,22'), hocmai('1322,2018')],
  sinh: [blogger('de.math.vn', 'Môn Sinh học'), wordpress('tailieuonthi.edu.vn', { categories: '7,184' }), dethi247('174,175,176,177,65'), hocmai('1323,2019')],
};

const NAMES = { toan: /toán/, ly: /vật l[íý]/, hoa: /hóa|hoá/, sinh: /sinh học|môn sinh/ };
const OTHER_GRADE = /(toán|l[íý]|hóa|hoá|học|lớp|khối)\s*(1[01]|[1-9])(?!\d)/;
const NOT_A_PAPER = /hsg|học sinh giỏi|đề cương(?!.*đề minh h[ọo]a)|đánh giá năng lực|^[^(]*ma trận|kế hoạch/;
const SCHOOL_TEST = /kiểm tra|học k[ìỳ]|cuối k[ìỳ]|giữa k[ìỳ]|thường xuyên/;
const TRIAL = /tốt nghiệp|tn thpt|thi thử|khảo sát|kscl/;

// "năm 2026" on a first-term test posted in autumn 2026 is the school year that ends in 2027.
const isThisAutumn = (t, year, date) => date >= `${year - 1}-09-01` && ['gk1', 'ck1'].includes(kindOf(t)) && (t.match(/20\d\d/g) || []).every((y) => Number(y) === year - 1) && t.includes(String(year - 1));

// "trial" for a mock of the national exam, "test" for a school test, null for anything else.
// year: the one the school year ends in. date: when it was posted.
export function paperKind(title, subject, year = '', date = '') {
  // "2627" is short for 2026-2027.
  const t = title.normalize('NFC').toLowerCase().replace(/(^|\s)(2\d)(2\d)(?=\s|$)/g, (all, space, a, b) => (Number(b) === Number(a) + 1 ? `${space}20${a}-20${b}` : all));
  if (!(t.includes(String(year)) || (year && isThisAutumn(t, Number(year), date))) || !NAMES[subject].test(t) || OTHER_GRADE.test(t) || NOT_A_PAPER.test(t)) return null;
  if (!/^(đề|bộ|đáp án|thi thử|ngân hàng|\d+ đề)/.test(t)) return null;
  if (SCHOOL_TEST.test(t)) return /12/.test(t.replace(/mã.*$/, '')) ? 'test' : null;
  return TRIAL.test(t) ? 'trial' : null;
}

const plain = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();

async function readWordpress({ url }) {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()).map((p) => ({ title: plain(String(p.title?.rendered)), url: p.link, date: String(p.date).slice(0, 10) }));
}

// Blogger only answers other sites with a script. It runs in a sandboxed frame that cannot reach the app or its data.
function readBlogger({ url }) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    const finish = (settle, value) => { clearTimeout(timer); removeEventListener('message', listen); frame.remove(); settle(value); };
    const listen = (e) => {
      if (e.source !== frame.contentWindow) return;
      if (!Array.isArray(e.data)) { finish(reject, new Error('no listing')); return; }
      finish(resolve, e.data.map((p) => ({ title: String(p?.title).trim(), url: String(p?.url), date: String(p?.date).slice(0, 10) })));
    };
    const timer = setTimeout(() => finish(reject, new Error('timeout')), 20000);
    addEventListener('message', listen);
    frame.srcdoc = `<script>function got(d){parent.postMessage((d.feed.entry||[]).map(function(e){return{title:e.title.$t,date:e.published.$t,url:(e.link.filter(function(l){return l.rel==='alternate'})[0]||{}).href}}),'*')}<\/script><script src="${url.replace(/&/g, '&amp;')}" onerror="parent.postMessage(null,'*')"><\/script>`;
    document.body.append(frame);
  });
}

// Only links to the site that was asked, so a listing cannot send the user elsewhere.
function belongs(url, host) {
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === host; } catch { return false; }
}

const empty = { at: 0, items: [], failed: [] };
export const savedNews = async () => (await db.getSetting('news')) || empty;

export const placeList = async () => (await db.getSetting('closePlaces')) ?? DEFAULT_PLACES;
export const savePlaces = (text) => db.setSetting('closePlaces', text);

const NEW_DAYS = 14;
// Exams found since the user last looked at that subject. The very first listing does not count as new,
// and neither does another copy of an exam that was already listed.
export async function unseenPapers(news) {
  const seen = (await db.getSetting('newsSeen')) || {};
  const since = addDays(localDate(), -NEW_DAYS);
  return joinCopies(news.items.filter((i) => isChosen(i) && !i.older), await placeList())
    .filter((exam) => exam.date >= since && exam.copies.every((i) => i.foundAt > (seen[i.subject] || 0)));
}
export const markSeen = async (subject) => db.setSetting('newsSeen', { ...(await db.getSetting('newsSeen')), [subject]: Date.now() });

const readSite = (site) => (site.kind === 'blogger' ? readBlogger(site) : readWordpress(site));

// Asks the sites' own search, so older exams can be found as well. Nothing is saved.
export async function searchPapers(subject, text) {
  const name = { toan: 'Toán', ly: 'Vật lí', hoa: 'Hóa học', sinh: 'Sinh học' }[subject];
  const query = NAMES[subject].test(text.normalize('NFC').toLowerCase()) ? text : `${text} ${name}`;
  const blog = (host) => ({ host, kind: 'blogger', url: `https://${host}/feeds/posts/summary?${new URLSearchParams({ q: query })}&alt=json-in-script&max-results=40&callback=got` });
  const sites = [wordpress('tailieuonthi.edu.vn', { search: query }), blog('de.math.vn'), wordpress('dethi247.com', { search: query }), wordpress('huongnghiep.hocmai.vn', { search: query, loai_tai_lieu: '2023' }, 'tai_lieu'), ...(subject === 'toan' ? [wordpress('toanmath.com', { search: query }), blog('www.mathvn.com')] : [])];
  const results = await Promise.allSettled(sites.map(readSite));
  const found = new Map();
  results.forEach((result, i) => (result.value || []).forEach(({ title, url, date }) => {
    const kind = paperKind(title, subject);
    if (kind && belongs(url, sites[i].host) && /^\d{4}-\d\d-\d\d$/.test(date)) found.set(url, { subject, kind, title: title.slice(0, 200), url, date, host: sites[i].host });
  }));
  return { items: [...found.values()], failed: [...new Set(sites.filter((_, i) => results[i].status === 'rejected').map((s) => s.host))] };
}

let running = null;
// Reads the listings again when the saved copy is old. One site failing does not lose the others.
export function refreshNews({ force = false } = {}) {
  running ??= load(force).finally(() => { running = null; });
  return running;
}

async function load(force) {
  const old = await savedNews();
  const subjects = chosenIds();
  const read = old.subjects || [];     // a subject chosen since then is read at once, and its first listing is not news either
  const isKnown = (subject) => (read.length ? read.includes(subject) : old.items.some((i) => i.subject === subject));
  if (!navigator.onLine || (!force && Date.now() - old.at < FRESH_MS && subjects.every((s) => read.includes(s)))) return old;
  const year = (await db.getSetting('examDate')).slice(0, 4);
  const jobs = subjects.flatMap((subject) => LISTINGS[subject].map((site) => ({ subject, site })));
  const results = await Promise.allSettled(jobs.map(({ site }) => readSite(site)));
  const found = new Map(old.items.map((i) => [i.url, i]));
  const failed = new Set();
  results.forEach((result, i) => {
    const { subject, site } = jobs[i];
    if (result.status === 'rejected') { failed.add(site.host); return; }
    for (const { title, url, date } of result.value) {
      const now = paperKind(title, subject, year, date);
      const kind = now || paperKind(title, subject, String(year - 1), date);
      if (kind && belongs(url, site.host) && /^\d{4}-\d\d-\d\d$/.test(date)) found.set(url, { subject, kind, ...(!now && { older: true }), title: title.slice(0, 200), url, date, host: site.host, foundAt: found.get(url)?.foundAt ?? (found.has(url) || !old.at || !isKnown(subject) ? 0 : Date.now()) });
    }
  });
  const newest = (test, days) => [...found.values()].filter((i) => test(i) && i.date >= addDays(localDate(), -days)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, LIMIT);
  const items = Object.keys(LISTINGS).flatMap((subject) => {
    const now = ['trial', 'test'].flatMap((kind) => newest((i) => i.subject === subject && i.kind === kind && !i.older, KEEP_DAYS));
    return now.length < FEW ? [...now, ...newest((i) => i.subject === subject && i.older, OLDER_DAYS)] : now;
  });
  const allFailed = results.every((r) => r.status === 'rejected');
  const news = { at: allFailed ? old.at : Date.now(), items, failed: [...failed], subjects: allFailed ? read : subjects };
  await db.setSetting('news', news);
  return news;
}
