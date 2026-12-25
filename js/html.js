// Small helpers shared by every screen.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (n) => Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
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

function addScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.crossOrigin = 'anonymous';
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}

export async function loadMath() {
  try {
    await addScript(KATEX + 'katex.min.js');
    await addScript(KATEX + 'contrib/mhchem.min.js');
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
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, bad ? 9000 : 4000);
}

export function ask(message, yes, danger = false) {
  const dialog = document.getElementById('ask');
  dialog.innerHTML = `<form method="dialog"><p>${esc(message)}</p><div class="row end">
    <button class="btn quiet" value="no">Hủy</button><button class="btn${danger ? ' danger' : ''}" value="yes">${esc(yes)}</button></div></form>`;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true }));
}

export const pickSubject = (subjects, current, hrefOf) => `<nav class="tabs" aria-label="Môn học">${Object.entries(subjects)
  .map(([id, s]) => `<a href="${hrefOf(id)}"${id === current ? ' aria-current="true"' : ''}>${s.name}</a>`).join('')}</nav>`;
