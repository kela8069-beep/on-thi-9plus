// Tables of an answer key as rows of whole cells, so a word that is broken inside a narrow cell stays one word.
// A row: { top, bottom, cells: [{ x, w, str, top, bottom }] }, cells from left to right.
const LONG = 60;             // more text than this is an explanation, not an answer

// Words that a narrow cell breaks: "Đún" + "g", "1" + "0", "ĐS" + "SĐ".
const WHOLE = /^(đúng|sai|câu|đápán|\d{1,2}|[đds]{4}|[-−–]?\d+[.,]\d+|\d{3,4})\*?$/iu;
export const joinCell = (pieces) => { const all = pieces.join(''); return pieces.length > 1 && WHOLE.test(all.replace(/\s/g, '')) && !/^đápán/iu.test(all) ? all.replace(/\s/g, '') : pieces.join(' ').replace(/\s+/g, ' ').trim(); };

// Puts the rows in place of the lines they are made of. Long cells keep their own lines, after the short ones of the same row.
export function withRows(lines, rows) {
  const out = [];
  const isIn = (l, row) => l.y > row.top && l.y <= row.bottom;
  const good = rows.filter((r) => { const short = r.cells.filter((c) => c.str.length <= LONG).length; return short > 1 || (short === 1 && r.cells.length > 1); });
  const done = new Set();
  for (const line of lines) {
    const row = good.find((r) => isIn(line, r));
    if (!row) { out.push(line); continue; }
    if (done.has(row)) continue;
    done.add(row);
    const short = row.cells.filter((c) => c.str.length <= LONG);
    out.push({ y: row.bottom, height: line.height, isRow: true, items: short, text: short.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim() });
    const long = row.cells.filter((c) => c.str.length > LONG);
    for (const c of long) for (const l of lines.filter((o) => isIn(o, row))) {
      const items = l.items.filter((i) => i.x >= c.x - 2 && i.x < c.x + c.w);
      if (items.length) out.push({ ...l, items, text: items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim() });
    }
  }
  return out.filter((l) => l.text || l.items.some((i) => i.spot));
}
