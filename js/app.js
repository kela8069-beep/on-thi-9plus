import { loadMath, toast, typeset } from './html.js';
import { loadChosen } from './chosen.js';
import { addBuiltIn } from './built-in.js';
import { today } from './views/today.js';
import { practice } from './views/practice.js';
import { runView } from './views/run.js';
import { result } from './views/result.js';
import { mistakes } from './views/mistakes.js';
import { mistakeForm } from './views/mistake-form.js';
import { notesView } from './views/notes.js';
import { review } from './views/review.js';
import { topics } from './views/topics.js';
import { paper } from './views/paper.js';
import { gradeView } from './views/grade.js';
import { importView } from './views/import.js';
import { progress } from './views/progress.js';
import { pickView } from './views/pick.js';
import { historyView } from './views/history.js';
import { newsView } from './views/news.js';
import { storeView } from './views/store.js';
import { publishView } from './views/publish.js';
import { originalView } from './views/original.js';
import { syncDaily } from './daily.js';
import { settings } from './views/settings.js';
import { addressOf, dataChanged, leavePlace, newPlace, restore, takePlace } from './places.js';
import { fixQuestion } from './fix-question.js';
import { setOff } from './off.js';
import { repairExams } from './repair.js';
import { ERRORS, syncView } from './views/sync.js';
import { startSync, watchStatus } from './sync.js';

// path: [screen, tab it belongs to]
const ROUTES = {
  '': [today, ''], luyen: [practice, 'luyen'], lam: [runView, 'luyen'], 'ket-qua': [result, 'luyen'], 'diem-giay': [paper, 'luyen'], 'cham-bai': [gradeView, 'luyen'], 'lich-su': [historyView, 'luyen'], 'file-goc': [originalView, 'luyen'], 'nhap-de': [importView, 'luyen'], 'de-moi': [newsView, 'luyen'], 'kho-de': [storeView, 'luyen'], 'chon-cau': [pickView, 'luyen'],
  'loi-sai': [mistakes, 'loi-sai'], 'them-loi': [mistakeForm, 'loi-sai'], 'on-lai': [review, 'loi-sai'], 'ghi-chu': [notesView, 'loi-sai'],
  'chuyen-de': [topics, 'chuyen-de'], 'tien-bo': [progress, ''], 'cai-dat': [settings, 'cai-dat'], 'dong-bo': [syncView, 'cai-dat'], 'dua-de': [publishView, 'cai-dat'],
};

let current = null;      // the place on screen, null while the next one loads
let tabNow = '';
let turn = 0;
let shownAt = 0;

// keepScroll: the same page once more. keepOpen: with the same rows open, too.
async function show({ keepScroll = false, keepOpen = false } = {}) {
  const mine = ++turn;
  const before = keepOpen && current ? { screen: current.screen, top: scrollY } : null;
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [view, tab] = Object.hasOwn(ROUTES, path) ? ROUTES[path] : ROUTES[''];
  if (keepScroll) current?.stop?.();
  else if (current) leavePlace(current, tab);
  current = null;
  tabNow = tab;

  const { place: old, isSame } = keepScroll ? {} : takePlace(location.hash);
  if (isSame) { put(old, true); scrollTo(0, old.top); return; }

  const screen = document.createElement('div');
  const params = new URLSearchParams(query);
  const place = { ...newPlace({ hash: location.hash, path, tab, params }), screen };
  try {
    await loadChosen();
    place.stop = await view(screen, params, () => { if (current === place) show({ keepScroll: true }); });
  } catch (error) {
    console.error(error);
    screen.innerHTML = '<main class="inner"><div class="blank"><h1>Không mở được trang này</h1><p>Hãy tải lại. Nếu đang ở chế độ ẩn danh, trình duyệt có thể đã chặn việc lưu dữ liệu.</p></div></main>';
  }
  if (mine !== turn) { place.stop?.(); return; }     // another screen was opened meanwhile
  put(place, keepScroll);
  typeset(screen);
  if (old || before) restore(screen, old || before);
  else if (!keepScroll) window.scrollTo(0, 0);
}

