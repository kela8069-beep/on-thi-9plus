// How a paper marks its questions: "Câu 5.", "Câu 5 (NB):", "Câu hỏi 5", "Câu 5 Cho …", "Bài 5." or only "5.".
// All of them are written as "Câu 5. …" in the text of the line, so the rest of the app has one form to look for.
const PLAIN = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([]/i;
const LOOSE = /^c[âaăầấã]u\s*(?:hỏi\s*)?(?:số\s*)?(?:[.:]\s*)?(\d{1,2})(?!\d)\s*([^\p{L}\p{N}\s]*)\s*/iu;
const EARLY = /^c\S?u\s*[.:]/i;        // "Câu . 5 cho …": the sign stands before the number
const EXERCISE = /^bài\s*(?:số\s*)?(\d{1,2})(?!\d)\s*([.:)([–—-])\s*/iu;
const NUMBER = /^(\d{1,2})\s*([.)])\s*(?=\D)/;
const OPTION = /^[A-D]\s*[.)]/;
const LONG = 25;             // a shorter line is a table cell or an answer, not a question
const NOT_A_START = /^(và|đến|tới|ở|trên|dưới|là|trong|của|tiếp|thì|có đáp án|sai|đúng)(?!\p{L})/u;       // "Câu 3 và câu 4 dùng chung dữ kiện"

// lines: all lines of the paper. "cau", "bai" or "so".
export function styleOf(lines) {
  const count = (test) => lines.filter((l) => test(l.text)).length;
  if (count((t) => LOOSE.test(t) && t.length > LONG) >= 3) return 'cau';
  if (count((t) => EXERCISE.test(t) && t.length > LONG) >= 5) return 'bai';
  let last = 0;
  let row = 0;
  for (const { text } of lines) { const n = text.length > LONG && Number(NUMBER.exec(text)?.[1]); if (n && (n === last + 1 || n === 1)) { last = n; row += 1; } }
  return row >= 6 && count((t) => OPTION.test(t)) >= row * 0.4 ? 'so' : 'cau';
}

// Gives a function that goes through the pages in order and changes the text of the lines where a question starts.
export function labeller(style) {
  let last = 0;
  let options = 0;          // since the last question
  const isNext = (n) => n === last + 1 || n === last + 2 || (n === 1 && last > 1);
  return (lines) => lines.map((line) => {
    const { text } = line;
    const plain = Number(PLAIN.exec(text)?.[1]);
    if (plain && style === 'cau') { last = plain; options = 0; return line; }
    if (OPTION.test(text) || /^[a-d]\s*[.)]/.test(text)) options += 1;
    const m = (style === 'bai' ? EXERCISE : style === 'so' ? NUMBER : LOOSE).exec(text);
    if (!m || text.length <= LONG) return line;
    const n = Number(m[1]);
    const rest = text.slice(m[0].length);
    // A list inside a question starts at 1 again too, but right away and without options in between.
    if (!isNext(n) || NOT_A_START.test(rest) || (style === 'cau' && !m[2] && !EARLY.test(text) && !/^[\p{Lu}\p{N}“"([]/u.test(rest)) || (style === 'so' && n === 1 && last > 1 && !options)) return line;
    last = n;
    options = 0;
    return { ...line, text: `Câu ${n}. ${rest}` };
  });
}
