// Open /tests/ in the preview. Pure functions only; nothing here touches saved data.
import { MAIN_IDS, SCHOOL_IDS, SUBJECTS, isFullExam, minutesFor } from '../js/exam-format.js';
import { normalizeShort, scoreQuestion } from '../js/scoring.js';
import { scoreDays, streakOf, studyDays, totalNow, workDays } from '../js/progress.js';
import { reminderTimes } from '../js/reminder.js';
import { reviewQueue } from '../js/review-queue.js';
import { afterReview, dueDay, firstStep, isDue } from '../js/schedule.js';
import { addDays, daysBetween } from '../js/dates.js';
import { compare } from './toan-01.check.js';
import { circled, closedRound, findRings, ringed } from '../js/pen-marks.js';
import { resultInk } from '../js/hand-ink.js';
import * as hand from '../js/hand-marks.js';
import { besideOf, onHighlight } from '../js/margin-marks.js';
import { layOver } from '../js/same-paper.js';
import { cleanText } from '../js/clean-text.js';
import { cardFrom, hasReason, isWaiting, lotsOf, wrongAnswers, wrongOf } from '../js/card.js';
import { asCards, goneFrom, isGone } from '../js/gone.js';
import { planSync } from '../js/sync-plan.js';
import { blobSha } from '../js/git-hub.js';
import { byMonth, examScores, isOfExam, pickRows, withTries } from '../js/history.js';
import { moveFrame } from '../js/crop.js';
import { pageOrder } from '../js/page-order.js';
import { fits, isKeyName, subjectIn, titleOf, wordsOf } from '../js/paper-files.js';
import { splitExams } from '../js/exam-split.js';
import { findHeads, withHeads } from '../js/question-lines.js';
import { addSeen, boxLine, isPoorText, turnBoxes, unreadBoxes, withoutSeen } from '../js/closer-look.js';
import { fixStart, tidyKey } from '../js/photo-text.js';
import { findAnswers, findInEach, paperCode, readTyped, textLines } from '../js/answer-reader.js';
import { straighten, tableLines } from '../js/key-columns.js';
import { examRows, matchRows, printedIn, rowsAgain, rowsOf } from '../js/key-rows.js';
import { answerIn, kindByAnswer } from '../js/key-solutions.js';
import { guessLevel, guessLevelAlone } from '../js/level-guess.js';
import { SHOW, readChoices, readShorts, readTrueFalse, showTrueFalse } from '../js/answer-key.js';
import { paperKind } from '../js/news.js';
import { DEFAULT_PLACES, byInterest, isTestSeason, isTrusted, joinCopies, placeOf } from '../js/paper-source.js';
import { areCollected, areMixed, collectedParts, examFilter, examNumber, findMissed, fitParts, goesOn, isCutShort, isEndedEarly, isShare, lostNumbers, partByHeading, partByWords, partOfHeading, planParts, sectionOf, wholeParts } from '../js/paper-parts.js';
import { guessTopic } from '../js/topic-guess.js';
import { checkPack, isSolved } from '../js/pack.js';
import { expectedMs, isSlow, levelsOf, ownLevel, rateExam, readLevels, relevel, showTime, splitByLevel } from '../js/level.js';
import { withPicture } from '../js/pictures.js';
import { alike } from '../js/question-again.js';
import { drawQuestions, pickQuestions } from '../js/runs.js';
import { countOn, openClock, stopwatch, timeTaken } from '../js/run-clock.js';
import { catchUp, joinRuns, withQuestions } from '../js/open-runs.js';
import { looksMisfiled, moveWork } from '../js/move-exam.js';
import { guessSubject } from '../js/subject-guess.js';
import { readLimit, readMinutes } from '../js/exam-time.js';
import { bareQuestion, matchAnswers, promptFor, readReply, rightAnswer } from '../js/paper-work.js';
import { isRecent, kindOf as examKind, titleMatches } from '../js/exam-kind.js';
import { sumUp } from '../js/backup.js';
import { fileNameOf } from '../js/share.js';
import { wholeExams as countedExams } from '../js/stats.js';
import { symbolChar } from '../js/metafile.js';
import { countAs } from '../js/word-file.js';
import { toMathML } from '../js/word-math.js';
import { cutSolutions, gapAbove, kindOf, linesOf, readKeyFile, readPaper } from '../js/paper-pages.js';
import { takeMarkedOptions } from '../js/marked-options.js';
import { rankFor, troubleOf } from '../js/rank.js';
import { POINTS, effortOf, gradeOf, judge, pointsIn, sumPoints } from '../js/effort.js';
import { dayPlan, needAfter } from '../js/day-plan.js';
import { originalPage } from '../js/file-pages.js';
import { averageScore, lossesByLevel, lossesByTopic } from '../js/stats.js';
import { nextLevel, strengthOf, suggest } from '../js/suggest.js';
import { biggestLosses, changeOf, lastScores, mistakesOf, paceOf, shareByLevel, workBySubject } from '../js/insights.js';
import { countedCards, countedPacks, countedWork } from '../js/off.js';
import { isFlag, isFlagId } from '../js/flags.js';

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
is('ratings', [easy.name, usual.name, tough.name], ['7+', '8+', '9+']);
is('hard points', usual.hardPoints, 3.25);
{
  const questions = [{ id: '1', part: 'choice', guessed: true, level: 1 }, { id: '2', part: 'truefalse', guessed: true, level: null, statements: [1, 2, 2, 4].map((l) => ({ answer: true, level: l })) }, { id: '3', part: 'short', level: 3 }];
  const better = (digits) => questions.map((q) => relevel(q, readLevels(questions, digits)));
  is('a guess by the place says nothing about the statements', [levelsOf(questions[1]), ownLevel(questions[1])], [[2, 2, 2, 2], 2]);
  is('levels from the list of the store, but not for what the user chose', [better('312142').map(levelsOf), better('312142').map(ownLevel)], [[[3], [1, 2, 1, 4], [3]], [3, 4, 3]]);
  is('levels for another version of the exam', [better('31214').map(ownLevel), better('').map(ownLevel)], [[1, 2, 3], [1, 2, 3]]);
}
is('unleveled exam has no rating', rateExam({ id: 'e', subject: 'toan', questions: [{ id: '1', part: 'choice' }] }), null);
lines.push(`     ${JSON.stringify([easy, usual, tough])}`);

// What to do next: the level follows the scores, and no subject falls behind
{
  const level = (...results) => nextLevel(results.map(([score, rate]) => ({ score, rate })));
  is('the same score is worth more at a harder exam', [strengthOf({ score: 7.75, rate: 2.4 }), strengthOf({ score: 7.75, rate: 3 })], [7.75, 8.2]);
  is('next level: start, up, the same, down', [level(), level([8.75, 2.4]), level([8, 2.5]), level([7.75, 3]), level([6, 2.4])], [2.2, 2.7, 2.5, 2.6, 1.7]);
  is('next level: up in small steps', [level([10, 1.8]), level([10, 1.8], [10, 2.1]), level([9, 2.4], [9, 2.7])], [2.1, 2.4, 2.9]);
  is('next level: one bad day does not undo everything', level([9, 2.4], [9, 2.7], [6, 3]), 2.4);
  is('next level: never easier than the easiest exams there are', level([3, 1.7]), 1.7);

  const made = { easy: [[10, 2, 0, 0], [8, 6, 2, 0], [3, 3, 0, 0]], usual: [[8, 4, 0, 0], [5, 6, 4, 1], [0, 2, 3, 1]], tough: [[6, 4, 2, 0], [3, 4, 5, 4], [0, 0, 3, 3]] };
  const paper = (id, kind, more = {}) => ({ ...exam(...made[kind]), id, title: id, addedAt: 1, ...more });
  const packs = [paper('a', 'tough'), paper('b', 'usual'), paper('c', 'easy')];
  const did = (packId, score, on, more = {}) => ({ kind: 'exam', subject: 'toan', packId, full: true, on, finishedAt: 1, score, max: 10, answers: [], ...more });
  const next = (list, more = {}) => suggest({ subjects: ['toan'], packs, attempts: list, today: '2027-01-10', target: 9, examDate: '2027-06-11', ...more })[0];
  const ids = (s) => s.choices.map((c) => c.id).join('');
  is('next exam: a harder one after a good score, an easier one after a weak score', [ids(next([did('b', 9, '2027-01-08')])), ids(next([did('b', 5, '2027-01-08')]))], ['ac', 'ca']);
  is('next exam: nothing that was done, is open, waits for answers or is a sample', [ids(next([did('b', 9, '2027-01-08')], { open: ['a'] })), ids(next([], { packs: [paper('a', 'usual', { sample: true }), { ...packs[1], questions: [{ part: 'choice', unsolved: true }] }] })), next([], { packs: [{ ...packs[1], questions: [{ part: 'choice', unsolved: true }] }] }).unsolved], ['c', '', 1]);
  const held = paper('w', 'usual', { questions: [...packs[1].questions.slice(1), { ...packs[1].questions[0], id: 'u', unsolved: true }] });
  is('next exam: a question without an answer holds it back until the user leaves it out', [new Set(), new Set(['w/u'])].map((off) => next([], { packs: [held], off })).map((s) => [ids(s), s.unsolved]), [['', 1], ['w', 0]]);
  is('next exam: with extra time it counts as done, but not for the level', (({ last, recent }) => [last, recent])(next([did('b', 9, '2027-01-08', { minutes: 120, standard: 90 })])), [null, 1]);
  is('next exam: the second term only from February on', [ids(next([], { packs: [paper('x', 'usual', { title: 'Cuối kì 2, THPT A' }), packs[0]] })), ids(next([], { today: '2027-02-10', packs: [paper('x', 'usual', { title: 'Cuối kì 2, THPT A' }), packs[0]] }))], ['ax', 'xa']);
  is('next exam: close to the final exam only like the real one', [next([did('a', 9.5, '2027-05-30')], { today: '2027-06-01' }).wanted, next([did('a', 9.5, '2027-05-30')], { today: '2027-05-01' }).wanted > 3], [2.8, true]);
  const entry = (id, rating, more = {}) => ({ id, subject: 'toan', title: id, count: 22, bytes: 1, rating, ...more });
  is('next exam: from the store when it fits much better', [ids(next([did('b', 9, '2027-01-08')], { packs: [packs[1], packs[2]], store: [entry('s', 2.7), entry('b', 2.7), entry('c', 2.7)] })), ids(next([], { packs: [packs[1]], store: [entry('s', usual.score)] }))], ['sc', 'bs']);
  const few = { ...packs[1], id: 'k', questions: packs[1].questions.slice(0, 5) };
  is('next exam: a very short one only without another', [ids(next([], { packs: [few, packs[0]] })), ids(next([], { packs: [few], store: [entry('s', 2, { count: 6 }), entry('t', 3.5)] }))[0]], ['ak', 't']);
  is('next exam: knows whether a harder one is left', [next([did('b', 9, '2027-01-08')]), next([did('b', 9, '2027-01-08')], { packs: packs.slice(1) }), next([])].map((s) => s.hasHarder), [true, false, false]);
  is('next exam: seen questions make it less useful', ids(next([did('x', 8, '2027-01-08', { kind: 'practice', answers: packs[1].questions.map((q) => ({ packId: 'b', questionId: q.id, points: 1, max: 1 })) })], { packs: [packs[1], paper('d', 'usual', { addedAt: 0 })] })), 'db');

  // One exam a day, always the first suggestion
  const all = ['toan', 'hoa', 'sinh'];
  const month = (scores) => {
    const done = [];
    for (let day = 0; day < 30; day += 1) {
      const today = addDays('2027-01-01', day);
      const [{ subject }] = suggest({ subjects: all, packs: all.map((s) => paper(`${s}${day}`, 'usual', { subject: s })), attempts: done, today, target: 9, examDate: '2027-06-11' });
      done.push(did('x', scores[subject], today, { subject, finishedAt: day }));
    }
    return all.map((s) => done.filter((a) => a.subject === s).length);
  };
  is('balance: equal scores, equal turns', month({ toan: 8, hoa: 8, sinh: 8 }), [10, 10, 10]);
  const uneven = month({ toan: 6, hoa: 9, sinh: 8 });
  is('balance: the weaker the subject, the more turns, and none is left out', [uneven[0] > uneven[2], uneven[2] > uneven[1], uneven[1] >= 6], [true, true, true]);
  lines.push(`     ${uneven}`);
  const order = suggest({ subjects: all, packs: [paper('h', 'usual', { subject: 'hoa' }), packs[0]], attempts: [did('x', 8, '2027-01-09'), did('y', 8, '2027-01-02', { subject: 'hoa' })], today: '2027-01-10', target: 9, examDate: '2027-06-11' });
  is('order: the longest wait first, without an exam last', order.map((s) => s.subject), ['hoa', 'toan', 'sinh']);

  // The topic to practise
  const task = (topic, levelNow, points, max = 1) => ({ packId: 'x', questionId: `${topic}${levelNow}`, topic, part: 'choice', level: levelNow, points, max, split: [{ level: levelNow, lost: max - points, max }] });
  const drill = (on, tasks) => did(null, 0, on, { kind: 'practice', answers: tasks });
  const bank = { ...paper('cau-kho-toan', 'usual'), questions: ['day-so', 'gioi-han', 'khac'].flatMap((topic) => [1, 2, 3].map((n) => ({ id: `${topic}${n}`, part: 'choice', level: 2, topic }))) };
  const weak = (...list) => next(list, { packs: [packs[0], bank] }).weak;
  const start = drill('2027-01-05', [task('day-so', 2, 0), task('day-so', 2, 0), task('gioi-han', 2, 0), task('gioi-han', 2, 1), task('khac', 2, 0), task('khac', 2, 0), task('khac', 2, 0), task('xac-suat-co-dieu-kien', 2, 0, 5)]);
  is('topic: most lost first, only with enough questions and a real topic', weak(start).id, 'day-so');
  is('topic: practice that helps moves on to the next one', weak(start, drill('2027-01-06', Array(8).fill(task('day-so', 2, 1)))).id, 'gioi-han');
  is('topic: none without results', weak(), null);
  const both = (more) => (({ next: { id }, weak: found }) => [id, found && found.id])(next([start], { packs: [packs[0], { ...bank, id: 'mine' }], ...more }));
  is('topic: no questions of the exam the user picked', [both({}), both({ picked: new Map([['toan', 'mine']]) }), both({ picked: new Map([['toan', 'gone']]) })], [['a', 'day-so'], ['mine', null], ['a', 'day-so']]);
  const levelAfter = (...tasks) => weak(drill('2027-01-05', [task('day-so', 4, 0, 0.1), ...tasks])).level;
  is('topic: the lowest level that is not safe', [levelAfter(), levelAfter(...Array(6).fill(task('day-so', 1, 0))), levelAfter(...Array(3).fill(task('day-so', 2, 0)), ...Array(6).fill(task('day-so', 2, 1))), levelAfter(...Array(8).fill(task('day-so', 3, 1)))], [3, 1, 2, 4]);
  const without = (...list) => suggest({ subjects: ['toan'], packs: [bank], attempts: list, today: '2027-01-10', target: 9, examDate: '2027-06-11' })[0];
  is('no exam: a set of all topics once there are enough questions', [without().mixed, (({ mixed, choices }) => [mixed, choices.length])(suggest({ subjects: ['toan'], packs: [bank, paper('b', 'usual')], attempts: [did('b', 8, '2027-01-08')], today: '2027-01-10', target: 9, examDate: '2027-06-11' })[0])], [null, [{ available: 9 + 22, level: 3 }, 0]]);
  is('topic: a level that is weak in the whole subject counts too', levelAfter(...Array(8).fill(task('gioi-han', 2, 0))), 2);
}

