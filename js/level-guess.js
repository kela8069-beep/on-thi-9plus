// A first guess of how hard a question is, from its place in the paper and its wording. The user can change it.
// Official papers go from easy to hard inside each part, so the place says the most.
import { SUBJECTS } from './exam-format.js';

const BY_PLACE = {
  toan: { choice: [[0.67, 1], [1, 2]], truefalse: [1, 2, 2, 3], short: [[0.34, 3], [0.84, 3], [1, 4]] },
  hoa: { choice: [[0.5, 1], [0.84, 2], [1, 3]], truefalse: [1, 2, 2, 3], short: [[0.34, 2], [0.84, 3], [1, 4]] },
};
BY_PLACE.sinh = BY_PLACE.hoa;
BY_PLACE.ly = BY_PLACE.hoa;
const AT_SCHOOL = { choice: [[0.6, 1], [0.87, 2], [1, 3]], truefalse: [1, 1, 2, 3], short: [[0.34, 2], [1, 3]] };
const HARDER_AT_SCHOOL = /nhận định|nhận xét|bài học|ý nghĩa|điểm (chung|khác|giống)|khác biệt|chứng tỏ|vì sao|tại sao|nguyên nhân (chủ yếu|quyết định)|tính (tỉ|tốc|mật|năng|sản)|làm tròn/;

const HARDER = {
  toan: /tham số|giá trị nguyên|(lớn|nhỏ|ngắn|dài|thấp|cao) nhất (bằng )?(là )?bao nhiêu|chi phí|lợi nhuận|tối thiểu|tối đa|hàm hợp|biết rằng/,
  ly: /đồ thị|phát biểu sau|nhận định sau|thí nghiệm sau|hiệu suất|(lớn|nhỏ|ngắn|dài|thấp|cao) nhất|cân bằng nhiệt|bao nhiêu (phút|giờ|ngày|gam|kg|lít|lần)/,
  hoa: /hiệu suất|hỗn hợp|phát biểu sau|nhận định sau|quy trình|thí nghiệm sau|cô cạn|phổ khối|bao nhiêu (gam|tấn|kg|lít|ml)/,
  sinh: /phả hệ|hoán vị|phát biểu sau|nhận định sau|xác suất|thế hệ|tần số|tự thụ|tỉ lệ kiểu/,
};
const EASIER = /^.{0,140}$/;
const BASIC = /là gì|khái niệm|công thức (hóa học|hoá học|phân tử|cấu tạo) (của|là)|tên gọi|được gọi là|thuộc loại|ví dụ về|có phương trình là|kí hiệu/;

const inRange = (level) => Math.min(4, Math.max(1, level));

// place: 0-based position inside its part. Returns one level, or four for a true/false question.
export function guessLevel(subject, part, place, count, words = '') {
  const text = words.normalize('NFC').toLowerCase().replace(/^\s*câu\s*\d+\s*[.:)]?\s*/, '');
  const places = BY_PLACE[subject] || AT_SCHOOL;
  const shift = !text ? 0 : (HARDER[subject] || HARDER_AT_SCHOOL).test(text) ? 1 : BASIC.test(text) && EASIER.test(text) ? -1 : 0;
  if (part === 'truefalse') {
    const later = place === count - 1 ? 1 : 0;     // the last one is usually the hardest
    return places.truefalse.map((l, i) => inRange(i === 0 ? l : i === 3 ? l + Math.max(shift, later) : l + (i === 2 ? Math.max(0, shift) : 0)));
  }
  const base = places[part].find(([top]) => (place + 1) / count <= top + 1e-9)[1];
  // Multiple choice rarely reaches the top level; a short answer is never a plain recall question.
  return part === 'choice' ? Math.min(3, inRange(base + shift)) : Math.max(2, inRange(base + (shift > 0 && base < 3 ? 1 : shift < 0 ? -1 : 0)));
}

// The same for a question kept on its own, with no place in a paper. People save the harder ones, so it counts as one from the later half.
export function guessAlone(subject, part, words = '') {
  const count = SUBJECTS[subject].parts[part].count || 4;
  return guessLevel(subject, part, Math.ceil(count * 0.75) - 1, count, words);
}
// One level for the whole question.
export const guessLevelAlone = (subject, part, words) => Math.max(...[guessAlone(subject, part, words)].flat());
