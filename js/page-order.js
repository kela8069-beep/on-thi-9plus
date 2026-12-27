// Some PDFs are put together in the wrong order: the last pages of the solutions stand after the first page of the exam. The numbers of the questions tell where they belong.
const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([](?!\s*mỗi câu)/i;
const PAPER_END = /^[-–—_.\s]*hết[-–—_.\s]*$/i;
const MOST_PAGES = 24;

// What stands on a page, in order: the numbers of its questions, and 0 for "HẾT".
const signsOf = (lines) => lines.flatMap(({ text }) => (QUESTION.test(text) ? [Number(QUESTION.exec(text)[1])] : PAPER_END.test(text) ? [0] : []));

// How often the numbers do not go on. A new part starts from 1, and nothing goes on after "HẾT".
function breaksIn(pages, most = Infinity) {
  let count = 0;
  let last = 0;
  for (const page of pages) for (const n of page) {
    if (n > 1 && n !== last + 1) count += 1;
    if (count > most) return count;
    last = n;
  }
  return count;
}

// A number that is only missing makes a small step forward. Pages in the wrong place also lead back.
const leadsBack = (pages) => pages.flat().some((n, i, all) => n > 1 && all[i - 1] >= n);

// pages: the lines of each page, as [{ text }]. Returns the pages in the right order, counted from 0, or null when they already are, or when no order fits.
export function pageOrder(pages) {
  const signs = pages.map(signsOf);
  const total = signs.length;
  if (total < 3 || total > MOST_PAGES || !leadsBack(signs)) return null;
  const all = signs.map((_, i) => i);
  for (let size = 1; size <= total / 2; size++) for (let from = 0; from + size <= total; from++) {
    const block = all.slice(from, from + size);
    const others = all.filter((i) => i < from || i >= from + size);
    // The end first: that is where pages that came too early usually belong.
    for (let to = others.length; to >= 0; to--) {
      const order = [...others.slice(0, to), ...block, ...others.slice(to)];
      if (to !== from && !breaksIn(order.map((i) => signs[i]), 0)) return order;
    }
  }
  return null;
}
