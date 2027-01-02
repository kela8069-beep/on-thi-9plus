// The app is saved as a whole with every version and opens from there, also without a network. So every change of the app needs a new number here, or nobody gets it.
// Libraries and fonts are pinned, so the saved copy is used first.
const CACHE = 'on-thi-9plus-41';
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;800&display=swap';
const LIBRARIES = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

const OWN = [
  './', 'style.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  ...['answer-key', 'answer-pad', 'answer-reader', 'app', 'backup', 'begin-exam', 'built-in', 'card', 'chosen', 'clean-text', 'closer-look', 'crop', 'daily', 'dates', 'day-grid', 'day-plan', 'db', 'effects', 'effort', 'effort-view', 'exam-format', 'exam-kind', 'exam-split', 'exam-time', 'file-pages', 'fix-question', 'flags', 'git-hub', 'gone', 'hand-ink', 'hand-letters', 'hand-marks', 'hand-weights', 'history', 'html', 'icons', 'insights', 'keep-going', 'key-columns', 'key-grid', 'key-proof', 'key-rows', 'key-signs', 'key-solutions', 'key-tables', 'level', 'level-biology', 'level-field', 'level-guess', 'level-maths', 'line-chart', 'marked-options', 'metafile', 'move-exam', 'news', 'note-field', 'number-reader', 'off', 'open-box', 'open-runs', 'originals', 'own-db', 'pack', 'page-order', 'paper-files', 'paper-pages', 'paper-parts', 'paper-source', 'paper-work', 'pen-marks', 'photo', 'photo-text', 'pictures', 'places', 'progress', 'publish', 'question', 'question-again', 'question-lines', 'rank', 'reminder', 'repair', 'review-queue', 'run-clock', 'runs', 'same-paper', 'margin-marks', 'hand-numbers', 'schedule', 'scoring', 'share', 'small-charts', 'star', 'start-check', 'stats', 'store', 'subject-guess', 'suggest', 'sync', 'sync-plan', 'table-rows', 'topic-guess', 'unfinished', 'word-file', 'word-math'].map((n) => `js/${n}.js`),
  ...['effort-panel', 'grade', 'history', 'home-charts', 'import', 'mistake-form', 'mistakes', 'news', 'next-exams', 'notes', 'original', 'paper', 'pick', 'plan-panel', 'practice', 'progress', 'progress-charts', 'publish', 'result', 'review', 'run', 'settings', 'store', 'sync', 'today', 'topics'].map((n) => `js/views/${n}.js`),
  'de-tu-soan/toan-01.json', 'de-chung/danh-sach.json', 'kho-de/danh-sach.json',
  ...['toan', 'ly', 'hoa', 'sinh'].map((n) => `cau-kho/${n}.json`),
  ...['toan', 'ly', 'hoa', 'sinh'].map((n) => `mau/${n}.json`),
];
const EXTRA = [
  PDFJS + 'pdf.min.mjs', PDFJS + 'pdf.worker.min.mjs',
  FONT_CSS, KATEX + 'katex.min.css', KATEX + 'katex.min.js', KATEX + 'contrib/mhchem.min.js',
  ...['Main-Regular', 'Main-Bold', 'Main-Italic', 'Math-Italic', 'AMS-Regular', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular'].map((n) => `${KATEX}fonts/KaTeX_${n}.woff2`),
];

// Lists change between versions. Everything else of the app belongs together: a mix of old and new files does not start.
const APP = new Set(OWN.filter((url) => !url.endsWith('.json')).map((url) => new URL(url, location.href).pathname));

// How long a page waits for the server, in ms. A phone can show a signal and still get no answer, for example when its data is used up.
const PATIENCE = { version: 1500, list: 4000, silentList: 1000, file: 8000 };
const after = (ms, value) => new Promise((done) => { setTimeout(done, ms, value); });

const SAVED_AT = new URL('/__saved', location.origin).href;
async function saveOwn(cache) {
  await cache.addAll(OWN.map((url) => new Request(url, { cache: 'no-cache' })));
}
// Right after an update the server can still hand out an old file here and there. So they are all fetched once more when the app is opened some time later.
async function saveAgain() {
  const cache = await caches.open(CACHE);
  const at = Number(await (await cache.match(SAVED_AT))?.text());
  if (!at || Date.now() - at < 15 * 60000) return;
  await saveOwn(cache);
  await cache.delete(SAVED_AT);
}

async function install() {
  const cache = await caches.open(CACHE);
  await saveOwn(cache);
  await cache.put(SAVED_AT, new Response(String(Date.now())));
  await Promise.allSettled(EXTRA.map((url) => cache.add(url)));
  // The font stylesheet names the files this browser needs.
  const css = await (await cache.match(FONT_CSS))?.text() || '';
  await Promise.allSettled([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => cache.add(m[1])));
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(install()); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('on-thi-9plus-') && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

async function keep(request, asking) {
  const response = await asking;
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

// 'same': the server has this version too. 'newer': it has a later one. 'silent': no answer in time, or an old one.
// It is asked once for every page that is opened, so that all files of the page come from the same place.
let version = null;
let silentUntil = 0;
const numberOf = (name) => Number(name.split('-').pop());
function askVersion() {
  if (Date.now() < silentUntil) return Promise.resolve('silent');
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return Promise.resolve('newer');     // where the app is written, files change without a new version
  const asking = fetch('sw.js', { cache: 'no-cache' }).then(async (response) => {
    const [, name] = /'(on-thi-9plus-\d+)'/.exec(response.ok ? await response.text() : '') || [];
    return name === CACHE ? 'same' : name && numberOf(name) > numberOf(CACHE) ? 'newer' : 'silent';
  }).catch(() => 'silent');
  return Promise.race([asking, after(PATIENCE.version, 'silent')]);
}
// The connection was lost while a page got the files of a later version. It goes on with the saved ones, and so does the next page: when this one does not start, start-check.js opens it again.
function giveUp() {
  silentUntil = Date.now() + 60000;
  version = Promise.resolve('silent');
}

// A file of this site: what the server has, or the saved one when it does not answer in time.
async function ownFile(request, { origin, pathname }) {
  const isApp = APP.has(pathname);
  const url = origin + pathname;       // looking for it with ignoreSearch takes a hundred times as long
  const cache = await caches.open(CACHE);
  const saved = await cache.match(url) || (request.mode === 'navigate' ? await cache.match('./') : null);
  const said = isApp && await (version ||= askVersion());
  const isAgain = request.cache === 'reload';        // see start-check.js: the app did not start with the files it got
  if (isApp && saved && (said === 'silent' || (said === 'same' && !isAgain))) return saved;
  const answer = fetch(request.url, { cache: 'no-cache' });
  const asking = !isApp || said === 'same' ? keep(url, answer) : answer;
  const patience = isApp ? PATIENCE.file : await version === 'silent' ? PATIENCE.silentList : PATIENCE.list;
  const response = await Promise.race([asking.catch(() => null), after(patience, null)]);
  if (response?.ok) return response;
  if (said === 'newer') giveUp();
  return saved || asking;
}

// Android: files sent here with the Share button of another app. The import page picks them up.
const SHARED = '/__nhan/';
async function keepShared(request) {
  const cache = await caches.open(CACHE);
  const files = (await request.formData()).getAll('files').filter((f) => f instanceof File && f.size);
  await Promise.all(files.map((f, i) => cache.put(new URL(`${SHARED}${Date.now()}-${i}`, location.origin), new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) } }))));
  return Response.redirect(new URL('./#/nhap-de?nhan=1', registration.scope), 303);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/nhan-de')) { e.respondWith(keepShared(request)); return; }
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (/\/kho-de\/(?!danh-sach)/.test(url.pathname)) return;      // saved with the exams, a second copy here only takes up space
  if (LIBRARIES.includes(url.origin)) {
    e.respondWith(caches.match(request).then((hit) => hit || keep(request, fetch(request))));
  } else if (url.origin === location.origin && !url.pathname.startsWith('/__')) {
    if (request.mode === 'navigate') {
      version = askVersion();
      e.waitUntil(version.then((said) => said === 'same' && saveAgain()).catch((error) => console.warn('The saved files were not checked:', error.message)));
    }
    e.respondWith(ownFile(request, url));
  }
});
