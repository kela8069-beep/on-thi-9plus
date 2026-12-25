// Where an exam comes from, read from its title: used to mark exams from places the user trusts
// and to join the copies of one exam that several sites posted.
import { kindOf, plainText } from './exam-kind.js';

// "Sở" alone stands for every province. The user can change this list; no ranking of provinces was found to base it on.
export const DEFAULT_PLACES = 'Sở, Chuyên KHTN, Chuyên Sư phạm, Chuyên Vinh, Chuyên Phan Bội Châu, Chuyên Lam Sơn';

const SAME_NAME = [[/\bkhoa hoc tu nhien\b/g, 'khtn'], [/\b(?:dai hoc|dh) ?(?:su pham|sp)\b|\bdhsp\b/g, 'su pham'], [/\b(?:dai hoc|dh)\b/g, ''], [/\b(?:tphcm|hcm)\b/g, 'ho chi minh'], [/\b(?:tp|thanh pho|tinh) /g, '']];
const words = (text) => SAME_NAME.reduce((t, [from, to]) => t.replace(from, to), plainText(text).replace(/[^a-z0-9]+/g, ' ')).replace(/\s+/g, ' ').trim();
const END = /\s*(?:\(|\[|mã(?:\s+đề|\s+môn)?\s|mã$|lần\s+\d|đợt\s+\d|có\s+(?:đáp|lời|mã|hướng)|năm\s+(?:học\s+)?\d|20\d\d|đề\s+số|môn\s|ngày\s+\d).*$/;

// "bo", "so ha tinh", "chuyen phan boi chau nghe an", "le xoay phu tho", or "" when the title names no place.
export function placeOf(title) {
  const t = title.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  if (/cấu trúc|ôn tập|tham khảo theo/.test(t)) return '';       // practice sets "in the style of" some place
  if (/(?:^|\s)bộ\s+(?:gd|giáo dục)/.test(t)) return 'bo';
  const office = /(?:^|\s)sở\s+(?:(?:gd\s*(?:&|-|và)?\s*đt|gdđt|giáo dục(?:\s+(?:và|&)\s+đào tạo)?)\s+)?(.+)$/.exec(t);
  if (office) return `so ${words(office[1].replace(END, ''))}`.trim();
  const school = /(?:^|\s)((?:cụm|liên trường|trường|thpt|chuyên)\s.+)$/.exec(t.replace(/tốt nghiệp thpt(?:\s*(?:qg|quốc gia))?|(?:thi|tn)\s+thpt(?:\s*(?:qg|quốc gia))?|thptqg/g, ' '));
  // "THPT Số 1 …" keeps its "thpt", so it is not taken for a Sở.
  return school ? words(school[1].replace(END, '')).replace(/\b(?:truong|thpt|thcs|qg|va)\b/g, '').replace(/\s+/g, ' ').trim().replace(/^so\b/, 'thpt so') : '';
}

export function isTrusted(place, list) {
  if (!place) return false;
  if (place === 'bo') return true;
  return String(list).split(/[,;\n]/).map(words).filter(Boolean)
    .some((wanted) => (/^so\b/.test(wanted) ? `${place} `.startsWith(`${wanted} `) : ` ${place} `.includes(` ${wanted} `)));
}

const roundOf = (title) => /(?:lần|đợt)\s+(\d)/.exec(title.normalize('NFC').toLowerCase())?.[1] || '';

// One entry per exam, newest first: { ...newest copy, copies, hosts, trusted }.
export function joinCopies(items, list = DEFAULT_PLACES) {
  const groups = new Map();
  for (const item of [...items].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))) {
    const place = placeOf(item.title);
    const key = place ? [item.subject, kindOf(item.title), place, roundOf(item.title)].join('|') : item.url;
    if (!groups.has(key)) groups.set(key, { ...item, term: kindOf(item.title), trusted: isTrusted(place, list), copies: [] });
    groups.get(key).copies.push(item);
  }
  return [...groups.values()].map((g) => ({ ...g, hosts: [...new Set(g.copies.map((c) => c.host))] }));
}

// Exams worth showing first: trusted places, then exams that several sites posted, then the newest.
export const byInterest = (a, b) => (b.trusted - a.trusted) || (Math.min(b.hosts.length, 2) - Math.min(a.hosts.length, 2)) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

// Months when schools hold their term tests: these exams then come before the mock exams.
export const isTestSeason = (day) => [12, 1, 4, 5].includes(Number(day.slice(5, 7)));
