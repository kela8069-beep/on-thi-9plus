// "File gốc": the file an exam was made from, page by page, with everything in it that the app leaves out, such as theory.
import * as db from '../db.js';
import { openPages, originalPage } from '../file-pages.js';
import { whyNoFile } from '../fix-question.js';
import { download, esc, pageHead, toast } from '../html.js';
import { chip, icon } from '../icons.js';
import { filesOfSet, hasKey, isKept, keepOriginal, keptKey, originalOf } from '../originals.js';
import { DOCS, OLD_WORD, whyNot } from '../paper-files.js';
import { kindOf } from '../paper-pages.js';

const SHARP = 1.6;          // drawn larger than it is shown, so that small print stays clear when the user zooms in
const WIDTHS = [1000, 1700];
const MOST = 4;             // pages that stay drawn beside those on screen: more would fill the memory of a phone

export async function originalView(root, params) {
  const id = params.get('id') || '';
  const from = params.get('ve') || '';
  const [pack, withKey] = await Promise.all([db.get('packs', id), hasKey(id)]);
  const isKey = withKey && params.get('phan') === 'dap-an';
  const back = /^#\//.test(from) ? [from, 'trang trước'] : [`#/luyen${pack ? `?mon=${pack.subject}` : ''}`, 'Luyện đề'];
  const tab = (name, part, isHere) => `<a href="${originalPage(id, from)}${part}"${isHere ? ' aria-current="true"' : ''}>${name}</a>`;
  root.innerHTML = `<main class="inner">${pageHead('File gốc', back)}
    ${pack ? `<p class="hint">${esc(pack.title)}</p>` : ''}
    ${withKey ? `<nav class="tabs" aria-label="File của đề">${tab('File đề', '', !isKey)}${tab('File đáp án', '&phan=dap-an', isKey)}</nav>` : ''}
    <div id="original"></div></main>`;
  const box = root.querySelector('#original');
  let stop = null;
  let isGone = false;

  // The pages of these files. first: the page to begin with.
  async function show(files, first = 1) {
    const isWord = await kindOf(files[0]) === 'word';
    box.innerHTML = `<div class="row file-head"><p>${esc(files.length > 1 ? `${files.length} ảnh` : files[0].name)}</p>${files.length > 1 ? '' : `<button type="button" class="btn quiet small" id="save-file">${icon('save')}Tải về máy</button>`}</div>
      ${isWord ? '<p class="hint">File Word hiện ở đây có thể lệch một chút so với bản gốc. Tải về để mở bằng Word.</p>' : ''}<p class="hint" id="file-state" role="status">Đang mở file…</p><div class="leaves"></div>`;
    box.querySelector('#save-file')?.addEventListener('click', () => download(files[0], files[0].name));
    const say = (text) => { const line = box.querySelector('#file-state'); if (line) line.textContent = text; };
    try {
      const wide = Math.min(box.clientWidth || innerWidth, 1080) * (devicePixelRatio || 1) * SHARP;
      const file = await openPages(files, Math.round(Math.min(WIDTHS[1], Math.max(WIDTHS[0], wide))));
      if (isGone) { file.close(); return; }
      say('');
      stop = leaf(box, file, Math.min(Math.max(1, first), file.count));
    } catch (error) { console.warn('File not opened:', error); say(whyNot(error, `Chưa mở được file này ở đây.${files.length > 1 ? '' : ' Bạn tải về máy rồi mở bằng ứng dụng khác nhé.'}`)); }
  }

  const kept = isKey ? await keptKey(id) : await originalOf(id);
  const files = kept?.files || (!isKey && pack && await filesOfSet(pack));
  // Drawn once the page stands, so that its width is known.
  if (files) setTimeout(() => show(files, isKey ? kept.range.pages?.[0] : kept?.range.from));
  else {
    box.innerHTML = `<div class="blank">${chip('file')}<h3>Chưa có file gốc</h3><p>${await whyNoFile(id, pack)}</p>${pack ? `<p>Bạn có file đó thì chọn một lần, app giữ lại để lần sau mở ngay.</p>
      <div class="row"><label class="btn" for="own-file">Chọn file</label><input class="sr" id="own-file" type="file" multiple accept="${DOCS},image/*"></div>` : ''}</div>`;
    box.querySelector('#own-file')?.addEventListener('change', async (e) => {
      const chosen = [...e.target.files];
      if (!chosen.length) return;
      if ((await Promise.all(chosen.map(kindOf))).includes('old-word')) { toast(OLD_WORD, true); e.target.value = ''; return; }
      await keepOriginal(id, chosen, { isPicked: true });
      if (!await isKept(id)) toast('File này lớn quá nên app không giữ lại được, lần sau bạn chọn lại nhé.');
      if (!isGone) await show(chosen);
    });
  }
  return () => { isGone = true; stop?.(); };
}

