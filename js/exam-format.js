// Exam structure (Quyết định 764/QĐ-BGDĐT) and the topic list of each subject.

export const PARTS = {
  choice: 'Trắc nghiệm',
  truefalse: 'Đúng/Sai',
  short: 'Trả lời ngắn',
};
export const PART_ORDER = ['choice', 'truefalse', 'short'];

// Points for a true/false question by number of statements answered correctly.
export const TRUE_FALSE_POINTS = [0, 0.1, 0.25, 0.5, 1];

const science = {
  minutes: 50,
  parts: {
    choice: { count: 18, points: 0.25 },
    truefalse: { count: 4, points: 1 },
    short: { count: 6, points: 0.25 },
  },
};

// Studied only for the tests at school, in the middle and at the end of a term: no part of the total, no official paper to compare with.
const recall = { minutes: 45, isSchool: true, parts: { choice: { count: 24, points: 0.25 }, truefalse: { count: 4, points: 1 }, short: { count: 0, points: 0.25 } } };
const FULL_AT_SCHOOL = 12;      // questions; every school makes its own papers, so a shorter one counts as practice

export const SUBJECTS = {
  toan: {
    name: 'Toán',
    minutes: 90,
    parts: {
      choice: { count: 12, points: 0.25 },
      truefalse: { count: 4, points: 1 },
      short: { count: 6, points: 0.5 },
    },
    topics: {
      'khao-sat-ham-so': 'Đạo hàm và khảo sát hàm số',
      'nguyen-ham-tich-phan': 'Nguyên hàm, tích phân',
      'vecto-khong-gian': 'Vectơ trong không gian',
      'toa-do-oxyz': 'Mặt phẳng, đường thẳng, mặt cầu Oxyz',
      'thong-ke': 'Thống kê mẫu số liệu ghép nhóm',
      'xac-suat-co-dieu-kien': 'Xác suất có điều kiện',
      'mu-logarit': 'Mũ và logarit',
      'luong-giac': 'Lượng giác',
      'day-so': 'Dãy số, cấp số cộng, cấp số nhân',
      'gioi-han': 'Giới hạn, hàm số liên tục',
      'hinh-khong-gian': 'Hình học không gian lớp 11',
      'to-hop-xac-suat': 'Tổ hợp và xác suất',
      'toi-uu-thuc-te': 'Bài toán thực tế, tối ưu',
      khac: 'Chuyên đề khác',
    },
  },
  ly: {
    name: 'Lý',
    ...science,
    topics: {
      'vat-li-nhiet': 'Vật lí nhiệt',
      'khi-li-tuong': 'Khí lí tưởng',
      'tu-truong': 'Từ trường, lực từ',
      'cam-ung-dien-tu': 'Cảm ứng điện từ, điện xoay chiều, sóng điện từ',
      'hat-nhan': 'Hạt nhân, phóng xạ, năng lượng hạt nhân',
      'dao-dong': 'Dao động',
      song: 'Sóng, giao thoa, sóng dừng',
      'dien-truong': 'Điện trường, tụ điện',
      'mach-dien': 'Dòng điện, mạch điện',
      'co-hoc': 'Cơ học lớp 10',
      'thuc-nghiem': 'Thí nghiệm, đồ thị, sai số',
      khac: 'Chuyên đề khác',
    },
  },
  hoa: {
    name: 'Hóa',
    ...science,
    topics: {
      'ester-lipid': 'Ester, lipid, xà phòng',
      carbohydrate: 'Carbohydrate',
      'hop-chat-nitrogen': 'Amine, amino acid, peptide, protein',
      polymer: 'Polymer',
      'pin-dien-phan': 'Pin điện và điện phân',
      'dai-cuong-kim-loai': 'Đại cương kim loại',
      'kim-loai-ia-iia': 'Kim loại nhóm IA, IIA',
      'phuc-chat': 'Kim loại chuyển tiếp và phức chất',
      'can-bang-hoa-hoc': 'Cân bằng hóa học, pH',
      'nitrogen-sulfur': 'Nitrogen và sulfur',
      hydrocarbon: 'Đại cương hữu cơ, hydrocarbon',
      'alcohol-carbonyl-acid': 'Alcohol, phenol, carbonyl, acid',
      'nguyen-tu-lien-ket': 'Nguyên tử, bảng tuần hoàn, liên kết',
      'nang-luong-toc-do': 'Năng lượng, tốc độ phản ứng, oxi hóa khử',
      'thuc-nghiem': 'Thí nghiệm, quy trình thực tế',
      khac: 'Chuyên đề khác',
    },
  },
  sinh: {
    name: 'Sinh',
    ...science,
    topics: {
      'di-truyen-phan-tu': 'Di truyền phân tử',
      'di-truyen-nst': 'Di truyền nhiễm sắc thể, đột biến',
      'quy-luat-di-truyen': 'Quy luật di truyền',
      'di-truyen-quan-the': 'Di truyền quần thể',
      'di-truyen-nguoi': 'Di truyền người, phả hệ',
      'chon-giong': 'Chọn giống, công nghệ gene',
      'tien-hoa': 'Tiến hóa',
      'sinh-thai-quan-the': 'Môi trường và quần thể',
      'sinh-thai-quan-xa': 'Quần xã sinh vật',
      'he-sinh-thai': 'Hệ sinh thái, sinh quyển, bảo tồn',
      'thuc-vat': 'Sinh lí thực vật',
      'dong-vat': 'Sinh lí động vật',
      'te-bao-vi-sinh': 'Tế bào, vi sinh vật',
      khac: 'Chuyên đề khác',
    },
  },
  su: {
    name: 'Sử',
    ...recall,
    topics: {
      'chien-tranh-lanh': 'Thế giới trong và sau Chiến tranh lạnh',
      asean: 'ASEAN',
      'cach-mang-thang-tam': 'Cách mạng tháng Tám 1945',
      'khang-chien-phap': 'Kháng chiến chống Pháp 1945-1954',
      'khang-chien-my': 'Kháng chiến chống Mỹ 1954-1975',
      'bao-ve-to-quoc': 'Bảo vệ Tổ quốc sau tháng 4/1975',
      'doi-moi': 'Công cuộc Đổi mới từ 1986',
      'doi-ngoai': 'Lịch sử đối ngoại Việt Nam',
      'ho-chi-minh': 'Hồ Chí Minh trong lịch sử Việt Nam',
      khac: 'Chuyên đề khác',
    },
  },
  dia: {
    name: 'Địa',
    ...recall,
    parts: { choice: { count: 18, points: 0.25 }, truefalse: { count: 4, points: 1 }, short: { count: 6, points: 0.25 } },
    topics: {
      'tu-nhien': 'Vị trí địa lí, thiên nhiên Việt Nam',
      'dan-cu': 'Dân số, lao động, đô thị hóa',
      'chuyen-dich': 'Chuyển dịch cơ cấu kinh tế',
      'nong-nghiep': 'Nông, lâm nghiệp, thủy sản',
      'cong-nghiep': 'Công nghiệp',
      'dich-vu': 'Dịch vụ, giao thông, du lịch',
      'vung-kinh-te': 'Các vùng kinh tế',
      'bien-dao': 'Biển đảo, Biển Đông',
      'so-lieu': 'Tính toán, bảng số liệu, biểu đồ',
      khac: 'Chuyên đề khác',
    },
  },
  ktpl: {
    name: 'KTPL',
    ...recall,
    topics: {
      'tang-truong': 'Tăng trưởng và phát triển kinh tế',
      'hoi-nhap': 'Hội nhập kinh tế quốc tế',
      'bao-hiem': 'Bảo hiểm và an sinh xã hội',
      'kinh-doanh': 'Lập kế hoạch kinh doanh',
      'doanh-nghiep': 'Trách nhiệm xã hội của doanh nghiệp',
      'thu-chi': 'Quản lí thu chi trong gia đình',
      'quyen-kinh-te': 'Quyền, nghĩa vụ công dân về kinh tế',
      'quyen-xa-hoi': 'Quyền, nghĩa vụ công dân về văn hóa, xã hội',
      'luat-quoc-te': 'Luật quốc tế',
      khac: 'Chuyên đề khác',
    },
  },
  tin: {
    name: 'Tin',
    ...recall,
    topics: {
      'tri-tue-nhan-tao': 'Trí tuệ nhân tạo, học máy',
      mang: 'Mạng máy tính và Internet',
      'dao-duc-so': 'Ứng xử trong không gian số',
      'trang-web': 'HTML, CSS, tạo trang web',
      'du-lieu': 'Dữ liệu, cơ sở dữ liệu',
      'lap-trinh': 'Thuật toán, lập trình',
      'huong-nghiep': 'Hướng nghiệp với tin học',
      khac: 'Chuyên đề khác',
    },
  },
  cn: {
    name: 'Công nghệ',
    ...recall,
    topics: {
      'he-thong-dien': 'Hệ thống điện quốc gia, sản xuất điện',
      'dien-gia-dinh': 'Điện trong gia đình, an toàn điện',
      'linh-kien': 'Linh kiện điện tử',
      'dien-tu-tuong-tu': 'Điện tử tương tự',
      'dien-tu-so': 'Điện tử số, vi điều khiển',
      'lam-nghiep': 'Lâm nghiệp',
      'thuy-san': 'Thủy sản',
      khac: 'Chuyên đề khác',
    },
  },
};
export const SUBJECT_IDS = Object.keys(SUBJECTS);
export const isSchool = (id) => !!SUBJECTS[id]?.isSchool;
export const MAIN_IDS = SUBJECT_IDS.filter((id) => !isSchool(id));
export const SCHOOL_IDS = SUBJECT_IDS.filter(isSchool);

