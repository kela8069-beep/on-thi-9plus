// Draws the pictures Word keeps in WMF and EMF, mostly MathType formulas and chemical structures.
// Browsers cannot show these, so the few drawing commands they use are played here. Unknown commands are skipped.

// The old "Symbol" font, code 0x20 to 0xFE. Phones do not have it.
const SYMBOL = [
  ' !∀#∃%&∍()∗+,−./0123456789:;<=>?', '≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_', '‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼ ',
  ' '.repeat(32), '€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵', 'ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓', '◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪ 〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭ ',
].flatMap((row) => [...row]);
export const symbolChar = (code) => SYMBOL[(code & 0xff) - 0x20] || '';
const MT_EXTRA = { 0x4b: '…', 0x4c: '⋯', 0x4d: '⋮', 0x4f: '⋱', 0x68: 'ℏ', 0x6c: 'ℓ', 0x6d: '∓' };

// Tall brackets and long arrows come in pieces that must join. They are drawn as lines, in units of the font size: [x, y above the baseline].
const TOP = 0.925;
const LOW = -0.085;
const line = (...points) => (ctx) => points.forEach(([x, y], i) => (i ? ctx.lineTo(x, -y) : ctx.moveTo(x, -y)));
const bend = (x0, y0, cx, cy, x1, y1) => (ctx) => { ctx.moveTo(x0, -y0); ctx.quadraticCurveTo(cx, -cy, x1, -y1); };
const both = (a, b) => (ctx) => { a(ctx); b(ctx); };
const MIDDLE = (TOP + LOW) / 2;
const PIECES = {
  0xae: both(line([0.03, 0.248], [0.95, 0.248]), line([0.72, 0.39], [0.95, 0.248], [0.72, 0.106])),
  0xac: both(line([0.05, 0.248], [0.97, 0.248]), line([0.28, 0.39], [0.05, 0.248], [0.28, 0.106])),
  0xbe: line([-0.02, 0.248], [1.02, 0.248]),
  0xe6: bend(0.436, TOP, 0.066, 0.6, 0.066, LOW), 0xe7: line([0.066, TOP], [0.066, LOW]), 0xe8: bend(0.066, TOP, 0.066, 0.24, 0.436, LOW),
  0xf6: bend(0.054, TOP, 0.424, 0.6, 0.424, LOW), 0xf7: line([0.424, TOP], [0.424, LOW]), 0xf8: bend(0.424, TOP, 0.424, 0.24, 0.054, LOW),
  0xe9: line([0.35, TOP], [0.038, TOP], [0.038, LOW]), 0xea: line([0.038, TOP], [0.038, LOW]), 0xeb: line([0.038, TOP], [0.038, LOW], [0.35, LOW]),
  0xf9: line([0, TOP], [0.308, TOP], [0.308, LOW]), 0xfa: line([0.308, TOP], [0.308, LOW]), 0xfb: line([0.308, TOP], [0.308, LOW], [0, LOW]),
  0xec: bend(0.445, TOP, 0.246, TOP, 0.246, LOW), 0xef: line([0.246, TOP], [0.246, LOW]), 0xee: bend(0.246, TOP, 0.246, LOW, 0.445, LOW),
  0xed: both(bend(0.246, TOP, 0.246, MIDDLE, 0.04, MIDDLE), bend(0.04, MIDDLE, 0.246, MIDDLE, 0.246, LOW)),
  0xfc: bend(0.049, TOP, 0.246, TOP, 0.246, LOW), 0xfe: bend(0.246, TOP, 0.246, LOW, 0.049, LOW),
  0xfd: both(bend(0.246, TOP, 0.246, MIDDLE, 0.45, MIDDLE), bend(0.45, MIDDLE, 0.246, MIDDLE, 0.246, LOW)),
};
// Reversible arrows of MathType: left end, right end, and the double line between them.
const ARROWS = {
  0x86: both(line([0.02, 0.33], [1.02, 0.33]), line([0.3, 0.02], [0.02, 0.16], [1.02, 0.16])),
  0x87: both(line([-0.02, 0.33], [0.98, 0.33], [0.7, 0.47]), line([-0.02, 0.16], [0.98, 0.16])),
  0x88: both(line([-0.02, 0.33], [1.02, 0.33]), line([-0.02, 0.16], [1.02, 0.16])),
};

const PAGES = { 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 204: 'windows-1251', 238: 'windows-1250' };
const rgb = (v) => `rgb(${v & 255},${(v >> 8) & 255},${(v >> 16) & 255})`;

