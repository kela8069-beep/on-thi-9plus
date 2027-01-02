// How hard a question of biology is: most ask to know something, the crossings and the populations take working out.
// Every text comes in plain form: small letters, single spaces, no number of the question.

const TRAITS = /quy định|trội hoàn toàn/g;
const traitsIn = (text) => Math.max((text.match(/trội hoàn toàn so với|trội không hoàn toàn so với/g) || []).length, Math.floor((text.match(TRAITS) || []).length / 3));
const CHANCE = /xác suất|phả hệ/;
const CROSSING = /hoán vị gene? (xảy ra|với)|tần số hoán vị|liên kết (gene? )?không hoàn toàn|ở (cả )?(hai|hai bên) giới/;
const POPULATION = /tần số (allele|alen|kiểu gen)|ngẫu phối|giao phối ngẫu nhiên|cân bằng di truyền|tự thụ phấn|cấu trúc di truyền/;
const RATIO = /tỉ lệ (phân li|kiểu|giao tử|cây|cá thể|con|đực|cái|ruồi|đời con)|chiếm (tỉ lệ|khoảng|bao nhiêu|\d)|\d ?%/;
const CHROMOSOMES = /2n ?=|nhiễm sắc thể (đơn|kép)|song nhị bội|bộ nhiễm sắc thể lưỡng bội/;
const DATA = /(hình|bảng|sơ đồ|đồ thị|biểu đồ|lưới thức ăn|chuỗi thức ăn) (dưới|sau|bên|trên)|hình \d+ (mô tả|thể hiện|cho)|(hình|bảng|sơ đồ|đồ thị)( \S+){0,3} (mô tả|thể hiện|ghi lại)|(codon|anticodon|mạch gốc|trình tự) .*[35]['’′]/;
const JUDGES = /(phát biểu|nhận định|nhận xét|kết luận|giải thích)( \S+){0,4} (đúng|sai)|(phát biểu|nhận định|nhận xét|kết luận) nào|không đúng|(^| )sai\??$|vì sao|tại sao|nguyên nhân/;
const APPLIES = /để (giảm|tăng|hạn chế|nâng cao|khắc phục)|biện pháp|là do$|dự đoán|nếu /;
const COUNTS = /(có )?bao nhiêu (phát biểu|nhận định|trường hợp|hoạt động|yếu tố|thành phần|nhân tố|đặc điểm|ví dụ|hiện tượng|ý|loài|dạng|mối quan hệ)|viết liền|sắp xếp|thứ tự/;

export function shortBiology(text) {
  const traits = traitsIn(text);
  const illnesses = /phả hệ/.test(text) ? (text.match(/quy định/g) || []).length : 0;
  if (traits >= 3 || illnesses >= 2 || (CHANCE.test(text) && traits >= 2)) return 4;
  if (traits === 2 || CROSSING.test(text) || CHANCE.test(text)) return 3;
  if (COUNTS.test(text)) return text.length > 800 ? 3 : 2;
  if (POPULATION.test(text)) return /chọn lọc|phun thuốc|bị loại|không sinh sản|sống sót/.test(text) ? 3 : /bảng|hình/.test(text) && !/thế hệ/.test(text) ? 1 : 2;
  if (/loại giao tử|số loại/.test(text) && text.length < 180) return 1;
  return text.length < 170 && !CHROMOSOMES.test(text) && !DATA.test(text) ? 1 : 2;
}

export function choiceBiology(text) {
  const works = RATIO.test(text) || POPULATION.test(text) || CHROMOSOMES.test(text) || CHANCE.test(text);
  if (traitsIn(text) >= 2 || (works && text.length > 330)) return 3;
  if (works) return /theo quy luật|của mendel|được gọi là/.test(text) ? 1 : 2;
  return DATA.test(text) || JUDGES.test(text) || APPLIES.test(text) || /số (kiểu gene?|loại|tổ hợp|allele|alen)/.test(text) || text.length > 300 ? 2 : 1;
}

// about: the words before the four statements
export function statementBiology(text, about) {
  const isCross = traitsIn(about) >= 2 || /phép lai|giao phấn|giao phối|f1|f2/.test(about);
  if (CHANCE.test(text)) return isCross && text.length > 90 ? 4 : 3;
  if (/giao phấn|giao phối|tự thụ|lai phân tích|cho (cây|con|các)/.test(text)) return text.length > 130 ? 4 : 3;
  if ((RATIO.test(text) || /\d ?cm/.test(text)) && (isCross || POPULATION.test(about))) return 3;
  if (/kiểu gene? (của|dị hợp|đồng hợp)|không phân li/.test(text)) return 3;
  if (/tối đa|ít nhất|bao nhiêu/.test(text) && /\d/.test(text)) return 2;
  if (/bản đồ di truyền/.test(text) || (isCross && /f1|f2|đời con/.test(text))) return 2;
  return /(^|[ (,.])(vì|do|nên|nếu|khi|hơn|càng|tăng|giảm|suy giảm|cạnh tranh|giống|khác|lần lượt|thứ tự|bậc)(?=[ ,.;:)]|$)/.test(text) || RATIO.test(text) || text.length > 120 ? 2 : 1;
}
