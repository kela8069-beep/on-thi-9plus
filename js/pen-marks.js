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
// A stroke of the pen closes an area in this much print; less is the letter itself. In heights of the print: the least and the most of a ring.
const RING = { least: 0.95, wide: 3.6, high: 3.2 };
const GAPS = [0, 1, 2, 3];        // pixels; a ring that is not quite closed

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

// How far each pixel of an area is from its edge, in thirds of a pixel.
function depthOf(area, w, h) {
  const depth = new Uint16Array(w * h);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : depth[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (area[y * w + x]) depth[y * w + x] = Math.min(at(x, y - 1) + 3, at(x - 1, y) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) if (area[y * w + x]) depth[y * w + x] = Math.min(depth[y * w + x], at(x, y + 1) + 3, at(x + 1, y) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
  return depth;
}

function widened(mask, w, h) {
  const out = Uint8Array.from(mask);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!mask[y * w + x] && ((x && mask[y * w + x - 1]) || (x < w - 1 && mask[y * w + x + 1]) || (y && mask[(y - 1) * w + x]) || (y < h - 1 && mask[(y + 1) * w + x]))) out[y * w + x] = 1;
  return out;
}

// The pieces of a mask: { l, r, t, b }.
function boxesIn(mask, w, h) {
  const left = Uint8Array.from(mask);
  const out = [];
  for (let start = 0; start < left.length; start++) {
    if (!left[start]) continue;
    left[start] = 0;
    const queue = [start];
    const box = { l: w, r: 0, t: h, b: 0 };
    while (queue.length) {
      const i = queue.pop();
      const [x, y] = [i % w, Math.floor(i / w)];
      box.l = Math.min(box.l, x); box.r = Math.max(box.r, x); box.t = Math.min(box.t, y); box.b = Math.max(box.b, y);
      for (const next of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (next >= 0 && next < left.length && left[next]) { left[next] = 0; queue.push(next); }
    }
    out.push(box);
  }
  return out;
}

// The round areas that pen strokes close in around a letter in a part of a page, { x, y } of their middles. Unlike findRings this also sees a ring in the color of the letter itself, and one that runs into other lines:
// everything that cannot be reached from outside is filled, and what stays when its rim is taken off is round and as large as a ring. size: height of the print.
function closedIn(canvas, box, size) {
  const [x0, y0] = [Math.max(0, Math.round(box.x)), Math.max(0, Math.round(box.y))];
  const [w, h] = [Math.min(canvas.width - x0, Math.round(box.w)), Math.min(canvas.height - y0, Math.round(box.h))];
  if (w < size || h < size) return [];
  const { data } = canvas.getContext('2d').getImageData(x0, y0, w, h);
  const found = [];
  for (const inHue of HUES.slice(1)) {
    const pen = new Uint8Array(w * h);
    for (let i = 0; i < pen.length; i++) if (isPen(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) && inHue(data[i * 4], data[i * 4 + 2])) pen[i] = 1;
    if (pen.reduce((n, v) => n + v, 0) < size) continue;
    let wall = pen;
    for (const gap of GAPS) {
      if (gap) wall = widened(wall, w, h);
      const area = new Uint8Array(w * h).fill(1);
      const queue = [];
      const reach = (i) => { if (area[i] && !wall[i]) { area[i] = 0; queue.push(i); } };
      for (let x = 0; x < w; x++) { reach(x); reach((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { reach(y * w); reach(y * w + w - 1); }
      while (queue.length) { const i = queue.pop(); const x = i % w; if (x) reach(i - 1); if (x < w - 1) reach(i + 1); if (i >= w) reach(i - w); if (i < w * (h - 1)) reach(i + w); }
      const rim = size * 0.25;
      const core = depthOf(area, w, h).map((d) => (d > (gap + rim) * 3 ? 1 : 0));
      for (const { l, r, t, b } of boxesIn(core, w, h)) {
        const [wide, high] = [r - l + 1 + rim * 2, b - t + 1 + rim * 2];
        if (Math.min(wide, high) < size * RING.least || wide > size * RING.wide || high > size * RING.high) continue;
        const [x, y] = [(l + r) / 2, (t + b) / 2];
        let ink = 0;         // a letter stands in the middle
        for (let py = Math.max(0, Math.round(y - high / 2)); py < Math.min(h, y + high / 2); py++) for (let px = Math.max(0, Math.round(x - wide / 2)); px < Math.min(w, x + wide / 2); px++) {
          const i = py * w + px;
          if (Math.hypot((px - x) / (wide / 2), (py - y) / (high / 2)) < 0.62 && (pen[i] || data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11 < 150)) ink += 1;
        }
        const one = { x: x0 + x, y: y0 + y };
        if (ink > size * size * 0.03 && !found.some((o) => Math.hypot(o.x - one.x, o.y - one.y) < size * 0.5)) found.push(one);
      }
    }
  }
  return found;
}

// The only letter of a question that stands in a ring, or null. four: where the letters A to D are. They can be off by some letters, the rows of a key are not always set as those of the exam.
// canvasOf: the page a letter is on.
export function closedRound(four, canvasOf) {
  const size = four[0].h;
  const held = new Set();
  for (const page of new Set(four.map((l) => l.page))) {
    const own = four.filter((l) => l.page === page);
    const beside = own.flatMap((a) => own.filter((b) => b !== a && Math.abs(a.y - b.y) < size).map((b) => Math.abs(a.x - b.x)));
    const off = Math.min(Math.min(...beside, size * 8) * 0.45, size * 4);
    const [left, top] = [Math.min(...own.map((l) => l.x)) - off - size, Math.min(...own.map((l) => l.y)) - size * 2];
    const box = { x: left, y: top, w: Math.max(...own.map((l) => l.x)) + off + size * 2 - left, h: Math.max(...own.map((l) => l.y)) + size * 1.2 - top };
    for (const ring of closedIn(canvasOf(page), box, size)) {
      const [near] = own.map(({ letter, x, y }) => ({ letter, dx: Math.abs(ring.x - x - size * 0.4), dy: Math.abs(ring.y - y + size * 0.4) })).filter((l) => l.dx < off && l.dy < size * 0.9).sort((a, b) => a.dx + a.dy * 2 - b.dx - b.dy * 2);
      if (near) held.add(near.letter);
    }
  }
  return held.size === 1 ? [...held][0] : null;
}

// Letters printed in the color of the pen: then there is pen everywhere.
const isPrintedIn = (inHue, four, canvasOf) => four.filter(({ x, y, h, page }) => {
  const { data } = canvasOf(page).getContext('2d').getImageData(Math.round(x), Math.round(y - h * 0.8), Math.ceil(h * 0.8), Math.ceil(h * 0.8));
  let ink = 0;
  for (let i = 0; i < data.length; i += 4) if (isPen(data[i], data[i + 1], data[i + 2]) && inHue(data[i], data[i + 2])) ink += 1;
  return ink > h * h * 0.06;
}).length >= 3;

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
    if (isPrintedIn(inHue, four, canvasOf)) continue;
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
