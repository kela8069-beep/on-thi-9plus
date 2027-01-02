// Adds exams from PDF, Word or photos: picks out exams and answer keys, cuts the questions, fills in the answers, saves. Every guess can be changed.
// With ?id= it edits the answers, topics and levels of an exam added this way, and then goes back to the page in ?ve=. With ?nhan=1 it takes files shared from another app.
// With toBook the questions the user ticks go to the mistake book instead, see mistake-form.js.
import { answerPad } from '../answer-pad.js';
import { withoutSeen } from '../closer-look.js';
import { isAnswered } from '../answer-key.js';
import { findAnswers, findInEach, paperCode, readTyped } from '../answer-reader.js';
import { importFile, sumUp } from '../backup.js';
import { cardFrom, isWaiting } from '../card.js';
import { subjectEntries, subjectOf } from '../chosen.js';
import { cropPhotos } from '../crop.js';
import { localDate } from '../dates.js';
import * as db from '../db.js';
import { PARTS, PART_ORDER, SUBJECTS, isSchool } from '../exam-format.js';
import { cutAgain } from '../fix-question.js';
import { ask, esc, figure, num, options, pageHead, toast } from '../html.js';
import { chip, icon } from '../icons.js';
import { leaveTo } from '../places.js';
import { LEVELS, getLevels, keyOf, levelsOf, ownLevel, rateExam, setLevel, shiftLevel } from '../level.js';
import { looksMisfiled, moveWork } from '../move-exam.js';
import { guessLevel } from '../level-guess.js';
import { takeMarkedOptions } from '../marked-options.js';
import { keepKey, keepOriginal, keptKey, originalOf } from '../originals.js';
import { checkPack, PACK_FORMAT } from '../pack.js';
import { DOCS, OLD_WORD, isKeyName, sortFiles, titleOf, whyNot } from '../paper-files.js';
import { printedIn, rowsAgain } from '../key-rows.js';
import { cleanNumber, kindByAnswer } from '../key-solutions.js';
import { cutQuestions, cutSolutions, drawAll, drawStrips, freePages, kindOf, linesUnder, lookCloser, partsOf, proofInside, readBox, readKeyFile, readPaper, readTextPages, rowsOfPaper, sortMarks } from '../paper-pages.js';
import { areCollected, areMixed, collectedParts, isCutShort, lostNumbers, partByWords, planParts, wholeParts } from '../paper-parts.js';
import { withPicture } from '../pictures.js';
import { askedPicture } from '../question.js';
import { paperAgain } from '../question-again.js';
import { findHeads } from '../question-lines.js';
import { gradeAgain, gradeWaiting } from '../runs.js';
import { readImageWords, stopReading } from '../photo-text.js';
import { guessSubject } from '../subject-guess.js';
import { keepGoing } from '../keep-going.js';
import * as unfinished from '../unfinished.js';
import { guessTopic } from '../topic-guess.js';

const BAD_PHOTO = 'Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.';
const SHARED = '/__nhan/';     // where the service worker leaves files shared from another app
const IS_IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const HOW = IS_IPHONE
  ? 'File trong Zalo hoặc Drive: mở file, bấm Chia sẻ, chọn "Lưu vào Tệp", rồi quay lại đây chọn file.'
  : 'File trong Zalo hoặc Drive: tải về máy rồi chọn ở đây. Nếu đã thêm app vào màn hình chính thì mở file, bấm Chia sẻ rồi chọn Ôn thi 9+.';
const COPY = IS_IPHONE ? 'Trên iPhone, mở ảnh trong app Ảnh, nhấn giữ vào chữ để chép.' : 'Trên Android, mở ảnh bằng Google Ống kính để chép chữ.';

const MOST = 99;               // questions read from one file for the mistake book
// Only the exam being added is kept for the case that the app is closed, not a file for the mistake book.
const NOT_KEPT = Object.fromEntries(Object.keys(unfinished).map((name) => [name, async () => null]));

const blankOf = (part) => (part === 'truefalse' ? [null, null, null, null] : null);
const upTo = (count) => Array.from({ length: count }, (_, i) => i + 1);

async function sharedFiles() {
  const files = [];
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (!new URL(request.url).pathname.includes(SHARED)) continue;
      const response = await cache.match(request);
      files.push(new File([await response.blob()], decodeURIComponent(response.headers.get('x-name') || 'de'), { type: response.headers.get('content-type') || '' }));
      await cache.delete(request);
    }
  }
  return files;
}