const at = (id, points, extra) => ({ packId: 'p', questionId: id, topic: 'day-so', part: 'choice', level: 2, points, max: 0.25, split: [{ level: 2, lost: 0.25 - points, max: 0.25 }], ms: 60000, expectedMs: 90000, ...extra });
const timed = [
  { kind: 'exam', subject: 'toan', on: '2027-01-01', finishedAt: 1, answers: [at('a', 0), at('b', 0), at('c', 0.25, { ms: 200000 }), at('d', 0.25)] },
  { kind: 'practice', subject: 'toan', on: '2027-01-02', finishedAt: 2, answers: [at('b', 0.25)] },
];
const rankOf = (list, more = {}) => rankFor('toan', { attempts: list, today: '2027-01-03', ...more });
const hardOf = (rank, ...names) => names.map((id) => rank.of(`p/${id}`, { topic: 'day-so', part: 'choice', level: 2 })).filter((r) => r.isHard).sort((a, b) => b.score - a.score).map((r) => r.key);
is('hard for me: latest answer counts', hardOf(rankOf(timed), 'a', 'b', 'c', 'd', 'new'), ['p/a', 'p/c']);
is('a star makes a right answer hard, first of all', hardOf(rankOf(timed, { stars: new Set(['p/d']) }), 'a', 'b', 'c', 'd'), ['p/d', 'p/a', 'p/c']);
is('trouble: wrong, doubt, time', [[0, 60000], [0, 180000], [0.25, 60000], [0.25, 180000], [0.25, 60000, { unsure: true }]].map(([points, ms, more]) => troubleOf(at('x', points, { ms, ...more }))), [0.75, 1, 0, 0.25, 0.375]);
is('paper without times', troubleOf({ points: 0, max: 0.25, ms: 0 }), 0.75);
{
  // Twenty questions, the ones of "este" in true/false go wrong
  const set = (on, finishedAt, list) => ({ kind: 'exam', subject: 'hoa', on, finishedAt, answers: list.map(([id, topic, part, points, more]) => ({ packId: 'h', questionId: id, topic, part, level: 2, points, max: 1, ms: 50000, expectedMs: 50000, ...more })) });
  const many = (topic, part, n, points, more) => Array.from({ length: n }, (_, i) => [`${topic}-${part}-${i}`, topic, part, points(i), more]);
  const first = set('2027-01-01', 1, [...many('ester-lipid', 'truefalse', 5, (i) => (i ? 0 : 1)), ...many('ester-lipid', 'choice', 5, () => 1), ...many('polime', 'truefalse', 5, () => 1), ...many('polime', 'choice', 5, () => 1)]);
  const rank = (list, more = {}) => rankFor('hoa', { attempts: list, today: '2027-01-02', ...more });
  const fresh = (r, topic, part, level = 2) => r.of('h/new', { topic, part, level });
  const one = rank([first]);
  const scores = [['ester-lipid', 'truefalse'], ['ester-lipid', 'choice'], ['polime', 'truefalse'], ['polime', 'choice']].map(([t, p]) => fresh(one, t, p).score);
  is('new question: topic and kind often missed come first', [scores[0] > 2 * scores[1], scores[0] > 2 * scores[2], scores[1] > scores[3], scores[2] > scores[3]], [true, true, true, true]);
  is('new question: harder level, harder for me', [1, 2, 3, 4].map((l) => fresh(one, 'ester-lipid', 'truefalse', l).score).every((s, i, all) => !i || s > all[i - 1]), true);
  is('new question like the missed ones is hard for me', [fresh(one, 'ester-lipid', 'truefalse', 3).isLikely, fresh(one, 'polime', 'choice', 3).isLikely, fresh(rank([]), 'ester-lipid', 'truefalse', 4).isLikely], [true, false, false]);
  const of = (r, id = 'ester-lipid-truefalse-1') => r.of(`h/${id}`, { topic: 'ester-lipid', part: 'truefalse', level: 2 });
  const again = (points, more) => set('2027-01-02', 2, [['ester-lipid-truefalse-1', 'ester-lipid', 'truefalse', points, more]]);
  is('missed twice above once, slow above quick, right later below', [of(rank([first, again(0)])).score > of(one).score, of(rank([first, again(0, { ms: 100000 })])).score > of(rank([first, again(0)])).score, of(rank([first, again(1)])).score < of(one).score, of(rank([first, again(0)])).misses], [true, true, true, 2]);
  const card = (history) => ({ id: 'h/ester-lipid-truefalse-1', subject: 'hoa', topic: 'ester-lipid', part: 'truefalse', question: { level: 2 }, wrong: { answer: null, on: '2027-01-01' }, history });
  is('a review counts like an answer', [of(rank([first], { cards: [card([{ on: '2027-01-02', correct: true }])] })).isHard, of(rank([first], { cards: [card([{ on: '2027-01-02', correct: false }])] })).misses, of(rank([first], { cards: [card([{ on: '2027-01-02', correct: false, inRun: true }])] })).misses], [false, 2, 1]);
  is('own question by photo counts as missed', rank([], { cards: [{ id: 'k', subject: 'hoa', topic: 'polime', part: 'short', level: 3, createdOn: '2027-01-01', history: [] }] }).of('k', { topic: 'polime', part: 'short', level: 3 }).isHard, true);
  is('a card without statements has no level', fresh(one, 'polime', 'truefalse', null).score > 0, true);
}
is('lost points by level', lossesByLevel(timed, 'toan', '2027-01-03').map((l) => [l.id, l.lost, l.count]), [[2, 0.5, 5]]);
is('chosen level moves the points', lossesByLevel(timed, 'toan', '2027-01-03', { 'p/a': 4 }).map((l) => [l.id, l.lost]), [[2, 0.25], [4, 0.25]]);
const bank = [{ id: 'p', subject: 'toan', questions: [{ id: 'a', level: 1 }, { id: 'b', level: 3 }, { id: 'c', level: 4 }, { id: 'd' }] }];
const ids = (level, ctx) => pickQuestions(bank, { subject: 'toan', level }, ctx).map((f) => f.question.id).join('');
is('pick by level', [ids('hard'), ids('1'), ids('hard', { levels: { 'p/a': 3 } }), ids('star', { rank: rankOf([], { stars: new Set(['p/d']) }) }), ids('missed', { rank: rankOf(timed) }), ids('mine')], ['bc', 'a', 'abc', 'd', 'ac', '']);
const many = (part, n) => Array.from({ length: n }, (_, i) => ({ question: { id: `${part}${i}`, part } }));
const drawn = (a, b, count) => { const list = drawQuestions([...many('choice', a), ...many('short', b)], ['choice', 'short'], count).map((f) => f.question); return [list.filter((q) => q.part === 'choice').length, list.filter((q) => q.part === 'short').length, new Set(list.map((q) => q.id)).size, list.map((q) => q.part[0]).join('').replace(/(.)\1+/g, '$1')]; };
is('two kinds give half each', [drawn(60, 60, 40), drawn(60, 60, 5)], [[20, 20, 40, 'cs'], [3, 2, 5, 'cs']]);
is('what one kind lacks comes from the other', [drawn(60, 5, 40), drawn(4, 60, 40), drawn(3, 4, 10)], [[35, 5, 40, 'cs'], [4, 36, 40, 'cs'], [3, 4, 7, 'cs']]);
is('one kind or all kinds: by chance', [drawQuestions(many('choice', 50), ['choice'], 40).length, drawQuestions([...many('choice', 5), ...many('short', 5)], [], 40).length], [40, 10]);
is('pick by kinds', [['choice'], ['choice', 'short'], []].map((parts) => pickQuestions([{ id: 'p', subject: 'toan', questions: [{ id: 'a', part: 'choice' }, { id: 'b', part: 'truefalse' }, { id: 'c', part: 'short' }] }], { subject: 'toan', parts }).map((f) => f.question.id).join('')), ['a', 'ac', 'abc']);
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
is('topic guesses', [['toan', 'Tính giới hạn của dãy'], ['toan', 'hình phẳng giới hạn bởi một parabol'], ['hoa', 'Thủy phân saccharose'], ['sinh', 'Trên mRNA, codon mở đầu'], ['sinh', 'xyz'], ['ly', 'Chu kì bán rã của đồng vị'], ['ly', 'Nén đẳng nhiệt một lượng khí'], ['ly', 'Con lắc đơn']].map(([s, t]) => guessTopic(s, t)), ['gioi-han', 'nguyen-ham-tich-phan', 'carbohydrate', 'di-truyen-phan-tu', 'khac', 'hat-nhan', 'khi-li-tuong', 'dao-dong']);

is('new papers sorted by kind', [
  ['toan', 'Đề thi thử TN THPT 2027 môn Toán trường THPT chuyên Phan Bội Châu – Nghệ An'], ['toan', 'Đề kiểm tra cuối học kỳ 1 môn Toán lớp 12 Sở GD&ĐT Phú Thọ năm học 2026-2027 mã đề 1203 có đáp án'],
  ['toan', 'Đề Khảo Sát Chất Lượng Học Kì 1 Toán 7 Năm 2026 – 2027 Sở GD&ĐT Ninh Bình'], ['toan', 'Đề khảo sát HSG Toán 12 lần 1 năm học 2026-2027'], ['toan', 'Đề kiểm tra cuối kì 1 Toán 11 năm 2026-2027 mã đề 1201'],
  ['hoa', 'Đề thi khảo sát chất lượng môn Hóa học năm 2026 - 2027 trường THPT Ân Thi Hưng Yên'], ['hoa', 'Tóm tắt lý thuyết ôn tập cuối kì 1 Hóa học 12 năm 2027'],
  ['ly', 'Đề thi thử môn Vật lí năm 2027 trường THPT Việt Đức Hà Nội'], ['ly', 'Đề khảo sát chất lượng Vật Lý 11 năm 2027'], ['ly', 'Đề khảo sát địa lý 12 năm 2027'],
  ['sinh', 'Đề thi chọn học sinh khảo sát 2027 môn Toán'], ['sinh', 'Đề thi thử tốt nghiệp THPT 2026 môn Sinh học'], ['sinh', 'Đề khảo sát môn Sinh học 12 năm 2027'],
].map(([s, t]) => paperKind(t, s, '2027')), ['trial', 'test', null, null, null, 'trial', null, 'trial', null, null, null, null, 'trial']);
is('first-term tests that only say the calendar year, and short school years', [['Đề kiểm tra giữa kì 1 môn Sinh học lớp 12 năm 2026 trường THPT Ngô Quyền', '2026-11-22'], ['Đề kiểm tra cuối học kì 1 Sinh học 12 năm học 2025 - 2026', '2026-12-01'], ['Đề kiểm tra giữa học kì 1 Sinh học 12 trường THPT Đỗ Đăng Tuyển 2627', '2026-11-01'], ['Đề kiểm tra giữa kì 1 môn Sinh học lớp 12 năm 2026', '2026-05-22'], ['Đề thi thử tốt nghiệp THPT 2026 lần 1 môn Sinh học', '2026-10-01']].map(([t, d]) => paperKind(t, 'sinh', '2027', d)), ['test', null, 'test', null, null]);
const PAPERS = ['Đề cuối học kỳ 1 Toán 12 năm 2026 – 2027 sở GD&ĐT Phú Thọ', 'Đề Kiểm Tra Cuối Học Kỳ 1 Toán 12 Năm 2026 – 2027 Sở GD&ĐT Phú Thọ', 'Đề thi khảo sát chất lượng môn Toán lớp 12 năm 2026-2027 Sở Hải Phòng - Mã đề 101', '20 đề cuối kì 1 Toán 12 năm 2026 – 2027 theo cấu trúc đề thi sở GD&ĐT Hà Nội',
  'Đề thi thử tốt nghiệp THPT môn Toán năm 2027 trường THPT Chuyên Phan Bội Châu - Mã 1', 'Đề Ôn Tập Học Kỳ 1 Toán 12 Năm 2026 – 2027 Trường THPT Quế Võ Số 2 – Bắc Ninh', 'Đề Thi Kết Thúc Học Kỳ 1 Vật Lí 12 Năm 2026 – 2027 Trường THPT Chuyên KHTN', 'Đề Thi Thử Tốt Nghiệp THPT Năm 2027 Hóa Học Trường THPT Lê Xoay – Phú Thọ', 'Đề cuối học kỳ 1 Toán 12 năm 2026 – 2027 sở GD&ĐT TP Hồ Chí Minh'];
is('where an exam comes from', PAPERS.map(placeOf), ['so phu tho', 'so phu tho', 'so hai phong', '', 'chuyen phan boi chau', '', 'chuyen khtn', 'le xoay phu tho', 'so ho chi minh']);
is('trusted places', PAPERS.map((t) => isTrusted(placeOf(t), DEFAULT_PLACES)), [true, true, true, false, true, false, true, false, true]);
is('trusted places chosen by the user', ['Sở Phú Thọ', 'sở', 'Lê Xoay', ''].map((list) => PAPERS.filter((t) => isTrusted(placeOf(t), list)).length), [2, 4, 1, 0]);
is('a school number is not a Sở', ['Đề Kiểm Tra Cuối Học Kì 1 Toán 12 Năm 2026 – 2027 Trường THPT Quế Võ Số 2', 'Đề kiểm tra giữa học kì 1 môn Sinh học lớp 12 THPT Số 1 Ngô Gia Tự năm 2026 - 2027'].map((t) => isTrusted(placeOf(t), 'Sở')), [false, false]);
is('two ways to write one city', placeOf('Đề cuối học kỳ 1 Toán 12 sở GD&ĐT TPHCM'), 'so ho chi minh');
const store = await (await fetch('../kho-de/danh-sach.json')).json();
is('exam store list', [new Set(store.map((e) => e.id)).size === store.length, store.every((e) => SUBJECTS[e.subject] && e.title && e.count > 0 && e.bytes > 0), store.every((e) => !e.levels || /^[1-4]+$/.test(e.levels))], [true, true, true]);
const copies = joinCopies(PAPERS.slice(0, 5).map((title, i) => ({ subject: 'toan', title, url: `u${i}`, date: `2026-12-2${i}`, host: `h${i}` })));
is('copies of one exam are joined', copies.map((c) => [c.url, c.hosts.length, c.term]), [['u4', 1, 'thu'], ['u3', 1, 'ck1'], ['u2', 1, 'thu'], ['u1', 2, 'ck1']]);
is('exams of interest first', [...copies].sort(byInterest).map((c) => c.url), ['u1', 'u4', 'u2', 'u3']);
is('search in titles', [['Đề cuối học kỳ 1 Toán 12 sở GD&ĐT Hà Tĩnh', 'cuoi ki 1 ha tinh'], ['Đề cuối học kỳ 1 Toán 12 sở GD&ĐT Hà Tĩnh', 'hk1'], ['Đề cuối học kỳ 1 Toán 12', 'kì 2'], ['Giữa kì 1, Sở Hưng Yên', 'gk1 hưng'], ['Đề HKI Toán 12', 'kì 1'], ['Đề số 15', 'đề 1'], ['Đề bất kì', '']].map(([t, q]) => titleMatches(t, q)), [true, true, false, true, true, false, true]);
is('test season', ['2026-12-25', '2027-03-01', '2027-05-01'].map(isTestSeason), [true, false, true]);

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
is('answers on the line of the part heading', readKey('ĐÁP ÁN\nPHẦN I. 1.B 2.A 3.D 4.C\nPHẦN II. Câu 1: a) Đúng b) Sai c) Đúng d) Sai\nPHẦN III: Câu 1: 5 Câu 2: 0,25'), 'BADC???????? / ĐSĐS ???? ???? ???? / 5; 0,25; ?; ?; ?; ?');
is('shared key needs the code', [readKey(byCode).includes('B'), findAnswers(textLines(byCode), TOAN).codes], [false, ['101', '102', '103']]);
is('answers of another code are left out', readKey('Mã đề 101\n1.B 2.A 3.C\nMã đề 102\n1.D 2.D 3.D', '101').slice(0, 12), 'BAC?????????');
is('the letter after the number of the question counts, not the ones that are explained', findAnswers(textLines('LỜI GIẢI PHẦN I\nCâu 1. D. Phương án A là phân li độc lập, B là đồng trội.\nCâu 2. C. Đáp án D là phả hệ.\nCâu 3. A sai vì thừa một đoạn. Chọn B.\nCâu 4. Phương án C là đáp án đúng.'), TOAN).choice.slice(0, 4).join(''), 'DCBC');
is('a heading of the solutions names the part', [...findAnswers(textLines('ĐÁP ÁN\nPHẦN III\nCâu 1: 5\nCâu 2: 8,3\nLời giải Phần II\nCâu 2.\na) Đúng.\nb) Sai.\nc) Đúng.\nd) Sai. Kết quả 0,41'), TOAN).doubts], []);
const shortOf = (t) => answerIn(`Câu 1. Tính giá trị cần tìm.\n${t}`, 'short', true).short;
is('the number an equation ends with', ['Đáp số: 5S = 1240.', 'Đáp số: √7 ≈ 2,65.', 'Đáp số: 2√7 ≈ 5,29.', 'Đáp số: x = 0,8 m.', 'Đáp số: arctan 0,4 ≈ 21,8.', 'Đáp số: ≈ 2,37 giờ.', 'Đáp án: 0,5 = 1/2', 'Đáp số: 3(2 + √3) ≈ 11,2'].map(shortOf), ['1240', '2,65', '5,29', '0,8', '21,8', '2,37', '0,5', '11,2']);
is('a number with something behind it', ['Đáp số: 1 725 000 đồng.', 'Đáp án: 12 (vì x = 3)', 'Đáp án: 3 phát biểu đúng là 1, 2, 4', 'Trả lời: 45%', 'Đáp án: 0,64 (làm tròn đến hàng phần trăm)'].map(shortOf), ['1725000', '12', '3', '45', '0,64']);
is('several numbers are no answer', ['Đáp số: 2 món loại I và 5 món loại II.', 'Đáp số: 8 giờ 15 phút; 7,2 km.', 'Đáp số: 4 7', 'Đáp số: 2√3', 'Đáp án: 2 hoặc 3', 'Đáp số: x = 5; y = 3', 'Đáp số: 5S = 2√3'].map(shortOf), Array(7).fill(null));
is('kind by the answer', [['Lời giải\nĐáp số: 12.', 'short'], ['Lời giải\nVậy có 5 cách. Chọn D.', 'short'], ['Lời giải\na) Đúng. Vì\nb) Sai. Vì\nc) Đúng. Vì\nd) Sai. Vì', 'truefalse'], ['Lời giải\nTa có kết quả', 'short'], ['A. 1 B. 2 C. 3 D. 4\nLời giải\nChọn B.', 'choice']].map(([t, k]) => kindByAnswer(`Câu 1. Tính.\n${t}`, k)), ['short', 'choice', 'truefalse', null, 'choice']);
is('two different answers are flagged', [...findAnswers(textLines('ĐÁP ÁN\n1.B 2.A 3.C\nCâu 2. Ta có\nChọn D'), TOAN).doubts], ['choice-2']);
is('data tables are not answers', readKey('Câu 8. Bảng số liệu ghép nhóm\n1 2 3 4 5\n5 8 3 2 6\nĐiểm 1 2 3 4\nTần số 4 6 7 8\nA. 10 B. 40 C. 50 D. 12'), '???????????? / ???? ???? ???? ???? / ?; ?; ?; ?; ?; ?');
is('code of the paper', [paperCode(textLines('SỞ GD\nMã đề thi 0102\nCâu 1. X')), paperCode(textLines('ĐỀ SỐ 3\nCâu 1. X')), paperCode(textLines('Câu 1. X'))], ['102', '#3', null]);
// Solved papers with the key under each question
is('Key= and Đáp số under the questions', readKey(['PHẦN I. Trắc nghiệm', 'Câu 1. Cho hàm số liên tục trên đoạn đã cho', '<Key=C>', 'PHẦN III. Trả lời ngắn', 'Câu 1. Cho hình chóp có đáy là hình vuông', '<Key=25,4>', 'Lời giải', 'Bảng giá trị', '1 2 3', '2 2 2', 'Câu 2. (0,5 điểm). Cho hàm số bậc ba đã biết', 'Đáp số: 32.'].join('\n')), 'C??????????? / ???? ???? ???? ???? / 25,4; 32; ?; ?; ?; ?');
is('key with "Đề\\câu" in the corner', readKey('PHẦN I\nĐề\\câu 1 2 3 4\n101 A B C D\n102 D C B A', '102').slice(0, 12), 'DCBA????????');
// What people paste, or copy out of a photo
const typed = (t) => { const k = readTyped(t, TOAN); return [SHOW.choice(k.choice), SHOW.truefalse(k.truefalse), SHOW.short(k.short)].join(' / '); };
is('typed answers', [
  'BACDADBCBDAC\nĐSĐĐ ĐSĐS SĐSĐ ĐĐSS\n4,8; 0,88; 540; 21; 13; 2,4',
  'bacdadbcbdac\ndsdd dsds sdsd ddss\n4,8 0,88 540 21 13 2,4',
  '1B 2A 3C 4D 5A 6D 7B 8C 9B 10D 11A 12C\nCâu 1: ĐSĐĐ\nCâu 2: ĐSĐS\nCâu 3: SĐSĐ\nCâu 4: ĐĐSS\n4,8; 0,88; 540; 21; 13; 2,4',
  'PHẦN I: BACDADBCBDAC\nPHẦN II: ĐSĐĐ ĐSĐS SĐSĐ ĐĐSS\nPHẦN III: 4,8; 0,88; 540; 21; 13; 2,4',
].map(typed), Array(4).fill(KEY));
is('a table copied cell by cell', [typed('Câu\n1\n2\n3\n4\nĐáp án\nB\nA\nC\nD'), typed('1\nB\n2\nA\n3\nC\n4\nD')].map((t) => t.slice(0, 12)), ['BACD????????', 'BACD????????']);
is('typed answers of several codes', readTyped('Câu 101 102\n1 A B\n2 C D', TOAN).codes, ['101', '102']);

