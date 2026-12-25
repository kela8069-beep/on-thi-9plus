// The kind of an exam, read from its title, so exams can be filtered without asking the user to tag them.
export const KINDS = { gk1: 'Giữa kì 1', ck1: 'Cuối kì 1', gk2: 'Giữa kì 2', ck2: 'Cuối kì 2', thu: 'Khảo sát, thi thử', khac: 'Đề khác' };

export const plainText = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

// Every word has to be in the title, in any order, with or without accents. "hk1" and "cuối kỳ 1" find "Cuối học kì 1".
const spelled = (s) => plainText(s).replace(/\b(g|c|h)k(?:i(?=\s*[12i]))?\s*(1|2|ii|i)\b/g, (_, k, n) => `${{ g: 'giua ', c: 'cuoi ', h: '' }[k]}ki ${n.length === 2 || n === '2' ? 2 : 1}`).replace(/\bky\b/g, 'ki');
export function titleMatches(title, text) {
  const t = spelled(title);
  return spelled(text).split(/[\s,]+/).every((w) => (/^\d+$/.test(w) ? (t.match(/\d+/g) || []).includes(w) : t.includes(w)));
}

export function kindOf(title) {
  const t = plainText(title);
  // "HK1", "HKI", "GKI 2", "học kì II", "cuối kỳ 1". A year after "kì" is not a term.
  const term = /(?:\b(?:gki|cki|hki|gk|ck|hk)|\bk[iy])\s*(2|ii|1|i)(?![a-z0-9])/.exec(t)?.[1];
  if (term) return `${/\bgiua\b|\bgk/.test(t) ? 'gk' : 'ck'}${term === '2' || term === 'ii' ? 2 : 1}`;
  return /thi thu|khao sat|on thi|tot nghiep|\btn ?thpt|minh hoa|tham khao|\blan \d/.test(t) ? 'thu' : 'khac';
}

const WEEK = 7 * 24 * 60 * 60 * 1000;
export const isRecent = (pack, now = Date.now()) => now - pack.addedAt < WEEK;
