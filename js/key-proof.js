// Pictures of single answers as they stand in the key, for the user to check, or to type in what the app could not read.
const PAD = 4;               // around a word or a cell, in pixels of the page
const SPACE = 10;            // between two pieces that were not side by side

// A place at the end of a line has no right edge yet: it ends where the print does.
export function closed(box) {
  if (Number.isFinite(box.x1)) return box;
  const { canvas } = box.sheet;
  const [x0, y0] = [Math.max(0, Math.round(box.x0)), Math.max(0, Math.round(box.y0))];
  const [width, height] = [canvas.width - x0, Math.min(canvas.height, Math.round(box.y1)) - y0];
  if (width < 1 || height < 1) return { ...box, x1: canvas.width };
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, width, height);
  const isInk = (x) => { for (let y = 0; y < height; y++) { const i = (y * width + x) * 4; if (data[i] + data[i + 1] + data[i + 2] < 480) return true; } return false; };
  let end = 0;
  for (let x = 0; x < width && x - end < Math.max(60, height * 2); x++) if (isInk(x)) end = x;
  return { ...box, x1: end ? Math.min(canvas.width, x0 + end + 8) : x0 };
}

// Where each point of the page goes when everything outside the pieces is taken out.
function squeeze(pieces) {
  const spans = [];
  for (const [from, to] of [...pieces].sort((a, b) => a[0] - b[0])) {
    if (spans.length && from <= spans.at(-1).to + 6) spans.at(-1).to = Math.max(spans.at(-1).to, to);
    else spans.push({ from, to });
  }
  let at = 0;
  spans.forEach((s, i) => { s.at = at + (i ? SPACE : 0); at = s.at + s.to - s.from; });
  return { size: at, place: (v) => { const s = spans.findLast((o) => o.from <= v) || spans[0]; return s.at + v - s.from; } };
}

// boxes: the places of one answer on one page, such as the number of the question and its cell in the table.
// source: the drawn page, zoom: how much larger it is than the boxes say. Returns a canvas with these places close together.
export function joinBoxes(source, boxes, zoom = 1) {
  const own = boxes.map((b) => ({ x0: Math.max(0, b.x0 - PAD), x1: Math.min(source.width / zoom, b.x1 + PAD), y0: Math.max(0, b.y0 - PAD), y1: Math.min(source.height / zoom, b.y1 + PAD) })).filter((b) => b.x1 > b.x0 && b.y1 > b.y0);
  if (!own.length) return null;
  const [across, down] = [squeeze(own.map((b) => [b.x0, b.x1])), squeeze(own.map((b) => [b.y0, b.y1]))];
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(across.size * zoom);
  canvas.height = Math.ceil(down.size * zoom);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const b of own) ctx.drawImage(source, b.x0 * zoom, b.y0 * zoom, (b.x1 - b.x0) * zoom, (b.y1 - b.y0) * zoom, across.place(b.x0) * zoom, down.place(b.y0) * zoom, (b.x1 - b.x0) * zoom, (b.y1 - b.y0) * zoom);
  return canvas;
}
