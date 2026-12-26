// Which subject an exam belongs to, from the words of its questions. A name or a heading can mislead: "Khánh Hòa", "toàn trường", or no subject at all.
const WORDS = {
  toan: /hàm số|đạo hàm|nguyên hàm|tích phân|tiệm cận|cực trị|cực đại|cực tiểu|đồng biến|nghịch biến|oxyz|vect(?:ơ|or)|véc ?tơ|mặt phẳng|mặt cầu|đường thẳng|hình chóp|lăng trụ|tứ diện|xác suất|phương trình|cấp số|logarit|\blog|tứ phân vị|phương sai|độ lệch chuẩn|khoảng biến thiên|ghép nhóm|tam giác|\bf\s*\(\s*x|tập xác định|số thực|số nguyên/,
  ly: /từ trường|cảm ứng từ|từ thông|nam châm|điện trở|dòng điện|hiệu điện thế|suất điện động cảm ứng|điện áp|khí l[íý] tưởng|nhiệt lượng|nhiệt dung|nhiệt nóng chảy|nhiệt hóa hơi|nội năng|áp suất|đẳng (?:nhiệt|áp|tích)|vận tốc|gia tốc|động năng|hạt nhân|phóng xạ|bán rã|nucleon|dao động|bước sóng|giao thoa|sóng điện từ|điện trường|điện tích|tụ điện|vật l[íý]|lực từ/,
  hoa: /nguyên tử|electron|orbital|nguyên tố|đồng vị|bảng tuần hoàn|liên kết (?:ion|cộng hóa trị|cộng hoá trị)|amin(?:e|o)|ester|peptide|polymer|carbohydrate|saccharose|maltose|fructose|cellulose|tinh bột|alkane|alkene|alkyne|alcohol|phenol|aldehyde|ketone|aniline|benzene|xà phòng|chất béo|dung dịch|kết tủa|\bmol\b|cation|anion|cathode|anode|điện phân|ăn mòn|hợp kim|kim loại|phức chất|phối tử|phản ứng|\boxide|chloride|hydroxide|sulfate|carbonate|hóa học|hoá học|công thức cấu tạo|đồng phân|nhiệt độ sôi|hcl|naoh|h\s*2\s*so\s*4|hno\s*3|nacl|ch\s*3|cooh/,
  sinh: /\bgenes?\b|\bgen\b|allele|alen|nhiễm sắc thể|\bnst\b|kiểu hình|kiểu gen|\bdna\b|\brna\b|mrna|codon|nucleotide|phiên mã|dịch mã|operon|quần thể|quần xã|\bloài\b|tế bào|phép lai|đột biến|hệ sinh thái|sinh vật|sinh thái|tiến h[óo][áa]|chọn lọc tự nhiên|phả hệ|thức ăn|di truyền|cơ thể|ribosome|nhân đôi/,
};
const ENOUGH = 6;       // lines of the subject before the app dares to say
const CLEARLY = 2;      // times as many as the next subject

// lines: texts of the paper. Returns the lines of each subject, most first.
export function subjectScores(lines) {
  const low = lines.map((l) => l.normalize('NFC').toLowerCase());
  return Object.entries(WORDS).map(([id, words]) => [id, low.filter((l) => words.test(l)).length]).sort((a, b) => b[1] - a[1]);
}

// enough: for a few single questions one line has to do. That is right for about 7 in 10 of them and hardly ever wrong.
export function guessSubject(lines, enough = ENOUGH) {
  const [[first, most], [, next]] = subjectScores(lines);
  return most >= enough && most >= next * CLEARLY ? first : null;
}
