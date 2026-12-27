// Which subject an exam belongs to, from the words of its questions. A name or a heading can mislead: "Khánh Hòa", "toàn trường", or no subject at all.
const WORDS = {
  toan: /hàm số|đạo hàm|nguyên hàm|tích phân|tiệm cận|cực trị|cực đại|cực tiểu|đồng biến|nghịch biến|oxyz|vect(?:ơ|or)|véc ?tơ|mặt phẳng|mặt cầu|đường thẳng|hình chóp|lăng trụ|tứ diện|xác suất|phương trình|cấp số|logarit|\blog|tứ phân vị|phương sai|độ lệch chuẩn|khoảng biến thiên|ghép nhóm|tam giác|\bf\s*\(\s*x|tập xác định|số thực|số nguyên/,
  ly: /từ trường|cảm ứng từ|từ thông|nam châm|điện trở|dòng điện|hiệu điện thế|suất điện động cảm ứng|điện áp|khí l[íý] tưởng|nhiệt lượng|nhiệt dung|nhiệt nóng chảy|nhiệt hóa hơi|nội năng|áp suất|đẳng (?:nhiệt|áp|tích)|vận tốc|gia tốc|động năng|hạt nhân|phóng xạ|bán rã|nucleon|dao động|bước sóng|giao thoa|sóng điện từ|điện trường|điện tích|tụ điện|vật l[íý]|lực từ/,
  hoa: /nguyên tử|electron|orbital|nguyên tố|đồng vị|bảng tuần hoàn|liên kết (?:ion|cộng hóa trị|cộng hoá trị)|amin(?:e|o)|ester|peptide|polymer|carbohydrate|saccharose|maltose|fructose|cellulose|tinh bột|alkane|alkene|alkyne|alcohol|phenol|aldehyde|ketone|aniline|benzene|xà phòng|chất béo|dung dịch|kết tủa|\bmol\b|cation|anion|cathode|anode|điện phân|ăn mòn|hợp kim|kim loại|phức chất|phối tử|phản ứng|\boxide|chloride|hydroxide|sulfate|carbonate|hóa học|hoá học|công thức cấu tạo|đồng phân|nhiệt độ sôi|hcl|naoh|h\s*2\s*so\s*4|hno\s*3|nacl|ch\s*3|cooh/,
  sinh: /\bgenes?\b|\bgen\b|allele|alen|nhiễm sắc thể|\bnst\b|kiểu hình|kiểu gen|\bdna\b|\brna\b|mrna|codon|nucleotide|phiên mã|dịch mã|operon|quần thể|quần xã|\bloài\b|tế bào|phép lai|đột biến|hệ sinh thái|sinh vật|sinh thái|tiến h[óo][áa]|chọn lọc tự nhiên|phả hệ|thức ăn|di truyền|cơ thể|ribosome|nhân đôi/,
};
// Subjects only studied for the tests at school. They have to stand out against all the others, so these words cannot take an exam away from a main subject.
const SCHOOL_WORDS = {
  su: /khởi nghĩa|kháng chiến|chiến dịch|cách mạng tháng|thực dân|đế quốc|asean|liên hợp quốc|chiến tranh|hồ chí minh|nguyễn ái quốc|nguyễn tất thành|hiệp định|giải phóng dân tộc|công cuộc đổi mới|chủ nghĩa xã hội|xã hội chủ nghĩa|thuộc địa|ngoại giao|đối ngoại|đảng cộng sản|việt minh|phong trào|độc lập dân tộc|trật tự thế giới|liên xô/,
  dia: /địa hình|gió mùa|khí hậu|đồng bằng|trung du|duyên hải|tây nguyên|đông nam bộ|cơ cấu (?:kinh tế|ngành|lao động|dân số)|lượng mưa|đô thị|dân số|dân cư|nông nghiệp|công nghiệp|th[ủu][ỷy]? sản|biển đông|atlat|tỉ trọng|vùng kinh tế|xuất khẩu|du lịch|sông ngòi|nước ta|giao thông/,
  ktpl: /bảo hiểm|an sinh xã hội|doanh nghiệp|kinh doanh|tăng trưởng kinh tế|phát triển kinh tế|hội nhập kinh tế|công dân|pháp luật|thu chi|nghĩa vụ|luật quốc tế|nộp thuế|hôn nhân|quyền sở hữu|tài sản|điều ước|lợi nhuận|khởi nghiệp|chi tiêu/,
  tin: /\bhtml\b|\bcss\b|trí tuệ nhân tạo|\bai\b|giao thức|router|\bswitch\b|địa chỉ ip|\btcp\b|trang web|website|phần mềm|cơ sở dữ liệu|python|học máy|mạng xã hội|máy tính|lập trình|internet|khoa học dữ liệu|trình duyệt/,
  cn: /lưới điện|nhà máy điện|điện tử|transistor|diode|đi[- ]?ốt|khuếch đại|vi điều khiển|arduino|cổng logic|tín hiệu|trồng rừng|chăm sóc rừng|lâm nghiệp|nuôi trồng|thức ăn thủy sản|tủ điện|aptomat|hệ thống điện|linh kiện|kĩ thuật điện/,
};
const ENOUGH = 6;       // lines of the subject before the app dares to say
const CLEARLY = 2;      // times as many as the next subject

// lines: texts of the paper. Returns the lines of each subject, most first.
export function subjectScores(lines, words = WORDS) {
  const low = lines.map((l) => l.normalize('NFC').toLowerCase());
  return Object.entries(words).map(([id, own]) => [id, low.filter((l) => own.test(l)).length]).sort((a, b) => b[1] - a[1]);
}

// enough: for a few single questions one line has to do. That is right for about 7 in 10 of them and hardly ever wrong.
export function guessSubject(lines, enough = ENOUGH) {
  const [[first, most], [, next]] = subjectScores(lines);
  const [[school, own], [, other]] = subjectScores(lines, SCHOOL_WORDS);
  if (enough >= ENOUGH) {
    if (own >= enough && own >= most * CLEARLY && own >= other * 1.4) return school;
    if (own > most) return null;
  }
  return most >= enough && most >= next * CLEARLY ? first : null;
}
