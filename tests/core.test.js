// Open /tests/ in the preview. Pure functions only; nothing here touches saved data.
import { SUBJECTS, isFullExam, minutesFor } from '../js/exam-format.js';
import { normalizeShort, scoreQuestion } from '../js/scoring.js';
import { afterReview, firstStep, isDue } from '../js/schedule.js';
import { addDays, daysBetween } from '../js/dates.js';
import { compare } from './toan-01.check.js';
import { findAnswers, paperCode, textLines } from '../js/answer-reader.js';
import { solveCard } from '../js/solutions.js';
import { guessLevel, guessLevelAlone } from '../js/level-guess.js';
import { SHOW, readChoices, readShorts, readTrueFalse, showTrueFalse } from '../js/answer-key.js';
import { paperKind } from '../js/news.js';
import { dailyQuestions } from '../js/daily.js';
import { guessTopic } from '../js/topic-guess.js';
import { checkPack, isSolved } from '../js/pack.js';
import { expectedMs, isSlow, ownLevel, rateExam, showTime, splitByLevel } from '../js/level.js';
import { pickQuestions } from '../js/runs.js';
import { averageScore, hardForMe, lossesByLevel, lossesByTopic, planToday } from '../js/stats.js';

const lines = [];
let failed = 0;
const is = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  lines.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` | got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

for (const [id, s] of Object.entries(SUBJECTS)) is(`${id} adds up to 10`, Object.values(s.parts).reduce((t, p) => t + p.count * p.points, 0), 10);

const tf = { part: 'truefalse', statements: [true, false, true, true].map((answer) => ({ text: 'x', answer })) };
const tfPoints = (a) => scoreQuestion('toan', tf, a).points;
is('true/false 4 right', tfPoints([true, false, true, true]), 1);
is('true/false 3 right', tfPoints([true, false, true, false]), 0.5);
is('true/false 2 right', tfPoints([true, false, false, false]), 0.25);
is('true/false 1 right', tfPoints([true, null, null, null]), 0.1);
is('true/false blank', tfPoints(null), 0);
is('short answer Toán', scoreQuestion('toan', { part: 'short', answer: '0,71' }, '0.71').points, 0.5);
is('short answer Sinh', scoreQuestion('sinh', { part: 'short', answer: '25' }, ' 25 ').points, 0.25);
is('choice wrong', scoreQuestion('hoa', { part: 'choice', answer: 'A' }, 'B').points, 0);
is('minus signs and zeros', normalizeShort('−2,50'), normalizeShort('-2.5'));
is('blank is not zero', scoreQuestion('toan', { part: 'short', answer: '0' }, '').correct, false);

is('add days across a year', addDays('2026-12-31', 1), '2027-01-01');
is('days to the exam', daysBetween('2026-12-25', '2027-06-11'), 168);
let card = { ...firstStep('2027-01-01') };
const seen = [card.dueOn];
while (!card.mastered) { card = afterReview(card, true, card.dueOn); if (card.dueOn) seen.push(card.dueOn); }
is('review after 1, 3, 7, 21 days', seen, ['2027-01-02', '2027-01-05', '2027-01-12', '2027-02-02']);
const again = afterReview({ step: 2, dueOn: '2027-01-12' }, false, '2027-01-12');
is('wrong again starts over', [again.step, again.dueOn], [0, '2027-01-13']);
is('mastered is never due', isDue(card, '2030-01-01'), false);

const questions = ['choice', 'truefalse', 'short'].flatMap((part) => Array.from({ length: SUBJECTS.toan.parts[part].count }, (_, i) => ({ id: `${part}${i}`, part, topic: 'mu-logarit' })));
is('full exam', [isFullExam('toan', questions), minutesFor('toan', questions)], [true, 90]);
is('part of an exam', isFullExam('toan', questions.slice(1)), false);

const good = { format: 'on-thi-9plus/1', id: 'p', subject: 'toan', title: 'T', questions: [{ id: '1', part: 'choice', topic: 'day-so', stem: 'x', options: ['1', '2', '3', '4'], answer: 'a' }] };
is('pack accepted', checkPack(good).pack.questions[0].answer, 'A');
is('three options refused', checkPack({ ...good, questions: [{ ...good.questions[0], options: ['1', '2', '3'] }] }).errors.length, 1);
is('remote image refused', checkPack({ ...good, questions: [{ ...good.questions[0], image: 'https://x.test/a.png' }] }).errors.length, 1);
is('other file refused', !!checkPack({ hello: 1 }).pack, false);

const answers = [{ topic: 'day-so', part: 'choice', points: 0, max: 0.25 }, { topic: 'day-so', part: 'truefalse', points: 0.5, max: 1 }, { topic: 'gioi-han', part: 'short', points: 0.5, max: 0.5 }];
const attempts = [
  { kind: 'exam', full: true, subject: 'toan', on: '2027-01-01', finishedAt: 1, score: 8, max: 10, answers },
  { kind: 'paper', subject: 'toan', on: '2027-01-02', finishedAt: 2, score: 9, max: 10, answers: [] },
  { kind: 'practice', full: false, subject: 'toan', on: '2027-01-02', finishedAt: 3, score: 0, max: 1, answers: [] },
  { kind: 'exam', full: true, sample: true, subject: 'toan', on: '2027-01-02', finishedAt: 4, score: 0, max: 10, answers },
];
is('average leaves out practice and samples', averageScore(attempts, 'toan'), { value: 8.5, count: 2 });
is('lost points by topic', lossesByTopic(attempts, 'toan', '2027-01-03').map((t) => [t.id, t.lost]), [['day-so', 0.75], ['gioi-han', 0]]);
const pack = { id: 'p', subject: 'toan', questions: [1, 2, 3].map((id) => ({ id, topic: 'day-so' })) };
const plan = (today) => planToday({ packs: [pack], attempts, cards: [{ dueOn: '2027-01-02' }, { dueOn: '2027-02-02' }], today });
is('plan: due, weak topic, exam not yet', [plan('2027-01-03').due.length, plan('2027-01-03').weak.id, plan('2027-01-03').exam], [1, 'day-so', null]);
is('plan: exam after 5 days', plan('2027-01-07').exam?.id, 'p');

// Difficulty and time
const leveled = { id: 'q', part: 'truefalse', statements: [1, 1, 2, 4].map((level) => ({ text: 'x', answer: true, level })) };
is('true/false is as hard as its hardest statement', ownLevel(leveled), 4);
is('lost points go to the wrong statement', splitByLevel('toan', leveled, [true, true, true, false]).map((p) => [p.level, p.lost]), [[1, 0], [1, 0], [2, 0], [4, 0.5]]);
is('blank true/false loses it all', splitByLevel('toan', leveled, null).reduce((s, p) => s + p.lost, 0), 1);
is('expected time Toán', expectedMs('toan', { part: 'choice', level: 2 }), 90000);
is('expected time Hóa is shorter', expectedMs('hoa', { part: 'choice', level: 2 }), 50000);
is('no level, no expected time', expectedMs('toan', { part: 'choice' }), null);
is('chosen level changes the time', expectedMs('toan', { part: 'choice', level: 2 }, 1), 45000);
is('slow only past 1.5 times', [isSlow({ ms: 89, expectedMs: 60 }), isSlow({ ms: 91, expectedMs: 60 }), isSlow({ ms: 91, expectedMs: null })], [false, true, false]);
is('time in words', [showTime(45000), showTime(120000), showTime(125000)], ['45 giây', '2 phút', '2 phút 5 giây']);

// levels per part: [level 1, 2, 3, 4] counts, true/false counted by statement
const exam = (choice, statements, short) => {
  const spread = (counts) => counts.flatMap((n, i) => Array(n).fill(i + 1));
  const tfl = spread(statements);
  return { id: 'e', subject: 'toan', questions: [
    ...spread(choice).map((level, i) => ({ id: `c${i}`, part: 'choice', level })),
    ...[0, 1, 2, 3].map((n) => ({ id: `t${n}`, part: 'truefalse', statements: tfl.slice(n * 4, n * 4 + 4).map((level) => ({ level })) })),
    ...spread(short).map((level, i) => ({ id: `s${i}`, part: 'short', level })),
  ] };
};
const easy = rateExam(exam([10, 2, 0, 0], [8, 6, 2, 0], [3, 3, 0, 0]));
const usual = rateExam(exam([8, 4, 0, 0], [5, 6, 4, 1], [0, 2, 3, 1]));
const tough = rateExam(exam([6, 4, 2, 0], [3, 4, 5, 4], [0, 0, 3, 3]));
is('ratings', [easy.name, usual.name, tough.name], ['Dễ', 'Vừa', 'Rất khó']);
is('hard points', usual.hardPoints, 3.25);
is('unleveled exam has no rating', rateExam({ id: 'e', subject: 'toan', questions: [{ id: '1', part: 'choice' }] }), null);
lines.push(`     ${JSON.stringify([easy, usual, tough])}`);

const at = (id, points, extra) => ({ packId: 'p', questionId: id, topic: 'day-so', part: 'choice', level: 2, points, max: 0.25, split: [{ level: 2, lost: 0.25 - points, max: 0.25 }], ms: 60000, expectedMs: 90000, ...extra });
const timed = [
  { kind: 'exam', subject: 'toan', on: '2027-01-01', finishedAt: 1, answers: [at('a', 0), at('b', 0), at('c', 0.25, { ms: 200000 }), at('d', 0.25)] },
  { kind: 'practice', subject: 'toan', on: '2027-01-02', finishedAt: 2, answers: [at('b', 0.25)] },
];
is('hard for me: latest answer counts', hardForMe(timed, 'toan').map((a) => a.key), ['p/a', 'p/c']);
is('lost points by level', lossesByLevel(timed, 'toan', '2027-01-03').map((l) => [l.id, l.lost, l.count]), [[2, 0.5, 5]]);
is('chosen level moves the points', lossesByLevel(timed, 'toan', '2027-01-03', { 'p/a': 4 }).map((l) => [l.id, l.lost]), [[2, 0.25], [4, 0.25]]);
const bank = [{ id: 'p', subject: 'toan', questions: [{ id: 'a', level: 1 }, { id: 'b', level: 3 }, { id: 'c', level: 4 }, { id: 'd' }] }];
const ids = (level, ctx) => pickQuestions(bank, { subject: 'toan', level }, ctx).map((f) => f.question.id).join('');
is('pick by level', [ids('hard'), ids('1'), ids('hard', { levels: { 'p/a': 3 } }), ids('mine', { personal: new Set(['p/d']) })], ['bc', 'a', 'abc', 'd']);
is('level 5 refused', checkPack({ ...good, questions: [{ ...good.questions[0], level: 5 }] }).errors.length, 1);

const written = await (await fetch('../de-tu-soan/toan-01.json')).json();
is('toan-01 is a valid full exam', isFullExam('toan', checkPack(written).pack?.questions || []), true);
is('toan-01 answers recomputed', compare(written).filter((r) => !r.ok), []);

is('choices from any style', [readChoices('BACD').join(''), readChoices('1.B 2.A 3.C').join(''), readChoices('Câu 1: d, câu 2: a').join('')], ['BACD', 'BAC', 'DA']);
is('true/false from any style', ['ĐSĐĐ SSĐĐ', 'đsđđ ssđđ', 'DSDD SSDD', 'a) Đúng b) Sai c) Đúng d) Đúng; a) S b) S c) Đ d) Đ', 'a.Đ b.S c.Đ d.Đ a.S b.S c.Đ d.Đ'].map((t) => showTrueFalse(readTrueFalse(t).groups)), Array(5).fill('ĐSĐĐ SSĐĐ'));
is('unfinished true/false is noticed', readTrueFalse('ĐSĐĐ Đ').rest, 1);
is('short answers keep the decimal comma', readShorts('4,8; 0,88;540 ; -2,5'), ['4,8', '0,88', '540', '-2,5']);
is('numbered short answers', readShorts('1. 4,8\n2) 540'), ['4,8', '540']);
const scan = { ...good, questions: [{ id: '1', part: 'choice', topic: 'day-so', image: 'data:image/jpeg;base64,AAAA', inImage: true, answer: 'b' }, { id: '2', part: 'truefalse', topic: 'day-so', image: 'data:image/jpeg;base64,AAAA', inImage: true, statements: [true, false, true, true].map((answer) => ({ text: '', answer })) }] };
is('picture questions accepted', checkPack(scan).errors, []);
is('topic guesses', [['toan', 'Tính giới hạn của dãy'], ['toan', 'hình phẳng giới hạn bởi một parabol'], ['hoa', 'Thủy phân saccharose'], ['sinh', 'Trên mRNA, codon mở đầu'], ['sinh', 'xyz']].map(([s, t]) => guessTopic(s, t)), ['gioi-han', 'nguyen-ham-tich-phan', 'carbohydrate', 'di-truyen-phan-tu', 'khac']);

is('new papers sorted by kind', [
  ['toan', 'Đề thi thử TN THPT 2027 môn Toán trường THPT chuyên Phan Bội Châu – Nghệ An'], ['toan', 'Đề kiểm tra cuối học kỳ 1 môn Toán lớp 12 Sở GD&ĐT Phú Thọ năm học 2026-2027 mã đề 1203 có đáp án'],
  ['toan', 'Đề Khảo Sát Chất Lượng Học Kì 1 Toán 7 Năm 2026 – 2027 Sở GD&ĐT Ninh Bình'], ['toan', 'Đề khảo sát HSG Toán 12 lần 1 năm học 2026-2027'], ['toan', 'Đề kiểm tra cuối kì 1 Toán 11 năm 2026-2027 mã đề 1201'],
  ['hoa', 'Đề thi khảo sát chất lượng môn Hóa học năm 2026 - 2027 trường THPT Ân Thi Hưng Yên'], ['hoa', 'Tóm tắt lý thuyết ôn tập cuối kì 1 Hóa học 12 năm 2027'],
  ['sinh', 'Đề thi chọn học sinh khảo sát 2027 môn Toán'], ['sinh', 'Đề thi thử tốt nghiệp THPT 2026 môn Sinh học'], ['sinh', 'Đề khảo sát môn Sinh học 12 năm 2027'],
].map(([s, t]) => paperKind(t, s, '2027')), ['trial', 'test', null, null, null, 'trial', null, null, null, 'trial']);
const dailyPack = { id: 'cau-kho-toan', questions: ['2026-12-24', '2026-12-26', '2026-12-25'].map((id) => ({ id })) };
is('daily question is the newest up to today', dailyQuestions([dailyPack], [{ answers: [{ packId: 'cau-kho-toan', questionId: '2026-12-25' }] }], '2026-12-25').map((d) => [d.question.id, d.done]), [['2026-12-25', true]]);

is('missing answers keep their place', [SHOW.choice(readChoices('BA?D')), SHOW.truefalse(readTrueFalse('ĐS?Đ ????').groups), SHOW.short(readShorts('4,8; ?; 540'))], ['BA?D', 'ĐS?Đ ????', '4,8; ?; 540']);

// Answer keys as papers print them. All of them say the same thing.
const TOAN = SUBJECTS.toan.parts;
const KEY = 'BACDADBCBDAC / ĐSĐĐ ĐSĐS SĐSĐ ĐĐSS / 4,8; 0,88; 540; 21; 13; 2,4';
const readKey = (text, code) => { const k = findAnswers(textLines(text), TOAN, code); return [SHOW.choice(k.choice), SHOW.truefalse(k.truefalse), SHOW.short(k.short)].join(' / '); };
const TF_ROWS = 'Câu 1 2 3 4\na) Đ Đ S Đ\nb) S S Đ Đ\nc) Đ Đ S S\nd) Đ S Đ S';
is('key as tables', readKey(`ĐÁP ÁN\nPHẦN I\nCâu 1 2 3 4 5 6\nĐáp án B A C D A D\nCâu 7 8 9 10 11 12\nĐáp án B C B D A C\nPHẦN II\n${TF_ROWS}\nPHẦN III\nCâu 1 2 3 4 5 6\nĐáp án 4,8 0,88 540 21 13 2,4`), KEY);
is('key as lists', readKey('BẢNG ĐÁP ÁN\n1.B 2.A 3.C 4.D 5.A 6.D\n7.B 8.C 9.B 10.D 11.A 12.C\nCâu 1: ĐSĐĐ\nCâu 2: ĐSĐS\nCâu 3: a) Sai b) Đúng c) Sai d) Đúng\nCâu 4: a) Đ b) Đ c) S d) S\nCâu 1: 4,8\nCâu 2: 0,88\nCâu 3: 540\nCâu 4: 21\nCâu 5: 13\nCâu 6: 2.4'), KEY);
is('key numbered 1 to 22', readKey('ĐÁP ÁN\n1B 2A 3C 4D 5A 6D 7B 8C 9B 10D 11A 12C\nCâu 13 14 15 16\nĐáp án ĐSĐĐ ĐSĐS SĐSĐ ĐĐSS\nCâu 17 18 19 20 21 22\nTrả lời 4,8 0,88 540 21 13 2,4'), KEY);
is('answers inside the solutions', readKey(['PHẦN I.', ...[...'BACDADBCBDAC'].flatMap((l, i) => [`Câu ${i + 1}. Cho hàm số`, 'Lời giải', `Ta có kết quả. ${i % 2 ? 'Chọn' : 'Chọn đáp án'} ${l}.`]), 'PHẦN II.', ...['ĐSĐĐ', 'ĐSĐS', 'SĐSĐ', 'ĐĐSS'].flatMap((g, i) => [`Câu ${i + 1}. Xét`, 'a) Hàm số đồng biến.', 'Lời giải', ...[...g].map((v, j) => `${'abcd'[j]}) ${v === 'Đ' ? 'Đúng' : 'Sai'}. Vì ta có 3`)]), 'PHẦN III.', ...['4,8', '0,88', '540', '21', '13', '2,4'].flatMap((v, i) => [`Câu ${i + 1}. Tính`, `Đáp án: ${v}`])].join('\n')), KEY);
const byCode = `ĐÁP ÁN MÔN TOÁN\nCâu 0101 0102 0103\n${[...'BACDADBCBDAC'].map((l, i) => `${i + 1} A ${l} D`).join('\n')}\n${['ĐSĐĐ', 'ĐSĐS', 'SĐSĐ', 'ĐĐSS'].map((g, i) => `${i + 1} SSSS ${g} ĐĐĐĐ`).join('\n')}\n${['4,8', '0,88', '540', '21', '13', '2,4'].map((v, i) => `${i + 1} 7 ${v} 9`).join('\n')}`;
is('key shared by several paper codes', readKey(byCode, '102'), KEY);
is('shared key needs the code', [readKey(byCode).includes('B'), findAnswers(textLines(byCode), TOAN).codes], [false, ['101', '102', '103']]);
is('answers of another code are left out', readKey('Mã đề 101\n1.B 2.A 3.C\nMã đề 102\n1.D 2.D 3.D', '101').slice(0, 12), 'BAC?????????');
is('two different answers are flagged', [...findAnswers(textLines('ĐÁP ÁN\n1.B 2.A 3.C\nCâu 2. Ta có\nChọn D'), TOAN).doubts], ['choice-2']);
is('data tables are not answers', readKey('Câu 8. Bảng số liệu ghép nhóm\n1 2 3 4 5\n5 8 3 2 6\nĐiểm 1 2 3 4\nTần số 4 6 7 8\nA. 10 B. 40 C. 50 D. 12'), '???????????? / ???? ???? ???? ???? / ?; ?; ?; ?; ?; ?');
is('code of the paper', [paperCode(textLines('SỞ GD\nMã đề thi 0102\nCâu 1. X')), paperCode(textLines('ĐỀ SỐ 3\nCâu 1. X')), paperCode(textLines('Câu 1. X'))], ['102', '#3', null]);
is('levels follow the place and the wording', [guessLevel('toan', 'choice', 0, 12, 'Câu 1. Họ nguyên hàm của hàm số là'), guessLevel('hoa', 'choice', 17, 18, 'Câu 18. Cho các phát biểu sau'), guessLevel('toan', 'truefalse', 3, 4), guessLevel('toan', 'short', 5, 6)], [1, 3, [1, 2, 2, 4], 4]);
is('paper without answers is kept but not used', (() => { const p = checkPack({ ...scan, questions: [{ ...scan.questions[0], answer: '', unsolved: true, guessed: true, level: 2 }, scan.questions[1]] }); return [p.errors, isSolved(p.pack), pickQuestions([p.pack], { subject: scan.subject }).map((f) => f.question.id)]; })(), [[], false, ['2']]);

// A question added to the mistake book without answer, topic or level.
const added = { id: 'c1', subject: 'toan', part: 'choice', text: 'x', answer: '', topic: 'khac', level: 2, guessed: ['topic', 'level'] };
const byClaude = { answer: 'B', explain: 'Vì thế', topic: 'day-so', level: 3 };
const pickCard = (c) => c && [c.answer, c.answerBy, c.topic, c.level, c.guessed];
is('Claude fills an empty card', pickCard(solveCard(added, byClaude)), ['B\nVì thế', 'claude', 'day-so', 3, []]);
is('topic and level set by the user stay', pickCard(solveCard({ ...added, guessed: [] }, byClaude)), ['B\nVì thế', 'claude', 'khac', 2, []]);
is('answers by the user and deleted answers stay', [solveCard({ ...added, answer: 'C' }, byClaude), solveCard({ ...added, rejected: 'B\nVì thế' }, byClaude)], [null, null]);
is('level of a question on its own', [guessLevelAlone('toan', 'choice'), guessLevelAlone('hoa', 'truefalse'), guessLevelAlone('sinh', 'short', 'Tính xác suất')], [2, 3, 3]);

lines.push('', failed ? `${failed} FAILED` : `All passed`);
document.getElementById('out').textContent = lines.join('\n');
