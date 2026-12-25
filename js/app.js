import { loadMath, toast, typeset } from './html.js';
import { loadChosen } from './chosen.js';
import { addBuiltIn } from './built-in.js';
import { today } from './views/today.js';
import { practice } from './views/practice.js';
import { runView } from './views/run.js';
import { result } from './views/result.js';
import { mistakes } from './views/mistakes.js';
import { mistakeForm } from './views/mistake-form.js';
import { review } from './views/review.js';
import { topics } from './views/topics.js';
import { paper } from './views/paper.js';
import { gradeView } from './views/grade.js';
import { importView } from './views/import.js';
import { progress } from './views/progress.js';
import { pickView } from './views/pick.js';
import { newsView } from './views/news.js';
import { storeView } from './views/store.js';
import { syncDaily } from './daily.js';
import { settings } from './views/settings.js';
import { ERRORS, syncView } from './views/sync.js';
import { startSync, watchStatus } from './sync.js';

// path: [screen, tab it belongs to]
const ROUTES = {
  '': [today, ''], luyen: [practice, 'luyen'], lam: [runView, 'luyen'], 'ket-qua': [result, 'luyen'], 'diem-giay': [paper, 'luyen'], 'cham-bai': [gradeView, 'luyen'], 'nhap-de': [importView, 'luyen'], 'de-moi': [newsView, 'luyen'], 'kho-de': [storeView, 'luyen'], 'chon-cau': [pickView, 'luyen'],
  'loi-sai': [mistakes, 'loi-sai'], 'them-loi': [mistakeForm, 'loi-sai'], 'on-lai': [review, 'loi-sai'],
  'chuyen-de': [topics, 'chuyen-de'], 'tien-bo': [progress, ''], 'cai-dat': [settings, 'cai-dat'], 'dong-bo': [syncView, 'cai-dat'],
};

let cleanup;
let turn = 0;
let shownAt = 0;

async function show({ keepScroll = false } = {}) {
  const mine = ++turn;
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [view, tab] = Object.hasOwn(ROUTES, path) ? ROUTES[path] : ROUTES[''];
  cleanup?.();
  cleanup = undefined;

  const screen = document.createElement('div');
  let stop;
  try {
    await loadChosen();
    stop = await view(screen, new URLSearchParams(query), () => show({ keepScroll: true }));
  } catch (error) {
    console.error(error);
    screen.innerHTML = '<main class="inner"><div class="blank"><h1>Không mở được trang này</h1><p>Hãy tải lại. Nếu đang ở chế độ ẩn danh, trình duyệt có thể đã chặn việc lưu dữ liệu.</p></div></main>';
  }
  if (mine !== turn) { stop?.(); return; }     // another screen was opened meanwhile
  cleanup = stop;
  shownAt = Date.now();
  if (!keepScroll) { screen.className = 'enter'; setTimeout(() => { screen.className = ''; }, 500); }
  document.getElementById('app').replaceChildren(screen);
  document.body.classList.toggle('focus', path === 'lam');
  document.querySelectorAll('#nav a').forEach((a) => (a.getAttribute('href') === `#/${tab}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  typeset(screen);
  if (!keepScroll) window.scrollTo(0, 0);
}

// Every zoomable picture, on any screen.
document.addEventListener('click', (e) => e.target.closest('.zoom')?.classList.toggle('big'));

addEventListener('hashchange', () => show());
// A phone keeps the app in memory, so the home page is redrawn on coming back: a new day, new papers.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && /^#?\/?$/.test(location.hash) && Date.now() - shownAt > 30 * 60000) show({ keepScroll: true });
});
addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Có lỗi khi lưu dữ liệu. Hãy tải lại trang.', true); });
show();
loadMath();
Promise.all([addBuiltIn(), syncDaily()]).then((added) => {
  if (added.some(Boolean) && /^#?\/?(luyen|loi-sai|\?|$)/.test(location.hash)) show({ keepScroll: true });
}).catch((e) => console.warn('Built-in exams were not added:', e.message)).then(() => {
  // Problems only the user can solve are said once, not on every try.
  const stopSaying = watchStatus(({ error }) => {
    if (!['token', 'denied', 'missing', 'format', 'full'].includes(error) || /dong-bo/.test(location.hash)) return;
    stopSaying();
    toast(`Đồng bộ đang dừng. ${ERRORS[error]}`, true);
  });
  return startSync(() => { if (/^#?\/?(luyen|loi-sai|chuyen-de|tien-bo|\?|$)/.test(location.hash)) show({ keepScroll: true }); });
}).catch((e) => console.warn('Sync did not start:', e.message));

navigator.storage?.persist?.();     // asks the browser not to clear the data when space runs low
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline mode is off:', e.message));