// Keeps the drawing state. at() turns a point of the file into a point of the canvas; size is the factor for lengths.
function painter(ctx, at, size) {
  const objects = [];
  const start = { pen: { color: '#000', width: 0 }, brush: null, font: { height: -16, name: '' }, align: 0, ink: '#000', x: 0, y: 0 };
  let now = { ...start };
  const saved = [];
  const signs = [];        // every letter and digit: { char, x, y, em }
  let drawn = 0;
  let strokes = 0;
  const trace = (points, close) => {
    ctx.beginPath();
    points.forEach((p, i) => { const [x, y] = at(...p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    if (close) ctx.closePath();
  };
  const stroke = () => {
    if (!now.pen) return;
    ctx.strokeStyle = now.pen.color;
    ctx.lineWidth = Math.max(1.5, now.pen.width * size());
    ctx.stroke();
    drawn += 1;
    strokes += 1;
  };
  const p = {
    get drawn() { return drawn; },
    // What the drawing says when it is one plain row of signs, such as "−12" or "0,26". Empty for fractions, roots and powers.
    get words() {
      const all = signs.filter((s) => s.char.trim()).sort((a, b) => a.x - b.x);
      if (!all.length || strokes) return '';
      const em = Math.max(...all.map((s) => s.em));
      const { y } = all.find((s) => s.em === em);
      return all.every((s) => s.em > em * 0.85 && Math.abs(s.y - y) < em * 0.15) ? all.map((s) => s.char).join('') : '';
    },
    add(o) { const i = objects.findIndex((x) => !x); objects[i < 0 ? objects.length : i] = o; },
    put(i, o) { objects[i] = o; },
    drop(i) { objects[i] = null; },
    select(i) { const o = objects[i]; if (o) Object.assign(now, o); },
    use(o) { Object.assign(now, o); },
    save() { saved.push({ ...now }); },
    restore() { now = saved.pop() || now; },
    moveTo(x, y) { now.x = x; now.y = y; },
    lineTo(x, y) { trace([[now.x, now.y], [x, y]]); stroke(); p.moveTo(x, y); },
    polyline(points) { trace(points); stroke(); },
    polygon(points) {
      trace(points, true);
      if (now.brush) { ctx.fillStyle = now.brush; ctx.fill(); drawn += 1; }
      stroke();
    },
    curve(points) {
      ctx.beginPath();
      const c = points.map((q) => at(...q));
      ctx.moveTo(...c[0]);
      for (let i = 1; i + 2 < c.length; i += 3) ctx.bezierCurveTo(...c[i], ...c[i + 1], ...c[i + 2]);
      stroke();
    },
    ellipse(l, t, r, b) {
      const [x0, y0] = at(l, t);
      const [x1, y1] = at(r, b);
      ctx.beginPath();
      ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, 7);
      if (now.brush) { ctx.fillStyle = now.brush; ctx.fill(); }
      stroke();
    },
    // codes: the characters as numbers, or a string. steps: how far to move after each one.
    text(x, y, codes, steps) {
      const { font, align } = now;
      const em = Math.abs(font.height) * (font.height > 0 ? 0.87 : 1) * size();
      const symbol = /^symbol/i.test(font.name);
      const extra = /^mt extra/i.test(font.name);
      const chars = typeof codes === 'string' ? [...codes].map((c) => [c, 0])
        : codes.map((c) => [symbol ? symbolChar(c) : extra ? MT_EXTRA[c] || '' : new TextDecoder(PAGES[font.charset] || 'windows-1252').decode(new Uint8Array([c])), c]);
      ctx.font = `${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}${em}px ${/arial|helvetica|calibri|sans/i.test(font.name) ? 'Arial, sans-serif' : '"Times New Roman", serif'}`;
      ctx.fillStyle = now.ink;
      const wide = steps ? steps.reduce((a, b) => a + b, 0) * size() : ctx.measureText(chars.map((c) => c[0]).join('')).width;
      let [cx, cy] = align & 1 ? at(now.x, now.y) : at(x, y);
      if ((align & 6) === 6) cx -= wide / 2; else if (align & 2) cx -= wide;
      if ((align & 24) === 0) cy += em * 0.89; else if ((align & 24) === 8) cy -= em * 0.21;
      chars.forEach(([char, code], i) => {
        const piece = symbol ? PIECES[code] : extra ? ARROWS[code] : null;
        if (piece) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(em, em);
          ctx.lineWidth = 0.055;
          ctx.strokeStyle = now.ink;
          ctx.beginPath();
          piece(ctx);
          ctx.stroke();
          ctx.restore();
          strokes += 1;
        } else if (char) { ctx.fillText(char, cx, cy); signs.push({ char, x: cx, y: cy, em }); }
        cx += steps ? (steps[i] || 0) * size() : ctx.measureText(char).width;
      });
      if (align & 1) now.x += wide / size();
      drawn += 1;
    },
  };
  return p;
}

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
const nameAt = (view, from, to, wide) => {
  let name = '';
  for (let i = from; i < to; i += wide ? 2 : 1) { const c = wide ? view.getUint16(i, true) : view.getUint8(i); if (!c) break; name += String.fromCharCode(c); }
  return name;
};

function drawWmf(view, width, height) {
  let at = view.getUint32(0, true) === 0x9ac6cdd7 ? 22 : 0;
  let org = [0, 0];
  let ext = at ? [view.getInt16(10, true) - view.getInt16(6, true), view.getInt16(12, true) - view.getInt16(8, true)] : [width, height];
  const canvas = newCanvas(width, height);
  const p = painter(canvas.getContext('2d'), (x, y) => [((x - org[0]) / ext[0]) * width, ((y - org[1]) / ext[1]) * height], () => Math.abs(width / ext[0]));
  at += 18;
  while (at + 6 <= view.byteLength) {
    const words = view.getUint32(at, true);
    const kind = view.getUint16(at + 4, true);
    if (words < 3 || !kind || at + words * 2 > view.byteLength) break;
    const s = (i) => view.getInt16(at + 6 + i * 2, true);
    const points = (from, n) => Array.from({ length: n }, (_, i) => [s(from + i * 2), s(from + i * 2 + 1)]);
    if (kind === 0x020b) org = [s(1), s(0)];
    else if (kind === 0x020c) ext = [s(1) || 1, s(0) || 1];
    else if (kind === 0x012e) p.use({ align: s(0) });
    else if (kind === 0x0209) p.use({ ink: rgb(view.getUint32(at + 6, true)) });
    else if (kind === 0x02fa) p.add({ pen: (s(0) & 15) === 5 ? null : { width: s(1), color: rgb(view.getUint32(at + 12, true)) } });
    else if (kind === 0x02fc) p.add({ brush: s(0) === 1 ? null : rgb(view.getUint32(at + 8, true)) });
    else if (kind === 0x02fb) p.add({ font: { height: s(0), bold: s(4) > 500, italic: !!view.getUint8(at + 16), charset: view.getUint8(at + 19), name: nameAt(view, at + 24, at + words * 2) } });
    else if ([0x00f7, 0x01f9, 0x0142, 0x06ff].includes(kind)) p.add({});
    else if (kind === 0x012d) p.select(s(0));
    else if (kind === 0x01f0) p.drop(s(0));
    else if (kind === 0x001e) p.save();
    else if (kind === 0x0127) p.restore();
    else if (kind === 0x0214) p.moveTo(s(1), s(0));
    else if (kind === 0x0213) p.lineTo(s(1), s(0));
    else if (kind === 0x0324) p.polygon(points(1, s(0)));
    else if (kind === 0x0325) p.polyline(points(1, s(0)));
    else if (kind === 0x041b) p.polygon([[s(3), s(2)], [s(1), s(2)], [s(1), s(0)], [s(3), s(0)]]);
    else if (kind === 0x0418) p.ellipse(s(3), s(2), s(1), s(0));
    else if (kind === 0x0521) p.text(s(2 + Math.ceil(s(0) / 2)), s(1 + Math.ceil(s(0) / 2)), Array.from({ length: s(0) }, (_, i) => view.getUint8(at + 8 + i)));
    else if (kind === 0x0a32) {
      const n = s(2);
      const from = 4 + (s(3) & 6 ? 4 : 0);
      const steps = from + Math.ceil(n / 2);
      p.text(s(1), s(0), Array.from({ length: n }, (_, i) => view.getUint8(at + 6 + from * 2 + i)), 3 + steps + n <= words ? Array.from({ length: n }, (_, i) => s(steps + i)) : null);
    }
    at += words * 2;
  }
  return p.drawn ? Object.assign(canvas, { words: p.words }) : null;
}

const STOCK = { 0: { brush: '#fff' }, 4: { brush: '#000' }, 5: { brush: null }, 6: { pen: { color: '#fff', width: 0 } }, 7: { pen: { color: '#000', width: 0 } }, 8: { pen: null } };
function drawEmf(view, width, height) {
  const i32 = (i) => view.getInt32(i, true);
  // The frame is in hundredths of a millimeter; the drawing itself is in pixels of the screen it was made on.
  const perMm = [i32(72) / i32(80), i32(76) / i32(84)];
  const frame = [24, 28, 32, 36].map((o, i) => (i32(o) / 100) * perMm[i % 2]);
  let worg = [0, 0];
  let wext = [1, 1];
  let vorg = [0, 0];
  let vext = [1, 1];
  const wide = frame[2] - frame[0] || 1;
  const tall = frame[3] - frame[1] || 1;
  const canvas = newCanvas(width, height);
  const p = painter(canvas.getContext('2d'), (x, y) => [
    ((((x - worg[0]) * vext[0]) / wext[0] + vorg[0] - frame[0]) / wide) * width,
    ((((y - worg[1]) * vext[1]) / wext[1] + vorg[1] - frame[1]) / tall) * height,
  ], () => Math.abs((vext[0] / wext[0] / wide) * width));
  let at = 0;
  let last = [0, 0];
  while (at + 8 <= view.byteLength) {
    const kind = i32(at);
    const bytes = view.getUint32(at + 4, true);
    if (bytes < 8 || at + bytes > view.byteLength) break;
    const v = (i) => i32(at + 8 + i * 4);
    const points = (from, n) => Array.from({ length: n }, (_, i) => [view.getInt16(at + from + i * 4, true), view.getInt16(at + from + i * 4 + 2, true)]);
    const many = () => { const counts = Array.from({ length: v(4) }, (_, i) => v(6 + i)); let from = 32 + counts.length * 4; return counts.map((n) => { const list = points(from, n); from += n * 4; return list; }); };
    if (kind === 9) wext = [v(0) || 1, v(1) || 1];
    else if (kind === 10) worg = [v(0), v(1)];
    else if (kind === 11) vext = [v(0) || 1, v(1) || 1];
    else if (kind === 12) vorg = [v(0), v(1)];
    else if (kind === 22) p.use({ align: v(0) });
    else if (kind === 24) p.use({ ink: rgb(v(0)) });
    else if (kind === 33) p.save();
    else if (kind === 34) p.restore();
    else if (kind === 37) { if (v(0) < 0) p.use(STOCK[v(0) & 0xff] || {}); else p.select(v(0)); }
    else if (kind === 38) p.put(v(0), { pen: (v(1) & 15) === 5 ? null : { width: v(2), color: rgb(v(4)) } });
    else if (kind === 95) p.put(v(0), { pen: (v(5) & 15) === 5 ? null : { width: v(6), color: rgb(v(8)) } });
    else if (kind === 39) p.put(v(0), { brush: v(1) === 1 ? null : rgb(v(2)) });
    else if (kind === 40) p.drop(v(0));
    else if (kind === 82) p.put(v(0), { font: { height: v(1), bold: v(5) > 500, italic: !!view.getUint8(at + 32), name: nameAt(view, at + 40, at + 104, true) } });
    else if (kind === 27) { last = [v(0), v(1)]; p.moveTo(...last); }
    else if (kind === 54) { last = [v(0), v(1)]; p.lineTo(...last); }
    else if (kind === 86) p.polygon(points(28, v(4)));
    else if (kind === 87) p.polyline(points(28, v(4)));
    else if (kind === 85) p.curve(points(28, v(4)));
    else if (kind === 88 || kind === 89) { const list = points(28, v(4)); p[kind === 88 ? 'curve' : 'polyline']([last, ...list]); last = list.at(-1) || last; p.moveTo(...last); }
    else if (kind === 90) many().forEach(p.polyline);
    else if (kind === 91) many().forEach(p.polygon);
    else if (kind === 42) p.ellipse(v(0), v(1), v(2), v(3));
    else if (kind === 43) p.polygon([[v(0), v(1)], [v(2), v(1)], [v(2), v(3)], [v(0), v(3)]]);
    else if (kind === 84) {
      const n = v(9);
      const steps = v(16);
      p.text(v(7), v(8), nameAt(view, at + v(10), at + v(10) + n * 2, true), steps ? Array.from({ length: n }, (_, i) => i32(at + steps + i * 4)) : null);
    }
    at += bytes;
  }
  return p.drawn ? Object.assign(canvas, { words: p.words }) : null;
}

// bytes: the file. width, height: the size to draw, in pixels. Returns a canvas with a clear background, or null when there is nothing to show. Its "words" tell what a simple formula says.
export function drawMetafile(bytes, width, height) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    return bytes.length > 88 && view.getUint32(0, true) === 1 && view.getUint32(40, true) === 0x464d4520 ? drawEmf(view, width, height) : drawWmf(view, width, height);
  } catch (error) { console.warn('A drawing in the Word file was not read:', error.message); return null; }
}