// Shown until the user picks subjects in Cài đặt.
export const DEFAULT_SUBJECTS = ['toan', 'hoa', 'sinh'];
export const subjectNames = (ids) => ids.map((s) => SUBJECTS[s].name).join(', ');

export const REASONS = {
  'kien-thuc': 'Hổng kiến thức',
  'tinh-nham': 'Tính nhầm',
  'doc-au': 'Đọc sót đề',
  'het-gio': 'Hết giờ',
  'chua-chac': 'Chưa chắc chắn',
};

export const topicName = (subject, topic) => SUBJECTS[subject].topics[topic] || SUBJECTS[subject].topics.khac;

export function isFullExam(subject, questions) {
  if (isSchool(subject)) return questions.length >= FULL_AT_SCHOOL;
  return PART_ORDER.every((part) => questions.filter((q) => q.part === part).length === SUBJECTS[subject].parts[part].count);
}

// Official time for a full exam, a proportional share of it otherwise. A school exam often has essay questions too, which are not in the app.
export function minutesFor(subject, questions) {
  if (!isSchool(subject) && isFullExam(subject, questions)) return SUBJECTS[subject].minutes;
  const points = questions.reduce((sum, q) => sum + SUBJECTS[subject].parts[q.part].points, 0);
  return Math.max(5, Math.ceil((isSchool(subject) ? Math.min(1, points / 10) : points / 10) * SUBJECTS[subject].minutes));
}
