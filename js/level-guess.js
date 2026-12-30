// How hard a question is, from what it asks: to know something, to understand it, or to work something out in one step or in several.
// Where it stands in the paper says nothing about that, so the place only counts for a picture without words. The user can change every guess.
import { isSchool, SUBJECTS } from './exam-format.js';

const NUMBER = '\\d+(?:[.,]\\d+)*';
const UNIT = '[kmµμ]?g|gam|tấn|tạ|[md]?l|lít|[cdkmnµμ]?m[23]?|ha|phút|giây|giờ|ngày|năm|[km]?j|k?cal|[km]?wh?|[kmµμ]?v|vôn|volt|m?ah?|atm|bar|mmhg|đồng|nghìn|triệu|tỉ|tỷ';
const IN_PHYSICS = '|k?n|m?t|° ?c|k|k?ω|[mk]?hz|[mk]?pa|m?wb|rad|vòng|mev|[kmgt]?bq|s';
const numbersWith = (unit) => new RegExp(`(?:^|[^\\p{L}\\d.,])${NUMBER}\\s*(?:%|‰|(?:${unit})(?:\\s*[/.]\\s*(?:${unit}))*(?![\\p{L}\\d]))|\\d+[.,]\\d+\\s*[mk]?mol(?!\\p{L})`, 'gu');
// The numbers to work with. Outside of physics a temperature only tells the conditions, and a whole number of mol a ratio.
const QUANTITY = { ly: numbersWith(UNIT + IN_PHYSICS), other: numbersWith(UNIT) };
const quantities = (subject, text) => text.match(QUANTITY[subject] || QUANTITY.other)?.length || 0;
const IS_NUMBER = new RegExp(`^[+–−-]?\\s*${NUMBER}\\s*(?:%|(?:${UNIT}${IN_PHYSICS})(?:/\\S+)?|[mk]?mol)?(?![\\p{L}\\d])`, 'u');

const LETTER = /(^|[\s.;:,)])([a-dA-D])\s?[.)](?=[\s\p{L}\d(+–−-]|$)/gu;
// Takes the last a) b) c) d) of a text apart. null when not all four are there.
function cut(words, letters) {
  const marks = [...words.matchAll(LETTER)];
  const at = [];
  let i = marks.length - 1;
  for (const letter of [...letters].reverse()) {
    while (i >= 0 && marks[i][2] !== letter) i -= 1;
    if (i < 0) return null;
    at.unshift(marks[i]);
    i -= 1;
  }
  return { before: words.slice(0, at[0].index), pieces: at.map((m, k) => words.slice(m.index + m[0].length, at[k + 1]?.index)) };
}
// Formulas are often set in letters of their own, and "hoá" is the same as "hóa".
const TONES = { oá: 'óa', oà: 'òa', oả: 'ỏa', oã: 'õa', oạ: 'ọa' };
const plain = (text) => text.normalize('NFKC').toLowerCase().replace(/o[áàảãạ](?!\p{L})/gu, (s) => TONES[s]).replace(/\s+/g, ' ').replace(/^\s*câu\s*\d+\s*[.:)]?\s*/, '').trim();

// What makes a calculation longer, and what one is about
const CHAIN = /hiệu suất|hao hụt|hao phí|hỗn hợp|chuẩn độ|còn dư|lượng dư|tạp chất|công suất|khối lượng riêng|tối (đa|thiểu)|ít nhất|biết rằng|giả sử|giả thiết/;
const RESULT = /khối lượng|thể tích|nồng độ|hiệu suất|phần trăm|hàm lượng|số mol|năng lượng|nhiệt lượng|công suất|thời gian|điện lượng|độ tan|giá trị|thu được|tạo ra|sinh ra|tiêu thụ|sản xuất|điều chế|chi phí|tốc độ|vận tốc|quãng đường|lực|cường độ|điện áp|hiệu điện thế|sức điện động|enthalpy|cần/;
const VALUE = /giá trị (của )?\S+ (là|bằng)/;
const SHARE = /(phần trăm|%|thành phần)[^.;]{0,40}(nguyên tố|của [a-z]+ trong|trong phân tử)/;     // from the formula alone
// What takes several steps in a subject, whatever its numbers
const LONG = {
  toan: /sao cho|khi và chỉ khi|tham số|giá trị nguyên|(lớn|nhỏ|ngắn|dài|nhanh|cao|thấp|ít|nhiều) nhất|tối (đa|thiểu|ưu)|diện tích|thể tích|góc (giữa|nhị diện|\S+ bằng)|côsin|cosin|quãng đường|biết (rằng|người|viên)/,
  sinh: /xác suất|hoán vị|tần số|tỉ lệ (kiểu|giao tử|cây|cá thể|con|đực|cái)|chiếm (tỉ lệ|\d)|thế hệ|phả hệ/,
};
const BEST = /(lớn|nhỏ|ngắn|dài|nhanh|cao|thấp|ít|nhiều) nhất|tối (đa|thiểu|ưu)/;