// Shows the pages one below the other and draws only those near the screen. Gives the function that ends this.
function leaf(box, file, first) {
  const list = box.querySelector('.leaves');
  list.innerHTML = Array.from({ length: file.count }, (_, i) => `<figure class="leaf" data-page="${i + 1}" aria-label="Trang ${i + 1}"></figure>`).join('');
  const leaves = [...list.children];
  const near = new Set();
  const drawn = new Map();       // page -> its canvas, the one drawn last at the end
  const broken = new Set();
  let here = first;
  let isDrawing = false;
  let isOver = false;

  const shape = (n, { width, height }) => { leaves[n - 1].style.aspectRatio = `${Math.round(width)} / ${Math.round(height)}`; };
  const wipe = (n) => { const canvas = drawn.get(n); drawn.delete(n); canvas.remove(); canvas.width = 0; };
  const next = () => [...near].filter((n) => !drawn.has(n) && !broken.has(n)).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))[0];
  async function draw() {
    if (isDrawing) return;
    isDrawing = true;
    for (let n = next(); n && !isOver; n = next()) {
      try {
        const canvas = await file.draw(n);
        if (isOver) break;
        shape(n, canvas);
        leaves[n - 1].replaceChildren(canvas);
        drawn.set(n, canvas);
      } catch (error) { console.warn(`Page ${n}:`, error); broken.add(n); if (!isOver) leaves[n - 1].textContent = 'Không mở được trang này.'; }
      const far = [...drawn.keys()].filter((p) => !near.has(p));
      far.slice(0, Math.max(0, far.length - MOST)).forEach(wipe);
    }
    isDrawing = false;
  }

  const watch = new IntersectionObserver((entries) => {
    entries.forEach((e) => near[e.isIntersecting ? 'add' : 'delete'](Number(e.target.dataset.page)));
    draw();
  }, { rootMargin: '60% 0px' });

  // The number of the page in the middle of the screen, and a way to another one.
  const bar = file.count < 2 ? null : Object.assign(document.createElement('form'), { className: 'leaf-bar' });
  const go = (n) => { here = Math.min(Math.max(1, n || here), file.count); leaves[here - 1].scrollIntoView(); tell(); };
  function tell() {
    if (!bar || document.activeElement === bar.page) return;      // a number is being typed there
    bar.page.value = here;
    bar.querySelectorAll('[data-step]').forEach((b) => { b.disabled = b.dataset.step === '1' ? here === file.count : here === 1; });
  }
  let asked = 0;
  function onScroll() {
    cancelAnimationFrame(asked);
    asked = requestAnimationFrame(() => {
      if (!list.isConnected) return;
      const middle = innerHeight / 2;
      const at = leaves.findIndex((l) => l.getBoundingClientRect().bottom > middle);
      here = at < 0 ? file.count : at + 1;
      tell();
    });
  }
  if (bar) {
    bar.noValidate = true;
    bar.innerHTML = `<button type="button" class="btn quiet small" data-step="-1" aria-label="Trang trước">${icon('back')}</button>
      <label>Trang <input name="page" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="Số trang muốn xem"></label><span>/ ${file.count}</span>
      <button type="button" class="btn quiet small" data-step="1" aria-label="Trang sau">${icon('next')}</button>`;
    list.after(bar);
    bar.addEventListener('click', (e) => { const step = e.target.closest('[data-step]')?.dataset.step; if (step) go(here + Number(step)); });
    const jump = () => { const n = Number(bar.page.value); bar.page.blur(); go(Number.isInteger(n) ? n : 0); };
    bar.addEventListener('submit', (e) => { e.preventDefault(); jump(); });
    bar.page.addEventListener('focus', () => bar.page.select());
    bar.page.addEventListener('change', jump);
    addEventListener('scroll', onScroll, { passive: true });
    tell();
  }

  // The pages get their own shapes first, so that nothing moves while the user looks.
  (async () => {
    for (let n = 1; n <= file.count && !isOver; n += 1) { const size = await file.sizeOf(n).catch(() => null); if (size) shape(n, size); }
    if (isOver) return;
    if (first > 1) go(first);
    leaves.forEach((l) => watch.observe(l));
  })();

  return () => {
    isOver = true;
    watch.disconnect();
    removeEventListener('scroll', onScroll);
    [...drawn.keys()].forEach(wipe);
    file.close();
  };
}
