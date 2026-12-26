// Reads an answer that is printed as a picture, mostly a number typed as a formula. The shapes of the signs must agree with what the reader says,
// otherwise the answer counts as not read.
import { readSigns } from './photo-text.js';

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });

// The separate shapes in a picture, from left to right: { x0, x1, y0, y1 }. Ruled lines at the edge are left out.
function shapesOf(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height);
  const light = new Uint8Array(width * height);
  const count = new Uint32Array(256);
  for (let i = 0; i < light.length; i++) { light[i] = (data[i * 4] * 30 + data[i * 4 + 1] * 59 + data[i * 4 + 2] * 11) / 100; count[light[i]] += 1; }
  const paper = count.indexOf(Math.max(...count));
  const ink = (i) => light[i] < paper - 60;
  const seen = new Uint8Array(width * height);
  const shapes = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !ink(start)) continue;
    const shape = { x0: width, x1: 0, y0: height, y1: 0, size: 0 };
    const open = [start];
    seen[start] = 1;
    while (open.length) {
      const i = open.pop();
      const [x, y] = [i % width, (i / width) | 0];
      shape.x0 = Math.min(shape.x0, x); shape.x1 = Math.max(shape.x1, x + 1); shape.y0 = Math.min(shape.y0, y); shape.y1 = Math.max(shape.y1, y + 1); shape.size += 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        const j = ny * width + nx;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && !seen[j] && ink(j)) { seen[j] = 1; open.push(j); }
      }
    }
    const isRule = shape.x1 - shape.x0 > width * 0.9 || shape.y1 - shape.y0 > height * 0.95 || (Math.min(shape.x0, shape.y0) === 0 || shape.x1 === width || shape.y1 === height) && shape.size > 0 && (shape.x1 - shape.x0 < 5 || shape.y1 - shape.y0 < 5);
    if (shape.size > 5 && !isRule) shapes.push(shape);
  }
  // A thin stroke can break, then two pieces of one digit stand above each other.
  const whole = [];
  for (const s of shapes.sort((a, b) => a.x0 - b.x0)) {
    const last = whole.at(-1);
    const shared = last ? Math.min(last.x1, s.x1) - s.x0 : 0;
    if (last && shared > 0.6 * Math.min(last.x1 - last.x0, s.x1 - s.x0)) Object.assign(last, { x1: Math.max(last.x1, s.x1), y0: Math.min(last.y0, s.y0), y1: Math.max(last.y1, s.y1) });
    else whole.push(s);
  }
  return whole;
}

// "-" a minus, "," a comma or a point, "0" a digit, "°" something small at the top, "?" anything else.
function kindsOf(shapes) {
  const tall = Math.max(...shapes.map((s) => s.y1 - s.y0));
  const digits = shapes.filter((s) => s.y1 - s.y0 > tall * 0.72);
  const [top, foot] = [Math.min(...digits.map((s) => s.y0)), Math.max(...digits.map((s) => s.y1))];
  return shapes.flatMap((s) => {
    const [w, h, middle] = [s.x1 - s.x0, s.y1 - s.y0, (s.y0 + s.y1) / 2];
    if (digits.includes(s)) return Array(Math.max(1, Math.round(w / (tall * 0.8)))).fill('0');
    if (h < tall * 0.28 && w > tall * 0.3 && middle > top + tall * 0.25 && middle < top + tall * 0.8) return ['-'];
    if (h < tall * 0.62 && w < tall * 0.45 && s.y0 > top + tall * 0.6 && s.y1 < foot + tall * 0.5) return [','];
    return h < tall * 0.55 && s.y1 < top + tall * 0.6 ? ['°'] : ['?'];
  });
}

// The picture with some white around it, as the reader likes it.
function padded(canvas, box) {
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
  const out = newCanvas(w + h, h * 2);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, box.x0, box.y0, w, h, h / 2, h / 2, w, h);
  return out;
}

// canvas: the place of one answer, drawn so that a digit is 30 to 60 pixels high. part: its kind. Returns the number as text, a letter A to D, or null.
export async function readPrinted(canvas, part = 'short') {
  let shapes = shapesOf(canvas);
  // What goes on above or below is a fraction, or something else that does not fit on one line.
  if (!shapes.length || shapes.some((s) => s.y0 === 0 || s.y1 === canvas.height)) return null;
  const tall = Math.max(...shapes.map((s) => s.y1 - s.y0));
  // What stands far to the right belongs to the text after the answer.
  const end = shapes.findIndex((s, i) => i && s.x0 - Math.max(...shapes.slice(0, i).map((o) => o.x1)) > tall * 1.1);
  if (end > 0) shapes = shapes.slice(0, end);
  const kinds = kindsOf(shapes).join('').replace(/[,°]+$/, '');       // a full stop, or a degree sign
  const box = { x0: shapes[0].x0, x1: Math.max(...shapes.map((s) => s.x1)), y0: Math.min(...shapes.map((s) => s.y0)), y1: Math.max(...shapes.map((s) => s.y1)) };
  if (!(part === 'choice' ? /^0$/ : /^-?0{1,4}(,0{1,3})?$/).test(kinds)) return null;
  const picture = padded(canvas, box);
  if (part === 'choice') { const read = (await readSigns(picture, 'ABCD')).trim(); return /^[A-D]$/.test(read) ? read : null; }
  const said = (await readSigns(picture, '0123456789,.-')).replace(/[^\d.,-]/g, '').replace(/\./g, ',').replace(/,+$/, '');
  const form = said.replace(/\d/g, '0');
  // The reader may miss a small sign, but it never sees one that is not there.
  if (![kinds, kinds.replace('-', ''), kinds.replace(',', ''), kinds.replace(/[-,]/g, '')].includes(form)) return null;
  const digits = said.replace(/\D/g, '');
  let at = 0;
  return kinds.replace(/0/g, () => digits[at++]);
}
