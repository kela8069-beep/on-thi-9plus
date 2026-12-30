// Small helpers shared by every screen.
import { chip, icon } from './icons.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (n) => Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const signed = (n) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
// A picture that grows on tap: small print on a phone is hard to read otherwise.
export const figure = (src, alt) => `<div class="scroll"><button type="button" class="zoom" aria-label="Phóng to hoặc thu nhỏ ảnh"><img class="figure" src="${esc(src)}" alt="${esc(alt)}"></button></div>`;

export const options = (entries, selected) => entries.map(([v, label]) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');

// Text with $inline$ and $$display$$ formulas. typeset() draws the formulas once KaTeX is there.
export function rich(text) {
  return String(text ?? '').split(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/).map((part, i) => {
    if (i % 2 === 0) return esc(part).replace(/\n/g, '<br>');
    const display = part.startsWith('$$');
    const tex = display ? part.slice(2, -2) : part.slice(1, -1);
    return `<span class="math${display ? ' display' : ''}">${esc(tex)}</span>`;
  }).join('');
}

const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
let mathReady = false;

const addToHead = (tag, attributes) => new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement(tag), { crossOrigin: 'anonymous', onload: resolve, onerror: reject, ...attributes }));
});

export async function loadMath() {
  try {
    // Without its styles KaTeX shows every formula twice.
    await Promise.all([addToHead('link', { rel: 'stylesheet', href: `${KATEX}katex.min.css` }), addToHead('script', { src: `${KATEX}katex.min.js` })]);
    await addToHead('script', { src: `${KATEX}contrib/mhchem.min.js` });
    mathReady = true;
    typeset(document.body);
  } catch { console.warn('KaTeX could not load; formulas stay as plain text.'); }
}

export function typeset(root) {
  if (!mathReady) return;
  root.querySelectorAll('.math:not([data-done])').forEach((el) => {
    window.katex.render(el.textContent, el, { displayMode: el.classList.contains('display'), throwOnError: false });
    el.dataset.done = '1';
  });
}

let toastTimer;
export function toast(message, bad = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = bad ? 'show bad' : 'show';
  // Above the buttons that stay at the bottom of a page, so they can still be pressed.
  const bar = [...document.querySelectorAll('.savebar, .sticky, .steer')].map((b) => b.getBoundingClientRect())
    .find((r) => r.height && r.top < innerHeight && r.bottom > innerHeight - 180);
  el.style.marginBottom = bar ? `${Math.max(0, innerHeight - bar.top + 6 - (parseFloat(getComputedStyle(el).bottom) || 0))}px` : '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, bad ? 9000 : 4000);
}

// Shows a small form over the page. Gives what answerOf(form, button) makes of it, or null when the user backs out.
function openForm(content, yes, answerOf) {
  const dialog = document.getElementById('ask');
  dialog.innerHTML = `<form method="dialog">${content}<div class="row end"><button type="button" class="btn quiet" value="no">Hủy</button>${yes}</div></form>`;
  dialog.showModal();
  const form = dialog.querySelector('form');
  return new Promise((resolve) => {
    // The buttons answer at once. The close event covers Esc and dialog.close(); it can arrive late, even after the next question has opened.
    const settle = (answer) => { dialog.removeEventListener('close', closed); resolve(answer); };
    const closed = () => { if (!dialog.open) settle(null); };
    dialog.addEventListener('close', closed);
    form.addEventListener('submit', (e) => settle(answerOf(form, e.submitter)));
    form.querySelector('[value=no]').addEventListener('click', () => { dialog.close(); settle(null); });
  });
}
// Gives the data of the form.
export const askForm = (content, yes, danger = false) => openForm(content, `<button class="btn${danger ? ' danger' : ''}" value="yes">${esc(yes)}</button>`, (form) => new FormData(form));
// A few ways to go on, one tap each: [value, name, what it does]. Gives the value.
export const choose = (title, ways) => openForm(`<h2>${title}</h2><div class="ways">${ways.map(([value, name, about]) => `<button class="way" value="${esc(value)}">${name}<small>${about}</small></button>`).join('')}</div>`, '', (_, button) => button.value);

export const ask = async (message, yes, danger) => Boolean(await askForm(`<p>${esc(message)}</p>`, yes, danger));

export const pickSubject = (subjects, current, hrefOf) => (Object.keys(subjects).length < 2 ? '' : `<nav class="tabs${Object.keys(subjects).length > 4 ? ' many' : ''}" aria-label="Môn học">${Object.entries(subjects)
  .map(([id, s]) => `<a href="${hrefOf(id)}"${id === current ? ' aria-current="true"' : ''}>${icon(id)}${s.name}</a>`).join('')}</nav>`);

// The work that was left open
export const openWork = (run) => (run ? `<section class="panel"><ul class="tasks"><li>${chip('play')}<div><h3>Bài đang làm dở</h3><p>${esc(run.title)}</p></div><a class="btn small" href="#/lam">Làm tiếp</a></li></ul></section>` : '');

// The top of a page. back: the page its arrow leads to and the name of that page. more: what can be done here.
export const pageHead = (title, back = null, more = '') => `<header class="head top">${back ? `<a class="back" href="${esc(back[0])}" aria-label="Về ${esc(back[1])}">${icon('back')}</a>` : ''}<h1>${title}</h1>${more}</header>`;

export function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
