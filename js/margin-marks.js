// Numbers that somebody wrote in the left margin of a key, beside "Câu 25", often on a highlight.
const REACH = 9;           // heights of the print; how far left of the question a number can begin
const SHADE = 0.62;        // ink is this much darker than the highlight under it

const lightOf = (data, i) => data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
const colorOf = (data, i) => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
const isHighlight = (data, i) => lightOf(data, i) > 140 && colorOf(data, i) > 60;

// at: where "Câu" begins, { x, y, h } on the page. The part of the margin that belongs to it.
export const besideOf = ({ x, y, h }) => { const left = Math.max(0, x - h * REACH); return { x: left, y: y - h * 2.2, w: x - h * 0.03 - left, h: h * 3.7 }; };

// The longest run of rows or columns with enough of the highlight in them
function spanOf(counts, least) {
  let best = [0, -1];
  for (let i = 0, from = 0; i <= counts.length; i++) {
    if (i < counts.length && counts[i] >= least) continue;
    if (i - from > best[1] - best[0]) best = [from, i - 1];
    from = i + 1;
  }
  return best;
}

// The box that a highlighter filled, or null.
function highlightIn(data, w, h, size) {
  const [rows, columns] = [new Uint16Array(h), new Uint16Array(w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isHighlight(data, (y * w + x) * 4)) { rows[y] += 1; columns[x] += 1; }
  const [t, b] = spanOf(rows, size * 0.6);
  const [l, r] = spanOf(columns, size * 0.6);
  return b - t > size && r - l > size * 0.7 ? { l, r, t, b } : null;
}

// The pieces of ink, each a list of pixels. isInk: 1 for each pixel with ink; it is used up.
function piecesIn(isInk, w, h) {
  const out = [];
  for (let start = 0; start < isInk.length; start++) {
    if (!isInk[start]) continue;
    isInk[start] = 0;
    const [queue, points] = [[start], []];
    while (queue.length) {
      const i = queue.pop();
      points.push(i);
      const [x, y] = [i % w, Math.floor(i / w)];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [nx, ny] = [x + dx, y + dy]; const at = ny * w + nx; if (nx >= 0 && ny >= 0 && nx < w && ny < h && isInk[at]) { isInk[at] = 0; queue.push(at); } }
    }
    if (points.length > 5) out.push(points);
  }
  return out;
}

// What is written on a highlight in a picture of that part of the margin: { mask, w, h }, or null. size: the height of the print in the picture.
export function onHighlight(canvas, size) {
  const [w, h] = [canvas.width, canvas.height];
  if (w < size || h < size) return null;
  const { data } = canvas.getContext('2d').getImageData(0, 0, w, h);
  const box = highlightIn(data, w, h, size);
  if (!box) return null;
  const lights = [];
  for (let y = box.t; y <= box.b; y += 2) for (let x = box.l; x <= box.r; x += 2) { const i = (y * w + x) * 4; if (isHighlight(data, i)) lights.push(lightOf(data, i)); }
  const limit = lights.sort((a, b) => a - b)[lights.length >> 1] * SHADE;
  const isInk = new Uint8Array(w * h);
  for (let i = 0; i < isInk.length; i++) if (lightOf(data, i * 4) < limit) isInk[i] = 1;
  const mask = new Uint8Array(w * h);
  let count = 0;
  for (const points of piecesIn(isInk, w, h)) {
    const inside = points.filter((i) => i % w >= box.l && i % w <= box.r && i / w >= box.t && i / w < box.b + 1).length;
    // The edge of the printed "C" at the right is black, a pen is not.
    const darkest = points.map((i) => i * 4).sort((a, b) => lightOf(data, a) - lightOf(data, b)).slice(0, Math.ceil(points.length / 3));
    const isPrint = points.some((i) => i % w >= w - 2) && darkest.filter((i) => colorOf(data, i) < 40).length > darkest.length / 2;
    if (inside < points.length * 0.6 || isPrint) continue;
    points.forEach((i) => { mask[i] = 1; });
    count += points.length;
  }
  return count > size ? { mask, w, h } : null;
}
