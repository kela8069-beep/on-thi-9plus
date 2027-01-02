// Tables of answers that hold more than the answers: where a question comes from, its topic, its level. And tables that stand side by side, each with the answers of another part.
// They are written one below the other, with only numbers and answers in them, so the rest of the app finds plain tables to read.
import { tidy, wordsOf } from './key-signs.js';
import { PART_SIGN } from './paper-parts.js';

const ROW = /^(?:(?:số\s+)?câu(?:\s+(?:hỏi|số))?|stt|tt|phần\s+(?:[ivx]{1,4}|\d))\s*[.:]?$/iu;
const ANSWER = /^(?:(?:đáp|phương)\s*án(?:\s+đúng)?|đáp\s*số|đ\/a|đa|đs|trả\s+lời|kết\s+quả|kq)\s*:?$/iu;
const LETTER = /^(?:(?:[Ýý]|[Ll]ệnh|[Mm]ệnh\s+đề)\s+)?([a-d])\s*[.)]?$/u;
const ASIDE = /^(?:nguồn|trích|xuất\s+xứ|(?:tên\s+)?(?:sở|trường|tỉnh|đề)(?:\s+(?:thi|gốc|gd\s*(?:&|và)\s*đt))?|mức(?:\s+độ)?(?:\s+(?:nhận\s+thức|tư\s+duy))?|độ\s+khó|chủ\s+đề|chuyên\s+đề|nội\s+dung|dạng(?:\s+(?:toán|bài|câu))?|bài(?:\s+học)?|chương|ghi\s+chú|năng\s+lực|phân\s+loại|(?:thang\s+)?điểm)\s*:?$/iu;
const POINTS = /điểm/iu;      // the app knows a column with points already, so it needs no help with that one alone
const PART = new RegExp(`^phần\\s+${PART_SIGN}`, 'iu');
const NUMBER = /^(?:câu\s*)?\d{1,2}\s*[.:)]?$/iu;
const MAY_BE = /(?:câu|stt|tt|phần)(?!\p{L}).*(?:đáp|phương\s*án|đ\/a|đa|đs|trả\s+lời|kết\s+quả|kq|[a-d]\s*\))/iu;
const PAGE = /(?:^|[\s|–-])trang\s*\d+/i;
const LONG = 60;             // a sentence, not a cell
const MISSES = 3;            // lines inside a table that may be something else: the upper half of a fraction, the foot of a page

// The cells of a line: { x0, x1, str }. Without ruled lines a gap wider than between two words divides them.
function cellsOf(line) {
  if (line.isRow) return line.items.map((c) => ({ x0: c.x, x1: c.x + c.w, str: tidy(c.str).trim(), isPicture: c.isPicture })).filter((c) => c.str || c.isPicture);
  const cells = [];
  for (const { text, from, to } of wordsOf(line)) {
    const last = cells.at(-1);
    if (last && from - last.x1 < (line.height || 20) * 0.7) { last.str += ` ${tidy(text)}`; last.x1 = to; } else cells.push({ x0: from, x1: to, str: tidy(text) });
  }
  return cells;
}

// The tables that begin with this line, from left to right, or null. Each column is a cell of it with its kind: "row" for the numbers of the questions, "answer" or "aside".
// above: the cells of the line before it, where "PHẦN I", "PHẦN II" can stand over the tables.
function headOf(cells, above) {
  const columns = cells.map((c) => ({ ...c, kind: ROW.test(c.str) ? 'row' : ANSWER.test(c.str) || LETTER.test(c.str) ? 'answer' : ASIDE.test(c.str) ? 'aside' : null }));
  if (columns[0]?.kind !== 'row' || columns.some((c) => !c.kind)) return null;
  const tables = [];
  for (const c of columns) { if (c.kind === 'row') tables.push([]); tables.at(-1).push(c); }
  if (!tables.every((t) => t.some((c) => c.kind === 'answer'))) return null;
  const shapeOf = (t) => t.slice(1).filter((c) => c.kind === 'answer').map((c) => LETTER.exec(c.str)?.[1] || '').join();
  const titles = above.length === tables.length && above.every((c) => PART.test(c.str)) ? above : [];
  const isSeveral = tables.length > 1 && (titles.length > 0 || tables.some((t) => PART.test(t[0].str)) || new Set(tables.map(shapeOf)).size > 1);
  if (!isSeveral && !columns.some((c) => c.kind === 'aside' && !POINTS.test(c.str))) return null;
  return tables.map((own, i) => ({ columns: own, x0: own[0].x0, x1: own.at(-1).x1, title: titles[i] || null, rows: [] }));
}

