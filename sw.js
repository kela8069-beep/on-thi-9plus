// Own files: newest first, saved copy when offline. Libraries and fonts are pinned, so the saved copy is used first.
const CACHE = 'on-thi-9plus-37';
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;800&display=swap';
const LIBRARIES = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

const OWN = [
  './', 'style.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  ...['answer-key', 'answer-pad', 'answer-reader', 'app', 'backup', 'built-in', 'card', 'chosen', 'clean-text', 'closer-look', 'crop', 'daily', 'dates', 'day-grid', 'db', 'effects', 'exam-format', 'exam-kind', 'exam-split', 'exam-time', 'fix-question', 'flags', 'git-hub', 'hand-letters', 'hand-marks', 'hand-weights', 'history', 'html', 'icons', 'keep-going', 'key-grid', 'key-proof', 'key-signs', 'key-solutions', 'key-tables', 'level', 'level-field', 'level-guess', 'line-chart', 'marked-options', 'metafile', 'move-exam', 'news', 'note-field', 'number-reader', 'off', 'originals', 'own-db', 'pack', 'page-order', 'paper-files', 'paper-pages', 'paper-parts', 'paper-source', 'paper-work', 'pen-marks', 'photo', 'photo-text', 'pictures', 'places', 'progress', 'publish', 'question', 'question-again', 'question-lines', 'rank', 'reminder', 'repair', 'review-queue', 'run-clock', 'runs', 'same-paper', 'margin-marks', 'hand-numbers', 'schedule', 'scoring', 'share', 'small-charts', 'star', 'start-check', 'stats', 'store', 'subject-guess', 'suggest', 'sync', 'sync-plan', 'table-rows', 'topic-guess', 'unfinished', 'word-file', 'word-math'].map((n) => `js/${n}.js`),
  ...['grade', 'history', 'import', 'mistake-form', 'mistakes', 'news', 'next-exams', 'notes', 'paper', 'pick', 'practice', 'progress', 'publish', 'result', 'review', 'run', 'settings', 'store', 'sync', 'today', 'topics'].map((n) => `js/views/${n}.js`),
  'de-tu-soan/toan-01.json', 'de-chung/danh-sach.json', 'kho-de/danh-sach.json',
  ...['toan', 'ly', 'hoa', 'sinh'].map((n) => `cau-kho/${n}.json`),
  ...['toan', 'ly', 'hoa', 'sinh'].map((n) => `mau/${n}.json`),
];
const EXTRA = [
  PDFJS + 'pdf.min.mjs', PDFJS + 'pdf.worker.min.mjs',
  FONT_CSS, KATEX + 'katex.min.css', KATEX + 'katex.min.js', KATEX + 'contrib/mhchem.min.js',
  ...['Main-Regular', 'Main-Bold', 'Main-Italic', 'Math-Italic', 'AMS-Regular', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular'].map((n) => `${KATEX}fonts/KaTeX_${n}.woff2`),
];

async function install() {
  const cache = await caches.open(CACHE);
  await cache.addAll(OWN.map((url) => new Request(url, { cache: 'no-cache' })));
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

// Own files are always checked with the server: a mix of old and new files does not start.
async function fetchAndSave(request, isOwn) {
  const response = await (isOwn ? fetch(request.url, { cache: 'no-cache' }) : fetch(request));
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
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
    e.respondWith(caches.match(request).then((hit) => hit || fetchAndSave(request)));
  } else if (url.origin === location.origin && !url.pathname.startsWith('/__')) {
    e.respondWith(fetchAndSave(request, true).catch(async () => (await caches.match(request, { ignoreSearch: true })) || (request.mode === 'navigate' ? caches.match('./') : Response.error())));
  }
});