// Files picked together
is('numbers a site adds to a name', titleOf('p3_de301_1794748923124156138423.pdf'), 'p3 de301');
is('a key called bvt', isKeyName('SINH_THPT_ĐỀ_01-bvt.pdf'), true);
is('key files by name', ['ĐA-HKI-KHÁNH-HÒA (1).pdf', 'dap an de 5.docx', 'Đề số 3 - lời giải chi tiết.pdf', 'ĐỀ-HKI-KHÁNH-HÒA.pdf', 'Đề THPT Đa Phúc.pdf', 'Sở Đà Nẵng 2027.pdf', 'Đề và đáp án Hóa.pdf'].map(isKeyName), [true, true, true, false, false, false, false]);
{
  const file = (name) => ({ starts: new Set(), words: wordsOf(name) });
  const pair = (key, exam) => fits(file(key), file(exam)) > 0.7;
  is('a handover is a key', ['handover - TAP2C3.pdf', 'TAP2C3 - Bài tập tổng hợp.pdf'].map(isKeyName), [true, false]);
  is('a key that names the code of its exam', [pair('handover - TAP2C3.pdf', 'TAP2C3 - Bài tập tổng hợp.pdf'), pair('handover - TAP2C3.pdf', 'TAP2C4 - Toán thực tế.pdf'), pair('Sở Hà Nam.pdf', 'Sở Hà Nội.pdf'), pair('đáp án đề 2.pdf', 'đề 2 - Sở Huế.pdf')], [true, false, false, false]);
}
is('titles from file names', ['ĐỀ-HKI-KHÁNH-HÒA (1).pdf', 'BỘ 15 ĐỀ 8-9 ĐIỂM-ĐỀ.pdf', 'Sở Hà Nội lần 1_2027.docx'].map(titleOf), ['HKI Khánh Hòa', 'Bộ 15 Đề 8–9 Điểm', 'Sở Hà Nội lần 1 2027']);
is('subject of a paper', [subjectIn('a.pdf', textLines('MÔN: Toán - Khối 12')), subjectIn('a.pdf', textLines('Môn thi: VẬT LÍ')), subjectIn('de hoa hoc.pdf', []), subjectIn('a.pdf', textLines('Họ tên thí sinh'))], ['toan', 'ly', 'hoa', null]);
{
  const exam = (head) => textLines(`${head}\nThời gian làm bài: 50 phút\n${Array.from({ length: 18 }, (_, i) => `Câu ${i + 1}. Nội dung`).join('\n')}`);
  is('several exams in one file', splitExams([exam('ĐỀ SỐ 1'), exam('ĐỀ SỐ 2'), textLines('BẢNG ĐÁP ÁN\nĐỀ SỐ 1\n1.A 2.B')]), { exams: [{ from: 1, to: 1, count: 18 }, { from: 2, to: 3, count: 18 }], tail: 3 });
  const long = (n) => textLines(`Đề thi thử môn Hóa, đề số 01 Trang ${n}\n${Array.from({ length: n < 3 ? 9 : 4 }, (_, i) => `Câu ${n < 3 ? i + 1 + (n - 1) * 9 : i + 1}. Nội dung`).join('\n')}`);
  const mid = textLines(`PHẦN III\nCâu 1. Một câu hỏi trả lời ngắn\nTRƯỜNG THPT A\nĐỀ THI THỬ – ĐỀ SỐ 2\n${exam('PHẦN I').map((l) => l.text).join('\n')}`);
  is('an exam that starts further down the page', splitExams([exam('ĐỀ SỐ 1'), mid]).exams, [{ from: 1, to: 2, count: 19, stop: 2 }, { from: 2, to: Infinity, count: 18, head: 2 }]);
  const choice = (n, tag) => Array.from({ length: n }, (_, i) => `Câu ${i + 1}. Nội dung ${tag} số ${i + 1} của đề này là gì?\nA. Một B. Hai C. Ba D. Bốn`).join('\n');
  const whole = (tag) => `PHẦN I\n${choice(12, tag)}\nPHẦN II\nCâu 1. Đoạn ${tag}\na) Một\nb) Hai\nc) Ba\nd) Bốn\nPHẦN III\nCâu 1. Có bao nhiêu cá thể ${tag} trong quần thể?\nĐáp án:`;
  is('exams without a title', splitExams([textLines(`${whole('một')}\n${whole('hai')}`)]).exams.map((e) => [e.from, e.count, e.head]), [[1, 14, undefined], [1, 14, 34]]);
  is('questions repeated with their solutions are no new exam', splitExams([textLines(whole('một')), textLines(whole('một'))]).exams.map((e) => e.count), [14]);
  const starts = (list) => withHeads(list, findHeads([list]).heads[0]);
  const marked = (lines) => starts(textLines(lines.join('\n'))).map((l) => l.text.slice(0, 8));
  const body = 'Ở một loài thực vật, xét hai cặp gene?';
  is('other ways to number questions', [marked([`Câu 1 ${body}`, `Câu 2 – ${body}`, `Câu hỏi 3: ${body}`, `Cau 4, ${body}`]), marked([1, 2, 3, 4, 5].map((n) => `Bài ${n}. ${body}`)), marked([1, 2, 3, 4, 5, 6].flatMap((n) => [`${n}. ${body}`, 'A. Một B. Hai C. Ba D. Bốn'])).filter((t) => !t.startsWith('A'))],
    [['Câu 1. Ở', 'Câu 2. Ở', 'Câu 3. Ở', 'Câu 4. Ở'], [1, 2, 3, 4, 5].map((n) => `Câu ${n}. Ở`), [1, 2, 3, 4, 5, 6].map((n) => `Câu ${n}. Ở`)]);
  const numbered = (under) => marked([1, 2, 3, 4, 5, 6, 7].flatMap((n) => [`${n}. ${body}`, ...under(n)])).filter((t) => /^(Câu )?\d/.test(t));
  is('numbers alone, for a paper without options', [numbered((n) => (n % 3 ? ['Đáp số:'] : ['a) Một', 'b) Hai', 'c) Ba', 'd) Bốn'])), numbered(() => [])], [[1, 2, 3, 4, 5, 6, 7].map((n) => `Câu ${n}. Ở`), [1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. ${body}`.slice(0, 8))]);
  is('the sign stands before the number', marked([`Câu 1. ${body}`, `Câu 2. ${body}`, `Câu . 3 các cấu hình sau, có bao nhiêu cấu hình đúng?`, `Câu. 4 ${body}`]).slice(2), ['Câu 3. c', 'Câu 4. Ở']);
  const spread = (lines) => starts(lines.map((text, i) => ({ text, y: i * 35, height: 26 }))).map((l) => l.text).filter((t) => /^Câu \d+\. ?/.test(t)).map((t) => parseInt(t.slice(4), 10));
  is('numbers that stand alone on their line', [spread([1, 2, 3, 4, 5].flatMap((n) => (n % 2 ? [`Câu ${n} ${body}`, 'thêm một dòng của câu này'] : [`Câu ${n}`, '𝑦', body]))), spread([1, 2, 3, 4].flatMap((n) => [`Câu ${n}`, body]))], [[1, 2, 3, 4, 5], [1, 2, 3, 4]]);
  is('cells of a table are no questions', spread([1, 2, 3, 4, 5].flatMap((n) => [`Câu ${n}`, 'ABCDA'[n - 1]])), []);
  is('lost questions do not end the row', spread([1, 2, 7, 8, 9, 40, 10, 11].map((n) => `Câu ${n} ${body}`)), [1, 2, 7, 8, 9, 10, 11]);
  is('a part whose first question was lost', spread([1, 2, 3, 4, 5, 6, 2, 3, 4].map((n) => `Câu ${n} ${body}`)), [1, 2, 3, 4, 5, 6, 2, 3, 4]);
  is('the number breaks a sentence', spread([`Câu 1 ${body}`, `Câu 2 ${body}`, `Câu 3 ${body}`, 'Dùng kết quả đã tìm được ở', 'Câu 4', 'để tính tỉ lệ kiểu hình của đời con.']), [1, 2, 3]);
  is('a sentence that names a question', marked([`Câu 1. ${body}`, `Câu 2. ${body}`, `Câu 3. ${body}`, 'Câu 4 và câu 5 dùng chung các dữ kiện sau đây.'])[3], 'Câu 4 và');
  is('headings of parts', ['II. TRẮC NGHIỆM ĐÚNG SAI', 'PHẦN III', 'B. TỰ LUẬN (3 điểm)', 'A. Đúng, sai', 'Câu trắc nghiệm nào sau đây đúng?'].map(sectionOf), [{ index: null, kind: 'truefalse' }, { index: 2, kind: null }, { index: null, kind: 'essay' }, null, null]);
  is('number of an exam', ['ĐỀ SỐ 1', 'ĐỀ THI THỬ CUỐI KÌ I – ĐỀ SỐ 2', 'LỜI GIẢI CHI TIẾT ĐỀ 03', 'Đáp án đề số 4:', 'Đề số 1 gồm 4 trang', 'Câu 1. Đề 2'].map(examNumber), [1, 2, 3, 4, null, null]);
  const many = textLines('Đáp án\nĐỀ SỐ 1\n1.A\nĐỀ SỐ 2\n1.B\nLỜI GIẢI ĐỀ 1\nVì A');
  is('one exam of a shared key', [1, 2, null].map((n) => many.filter(examFilter(n)).length), [5, 3, 7]);
  is('a title on top of every page is not a new exam', splitExams([long(1), long(2), long(3), long(4)]).exams.length, 1);
  is('one exam with solutions stays one', splitExams([exam('ĐỀ SỐ 1'), textLines('HƯỚNG DẪN GIẢI\nCâu 1. A\nCâu 2. B')]).exams, [{ from: 1, to: Infinity, count: 18 }]);
}

// Photos
is('misread starts of a line', ['Ề Cầu l, Cho hàm số', 'Cầâu 12. Tính', 'PHẨNI. Học sinh', 'PHẦN III: Trả lời', 'Theo câu 3. ta có'].map(fixStart), ['Câu 1. Cho hàm số', 'Câu 12. Tính', 'PHẦN I. Học sinh', 'PHẦN III. Trả lời', 'Theo câu 3. ta có']);
is('photographed key is tidied', tidyKey(textLines('Câu 1 2 3 $ 5 IuH\nĐáp án B A (@ D A D B').map((l) => ({ ...l, items: l.text.split(' ').map((str, i) => ({ str, x: i * 10, w: 8, h: 8 })) }))).map((l) => l.text)[1], 'Đáp án B A C D A D B');
{
  // Four options, a pen ring around B, and colored print that only looks like a ring
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1200, 300);
  ctx.font = 'bold 22px serif';
  ctx.fillStyle = '#000';
  const four = [...'ABCD'].map((letter, i) => { ctx.fillText(`${letter}. 1`, 100 + i * 250, 200); return { letter, x: 100 + i * 250, y: 200, h: 20, page: 0 }; });
  ctx.fillStyle = '#1a3fd0';
  ctx.fillText('C. 1', 600, 200);
  ctx.fillText('10 điểm 4,5', 100, 80);
  ctx.strokeStyle = '#d02020';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(360, 192, 20, 24, 0, 0.4, 6.1);
  ctx.stroke();
  const rings = findRings(canvas).map((r) => ({ ...r, page: 0 }));
  is('a pen ring marks the option', [rings.length, ringed(four, rings)?.letter, ringed(four.filter((l) => l.letter !== 'B'), rings)?.letter, ringed(four, [])], [1, 'B', 'B', null]);
  ctx.beginPath();
  ctx.ellipse(610, 192, 20, 24, 0, 0, 6.3);
  ctx.moveTo(100, 180); ctx.lineTo(125, 208);
  ctx.moveTo(600, 215); ctx.lineTo(700, 212);
  ctx.stroke();
  is('red ring on a blue letter', findRings(canvas).length, 1);
  is('ring joined to an underline, next to a cross', [circled(four.map((l) => (l.letter === 'B' ? { ...l, y: 100 } : l)), () => canvas), circled(four, () => canvas)], ['C', null]);
  const word = { ...rings[0], x: rings[0].x + 80 };
  is('a ring around a word next to the options', [ringed(four, [...rings, word]), ringed(four, [...rings, word], true)?.letter], [null, 'B']);
  is('a letter printed in color is not a ring', ringed(four, [{ ...rings[0], x: four[0].x, y: four[0].y - four[0].h * 0.75, w: four[0].h * 0.75, h: four[0].h * 0.8 }]), null);
  is('two rings are not an answer', ringed(four, [...rings, { ...rings[0], x: rings[0].x + 250 }]), null);
}
{
  // Letters printed in the blue of the pen, and rings that run into a line of working.
  const page = Object.assign(document.createElement('canvas'), { width: 1000, height: 200 });
  const x = page.getContext('2d');
  const four = [...'ABCD'].map((letter, i) => ({ letter, x: 100 + i * 220, y: 110, h: 20, page: 0 }));
  const look = (...marks) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 200);
    x.fillStyle = x.strokeStyle = '#1a3fd0'; x.font = '26px serif'; x.lineWidth = 3;
    four.forEach((l) => x.fillText(`${l.letter}.`, l.x, l.y));
    x.fillText('(1; 2; 3)', 140, 110);
    for (const draw of marks) { x.beginPath(); draw(); x.stroke(); }
    return closedRound(four, () => page);
  };
  const ring = (i, to = 6.3) => () => x.ellipse(110 + i * 220, 102, 22, 24, 0, 0, to);
  const line = () => { x.moveTo(330, 126); x.lineTo(560, 120); };
  is('a ring in the color of the print', [look(ring(1)), look(ring(1), line), look(ring(2, 6.15)), look(), look(line), look(ring(0), ring(3))], ['B', 'B', 'C', null, null, null]);
}
{
  const m = (o) => new Map(Object.entries(o));
  const plan = (mine, base, theirs) => Object.entries(planSync(m(mine), m(base), m(theirs))).filter(([, l]) => l.length).map(([k, l]) => `${k}:${l}`).join(' ');
  is('sync: first time keeps everything of both sides', plan({ a: 1, b: 2 }, {}, { b: 2, c: 3 }), 'take:c send:a');
  is('sync: first time, the newer one wins', plan({ a: 1, b: 5 }, {}, { a: 2, b: 4 }), 'take:a send:b both:a,b');
  is('sync: one side changed', plan({ a: 1, b: 9 }, { a: 1, b: 1 }, { a: 3, b: 1 }), 'take:a send:b');
  is('sync: a wrong clock does not undo the only change', plan({ a: 1 }, { a: 5 }, { a: 5 }), 'send:a');
  is('sync: deleted on one side', plan({ a: 1 }, { a: 1, b: 1 }, { b: 1 }), 'drop:a erase:b');
  is('sync: changed on one side and deleted on the other stays', plan({ a: 2 }, { a: 1, b: 1 }, { b: 2 }), 'take:b send:a');
  is('sync: nothing to do', plan({ a: 1 }, { a: 1, z: 1 }, { a: 1 }), '');
  is('sync: file names like git', await blobSha('chữ\n'), '30ab85bbacbf4eafda883574ffd4857705379a96');
}
is('pasted text: loose marks', cleanText('Tính nhầm đạo hàm'.normalize('NFD')), 'Tính nhầm đạo hàm');
is('pasted text: TCVN3', cleanText('\u00a7æi ®¬n vÞ tr­íc khi thay sè'), 'Đổi đơn vị trước khi thay số');
is('pasted text: VNI', cleanText('Ñoåi ñôn vò tröôùc khi thay soá'), 'Đổi đơn vị trước khi thay số');
is('pasted text: signs', cleanText('𝑥² \uf0ae 𝟐, H₂O\u200b\u00a0ﬁ \\(x^2\\)'), 'x² → 2, H₂O fi $x^2$');
['CuSO₄·5H₂O, 10 µm, 25°C, m² ± 0,5', 'toán hoài khoá hòa', 'Áp dụng sai công thức', 'x ≥ 2 → y « a »', 'NaCl·KCl, tia α và β'].forEach((t) => is(`pasted text left alone: ${t}`, cleanText(t), t));
is('a note or a picture is a reason too', [{}, { reason: 'doc-au' }, { note: 'x' }, { noteImages: ['a'] }].map(hasReason), [false, true, true, true]);
is('last wrong answer of a question', wrongOf({ id: 'p/1' }, wrongAnswers([{ finishedAt: 2, answers: [{ packId: 'p', questionId: '1', points: 0, max: 1, answer: 'B' }] }, { finishedAt: 1, answers: [{ packId: 'p', questionId: '1', points: 0, max: 1, answer: 'C' }] }])), 'B');
is('crop frame stays inside the photo', [moveFrame({ l: 0, t: 0, r: 1, b: 1 }, 'lt', 0.2, -0.3), moveFrame({ l: 0.5, t: 0.5, r: 0.9, b: 0.9 }, 'move', 0.4, -0.9), moveFrame({ l: 0, t: 0, r: 0.5, b: 1 }, 'r', -0.9, 0)].map((f) => [f.l, f.t, f.r, f.b].map((v) => Math.round(v * 100))), [[20, 0, 100, 100], [60, 0, 100, 40], [0, 0, 6, 100]]);
{
  const glucose = 'Câu 4. Glucose có nhiều trong quả nho chín. a) Glucose là một monosaccharide. b) Glucose tan tốt trong nước vì phân tử có nhiều nhóm OH. c) Lên men 180 gam glucose với hiệu suất 75% thu được 69 gam ethanol. d) Glucose có vị ngọt.';
  is('statements are as hard as what they say, not harder the later they come', [guessLevel('hoa', 'truefalse', glucose, 0, 4), guessLevel('hoa', 'truefalse', glucose, 3, 4)], [[1, 2, 3, 1], [1, 2, 3, 1]]);
  is('to know, to judge, to work out', ['Câu 18. Chất nào sau đây thuộc loại monosaccharide? A. Cellulose. B. Tinh bột. C. Saccharose. D. Fructose.', 'Câu 1. Phát biểu nào sau đây về glucose là đúng? A. Không tan trong nước. B. Là polymer. C. Có phản ứng tráng bạc. D. Có vị đắng.',
    'Câu 1. Lên men 45 gam glucose với hiệu suất 80%, hấp thụ hết khí sinh ra vào nước vôi trong dư, thu được m gam kết tủa. Giá trị của m là A. 40. B. 50. C. 20. D. 25.'].map((t) => guessLevel('hoa', 'choice', t, 0, 18)), [1, 2, 3]);
  is('a short answer is never plain recall', [guessLevel('hoa', 'short', 'Câu 6. Phân tử saccharose có bao nhiêu nguyên tử oxygen?'), guessLevel('hoa', 'short', 'Câu 1. Đun 6 gam acetic acid với 9,2 gam ethanol, hiệu suất 60%, thu được bao nhiêu gam ester?')], [2, 3]);
  is('comparing is harder than naming', ['Câu 9. Chiến dịch nào mở đầu cuộc Tổng tiến công năm 1975?', 'Câu 1. Điểm giống nhau giữa hai cuộc kháng chiến là gì?'].map((t) => guessLevel('su', 'choice', t)), [1, 3]);
  is('only a picture without words goes by its place', [guessLevel('toan', 'choice', '', 0, 12), guessLevel('toan', 'choice', '', 11, 12), guessLevel('toan', 'truefalse', '', 3, 4), guessLevel('toan', 'short', '', 5, 6)], [1, 3, [2, 2, 2, 2], 4]);
}
{
  const { pack } = checkPack({ ...scan, rev: 2, questions: [{ ...scan.questions[0], ownImage: true, byWords: true }, scan.questions[1]] });
  is('an exam keeps which correction it holds, and what comes from the user', [pack.rev, pack.questions.map((x) => [!!x.ownImage, !!x.byWords])], [2, [[true, true], [false, false]]]);
  const change = { images: new Map([['1', 'new']]) };
  is('a new picture does not replace one from the user', [withPicture({ id: '1', image: 'old' }, change), withPicture({ id: '1', image: 'mine', ownImage: true }, change), withPicture({ id: '1', image: 'mine', ownImage: true }, { ...change, isOwn: true }), withPicture({ id: '2', image: 'old' }, change)].map((x) => x.image), ['new', 'mine', 'new', 'old']);
  const print = (seed, rows) => Uint8Array.from({ length: rows * 48 }, (_, i) => ((i * 7919 + seed * i * i) % 97 < 30 ? (i * 31 + seed) % 9 : 0));
  const [whole, other] = [print(1, 60), print(5, 60)];
  const { score, shift } = alike(whole.subarray(0, 40 * 48), whole);
  is('a picture that was cut short is found in the whole one', [Math.round(score * 1000), shift, alike(whole, other).score < 0.9], [1000, 0, true]);
}
is('the frame around one line of a question can be low', moveFrame({ l: 0, t: 0.5, r: 1, b: 0.55 }, 't', 0, 0.2, 0.01).t.toFixed(2), '0.54');
is('paper without answers can be practised', (() => { const p = checkPack({ ...scan, questions: [{ ...scan.questions[0], answer: '', unsolved: true, guessed: true, level: 2 }, scan.questions[1]] }); return [p.errors, isSolved(p.pack), pickQuestions([p.pack], { subject: scan.subject }).map((f) => f.question.id)]; })(), [[], false, ['1', '2']]);
is('work waiting for an answer counts as work, not as points', workDays([{ subject: 'toan', on: '2027-01-02', answers: [], waiting: [{}, {}] }], []).map((d) => [d.questions, d.max, d.rate]), [[2, 0, null]]);

is('level of a question on its own', [guessLevelAlone('toan', 'choice'), guessLevelAlone('hoa', 'truefalse'), guessLevelAlone('sinh', 'short', 'Tính xác suất để con đầu lòng mắc bệnh')], [2, 2, 3]);

// Review plan close to the exam, and a limited number a day
{
  const exam = '2027-06-11';
  const finish = (start) => { let c = firstStep(start); const days = [c.dueOn]; while (!c.mastered) { c = afterReview(c, true, c.dueOn, exam); if (c.dueOn) days.push(c.dueOn); } return days; };
  is('normal gaps far from the exam', finish('2027-01-01'), ['2027-01-02', '2027-01-05', '2027-01-12', '2027-02-02']);
  is('shorter gaps end before the exam', [finish('2027-05-28').at(-1) < exam, finish('2027-06-05').at(-1) <= '2027-06-10'], [true, true]);
  is('a date past the exam moves to the day before', dueDay({ dueOn: '2027-07-01' }, '2027-06-01', exam), '2027-06-10');
  const learned = { mastered: true, step: 4, dueOn: null, history: [{ on: '2027-02-02', correct: true }] };
  is('learned questions come back once at the end', [isDue(learned, '2027-05-20', exam), isDue(learned, '2027-05-21', exam), isDue(afterReview(learned, true, '2027-05-22', exam), '2027-05-30', exam), afterReview(learned, false, '2027-05-22', exam).mastered], [false, true, false, false]);
  const make = (n, more = {}) => ({ id: `${n}`, subject: 'toan', topic: 'khac', dueOn: '2027-01-02', ...more });
  const cards = [...Array.from({ length: 18 }, (_, i) => make(i)), make('hard', { history: [{ on: '2026-12-20', correct: false }] }), make('weak', { topic: 'day-so' })];
  const q = (more) => reviewQueue({ cards, attempts, today: '2027-01-03', examDate: exam, limit: 15, ...more });
  is('15 a day, often missed and weak topics first', [q().now.length, q().later.length, q().now.slice(0, 2).map((c) => c.id)], [15, 5, ['hard', 'weak']]);
  is('a star comes first in the reviews', q({ stars: new Set(['7']) }).now[0].id, '7');
  is('reviews already done count', q({ cards: [...cards, make('done', { dueOn: '2027-01-06', history: [{ on: '2027-01-03', correct: true }] })] }).now.length, 14);
  is('a deleted question counts as well, and brings no other one', q({ gone: asCards([goneFrom(make('away', { history: [{ on: '2027-01-03', correct: true }] }))], cards) }).now.length, 14);
  is('a bigger share when the exam is near', q({ today: '2027-06-10' }).now.length, 20);
  const t = reminderTimes('20:00', exam, new Date('2027-01-03T21:00:00'));
  is('reminder starts tomorrow when the hour has passed', [t.start, t.end], ['20270104T200000', '20270104T202000']);
  is('no reminder on the exam day', reminderTimes('20:00', exam, new Date('2027-06-10T21:00:00')), null);
}

// Progress from day to day
{
  const at = (subject, on, score) => ({ id: subject + on, kind: 'paper', full: true, subject, on, finishedAt: 1, score, max: 10, answers: [] });
  const list = [at('toan', '2027-01-01', 8), at('hoa', '2027-01-02', 7), at('sinh', '2027-01-03', 9), at('toan', '2027-01-12', 9), { ...at('hoa', '2027-01-12', 2), sample: true }];
  const days = scoreDays(list);
  is('total needs all three subjects', days.map((d) => [d.total, d.change]), [[null, null], [null, null], [24, null], [24.5, 0.5]]);
  is('change over 7 days, or since the first total', [totalNow(days, '2027-01-13'), totalNow(days, '2027-01-12').since, totalNow(days.slice(0, 3), '2027-01-03').change], [{ total: 24.5, change: 0.5, since: null, missing: [] }, null, null]);
  is('subjects still missing', [totalNow(days.slice(0, 1), '2027-01-01').missing, totalNow([], '2027-01-01').missing], [['hoa', 'sinh'], ['toan', 'hoa', 'sinh']]);
  is('total of the chosen subjects', [scoreDays(list, ['toan', 'hoa']).at(-1).total, totalNow(scoreDays(list, ['toan', 'ly']), '2027-01-13', ['toan', 'ly']).missing], [15.5, ['ly']]);
  is('work of a day', workDays([{ on: '2027-01-01', answers: [{ points: 0.25, max: 0.25 }, { points: 0, max: 0.25 }] }], [{ history: [{ on: '2027-01-01', correct: true }, { on: '2027-01-01', correct: false, inRun: true }] }]).map((d) => [d.questions, d.rate, d.reviews, d.right]), [[2, 50, 1, 1]]);
}

is('streak of study days', (() => { const d = studyDays([{ on: '2027-01-01', kind: 'paper', answers: [] }, { on: '2027-01-02', kind: 'practice', answers: [{ points: 1, max: 1 }] }, { on: '2026-12-31', kind: 'practice', sample: true, answers: [{ points: 1, max: 1 }] }], [{ history: [{ on: '2027-01-03', correct: true }] }]); return [streakOf(d, '2027-01-03'), streakOf(d, '2027-01-04'), streakOf(d, '2027-01-05'), d.get('2027-01-02')]; })(), [3, 3, 0, 1]);

// Two rules for the layout of one class name: the later one breaks every page that was made for the first.
{
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(await (await fetch('../style.css')).text());
  const names = [...sheet.cssRules].filter((r) => r.selectorText && r.style.display).flatMap((r) => r.selectorText.split(',')).map((s) => s.trim()).filter((s) => /^\.[\w-]+$/.test(s));
  is('each class name is laid out once', [names.length > 30, names.filter((s, i) => names.indexOf(s) !== i)], [true, []]);
}

// Reviews of questions that were deleted from the mistake book
{
  const on = (day, correct = true, more = {}) => ({ on: day, correct, ...more });
  const card = { id: 'p/1', subject: 'hoa', topic: 'este', createdOn: '2027-01-01', history: [on('2027-01-02', false), on('2027-01-03', false, { inRun: true }), on('2027-01-05')] };
  const kept = goneFrom(card);
  const days = (cards) => cards.map((c) => [c.id, c.subject, c.history.map((h) => h.on)]);
  is('deleted: its reviews stay', [isGone(kept), days(asCards([kept], []))], [true, [['p/1', 'hoa', ['2027-01-02', '2027-01-05']]]]);
  is('deleted: nothing to keep', [goneFrom({ ...card, history: [] }), goneFrom({ ...card, history: [card.history[1]] }), goneFrom({ ...card, sample: true })], [null, null, null]);
  is('deleted and put back: nothing counts twice', [asCards([kept], [card]), days(asCards([kept], [{ ...card, history: [on('2027-01-05')] }]))], [[], [['p/1', 'hoa', ['2027-01-02']]]]);
  is('deleted twice: the days add up', days(asCards([goneFrom({ ...card, history: [on('2027-01-05'), on('2027-01-09')] }, kept)], [])), [['p/1', 'hoa', ['2027-01-02', '2027-01-05', '2027-01-09']]]);
  is('deleted: the day is still a day of work', [streakOf(studyDays([], asCards([kept], [])), '2027-01-05'), workDays([], asCards([kept], [])).map((d) => [d.reviews, d.right])], [1, [[1, 1], [1, 0]]]);
  const missed = { id: 'a', kind: 'exam', subject: 'hoa', on: '2027-01-01', finishedAt: 1, answers: [{ packId: 'p', questionId: '1', topic: 'este', part: 'choice', points: 0, max: 0.25 }] };
  const isHard = (cards) => rankFor('hoa', { attempts: [missed], cards, today: '2027-01-06' }).of('p/1', { topic: 'este', part: 'choice' }).isHard;
  is('deleted after a right review: not a hard question any more', [isHard([]), isHard([card]), isHard(asCards([kept], []))], [true, false, false]);
}

// Exam parts from the numbers printed on the paper
{
  const { parts } = SUBJECTS.hoa;
  const row = (from, to, part) => Array.from({ length: to - from + 1 }, (_, i) => ({ n: from + i, part }));
  const show = (marks) => { const p = planParts(marks, parts); return [p.numbers.choice.length, p.numbers.truefalse.length, p.numbers.short.length, p.gaps.map((g) => `${g.part}-${g.n}`).join()]; };
  const full = [...row(1, 18, 0), ...row(1, 4, 1), ...row(1, 6, 2)];
  const without = (i) => full.filter((_, k) => k !== i);
  const plain = (marks) => marks.map(({ n }) => ({ n }));
  is('full paper', show(full), [18, 4, 6, '']);
  is('one question missed, with headings', [show(without(4)), show(without(18)), show(without(24)), show(without(27))], [[17, 4, 6, 'choice-5'], [18, 3, 6, 'truefalse-1'], [18, 4, 5, 'short-3'], [18, 4, 5, '']]);
  is('one question missed, no headings', [show(plain(without(19))), show(plain(without(22)))], [[18, 3, 6, 'truefalse-2'], [18, 4, 5, 'short-1']]);
  is('numbers that run on to 28', [show(row(1, 28).filter((m) => m.n !== 20)), show([...row(1, 18, 0), ...row(19, 22, 1), ...row(23, 27, 2)])], [[18, 3, 6, 'truefalse-2'], [18, 4, 5, '']]);
  is('two missed, one added by hand', show(full.filter((_, k) => k !== 2).map((m, k) => (k === 18 ? {} : m)).slice(0, 26)), [17, 4, 5, 'choice-3']);
  is('photos and multiple choice only', [show(Array(20).fill({})), show(row(1, 40))], [[18, 2, 0, ''], [40, 0, 0, '']]);
  const hit = (i, text) => findMissed(without(i), parts, (a, b) => (a === full[i - 1] && b === full[i + 1] ? [{ text }] : []));
  const mc = (n) => Array(n).fill('choice');
  const [tf, sh] = [(n) => Array(n).fill('truefalse'), (n) => Array(n).fill('short')];
  const fit = (marks, kinds, more) => { const own = marks.map((m) => ({ ...m })); const p = fitParts(own, kinds, parts, more); const { numbers } = planParts(own, p); return [numbers.choice.length, numbers.truefalse.length, numbers.short.length].join(' '); };
  is('one kind of question', [fit(plain(row(1, 40)), mc(40)), fit(plain(row(1, 25)), mc(25)), fit(plain(row(1, 28)), mc(28)), fit(plain(row(1, 10)), sh(10)), fit(plain(row(1, 10)), tf(10))], ['40 0 0', '25 0 0', '28 0 0', '0 0 10', '0 10 0']);
  is('two kinds', [fit([...row(1, 18, 0), ...row(19, 28, 1)], [...mc(18), ...tf(10)]), fit([...row(1, 12, 0), ...row(1, 3, 1)], [...mc(12), ...sh(3)]), fit([...row(1, 20, 0), ...row(1, 8, 1)], [...mc(20), ...sh(8)])], ['18 10 0', '12 0 3', '20 0 8']);
  is('a usual paper stays as it is', [fit(full, [...mc(18), ...tf(4), ...sh(6)]), fit(full, [...mc(15), ...sh(3), ...tf(2), ...sh(8)]), fit(plain(without(27)), [...mc(18), ...tf(4), ...sh(5)]), fit(Array(28).fill({}), Array(28).fill(null))], ['18 4 6', '18 4 6', '18 4 5', '18 4 6']);
  is('options that are pictures do not make a new part', fit(plain(row(1, 40)), [...mc(20), ...sh(2), ...mc(18)]), '40 0 0');
  is('a school exam with more choices than usual', Object.values(fitParts([...row(1, 20, 0), ...row(1, 4, 1), ...row(1, 2, 2)], [...mc(20), ...tf(4), ...sh(2)], parts)).map((p) => p.count), [20, 4, 2]);
  is('a school exam that prints the count of one part only', Object.values(fitParts([...row(1, 20, 0), ...row(1, 4, 1), ...row(1, 2, 2)], [...mc(20), ...tf(4), ...sh(2)], parts, { printed: { 0: 20 } })).map((p) => p.count), [20, 4, 2]);
  is('a school subject has as many questions as there are', Object.values(fitParts([...row(1, 16, 0), ...row(1, 4, 1), ...row(1, 4, 2)], [...mc(16), ...tf(4), ...sh(4)], parts, { isFree: true })).map((p) => p.count), [16, 4, 4]);
  is('a printed count that is not reached', Object.values(fitParts([...row(1, 18, 0), ...row(1, 4, 1), ...row(1, 5, 2)], [...mc(18), ...tf(4), ...sh(5)], parts, { printed: { 0: 18, 1: 4, 2: 6 } })).map((p) => p.count), [18, 4, 6]);
  is('a missing question leaves its place', planParts(row(1, 40).filter((m) => m.n !== 7), fitParts(row(1, 40).filter((m) => m.n !== 7), mc(39), parts)).gaps, [{ part: 'choice', n: 7 }]);
  is('kind by words', ['Chọn câu đúng. A. Một B. Hai C. Ba D. Bốn', 'Đúng hay sai? a) Một b) Hai c) Ba d) Bốn', 'Có bao nhiêu cá thể trong quần thể?', 'Câu 5'].map(partByWords), ['choice', 'truefalse', 'short', null]);
  is('kind by heading', ['PHẦN II. Câu trắc nghiệm đúng sai', 'PHẦN I. TRẢ LỜI NGẮN', 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn', 'PHẦN II'].map(partByHeading), ['truefalse', 'short', 'choice', null]);
  const key = (text, p) => findAnswers(textLines(text), p);
  // Questions gathered from several papers
  const at = (...numbers) => numbers.map((n) => ({ n }));
  const mixed = ['choice', 'truefalse', 'short', 'choice', 'choice', 'short', 'truefalse', 'choice', 'choice'];
  is('gathered questions', [areCollected(at(17, 3, 22), mc(3)), areCollected(at(17, 3, 22, 8, 11, 25, 6, 14, 28, 9), mc(10)), areCollected(plain(row(1, 9)), mixed)], [true, true, true]);
  is('a paper is not a gathering', [areCollected(full, [...mc(18), ...tf(4), ...sh(6)]), areCollected(plain(row(1, 40)), mc(40)), areCollected(full.filter((_, i) => i % 5), [...mc(14), ...tf(3), ...sh(5)]), areCollected([...row(1, 12, 0), ...row(1, 4, 1), ...row(1, 6, 2)], [...mc(12), ...tf(4), ...sh(6)])], [false, false, false, false]);
  is('kinds that take turns', [areMixed(plain(row(1, 9)), mixed), areMixed(full, [...mc(18), ...tf(4), ...sh(6)]), areMixed(plain(row(1, 28)), [...mc(18), ...tf(4), ...sh(6)])], [true, false, false]);
  is('one kind comes back, told by the answers', [areMixed(plain(row(1, 9)), Array(9).fill('short'), ['short', 'short', 'truefalse', 'short', 'short', 'short', 'short', 'short', 'short']), areMixed(plain(row(1, 9)), Array(9).fill('short'), Array(9).fill('short')), areMixed(plain(row(1, 28)), [...mc(18), ...tf(4), ...sh(6)], [...mc(18), ...tf(4), ...sh(6)]), areMixed(full, [...mc(18), ...tf(4), ...sh(6)], [...mc(17), 'short', ...tf(4), ...sh(6)])], [true, false, false, false]);
  is('numbers that are missing in a row', [lostNumbers(at(1, 2, 5, 6)), lostNumbers(at(1, 2, 3)), lostNumbers(at(1, 2, 1, 2)), lostNumbers(at(2, 3))], [[3, 4], [], [], [1]]);
  const gathered = (marks, kinds) => { const p = collectedParts(marks, kinds, parts); return [marks.map((m) => `${m.part}-${m.place}`).join(' '), Object.values(p).map((x) => x.count)]; };
  is('gathered questions keep their numbers', gathered(at(17, 3, 22), ['choice', 'truefalse', null]), ['0-17 1-3 0-22', [22, 3, 0]]);
  is('the same number twice: counted anew', gathered(at(17, 17, 8), ['choice', 'choice', 'short']), ['0-1 0-2 2-1', [2, 0, 1]]);
  is('points are no answer', [key('ĐÁP ÁN PHẦN III\nCâu 1 (0,5 điểm). Đáp số: 12\nCâu 2: (2,5 điểm)\nCâu 3 [0,25đ]: 7', parts).short.slice(0, 3)], [['12', null, '7']]);
  is('two different numbers in one solution', [...key('ĐÁP ÁN PHẦN III\nCâu 1. Đáp số: 3\nVậy R có 3 lớp\nĐáp số: 1\nCâu 2. Đáp số: 5\nVậy là 5. Đáp án: 5', parts).doubts], ['short-1']);
  const lines = (...texts) => texts.flatMap((t, i) => textLines(t).map((l) => ({ ...l, y: i * 20 })));
  const each = findInEach([{ part: 'choice', n: 17, lines: lines('Câu 17. Chất nào là ester?', 'A. a B. b C. c D. d', 'Chọn B') }, { part: 'short', n: 22, lines: lines('Câu 22. Tính m.', 'Đáp án: 12,5') }, { part: 'choice', n: 8, lines: lines('Câu 8. Chất nào tan?', 'A. a B. b C. c D. d') }, { part: 'choice', n: 9, lines: [] }]);
  is('each gathered question is read alone', [each.choice[16], each.short[21], each.choice[7] ?? null, each.choice[8] ?? null], ['B', '12,5', null, null]);
  const own = (more) => cardFrom({ part: 'choice', image: 'x', answer: 'B', topic: 'ester-lipid', level: 3, ...more }, { subject: 'hoa', from: 'Trắc nghiệm câu 17', day: '2026-12-26' });
  is('a card from a file', [own({}).answer, own({}).text, own({}).createdOn, own({}).dueOn > '2026-12-26', isWaiting(own({}))], ['Đáp án: B', 'Trắc nghiệm câu 17', '2026-12-26', true, false]);
  is('without an answer it waits for one, unless there is a picture', [isWaiting(own({ unsolved: true })), isWaiting(own({ unsolved: true, explainImage: 'y' })), own({ unsolved: true, topic: 'khac' }).guessed], [true, false, ['topic']]);
  const two = fitParts([...row(1, 12, 0), ...row(1, 3, 1)], [...mc(12), ...sh(3)], parts);
  is('PHẦN II without true/false questions', [partOfHeading(1, two), partOfHeading(1, parts), partOfHeading(0, wholeParts(row(1, 10), parts, 'short'))], [2, 1, 2]);
  is('key of a paper with one kind', [key(`ĐÁP ÁN\n${Array.from({ length: 40 }, (_, i) => `${i + 1}.${'ABCD'[i % 4]}`).join(' ')}`, wholeParts(row(1, 40), parts, 'choice')).choice.filter(Boolean).length, key('ĐÁP ÁN\n1. 45  2. 30  3. 0,5', wholeParts(row(1, 3), parts, 'short')).short, key('PHẦN II\nCâu 1: 45; Câu 2: 7', two).short], [40, ['45', '30', '0,5'], ['45', '7', null]]);
  // A collection: the numbers start again under every heading, a note behind each question says where it is from, and there are more than three parts.
  const note = (code, n) => `[Sở GD&ĐT Hà Nội, HKI 2026–2027, mã đề ${code}, Phần II, Câu ${n}]`;
  is('the code in a note is not the code of the paper', [paperCode(textLines(`TỔNG HỢP\nCâu 1. ${note(1206, 1)} Cho hàm số`)), paperCode(textLines(`Mã đề 101\nCâu 1. ${note(1206, 1)} Cho hàm số`))], [null, '101']);
  const noChoice = fitParts([...row(1, 2, 0), ...row(1, 3, 1)], [...tf(2), ...sh(3)], parts);
  const solved = (n, code, ...rest) => [`Câu ${n}. ${note(code, n)} Cho bài toán thứ ${'một hai ba'.split(' ')[n - 1]} có số liệu như sau.`, 'LỜI GIẢI', ...rest];
  const told = key(['LỜI GIẢI CHI TIẾT', 'PHẦN I. CÂU TRẮC NGHIỆM ĐÚNG SAI', ...solved(1, 1206, 'Đáp số: a) Đúng; b) Sai; c) Đúng; d) Đúng.'), ...solved(2, 101, 'Đáp số: a) Sai; b) Sai; c) Đúng; d) Đúng.'), 'PHẦN II. CÂU TRẢ LỜI NGẮN', ...solved(1, 103, 'Đáp số: 258.'), ...solved(2, 1206, 'Đáp số: 2,5.'), ...solved(3, 204, 'Đáp số: 10.')].join('\n'), noChoice);
  is('solutions of questions from several papers', [Object.values(noChoice).map((p) => p.count), SHOW.truefalse(told.truefalse), told.short, [...told.doubts]], [[0, 2, 3], 'ĐSĐĐ SSĐĐ', ['258', '2,5', '10'], []]);
  // Cells of a table, 100 apart. "" stays empty.
  const ruled = (...list) => list.map((cells, i) => { const items = cells.map((str, k) => ({ x: k * 100, w: 60, h: 16, str })).filter((c) => c.str); return { text: cells.join(' ').replace(/\s+/g, ' ').trim(), y: 40 + i * 30, height: 16, isRow: true, items }; });
  const sources = ruled(['Phần I', 'Nguồn', 'a)', 'b)', 'c)', 'd)', 'Phần II', 'Nguồn', 'Đáp số'], ['Câu 1', 'Hà Nội', 'Đúng', 'Sai', 'Đúng', 'Đúng', 'Câu 1', 'TP.HCM', '≈ 258'], ['Câu 2', 'Huế 2', 'Sai', 'Sai', 'Đúng', 'Đúng', 'Câu 2', 'Lào Cai', '2,5'], ['', '', '', '', '', '', 'Câu 3', 'Đà Nẵng', '10']);
  const both = findAnswers(sources, noChoice, null, true);
  is('two tables side by side with a column that is no answer', [SHOW.truefalse(both.truefalse), both.short, tableLines(sources).size], ['ĐSĐĐ SSĐĐ', ['258', '2,5', '10'], 4]);
  is('such tables are written one below the other', straighten(sources).map((l) => l.text), ['Phần I a) b) c) d)', 'Câu 1: Đúng Sai Đúng Đúng', 'Câu 2: Sai Sai Đúng Đúng', 'Phần II Đáp số', 'Câu 1: ≈ 258', 'Câu 2: 2,5', 'Câu 3: 10']);
  const plainTable = ruled(['Câu', '1', '2', '3'], ['Đáp án', 'A', 'B', 'C']);
  is('other tables stay as they are', [straighten(plainTable), tableLines(plainTable).size], [plainTable, 0]);
  // "PHẦN IV" has questions of both kinds again.
  const gatheredMarks = [[1, 0], [2, 0], [1, 1], [2, 1], [3, 1], [1, 3], [2, 3]].map(([n, section], i) => ({ n, section, part: section ? 2 : 1, ...(i > 4 && { isFixed: false }) }));
  const words = ['Xét hàm số bậc ba có đồ thị đi qua gốc', 'Xét vật chuyển động thẳng theo thời gian', 'Tính thể tích lớn nhất của khối hộp đã cho', 'Tính quãng đường ngắn nhất của con kiến', 'Tính số sản phẩm để lãi lớn nhất', 'Xét kho lạnh dạng hình hộp chữ nhật này', 'Tính chi phí nhỏ nhất để làm cái bể'];
  const kinds4 = ['truefalse', 'truefalse', 'short', 'short', 'short', 'truefalse', 'short'];
  const four = fitParts(gatheredMarks, kinds4, parts);
  const rows4 = examRows(gatheredMarks, four, words.map((w, i) => `Câu ${gatheredMarks[i].n}. ${w}`));
  is('a fourth part', [Object.values(four).map((p) => p.count), rows4.map((r) => [...r.items.values()].map((q) => `${q.part}-${q.at}`).join(' '))], [[0, 3, 4], ['truefalse-1 truefalse-2', 'short-1 short-2 short-3', 'truefalse-3 short-4']]);
  is('a usual paper has no rows', examRows([...row(1, 18, 0), ...row(1, 4, 1), ...row(1, 6, 2)].map((m) => ({ ...m, section: m.part })), parts, []), null);
  const book4 = findAnswers(textLines('ĐÁP ÁN\nPHẦN I\nCâu 1: ĐSĐĐ\nCâu 2: SSĐĐ\nPHẦN II\nCâu 1: 258\nCâu 2: 2,5\nCâu 3: 10\nPHẦN III. TỰ LUẬN\nCâu 1: 99\nCâu 2: 98\nPHẦN IV\nCâu 1: ĐĐĐS\nCâu 2: 39,6'), four, null, true, rows4);
  is('a key with a fourth part, without the essays', [SHOW.truefalse(book4.truefalse), book4.short, [...book4.doubts]], ['ĐSĐĐ SSĐĐ ĐĐĐS', ['258', '2,5', '10', '39,6'], []]);
  // Saved without its file, the exam still knows which question stood under which heading.
  const saved4 = checkPack({ format: 'on-thi-9plus/1', id: 'x', subject: 'toan', title: 'x', questions: ['truefalse', 'short'].flatMap((part) => Array.from({ length: four[part].count }, (_, i) => ({ id: `${part}-${i}`, part, topic: 'khac', stem: 'x', unsolved: true, statements: Array(4).fill({ text: 'x' }), printed: printedIn(rows4, part, i + 1) }))) }).pack.questions;
  const rowsSaved = rowsAgain(saved4);
  is('a saved exam knows its rows', rowsSaved.map((r) => [r.section, [...r.items].map(([n, q]) => `${n} ${q.part}-${q.at}`).join(', ')]), rows4.map((r) => [r.section, [...r.items].map(([n, q]) => `${n} ${q.part}-${q.at}`).join(', ')]));
  is('its key is read the same', findAnswers(textLines('ĐÁP ÁN\nPHẦN I\nCâu 1: ĐSĐĐ\nCâu 2: SSĐĐ\nPHẦN II\nCâu 1: 258\nCâu 2: 2,5\nCâu 3: 10\nPHẦN III. TỰ LUẬN\nCâu 1: 99\nPHẦN IV\nCâu 1: ĐĐĐS\nCâu 2: 39,6'), four, null, true, rowsSaved).short, ['258', '2,5', '10', '39,6']);
  is('other exams have none', [rowsAgain([{ part: 'short' }]), printedIn(null, 'short', 1), checkPack({ format: 'on-thi-9plus/1', id: 'x', subject: 'toan', title: 'x', questions: [{ id: '1', part: 'short', topic: 'khac', stem: 'x', answer: '1', printed: { row: 'a', n: 1 } }] }).pack.questions[0].printed ?? null], [null, null, null]);
  // What was only seen in the picture leaves an empty line behind when it is not to count.
  const onPage = (t, i) => ({ ...(textLines(t)[0] || { text: '', items: [] }), sheet: 0, y: 30 * (i + 1), height: 20 });
  is('an empty line under an answer', findAnswers(['PHẦN III. TRẢ LỜI NGẮN', 'Câu 1: 12', '', 'Câu 2: 7'].map(onPage), parts, null, true).short.slice(0, 2), ['12', '7']);
  const again = rowsOf([{ n: 1, section: null, start: 'x' }, { n: 2, section: null, start: 'x' }, { n: 1, section: null, start: 'x' }]);
  is('a row ends where the numbers start again', [again.map((r) => [...r.items.keys()]), matchRows(again, rows4)], [[[1, 2], [1]], [undefined, undefined]]);
  is('the number of a part', ['PHẦN IV. CÂU PHÁT TRIỂN', 'PHẦN VI SINH VẬT', 'PHẦN VI. VẬN DỤNG', 'Phần vi sinh vật', 'PHẦN III. TỰ LUẬN'].map((t) => sectionOf(t)?.index ?? null), [3, null, 5, null, null]);
  is('missed line found again', [hit(19, 'Câu 2 Cho các phát biểu')?.n, hit(19, 'Mã đề 101 Câu 2. Cho')?.part, hit(27, 'Câu 6: Tính')?.n, hit(19, 'như ở câu 2.'), hit(19, 'Câu 21. Cho')], [2, 1, 6, null, null]);
}

is('skipped questions are not work', (() => { const list = [{ on: '2027-01-01', kind: 'exam', answers: [{ answer: null, points: 0, max: 1 }, { answer: [null, null, null, null], points: 0, max: 1 }] }, { on: '2027-01-02', kind: 'exam', answers: [{ answer: 'A', points: 0, max: 1 }, { answer: '', points: 0, max: 1 }] }]; return [...studyDays(list, [])]; })(), [['2027-01-02', 1]]);

is('minutes typed by hand', [readMinutes(' 75 '), readMinutes('300'), readLimit(''), ...['0', '301', '7,5', '-5', 'abc', ''].map((t) => Number.isNaN(readMinutes(t)))], [75, 300, null, true, true, true, true, true, true]);
is('extra time keeps an exam out of the total', countedExams([75, 90, 120, undefined].map((minutes, i) => ({ id: i, kind: 'exam', full: true, subject: 'toan', on: '2027-01-01', finishedAt: i, minutes, standard: 90 })), 'toan').map((a) => a.id), [3, 1, 0]);

{
  const reply = '**BÀI LÀM**\nPhần 1: BAC?\nPhần 2: ĐSĐĐ ĐS??\nPhần III: 4,8; ?\n\nĐÁP ÁN\nPhần 1 (4 câu): BACD\nPhần 2: ĐSĐS ĐSĐS\nPhần 3: 4.80; -2';
  const read = readReply(reply);
  is('reply from Claude', read, { mine: { choice: 'BAC?', truefalse: 'ĐSĐĐ ĐS??', short: '4,8; ?' }, key: { choice: 'BACD', truefalse: 'ĐSĐS ĐSĐS', short: '4.80; -2' } });
  is('the request itself holds no answers', readReply(promptFor('toan')), { mine: {}, key: {} });
  is('paper exam points', matchAnswers(read).items.map((i) => scoreQuestion('toan', i.question, i.answer).points), [0.25, 0.25, 0.25, 0, 0.5, 0.25, 0.5, 0]);
  const texts = (mine, key) => ({ mine: { choice: '', truefalse: '', short: '', ...mine }, key: { choice: '', truefalse: '', short: '', ...key } });
  const count = (t, p) => { const r = matchAnswers(t, p); return [r.items.length, r.problems.length]; };
  is('paper exam: short key, long key, open key, unfinished statements', [count(texts({ choice: 'ABC' }, { choice: 'AB' })), count(texts({ choice: 'A' }, { choice: 'ABCD' })), count(texts({ choice: 'AB' }, { choice: 'A?' })), count(texts({}, { truefalse: 'ĐSĐ' }))], [[2, 1], [4, 0], [0, 1], [0, 1]]);
  const paper = { questions: [bareQuestion('short', 1, '5'), bareQuestion('choice', 1, 'B'), bareQuestion('choice', 2, 'C')] };
  is('paper in the app uses its own key', matchAnswers(texts({ choice: 'BA', short: '5' }, { choice: 'DDDD' }), paper).items.map((i) => [i.question.part, i.place, i.answer, rightAnswer(i.question)]), [['choice', 1, 'B', 'B'], ['choice', 2, 'A', 'C'], ['short', 1, '5', '5']]);
  const done = (more) => ({ id: 'x', kind: 'paper', subject: 'toan', on: '2027-01-01', finishedAt: 1, score: 1, max: 2, answers: [{ packId: null, questionId: 'choice-1', topic: null, part: 'choice', answer: 'A', points: 0, max: 0.25 }], ...more });
  is('paper answers without a topic', [lossesByTopic([done()], 'toan', '2027-01-02').length, rankFor('toan', { attempts: [done()], today: '2027-01-02' }).of('p/1', { topic: 'khac', part: 'choice' }).isHard, countedExams([done({ full: true }), done({ full: false })], 'toan').length, studyDays([done()], []).get('2027-01-01')], [0, false, 1, 1]);
  is('file name of a shared exam', fileNameOf('Đề Sở Hà Nội lần 1, 2027'), 'de-so-ha-noi-lan-1-2027');
}

// Word files. A small .docx is put together here: a zip without compression, checksums left at zero.
function docx(files) {
  const bytes = (s) => new TextEncoder().encode(s);
  const numbers = (...pairs) => { const out = []; pairs.forEach(([v, size]) => { for (let i = 0; i < size; i++) out.push((v >>> (8 * i)) & 255); }); return new Uint8Array(out); };
  const body = [];
  const list = [];
  let at = 0;
  Object.entries(files).forEach(([name, text]) => {
    const [n, d] = [bytes(name), bytes(text)];
    body.push(numbers([0x04034b50, 4], [20, 2], [0, 2], [0, 2], [0, 4], [0, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]), n, d);
    list.push(numbers([0x02014b50, 4], [20, 2], [20, 2], [0, 2], [0, 2], [0, 4], [0, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), n);
    at += 30 + n.length + d.length;
  });
  const size = list.reduce((s, b) => s + b.length, 0);
  return new File([...body, ...list, numbers([0x06054b50, 4], [0, 4], [list.length / 2, 2], [list.length / 2, 2], [size, 4], [at, 4], [0, 2])], 'de.docx');
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
const wr = (text, look = '') => `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const wp = (inner, pr = '') => `<w:p><w:pPr>${pr}</w:pPr>${inner}</w:p>`;
const pen = '<w:highlight w:val="yellow"/><w:b/>';
const optionRow = (right) => wp([...'ABCD'].map((l) => wr(`${l}. `, l === right ? pen : '') + wr(`ý ${l}`, l === right ? pen : '') + '<w:r><w:tab/></w:r>').join(''));
const listed = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
const small = { choice: { count: 4 }, truefalse: { count: 1 }, short: { count: 1 } };
const wordPaper = docx({
  'word/document.xml': `<w:document ${W}><w:body>${wp(wr('PHẦN I. Trắc nghiệm'))}${[...'BADC'].map((r) => wp(wr('Nội dung H') + wr('2', '<w:vertAlign w:val="subscript"/>') + wr('O') + '<m:oMath><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>x</m:t></m:r></m:den></m:f></m:oMath>', listed) + optionRow(r)).join('')}${wp(wr('PHẦN II. Đúng sai'))}${wp(wr('Câu 1. Cho đoạn'))}${[...'abcd'].map((l) => wp(wr(`${l}) `, 'ac'.includes(l) ? pen : '') + wr('phát biểu'))).join('')}${wp(wr('PHẦN III. Trả lời ngắn'))}${wp(wr('Câu 1. Tính.'))}${wp(wr('HẾT'))}</w:body></w:document>`,
  'word/numbering.xml': `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
});
const read = await readPaper(wordPaper, small);
is('Word file: questions found', read.marks.filter((m) => m.kind === 'question').map((m) => [m.part, m.n]), [[0, 1], [0, 2], [0, 3], [0, 4], [1, 1], [2, 1]]);
is('Word file: numbers, small text and fractions stay in the line', read.pages[0].lines.find((l) => l.text.startsWith('Câu 2')).text.startsWith('Câu 2. Nội dung H2O1/x'), true);
const shown = takeMarkedOptions(read.pages, read.marks, small);
is('Word file: highlighted answers', [shown.choice.join(''), shown.truefalse], ['BADC', [[true, false, true, false]]]);
is('Word file: no highlight is left', (() => { const c = read.pages[0].canvas; const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); for (let i = 0; i < data.length; i += 4) if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 40) return false; return true; })(), true);
is('Word file as an answer key', findAnswers((await readKeyFile(docx({ 'word/document.xml': `<w:document ${W}><w:body>${wp(wr('1.B 2.A 3.D 4.C'))}</w:body></w:document>` }), small)).text, small).choice, ['B', 'A', 'D', 'C']);
const inkOf = (x, w, line) => { const { data } = read.pages[0].canvas.getContext('2d').getImageData(Math.round(x), Math.round(line.y - line.h), Math.round(w), Math.round(line.h * 1.3)); let ink = 0; for (let i = 0; i < data.length; i += 4) ink += 255 - data[i]; return ink; };
is('Word file: the marked option is not bolder than the others', (() => {
  const rows = read.pages[0].lines.filter((l) => /^A\. ý A/.test(l.text)).slice(0, 2);
  const at = (line, letter) => { const all = line.items.map((i) => i.str).join('|'); const items = line.items.filter((i) => i.str.includes(letter)); return items.length ? inkOf(items[0].x, items[0].w, { y: line.y, h: items[0].h }) : all; };
  // Row 1 has B marked, row 2 has A marked, so the same letter can be compared with and without its mark.
  const ratios = ['A', 'B'].map((l) => at(rows[0], l) / at(rows[1], l));
  return ratios.every((r) => r > 0.93 && r < 1.07) || ratios;
})(), true);
is('kinds of files', await Promise.all([wordPaper, new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 1, 1, 1])], 'a.docx'), new File(['%PDF-1.7'], 'a'), new File(['x'], 'a.jpg')].map(kindOf)), ['word', 'old-word', 'pdf', 'photo']);
is('list numbers', [countAs(3, 'decimal'), countAs(2, 'upperLetter'), countAs(14, 'lowerRoman'), countAs(4, 'upperRoman')], ['3', 'B', 'xiv', 'IV']);
is('symbol font', [0x44, 0x73, 0xae, 0xb4, 0xde, 0xe5].map(symbolChar).join(''), 'Δσ→×⇒∑');
is('equation', toMathML(new DOMParser().parseFromString(`<m:oMath ${W}><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>`, 'application/xml').documentElement).outerHTML.replace(/ xmlns="[^"]*"/g, ''), '<math><mrow><msup><mrow><mi>x</mi></mrow><mrow><mn>2</mn></mrow></msup></mrow></math>');

is('exam kinds', ['Cuối học kì 1, Sở GD&ĐT Lạng Sơn 2026-2027', 'Giữa kì 1, Sở Hưng Yên 2026-2027 (đề 1)', 'GKI 2', 'đề HKI Khánh Hòa', 'HK2', 'Học kì II lớp 12', 'Khảo sát lần 1, THPT A 2026-2027', 'Đề thi tốt nghiệp THPT 2026 lần 2', 'Bộ 15 đề 8-9 điểm, đề 01'].map(examKind), ['ck1', 'gk1', 'gk2', 'ck1', 'ck2', 'ck2', 'thu', 'thu', 'khac']);
is('message for several files', [sumUp([{ ok: true, message: 'Đã nhập A.' }]), sumUp([{ ok: true, message: 'x' }, { ok: true, known: true, message: 'x' }, { ok: false, message: 'c.json: hỏng.' }])],
  ['Đã nhập A.', 'Đã nhập 1 tệp. 1 đề đã có sẵn trong app nên được giữ nguyên. 1 tệp không nhập được: c.json: hỏng.']);
is('recent exams', [1, 6.9, 7.1].map((d) => isRecent({ addedAt: 1e12 - d * 86400000 }, 1e12)), [true, true, false]);
is('a number split in two pieces', linesOf([{ x: 10, y: 50, str: 'Câu 1', w: 40, h: 16 }, { x: 50, y: 51, str: '0.', w: 14, h: 16 }, { x: 80, y: 50, str: 'Cho', w: 30, h: 16 }]).map((l) => l.text), ['Câu 10. Cho']);
{
  const ink = Array(200).fill(false);
  for (let y = 60; y < 120; y++) ink[y] = true;
  const above = { y: 80, height: 16, text: 'D. phương án của câu trước' };
  const line = { y: 104, height: 16, text: 'Câu 2. Tiếp theo' };
  const cut = gapAbove(line, { ink, lines: [above, line] });
  is('tight lines: the cut stays between them', cut > 80 && cut < 104, true);
}
{
  const divided = 'Câu 1. Trung hòa acid dư trong X, sau đó chia dung dịch làm hai phần bằng nhau:';
  is('"Phần 1" as a part of what a question divides', [
    isShare('Phần 1: Cho tác dụng với lượng dư dung dịch AgNO3 trong NH3', divided), isShare('Phần 2: Cho tác dụng với Cu(OH)2 ở nhiệt độ thường.', divided),
    isShare('Phần 1 Phần 2', 'Câu 17. Cho công thức của muối sau:'), isShare('Phần 2 phản ứng vừa đủ với 100 mL dung dịch HCl', 'Câu 5. Cho m gam X.'),
  ], [true, true, true, true]);
  is('headings of parts stay headings', [
    isShare('PHẦN II. Câu trắc nghiệm đúng sai', divided), isShare('Phần II. Thí sinh trả lời từ câu 1 đến câu 4', divided), isShare('Phần 2', 'Câu 18. Ester nào sau đây no? A. X B. Y C. Z D. T'),
    isShare('Phần III (1,5 điểm)', divided), isShare('Phần 1: Cho tác dụng với nước', ''), isShare('Phần trăm khối lượng của X là', divided),
  ], [false, false, false, false, false, false]);
  is('lines that go on with a sentence', ['hết.', 'đáp án đúng nhất trong các chất sau', 'Đáp án nào sau đây đúng?', 'Đáp án: B', 'đáp án B', 'HẾT', '--- Hết ---', 'Lời giải chi tiết', 'lời giải chi tiết'].map(goesOn),
    [true, true, true, false, false, false, false, false, false]);
  is('options behind a false end', [
    isEndedEarly('Câu 3. Cho sơ đồ sau.', 'Đáp án đúng nhất: A. 1. B. 2. C. 3. D. 4.'), isEndedEarly('Câu 3. Chọn A. 1. B. 2. C. 3. D. 4.', 'Đáp án A. 1 B. 2 C. 3 D. 4'), isEndedEarly('Câu 3. Tính m.', 'Đáp số: 12'),
  ], [true, false, false]);
  const last = (text, under = 0.3) => ({ text, under });
  is('questions that break off', [
    isCutShort('short', divided, last('dịch X. sau đó chia dung dịch làm hai phần bằng nhau:')), isCutShort('truefalse', 'Câu 2. Glutamic acid có cấu trúc như hình', last('glutamic acid')), isCutShort('short', 'Câu 4.', last('vectơ nào vuông góc với')),
  ], [true, true, true]);
  is('questions that are whole', [
    isCutShort('short', 'Câu 4.', last('Cho peptide có cấu trúc như sau:', 7)), isCutShort('short', 'Câu 4.', last('Giá trị của m là:')), isCutShort('short', 'Câu 4.', last('Đáp số:')), isCutShort('short', 'Câu 5.', last('Liệt kê phát biểu sai theo thứ tự tăng dần:')),
    isCutShort('truefalse', 'Câu 1. a) Một. b) Hai. c) Ba. d) Bốn', last('d) Bốn')), isCutShort('choice', 'Câu 1.', last('Cho sơ đồ sau:')), isCutShort('short', 'Câu 4.', null),
  ], [false, false, false, false, false, false, false]);
}
is('"phản ứng" is not pH', [guessTopic('hoa', 'Phản ứng của glucose với thuốc thử Tollens') === guessTopic('hoa', 'pH của dung dịch là'), guessTopic('hoa', 'pH của dung dịch là')], [false, 'can-bang-hoa-hoc']);

{
  // Marks written with a pen in front of "a)", and numbers after "Đáp số:". Drawn here, so nobody's handwriting is kept.
  const sheet = (draw) => { const canvas = Object.assign(document.createElement('canvas'), { width: 260, height: 100 }); const x = canvas.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 260, 100); x.lineWidth = 3; x.lineCap = 'round'; x.strokeStyle = '#e01020'; draw(x); return canvas; };
  const path = (x, d) => x.stroke(new Path2D(d));
  const place = { x: 60, y: 60, h: 20 };
  const mark = (draw) => hand.readTrueFalse(hand.lookAtMark(sheet(draw), place));
  const S = (x) => path(x, 'M52 42 Q40 36 38 46 Q38 52 46 54 Q54 58 48 64 Q42 68 34 60');
  const D = (x) => { path(x, 'M38 40 L37 64'); path(x, 'M36 40 Q56 40 56 52 Q54 66 36 64'); path(x, 'M32 54 L48 50'); };
  is('handwritten S, Đ, nothing, a dash', [mark(S), mark(D), mark(() => {}), mark((x) => path(x, 'M34 54 L54 52'))], [false, true, null, null]);
  is('a blue "a)" that the exam prints is no mark', hand.lookAtMark(sheet((x) => { x.strokeStyle = '#1060d0'; S(x); }), place, hand.printedHues(sheet((x) => { x.strokeStyle = '#1060d0'; S(x); }), place)), null);
  // The frame around the question has the color of the pen and passes close by.
  const framed = (draw) => (x) => { draw(x); x.lineCap = 'butt'; x.beginPath(); x.moveTo(24, 0); x.lineTo(24, 84); x.lineTo(260, 84); x.stroke(); };
  is('Đ and S beside a frame of the same color', [mark(framed(S)), mark(framed(D)), mark(framed(() => {}))], [false, true, null]);
  const sureOf = ({ text, isSure }) => (isSure ? text : null);
  const number = (draw, asked) => { const ink = hand.strokesIn(sheet(draw), { x: 40, y: 20, w: 160, h: 66 }, { x: 44, y: 30, w: 120, h: 44 }, 20); return ink && sureOf(hand.readShort(ink, 20, asked)); };
  const three = (x) => path(x, 'M62 40 Q76 34 76 44 Q74 50 66 50 Q80 52 77 62 Q70 70 60 62');
  is('handwritten 3: alone, in a ring, before a tick', [number(three), number((x) => { three(x); x.beginPath(); x.ellipse(69, 52, 22, 24, 0, 0, 7); x.stroke(); }), number((x) => { three(x); path(x, 'M96 54 L102 66 L126 34'); })], ['3', '3', '3']);
  is('scribbles are no number', number((x) => path(x, 'M50 40 L90 66 L60 70 L100 36 L120 60 L70 44')), null);
  const moved = (draw, by) => (x) => { x.save(); x.translate(by, 0); draw(x); x.restore(); };
  const both = (...draws) => (x) => draws.forEach((draw) => draw(x));
  const comma = (x) => path(x, 'M91 61 Q92 65 88 71');
  const minus = (x) => path(x, 'M48 54 L58 53');
  is('a comma, a minus, two digits', [number(both(three, comma, moved(three, 38))), number(both(minus, moved(three, 6))), number(both(three, moved(three, 24)))], ['3,3', '-3', '33']);
  is('decimals that are asked for', [number(both(three, moved(three, 24)), { decimals: 1 }), number(both(three, comma, moved(three, 38)), { decimals: 1 }), number(three, { decimals: 0 })], [null, '3,3', '3']);
  // Digits that run into each other, into the ring or into the comma.
  const zero = (cx) => (x) => { x.beginPath(); x.ellipse(cx, 52, 8, 13, 0, 0, 7); x.stroke(); };
  const ringOf = (rx) => (x) => { x.beginPath(); x.ellipse(70 + rx * 0.3, 52, rx, 25, 0, 0, 7); x.stroke(); };
  const tail = (x) => path(x, 'M76 58 Q78 68 72 77');
  is('two zeros that touch', number(both(three, zero(92), zero(108))), '300');
  is('a ring that touches its digit', number(both(three, (x) => path(x, 'M76 46 L90 46'), ringOf(20))), '3');
  is('a comma that hangs on a digit', [number(both(three, tail, moved(three, 30)), { decimals: 1 }), number(both(three, tail, moved(three, 30)), { decimals: 0 })], ['3,3', '33']);
  is('a unit behind a number', number(both(three, (x) => { path(x, 'M104 52 Q94 48 94 57 Q95 66 105 62'); path(x, 'M110 65 L110 52 Q119 48 120 55 L120 65 L120 55 Q129 48 131 55 L131 65'); })), '3');
  is('the result of a line of working', [both(three, (x) => { path(x, 'M88 48 L100 48'); path(x, 'M88 56 L100 56'); }, moved(three, 46)), three].map((draw) => { const ink = resultInk(hand.strokesIn(sheet(draw), { x: 40, y: 20, w: 160, h: 66 }, { x: 44, y: 30, w: 120, h: 44 }, 20), 20, 32); return ink && sureOf(hand.readShort(ink, 20, {})); }), ['3', null]);
  is('how many decimals a question asks for', ['Làm tròn kết quả đến hàng phần mười.', '(kết quả làm tròn đến hàng phần trăm)', 'Làm tròn đến 3 chữ số thập phân', 'làm tròn đến chữ số thập phân thứ hai', 'làm tròn đến hàng đơn vị', 'Có bao nhiêu phát biểu đúng?', 'Không làm tròn phép tính trung gian, làm tròn đến hàng phần mười, sau đó đến hàng phần trăm'].map(hand.decimalsAsked), [1, 2, 3, 2, 0, null, null]);
  // The same in the margin: dark blue on a yellow highlight, with the black "C" of "Câu 25" at the right edge.
  const margin = (draw) => sheet((x) => { x.fillStyle = '#ffee30'; x.fillRect(44, 28, 170, 52); x.fillStyle = '#000'; x.font = '28px serif'; x.fillText('C', 246, 66); x.strokeStyle = '#102050'; draw(x); });
  const beside = (draw) => { const ink = onHighlight(margin(draw), 20); return ink && sureOf(hand.readShort(ink, 20, {})); };
  is('a number on a highlight', [beside(three), beside(both(three, moved(three, 24))), beside(() => {}), onHighlight(sheet(three), 20)], ['3', '33', null, null]);
  is('the margin of a question', besideOf({ x: 100, y: 200, h: 10 }), { x: 10, y: 178, w: 89.7, h: 37 });
}
{
  // A key that is the exam itself: larger, moved, with more room between the questions and some lines hidden by the pen.
  const words = ['trong không gian với hệ tọa độ', 'một mẫu số liệu ghép nhóm về chiều cao', 'giá trị cực đại của hàm số bậc ba', 'thể tích khối lăng trụ đứng tam giác', 'nghiệm của phương trình mũ cơ bản', 'nguyên hàm của một hàm lượng giác', 'xác suất lấy được hai viên bi đỏ',
    'khoảng cách giữa hai đường thẳng chéo nhau', 'đường tiệm cận ngang đồ thị phân thức', 'cấp số nhân lùi vô hạn tổng bằng', 'tập xác định logarit chứa tham số thực', 'phương trình mặt phẳng đi qua ba điểm', 'diện tích hình phẳng giới hạn bởi parabol', 'lãi suất ngân hàng gửi tiết kiệm hằng năm'];
  const line = (text, x, y, h) => ({ y, height: h, text, items: [{ str: text, x, w: text.length * h * 0.5, h }] });
  const mine = words.map((text, i) => line(text, 50, 40 + i * 30, 10));
  const marks = [0, 1, 2, 3, 4, 5, 6].map((k) => ({ page: 0, y: 25 + k * 60, kind: 'question' }));
  const at = (i) => 70 + i * 60 + Math.floor(i / 2) * 25;
  const theirs = words.map((text, i) => line(text, 110, at(i), 20)).filter((_, i) => i !== 4 && i !== 9);
  const sheetOf = (lines, height) => ({ lines, canvas: { height } });
  const over = layOver({ pages: [sheetOf(mine, 500)], marks }, [sheetOf(theirs, 1200)]);
  const near = (p, x, y) => !!p && Math.abs(p.x - x) < 3 && Math.abs(p.y - y) < 3 && Math.abs(p.h - 20) < 1;
  is('a hidden line is found beside the rest of its question', [near(over.spot({ page: 0, x: 50, y: 160, h: 10 }), 110, at(4)), near(over.spot({ page: 0, x: 60, y: 310, h: 10 }), 130, at(9))], [true, true]);
  is('where a question begins', [over.headOf(marks[2]).line.text, near(over.spot(over.headOf(marks[2])), 110, at(4))], [words[4], true]);
  is('another paper', layOver({ pages: [sheetOf(mine, 500)], marks }, [sheetOf(words.map((_, i) => line(`dòng chữ khác hẳn số ${i}`, 110, at(i), 20)), 1200)]), null);
}

{
  // Solutions are cut out of the answer file: the part under "Lời giải", or the whole question when much is written on it by hand.
  const page = (drawing) => { const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 400 }); const x = canvas.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 400); drawing(x); const ink = new Uint8Array(400); const { data } = x.getImageData(0, 0, 600, 400); for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 540) ink[Math.floor(i / 2400)] = 1; return { canvas, ink, left: 0, right: 600 }; };
  const row = (y, text) => ({ y, height: 16, text, items: [{ x: 20, y, str: text, w: text.length * 8, h: 16 }] });
  const print = (rows) => (x) => { x.fillStyle = '#000'; x.font = '16px sans-serif'; rows.forEach((r) => x.fillText(r.text, 20, r.y)); };
  const rows = [row(40, 'Câu 1. Hỏi gì đó'), row(70, 'A. một B. hai C. ba D. bốn'), row(100, 'Lời giải'), row(130, 'Chọn B vì hai lớn hơn một, đã học ở bài đầu tiên'), row(180, 'Câu 2. Hỏi nữa'), row(210, 'A. một B. hai C. ba D. bốn'), row(240, 'Lời giải'), row(270, 'Chọn C')];
  const marks = [{ page: 0, y: 25, kind: 'question', n: 1, part: 0 }, { page: 0, y: 85, kind: 'end', isSolution: true }, { page: 0, y: 165, kind: 'question', n: 2, part: 0 }];
  const parts = SUBJECTS.sinh.parts;
  is('solution under its heading; "Chọn C" alone is none', [...cutSolutions([{ ...page(print(rows)), lines: rows }], marks, parts, false).keys()], ['choice-1']);
  const bare = rows.filter((r) => !/^(Lời|Chọn)/.test(r.text));
  const two = marks.filter((m) => m.kind === 'question');
  const pen = (x) => { print(bare)(x); x.strokeStyle = '#e01020'; x.lineWidth = 3; x.beginPath(); x.arc(24, 64, 12, 0, 7); x.stroke(); for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(200, 230 + i * 12); x.lineTo(420, 236 + i * 12); x.stroke(); } };
  is('written by hand: a ring alone is no solution', [...cutSolutions([{ ...page(pen), lines: bare }], two, parts, true).keys()], ['choice-2']);
  is('the picture of a solution stays in the exam file', checkPack({ format: 'on-thi-9plus/1', id: 'x', subject: 'sinh', title: 'x', questions: [{ id: '1', part: 'short', topic: 'khac', stem: 'x', answer: '1', explainImage: 'data:image/webp;base64,AAAA' }] }).pack?.questions[0].explainImage, 'data:image/webp;base64,AAAA');
}

{
  // The clock: 10 s away, 1 s on, a sleep of the device, 1 s on.
  let at = 0;
  const run = { id: 'clock-test', minutes: 1, left: 60000, pos: 0, items: [{ ms: 0, checked: false }] };
  const watch = stopwatch((ms) => countOn(run, ms), () => at);
  watch.start(); at += 1000; watch.stop(); at += 10000; watch.tick(); watch.start(); at += 1000; watch.tick(); at += 3600000; watch.tick(); at += 500; watch.stop();
  is('the clock stops when the app is left', [run.left, run.items[0].ms, timeTaken(run)], [57500, 2500, 2500]);
  const again = { id: 'clock-test', minutes: 1, left: 60000, items: [] };
  openClock(again);
  is('the clock after the app was closed without a word', again.left, 57500);
  localStorage.removeItem('runClock');
  const old = [{ id: 'a', minutes: 90, endsAt: 5000 }, { id: 'b', minutes: 90, endsAt: 1000 }, { id: 'c', minutes: null }].map((r) => { openClock(r, 2000); return [r.left ?? null, 'endsAt' in r]; });
  is('runs of older versions', old, [[3000, false], [-1000, false], [null, false]]);
  countOn(run, 90000);
  is('the clock does not go below zero', [run.left, run.items[0].ms], [0, 60000]);
  localStorage.removeItem('runClock');

  const hoa = ['Cho dung dịch HCl vào NaOH', 'Ester nào sau đây', 'Kim loại dẫn điện tốt nhất', 'Công thức của glycerol, một alcohol', 'Phản ứng thủy phân saccharose', 'Polymer dùng làm chất dẻo'];
  is('subject from the questions', [guessSubject(hoa), guessSubject(hoa.slice(0, 5)), guessSubject([...hoa, ...['Cho hàm số y = x', 'Nguyên hàm của', 'Mặt phẳng Oxyz', 'Xác suất để']])], ['hoa', null, null]);
  is('a place or "toàn" is no subject', subjectIn('de-khanh-hoa.pdf', [...Array(6)].map((_, i) => ({ text: `Câu ${i}. Cho hàm số y = f(x)` }))), 'toan');

  // Subjects only studied for school tests
  const texts = (...lines) => lines.map((text) => ({ text }));
  const su = ['Hội nghị toàn quốc của Đảng quyết định Tổng khởi nghĩa', 'Chiến dịch Điện Biên Phủ năm 1954', 'Hiệp định Giơ-ne-vơ được kí', 'Việt Nam gia nhập ASEAN', 'Mặt trận Việt Minh ra đời', 'Kháng chiến chống thực dân Pháp'];
  const maths = [...Array(7)].map((_, i) => `Câu ${i + 2}. Cho hàm số y = f(x) có đạo hàm`);
  is('main and school subjects', [MAIN_IDS.join(' '), SCHOOL_IDS.join(' ')], ['toan ly hoa sinh', 'su dia ktpl tin cn']);
  is('a school subject from the questions', [guessSubject(su), guessSubject(su.slice(0, 5)), guessSubject([...su, ...hoa]), guessSubject(su, 1)], ['su', null, 'hoa', null]);
  is('a school subject from the heading or the name', [subjectIn('a.pdf', texts('MÔN: ĐỊA LÍ 12')), subjectIn('a.pdf', texts('Môn thi thành phần: Giáo dục kinh tế và pháp luật')), subjectIn('a.pdf', texts('Môn: Công nghệ - Lớp 12', 'Câu 1. Điện trở', 'dòng điện')), subjectIn('Sử 12 CK1.pdf', []), subjectIn('a.pdf', texts('Môn sử dụng'))], ['dia', 'ktpl', 'cn', 'su', null]);
  is('pupils who take history are no history exam', subjectIn('a.pdf', texts('Câu 1. Có 20 học sinh giỏi môn Lịch sử, tính xác suất để', ...maths)), 'toan');
  is('a topic from the question before its options', [guessTopic('su', 'Câu 7. Tổng khởi nghĩa tháng Tám giành chính quyền sớm ở\nA. Điện Biên Phủ. B. Huế.'), guessTopic('su', 'Nơi nào sau đây đúng?\nA. Điện Biên Phủ. B. Huế.'), guessTopic('tin', 'Thẻ nào của HTML tạo liên kết?'), guessTopic('cn', 'x')], ['cach-mang-thang-tam', 'khang-chien-phap', 'trang-web', 'khac']);
  is('a school exam is whole from 12 questions on', [isFullExam('su', Array(12).fill({ part: 'choice' })), isFullExam('su', Array(11).fill({ part: 'choice' })), minutesFor('su', Array(28).fill({ part: 'choice' })), minutesFor('su', Array(50).fill({ part: 'choice' }))], [true, false, 32, 45]);
  const card = (id, packId, createdOn, subject, text) => ({ id, packId, createdOn, subject, text, updatedAt: 1 });
  is('the mistake book in lots', lotsOf([card('a/1', 'a', '2026-12-27', 'toan'), card('m1-x', null, '2026-12-26', 'hoa', 'Câu gõ tay'), card('m3-x', null, '2026-12-27', 'hoa', 'Trắc nghiệm câu 3, câu sai, đợt 2'), card('m2-x', null, '2026-12-27', 'hoa', 'Đúng/Sai câu 1, câu sai, đợt 2'), card('b/1', 'b', '2026-12-26', 'hoa')], new Map([['a', 'Đề A']])).map((l) => [l.on.slice(-2), l.subject, l.from, l.ids.length].join(' ')), ['27 hoa câu sai, đợt 2 2', '27 toan Đề A 1', '26 hoa Tự thêm từng câu 1', '26 hoa Đề đã xóa 1']);
  for (const id of SCHOOL_IDS) is(`levels of ${id}`, [guessLevel(id, 'choice', '', 0, 24), guessLevel(id, 'truefalse', '', 3, 4).length, guessLevelAlone(id, 'short', 'Tính tỉ lệ dân thành thị')].every(Boolean), true);

  const q = (id, part, topic, more) => ({ id, part, topic, inImage: true, guessed: true, level: 2, ...more });
  const list = [...Array(12)].map((_, i) => q(String(i + 1), i < 10 ? 'choice' : 'short', i < 8 ? 'khac' : 'luong-giac', { answer: i < 10 ? 'A' : '4' }));
  is('an exam in the wrong subject', [looksMisfiled({ questions: list }), looksMisfiled({ questions: list.slice(5) }), looksMisfiled({ questions: list.map((x, i) => (i % 2 ? { ...x, topic: 'day-so' } : x)) })], [true, false, false]);
  const pack = { id: 'p', subject: 'hoa', questions: list.map((x) => ({ ...x, topic: 'polymer' })) };
  const a = (packId, questionId, part, points, max) => ({ packId, questionId, part, topic: 'luong-giac', points, max, level: 2, split: [{ level: 2, lost: max - points, max }] });
  const work = {
    attempts: [
      { id: '1', subject: 'toan', packId: 'p', standard: 60, answers: [a('p', '1', 'choice', 0.25, 0.25), a('p', '11', 'short', 0.5, 0.5), a('p', '12', 'short', 0, 0.5)], score: 0.75, max: 1.25 },
      { id: '2', subject: 'toan', packId: null, answers: [a('p', '11', 'short', 0.5, 0.5), a('other', '1', 'short', 0.5, 0.5)], score: 1, max: 1 },
      { id: '3', subject: 'toan', packId: null, answers: [a('other', '1', 'short', 0.5, 0.5)], score: 0.5, max: 0.5 },
      { id: '4', subject: 'toan', packId: null, answers: [], waiting: [{ packId: 'p', questionId: '2', part: 'choice', topic: 'khac' }], score: 0, max: 0 }],
    cards: [{ id: 'p/11', packId: 'p', subject: 'toan', topic: 'luong-giac', question: list[10], note: 'x' }, { id: 'other/1', packId: 'other', subject: 'toan', question: { id: '1' } }],
  };
  const done = moveWork(pack, 'toan', work, 5);
  is('work moves with its exam', done.attempts.map((x) => [x.id, x.subject, x.score, x.max, x.answers.map((y) => y.topic), x.waiting?.[0].topic ?? null]), [['1', 'hoa', 0.5, 0.75, ['polymer', 'polymer', 'polymer'], null], ['2', 'toan', 1, 1, [null, 'luong-giac'], null], ['4', 'hoa', 0, 0, [], 'polymer']]);
  is('mistakes move with it', done.cards.map((c) => [c.id, c.subject, c.topic, c.question.topic, c.note, c.updatedAt]), [['p/11', 'hoa', 'polymer', 'polymer', 'x', 5]]);

  // Sets that are not handed in yet: saved with the ids of their questions
  const packs = new Map([['p', pack], ['other', { id: 'other', subject: 'toan', questions: [q('1', 'short', 'khac', { answer: '4' })] }]]);
  const set = { id: 'r', kind: 'practice', subject: 'toan', pos: 2, items: [{ packId: 'p', question: '1', part: 'choice', answer: 'A', checked: true }, { packId: 'p', question: '2', part: 'choice', answer: null }, { packId: 'other', question: '1', part: 'short', answer: null }] };
  const opened = withQuestions(set, packs);
  is('a mixed set keeps what was answered', [opened.subject, opened.pos, opened.items.map((i) => [i.packId, i.question.topic, i.subject ?? null])], ['toan', 1, [['p', 'polymer', 'hoa'], ['other', 'khac', null]]]);
  const alone = withQuestions({ ...set, kind: 'exam', items: set.items.slice(0, 2), pos: 1 }, packs);
  is('a set of an exam that moved goes with it', [alone.subject, alone.pos, alone.items.length, alone.full, alone.standard > 0], ['hoa', 1, 2, false, true]);
  is('a question that is gone leaves the set', [withQuestions({ ...set, items: [{ packId: 'p', question: '99', answer: 'A' }, ...set.items] , pos: 3 }, packs).pos, withQuestions({ ...set, items: [{ packId: 'p', question: '99', answer: 'A' }] }, packs)], [1, null]);
  is('a question of another kind now has no answer', withQuestions({ ...set, items: [{ packId: 'other', question: '1', part: 'choice', answer: 'B', checked: true, ms: 7 }] }, packs).items.map((i) => [i.answer, i.checked, i.ms]), [[null, false, 7]]);
  is('a question without an exam stays as it is', withQuestions({ ...set, items: [{ packId: 'x', question: { id: '5', part: 'choice' }, answer: 'B' }], pos: 0 }, packs).items[0].question.id, '5');

  const half = (answers, more) => ({ id: 'r', minutes: 50, left: 1000, pos: 0, items: answers.map(([answer, at, ms = 0], i) => ({ packId: 'p', question: String(i + 1), answer, unsure: false, checked: false, ms, at })), ...more });
  const mine = half([['A', 5, 30], ['B', 2, 10], [null]]);
  is('two versions of a set: the later answer counts', [catchUp(mine, half([['C', 4, 20], ['D', 3, 40], ['A', 9, 5]], { left: 700 })), mine.items.map((i) => i.answer), mine.items.map((i) => i.ms), mine.left], [false, ['A', 'D', 'A'], [30, 40, 5], 700]);
  is('the question on screen has another answer', catchUp(half([['A', 5]]), half([['C', 6]])), true);
  const fewer = half([['A', 1], ['B', 1], ['C', 1]], { pos: 2 });
  is('a question taken out on the other device', [catchUp(fewer, { ...half([]), items: [fewer.items[0], fewer.items[2]].map((i) => ({ ...i })) }), fewer.pos, fewer.items.length], [false, 1, 2]);
  const joined = joinRuns({ value: half([['A', 5], [null]], { pos: 0, device: { id: 'a' } }), at: 5 }, { value: half([[null], ['B', 8]], { pos: 1, device: { id: 'b' } }), at: 8 });
  is('both go on with one version', [joined.items.map((i) => i.answer), joined.pos, joined.device.id], [['A', 'B'], 1, 'b']);
}

{ // Pages of a PDF in the wrong order
  const pages = (...list) => list.map((numbers) => numbers.map((n) => ({ text: n ? `Câu ${n}. Tính` : '---- HẾT ----' })));
  is('pages in order stay', pageOrder(pages([1, 2, 3], [4, 5, 1], [2, 0], [1, 2, 3], [4, 5, 1, 2])), null);
  is('the end of the solutions came too early', pageOrder(pages([1, 2, 3], [2, 3], [0], [4, 5, 1], [2, 3, 0], [], [1, 2, 3, 4, 5], [1])), [0, 3, 4, 5, 6, 7, 1, 2]);
  is('two pages changed places', pageOrder(pages([1, 2], [5, 6], [3, 4], [7, 0])), [0, 2, 1, 3]);
  is('a number that is missing moves nothing', pageOrder(pages([1, 2, 3], [5, 6], [7, 8, 0])), null);
}

{ // What a closer look at the picture of a page adds to its text
  const line = (text, y, x = 100, more = {}) => ({ text, y, height: 20, items: text.split(' ').map((str, i) => ({ str, x: x + i * 60, w: 50, h: 20 })), ...more });
  const said = (list) => list.map((l) => l.text);
  const stem = line('Cho hàm số bậc ba có đồ thị đi qua gốc', 100, 220);
  const both = addSeen([stem], [line('Câu 1 Cho hàm số bậc ba', 102)]);
  is('a drawn number goes in front of its question', said(both), ['Câu 1 Cho hàm số bậc ba có đồ thị đi qua gốc']);
  is('and is known as only seen', [both[0].isSeen, both[0].own.text], [undefined, stem.text]);
  is('the text of the file itself stays known', withoutSeen({ ...both[0], text: 'Câu 1. Cho hàm số' }).text, `Câu 1. ${stem.text}`);
  is('a number on a line of its own', addSeen([line('Nghiệm của phương trình đã cho là', 300)], [line('Câu 2', 260)]).map((l) => [l.text, !!l.isSeen]), [['Câu 2', true], ['Nghiệm của phương trình đã cho là', false]]);
  is('a line that was only seen says nothing for sure', withoutSeen(line('Câu 2. Tính', 1, 1, { isSeen: true })).text, 'Câu 2.');
  is('a number in the place of a badly read one', said(addSeen([line('L BI |', 260)], [line('Câu 6', 262)])), ['Câu 6']);
  is('a number that is there already is not added', said(addSeen([line('Câu 3. Tính tổng', 50)], [line('Câu 8. Tính tổng', 51)])), ['Câu 3. Tính tổng']);
  is('letters of options that are only drawn', said(addSeen([line('Đáy vuông', 80, 160)], [line('A. Đáy vuông', 80)])), ['A. Đáy vuông']);
  const words = 'một hai ba bốn năm sáu bảy tám chín mười sông suối biển rừng đồng ruộng làng xóm phố phường đường sá cầu cống nhà cửa trường lớp thầy trò sách bút'.split(' ');
  is('a stamp on a scan is no text', isPoorText([line('Scanned with CamScanner', 1)], [line(words.join(' '), 1)]), true);
  is('a text that says the same is good', isPoorText([line(words.join(' '), 1)], [line(words.slice(0, 26).join(' '), 1)]), false);
  const seen = ['Câu 1. Tính tổng các nghiệm của phương trình', 'Câu 2. Tính tích các nghiệm của phương trình', 'Câu 8. Tính hiệu các nghiệm của phương trình', 'Câu 4. Tính thương các nghiệm của phương trình'].map((text, i) => ({ text, y: i * 40, height: 20, ...(i === 2 && { isSeen: true }) }));
  is('a misread number does not count', [...findHeads([seen]).heads[0].values()].sort(), [1, 2, 4]);
  const box = { x0: 100, y0: 90, x1: 220, y1: 130 };
  is('boxes without a number', [[], [line('Câu 5', 115)], [line('Tính', 115, 300)]].map((l) => unreadBoxes([box], l).length), [1, 0, 1]);
  is('a wide box is a title', unreadBoxes([{ ...box, x1: 700 }], []).length, 0);
  is('the line of a box', [boxLine(box, ' Câu 12 \n')?.text, boxLine(box, 'LOI GIAI')], ['Câu 12', null]);
  const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 900 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 400, 900);
  ctx.fillStyle = '#1a5fb4'; ctx.fillRect(60, 90, 120, 42);
  ctx.fillStyle = '#fff'; [100, 120, 140].forEach((x) => ctx.fillRect(x, 102, 8, 20));
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(220, 90, 120, 42);
  const boxes = turnBoxes(canvas);
  const at = (x, y) => ctx.getImageData(x, y, 1, 1).data[0];
  is('a filled box is turned, a frame is not', [boxes.length, at(80, 110) > 240, at(103, 110) < 60, at(280, 90) < 60], [1, true, true, true]);
}

{ // History
  const work = (id, on, score, more = {}) => ({ id, on, finishedAt: Date.parse(on), title: `Đề ${id}`, subject: 'sinh', kind: 'exam', full: true, packId: 'p', score, max: 10, answers: [], ...more });
  const rows = withTries([work('b', '2026-12-20', 8), work('a', '2026-11-30', 7), work('c', '2026-12-21', 0, { max: 0 }), work('d', '2026-12-22', 7.5), work('e', '2026-12-23', 9, { kind: 'practice', full: false, packId: null }), work('f', '2026-12-24', 6, { subject: 'toan', packId: 'q' })]);
  is('history is newest first', rows.map((r) => r.attempt.id), ['f', 'e', 'd', 'c', 'b', 'a']);
  is('tries of one exam are counted', rows.map((r) => r.no), [1, 1, 4, 3, 2, 1]);
  is('a try is compared with the last scored one', rows.map((r) => r.change), [null, null, -0.5, null, 1, null]);
  is('history by exam, subject, kind and name', [{ packId: 'p' }, { subject: 'toan' }, { kind: 'practice' }, { text: 'de b' }].map((f) => pickRows(rows, f).map((r) => r.attempt.id).join('')), ['dcba', 'f', 'e', 'b']);
  is('history by month', byMonth(rows).map(([m, list]) => [m, list.length]), [['2026-12', 5], ['2026-11', 1]]);
  is('scores of whole exams', examScores(pickRows(rows, { subject: 'sinh' })), { count: 3, average: 7.5, best: 8 });
  is('no whole exam, no average', examScores(pickRows(rows, { kind: 'practice' })), null);
}

{ // The numbers behind the charts
  const today = '2027-01-30';
  const said = (topic, part, points, max, more = {}) => ({ topic, part, points, max, answer: 'A', ...more });
  const work = (subject, on, more = {}) => ({ id: `${subject} ${on}`, kind: 'exam', subject, full: true, on, finishedAt: Date.parse(on), score: 5, max: 10, title: `Đề ${on}`, answers: [], ...more });
  const answers = [said('este', 'choice', 0, 0.25), said('este', 'choice', 0.25, 0.25), { ...said('este', 'short', 0, 0.25), answer: null }];
  const reviewed = { subject: 'hoa', history: [{ on: '2027-01-29', correct: true }, { on: '2027-01-29', correct: false, inRun: true }, { on: '2026-12-31', correct: true }] };
  const days = [work('hoa', '2027-01-01', { answers }), work('hoa', '2026-12-31', { answers }), work('toan', '2027-01-20', { kind: 'paper' })];
  is('work of the last 30 days, a paper with only a score counts too', workBySubject(days, [reviewed], ['toan', 'ly', 'hoa'], today), [{ subject: 'toan', count: 25 }, { subject: 'ly', count: 0 }, { subject: 'hoa', count: 3 }]);

  const scores = [6, 6.5, 7, 7.5, 7, 8, 8.5, 9, 8.25, 9.5].map((score, i) => work('toan', `2027-01-${10 + i}`, { score }));
  const last = lastScores([...scores].reverse().concat(work('toan', '2027-01-25', { kind: 'practice', full: false }), work('hoa', '2027-01-25')), 'toan');
  is('the last eight whole exams, the oldest first', [last.map((s) => s.value), last[7].title], [[7, 7.5, 7, 8, 8.5, 9, 8.25, 9.5], 'Đề 2027-01-19']);
  is('three against the three before', changeOf(last), { size: 3, before: 7.8, now: 8.9, value: 1.1 });
  is('fewer exams, fewer on each side', [[], [8], [8, 7.5], [5, 8, 7.5], [5, 6, 7, 9]].map((list) => changeOf(list.map((value) => ({ value })))?.value ?? null), [null, null, -0.5, -0.5, 2.5]);

  const lost = [work('hoa', '2027-01-10', { answers: [said('este', 'choice', 0, 0.25), said('amin', 'short', 0, 0.25), said('este', 'truefalse', 0.25, 1), said('khac', 'truefalse', 0, 1)] }),
    work('toan', '2027-01-12', { answers: [said('day-so', 'short', 0, 0.5), said('day-so', 'choice', 0.25, 0.25), said(null, 'choice', 0, 0.25)] }), work('toan', '2026-10-12', { answers: [said('day-so', 'short', 0, 0.5)] })];
  const found = biggestLosses(lost, ['toan', 'hoa'], today, 2);
  is('the topics that cost most, over all subjects', found.topics.map((t) => [t.subject, t.id, t.lost, t.count]), [['hoa', 'este', 1, 2], ['toan', 'day-so', 0.5, 2]]);
  is('the whole loss has the rest in it, and the kind behind it', [found.total, found.part], [3, 'truefalse']);
  is('nothing lost', biggestLosses([], ['toan'], today), { topics: [], total: 0, part: null });

  const split = (level, more) => ({ level, split: [{ level, lost: more.lost, max: more.max }], packId: 'p', questionId: `${level}`, ...more });
  const levels = [work('hoa', '2027-01-10', { answers: [split(1, { lost: 0, max: 1 }), split(3, { lost: 0.25, max: 0.75 }), split(3, { lost: 0.25, max: 0.25 })] })];
  is('share of the points at each level', shareByLevel(levels, 'hoa', today, {}).map((l) => [l.share, l.lost, l.max]), [[100, 0, 1], [null, 0, 0], [50, 0.5, 1], [null, 0, 0]]);

  const timed = (part, ms, count) => Array.from({ length: count }, () => said('este', part, 1, 1, { ms, expectedMs: 1000 }));
  const pace = (list) => paceOf([work('hoa', '2027-01-10', { answers: list })], 'hoa', today);
  is('usual time beside the expected one', pace([...timed('choice', 500, 5), ...timed('short', 2000, 5), said('este', 'choice', 1, 1, { ms: 9000 })]), { count: 10, ms: 1250, expectedMs: 1000, slowest: { part: 'short', count: 5, ms: 2000, expectedMs: 1000 } });
  is('too few answers say nothing', [pace(timed('choice', 500, 4)), pace([...timed('choice', 500, 5), ...timed('short', 2000, 4)]).slowest], [null, null]);

  const card = (more) => ({ subject: 'hoa', ...more });
  const book = [card({ mastered: true, history: [{ correct: true }] }), card({ history: [{ correct: false }, { correct: true }] }), card({ history: [{ correct: true }, { correct: false, inRun: true }] }), card({ history: [] }), card({}), card({ byStar: true, reason: 'chua-chac' }), card({ sample: true }), { subject: 'toan' }];
  is('where the mistakes stand', mistakesOf(book, 'hoa'), { all: 5, learned: 1, better: 1, left: 3 });
}

{ // Questions the user left out of the score
  const said = (questionId, points, more = {}) => ({ packId: 'p', questionId, part: 'choice', topic: 'este', answer: 'A', points, max: 0.25, ...more });
  const exam = { id: 'a', kind: 'exam', subject: 'hoa', full: true, packId: 'p', on: '2027-01-05', finishedAt: 5, score: 0.5, max: 1, answers: ['1', '2', '3', '4'].map((id, i) => said(id, i % 2 ? 0 : 0.25)), waiting: [{ ...said('5'), answer: 'B', place: 5 }] };
  const [without] = countedWork([exam], new Set(['p/2', 'p/5']));
  is('left out: neither won nor lost', [without.score, without.max, without.answers.map((x) => x.questionId).join('')], [0.5, 0.75, '134']);
  is('left out: the others keep their place in the exam', without.answers.map((x) => x.place), [1, 3, 4]);
  is('left out: what waited for an answer waits no more', [without.waiting.length, without.out.map((x) => x.place)], [0, [2, 5]]);
  is('left out: what is saved stays as it was', [exam.answers.length, exam.max, exam.waiting.length, 'out' in exam], [4, 1, 1, false]);
  is('left out: other work is not touched', [countedWork([exam], new Set(['q/2']))[0] === exam, countedWork([exam], new Set())[0] === exam], [true, true]);
  is('left out: an exam still counts as a whole one until half of it is gone', [['p/2'], ['p/2', 'p/3'], ['p/1', 'p/2', 'p/3', 'p/4']].map((keys) => countedWork([exam], new Set(keys))[0].full), [true, false, false]);
  is('left out: answers on paper without the exam in the app always count', countedWork([{ ...exam, answers: [said('1', 0, { packId: null })], waiting: undefined }], new Set(['null/1']))[0].max, 1);
  is('left out: the average rises', [[exam], countedWork([exam], new Set(['p/2']))].map((list) => averageScore(list, 'hoa').value), [5, 6.67]);
  is('left out: the day still shows the work', [[exam], countedWork([exam], new Set(['p/2', 'p/5']))].map((list) => workDays(list, [])[0]).map((d) => [d.questions, d.rate]), [[5, 50], [5, 67]]);
  is('left out: not in the mistake book', countedCards([{ id: 'p/1' }, { id: 'p/2' }], new Set(['p/2'])).map((c) => c.id), ['p/1']);
  const packs = [{ id: 'p', questions: [{ id: '1' }, { id: '2', unsolved: true }] }, { id: 'q', questions: [{ id: '2' }] }];
  is('left out: not among the questions to practise', countedPacks(packs, new Set(['p/2'])).map((p, i) => [p.questions.map((q) => q.id).join(), p === packs[i]]), [['1', false], ['2', true]]);
  is('left out: needs no answer before an exam can be done', [isSolved(packs[0]), isSolved(packs[0], new Set(['p/1'])), isSolved(packs[0], new Set(['p/2']))], [false, false, true]);
  is('stars and left out questions are settings of their own', [isFlagId('star/p/2'), isFlagId('off/p/2'), isFlagId('offer'), isFlagId(3), isFlag({ id: 'off/p/2', value: false }), isFlag({ id: 'off/p/2', value: 'x' }), isFlag(null)], [true, true, false, false, true, false, false]);
}

{ // The effort score of a day
  const [before, day, later] = ['2027-01-09', '2027-01-10', '2027-01-11'];
  let n = 0;
  const said = (more = {}) => { const isRight = more.isRight ?? true; return { packId: 'p', questionId: `q${n += 1}`, topic: 'este', part: 'choice', level: 2, answer: 'A', points: isRight ? 0.25 : 0, max: 0.25, ...more }; };
  const many = (count, more) => Array.from({ length: count }, (_, i) => said(typeof more === 'function' ? more(i) : more));
  const set = (on, answers, more = {}) => ({ id: `set ${n += 1}`, kind: 'practice', subject: 'hoa', on, finishedAt: n, answers, ...more });
  const worth = (attempts, more = {}) => effortOf({ attempts, cards: [], ...more }).ofWork(attempts.at(-1).id).map((p) => (p ? `${p.amount}+${p.value} ${p.signs.join()}`.trim() : '-'));
  const total = (attempts, on = day, more = {}) => effortOf({ attempts, cards: [], ...more }).days.get(on)?.score ?? 0;
  // The day before: so the type is not new any more, not often missed and not familiar
  const seen = (topic = 'este') => set(before, [said({ topic, isRight: false }), ...many(3, { topic })]);
  const { amount, easy, usual, strong, extra } = POINTS;
  const brings = (value, signs = '') => `${amount}+${value} ${signs}`.trim();

  is('effort: nothing done', [effortOf({ attempts: [], cards: [] }).days.size, judge(undefined)], [0, '']);
  is('effort: a usual question, an easy one of a new type, one without level and topic', worth([seen(), set(day, [said(), said({ level: 1, topic: 'kl' }), said({ level: null, packId: null, questionId: null, topic: undefined })])]), [brings(usual), brings(strong, 'fresh'), brings(usual)]);
  is('effort: easy ones of a known type', worth([seen(), set(day, [said({ level: 1 })])]), [brings(easy)]);
  is('effort: a new type, a hard question and a missed type bring the same', [worth([set(day, [said()])]), worth([seen(), set(day, [said({ level: 3 })])]), worth([set(before, many(3, (i) => ({ isRight: i === 2 }))), set(day, [said()])])].flat(), ['fresh', 'hard', 'weak'].map((s) => brings(strong, s)));
  is('effort: two reasons at once or 9+ bring a little more', worth([seen(), set(day, [said({ level: 4 }), said({ level: 3, topic: 'kl' })])]), [brings(strong + extra, 'hard'), brings(strong + extra, 'hard,fresh')]);
  is('effort: a star and the level of the user make a question hard', [worth([seen(), set(day, [said({ questionId: 's' })])], { stars: new Set(['p/s']) }), worth([seen(), set(day, [said({ questionId: 's' })])], { levels: { 'p/s': 3 } }), worth([seen(), set(day, [said({ questionId: 's', level: 4 })])], { levels: { 'p/s': 1 } })].flat(), [brings(strong, 'hard'), brings(strong, 'hard'), brings(easy)]);
  is('effort: wrong answers bring half, statements their share, empty ones nothing', worth([seen(), set(day, [said({ level: 3, isRight: false }), said({ part: 'truefalse', level: 3, points: 0.5, max: 1 }), said({ answer: null, isRight: false }), said({ answer: [null, null, null, null], points: 0 })])]), ['6+6 hard', '6+11 hard,fresh', '-', '-']);
  is('effort: wrong answers without a look at the question bring nothing', worth([seen(), set(day, [said({ isRight: false, ms: 900, expectedMs: 60000 }), said({ isRight: false, ms: 4000, expectedMs: 60000 }), said({ ms: 900, expectedMs: 60000 }), said({ isRight: false, ms: 900, expectedMs: 9000 })])]), ['0+0 haste', '6+2', '6+4', '6+2']);
  const again = worth([seen(), set(day, many(12, { level: 2 }))]);
  is('effort: the same type over and over is worth less and less', [0, 1, 4, 11].map((i) => again[i]), ['6+4', '6+3 known', '4+2 known', '3+0 known']);
  is('effort: a hard one is not familiar from easy ones', worth([seen(), set(day, [...many(8, { level: 1 }), said({ level: 3 })])]).at(-1), brings(strong, 'hard'));
  is('effort: a mistake starts the row anew', worth([set(before, [...many(9), said({ isRight: false })]), set(day, [said()])]), [brings(usual)]);
  const same = (isRight = true) => said({ questionId: 'same', isRight, level: 3 });
  is('effort: the same question again', worth([seen(), set(before, [same()]), set(day, [same(), same(), same()])]), ['5+7 hard,again', '4+4 hard,again', '4+4 hard,again']);
  is('effort: a question missed the last time is worth as much as a hard one', worth([set(before, [...many(9), said({ questionId: 'same', isRight: false })]), set(day, [said({ questionId: 'same' })])]), [brings(strong, 'back')]);
  const full = effortOf({ attempts: [set(day, many(90, (i) => ({ level: 3, topic: `t${i}` })))], cards: [] }).days.get(day);
  is('effort: never more than 1000 a day', [full.amount, full.value, full.score, full.count, gradeOf(full.score)], [500, 500, 1000, 90, 'Xuất sắc']);
  // Ten known types, so that nothing gets familiar
  const types = Array.from({ length: 10 }, (_, i) => seen(`t${i}`));
  const few = total([...types, set(day, many(15, (i) => ({ level: 3, topic: `t${i % 10}` })))]);
  const lots = total([...types, set(day, many(30, (i) => ({ topic: `t${i % 10}` })))]);
  const dull = total([...types, set(day, many(30, { topic: 't1' }))]);
  is('effort: few hard questions are worth about as much as many usual ones', [Math.abs(few - lots) / lots < 0.15, dull < lots * 0.75, few, lots], [true, true, few, lots]);
  is('effort: a paper with only a score, a sample', [total([set(day, [], { kind: 'paper' })]), total([set(day, many(5), { sample: true })])], [250, 0]);
  const [waiting] = [set(day, [], { waiting: [said({ level: 3 })], out: [said({ level: 3, answer: 'B' }), said({ answer: null })] })];
  is('effort: without an answer to check with half, left out of the score only the amount', worth([seen(), waiting]), ['6+6 hard', '6+0 hard', '-']);

  const card = { id: 'p/x', packId: 'p', subject: 'hoa', topic: 'este', createdOn: before, question: { id: 'x', part: 'choice', level: 3, options: [], answer: 'A' }, history: [{ on: before, correct: false, inRun: true }, { on: day, correct: true, at: 5 }, { on: later, correct: false }] };
  const reviews = effortOf({ attempts: [seen()], cards: [card] });
  is('effort: reviews count on their days, and a wrong answer never brings more than a right one', [day, later].map((on) => { const d = reviews.days.get(on); return [d.count, d.amount, d.value]; }), [[1, 6, 12], [1, 5, 4]]);
  const wasHere = effortOf({ attempts: [seen()], cards: asCards([goneFrom(card)], []) });
  is('effort: … also when the question was deleted afterwards', [day, later].map((on) => wasHere.days.get(on)), [day, later].map((on) => reviews.days.get(on)));

  const meter = effortOf({ attempts: [seen()], cards: [] });
  const tries = [{ key: 'p/1', subject: 'hoa', topic: 'este', part: 'choice', level: 3, on: day, share: 1 }, { key: 'p/1', subject: 'hoa', topic: 'este', part: 'choice', level: 3, on: day, share: 1 }, { key: 'p/2', subject: 'hoa', topic: 'kl', part: 'short', level: 1, on: day, share: 0 }];
  const shown = meter.preview(tries);
  is('effort: what is shown after each question is what the day gets', [shown, pointsIn(sumPoints(shown))], [effortOf({ attempts: [seen(), set(day, [said({ questionId: '1', level: 3 }), said({ questionId: '1', level: 3 }), said({ questionId: '2', topic: 'kl', part: 'short', level: 1, isRight: false })], { id: 'x' })], cards: [] }).ofWork('x'), total([seen(), set(day, [said({ questionId: '1', level: 3 }), said({ questionId: '1', level: 3 }), said({ questionId: '2', topic: 'kl', part: 'short', level: 1, isRight: false })])])]);
  is('effort: showing it leaves nothing behind', [meter.preview(tries), meter.preview(tries.slice(0, 1))], [shown, shown.slice(0, 1)]);
  const mixed = [seen(), set(day, [...many(6), said({ answer: null })], { waiting: [said()], out: [said(), said({ answer: null })] }), set(day, [], { kind: 'paper' })];
  is('effort: counts the same questions as the streak', effortOf({ attempts: mixed, cards: [card] }).days.get(day).count, studyDays(mixed, [card]).get(day));
  const words = (d) => judge({ strong: 0, known: 0, ...d, score: d.amount + d.value }).split(':')[0].split('.')[0];
  is('effort: the day in words', [words({ count: 3, amount: 18, value: 30 }), words({ count: 15, strong: 15, amount: 90, value: 200 }), words({ count: 60, strong: 50, amount: 360, value: 480 }), words({ count: 40, known: 30, amount: 160, value: 60 }), words({ count: 60, amount: 360, value: 200 }), words({ count: 12, amount: 72, value: 36 }), words({ count: 30, strong: 9, amount: 180, value: 170 }), words({ count: 90, amount: 500, value: 450 })],
    ['Mới làm ít câu, làm thêm vài câu nữa là thấy rõ mức hiệu quả', 'Ít mà chất', 'Làm nhiều và chất lượng cao', '30/40 câu thuộc dạng bạn đã quen', 'Làm nhiều nhưng ít câu khó', 'Phần lớn là câu dễ', 'Số lượng và chất lượng cân nhau, có 9/30 câu khó, hay sai hoặc mới', 'Đã gần kịch thang 1000']);
}

{ // The plan of a day
  const [before, on] = ['2027-01-09', '2027-01-10'];
  const day = (date, amount, value) => ({ on: date, amount, value, score: amount + value });
  is('plan: what the last day of work asks for', [null, day('2027-01-06', 300, 300), day('2027-01-07', 250, 250), day(before, 450, 400), day(before, 300, 180), day(before, 120, 200), day(before, 250, 300)].map((d) => needAfter(d, on)), ['start', 'again', 'keep', 'rest', 'quality', 'amount', 'keep']);

  const paper = (id, subject, topic) => ({ id, subject, title: id, addedAt: 1, questions: Object.entries(SUBJECTS[subject].parts).flatMap(([part, { count }]) => Array.from({ length: count }, (_, i) => ({ id: `${part}${i}`, part, topic, level: 2, ...(part === 'truefalse' ? { statements: [true, false, true, false].map((answer) => ({ answer, level: 2 })) } : { answer: part === 'choice' ? 'A' : '1' }) }))) });
  const [chem, bio] = ['hoa', 'sinh'].map((s) => Object.keys(SUBJECTS[s].topics).find((t) => t !== 'khac'));
  const packs = [paper('h1', 'hoa', chem), paper('h2', 'hoa', chem), paper('s1', 'sinh', bio), paper('s2', 'sinh', bio)];
  let n = 0;
  const work = (date, subject, count, { missed = 0, level = 2, ...more } = {}) => ({ id: `w${n += 1}`, kind: 'practice', subject, on: date, finishedAt: n, answers: Array.from({ length: count }, (_, i) => ({ packId: 'old', questionId: `${n}-${i}`, topic: subject === 'hoa' ? chem : bio, part: 'choice', level, answer: 'A', points: i < missed ? 0 : 0.25, max: 0.25, split: [{ level, lost: i < missed ? 0.25 : 0, max: 0.25 }] })), ...more });
  const plan = (attempts, more = {}) => dayPlan({ on, subjects: ['hoa', 'sinh'], packs, attempts, cards: [], off: new Set(), stars: new Set(), levels: {}, target: 9, examDate: '2027-06-11', limit: 20, effort: effortOf({ attempts, cards: more.cards || [] }), ...more });
  const shown = (p) => p.items.map((i) => [i.kind, i.subject, i.count, i.done].filter((x) => x !== undefined).join(' '));
  const small = [work(before, 'hoa', 8, { missed: 4, level: 3 }), work(before, 'sinh', 8, { missed: 2, level: 3 }), work(before, 'hoa', 0, { kind: 'exam', packId: 'h1' })];
  is('plan: after few questions an exam in the subject whose turn it is, and the weak topic of another one', [plan(small).need, shown(plan(small))], ['amount', ['exam sinh 28 0', 'drill hoa 10 0']]);
  const easy = [work('2027-01-02', 'hoa', 40, { missed: 6 }), work('2027-01-02', 'sinh', 40, { missed: 6 }), work(before, 'hoa', 30, { level: 1 }), work(before, 'sinh', 20, { level: 1 })];
  is('plan: after easy work two longer sets', [plan(easy).need, shown(plan(easy))], ['quality', ['drill hoa 15 0', 'drill sinh 15 0']]);
  const later = [...small, work(on, 'hoa', 4), work(on, 'sinh', 0, { kind: 'exam', packId: 's2', score: 7.75, max: 10 })];
  is('plan: stays as it is while the day goes on, and knows what is done', [shown(plan(later)), plan(later).items.map((i) => i.score ?? null)], [['exam sinh 28 28', 'drill hoa 10 4'], [7.75, null]]);
  is('plan: an exam without a clock counts too', shown(plan([...small, work(on, 'sinh', 1, { untimed: true, packId: 's1' })]))[0], 'exam sinh 28 28');
  const card = (id, dueOn, more = {}) => ({ id, subject: 'hoa', topic: chem, text: 'x', dueOn, step: 0, history: [], createdOn: before, ...more });
  const cards = [card('a', on), card('b', on), card('c', '2027-01-12'), card('d', '2027-01-13', { history: [{ on, correct: true }] })];
  is('plan: the mistakes of the day come first, with those done already', [shown(plan(small, { cards }))[0], shown(plan(small, { cards, on: '2027-01-12' }))[0]], ['review 3 1', 'review 3 0']);
  is('plan: nothing to do without exams and questions', [plan([], { packs: [] }).items, plan(small, { packs: [] }).items], [[], []]);
  is('plan: the first exam', [plan([]).need, shown(plan([]))], ['start', ['exam hoa 28 0']]);
  const noExams = packs.map((p) => ({ ...p, questions: p.questions.map((q, i) => (i ? q : { ...q, unsolved: true })) }));
  is('plan: without an exam to do a set of all topics', shown(plan(small, { packs: noExams })), ['mixed sinh 20 0', 'drill hoa 10 0']);
}

is('a wrong answer is not shown with a question that has become another kind', [{ part: 'truefalse', answer: 'B' }, { part: 'choice', answer: [true, null, null, false] }, { part: 'truefalse', answer: null }, { part: 'short', answer: '12' }].map(({ part, answer }) => wrongOf({ question: { part }, wrong: { answer } }) ?? null), [null, null, null, '12']);
is('an exam done without a clock is still that exam', [{ kind: 'exam' }, { kind: 'paper' }, { kind: 'practice', untimed: true }, { kind: 'practice' }].map(isOfExam), [true, true, true, false]);
is('address of the original file', [originalPage('a b'), originalPage('x', '#/ket-qua?id=1')], ['#/file-goc?id=a%20b', '#/file-goc?id=x&ve=%23%2Fket-qua%3Fid%3D1']);
is('levels in maths follow what is asked', [
  guessLevel('toan', 'choice', 'Câu 1. Họ nguyên hàm của hàm số f(x) = 3x² + 1 là', 0, 12),
  guessLevel('toan', 'choice', 'Câu 7. Cho hình chóp S.ABCD có đáy là hình vuông cạnh a, SA vuông góc với đáy và SA = a√3. Góc giữa SC và mặt đáy bằng', 6, 12),
  guessLevel('toan', 'short', 'Câu 1. Một tổ có 6 nam và 4 nữ. Có bao nhiêu cách chọn 3 bạn đi trực sao cho có ít nhất một bạn nữ?', 0, 6),
  guessLevel('toan', 'short', 'Câu 5. Người ta gò một tấm tôn hình tròn bán kính 30 cm thành một cái phễu dạng hình nón. Thể tích lớn nhất của phễu bằng bao nhiêu lít?', 4, 6),
], [1, 2, 3, 4]);
is('levels in biology follow what is asked', [
  guessLevel('sinh', 'choice', 'Câu 1. Loại nucleic acid nào mang amino acid tới ribosome?', 0, 18),
  guessLevel('sinh', 'choice', 'Câu 9. Ở đậu hà lan, phép lai Aa × Aa cho đời con có tỉ lệ kiểu hình là', 8, 18),
  guessLevel('sinh', 'short', 'Câu 3. Cho biết cặp vợ chồng đều mang gene bệnh trên nhiễm sắc thể thường. Xác suất để con đầu lòng không mắc bệnh là bao nhiêu?', 2, 6),
], [1, 2, 3]);

lines.push('', failed ? `${failed} FAILED` : `All passed`);
document.getElementById('out').textContent = lines.join('\n');