function put(place, isQuiet) {
  const { screen, path, tab } = place;
  current = place;
  shownAt = Date.now();
  if (!isQuiet) { screen.className = 'enter'; setTimeout(() => { screen.className = ''; }, 500); }
  document.getElementById('app').replaceChildren(screen);
  document.body.classList.toggle('focus', path === 'lam');
  paintBar();
  document.querySelectorAll('#nav a').forEach((a) => (a.getAttribute('href') === `#/${tab}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}

// The bar of the phone above the page wears the color right under it.
const isWide = matchMedia('(min-width: 760px)');
const isDark = matchMedia('(prefers-color-scheme: dark)');
function paintBar() {
  const name = document.querySelector('#app .cover') && !isWide.matches ? '--hero' : '--bg';
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
[isWide, isDark].forEach((media) => media.addEventListener?.('change', paintBar));

// Another tab opens where the user left it; a second tap goes to its first page.
document.getElementById('nav').addEventListener('click', (e) => {
  const tab = e.target.closest('a')?.getAttribute('href').slice(2);
  if (tab === undefined || tab === tabNow || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const hash = addressOf(tab);
  if (hash) { e.preventDefault(); location.hash = hash; }
});
history.scrollRestoration = 'manual';

// "Hủy" and other links inside a screen: whoever leaves a form that way is done with it.
document.addEventListener('click', (e) => { const link = e.target.closest('#app a[data-cancel]'); if (link) current.screen.dataset.done = link.getAttribute('href'); });

// Every zoomable picture, every question that is reported as wrong, and every one that shall count again, on any screen.
document.addEventListener('click', (e) => {
  e.target.closest('.zoom')?.classList.toggle('big');
  const [wrong, again] = ['[data-fix]', '[data-count]'].map((which) => e.target.closest(which));
  // Not where the answers are changed anyway, and not before a question is answered.
  if (wrong) fixQuestion(wrong.dataset.fix, { withAnswer: !/^#\/nhap-de/.test(location.hash) && !document.querySelector('#show') });
  if (again) setOff(again.dataset.count, false);
});
// A question was left out or counts again: scores and lists change. The other pages take care of it themselves.
addEventListener('off', () => { if (/^#\/(ket-qua|loi-sai)/.test(location.hash)) show({ keepScroll: true, keepOpen: true }); });

addEventListener('hashchange', () => show());
// A phone keeps the app in memory, so the home page is redrawn on coming back: a new day, new papers.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && /^#?\/?$/.test(location.hash) && Date.now() - shownAt > 30 * 60000) show({ keepScroll: true });
});
addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Có lỗi khi lưu dữ liệu. Hãy tải lại trang.', true); });
// After records changed in the background: a page that only lists them is drawn again.
const showLists = () => { if (/^#?\/?(luyen|lich-su|loi-sai|chuyen-de|tien-bo|\?|$)/.test(location.hash)) show({ keepScroll: true }); };
show();
loadMath();
Promise.all([addBuiltIn(), syncDaily()]).then((added) => {
  if (added.some(Boolean)) dataChanged();
  if (added.some(Boolean) && /^#?\/?(luyen|loi-sai|\?|$)/.test(location.hash)) show({ keepScroll: true });
}).catch((e) => console.warn('Built-in exams were not added:', e.message)).then(() => {
  // Problems only the user can solve are said once, not on every try.
  const stopSaying = watchStatus(({ error }) => {
    if (!['token', 'denied', 'missing', 'format', 'full'].includes(error) || /dong-bo/.test(location.hash)) return;
    stopSaying();
    toast(`Đồng bộ đang dừng. ${ERRORS[error]}`, true);
  });
  return startSync(() => { dataChanged(); showLists(); });
}).catch((e) => console.warn('Sync did not start:', e.message)).then(repairExams).then(({ pictures, hasNewLevels }) => {
  if (pictures.length || hasNewLevels) dataChanged();
  if (hasNewLevels) showLists();
  if (!pictures.length) return;
  const count = pictures.reduce((sum, r) => sum + r.count, 0);
  toast(`Đã thay ảnh ${count} câu bị cắt thiếu trong ${pictures.length > 1 ? `${pictures.length} đề lấy từ Kho đề` : `đề ${pictures[0].title}`}.`);
}).catch((e) => console.warn('The exams were not compared with the store:', e.message));

navigator.storage?.persist?.();     // asks the browser not to clear the data when space runs low
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline mode is off:', e.message));