// The column a cell stands in: it begins, ends or has its middle where the head of the column does. In a row with a number it can also just be under this one alone.
function columnOf(cell, columns, height, isNumbered) {
  const apart = (c) => Math.min(Math.abs(c.x0 - cell.x0), Math.abs(c.x1 - cell.x1), Math.abs(c.x0 + c.x1 - cell.x0 - cell.x1) / 2);
  const near = columns.reduce((a, c) => (apart(c) < apart(a) ? c : a));
  if (apart(near) < height * 0.6) return near;
  const over = columns.filter((c) => c.x0 < cell.x1 && c.x1 > cell.x0);
  return isNumbered && over.length === 1 ? over[0] : null;
}

// A line with these cells only, as a row of a table.
function rowWith(line, cells) {
  const height = line.height || 20;
  const [top, bottom] = [line.y - height, line.y + height * 0.35];
  const own = line.isRow ? (c) => line.items.find((i) => i.x === c.x0) || {} : () => ({});
  return { ...line, isRow: true, items: cells.map((c) => ({ top, bottom, ...own(c), x: c.x0, w: c.x1 - c.x0, str: c.str, ...(c.isPicture && { isPicture: true }) })), text: cells.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim() };
}

// What a line adds to the open tables: Map of table to its cells, or null when it is no row of them.
function spread(cells, open, height) {
  if (!cells.length || cells.some((c) => c.str.length > LONG)) return null;
  const columns = open.flatMap((t) => t.columns);
  const out = new Map();
  const isNumbered = cells.some((c) => NUMBER.test(c.str));
  for (const cell of cells) {
    const column = columnOf(cell, columns, height, isNumbered);
    if (!column && !isNumbered) return null;
    if (!column) continue;
    if (column.kind === 'row' && !NUMBER.test(cell.str)) return null;
    const table = open.find((t) => t.columns.includes(column));
    out.set(table, [...(out.get(table) || []), { ...cell, column }]);
  }
  return out.size ? out : null;
}

// Goes through the lines and gives { lines, used }. lines: with such tables written one below the other. used: the lines they were made of.
function unfold(lines) {
  const out = [];
  const used = new Set();
  let open = [];
  let held = [];             // lines that were no rows, as long as the tables can go on
  const finish = (tables) => {
    tables.sort((a, b) => a.x0 - b.x0).forEach((t) => out.push(...t.rows));
    open = open.filter((t) => !tables.includes(t));
    if (!open.length) { out.push(...held); held = []; }
  };
  lines.forEach((line, at) => {
    const height = line.height || 20;
    const cells = open.length || MAY_BE.test(line.text) ? cellsOf(line) : [];
    const tables = cells.length > 1 && headOf(cells, at && lines[at - 1].text.length < LONG ? cellsOf(lines[at - 1]) : []);
    if (tables) {
      finish(open.filter((o) => tables.some((t) => t.x0 < o.x1 && t.x1 > o.x0)));
      if (tables[0].title) out.pop();
      for (const t of tables) {
        if (t.title) t.rows.push({ ...line, items: [{ x: t.title.x0, w: t.title.x1 - t.title.x0, str: t.title.str }], text: t.title.str });
        t.rows.push(rowWith(line, t.columns.filter((c) => c.kind !== 'aside')));
      }
      open.push(...tables);
      used.add(line);
      return;
    }
    if (!open.length) { out.push(line); return; }
    const found = spread(cells, open, height);
    if (found) {
      for (const [table, own] of found) {
        const keep = own.filter((c) => c.column.kind !== 'aside').map((c) => (c.column.kind === 'row' ? { ...c, str: `Câu ${/\d+/.exec(c.str)[0]}:` } : c));
        // A number without its answer: what stands there could not be read.
        const blank = table.columns.filter((c) => c.kind === 'answer' && !own.some((o) => o.column === c));
        if (keep.length === 1 && keep[0].column.kind === 'row') keep.push(...blank.map((c) => ({ x0: c.x0, x1: c.x1, str: '', isPicture: true })));
        if (keep.length) table.rows.push(rowWith(line, keep));
      }
      open[0].rows.push(...held.splice(0));
      used.add(line);
      return;
    }
    held.push(line);
    if (!PAGE.test(line.text) && (PART.test(line.text) || held.filter((l) => !PAGE.test(l.text)).length > MISSES)) finish([...open]);
  });
  finish([...open]);
  out.push(...held);
  return { lines: out, used };
}

export const straighten = (lines) => unfold(lines).lines;
// The lines that belong to such tables. "Câu 1 Hà Nội Đúng Sai Đúng Đúng" is no question.
export const tableLines = (lines) => unfold(lines).used;
