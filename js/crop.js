// After a photo is taken or chosen: drag the frame to leave out what is not needed, turn it if it lies on its side.
import { openPhoto, toFile } from './photo.js';

const WORK_SIDE = 2400;     // sharp enough for small print, light enough for a phone
const MIN = 0.06;           // smallest frame, as a share of the photo
const HANDLES = ['lt', 't', 'rt', 'r', 'rb', 'b', 'lb', 'l'];
const NAMES = { l: 'trái', r: 'phải', t: 'trên', b: 'dưới' };
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function turned(canvas) {
  const next = document.createElement('canvas');
  next.width = canvas.height;
  next.height = canvas.width;
  const ctx = next.getContext('2d');
  ctx.translate(next.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(canvas, 0, 0);
  canvas.width = 0;
  return next;
}

function cut(canvas, { l, t, r, b }) {
  const [x, y] = [Math.round(l * canvas.width), Math.round(t * canvas.height)];
  const next = document.createElement('canvas');
  next.width = Math.max(1, Math.round(r * canvas.width) - x);
  next.height = Math.max(1, Math.round(b * canvas.height) - y);
  next.getContext('2d').drawImage(canvas, -x, -y);
  canvas.width = 0;
  return next;
}

// edges: which sides move ("lt" is the top left corner), or "move" for the whole frame. dx, dy: shares of the photo.
export function moveFrame({ l, t, r, b }, edges, dx, dy) {
  if (edges === 'move') {
    const x = clamp(dx, -l, 1 - r);
    const y = clamp(dy, -t, 1 - b);
    return { l: l + x, t: t + y, r: r + x, b: b + y };
  }
  return {
    l: edges.includes('l') ? clamp(l + dx, 0, r - MIN) : l,
    r: edges.includes('r') ? clamp(r + dx, l + MIN, 1) : r,
    t: edges.includes('t') ? clamp(t + dy, 0, b - MIN) : t,
    b: edges.includes('b') ? clamp(b + dy, t + MIN, 1) : b,
  };
}

// Gives the cropped photos as files, or null when the user backs out. Throws when a photo cannot be opened.
export async function cropPhotos(files) {
  const done = [];
  const dialog = document.createElement('dialog');
  dialog.className = 'crop';
  dialog.setAttribute('aria-label', 'Cắt ảnh');
  document.body.append(dialog);
  try {
    for (const [i, file] of files.entries()) {
      const photo = await cropOne(dialog, await openPhoto(file, WORK_SIDE), files.length > 1 ? `Ảnh ${i + 1}/${files.length}. ` : '', i === files.length - 1);
      if (!photo) return null;
      done.push(await toFile(photo, `anh-${i + 1}.jpg`));
    }
    return done;
  } finally { dialog.remove(); }
}

function cropOne(dialog, photo, count, isLast) {
  let canvas = photo;
  let frame = { l: 0, t: 0, r: 1, b: 1 };
  dialog.innerHTML = `<p>${count}Kéo góc hoặc cạnh khung để bỏ phần thừa.</p>
    <div class="crop-stage"><div class="crop-photo"><div class="crop-frame" data-edges="move">${HANDLES.map((h) => `<button type="button" class="crop-handle ${h}" data-edges="${h}" aria-label="Kéo cạnh ${[...h].map((c) => NAMES[c]).join(' ')}"></button>`).join('')}</div></div></div>
    <div class="row"><button type="button" class="btn quiet" data-do="cancel">Hủy</button><button type="button" class="btn quiet" data-do="turn">Xoay</button><button type="button" class="btn" data-do="use">${isLast ? 'Dùng ảnh này' : 'Ảnh tiếp'}</button></div>`;
  const stage = dialog.querySelector('.crop-stage');
  const holder = dialog.querySelector('.crop-photo');
  const box = dialog.querySelector('.crop-frame');

  const place = () => { box.style.inset = `${frame.t * 100}% ${(1 - frame.r) * 100}% ${(1 - frame.b) * 100}% ${frame.l * 100}%`; };
  const fit = () => {
    const scale = Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height);
    holder.style.width = `${canvas.width * scale}px`;
    holder.style.height = `${canvas.height * scale}px`;
  };
  const show = () => { holder.querySelector('canvas')?.remove(); holder.prepend(canvas); fit(); place(); };
  if (!dialog.open) dialog.showModal();
  show();

  let grip = null;
  box.addEventListener('pointerdown', (e) => {
    if (grip) return;
    e.preventDefault();
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, edges: e.target.dataset.edges, frame };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grip?.id) return;
    frame = moveFrame(grip.frame, grip.edges, (e.clientX - grip.x) / holder.clientWidth, (e.clientY - grip.y) / holder.clientHeight);
    place();
  });
  ['pointerup', 'pointercancel'].forEach((name) => box.addEventListener(name, () => { grip = null; }));
  box.addEventListener('keydown', (e) => {
    const [dx, dy] = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key] || [];
    if (dx === undefined) return;
    e.preventDefault();
    frame = moveFrame(frame, e.target.dataset.edges, dx, dy);
    place();
  });

  return new Promise((resolve) => {
    const finish = (result) => {
      removeEventListener('resize', fit);
      dialog.removeEventListener('cancel', back);
      if (!result) canvas.width = 0;
      resolve(result);
    };
    const back = () => finish(null);
    dialog.addEventListener('cancel', back);
    addEventListener('resize', fit);
    dialog.querySelector('[data-do=cancel]').addEventListener('click', back);
    dialog.querySelector('[data-do=turn]').addEventListener('click', () => { canvas = turned(canvas); frame = { l: 1 - frame.b, t: frame.l, r: 1 - frame.t, b: frame.r }; show(); });
    dialog.querySelector('[data-do=use]').addEventListener('click', () => finish(cut(canvas, frame)));
  });
}
