// What a second, closer reading of a page adds. The text in a file does not know what is only drawn: the number of a question, the letters of its options,
// or a whole scanned page under a line of text. Here the text of a page and what the reader of pictures saw on it are put together. See lookCloser in paper-pages.js.
const A = '[aăâáàảãạắằẳẵặấầẩẫậ]{1,2}';
const HEAD = new RegExp(`^[^\\p{L}\\p{N}]*(c${A}u|bài)\\s*(?:hỏi\\s*)?(?:số\\s*)?([\\dlI]{1,2})(?![\\p{L}\\d])\\s*([.:)])?`, 'iu');
const LETTER = /(?:^|\s)[([]?([A-Da-d])\s?[.)](?!\d*\p{L}{0,2}\))/gu;       // of an option or a statement
const ENOUGH = 20;           // different words; a page with fewer of them does not tell whether its text is any good
const STEP = 3;              // pixels between two looks
const RIM = 5;               // pixels; the soft edge of a box
const WIDE = 8;              // heights; a longer box is a title
const MOST_BOXES = 30;       // on a page
export const HEAD_SIGNS = 'CÂUcâuBÀIbàiHỎIhỏi0123456789.: ';

const right = (item) => item.x + item.w;
const size = (items) => items.map((i) => i.str).join('').replace(/[^\p{L}\p{N}]/gu, '').length;
const covers = (line, word) => line.items.some((i) => Math.min(right(i), right(word)) - Math.max(i.x, word.x) > word.w * 0.4);
const wordsOf = (lines) => new Set(lines.flatMap((l) => l.text.toLowerCase().match(/\p{L}{3,}/gu) || []));
const lettersOf = (line) => [...line.text.matchAll(LETTER)].map((m) => m[1]);
const signs = (items) => items.map((i) => i.str).join('').replace(/\s/g, '').length;
// The text of a line without its first items.
function withoutStart(text, items) {
  let at = 0;
  for (let left = signs(items); left > 0 && at < text.length; at++) if (/\S/.test(text[at])) left -= 1;
  return text.slice(at).trim();
}

// The number a line starts with: { text: "Câu 2.", items }, or null.
function headOf(line) {
  const m = HEAD.exec(line.text);
  if (!m) return null;
  let left = m[0].replace(/\s/g, '').length;
  const items = [];
  for (const i of line.items) { if (left <= 0) break; items.push(i); left -= i.str.replace(/\s/g, '').length; }
  return { text: `${/^b/i.test(m[1]) ? 'Bài' : 'Câu'} ${m[2].replace(/[lI]/g, '1')}${m[3] || ''}`, items };
}

// lines: the text of a page. seen: the lines the reader of pictures found there, in the same measures.
// Gives the lines with what they lack. isSeen: the whole line was only seen. own: the { text, items } of a line before something was added to it.
export function addSeen(lines, seen) {
  const out = lines.map((l) => ({ ...l }));
  for (const s of seen) {
    const near = out.filter((l) => !l.isSeen && Math.abs(l.y - s.y) < Math.max(l.height, s.height) * 0.9).sort((a, b) => Math.abs(a.y - s.y) - Math.abs(b.y - s.y));
    const free = s.items.filter((w) => !near.some((l) => covers(l, w)));
    const head = near.some((l) => HEAD.test(l.text)) ? null : headOf(s);
    // The number stands in a box of its own, left of the question.
    const beside = head && near.find((l) => l.items[0].x > right(head.items.at(-1)) - l.height);
    if (!beside && size(free) >= size(s.items) * 0.7) { out.push({ ...s, isSeen: true }); continue; }
    const known = near.flatMap(lettersOf);
    const hasLetters = lettersOf(s).some((letter) => !known.includes(letter));
    const line = beside || near[0];
    if (!line || !(head || hasLetters)) continue;
    line.own ??= { text: line.text, items: line.items };
    if (hasLetters) Object.assign(line, { text: s.text, items: s.items });
    else {
      // What the line had in place of the number is that number, badly read.
      const end = right(head.items.at(-1));
      const isAll = size(s.items) <= size(head.items);        // nothing else was seen on this line
      const more = line.items.filter((i) => i.x + i.w / 2 > end);
      const behind = isAll && size(more) < 4 ? [] : more;
      Object.assign(line, { text: `${head.text} ${withoutStart(line.text, line.items.filter((i) => !behind.includes(i)))}`.trim(), items: [...head.items, ...behind] });
    }
  }
  return out.sort((a, b) => a.y - b.y);
}

// The same line with only what the file itself says, but the number of its question stays.
export function withoutSeen(line) {
  if (!line.isSeen && !line.own) return line;
  const { text, items } = line.own || { text: '', items: [] };
  return { ...line, text: `${/^Câu \d+\./.exec(line.text)?.[0] || ''} ${text}`.trim(), items };
}

