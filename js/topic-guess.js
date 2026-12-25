// A first guess at the topic from the words of a question. The user can change it. More specific patterns come first.
const RULES = {
  toan: [
    ['xac-suat-co-dieu-kien', /p\s*\(\s*\w\s*[|∣]|biết rằng.*xác suất|xác suất.*biết rằng|dương tính|xác suất có điều kiện/],
    ['to-hop-xac-suat', /xác suất|chọn ngẫu nhiên|gieo|tổ hợp|chỉnh hợp|hoán vị|bao nhiêu cách/],
    ['thong-ke', /mẫu số liệu|tứ phân vị|phương sai|độ lệch chuẩn|khoảng biến thiên|ghép nhóm/],
    ['toa-do-oxyz', /oxyz.*(mặt phẳng|mặt cầu|đường thẳng)|(mặt phẳng|mặt cầu|đường thẳng).*oxyz/],
    ['vecto-khong-gian', /oxyz|vectơ|vector|véc ?tơ/],
    ['nguyen-ham-tich-phan', /nguyên hàm|tích phân|∫|diện tích hình phẳng|khối tròn xoay|parabol|tốc độ|vận tốc/],
    ['toi-uu-thuc-te', /chi phí|lợi nhuận|doanh thu|thấp nhất|góc nhìn|(nhỏ|lớn|ngắn|dài) nhất là bao nhiêu/],
    ['khao-sat-ham-so', /đồng biến|nghịch biến|cực trị|cực đại|cực tiểu|tiệm cận|bảng biến thiên/],
    ['mu-logarit', /log|\bln\b|mũ|lãi suất/],
    ['luong-giac', /\bsin|\bcos|\btan|\bcot|lượng giác/],
    ['day-so', /cấp số|dãy số/],
    ['khao-sat-ham-so', /đồng biến|nghịch biến|cực trị|cực đại|cực tiểu|tiệm cận|đạo hàm|bảng biến thiên|đồ thị|giá trị (lớn|nhỏ) nhất/],
    ['gioi-han', /\blim|giới hạn (của|tại|bên)|liên tục/],
    ['hinh-khong-gian', /hình chóp|lăng trụ|tứ diện|hình lập phương|hình hộp|thể tích/],
  ],
  hoa: [
    ['pin-dien-phan', /điện phân|pin (điện|galvani|zn)|sức điện động|thế điện cực|cathode|anode|acquy/],
    ['phuc-chat', /phức chất|phối tử|nguyên tử trung tâm|chuyển tiếp/],
    ['polymer', /polymer|trùng hợp|trùng ngưng|cao su|nylon|chất dẻo|tơ /],
    ['hop-chat-nitrogen', /amine|amino|peptide|protein|aniline|enzyme|glycine|alanine/],
    ['carbohydrate', /glucose|fructose|saccharose|maltose|tinh bột|cellulose|carbohydrate|saccharide/],
    ['ester-lipid', /ester|chất béo|xà phòng|lipid|triglyceride|acid béo|chất giặt rửa/],
    ['kim-loai-ia-iia', /nước cứng|kiềm thổ|nhóm i{1,2}a|sodium|calcium|magnesium|na2co3|nahco3|caco3/],
    ['dai-cuong-kim-loai', /kim loại|ăn mòn|hợp kim|tách kim loại/],
    ['can-bang-hoa-hoc', /cân bằng|\bph\b|chuẩn độ|hằng số cân bằng/],
    ['nitrogen-sulfur', /ammonia|nh3|hno3|h2so4|sulfur|nitrogen|phân bón/],
    ['alcohol-carbonyl-acid', /alcohol|ethanol|phenol|aldehyde|ketone|carboxylic|acetic|glycerol/],
    ['hydrocarbon', /alkane|alkene|alkyne|benzene|arene|hydrocarbon|phổ khối|phổ hồng ngoại/],
    ['nang-luong-toc-do', /enthalpy|tốc độ phản ứng|xúc tác|oxi hoá|oxi hóa/],
    ['nguyen-tu-lien-ket', /cấu hình electron|bảng tuần hoàn|liên kết|đồng vị/],
  ],
  sinh: [
    ['di-truyen-nguoi', /phả hệ|di truyền người|bệnh di truyền/],
    ['chon-giong', /công nghệ gene|công nghệ gen|tái tổ hợp|plasmid|biến đổi gene|nuôi cấy|giống cây|dòng thuần|nhân bản/],
    ['di-truyen-quan-the', /tần số allele|tần số alen|cân bằng di truyền|hardy|vốn gene/],
    ['quy-luat-di-truyen', /phép lai|kiểu hình|tự thụ|phân li|hoán vị gene|liên kết gene|aabb|kiểu gene/],
    ['di-truyen-nst', /nhiễm sắc thể|nst|thể ba|thể một|đa bội|lệch bội|giảm phân/],
    ['di-truyen-phan-tu', /dna|rna|codon|phiên mã|dịch mã|operon|nucleotide|đột biến gene|ribosome/],
    ['tien-hoa', /tiến hóa|tiến hoá|chọn lọc tự nhiên|hình thành loài|hóa thạch|hoá thạch|tương đồng|tương tự|trôi dạt/],
    ['sinh-thai-quan-xa', /quần xã|chuỗi thức ăn|lưới thức ăn|diễn thế|ổ sinh thái|cộng sinh|hội sinh|loài ưu thế/],
    ['he-sinh-thai', /hệ sinh thái|sinh quyển|chu trình|dòng năng lượng|bậc dinh dưỡng|bảo tồn|khu sinh học/],
    ['sinh-thai-quan-the', /quần thể|mật độ|giới hạn sinh thái|nhân tố sinh thái|kích thước/],
    ['thuc-vat', /quang hợp|thoát hơi nước|khí khổng|\blá\b|\brễ\b|mạch gỗ|hướng sáng|auxin/],
    ['dong-vat', /hô hấp|tuần hoàn|huyết áp|tiêu hóa|tiêu hoá|hormone|thần kinh|miễn dịch|máu/],
    ['te-bao-vi-sinh', /vi khuẩn|virus|tế bào|vi sinh/],
  ],
};

export function guessTopic(subject, words) {
  const text = words.toLowerCase();
  return RULES[subject].find(([, pattern]) => pattern.test(text))?.[0] || 'khac';
}
