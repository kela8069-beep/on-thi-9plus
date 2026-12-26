// Finds the rings people draw with a colored pen around the letter they choose, and can take them off the page again.
const WORK_WIDTH = 1600;     // pixels; a pen line is about 3 wide here
const REACH = 3;
const SECTORS = 16;

// Photos make pen lines pale. A highlighter is lighter still: yellow and green keep the green channel high.
// Dark print has to be clearly colored, or the soft edges of black letters would count.
export function isPen(r, g, b) {
  const light = r * 0.3 + g * 0.59 + b * 0.11;
  return light < 225 && Math.max(r, g, b) - Math.min(r, g, b) > (light < 120 ? 50 : 17) && !(g > 185 && b < g - 40);
}

// Red on blue print is one stroke when all pens count, so each hue is also looked at alone.
const HUES = [() => true, (r, b) => r > b + 30, (r, b) => b > r + 30];
const covers = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// box: the pixels of one stroke. True when they run around an empty middle.
function isRing(points, { l, t, r, b }) {
  const [w, h] = [r - l + 1, b - t + 1];
  if (w < 18 || h < 18 || w > 110 || h > 110 || w / h > 2.2 || h / w > 2.2) return false;
  const seen = new Set();
  let inside = 0;
  for (const [x, y] of points) {
    const dx = (x - (l + r) / 2) / (w / 2);
    const dy = (y - (t + b) / 2) / (h / 2);
    const far = Math.hypot(dx, dy);
    if (far < 0.45) inside += 1;
    else if (far > 0.55) seen.add(Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS);
  }
  // A hand rarely closes the ring, but "4,5" and "10" in colored print are open at the top or the bottom.
  const closed = (a, b) => seen.has(a) || seen.has(b);
  return seen.size >= SECTORS - 4 && closed(SECTORS / 4 - 1, SECTORS / 4) && closed((SECTORS * 3) / 4 - 1, (SECTORS * 3) / 4) && inside < points.length * 0.12 && points.length < w * h * 0.45;
}

// Print in the middle that is not part of the stroke. Signs like "4,5" in colored print have none.
function holdsPrint(points, { l, t, r, b }, isDark) {
  const own = new Set(points.map(([x, y]) => y * WORK_WIDTH * 2 + x));
  let dark = 0;
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) {
    if (Math.hypot((x - (l + r) / 2) / ((r - l) / 2), (y - (t + b) / 2) / ((b - t) / 2)) < 0.7 && isDark(x, y) && !own.has(y * WORK_WIDTH * 2 + x)) dark += 1;
  }
  return dark >= 12;
}

// Returns the boxes { x, y, w, h, color } of the rings, in pixels of the canvas.
export function findRings(canvas) {
  const scale = Math.min(1, WORK_WIDTH / canvas.width);
  const [width, height] = [Math.round(canvas.width * scale), Math.round(canvas.height * scale)];
  if (!width || !height) return [];
  const small = document.createElement('canvas');
  small.width = width;
  small.height = height;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  small.width = 0;
  const rings = [];
  for (const inHue of HUES) rings.push(...ringsOf(data, width, height, scale, inHue).filter((r) => !rings.some((o) => covers(o, r))));
  return rings;
}

function ringsOf(data, width, height, scale, inHue) {
  const pen = new Uint8Array(width * height);
  for (let i = 0; i < pen.length; i++) if (isPen(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) && inHue(data[i * 4], data[i * 4 + 2])) pen[i] = 1;
  const light = (i) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  const rings = [];
  for (let start = 0; start < pen.length; start++) {
    if (!pen[start]) continue;
    pen[start] = 0;
    const queue = [start];
    const points = [];
    const box = { l: width, t: height, r: 0, b: 0 };
    while (queue.length) {
      const i = queue.pop();
      const [x, y] = [i % width, Math.floor(i / width)];
      points.push([x, y]);
      box.l = Math.min(box.l, x); box.r = Math.max(box.r, x); box.t = Math.min(box.t, y); box.b = Math.max(box.b, y);
      // A few pixels far, to cross the black print under the ring.
      for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        const at = ny * width + nx;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && pen[at]) { pen[at] = 0; queue.push(at); }
      }
    }
    if (points.length > 40 && isRing(points, box) && holdsPrint(points, box, (x, y) => light(y * width + x) < 150)) rings.push({ color: data[start * 4] > data[start * 4 + 2] ? 'warm' : 'cold', x: box.l / scale, y: box.t / scale, w: (box.r - box.l + 1) / scale, h: (box.b - box.t + 1) / scale });
  }
  return rings;
}