// Whether the text of a page says less than its picture: it is a stamp on a scan, or its letters are in an old code that only its own font can show.
export function isPoorText(lines, seen) {
  const [own, there] = [wordsOf(lines), wordsOf(seen)];
  return there.size >= ENOUGH && [...there].filter((w) => own.has(w)).length < there.size * 0.4;
}

// The boxes that may hold the number of a question, but no line has one there.
export const unreadBoxes = (boxes, lines) => boxes.filter((b) => b.x1 - b.x0 < (b.y1 - b.y0) * WIDE && !lines.some((l) => l.y > b.y0 && l.y < b.y1 && l.items[0].x < b.x1 && right(l.items[0]) > b.x0 && HEAD.test(l.text))).slice(0, MOST_BOXES);

// The line of such a box, from the text that was read in it alone, or null when it is no number.
export function boxLine({ x0, y0, x1, y1 }, said) {
  const text = said.replace(/\s+/g, ' ').trim();
  const high = y1 - y0;
  return HEAD.test(text) ? { x: (x0 + x1) / 2, y: y1 - high * 0.3, height: high * 0.45, text, items: [{ x: x0, w: x1 - x0, h: high * 0.45, str: text }] } : null;
}

// Light letters on a dark box, as the numbers of questions often are, become black letters on white, so they can be read. Gives the places of the boxes.
export function turnBoxes(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  const lightAt = (x, y) => { const i = (y * width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; };
  const [cols, rows] = [Math.floor(width / STEP), Math.floor(height / STEP)];
  const dark = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (lightAt(c * STEP + 1, r * STEP + 1) < 185) dark[r * cols + c] = 1;
  const boxes = [];
  for (let start = 0; start < dark.length; start++) {
    if (!dark[start]) continue;
    dark[start] = 0;
    const queue = [start];
    const spans = new Map();        // row -> [first, last, how many]
    while (queue.length) {
      const at = queue.pop();
      const [c, r] = [at % cols, Math.floor(at / cols)];
      const span = spans.get(r);
      if (!span) spans.set(r, [c, c, 1]); else { span[0] = Math.min(span[0], c); span[1] = Math.max(span[1], c); span[2] += 1; }
      for (const next of [c > 0 ? at - 1 : -1, c < cols - 1 ? at + 1 : -1, at - cols, at + cols]) if (next >= 0 && next < dark.length && dark[next]) { dark[next] = 0; queue.push(next); }
    }
    const list = [...spans].sort((a, b) => a[0] - b[0]);
    const [first, last] = [Math.min(...list.map(([, s]) => s[0])), Math.max(...list.map(([, s]) => s[1]))];
    const wide = last - first + 1;
    // The marks over the letters of the next line can touch a box.
    while (list.length && list[0][1][2] < wide * 0.2) list.shift();
    while (list.length && list.at(-1)[1][2] < wide * 0.2) list.pop();
    const high = list.length;
    if (wide * STEP < 42 || high * STEP < 20 || high * STEP > height * 0.08) continue;
    const full = list.reduce((sum, [, s]) => sum + s[2], 0) / list.reduce((sum, [, s]) => sum + s[1] - s[0] + 1, 0);
    // A box is full above and under its letters, and the letters leave some of it free. On a photo it stands askew, so its first rows can be short.
    const isFull = ([, s]) => s[2] > wide * 0.8 && s[2] > (s[1] - s[0] + 1) * 0.95;
    const [head, foot] = [list.slice(0, 4).find(isFull), list.slice(-4).reverse().find(isFull)];
    if (!head || !foot || full < 0.5 || full > 0.97) continue;
    boxes.push({ x0: first * STEP, y0: list[0][0] * STEP, x1: (last + 1) * STEP, y1: (list.at(-1)[0] + 1) * STEP });
    const [, edge] = head;
    const base = lightAt(Math.round((edge[0] + edge[1]) / 2) * STEP + 1, head[0] * STEP + 1);
    const [top, bottom] = [Math.max(list[0][0] * STEP + RIM, head[0] * STEP), Math.min((list.at(-1)[0] + 1) * STEP - RIM, (foot[0] + 1) * STEP)];
    for (let y = Math.max(0, top - RIM * 2); y < Math.min(height, bottom + RIM * 2); y++) {
      const [from, to] = (spans.get(Math.floor(y / STEP)) || edge).map((c, k) => (c + k) * STEP);
      for (let x = Math.max(0, from - RIM); x < Math.min(width, to + RIM); x++) {
        const i = (y * width + x) * 4;
        const isRim = y < top || y >= bottom || x < from + RIM || x >= to - RIM;
        data[i] = data[i + 1] = data[i + 2] = isRim ? 255 : 255 * (1 - Math.min(1, Math.max(0, (lightAt(x, y) - base) / Math.max(40, 235 - base))));
      }
    }
  }
  if (boxes.length) ctx.putImageData(image, 0, 0);
  return boxes;
}
