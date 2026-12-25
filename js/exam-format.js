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
};
export const SUBJECT_IDS = Object.keys(SUBJECTS);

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
  return PART_ORDER.every((part) => questions.filter((q) => q.part === part).length === SUBJECTS[subject].parts[part].count);
}

// Official time for a full exam, a proportional share of it otherwise.
export function minutesFor(subject, questions) {
  if (isFullExam(subject, questions)) return SUBJECTS[subject].minutes;
  const points = questions.reduce((sum, q) => sum + SUBJECTS[subject].parts[q.part].points, 0);
  return Math.max(5, Math.ceil((points / 10) * SUBJECTS[subject].minutes));
}