// toBook: { files, subject, one(card), back(), done() }. one: a file with a single question fills the form. back: the user wants no file. done: the questions are saved.
export async function importView(root, params, refresh, toBook = null) {
  const { addUnfinished, clearUnfinished, loadUnfinished, setTries, startUnfinished } = toBook ? NOT_KEPT : unfinished;
  const saved = params.get('id') ? await db.get('packs', params.get('id')) : null;
  if (params.get('id') && !saved?.questions.every((q) => q.inImage)) { location.replace('#/luyen'); return undefined; }
  const overrides = saved ? await getLevels() : {};
  let subject = saved?.subject || toBook?.subject || subjectOf(params);
  // How many questions of each part this paper has. A new paper starts with the official counts.
  let parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...SUBJECTS[subject].parts[p], ...(saved && { count: saved.questions.filter((q) => q.part === p).length }) }]));
  let pages = [];
  let marks = [];
  let rows = saved && rowsAgain(saved.questions);        // of an exam whose parts come back, see key-rows.js
  let text = [];                  // text of the paper itself
  let rest = null;                // where the key begins in the exam file: see readPaper, with lines: its text, files: what it is read from
  let ownMarks = null;            // the options marked in the exam itself
  // hand: the level the user picked. guess: the app's own, one level or four for a true/false question.
  let pieces = saved ? saved.questions.map((q) => ({
    image: q.image, ownImage: q.ownImage, topic: q.topic, byHand: !!q.topicByHand, hand: overrides[keyOf(saved.id, q.id)] || (q.guessed ? null : ownLevel(q)),
    guess: q.part === 'truefalse' && ownLevel(q) ? levelsOf(q) : q.level,
  })) : [];
  const asked = subject;          // the subject this page was opened for, used when an exam does not show its own
  const from = /^#\//.test(params.get('ve') || '') ? params.get('ve') : null;
  let job = null;                 // the exam on screen: { files, key, subject, title, range, seen, looked, … }. seen: what a closer look at its pages found. looked: the pages that had one
  // Its answers: { key, number, keyPages, keySeen }. key: their files. number: which exam of that file it is. keyPages: where they stand. keySeen: what a closer look found there. A new exam has them in its job.
  const savedKey = {};
  const ofKey = () => job || savedKey;
  let jobs = [];                  // all exams of this round, when there are several
  let busy = false;
  let gone = false;               // the user left this page
  let neat = false;               // every question of the exam was found
  let faults = 0;                 // how many questions seem to be missing or wrong
  let check = null;               // what the last split leaves open, see tellCount
  let isRecut = false;            // the user added or took away marks
  let round = 0;                  // goes up when the user leaves an exam of the list, so that a look at it stops
  let telling = '#reading';       // where the user sees how far the reading is while the form is hidden
  let code = null;                // "Mã đề" of this paper
  let typedKey = null;            // answers pasted for this exam
  let lastKey = null;             // what the answers were read from, to read it again for another code
  let doubts = new Set();
  let keyPhotos = [];

  // Answers are filed under the part and the number printed on the paper ("choice-3"), so a question found later gets its own.
  const answers = new Map();      // name -> { value, by }
  let solutions = new Map();      // name -> picture of the solution, from the key or from the exam file itself
  let ownSolutions = solutions;
  let written = new Map();        // name -> picture of what is written by hand in the key
  let proofs = new Map();         // name -> picture of the whole answer in the key, for every answer that was not read or is not sure
  let crops = new Map();          // name -> picture of only its cells in the table, for answers read from a picture
  let printed = {};               // the counts the paper gives itself, see readPaper
  let isPicture = false;
  let isCollected = false;        // no paper with parts: questions from several papers, or of every kind in any order. Each is read alone.
  let ownMarked = false;          // answers were marked in the exam file; they are wiped off once read
  let unshaped = null;            // the questions as they were before the user began to change the counts
  let shape = null;               // questions per part as the user set them, or null: the app finds out
  let numbers = Object.fromEntries(PART_ORDER.map((part) => [part, upTo(saved ? saved.questions.filter((q) => q.part === part).length : 0)]));
  if (saved) PART_ORDER.forEach((part) => saved.questions.filter((q) => q.part === part).forEach((q, i) => answers.set(`${part}-${i + 1}`, { value: part === 'truefalse' ? q.statements.map((s) => s.answer ?? null) : q.answer || null, by: q.answerBy || null })));

  root.innerHTML = `<main class="inner">
    ${pageHead(saved ? 'Sửa đề' : toBook ? 'Thêm câu sai từ file' : 'Nhập đề', toBook ? null : from ? [from, 'trang trước'] : [`#/luyen?mon=${subject}`, 'Luyện đề'])}
    ${saved ? '' : `<section class="panel" id="choose"><div class="drop">${chip('add')}
      <p>${toBook ? 'File có nhiều câu thì app tự tách từng câu để bạn chọn, file có một câu thì điền sẵn vào ô nhập.' : 'Chọn một lượt cả đề lẫn đáp án, nhiều đề cùng lúc cũng được. App tự ghép đáp án với đề và tách từng câu.'}</p>
      <div class="picks"><label class="btn" for="paper">${icon('file')}Chọn file hoặc ảnh</label><input class="sr" id="paper" type="file" accept="${DOCS},image/*,.json,.txt" multiple>
      <label class="btn quiet touch" for="camera">${icon('camera')}Chụp trang đề</label><input class="sr" id="camera" type="file" accept="image/*" capture="environment"></div>
      <p class="hint">Nhận PDF, Word (.docx), ảnh và tệp đề của app. ${HOW}</p></div>
      <p id="reading" class="note" role="status" hidden></p>
      <button type="button" class="btn quiet" id="start-over" hidden>Bỏ file này, chọn file khác</button>${toBook ? '<button type="button" class="btn quiet" id="give-up">Quay lại</button>' : ''}</section>
    <section id="batch" hidden><div class="panel"><h2 id="batch-title" tabindex="-1"></h2><ul class="list" id="batch-list"></ul></div><div class="savebar"><button type="button" class="btn quiet" id="batch-drop">Hủy</button><button type="button" class="btn wide" id="batch-save"></button></div></section>`}
    <form id="form" class="stack" ${saved ? '' : 'hidden'}>
      <section class="panel"><div class="filters">
        <label class="field full">${toBook ? 'Lấy từ' : 'Tên đề'}<input name="title" maxlength="80" ${toBook ? '' : 'required '}value="${esc(saved?.title)}" placeholder="Ví dụ: Sở Hà Nội lần 1, 2027"></label>
        <label class="field">Môn<select name="subject">${options(subjectEntries(subject), subject)}</select></label>
      </div>
      <p id="subject-note" class="note" role="status"${saved && looksMisfiled(saved) ? '' : ' hidden'}>${saved ? `Phần lớn câu của đề này không khớp chuyên đề ${SUBJECTS[subject].name} nào. Nếu đề bị xếp nhầm môn, bạn chọn lại ở ô Môn.` : ''}</p></section>
      ${saved ? '' : `<section class="panel" id="cut"><h2>${toBook ? 'Các câu trong file' : '1. Tách câu'}</h2>
        <p id="count" class="note" aria-live="polite"></p>
        <div class="row"><button type="button" class="btn quiet" id="look">${icon('scan')}<span>Quét lại file</span></button></div>
        <fieldset id="shape"${toBook ? ' hidden' : ''}><legend>Dạng câu của đề</legend><div class="row">${[['', 'App tự nhận'], ...PART_ORDER.map((part) => [part, `Cả đề ${PARTS[part] === 'Đúng/Sai' ? PARTS[part] : PARTS[part].toLowerCase()}`])].map(([part, name]) => `<button type="button" class="btn quiet small" data-shape="${part}" aria-pressed="false">${name}</button>`).join('')}</div></fieldset>
        <div class="row" id="more" hidden><label class="btn quiet touch" for="camera-more">${icon('camera')}Chụp thêm trang</label><input class="sr" id="camera-more" type="file" accept="image/*" capture="environment"><label class="btn quiet" for="photos">${icon('photo')}Thêm ảnh</label><input class="sr" id="photos" type="file" accept="image/*" multiple></div>
        <details class="answer" id="sheets"><summary>Xem và sửa chỗ tách</summary>
        <p class="hint">Mỗi vạch là chỗ bắt đầu một câu. Bấm vào trang để thêm vạch ngay phía trên câu hỏi, bấm vào nhãn để xóa vạch.</p>
        <div id="pages"></div><button type="button" class="btn" id="cut-done">Xong, sang phần đáp án</button></details>
        <details class="answer" id="split"${toBook ? ' hidden' : ''}><summary>Sửa số câu mỗi phần</summary><div class="filters counts">${PART_ORDER.map((part) => `<label class="field">Số câu ${PARTS[part]}<input type="number" name="count-${part}" min="0" max="99" inputmode="numeric"></label>`).join('')}</div></details><p id="sum" class="note" role="status" hidden></p></section>`}
      <section class="panel" id="key"><h2>${toBook ? 'Chọn câu để lưu' : saved ? 'Đáp án' : '2. Đáp án'}</h2>
        <div class="picks"><label class="btn quiet" for="keyfile">${icon('file')}Chọn file hoặc ảnh đáp án</label><input class="sr" id="keyfile" type="file" accept="${DOCS},image/*" multiple>
        <label class="btn quiet touch" for="keycamera">${icon('camera')}Chụp đáp án</label><input class="sr" id="keycamera" type="file" accept="image/*" capture="environment">
        <button type="button" class="btn quiet" id="look-key" hidden>${icon('scan')}<span></span></button>
        <button type="button" class="btn quiet" id="paste" aria-expanded="false"${toBook ? ' hidden' : ''}>Dán đáp án</button></div>
        <div id="paste-box" hidden><label class="field">Dán hoặc gõ cả dãy đáp án<textarea id="typed" rows="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="1.B 2.A 3.C hoặc BAC…&#10;ĐSĐĐ ĐSĐS…&#10;4,8; 0,88; 540…"></textarea></label>
        <p class="hint">Dán cả bảng đáp án cũng được. Phần Đúng/Sai gõ d và s, không cần bỏ dấu. ${COPY}</p><button type="button" class="btn" id="typed-go">Điền đáp án</button></div>
        <label class="field" id="codes" hidden>Mã đề của bạn<select name="code"></select></label>
        <p id="found" class="note" role="status" hidden></p>
        <label class="check" id="solutions" hidden><input type="checkbox" name="solutions" checked> <span></span></label>
        <div id="keyphotos" hidden><div id="keyphotos-list"></div><button type="button" class="btn text" id="keyphotos-hide">Ẩn ảnh đáp án</button></div>
        <p class="hint">${toBook ? 'Câu nào không cần thì bỏ tick. Bấm vào tên câu để xem câu đó, sửa dạng câu, độ khó và chuyên đề.' : saved ? 'Đổi đáp án không làm thay đổi điểm các bài đã nộp. Câu bạn đã làm mà còn chờ đáp án sẽ được chấm khi lưu.' : 'Bấm đáp án ngay ở từng câu. Bấm vào tên câu để xem câu đó, sửa độ khó và chuyên đề.'}</p>
        ${toBook ? '<div class="row" id="ticks"><button type="button" class="btn quiet small" data-tick="1">Chọn tất cả</button><button type="button" class="btn quiet small" data-tick="">Bỏ chọn hết</button></div>' : ''}
        <p id="rating" aria-live="polite"></p><div id="questions"></div></section>
      <div class="savebar"><button type="button" class="btn text" id="missing"></button><button type="button" class="btn quiet" id="cancel">Hủy</button><button class="btn" id="save">Lưu đề</button></div>
    </form></main>`;

  const form = root.querySelector('#form');
  const $ = (s) => root.querySelector(s);
  const pieceUrl = new WeakMap();     // cut pictures, drawn once per piece

  // Every question with its part, its place in that part, its answer and where that came from.
  const slots = () => PART_ORDER.flatMap((part) => numbers[part].map((n, place) => {
    const name = `${part}-${n}`;
    const { value, by } = answers.get(name) || { value: null, by: null };
    return { name, part, place, answer: value ?? blankOf(part), count: numbers[part].length, done: isAnswered(part, value ?? blankOf(part)), by };
  }));
  const guessOf = (piece, slot) => piece.guess ?? guessLevel(subject, slot.part, piece.words, ...(isCollected ? [] : [slot.place, slot.count]));
  const wholeLevel = (piece, slot) => piece.hand || Math.max(...[guessOf(piece, slot)].flat());

  function buildQuestions(list) {
    return list.map((slot, i) => {
      const piece = pieces[i];
      const guess = guessOf(piece, slot);
      const base = { id: String(i + 1), part: slot.part, topic: piece.topic, stem: '', explain: '', image: null, inImage: true, guessed: !piece.hand, topicByHand: !!piece.byHand, unsolved: !slot.done, answerBy: slot.by ? 'file' : null };
      // The id stays, scores and mistakes point to it. So does what the solved exams of the store explain.
      const old = saved?.questions[i];
      if (old) Object.assign(base, { id: old.id, explain: old.explain, hard: old.hard, origin: old.origin });
      const printed = printedIn(rows, slot.part, Number(slot.name.split('-')[1]));
      if (printed) base.printed = printed;
      if (piece.ownImage) base.ownImage = true;
      if (!piece.hand && (!piece.guess || !old?.guessed || old.byWords)) base.byWords = true;
      const solution = (!slot.done && keyPictureOf(slot, i)) || (form.solutions.checked && solutionOf(slot, i)) || (isUnsure(slot) && keyPictureOf(slot, i));
      if (solution) base.explainImage = solution;
      if (slot.part !== 'truefalse') return { ...base, level: piece.hand || guess, answer: slot.answer ?? '' };
      return { ...base, level: null, statements: slot.answer.map((answer, k) => ({ text: old?.statements?.[k]?.text || '', answer, level: shiftLevel(guess[k], Math.max(...guess), piece.hand) })) };
    });
  }

  const solutionOf = (slot, i) => (slot && solutions.get(slot.name)) || saved?.questions[i]?.explainImage || null;

  // Answers the user should look at again.
  const isUnsure = (slot) => doubts.has(slot.name) || slot.by === 'photo' || slot.by === 'hand';
  // What the key shows for a question whose answer the app could not read, or is not sure of.
  const keyPictureOf = (slot, i) => proofs.get(slot.name) || solutionOf(slot, i) || written.get(slot.name) || null;
  // The pictures beside the answer box.
  const picturesOf = (slot, i) => [...new Set(slot.done && !doubts.has(slot.name) ? [written.get(slot.name) || crops.get(slot.name)] : [written.get(slot.name), keyPictureOf(slot, i)])].filter(Boolean);

  // Solutions found in the key: how many there are and what they weigh, so the user can leave them out.
  function showSolutions() {
    const found = slots().map(solutionOf).filter(Boolean);
    $('#solutions').hidden = !found.length;
    $('#solutions span').textContent = `Lưu kèm ảnh lời giải của ${found.length} câu, thêm khoảng ${num(Math.max(0.1, found.reduce((n, s) => n + s.length, 0) / 1048576), 1)} MB`;
    root.querySelectorAll('#questions details').forEach((d) => { const box = d.querySelector('[data-image]'); box.innerHTML = ''; if (d.open) showPiece(box); });
  }

  function showPiece(box) {
    const i = Number(box.dataset.image);
    const slot = slots()[i];
    const solution = solutionOf(slot, i) || (slot?.done && isUnsure(slot) && proofs.get(slot.name));
    const picture = imageOf(pieces[i]) || '';
    box.innerHTML = `${saved ? askedPicture(picture, 'Câu hỏi đã cắt', keyOf(saved.id, saved.questions[i].id)) : `${figure(picture, 'Câu hỏi đã cắt')}${pieces[i].strips.length ? `<button type="button" class="btn quiet small" data-recut="${i}">Cắt lại ảnh</button>` : ''}`}${solution ? `<div class="explain"><h3>Lời giải trong file đáp án</h3>${figure(solution, 'Lời giải đã cắt')}</div>` : ''}`;
  }

  function imageOf(piece) {
    if (piece.image) return piece.image;
    if (!pieceUrl.has(piece)) pieceUrl.set(piece, drawStrips(piece.strips));
    return pieceUrl.get(piece);
  }

  function drawKey() {
    const list = slots();
    PART_ORDER.forEach((part) => {
      const mine = list.filter((s) => s.part === part);
      const el = root.querySelector(`[data-for=${part}]`);
      if (el) el.textContent = `${mine.filter((s) => s.done).length}/${mine.length} câu có đáp án`;
    });
    root.querySelectorAll('[data-label]').forEach((el) => {
      const i = Number(el.dataset.label);
      const slot = list[i];
      const note = !slot ? 'chưa rõ phần thi' : doubts.has(slot.name) ? 'Cần xem lại, file ghi hai đáp án khác nhau' : slot.done ? { file: 'Đọc từ file', photo: 'Đọc từ ảnh, nên dò lại', hand: 'App đoán chữ viết tay, nên dò lại' }[slot.by] || '' : keyPictureOf(slot, i) ? 'Chưa đọc chắc, bạn nhìn ảnh rồi điền' : 'Chưa có đáp án';
      el.innerHTML = `<small${slot && (doubts.has(slot.name) || !slot.done || pieces[i].isShort) ? ' class="open"' : ''}>${esc([pieces[i].isShort && 'Đề có thể bị cắt thiếu', slot && LEVELS[wholeLevel(pieces[i], slot)], note].filter(Boolean).join('. '))}</small>`;
    });
    const open = list.filter((s, i) => !s.done && !pieces[i]?.isOff).length;
    if (toBook) {
      const count = pieces.filter((p) => !p.isOff).length;
      $('#save').textContent = `Lưu ${count} câu`;
      $('#save').disabled = !count;
    }
    $('#missing').textContent = open ? `Còn ${open} câu thiếu đáp án` : 'Đã đủ đáp án';
    $('#missing').disabled = !open;
    const files = filesOfKey();
    $('#look-key').hidden = !files;
    if (files) $('#look-key span').textContent = `Quét lại ${files[0].type.startsWith('image/') ? 'ảnh' : 'file'} đáp án`;
    const rated = !toBook && pieces.length && list.length === pieces.length && rateExam({ id: '', subject, questions: buildQuestions(list) });
    $('#rating').innerHTML = rated ? `Độ khó cả đề: <b class="rating">${rated.name}</b>` : '';
  }

  // Draws the answer and level controls again. Not needed after a tap on one of them.
  function drawControls() {
    const list = slots();
    root.querySelectorAll('[data-answer]').forEach((box) => {
      const i = Number(box.dataset.answer);
      const slot = list[i];
      const pictures = slot ? picturesOf(slot, i) : [];
      box.innerHTML = slot ? `${pictures.map((src) => `<img class="written" src="${src}" alt="Đáp án trong file">`).join('')}${answerPad(slot, i)}` : '';
      box.classList.toggle('has-written', !!pictures.length);
      if (!slot) return;
      const guess = Math.max(...[guessOf(pieces[i], slot)].flat());
      root.querySelector(`[data-level="${i}"]`).innerHTML = `<option value="">App đoán: ${LEVELS[guess]}</option>${options(Object.entries(LEVELS), pieces[i].hand ? String(pieces[i].hand) : '')}`;
    });
    drawKey();
  }

  function setAnswer(i, change) {
    const { name, answer } = slots()[i];
    answers.set(name, { value: change(answer), by: null });
    doubts.delete(name);
    drawKey();
    keepEdits();
  }

  // What the user typed and chose, for the case that the phone closes the app before the exam is saved.
  function keepEdits() {
    if (saved || jobs.length !== 1) return;
    addUnfinished({ edits: { title: form.title.value, subject, shape, kinds: questionMarks().some((m) => m.isSet) ? questionMarks().map((m) => [m.part, !!m.isMoved]) : null, answers: [...answers].filter(([, a]) => !a.by) } });
  }

  // What the paper itself calls a question: "3" for the third short one. An exam in the app counts through.
  const numberOf = (i) => (toBook && pieces[i].mark?.n) || i + 1;

  function drawQuestions() {
    const topics = Object.entries(SUBJECTS[subject].topics);
    const list = slots();
    $('#questions').innerHTML = pieces.map((p, i) => `${list[i] && list[i].part !== list[i - 1]?.part ? `<h3 class="part">${PARTS[list[i].part]} <small data-for="${list[i].part}"></small></h3>` : ''}
      <div class="answer-row ${list[i]?.part || ''}${toBook ? ` ticked${p.isOff ? ' off' : ''}` : ''}">${toBook ? `<label class="tick"><input type="checkbox" data-in="${i}"${p.isOff ? '' : ' checked'}><span class="sr">Lưu câu ${numberOf(i)}</span></label>` : ''}<details class="qa"><summary><b>Câu ${numberOf(i)}</b><span data-label="${i}"></span></summary>
      <div class="body"><div data-image="${i}"></div><div class="filters">
        ${saved ? '' : `<label class="field">Dạng câu<select data-kind="${i}">${options(Object.entries(PARTS), list[i]?.part)}</select></label>`}
        <label class="field">Độ khó<select data-level="${i}"></select></label>
        <label class="field">Chuyên đề<select data-topic="${i}">${options(topics, p.topic)}</select></label></div></div></details><div data-answer="${i}"></div></div>`).join('');
    root.querySelectorAll('#questions details').forEach((d) => d.addEventListener('toggle', () => {
      const box = d.querySelector('[data-image]');
      if (d.open && !box.innerHTML) showPiece(box);
    }));
    drawControls();
  }

  function planRows() {
    let gaps;
    ({ numbers, gaps } = planParts(pieces.map((p) => p.mark), parts));
    PART_ORDER.forEach((part) => { form[`count-${part}`].value = numbers[part].length; });
    showSum();
    return gaps;
  }

  const questionMarks = () => sortMarks(marks).filter((m) => m.kind === 'question');
  // One kind of question in the whole paper, or null.
  const wholeOf = (counts) => { const used = PART_ORDER.filter((p) => counts?.[p]); return used.length === 1 ? used[0] : null; };

  // The parts this paper has: as the user set them, or as its questions look.
  function setParts() {
    const official = SUBJECTS[subject].parts;
    const kinds = shape ? [] : cutQuestions(pages, marks).map((q) => partByWords(q.words));
    const told = isPicture || shape ? [] : linesUnder(pages, marks, text).map((own, i) => kindByAnswer(own.map((l) => l.text).join('\n'), kinds[i]));
    isCollected = !shape && kinds.length > 0 && (toBook ? areCollected(questionMarks(), kinds) : !isPicture && areMixed(questionMarks(), kinds, told));
    if (isCollected) parts = collectedParts(questionMarks(), kinds.map((kind, i) => told[i] || kind), official);
    else if (!shape) parts = partsOf(pages, marks, official, printed, isPicture, isSchool(subject));
    else if (wholeOf(shape)) parts = wholeParts(questionMarks(), official, wholeOf(shape));
    else parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...official[p], count: shape[p] }]));
    rows = isCollected ? null : rowsOfPaper(pages, marks, parts);
    root.querySelectorAll('[data-shape]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shape === (shape ? wholeOf(shape) : ''))));
  }

  // The user says what kind of questions these are. Answers were read for the old parts, so they are read again; those given by hand stay where the part is the same.
  async function reshape(next, before = slots()) {
    const kept = before.map((s) => (!s.by && [s.answer].flat().some((v) => v !== null && v !== '') ? s : null));
    shape = next;
    marks.forEach((m) => { if ('heading' in m) m.part = m.heading; ['isFixed', 'isSet', 'isMoved', 'place'].forEach((k) => delete m[k]); });
    if (ownMarked) await openJob(job, '', next);
    else {
      setParts();
      clearAnswers();
      recut();
      await openOwn();
      if (typedKey) takeAnswers(typedKey);
    }
    if (gone) return;
    if (job.key) await openKey(job.key);
    if (gone) return;
    slots().forEach((s, i) => { if (kept[i]?.part === s.part) { answers.set(s.name, { value: kept[i].answer, by: null }); doubts.delete(s.name); } });
    showSolutions();
    drawControls();
    keepEdits();
  }

  // The user says what kind one question is. All others stay what they are, and the answers move along with their questions.
  async function setKind(i, part) {
    const before = slots();
    const kept = new Map(pieces.map((p, k) => [p.mark, before[k]]));
    const { mark } = pieces[i];
    pieces.forEach((p, k) => { p.mark.heading = 'heading' in p.mark ? p.mark.heading : p.mark.part; p.mark.part = PART_ORDER.indexOf(before[k].part); p.mark.isFixed = p.mark.isSet = true; });
    Object.assign(mark, { part: PART_ORDER.indexOf(part), isMoved: true });
    shape = null;
    setParts();
    clearAnswers();
    recut();
    const isReread = !!(job.key || rest);
    const put = () => slots().forEach((s, k) => { const old = kept.get(pieces[k].mark); if (old?.part === s.part && old.done && !(isReread && old.by)) { answers.set(s.name, { value: old.answer, by: old.by }); doubts.delete(s.name); } });
    put();
    if (rest) await openOwn();
    if (gone) return;
    if (job.key) await openKey(job.key);
    if (gone) return;
    put();
    showSolutions();
    drawControls();
    keepEdits();
    const row = root.querySelectorAll('#questions details')[pieces.findIndex((p) => p.mark === mark)];
    if (row) { row.open = true; row.scrollIntoView({ block: 'center' }); }
  }

  function ownSolutionsOf() {
    if (!isPicture && marks.some((m) => m.isSolution)) try { return drawAll(cutSolutions(pages, sortMarks(marks), parts, false)); } catch (error) { console.warn('Solutions not cut:', error); }
    return new Map();
  }

  function clearAnswers() {
    answers.clear();
    doubts = new Set();
    [written, proofs, crops] = [new Map(), new Map(), new Map()];
    solutions = ownSolutions = ownSolutionsOf();
  }

  function showSum() {
    const sum = PART_ORDER.reduce((n, part) => n + numbers[part].length, 0);
    $('#sum').hidden = sum === pieces.length;
    if (sum !== pieces.length) $('#split').open = true;
    $('#sum').textContent = `Ba phần cộng lại ${sum} câu, đề đang có ${pieces.length} câu.`;
    return sum === pieces.length;
  }

  // Every question of a collection with what stands under it. A key at the end of the file counts for those whose number stands there.
  function findAlone(lines, inside = text) {
    const starts = questionMarks();
    const { places } = planParts(starts, parts);
    const alone = findInEach(linesUnder(pages, marks, inside).map((own, i) => ({ part: PART_ORDER[places[i].part], n: places[i].n, lines: own })));
    const isNamed = starts.every((m) => m.n && m.n === m.place);
    const end = lines.filter((l) => !inside.includes(l));
    if (!isNamed || !end.length) return alone;
    const shared = findAnswers(end, parts, null, true);
    PART_ORDER.forEach((part) => shared[part].forEach((value, i) => { if (value !== null && (alone[part][i] ?? null) === null) { alone[part][i] = value; const name = `${part}-${i + 1}`; if (shared.places.has(name)) alone.places.set(name, shared.places.get(name)); } }));
    return alone;
  }

  // Puts what was read into the answer sheet. Answers that are not in it stay as they are.
  // key: { text, marked, by, rows } from a file or a photo, or { typed } from the paste box. own: read from the exam itself, only the message differs.
  // Returns what was read; isUseful: it held answers, or the code of the paper is still to be chosen.
  function takeAnswers(key, own = false) {
    lastKey = key;
    if (key.typed !== undefined) typedKey = key;
    const result = key.typed !== undefined ? readTyped(key.typed, parts, code, rows) : own && isCollected ? findAlone(key.text) : findAnswers(key.text, parts, code, !own, key.rows || rows);
    const taken = new Set();
    PART_ORDER.forEach((part) => {
      const list = [...result[part]];
      key.marked?.[part]?.forEach((value, i) => { if (value) list[i] ??= value; });
      list.forEach((value, i) => {
        if (value === null || value === undefined) return;
        answers.set(`${part}-${i + 1}`, { value, by: key.by || null });
        taken.add(`${part}-${i + 1}`);
      });
    });
    key.hand?.forEach(({ value }, name) => {
      const [part, n] = name.split('-');
      if (value === null || (result[part][n - 1] ?? null) !== null) return;
      answers.set(name, { value, by: 'hand' });
      if (isAnswered(part, value)) taken.add(name);
    });
    written = new Map([...(key.hand || [])].map(([name, { picture }]) => [name, picture]));
    doubts = result.doubts;
    const pickCode = result.codes.length > 1 && !result.codes.includes(code);
    $('#codes').hidden = result.codes.length < 2;
    form.code.innerHTML = `<option value="">Chọn mã đề</option>${options(result.codes.map((c) => [c, c]), code || '')}`;
    tellAnswers(key, own, pickCode, taken);
    drawControls();
    return { ...result, pickCode, taken, isUseful: pickCode || slots().some((s) => taken.has(s.name)) };
  }

  // Says how many answers were found and which ones need a look. taken: their names.
  function tellAnswers(key, own, pickCode, taken) {
    const list = slots();
    const total = list.filter((s) => taken.has(s.name)).length;
    const guessed = list.filter((s) => taken.has(s.name) && s.by === 'hand').length;
    const missing = list.flatMap((s, i) => (s.done ? [] : [numberOf(i)]));
    const pictured = list.filter((s) => !s.done && proofs.has(s.name)).length;
    const from = key.typed !== undefined ? 'phần bạn dán' : key.by === 'photo' ? 'ảnh' : 'file';
    say('#found', pickCode ? 'Có đáp án của nhiều mã đề. Hãy chọn mã đề của bạn.'
      : !total ? (own && toBook ? 'File này không có sẵn đáp án. Bạn chọn thêm file đáp án, bấm từng câu ở dưới, hoặc cứ lưu câu rồi điền sau.' : own ? 'Đề này không in sẵn đáp án. Bạn chọn file đáp án, dán, hoặc bấm từng câu ở dưới. Lưu đề trước rồi điền sau cũng được.' : `Không thấy đáp án trong ${from}. Bạn thử cách khác hoặc bấm từng câu ở dưới.`)
        : `Đã điền ${total} đáp án từ ${from}.${key.by === 'photo' ? ' Chữ đọc từ ảnh có thể nhầm, bạn dò lại giúp nhé.' : ''}${guessed ? ` Trong đó ${guessed} câu Đúng/Sai và đáp số là app đoán từ chữ viết tay, ảnh chỗ viết nằm ngay cạnh để bạn dò.` : ''}${missing.length ? ` Chưa có đáp án: câu ${missing.join(', ')}.${pictured ? ` ${pictured === missing.length ? 'Ảnh' : `${pictured} câu có ảnh`} đáp án trong file nằm ngay cạnh để bạn nhìn rồi điền.` : ''}` : ''}${doubts.size ? ` Có ${doubts.size} câu cần xem lại vì ghi hai đáp án khác nhau.` : ''}`);
  }

  // Answers printed as pictures are read one by one, and every answer that is missing or not sure gets its picture.
  // read: as takeAnswers returns it. by: where its answers come from. proofOf: see readPaper and proofInside. tell: writes the message again.
  async function settle(read, by, proofOf, tell) {
    if (read.pickCode) return;
    let isReading = false;
    try {
      for (const [name, boxes] of read.gaps) {
        const slot = slots().find((s) => s.name === name);
        if (!slot || slot.done || slot.part === 'truefalse') continue;
        isReading = true;
        const seen = [];
        for (const box of boxes) { const found = await readBox(box, slot.part); if (found) seen.push({ ...found, value: slot.part === 'short' ? cleanNumber(found.value) : found.value }); }
        if (gone) return;
        if (!seen.length || seen.some((s) => s.value !== seen[0].value)) continue;
        answers.set(name, { value: seen[0].value, by: seen.some((s) => s.isTyped) ? by : 'photo' });
        read.taken.add(name);
      }
    } catch (error) { console.warn('Answers in pictures not read:', error); }
    if (isReading) stopReading();
    for (const slot of slots()) {
      if (slot.done && !isUnsure(slot)) continue;
      const boxes = read.places.get(slot.name);
      try {
        const [proof, crop] = [await proofOf(slot.name, boxes), slot.done && boxes ? await proofOf(slot.name, boxes, true) : null];
        if (proof) proofs.set(slot.name, proof);
        if (crop) crops.set(slot.name, crop);
      } catch (error) { console.warn('No picture of the answer:', error); }
      if (gone) return;
    }
    tell();
  }

  // What only a closer look found can be misread, so it is not sure, and what the file itself says counts more.
  function weighSeen(read, all, own) {
    if (all.by !== 'file' || !all.text.some((l) => l.isSeen || l.own)) return;
    const lines = all.text.map(withoutSeen);
    const sure = own && isCollected ? findAlone(lines, lines.slice(0, text.length)) : findAnswers(lines, parts, code, !own, all.rows || rows);
    slots().forEach(({ name, part }) => {
      const n = Number(name.split('-')[1]);
      const told = sure[part][n - 1] ?? all.marked?.[part]?.[n - 1] ?? null;
      if (told !== null && isAnswered(part, told)) {
        answers.set(name, { value: told, by: 'file' });
        read.taken.add(name);
        if (!sure.doubts.has(name)) doubts.delete(name);
      } else if (read.taken.has(name) && answers.get(name).by === 'file') answers.get(name).by = 'photo';
    });
    tellAnswers(all, own, read.pickCode, read.taken);
  }
  const countRead = ({ taken, pickCode }) => (pickCode ? null : slots().filter((s) => taken.has(s.name)).length);

  // The answers that stand in the exam file itself: marked, under each question, or in a key at the end. Gives how many were read, or null when the user has to choose the code of the paper first.
  async function openOwn(status = '#found', label = '') {
    const by = isPicture ? 'photo' : 'file';
    let key = null;
    if (rest) {
      try { key = await readKeyFile(rest.files, parts, (n, total, isLater) => say(status, `${label}${isLater ? 'Đang cắt ảnh lời giải' : `Đang đọc đáp án trong ${by === 'photo' ? 'ảnh' : 'file'}`}, trang ${n}/${total}…`), marks.length ? { pages, marks, rows } : null, null, rest, job.key ? null : job.keySeen); } catch (error) { console.error(error); }
      if (gone) { key?.close(); return 0; }
      if (key && !job.key) job.keyPages = key.numbers;
    }
    const all = { text: [...text, ...(key ? key.text : rest?.lines || [])], marked: ownMarks || key?.marked, hand: key?.hand, by };
    const read = takeAnswers(all, true);
    weighSeen(read, all, true);
    if (key?.solutions.size) solutions = key.solutions;
    await settle(read, by, key ? key.proofOf : proofInside(pages, marks, parts), () => tellAnswers(all, true, read.pickCode, read.taken));
    key?.close();
    if (gone) return 0;
    showSolutions();
    drawControls();
    return countRead(read);
  }

  function say(where, message) { $(where).hidden = !message; $(where).textContent = message; }

  const refuseOldWord = (kinds) => { if (kinds.includes('old-word')) throw Object.assign(new Error('Old Word file'), { name: 'OldWord' }); };

  function showKeyPhotos(files) {
    keyPhotos.forEach((url) => URL.revokeObjectURL(url));
    keyPhotos = files.map((f) => URL.createObjectURL(f));
    $('#keyphotos').hidden = !files.length;
    $('#keyphotos-list').innerHTML = keyPhotos.map((url) => figure(url, 'Ảnh đáp án')).join('');
  }

  // The paper of a saved exam, or null when its file is not here any more.
  async function paperOfSaved() {
    const from = await originalOf(saved.id);
    try { return from && !from.isPicked && await paperAgain(from, saved); } catch (error) { console.warn('Exam not opened again:', error); return null; }
  }

  // files: one document, or photos that are already cropped. Gives what openOwn gives.
  async function openKey(files, status = '#found') {
    const isPhoto = await kindOf(files[0]) === 'photo';
    if (isPhoto) showKeyPhotos(files);
    const mine = ofKey();
    let paper = null;
    const sheet = saved ? { rows, open: async () => { paper = await paperOfSaved(); return paper; } } : pages.length && marks.length ? { pages, marks, rows } : null;
    let key;
    try { key = await readKeyFile(isPhoto ? files : files[0], parts, (n, total, isLater) => say(status, `Đang ${isLater ? 'cắt ảnh lời giải' : 'đọc đáp án'}, trang ${n}/${total}…`), sheet, code?.startsWith('#') ? Number(code.slice(1)) : mine.number || null, null, mine.keySeen); } finally { if (paper) freePages(paper.pages); }
    if (gone) { key.close(); return 0; }
    if (saved) rows ||= key.rows;
    mine.keyPages = key.numbers;
    const all = { ...key, by: key.isPicture ? 'photo' : 'file' };
    const read = takeAnswers(all);
    weighSeen(read, all, false);
    solutions = key.solutions.size ? key.solutions : ownSolutions;
    await settle(read, all.by, key.proofOf, () => tellAnswers(all, false, read.pickCode, read.taken));
    key.close();
    if (gone) return 0;
    if (!key.text.length) say('#found', key.blind && !navigator.onLine ? 'Lần đầu đọc chữ trong ảnh cần có mạng. Bạn nhìn ảnh rồi bấm đáp án ở dưới.' : 'App không đọc được chữ trong ảnh này. Bạn nhìn ảnh rồi bấm đáp án ở dưới.');
    showSolutions();
    drawControls();
    return countRead(read);
  }

  // The files of the answers on screen: those the user chose, or the exam itself when they stand at its end. null: there are none.
  const filesOfKey = () => ofKey().key || (rest && [rest.files].flat());

  // Reads the answers once more: their pages are looked at more closely, and the exam is laid over them as it is cut now. What the user answered stays, and what the file itself says in print.
  // Gives { added, changed, pictured, error }, how many answers are new or different and how many questions got another picture of theirs, or null when the user went on to something else.
  async function lookAtKey() {
    const mine = ofKey();
    const here = round;
    const isHere = () => !gone && round === here;
    const files = filesOfKey();
    const stand = () => slots().map((s, i) => ({ ...s, value: JSON.stringify(s.answer), picture: s.done ? null : keyPictureOf(s, i) }));
    const before = stand();
    const old = { answers: new Map(answers), doubts: new Set(doubts), written, proofs, crops, solutions, seen: mine.keySeen, said: $('#found').textContent };
    const left = mine.keyPages?.filter((n) => !mine.keySeen?.has(n));
    if (left?.length > 6 && before.every((s) => s.done && !isUnsure(s)) && !(await ask(`Đề này đã đủ đáp án. Soi kỹ lại ${left.length} trang đáp án có thể mất vài phút.`, 'Soi kỹ'))) return null;
    let error = null;
    if (!left || left.length) {
      try {
        const more = await lookCloser(await kindOf(files[0]) === 'photo' ? files : files[0], left || null, (n, total) => say('#found', `Đang soi kỹ ${total} trang đáp án, xong ${n}/${total}…`), isHere, true);
        mine.keySeen = new Map([...(mine.keySeen || []), ...more]);
      } catch (e) { console.warn('No closer look at the answers:', e); error = e; }
      if (!isHere()) return null;
    }
    [proofs, crops] = [new Map(), new Map()];
    const count = await (mine.key ? openKey(mine.key) : openOwn());
    if (!isHere() || count === null) return null;
    if (count < before.filter((s) => s.done && s.by).length) {
      // The first reading was better.
      answers.clear();
      old.answers.forEach((a, name) => answers.set(name, a));
      ({ doubts, written, proofs, crops, solutions } = old);
      mine.keySeen = old.seen;
      say('#found', old.said);
    } else {
      before.filter((s) => s.done && (!s.by || (!saved && s.by === 'file' && !old.doubts.has(s.name)))).forEach((s) => { answers.set(s.name, old.answers.get(s.name)); doubts.delete(s.name); });
    }
    showSolutions();
    drawControls();
    const now = new Map(stand().map((s) => [s.name, s]));
    const both = before.flatMap((s) => (now.has(s.name) ? [[s, now.get(s.name)]] : []));
    return {
      added: both.filter(([a, b]) => !a.done && b.done).length,
      changed: both.filter(([a, b]) => a.done && b.done && a.value !== b.value).length,
      pictured: both.filter(([a, b]) => b.picture && a.picture !== b.picture).length,
      error,
    };
  }

  function tellKeyLook({ added, changed, pictured, error }) {
    const news = [added && `đọc thêm được ${added} đáp án`, changed && `sửa lại ${changed} đáp án`, pictured && `thay ảnh đáp án của ${pictured} câu`].filter(Boolean);
    if (news.length) return toast(`Quét lại xong: ${news.join(', ')}.`);
    if (error) return toast(whyNot(error, 'App chưa soi kỹ được đáp án. Bạn thử lại nhé.'), true);
    const open = slots().filter((s) => !s.done).length;
    return toast(open ? `Đã quét lại, vẫn còn ${open} câu chưa đọc được đáp án.` : 'Đã quét lại, kết quả vẫn như trước.');
  }

  // Choices made by hand stay with the question that starts at the same mark, and its picture as long as it ends at the same place.
  const isSameCut = (a, b) => a.strips.length === b.strips.length && a.strips.every((s, i) => s.canvas === b.strips[i].canvas && s.from === b.strips[i].from && s.to === b.strips[i].to);
  function recut() {
    unshaped = null;
    if (shape && !wholeOf(shape) && PART_ORDER.reduce((n, p) => n + shape[p], 0) !== questionMarks().length) shape = null;
    setParts();
    const chosen = new Map(pieces.map((p) => [p.mark, p]));
    const starts = questionMarks();
    const { places } = planParts(starts, parts);
    pieces = cutQuestions(pages, marks).map((p, i) => {
      const old = chosen.get(starts[i]);
      return { ...p, mark: starts[i], topic: old?.byHand ? old.topic : guessTopic(subject, p.words), byHand: old?.byHand, hand: old?.hand || null, guess: null, isOff: old?.isOff, ...(old?.ownImage && isSameCut(old, p) && { image: old.image, ownImage: true }) };
    });
    // An exam in the app always goes choice, true/false, short, whatever the order on paper.
    const partOf = new Map(starts.map((m, i) => [m, places[i].part]));
    pieces.sort((a, b) => partOf.get(a.mark) - partOf.get(b.mark));
    const gaps = planRows();
    const lost = isCollected && !toBook ? lostNumbers(starts) : [];
    const want = isCollected || starts.some((m) => m.isSet) ? pieces.length + lost.length : PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
    // A question that does not look like its part: options in a short question, none in multiple choice.
    const odd = isPicture || isCollected ? [] : slots().flatMap((s, i) => { const kind = partByWords(pieces[i]?.words || ''); return kind && kind !== s.part && !pieces[i].mark.isSet && (kind === 'choice' || s.part === 'choice') ? [i + 1] : []; });
    slots().forEach((s, i) => { if (pieces[i]) pieces[i].isShort = !isPicture && !pieces[i].ownImage && isCutShort(s.part, pieces[i].words, pieces[i].last); });
    check = { want, gaps, lost, odd };
    tellCount();
    drawQuestions();
  }

  // Says how many questions there are and what may be wrong with them.
  function tellCount() {
    const { want, gaps, lost, odd } = check;
    const short = pieces.flatMap((p, i) => (p.isShort ? [i + 1] : []));
    neat = pieces.length === want && !gaps.length && !odd.length && !short.length;
    faults = toBook ? 0 : Math.max(Math.abs(want - pieces.length), gaps.length + lost.length) + odd.length + short.length;
    const list = PART_ORDER.filter((part) => numbers[part].length).map((part) => `${numbers[part].length} ${PARTS[part]}`).join(', ');
    const more = job && pages.some((p) => !job.looked?.has(p.page)) ? `Bấm ${$('#look').textContent.trim()}, hoặc mở` : 'Mở';
    if (toBook) { neat = pieces.length > 0; $('#count').textContent = `Đang có ${pieces.length} câu${list ? `: ${list}` : ''}. Tách chưa đúng thì mở phần dưới để sửa.`; }
    else $('#count').textContent = `Đang có ${pieces.length} câu${list ? `: ${list}` : ''}.${pieces.length === want ? '' : ` Đề này đủ thì có ${want} câu.`}${gaps.length || lost.length ? ` Có thể sót: ${[...gaps.map((g) => `câu ${g.n} phần ${PARTS[g.part]}`), ...lost.map((n) => `câu ${n}`)].join(', ')}. ${more} phần sửa chỗ tách rồi bấm vào chỗ đó trên trang để thêm vạch.` : ''}${odd.length ? ` Câu ${odd.join(', ')} nhìn không giống dạng của phần đó, nếu sai bạn bấm vào tên câu rồi chọn lại ô Dạng câu.` : ''}${short.length ? ` Câu ${short.join(', ')} có thể bị cắt thiếu. Bạn bấm vào tên câu để xem ảnh, thiếu thì bấm Cắt lại ảnh.` : ''}`;
  }

  function drawMarks() {
    let n = 0;
    const labels = new Map(sortMarks(marks).map((m) => { n += Number(m.kind === 'question'); return [m, m.kind === 'question' ? `Câu ${(toBook && m.n) || n}` : 'Hết câu']; }));
    root.querySelectorAll('.sheet-page').forEach((box, p) => {
      box.querySelectorAll('.cut').forEach((el) => el.remove());
      marks.filter((m) => m.page === p).forEach((m) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `cut ${m.kind}`;
        el.style.top = `${(m.y / pages[p].canvas.height) * 100}%`;
        el.innerHTML = `<span>${labels.get(m)} ✕</span>`;
        el.setAttribute('aria-label', `Xóa vạch ${labels.get(m)}`);
        el.addEventListener('click', (e) => { e.stopPropagation(); marks = marks.filter((x) => x !== m); isRecut = true; drawMarks(); recut(); });
        box.append(el);
      });
    });
  }

  function showPages() {
    $('#pages').replaceChildren(...pages.map((page, p) => {
      const box = document.createElement('div');
      box.className = 'sheet-page';
      box.append(page.canvas);
      box.addEventListener('click', (e) => {
        const area = box.getBoundingClientRect();
        marks.push({ page: p, y: Math.round(((e.clientY - area.top) / area.height) * page.canvas.height), kind: 'question' });
        isRecut = true;
        drawMarks();
        recut();
      });
      return box;
    }));
    drawMarks();
    recut();
    $('#sheets').open = !neat;
  }

  function closeJob() {
    freePages(pages);
    [pages, marks, pieces, text] = [[], [], [], []];
    $('#pages')?.replaceChildren();
    $('#questions').innerHTML = '';
  }

  // Reads one exam and its key into the form.
  async function openJob(next, label = '', counts = null) {
    closeJob();
    job = next;
    subject = job.subject || asked;
    const isPhoto = job.files[0].type.startsWith('image/') || await kindOf(job.files[0]) === 'photo';
    const readAs = (id) => readPaper(isPhoto ? job.files : job.files[0], SUBJECTS[id].parts, (n, total) => say(form.hidden ? telling : '#count', `${label}${isPhoto ? 'Đang đọc chữ trong ảnh' : 'Đang đọc trang'} ${n}/${total}…`), { ...job.range, seen: job.seen });
    let read = await readAs(subject);
    // Photos and scans show their words only now.
    const isFew = toBook && read.marks.length < 16;
    // The words of a few questions only tell the main subjects apart, so a school subject the user is in stays.
    const told = job.subject || (isFew && isSchool(asked)) ? null : guessSubject(read.text.map((l) => l.text), isFew ? 1 : undefined);
    if (told) {
      const isOther = SUBJECTS[told].parts.choice.count !== SUBJECTS[subject].parts.choice.count;
      job.subject = subject = told;
      if (isOther && !isPhoto && !gone) { freePages(read.pages); read = await readAs(subject); }
    }
    if (gone) { freePages(read.pages); return; }
    form.subject.innerHTML = options(subjectEntries(subject), subject);
    say('#subject-note', job.subject ? '' : `App chưa rõ đề này môn gì nên tạm xếp vào ${SUBJECTS[subject].name}. Bạn xem lại ô Môn nhé.`);
    ({ pages, marks, printed, isPicture } = read);
    // Without a number to see, every page is taken as one question, and in a Word file every screenshot.
    const isUnmarked = !!toBook && !marks.some((m) => m.kind === 'question');
    if (isUnmarked) marks = pages.flatMap(({ tops }, page) => (tops?.length > 1 ? tops : [0]).map((y) => ({ page, y, kind: 'question' })));
    // A few questions with the solution under each: what stands under the last one is no key of its own.
    if (toBook && read.rest && !read.rest.hasNumbers && read.text.some(read.rest.isRest)) read.rest = null;
    text = read.text.filter((l) => !read.rest?.isRest(l));
    rest = read.rest && { ...read.rest, lines: read.text.filter(read.rest.isRest), files: isPhoto ? job.files : job.files[0] };
    shape = counts;
    if (job.kinds?.length === questionMarks().length) questionMarks().forEach((m, i) => { const [part, isMoved] = job.kinds[i]; Object.assign(m, { heading: m.part, part, isMoved, isFixed: true, isSet: true }); });
    setParts();
    typedKey = null;
    clearAnswers();
    code = paperCode(text);
    showKeyPhotos([]);
    form.title.value = job.title || '';
    const marked = takeMarkedOptions(pages, sortMarks(marks), parts, read.isPicture);
    ownMarked = [...marked.choice, ...marked.truefalse].some(Boolean);
    ownMarks = ownMarked ? marked : null;
    isRecut = false;
    $('#look span').textContent = isPhoto ? 'Quét lại ảnh' : 'Quét lại file';
    showPages();
    await openOwn(form.hidden ? telling : '#found', label);
    if (gone) return;
    $('#more').hidden = !isPhoto;
    say('#reading', '');
    job.note = read.unread ? `Có ${read.unread} hình trong file Word app chưa đọc được, chỗ đó có khung ghi chú. Nếu cần hình đó, hãy lưu file thành PDF rồi chọn lại.`
      : isUnmarked && pieces.length > 1 ? `App không thấy chữ "Câu 1", "Câu 2" trong file nên tạm coi mỗi ${pages.some((p) => p.tops?.length > 1) ? 'ảnh' : 'trang'} là một câu.`
        : read.blind && !marks.length ? 'App chưa đọc được chữ trong ảnh (lần đầu cần có mạng). Bạn bấm vào trang để đánh dấu chỗ bắt đầu từng câu.'
        : !marks.length ? 'App không tự tách được đề này. Hãy bấm vào trang để đánh dấu chỗ bắt đầu từng câu.' : read.cutShort ? 'Đề dài quá 24 trang nên app chỉ đọc phần đầu.' : '';
    if (job.note) $('#count').textContent += ` ${job.note}`;
  }

  // How good the split on screen is, to compare it with another reading.
  const standing = () => {
    const list = slots().filter((s) => s.done);
    return { count: pieces.length, done: list.length, faults, score: pieces.length - faults * 2 + (0.9 * list.filter((s) => s.by).length) / Math.max(1, pieces.length) };
  };

  // The pages where something seems to be missing. When nothing does, or they had their closer look already, all others.
  function doubtful() {
    const starts = questionMarks();
    const list = slots();
    const open = job.key ? 0 : list.filter((s) => !s.done).length;
    const found = new Set();
    const add = (a, b) => { for (let p = a; p <= b; p++) found.add(pages[p].page); };
    starts.forEach((m, i) => {
      const next = starts[i + 1];
      if (!i && m.n > 1) add(0, m.page);
      if (next && next.n !== m.n + 1 && next.n !== 1) add(m.page, next.page);
      const at = pieces.findIndex((p) => p.mark === m);
      if (open < list.length / 2 && !list[at]?.done) add(m.page, next ? next.page : pages.length - 1);
    });
    const left = pages.map((p) => p.page).filter((n) => !job.looked?.has(n));
    const first = left.filter((n) => found.has(n));
    return first.length ? first : left;
  }

  // What the user set by hand, by the place of each question on the paper.
  function handWork() {
    const list = slots();
    return { title: form.title.value, shape, questions: pieces.map((p, i) => ({
      page: pages[p.mark.page].page, y: p.mark.y, part: list[i]?.part, topic: p.byHand ? p.topic : null, level: p.hand, isOff: p.isOff, isMoved: p.mark.isMoved, image: p.ownImage ? p.image : null,
      answer: list[i] && !list[i].by && [list[i].answer].flat().some((v) => v !== null && v !== '') ? list[i].answer : null,
    })) };
  }

  // Puts it back after another reading. A question that starts elsewhere now has nothing to get back.
  async function putBack({ title, questions }) {
    form.title.value = title;
    const placeOf = ({ page, y }) => pieces.findIndex((p) => pages[p.mark.page].page === page && Math.abs(p.mark.y - y) < 30);
    for (const q of questions) if (q.isMoved && placeOf(q) >= 0 && slots()[placeOf(q)].part !== q.part) await setKind(placeOf(q), q.part);
    for (const q of questions) {
      const at = placeOf(q);
      const slot = slots()[at];
      if (!slot) continue;
      Object.assign(pieces[at], { isOff: q.isOff, hand: q.level }, q.topic && { topic: q.topic, byHand: true }, q.image && { image: q.image, ownImage: true, isShort: false });
      if (q.answer !== null && slot.part === q.part) { answers.set(slot.name, { value: q.answer, by: null }); doubts.delete(slot.name); }
    }
    tellCount();
    drawQuestions();
    showSolutions();
  }

  // A file is only worth a long look when the first pages show the number of a question.
  const FIRST_PAGES = 3;
  const hasQuestions = (lists) => findHeads(lists).heads.some((h) => h.size);
  const showsQuestions = (seen) => hasQuestions([...seen].sort((a, b) => a[0] - b[0]).map(([, p]) => p.lines));
  const isPromising = (seen) => seen.size < FIRST_PAGES || showsQuestions(seen);
  const tellCloser = (where) => (n, total) => say(where, `Đang soi kỹ ${total} trang, xong ${n}/${total}…`);

  // What closer looks found, kept for when the app is closed.
  const nameOf = (j) => `${j.files[0].name} ${j.range.from || 1}`;
  const keepSeen = (list) => addUnfinished({ seen: list.filter((j) => j.seen).map((j) => ({ of: nameOf(j), pages: [...j.seen] })) });

  // Reads the exam on screen once more. Pages where something may be missing are also read as pictures, so a number that is only drawn is found. The better of both readings stays.
  // isAuto: the app does it by itself. Returns { before, after, error }, or null when the user went on to something else.
  async function lookAgain(isAuto = false) {
    const mine = job;
    const here = round;
    const isHere = () => !gone && round === here;
    let hand = handWork();
    const open = async () => {
      await openJob(mine, '', hand.shape);
      if (isHere() && mine.key) await openKey(mine.key, form.hidden ? telling : '#found');
      return isHere();
    };
    if (isRecut) { if (!(await open())) return null; await putBack(hand); }
    const before = standing();
    const old = mine.seen;
    let numbers = doubtful();
    let error = null;
    // Nothing seems to be missing, so a long look is up to the user.
    if (!isAuto && numbers.length > 6 && before.count && !before.faults && (!before.done || before.done === before.count) && !(await ask(`App thấy đề này đã đủ ${before.count} câu. Soi kỹ lại ${numbers.length} trang có thể mất vài phút.`, 'Soi kỹ'))) numbers = [];
    if (numbers.length) {
      try {
        const isPhoto = mine.files[0].type.startsWith('image/') || await kindOf(mine.files[0]) === 'photo';
        const more = await lookCloser(isPhoto ? mine.files : mine.files[0], numbers, tellCloser(form.hidden ? telling : '#count'), (seen) => isHere() && (!isAuto || isPromising(seen)));
        if (!isHere()) return null;
        mine.seen = new Map([...(old || []), ...more]);
        mine.looked = new Set([...(mine.looked || []), ...more.keys()]);
      } catch (e) { console.warn('No closer look:', e); error = e; }
    }
    if (!isHere()) return null;
    hand = handWork();         // the user may have gone on meanwhile
    if (!(await open())) return null;
    if (mine.seen !== old && standing().score < before.score) { mine.seen = old; if (!(await open())) return null; }
    await putBack(hand);
    if (!isHere()) return null;
    if (mine.seen !== old) keepSeen(jobs);
    keepEdits();
    return { before, after: standing(), error };
  }

  // last: how many questions there were the last time the user saw it.
  function tellLook({ before, after, error }, last = before.count) {
    if (after.count !== last) return toast(`Quét lại xong: ${after.count} câu, lần trước ${last} câu.`);
    if (after.done > before.done) return toast(`Quét lại xong: đọc thêm được ${after.done - before.done} đáp án.`);
    if (after.faults < before.faults) return toast('Quét lại xong, app đã sửa lại chỗ chưa đúng.');
    if (error) return toast(whyNot(error, 'App chưa soi kỹ được các trang. Bạn thử lại nhé.'), true);
    return toast(!after.faults && after.count ? `Đã quét lại, kết quả vẫn như trước: ${after.count} câu.` : 'Đã quét lại nhưng chưa tìm thêm được câu nào. Bạn mở phần Xem và sửa chỗ tách, bấm vào trang để thêm vạch.', !after.count);
  }

  // More pages of an exam on photos. Marks and answers stay.
  async function addPhotos(files) {
    const last = sortMarks(marks).filter((m) => m.kind === 'question');
    const official = SUBJECTS[subject].parts;
    const read = await readPaper(files, Object.fromEntries(PART_ORDER.map((p, i) => [p, { ...official[p], count: printed[i] ?? official[p].count }])), (n, total) => say('#count', `Đang đọc chữ trong ảnh ${n}/${total}…`), { after: { part: last.at(-1)?.heading ?? last.at(-1)?.part, found: last.length, n: last.at(-1)?.n } });
    const first = pages.length;
    [...read.pages, ...read.text].forEach((x) => { x.page += first; });
    pages.push(...read.pages);
    marks.push(...read.marks.map((m) => ({ ...m, page: m.page + first })));
    Object.assign(printed, read.printed);
    setParts();
    text.push(...read.text.filter((l) => !read.rest?.isRest(l)));
    if (read.rest) rest = { ...read.rest, lines: read.text.filter(read.rest.isRest), files };
    job.files.push(...files);
    showPages();
    if (read.text.length) await openOwn();
    root.querySelectorAll('.sheet-page')[first]?.scrollIntoView({ block: 'start' });
  }

  // Where each question begins on the paper, so that it can be cut again later: see originals.js.
  const placesOf = () => Object.fromEntries(pieces.map((p, i) => [String(i + 1), { page: pages[p.mark.page].page, y: Math.round(p.mark.y) }]));

  async function keepFiles(id, one) {
    if (one.files) await keepOriginal(id, one.files, one);
    if (one.key) await keepKey(id, one.key, { seen: one.keySeen, number: one.number, pages: one.keyPages });
  }

  const makePack = () => ({
    format: PACK_FORMAT, id: saved?.id || job?.id || `de-${db.newId()}`, subject, title: form.title.value.trim(), source: saved?.source || '', ...(saved?.rev && { rev: saved.rev }),
    questions: buildQuestions(slots()).map((q, i) => ({ ...q, image: imageOf(pieces[i]) })),
  });

  // Gives the saved exam, or null after saying why it could not be saved.
  async function savePack(raw) {
    const { pack, errors } = checkPack(raw);
    if (!pack) { toast(errors.slice(0, 3).join('. '), true); return null; }
    // The mistake book keeps its own copy of each question, so it gets the corrected answers too.
    const fresh = new Map(pack.questions.map((q) => [`${pack.id}/${q.id}`, q]));
    const allCards = saved ? await db.all('cards') : [];
    const cards = allCards.filter((c) => fresh.has(c.id)).map((c) => ({ ...c, question: fresh.get(c.id), topic: fresh.get(c.id).topic, part: fresh.get(c.id).part, updatedAt: Date.now() }));
    const work = saved && pack.subject !== saved.subject ? moveWork(pack, saved.subject, { attempts: await db.all('attempts'), cards: allCards }) : null;
    try {
      await db.commit({ put: { packs: [{ ...pack, addedAt: saved?.addedAt || Date.now(), updatedAt: Date.now() }], cards: work?.cards || cards, attempts: work?.attempts || [] } });
      if (saved) for (const q of pack.questions) if (overrides[keyOf(pack.id, q.id)]) await setLevel(keyOf(pack.id, q.id), null);     // now part of the paper itself
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return null; }
    return pack;
  }

  // The ticked questions as cards for the mistake book.
  function makeCards() {
    const list = slots();
    const title = form.title.value.trim();
    return buildQuestions(list).flatMap((q, i) => {
      const image = pieces[i].isOff ? null : imageOf(pieces[i]);
      return image ? [cardFrom({ ...q, image }, { subject, day: localDate(), from: [(pieces[i].mark.n || pieces.length > 1) && `${PARTS[q.part]} câu ${pieces[i].mark.n || numbers[q.part][list[i].place]}`, title].filter(Boolean).join(', ') })] : [];
    });
  }

  // Gives how many questions are new in the book, or null when they could not be saved.
  async function saveCards(list) {
    try {
      const here = new Set((await db.all('cards')).map((c) => c.image));
      const cards = list.filter((c) => !here.has(c.image));
      if (cards.length) await db.commit({ put: { cards } });
      return cards.length;
    } catch (error) { console.error(error); toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return null; }
  }
  const tellSaved = (count, all) => toast(count ? `Đã thêm ${count} câu vào sổ lỗi sai, ngày mai bắt đầu ôn.${all > count ? ` ${all - count} câu đã có sẵn trong sổ.` : ''}` : 'Các câu này đã có sẵn trong sổ lỗi sai.');

  const showForm = (on) => { form.hidden = !on; $('#choose').hidden = on || jobs.length > 1; $('#batch').hidden = on || jobs.length < 2; scrollTo(0, 0); };

  function drawBatch() {
    const ready = jobs.filter((j) => j.raw && !j.saved && !j.skip);
    $('#batch-title').textContent = `Đã đọc ${jobs.length} ${toBook ? 'file' : 'đề'}`;
    $('#batch-list').innerHTML = jobs.map((j, i) => {
      const { open, count } = j;
      const state = j.error || [`${SUBJECTS[j.raw.subject].name}, ${count} câu`, !open ? 'đủ đáp án' : open === count ? 'chưa có đáp án' : `thiếu ${open} đáp án`, ...(j.unsure ? [`${j.unsure} đáp án nên dò lại`] : [])].join(', ');
      const warn = j.saved ? 'Đã lưu.' : j.raw && !j.subject ? `Chưa rõ môn, đang tạm xếp vào ${SUBJECTS[j.raw.subject].name}. Bấm Xem lại để chọn môn.` : j.known ? `Đã có đề cùng tên trong app${j.skip ? ', sẽ không lưu.' : '.'}` : j.raw && !j.neat ? 'Nên xem lại chỗ tách câu.' : j.skip ? 'Sẽ không lưu.' : '';
      return `<li${j.skip || j.saved ? ' class="off"' : ''}><div><h3>${esc(j.title)}</h3><p data-state="${i}">${esc(state)}</p>${warn ? `<p class="warn">${warn}</p>` : ''}</div>
        ${j.saved ? '' : `<div class="row">${j.raw ? `<button type="button" class="btn quiet small" data-open="${i}">${toBook ? 'Chọn từng câu' : 'Xem lại'}</button>` : ''}<button type="button" class="btn quiet small" data-look="${i}">Quét lại</button>${j.raw ? `<button type="button" class="btn text small" data-skip="${i}">${j.skip ? 'Vẫn lưu' : toBook ? 'Bỏ file này' : 'Bỏ đề này'}</button>` : ''}</div>`}</li>`;
    }).join('');
    $('#batch-save').textContent = !ready.length ? 'Xong' : toBook ? `Lưu ${ready.reduce((n, j) => n + j.count, 0)} câu` : `Lưu ${ready.length} đề`;
    $('#batch-drop').hidden = !ready.length;
  }

  // Whether a file holds answers, so it is no exam.
  async function holdsAnswers(file) {
    const found = findAnswers((await readTextPages(file)).flat(), SUBJECTS[asked].parts, null, true);
    return PART_ORDER.some((part) => found[part].filter((v) => v !== null && v !== undefined).length > 2);
  }

  function summary() {
    job.raw = toBook ? { subject, cards: makeCards() } : makePack();
    const list = job.raw.cards || job.raw.questions;
    Object.assign(job, { neat, places: placesOf(), id: job.raw.id, count: list.length, open: list.filter((x) => (toBook ? isWaiting(x) : x.unsolved)).length, unsure: slots().filter((s) => s.done && isUnsure(s)).length });
  }

  const NO_SPLIT = 'App không tự tách được đề này. Hãy chọn riêng file này để tự đánh dấu.';

  // Reads one exam of the list again.
  async function lookInList(i) {
    const one = jobs[i];
    const last = one.count || 0;
    const others = root.querySelectorAll('#batch button');
    others.forEach((b) => { b.disabled = true; });
    telling = `[data-state="${i}"]`;
    let found = null;
    try {
      say(telling, 'Đang mở file…');
      await openJob(one);
      if (!gone && one.key) await openKey(one.key, telling);
      if (!gone) found = await lookAgain();
      if (gone) return;
      one.error = pieces.length ? null : NO_SPLIT;
      if (pieces.length) summary();
    } finally {
      telling = '#reading';
      others.forEach((b) => { b.disabled = false; });
      if (!gone) { closeJob(); drawBatch(); }
    }
    if (found) tellLook(found, last);
  }

  // Files that look like a key only because the numbers of their questions are drawn go from spare to list. Gives the names of those that hold neither questions nor answers.
  async function findHidden(spare, list, kept) {
    const empty = [];
    for (const file of [...spare]) {
      if (gone) break;
      if (isKeyName(file.name) || await holdsAnswers(file)) continue;
      const one = { files: [file], number: null, key: null, subject: null, title: titleOf(file.name), range: {} };
      if (!hasQuestions(await readTextPages(file))) {
        const pagesOf = kept.find((k) => k.of === nameOf(one))?.pages;
        try { one.seen = pagesOf ? new Map(pagesOf) : await lookCloser(file, null, tellCloser('#reading'), (seen) => !gone && isPromising(seen)); } catch (error) { console.warn('No closer look:', error); continue; }
        if (!showsQuestions(one.seen)) { empty.push(file.name); continue; }
        one.looked = new Set(one.seen.keys());
      }
      spare.splice(spare.indexOf(file), 1);
      list.push(one);
    }
    return empty;
  }

  // Everything picked in one go: exams, keys, photos, exam files of the app.
  // again: the round before the app was closed, see unfinished.js.
  async function takeFiles(files, again = null) {
    if (!(files.length || again)) return;
    if (busy) { toast(`App đang đọc file khác, bạn chờ một chút nhé.${$('#start-over').hidden ? '' : ' Không cần file đó nữa thì bấm Bỏ file này.'}`, true); return; }
    busy = true;
    let single = null;        // the only question of a file for the mistake book
    const release = keepGoing();
    say('#reading', 'Đang mở file…');
    try {
      const kinds = await Promise.all(files.map(async (f) => (/\.(json|txt)$/i.test(f.name) || f.type === 'application/json' ? 'app' : kindOf(f))));
      const of = (...names) => files.filter((_, i) => names.includes(kinds[i]));
      if (of('app').length) {
        const results = [];
        for (const file of of('app')) results.push(await importFile(file));
        toast(sumUp(results), results.some((r) => !r.ok));
        if (of('app').length === files.length) { if (results.every((r) => r.ok)) leaveTo(root, '#/luyen'); return; }
      }
      refuseOldWord(of('old-word').length && !of('pdf', 'word').length ? kinds : []);
      let photos = again?.photos || [];
      if (of('photo').length) {
        try { photos = await cropPhotos(of('photo')); } catch (error) { console.error(error); toast(BAD_PHOTO, true); return; }
        if (!photos) return;
      }
      if (!again) await startUnfinished(of('pdf', 'word'), photos);
      const { jobs: found, spare } = of('pdf', 'word').length ? await sortFiles(of('pdf', 'word'), (i, count, n, total) => say('#reading', `Đang xem file ${i}/${count}, trang ${n}/${total}…`)) : { jobs: [], spare: [] };
      const list = found.map((j) => ({ ...j, files: [j.file], key: j.key && [j.key] }));
      // A few questions without numbers look like a key.
      if (toBook && !list.length) list.push(...spare.splice(0).map((file) => ({ files: [file], number: null, key: null, subject: null, title: titleOf(file.name), range: {} })));
      if (toBook) list.forEach((j) => { j.range = { ...j.range, count: j.range.count || MOST }; });
      if (photos.length && list.length === 1 && !list[0].key) list[0].key = photos;     // one exam as a file, its key on photos
      else if (photos.length) list.push({ files: photos, key: null, subject: null, title: '', range: {} });
      const empty = await findHidden(spare, list, again?.seen || []);
      if (gone) return;
      if (!list.length) { clearUnfinished(); toast(spare.length > empty.length ? 'Đây là file đáp án. Hãy chọn kèm file đề, hoặc mở đề đã lưu rồi đưa đáp án vào.' : empty.length === 1 ? 'Không thấy câu hỏi nào trong file này. App tìm câu theo số ở đầu câu, như "Câu 1" hoặc "1."' : 'Không thấy đề nào trong các file này.', true); return; }
      again?.seen.forEach(({ of: name, pages: found }) => { const one = list.find((j) => nameOf(j) === name); if (one) one.seen ||= new Map(found); });
      jobs = list;
      if (list.some((j) => j.seen)) keepSeen(list);
      if (list.length === 1) {
        if (again?.edits) Object.assign(list[0], { subject: again.edits.subject, kinds: again.edits.kinds });
        const counts = again?.edits?.shape || null;
        if (again?.key.length) list[0].key = again.key;
        await openJob(list[0], '', counts);
        if (gone) return;
        if (!pieces.length) await lookAgain(true);
        if (gone) return;
        if (toBook && pieces.length === 1) {
          if (list[0].key) await openKey(list[0].key, '#reading');
          if (!gone) single = makeCards()[0];
          return;
        }
        showForm(true);
        if (again?.edits) form.title.value = again.edits.title;
        say('#reading', '');
        // A scanned key takes a while, so the exam is already on screen.
        if (list[0].key) try { await openKey(list[0].key); } catch (error) { console.error(error); say('#found', whyNot(error, 'Không đọc được file đáp án. Bạn thử file khác, dán, hoặc bấm từng câu ở dưới.')); }
        if (gone) return;
        if (again?.edits) { again.edits.answers.forEach(([name, answer]) => { answers.set(name, answer); doubts.delete(name); }); drawControls(); }
      } else {
        const titles = new Set((await db.all('packs')).map((p) => p.title));
        for (const [i, one] of list.entries()) {
          try {
            await openJob(one, `Đề ${i + 1}/${list.length}: `);
            if (!gone && !pieces.length) await lookAgain(true);
            if (!gone && one.key) await openKey(one.key, '#reading');
            if (gone) return;
            if (!pieces.length) one.error = NO_SPLIT;
            else { summary(); one.known = !toBook && titles.has(one.title); one.skip = one.known; }
          } catch (error) { console.error(error); one.error = whyNot(error, 'Không đọc được file này.'); }
        }
        closeJob();
        drawBatch();
        showForm(false);
      }
      setTries(0);
      const left = [...spare.map((f) => f.name), ...of('old-word').map((f) => f.name)];
      if (left.length) toast(`${left.join(', ')}: ${left.every((name) => empty.includes(name)) ? 'không thấy câu hỏi nào.' : spare.length ? 'không rõ là đáp án của đề nào. Bạn mở đề đó rồi chọn file đáp án ở phần Đáp án.' : OLD_WORD}`, true);
    } catch (error) {
      console.error(error);
      clearUnfinished();
      toast(whyNot(error, 'Không đọc được file này. Hãy thử file PDF, Word khác hoặc ảnh JPG, PNG.'), true);
    } finally {
      busy = false;
      release();
      say('#reading', '');
      $('#start-over').hidden = true;
      if (single) toBook.one(single);
    }
  }

  // Runs one reading at a time and turns a failure into a message.
  async function quietly(work, other) {
    if (busy) { toast('App đang đọc file khác, bạn chờ một chút nhé.', true); return; }
    busy = true;
    const release = keepGoing();
    try { await work(); } catch (error) { console.error(error); toast(whyNot(error, other), true); }
    busy = false;
    release();
  }
  const onFiles = (selector, work) => $(selector).addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) work(files);
  });

  // A saved exam has only pictures, so its words are read again to find the topics of the other subject.
  async function changeSaved() {
    subject = form.subject.value;
    form.subject.disabled = true;
    const isBack = subject === saved.subject;
    let missed = 0;
    for (const [i, p] of pieces.entries()) {
      const q = saved.questions[i];
      if (isBack) { Object.assign(p, { topic: q.topic, byHand: !!q.topicByHand, guess: p.first }); continue; }
      if (!('first' in p)) p.first = p.guess;
      say('#subject-note', `Đang xếp lại chuyên đề, câu ${i + 1}/${pieces.length}…`);
      try { p.words ??= missed > 1 ? '' : await readImageWords(p.image); } catch (error) { console.warn('Question not read:', error); missed += 1; p.words = undefined; }
      if (gone) { stopReading(); return; }
      Object.assign(p, { topic: guessTopic(subject, p.words || ''), byHand: false, guess: null });
    }
    if (!isBack) stopReading();
    form.subject.disabled = false;
    say('#subject-note', isBack ? '' : `${missed ? 'Chưa đọc được chữ trong đề (cần có mạng) nên các câu tạm vào Chuyên đề khác. ' : ''}Bấm Lưu đề để chuyển đề sang ${SUBJECTS[subject].name}. Điểm và câu sai đã làm ở đề này cũng chuyển theo.`);
    drawQuestions();
  }

  // Another picture of a question came in while this page is open.
  const onPictures = ({ detail }) => {
    if (detail.packId !== saved.id) return;
    pieces.forEach((p, i) => { const { image, ownImage } = withPicture({ id: saved.questions[i].id, image: p.image, ownImage: p.ownImage }, detail); Object.assign(p, { image, ownImage }); });
    if (detail.rev) saved.rev = detail.rev;
  };

  if (saved) {
    drawQuestions();
    addEventListener('pictures', onPictures);
    keptKey(saved.id).then((kept) => {
      if (!kept || gone || savedKey.key) return;
      Object.assign(savedKey, { key: kept.files, keySeen: kept.seen, keyPages: kept.range.pages || null, number: kept.range.number || null });
      drawKey();
    });
    form.subject.addEventListener('change', () => quietly(changeSaved, 'Chưa đổi được môn, bạn thử lại nhé.'));
    const row = root.querySelectorAll('#questions details')[saved.questions.findIndex((q) => q.id === params.get('cau'))];
    if (row) { row.open = true; setTimeout(() => row.scrollIntoView({ block: 'center' }), 60); }
  } else {
    $('#questions').addEventListener('click', async (e) => {
      const piece = pieces[e.target.dataset.recut];
      const image = piece && await cutAgain(pages, piece.strips);
      if (!image) return;
      Object.assign(piece, { image, ownImage: true, isShort: false });
      showPiece(e.target.closest('[data-image]'));
      tellCount();
      drawKey();
    });
    onFiles('#paper', takeFiles);
    onFiles('#camera', takeFiles);
    ['#camera-more', '#photos'].forEach((s) => onFiles(s, (files) => quietly(async () => { const photos = await cropPhotos(files); if (photos) { await addPhotos(photos); if (jobs.length === 1) addUnfinished({ photos: job.files }); } }, BAD_PHOTO)));
    root.addEventListener('dragover', (e) => e.preventDefault());
    root.addEventListener('drop', (e) => { e.preventDefault(); if (form.hidden && $('#batch').hidden) takeFiles([...e.dataTransfer.files]); });
    $('#cut-done').addEventListener('click', () => { $('#sheets').open = false; $('#key').scrollIntoView({ block: 'start' }); });
    form.subject.addEventListener('change', () => {
      const old = subject;
      subject = form.subject.value;
      job.subject = subject;
      say('#subject-note', '');
      // Read again when the parts differ: reading stopped after the last question of the other subject.
      if (SUBJECTS[old].parts.choice.count !== SUBJECTS[subject].parts.choice.count && $('#more').hidden) quietly(async () => { await openJob(job); if (job.key) await openKey(job.key); }, 'Không đọc lại được file này.');
      else recut();
      keepEdits();
    });
    form.title.addEventListener('input', keepEdits);
    $('#shape').addEventListener('click', (e) => {
      const part = e.target.dataset.shape;
      if (part === undefined || e.target.getAttribute('aria-pressed') === 'true') return;
      quietly(async () => { const before = unshaped || slots(); unshaped = null; await reshape(part ? { [part]: pieces.length } : null, before); }, 'Chưa đổi được, bạn thử lại nhé.');
    });
    $('#look').addEventListener('click', () => quietly(async () => {
      if (isRecut && !(await ask('Bạn đã tự sửa vài vạch. Quét lại thì app tách lại từ đầu, các vạch đó sẽ mất.', 'Quét lại'))) return;
      $('#look').disabled = true;
      try {
        const found = await lookAgain();
        if (!found) return;
        if (jobs.length > 1 && pieces.length) { job.error = null; summary(); }        // so the list has it too when the user goes back
        tellLook(found);
      } finally { $('#look').disabled = false; }
    }, 'Chưa quét lại được file này, bạn thử lại nhé.'));
    $('#give-up')?.addEventListener('click', toBook?.back);
    $('#start-over').addEventListener('click', async () => { await clearUnfinished(); refresh(); });
    $('#batch-list').addEventListener('click', (e) => {
      const { open, skip, look } = e.target.dataset;
      if (skip) { jobs[skip].skip = !jobs[skip].skip; drawBatch(); }
      if (look) quietly(() => lookInList(Number(look)), 'Chưa quét lại được file này, bạn thử lại nhé.');
      if (open) quietly(async () => { e.target.disabled = true; e.target.textContent = 'Đang mở…'; await openJob(jobs[open]); showForm(true); if (jobs[open].key) await openKey(jobs[open].key); }, 'Không mở lại được file này. Hãy chọn lại file.');
    });
    $('#batch-save').addEventListener('click', () => quietly(async () => {
      let count = 0;
      let all = 0;
      for (const j of jobs.filter((x) => x.raw && !x.saved && !x.skip)) {
        const isSaved = toBook ? await saveCards(j.raw.cards) : await savePack(j.raw);
        if (isSaved === null) { drawBatch(); return; }
        j.saved = true;
        if (!toBook) await keepFiles(j.id, j);
        count += toBook ? isSaved : 1;
        all += j.count;
      }
      await clearUnfinished();
      if (toBook && all) tellSaved(count, all);
      else if (count) toast(`Đã lưu ${count} đề.`);
      if (toBook) toBook.done();
      else leaveTo(root, `#/luyen?mon=${jobs.find((j) => j.saved)?.raw.subject || subject}`);
    }, 'Chưa lưu được, bạn thử lại nhé.'));
    $('#batch-drop').addEventListener('click', async () => { if (!(await ask(toBook ? 'Bỏ các câu chưa lưu?' : 'Bỏ các đề chưa lưu?', 'Bỏ', true))) return; jobs = []; if (toBook) toBook.back(); else { clearUnfinished(); showForm(false); } });
  }

  const keyFiles = (files) => quietly(async () => {
    const kinds = await Promise.all(files.map(kindOf));
    refuseOldWord(kinds);
    const doc = files[kinds.findIndex((k) => k !== 'photo')];
    const chosen = doc ? [doc] : await cropPhotos(files);
    if (!chosen) return;
    Object.assign(ofKey(), { key: chosen, keySeen: null, keyPages: null, ...(saved && { number: null }) });
    if (!saved && jobs.length === 1) addUnfinished({ key: chosen });
    drawKey();
    say('#found', 'Đang mở đáp án…');
    try { await openKey(chosen); } catch (error) { say('#found', whyNot(error, 'Không đọc được file đáp án này. Bạn thử file khác, dán, hoặc bấm từng câu ở dưới.')); throw error; }
    $('#found').scrollIntoView({ block: 'center' });
  }, 'Không đọc được đáp án này. Hãy thử file hoặc ảnh khác.');
  onFiles('#keyfile', keyFiles);
  onFiles('#keycamera', keyFiles);
  $('#look-key').addEventListener('click', () => quietly(async () => {
    $('#look-key').disabled = true;
    try {
      const found = await lookAtKey();
      if (!found) return;
      if (jobs.length > 1) summary();        // so the list has it too when the user goes back
      keepEdits();
      tellKeyLook(found);
      $('#found').scrollIntoView({ block: 'center' });
    } finally { $('#look-key').disabled = false; }
  }, 'Chưa quét lại được đáp án, bạn thử lại nhé.'));
  $('#keyphotos-hide').addEventListener('click', () => showKeyPhotos([]));
  $('#paste').addEventListener('click', () => {
    const box = $('#paste-box');
    box.hidden = !box.hidden;
    $('#paste').setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) $('#typed').focus();
  });
  $('#typed-go').addEventListener('click', () => {
    if (!$('#typed').value.trim()) { $('#typed').focus(); return; }
    if (takeAnswers({ typed: $('#typed').value }).isUseful) {
      keepEdits(); $('#paste-box').hidden = true; $('#paste').setAttribute('aria-expanded', 'false'); }
    $('#found').scrollIntoView({ block: 'center' });
  });
  form.code.addEventListener('change', () => {
    code = form.code.value || null;
    if (lastKey.typed !== undefined || !job) takeAnswers(lastKey);
    else quietly(() => (job.key ? openKey(job.key) : openOwn()), 'Không đọc lại được đáp án này.');
  });
  $('#cancel').addEventListener('click', () => {
    if (jobs.length < 2 && toBook) { toBook.back(); return; }
    if (jobs.length < 2) { if (!saved) clearUnfinished(); leaveTo(root, from || `#/luyen?mon=${subject}`); return; }
    round += 1;
    closeJob();
    drawBatch();
    showForm(false);
  });

  $('#missing').addEventListener('click', () => {
    const pad = root.querySelector(`[data-answer="${slots().findIndex((s, i) => !s.done && !pieces[i]?.isOff)}"]`);
    pad?.scrollIntoView({ block: 'center' });
    pad?.querySelector('input')?.focus({ preventScroll: true });
  });
  form.addEventListener('input', (e) => {
    if (e.target.dataset.short) setAnswer(Number(e.target.dataset.short), () => e.target.value.replace(/;/g, '').trim() || null);
  });
  form.addEventListener('change', (e) => {
    if (e.target.name?.startsWith('count-')) {
      const part = e.target.name.slice(6);
      const count = Math.min(99, Math.max(0, Math.round(Number(e.target.value)) || 0));
      e.target.value = count;
      unshaped ||= slots();
      numbers = Object.fromEntries(PART_ORDER.map((p) => [p, upTo(p === part ? count : numbers[p].length)]));
      if (showSum()) quietly(async () => { const before = unshaped; unshaped = null; await reshape(Object.fromEntries(PART_ORDER.map((p) => [p, numbers[p].length])), before); }, 'Chưa đổi được, bạn thử lại nhé.');
      else drawQuestions();
    }
    const { topic, level, kind } = e.target.dataset;
    if ('in' in e.target.dataset) { pieces[Number(e.target.dataset.in)].isOff = !e.target.checked; e.target.closest('.answer-row').classList.toggle('off', !e.target.checked); drawKey(); }
    if (kind) quietly(() => setKind(Number(kind), e.target.value), 'Chưa đổi được, bạn thử lại nhé.');
    if (topic) Object.assign(pieces[Number(topic)], { topic: e.target.value, byHand: true });
    if (level) { pieces[Number(level)].hand = Number(e.target.value) || null; drawKey(); }
    const picked = /^q(\d+)-(choice|s([0-3]))$/.exec(e.target.name);
    if (picked) setAnswer(Number(picked[1]), (old) => (picked[3] ? old.map((v, i) => (i === Number(picked[3]) ? e.target.value === 'true' : v)) : e.target.value));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) { toast('App đang đọc đáp án, bạn chờ một chút nhé.', true); return; }
    const list = slots();
    if (toBook) {
      const cards = makeCards();
      const count = await saveCards(cards);
      if (count === null) return;
      tellSaved(count, cards.length);
      if (jobs.length > 1) {
        Object.assign(job, { saved: true, skip: false });
        closeJob();
        if (jobs.some((j) => j.raw && !j.saved && !j.skip)) { drawBatch(); showForm(false); return; }
      }
      toBook.done();
      return;
    }
    if (!pieces.length) { toast('Đề chưa có câu nào. Hãy bấm vào trang để đánh dấu từng câu.', true); return; }
    if (list.length !== pieces.length) { showSum(); toast(`${$('#sum').textContent} Hãy sửa lại số câu mỗi phần.`, true); $('.counts input').focus(); return; }
    const open = list.filter((s) => !s.done).length;
    if (open && !(await ask(`Còn ${open} câu chưa có đáp án. Lưu đề trước rồi điền đáp án sau?`, 'Lưu đề'))) return;
    const pack = await savePack(makePack());
    if (!pack) return;
    keepFiles(pack.id, saved ? savedKey : { ...job, places: placesOf() });
    const again = saved ? await gradeAgain(pack, saved.questions) : 0;
    const graded = saved ? await gradeWaiting() : 0;
    toast(`${saved ? `Đã lưu thay đổi.${graded ? ` App vừa chấm ${graded} câu bạn đã làm.` : ''}${again ? ` Điểm của ${again} câu đã làm được chấm lại.` : ''}` : `Đã thêm đề ${pack.questions.length} câu.`}${open ? ` Còn ${open} câu chờ đáp án.` : ''}`);
    if (jobs.length > 1) {
      job.title = pack.title;
      summary();
      Object.assign(job, { saved: true, skip: false });
      closeJob();
      if (jobs.some((j) => j.raw && !j.saved && !j.skip)) { drawBatch(); showForm(false); return; }
    }
    if (!saved) await clearUnfinished();
    leaveTo(root, from || `#/luyen?mon=${subject}`);
  });

  $('#ticks')?.addEventListener('click', (e) => {
    if (e.target.dataset.tick === undefined) return;
    pieces.forEach((p) => { p.isOff = !e.target.dataset.tick; });
    root.querySelectorAll('[data-in]').forEach((box) => { box.checked = !!e.target.dataset.tick; box.closest('.answer-row').classList.toggle('off', !box.checked); });
    drawKey();
  });

  if (toBook) setTimeout(() => takeFiles(toBook.files));
  else if (params.has('nhan')) {
    history.replaceState(null, '', '#/nhap-de');
    const files = await sharedFiles();
    if (files.length) setTimeout(() => takeFiles(files));
    else toast('Không nhận được file. Bạn chọn file ở đây nhé.', true);
  } else if (!saved) {
    const left = await loadUnfinished();
    // A file that closes the app each time must not do so forever.
    if (left && left.about.tries >= 2) { await clearUnfinished(); toast(`App chưa đọc xong được ${left.about.name}. Bạn thử chọn lại, ít trang hơn thì càng tốt.`, true); }
    else if (left) {
      await setTries(left.about.tries + 1);
      $('#start-over').hidden = false;
      setTimeout(() => takeFiles(left.docs, left));
    }
  }
  return () => { gone = true; removeEventListener('pictures', onPictures); freePages(pages); showKeyPhotos([]); };
}