// Rings that run into other pen lines are not one clean stroke. When it is known where the letters are, the pen around each one still tells:
// a ring touches nearly every direction, a cross or an underline only a few. canvasOf: the page a letter is on.
export function circled(four, canvasOf) {
  for (const inHue of HUES.slice(1)) {
    const seen = four.map(({ x, y, h, page }) => {
      const reach = Math.ceil(h * 1.7);
      const [cx, cy] = [Math.round(x + h * 0.4), Math.round(y - h * 0.4)];
      const { data } = canvasOf(page).getContext('2d').getImageData(cx - reach, cy - reach, reach * 2 + 1, reach * 2 + 1);
      const sectors = new Set();
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const i = ((dy + reach) * (reach * 2 + 1) + dx + reach) * 4;
        const far = Math.hypot(dx, dy);
        if (far > h * 0.6 && far <= reach && isPen(data[i], data[i + 1], data[i + 2]) && inHue(data[i], data[i + 2])) sectors.add(Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS);
      }
      return sectors.size;
    });
    const best = seen.indexOf(Math.max(...seen));
    if (seen[best] >= SECTORS - 4 && seen.every((n, i) => i === best || n <= SECTORS / 2 + 1)) return four[best].letter;
  }
  return null;
}

// Black print under a ring stays, and so does print in the other hue.
export function eraseRings(canvas, rings) {
  const ctx = canvas.getContext('2d');
  for (const ring of rings) {
    const edge = Math.max(3, canvas.width / 300);
    const [x, y, w, h] = [Math.max(0, Math.floor(ring.x - edge)), Math.max(0, Math.floor(ring.y - edge)), Math.ceil(ring.w + edge * 2), Math.ceil(ring.h + edge * 2)];
    const image = ctx.getImageData(x, y, w, h);
    const { data } = image;
    for (let i = 0; i < data.length; i += 4) {
      const top = Math.max(data[i], data[i + 1], data[i + 2]);
      if ((ring.color === 'warm' ? data[i + 2] - data[i] : data[i] - data[i + 2]) > 40) continue;
      if (top - Math.min(data[i], data[i + 1], data[i + 2]) > 22 && top > 90) data[i] = data[i + 1] = data[i + 2] = 255;
    }
    ctx.putImageData(image, x, y);
  }
}

// four: the option letters found in one question. Returns the letter that has the only ring, or null.
// With three letters found, a ring in the same rows but on none of them is on the fourth.
// isSure: the places of the letters are certain, so rings around words nearby do not matter.
export function ringed(four, rings, isSure = false) {
  const middle = (l) => [l.x + l.h * 0.4, l.y - l.h * 0.4];
  // A letter printed in color is a small ring by itself. One drawn around it is larger than the letter.
  const near = rings.filter((r) => four.some((l) => l.page === r.page && Math.abs(r.y + r.h / 2 - middle(l)[1]) < l.h && Math.max(r.w, r.h) > l.h * 1.1));
  const holds = (r, l) => l.page === r.page && middle(l)[0] > r.x - l.h * 0.3 && middle(l)[0] < r.x + r.w + l.h * 0.3 && Math.abs(r.y + r.h / 2 - middle(l)[1]) < l.h;
  const hits = near.map((r) => four.find((l) => holds(r, l))?.letter || null);
  const held = hits.filter(Boolean);
  if (isSure) return held.length === 1 ? { ring: near[hits.indexOf(held[0])], letter: held[0] } : null;
  if (hits.length !== 1) return null;
  return { ring: near[0], letter: hits[0] || (four.length === 3 ? [...'ABCD'].find((c) => !four.some((l) => l.letter === c)) : null) };
}
