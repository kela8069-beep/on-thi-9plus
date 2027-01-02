// How hard a question of maths is. Nearly all of them are calculations, so it is what is calculated that tells the levels apart.
// Every text comes in plain form: small letters, single spaces, no number of the question.
// about: the words before the four statements of a true/false question.

const BEST = /(lớn|nhỏ|ngắn|dài|nhanh|cao|thấp|ít|nhiều) nhất|tối (đa|thiểu|ưu)/;
const BEST_OF_FUNCTION = /giá trị (lớn|nhỏ) nhất (và giá trị (lớn|nhỏ) nhất )?(của|trên)/;
const SHAPES = /parabol|elip|(hình|khối|mặt) (nón|trụ|cầu|chóp|tròn|quạt|thang|lục giác)|nửa đường tròn|tấm (bìa|tôn|kính|gỗ|thép)|(chiếc|cái|cây) thang|mái che/;
const MONEY = /chi phí|lợi nhuận|doanh thu|đồng\/|(nghìn|triệu|tỉ|tỷ) đồng|giá (bán|vé|thuê)/;
const ARRANGING = /bao nhiêu cách|số cách|cách (xếp|chọn|tô|sắp|chia|điền)|xác suất/;
const STATISTICS = /trung vị|tứ phân vị|phương sai|độ lệch chuẩn|(số|giá trị|điểm|chiều cao|cân nặng|khối lượng|thời gian)( \S+)? trung bình|trung bình cộng|mốt của/;
const COUNTED_STATISTICS = /khoảng biến thiên|cỡ mẫu|nhóm chứa/;
const SOLID = /hình (lập phương|hộp|chóp|lăng trụ)|lăng trụ|tứ diện/;
const IN_SPACE = /góc|cosin|côsin|khoảng cách|độ dài|thể tích|diện tích/;
const ANGLE = /cos|côsin|góc (giữa|hợp|tạo|\S+ (bằng|=))|số đo/;
const ONE_FORMULA = /(độ dài|tọa độ) (của )?(vectơ|đoạn|điểm)|tích vô hướng|vuông góc với/;
// "a + 2b + 3c": unknown numbers to be found first
const UNKNOWNS = /(^|[^\p{L}\d])\d*[a-dm-nx-z]₀?\s*[+−–-]\s*\d*[a-dm-nx-z](?![\p{L}])/u;
const DERIVATIVE = /[fyg] ?['’′]/;
const BETWEEN_POINTS = /^(độ dài|khoảng cách|tọa độ)[^.]{0,60}$/;
const READ_OFF = /bảng biến thiên|bảng xét dấu|đồ thị|đường cong/;
const JUDGES = /(phát biểu|khẳng định|mệnh đề|kết luận|nhận định) nào/;
const MONOTONE = /(đồng|nghịch) biến trên/;
const EXTREMA = /cực (đại|tiểu|trị)/;
const BOTH_EXTREMA = /cực tiểu.*cực đại|cực đại.*cực tiểu|(hai|các|ba) điểm cực trị/;
const OPTIMUM = /(để|khi|thì|hỏi) .*nhất|nhất (thì|là|khi|của (bể|khối|phần|chuyến|công ty|doanh nghiệp))/;

export function shortMaths(text) {
  if (ARRANGING.test(text)) return text.length > 300 ? 4 : 3;
  if (BEST.test(text)) return BEST_OF_FUNCTION.test(text) && text.length < 190 ? 2 : SHAPES.test(text) || (text.length > 330 && !MONEY.test(text)) ? 4 : 3;
  if (ONE_FORMULA.test(text) && text.length < 150 && !SOLID.test(text)) return 1;
  if (STATISTICS.test(text)) return 2;
  if (/tham số|giá trị nguyên|tốc độ thay đổi|nguyên hàm|tích phân|parabol/.test(text)) return 3;
  if (IN_SPACE.test(text)) return text.length > 130 ? 3 : 2;
  return text.length > 480 ? 3 : 2;
}

export function choiceMaths(text) {
  if (/tham số|giá trị nguyên|sao cho|biết (rằng|f)/.test(text)) return text.length > 200 ? 3 : 2;
  if (JUDGES.test(text) || STATISTICS.test(text) || /bao nhiêu (số|đường|giá trị|nghiệm)|số (đường|nghiệm|giá trị)/.test(text)) return 2;
  if (COUNTED_STATISTICS.test(text) || (/diện tích đáy/.test(text) && /chiều cao/.test(text))) return 1;
  if (READ_OFF.test(text) && !DERIVATIVE.test(text)) return 1;
  if (SOLID.test(text)) return ANGLE.test(text) || /tích vô hướng|khoảng cách|thể tích|tính/.test(text) ? 2 : 1;
  if (BEST.test(text) || ANGLE.test(text) || /khoảng cách|xác suất|tích phân|diện tích|thể tích|bán kính|cách đều/.test(text)) return 2;
  return text.length > 260 ? 2 : 1;
}

export function statementMaths(text, about) {
  const hasPoints = /oxyz|tọa độ/.test(about);
  if (/hình (bình hành|vuông|chữ nhật)|trọng tâm/.test(text)) return 2;
  if (/sao cho|tham số|giá trị nguyên|khi và chỉ khi|ngoại tiếp|nhị diện/.test(text)) return text.length > 200 ? 4 : 3;
  if (UNKNOWNS.test(text) && /=/.test(text) && !/phương trình|hàm số|đường thẳng|tiệm cận/.test(text)) return 3;
  if (OPTIMUM.test(text) && !BEST_OF_FUNCTION.test(text)) return text.length > 200 ? 4 : 3;
  if (/xác suất/.test(text)) return text.length > 60 ? 3 : 2;
  // A function to be set up from a story
  if (/thể tích|quãng đường|hàm (lợi nhuận|chi phí|doanh thu)/.test(text) || (about.length > 250 && /^(hàm số )?\p{L} ?\( ?[xtvh] ?\) ?=/u.test(text))) return 3;
  if (ANGLE.test(text)) return SOLID.test(about) && !hasPoints ? 3 : 2;
  if (hasPoints && BETWEEN_POINTS.test(text)) return 1;
  if (EXTREMA.test(text)) return BOTH_EXTREMA.test(text) || DERIVATIVE.test(about) ? 2 : 1;
  if (COUNTED_STATISTICS.test(text) || (MONOTONE.test(text) && text.length < 80 && !DERIVATIVE.test(about)) || /^đạo hàm/.test(text)) return 1;
  if ([BEST, STATISTICS, IN_SPACE].some((sign) => sign.test(text)) || /tiệm cận xiên|phương trình |vuông|(vận|gia) tốc|luôn (tăng|giảm)|lực |lần lượt/.test(text)) return 2;
  // A product of two vectors, a number to be found from the story
  if (/(^|\s)\p{L}{2}(′|')? ?\.? ?\p{L}{2}(′|')? ?\.? ?=/u.test(text) || /^\p{L} ?= ?[\d,.]+/u.test(text)) return 2;
  return text.length > 110 ? 2 : 1;
}