// What needs more than knowing: a reason, a comparison, something to look up in the text or the picture
const REASON = /(^|[ (,.])(vì|do|nên|nếu|khi đó|chứng tỏ|suy ra|giải thích|hơn|càng|kém|tăng|giảm|không đổi|lần lượt)(?=[ ,.;:)]|$)/;
const UNKNOWN = /(^|[ (])[xyztepqrm](?=[ ,.;:)]|$)/;
const LOOK = /thí nghiệm|(^| )bước \d|giai đoạn|sơ đồ|đồ thị|biểu đồ|bảng|hình (bên|sau|vẽ|dưới|trên|\d|\()|(ở|bên|như|kể) trên|trên (là|có|thuộc|đều|không|được)|trên[,.;]|\(\d\)|t[ỉỷ] lệ (mol |khối lượng |thể tích )?\d|công thức (phân tử|cấu tạo|đơn giản)|đồng phân|số oxi hóa|dự đoán|giả thuyết|kết luận|hiện tượng/;
const JUDGES = /(phát biểu|nhận định|nhận xét|khẳng định|kết luận|mệnh đề|giải thích|ý) nào|không đúng|(^| )sai\??$|thứ tự|tăng dần|giảm dần|chuyển dịch|vì sao|tại sao|nguyên nhân|nhằm/;
const COUNTS = /bao nhiêu (chất|phát biểu|nhận định|phản ứng|trường hợp|đồng phân|thí nghiệm|công thức|kim loại|polymer|dung dịch|loại|yếu tố|hoạt động|cặp|dãy|nhân tố|ý kiến|đặc điểm|chuỗi|nguyên tố|tripeptide|dipeptide|ester|amine|amino|số )|số (chất|phát biểu|nhận định|phản ứng|trường hợp|đồng phân|thí nghiệm|kim loại|polymer|dung dịch)|sắp xếp|gán số|ghép|thứ tự|trình tự|dãy (số|gồm)|bộ (hai|ba|bốn|số)/;
// To count, match or put in order, with no result to round. Long lists are the harder ones.
const isCounting = (text) => COUNTS.test(text.slice(-320)) && !/làm tròn/.test(text);
const isLongList = (text) => text.length > 600 || (text.length > 310 && (text.match(/\([a-h1-9]\)/g)?.length || 0) > 4);
// Maths is nearly all calculation, so there it is what is calculated that tells the levels apart.
const EASY_MATHS = /đạo hàm|[fy] ?['’′]|tiệm cận|cỡ mẫu|tọa độ|vectơ|độ dài|tập xác định|khoảng biến thiên|số hạng|nguyên hàm/;
const ROUTINE = /giá trị (lớn|nhỏ) nhất của (hàm|[fy])|khoảng cách|xác suất|góc|bán kính|giá trị (của )?(biểu thức|tích phân|\S+ bằng)|bao nhiêu|tổng|hiệu|độ lệch chuẩn|phương sai|tứ phân vị/;
const NAMES = /là gì|được gọi là|có tên|tên gọi|kí hiệu|thuộc loại|công thức [^.?]*là$|(chất|dung dịch|kim loại|nguyên tố|hợp chất|loài) nào/;
// In subjects of recall: to compare and to draw a lesson, to judge or to give a reason, to name
const COMPARES = /bài học|điểm (chung|khác|giống|mới|tương đồng)|khác biệt|tương đồng|giống nhau|khác nhau|nhận xét|đánh giá/;
const JUDGES_AT_SCHOOL = /ý nghĩa|không phải|không đúng|(phát biểu|nhận định|khẳng định|ý kiến|ý|nội dung) nào|vì sao|tại sao|nguyên nhân|chủ yếu do|quyết định|bảng số liệu|biểu đồ|tính (tỉ|tốc|mật|năng|sản)|làm tròn/;
// The sentence that asks. What follows it can be pieces of formulas.
const askedIn = (text) => text.split(/[.?!] /).filter((s) => s.replace(/[^\p{L}]/gu, '').length > 7).pop() || text;

// How much there is to work with. A single formula of physics already takes three or four numbers.
const workIn = (subject, text) => quantities(subject, text) + (CHAIN.test(text) ? 1 : 0) - (subject === 'ly' ? 2 : 0);

function levelOfStatement(subject, text, about) {
  const own = quantities(subject, text);
  if (subject === 'toan') {
    const isRoutine = ROUTINE.test(text) && text.length < 130;
    if (LONG.toan.test(text) && !(isRoutine && /nhất của/.test(text))) return text.length > 200 ? 4 : 3;
    return !isRoutine && text.length < 90 && (EASY_MATHS.test(text) || text.replace(/[^\p{L}]/gu, '').length < 12) ? 1 : ROUTINE.test(text) && !isRoutine ? 3 : 2;
  }
  if (isSchool(subject)) return own > 1 && RESULT.test(text) ? 3 : COMPARES.test(text) || REASON.test(text) || own || text.length > 170 ? 2 : 1;
  if (own >= 6) return 4;
  if (LONG[subject]?.test(text)) return text.length > 200 ? 4 : 3;
  if (((own && RESULT.test(text)) || VALUE.test(text)) && (own > 1 || (!SHARE.test(text) && quantities(subject, about) >= 3))) return own > 3 && CHAIN.test(text) && text.length > 260 ? 4 : 3;
  return own || VALUE.test(text) || REASON.test(text) || LOOK.test(text) || UNKNOWN.test(text) || text.length > 150 ? 2 : 1;
}

function levelOfChoice(subject, words) {
  const { before, pieces } = cut(words, 'ABCD') || { before: words, pieces: [] };
  const text = plain(before);
  if (LONG[subject]?.test(text)) return text.length > 300 ? 3 : 2;
  if (subject === 'toan') return ROUTINE.test(text) || text.length > 260 ? 2 : 1;
  if (isSchool(subject)) return COMPARES.test(text) ? 3 : JUDGES_AT_SCHOOL.test(text) || text.length > 260 ? 2 : 1;
  if (isCounting(text)) return text.length > 700 ? 3 : 2;
  const work = workIn(subject, text) + (text.length > 400 ? 1 : 0);
  if (pieces.filter((p) => IS_NUMBER.test(plain(p))).length >= 3) return work >= 3 ? 3 : text.length < 90 && !work ? 1 : 2;
  const asked = askedIn(text);
  if (NAMES.test(asked) && !UNKNOWN.test(asked) && !JUDGES.test(asked)) return 1;
  return [JUDGES, LOOK, REASON, UNKNOWN].some((sign) => sign.test(asked)) || text.length > 260 ? 2 : 1;
}

function levelOfShort(subject, words) {
  const text = plain(words);
  if (subject === 'toan') return (BEST.test(text) && text.length > 330) || text.length > 550 ? 4 : text.length < 130 ? 2 : 3;
  if (LONG[subject]?.test(text)) return text.length > 350 ? 4 : 3;
  if (isCounting(text)) return isLongList(text) ? 3 : 2;
  const work = workIn(subject, text);
  return work >= 7 ? 4 : work >= 3 ? 3 : 2;
}

// Only for a picture that shows no words. Papers go from easy to hard, but not from one statement to the next.
const BY_PLACE = { choice: [[0.6, 1], [0.87, 2], [1, 3]], short: [[0.34, 2], [0.84, 3], [1, 4]] };

// Returns one level, or four for a true/false question. place: 0-based position inside its part, one from the later half when it is not known.
export function guessLevel(subject, part, words = '', place = Math.ceil((SUBJECTS[subject].parts[part].count || 4) * 0.75) - 1, count = SUBJECTS[subject].parts[part].count || 4) {
  const isRead = words.replace(/[^\p{L}]/gu, '').length > 12;
  if (part === 'truefalse') {
    const found = isRead && cut(words, 'abcd');
    const about = found && plain(found.before);
    return found ? found.pieces.map((s) => levelOfStatement(subject, plain(s), about)) : [2, 2, 2, 2];
  }
  if (isRead) return part === 'choice' ? levelOfChoice(subject, words) : levelOfShort(subject, words);
  return BY_PLACE[part].find(([top]) => (place + 1) / count <= top + 1e-9)[1];
}
// One level for the whole question.
export const guessLevelAlone = (subject, part, words) => Math.max(...[guessLevel(subject, part, words)].flat());
