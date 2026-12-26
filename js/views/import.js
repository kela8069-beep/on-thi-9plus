// Adds exams from PDF, Word or photos: picks out exams and answer keys, cuts the questions, fills in the answers, saves. Every guess can be changed.
// With ?id= it edits the answers, topics and levels of an exam added this way. With ?nhan=1 it takes files shared from another app.
import { answerPad } from '../answer-pad.js';
import { isAnswered } from '../answer-key.js';
import { findAnswers, paperCode, readTyped } from '../answer-reader.js';
import { importFile, sumUp } from '../backup.js';
import { subjectEntries, subjectOf } from '../chosen.js';
import { cropPhotos } from '../crop.js';
import * as db from '../db.js';
import { PARTS, PART_ORDER, SUBJECTS } from '../exam-format.js';
import { ask, esc, figure, num, options, toast } from '../html.js';
import { leaveTo } from '../places.js';
import { LEVELS, getLevels, keyOf, rateExam, setLevel, shiftLevel } from '../level.js';
import { looksMisfiled, moveWork } from '../move-exam.js';
import { guessLevel } from '../level-guess.js';
import { takeMarkedOptions } from '../marked-options.js';
import { checkPack, PACK_FORMAT } from '../pack.js';
import { sortFiles } from '../paper-files.js';
import { cutQuestions, cutSolutions, drawStrips, freePages, kindOf, partsOf, readKeyFile, readPaper, sortMarks } from '../paper-pages.js';
import { partByWords, planParts, wholeParts } from '../paper-parts.js';
import { gradeWaiting, getRun } from '../runs.js';
import { readImageWords, stopReading } from '../photo-text.js';
import { guessSubject } from '../subject-guess.js';
import { keepGoing } from '../keep-going.js';
import { addUnfinished, clearUnfinished, loadUnfinished, setTries, startUnfinished } from '../unfinished.js';
import { guessTopic } from '../topic-guess.js';

const DOCS = 'application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.doc';
const OLD_WORD = 'File .doc đời cũ hoặc file Word có mật khẩu thì app chưa đọc được. Hãy mở file đó, lưu lại thành .docx hoặc PDF rồi chọn lại.';
const BAD_PHOTO = 'Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.';
const SHARED = '/__nhan/';     // where the service worker leaves files shared from another app
const IS_IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const HOW = IS_IPHONE
  ? 'File trong Zalo hoặc Drive: mở file, bấm Chia sẻ, chọn "Lưu vào Tệp", rồi quay lại đây chọn file.'
  : 'File trong Zalo hoặc Drive: tải về máy rồi chọn ở đây. Nếu đã thêm app vào màn hình chính thì mở file, bấm Chia sẻ rồi chọn Ôn thi 9+.';
const COPY = IS_IPHONE ? 'Trên iPhone, mở ảnh trong app Ảnh, nhấn giữ vào chữ để chép.' : 'Trên Android, mở ảnh bằng Google Ống kính để chép chữ.';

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

export async function importView(root, params, refresh) {
  const saved = params.get('id') ? await db.get('packs', params.get('id')) : null;
  if (params.get('id') && !saved?.questions.every((q) => q.inImage)) { location.replace('#/luyen'); return undefined; }
  const overrides = saved ? await getLevels() : {};
  let subject = saved?.subject || subjectOf(params);
  // How many questions of each part this paper has. A new paper starts with the official counts.
  let parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...SUBJECTS[subject].parts[p], ...(saved && { count: saved.questions.filter((q) => q.part === p).length }) }]));
  let pages = [];
  let marks = [];
  let text = [];                  // text of the paper itself
  // hand: the level the user picked. guess: the app's own, one level or four for a true/false question.
  let pieces = saved ? saved.questions.map((q) => ({
    image: q.image, topic: q.topic, byHand: !!q.topicByHand, hand: overrides[keyOf(saved.id, q.id)] || (q.guessed ? null : q.level),
    guess: q.part === 'truefalse' ? (q.statements.every((s) => s.level) ? q.statements.map((s) => s.level) : null) : q.level,
  })) : [];
  const asked = subject;          // the subject this page was opened for, used when an exam does not show its own
  let job = null;                 // the exam on screen: { files, key, subject, title, range }
  let jobs = [];                  // all exams of this round, when there are several
  let busy = false;
  let gone = false;               // the user left this page
  let neat = false;               // every question of the exam was found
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
  let keyPieces = new Map();      // name -> picture of the question in the key, when its answer could not be read
  let printed = {};               // the counts the paper gives itself, see readPaper
  let isPicture = false;
  let ownMarked = false;          // answers were marked in the exam file; they are wiped off once read
  let unshaped = null;            // the questions as they were before the user began to change the counts
  let shape = null;               // questions per part as the user set them, or null: the app finds out
  let numbers = Object.fromEntries(PART_ORDER.map((part) => [part, upTo(saved ? saved.questions.filter((q) => q.part === part).length : 0)]));
  if (saved) PART_ORDER.forEach((part) => saved.questions.filter((q) => q.part === part).forEach((q, i) => answers.set(`${part}-${i + 1}`, { value: part === 'truefalse' ? q.statements.map((s) => s.answer ?? null) : q.answer || null, by: q.answerBy || null })));

  root.innerHTML = `<main class="inner">
    <h1>${saved ? 'Sửa đề' : 'Nhập đề'}</h1>
    ${saved ? '' : `<section id="choose">
      <p>Chọn một lượt cả đề lẫn đáp án, nhiều đề cùng lúc cũng được. App tự ghép đáp án với đề và tách từng câu.</p>
      <div class="picks"><label class="btn" for="paper">Chọn file hoặc ảnh</label><input class="sr" id="paper" type="file" accept="${DOCS},image/*,.json,.txt" multiple>
      <label class="btn quiet touch" for="camera">Chụp trang đề</label><input class="sr" id="camera" type="file" accept="image/*" capture="environment"></div>
      <p class="hint">Nhận PDF, Word (.docx), ảnh và tệp đề của app. ${HOW}</p>
      <p id="reading" class="note" role="status" hidden></p>
      <button type="button" class="btn quiet" id="start-over" hidden>Bỏ file này, chọn file khác</button></section>
    <section id="batch" hidden><h2 id="batch-title" tabindex="-1"></h2><ul class="list" id="batch-list"></ul><div class="savebar"><button type="button" class="btn quiet" id="batch-drop">Hủy</button><button type="button" class="btn wide" id="batch-save"></button></div></section>`}
    <form id="form" class="stack" ${saved ? '' : 'hidden'}>
      <div class="filters">
        <label class="field">Tên đề<input name="title" maxlength="80" required value="${esc(saved?.title)}" placeholder="Ví dụ: Sở Hà Nội lần 1, 2027"></label>
        <label class="field">Môn<select name="subject">${options(subjectEntries(subject), subject)}</select></label>
      </div>
      <p id="subject-note" class="note" role="status"${saved && looksMisfiled(saved) ? '' : ' hidden'}>${saved ? `Phần lớn câu của đề này không khớp chuyên đề ${SUBJECTS[subject].name} nào. Nếu đề bị xếp nhầm môn, bạn chọn lại ở ô Môn.` : ''}</p>
      ${saved ? '' : `<section id="cut"><h2>1. Tách câu</h2>
        <p id="count" class="note" aria-live="polite"></p>
        <fieldset id="shape"><legend>Dạng câu của đề</legend><div class="row">${[['', 'App tự nhận'], ...PART_ORDER.map((part) => [part, `Cả đề ${PARTS[part] === 'Đúng/Sai' ? PARTS[part] : PARTS[part].toLowerCase()}`])].map(([part, name]) => `<button type="button" class="btn quiet small" data-shape="${part}" aria-pressed="false">${name}</button>`).join('')}</div></fieldset>
        <div class="row" id="more" hidden><label class="btn quiet touch" for="camera-more">Chụp thêm trang</label><input class="sr" id="camera-more" type="file" accept="image/*" capture="environment"><label class="btn quiet" for="photos">Thêm ảnh</label><input class="sr" id="photos" type="file" accept="image/*" multiple></div>
        <details class="answer" id="sheets"><summary>Xem và sửa chỗ tách</summary>
        <p class="hint">Mỗi vạch là chỗ bắt đầu một câu. Bấm vào trang để thêm vạch ngay phía trên câu hỏi, bấm vào nhãn để xóa vạch.</p>
        <div id="pages"></div><button type="button" class="btn" id="cut-done">Xong, sang phần đáp án</button></details>
        <details class="answer" id="split"><summary>Sửa số câu mỗi phần</summary><div class="filters counts">${PART_ORDER.map((part) => `<label class="field">Số câu ${PARTS[part]}<input type="number" name="count-${part}" min="0" max="99" inputmode="numeric"></label>`).join('')}</div></details><p id="sum" class="note" role="status" hidden></p></section>`}
      <section id="key"><h2>${saved ? 'Đáp án' : '2. Đáp án'}</h2>
        <div class="picks"><label class="btn quiet" for="keyfile">Chọn file hoặc ảnh đáp án</label><input class="sr" id="keyfile" type="file" accept="${DOCS},image/*" multiple>
        <label class="btn quiet touch" for="keycamera">Chụp đáp án</label><input class="sr" id="keycamera" type="file" accept="image/*" capture="environment">
        <button type="button" class="btn quiet" id="paste" aria-expanded="false">Dán đáp án</button></div>
        <div id="paste-box" hidden><label class="field">Dán hoặc gõ cả dãy đáp án<textarea id="typed" rows="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="1.B 2.A 3.C hoặc BAC…&#10;ĐSĐĐ ĐSĐS…&#10;4,8; 0,88; 540…"></textarea></label>
        <p class="hint">Dán cả bảng đáp án cũng được. Phần Đúng/Sai gõ d và s, không cần bỏ dấu. ${COPY}</p><button type="button" class="btn" id="typed-go">Điền đáp án</button></div>
        <label class="field" id="codes" hidden>Mã đề của bạn<select name="code"></select></label>
        <p id="found" class="note" role="status" hidden></p>
        <label class="check" id="solutions" hidden><input type="checkbox" name="solutions" checked> <span></span></label>
        <div id="keyphotos" hidden><div id="keyphotos-list"></div><button type="button" class="btn text" id="keyphotos-hide">Ẩn ảnh đáp án</button></div>
        <p class="hint">${saved ? 'Đổi đáp án không làm thay đổi điểm các bài đã nộp. Câu bạn đã làm mà còn chờ đáp án sẽ được chấm khi lưu.' : 'Bấm đáp án ngay ở từng câu. Bấm vào tên câu để xem câu đó, sửa độ khó và chuyên đề.'}</p>
        <p id="rating" aria-live="polite"></p><div id="questions"></div></section>
      <div class="savebar"><button type="button" class="btn text" id="missing"></button><button type="button" class="btn quiet" id="cancel">Hủy</button><button class="btn">Lưu đề</button></div>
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
  const guessOf = (piece, slot) => piece.guess ?? guessLevel(subject, slot.part, slot.place, slot.count, piece.words);
  const wholeLevel = (piece, slot) => piece.hand || Math.max(...[guessOf(piece, slot)].flat());

  function buildQuestions(list) {
    return list.map((slot, i) => {
      const piece = pieces[i];
      const guess = guessOf(piece, slot);
      const base = { id: String(i + 1), part: slot.part, topic: piece.topic, stem: '', explain: '', image: null, inImage: true, guessed: !piece.hand, topicByHand: !!piece.byHand, unsolved: !slot.done, answerBy: slot.by ? 'file' : null };
      // The id stays, scores and mistakes point to it. So does what the solved exams of the store explain.
      const old = saved?.questions[i];
      if (old) Object.assign(base, { id: old.id, explain: old.explain, hard: old.hard, origin: old.origin });
      const solution = (form.solutions.checked && solutionOf(slot, i)) || (!slot.done && keyPictureOf(slot, i));
      if (solution) base.explainImage = solution;
      if (slot.part !== 'truefalse') return { ...base, level: piece.hand || guess, answer: slot.answer ?? '' };
      return { ...base, level: null, statements: slot.answer.map((answer, k) => ({ text: old?.statements?.[k]?.text || '', answer, level: shiftLevel(guess[k], Math.max(...guess), piece.hand) })) };
    });
  }

  const solutionOf = (slot, i) => (slot && solutions.get(slot.name)) || saved?.questions[i]?.explainImage || null;

  // What the key shows for a question whose answer the app could not read.
  const keyPictureOf = (slot, i) => solutionOf(slot, i) || keyPieces.get(slot.name) || written.get(slot.name) || null;

  // Solutions found in the key: how many there are and what they weigh, so the user can leave them out.
  function showSolutions() {
    const found = slots().map(solutionOf).filter(Boolean);
    $('#solutions').hidden = !found.length;
    $('#solutions span').textContent = `Lưu kèm ảnh lời giải của ${found.length} câu, thêm khoảng ${num(Math.max(0.1, found.reduce((n, s) => n + s.length, 0) / 1048576), 1)} MB`;
    root.querySelectorAll('#questions details').forEach((d) => { const box = d.querySelector('[data-image]'); box.innerHTML = ''; if (d.open) showPiece(box); });
  }

  function showPiece(box) {
    const i = Number(box.dataset.image);
    const solution = solutionOf(slots()[i], i);
    box.innerHTML = `${figure(imageOf(pieces[i]) || '', 'Câu hỏi đã cắt')}${solution ? `<div class="explain"><h3>Lời giải trong file đáp án</h3>${figure(solution, 'Lời giải đã cắt')}</div>` : ''}`;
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
      el.innerHTML = `<small${slot && (doubts.has(slot.name) || !slot.done) ? ' class="open"' : ''}>${esc([slot && LEVELS[wholeLevel(pieces[i], slot)], note].filter(Boolean).join('. '))}</small>`;
    });
    const open = list.filter((s) => !s.done).length;
    $('#missing').textContent = open ? `Còn ${open} câu thiếu đáp án` : 'Đã đủ đáp án';
    $('#missing').disabled = !open;
    const rated = pieces.length && list.length === pieces.length && rateExam({ id: '', subject, questions: buildQuestions(list) });
    $('#rating').innerHTML = rated ? `Độ khó cả đề: <b class="rating">${rated.name}</b>` : '';
  }

  // Draws the answer and level controls again. Not needed after a tap on one of them.
  function drawControls() {
    const list = slots();
    root.querySelectorAll('[data-answer]').forEach((box) => {
      const i = Number(box.dataset.answer);
      const slot = list[i];
      const picture = slot && (written.get(slot.name) || (!slot.done && keyPictureOf(slot, i)));
      box.innerHTML = slot ? `${picture ? `<img class="written" src="${picture}" alt="Đáp án trong file">` : ''}${answerPad(slot, i)}` : '';
      box.classList.toggle('has-written', !!picture);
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

  function drawQuestions() {
    const topics = Object.entries(SUBJECTS[subject].topics);
    const list = slots();
    $('#questions').innerHTML = pieces.map((p, i) => `${list[i] && list[i].part !== list[i - 1]?.part ? `<h3 class="part">${PARTS[list[i].part]} <small data-for="${list[i].part}"></small></h3>` : ''}
      <div class="answer-row ${list[i]?.part || ''}"><details class="qa"><summary><b>Câu ${i + 1}</b><span data-label="${i}"></span></summary>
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
    const official = Object.fromEntries(PART_ORDER.map((p, i) => [p, { ...SUBJECTS[subject].parts[p], count: printed[i] ?? SUBJECTS[subject].parts[p].count }]));
    if (!shape) parts = partsOf(pages, marks, official, printed, isPicture);
    else if (wholeOf(shape)) parts = wholeParts(questionMarks(), official, wholeOf(shape));
    else parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...official[p], count: shape[p] }]));
    root.querySelectorAll('[data-shape]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shape === (shape ? wholeOf(shape) : ''))));
  }

  // The user says what kind of questions these are. Answers were read for the old parts, so they are read again; those given by hand stay where the part is the same.
  async function reshape(next, before = slots()) {
    const kept = before.map((s) => (!s.by && [s.answer].flat().some((v) => v !== null && v !== '') ? s : null));
    shape = next;
    marks.forEach((m) => { if ('heading' in m) m.part = m.heading; ['isFixed', 'isSet', 'isMoved'].forEach((k) => delete m[k]); });
    if (ownMarked) await openJob(job, '', next);
    else {
      setParts();
      answers.clear();
      written = new Map();
      keyPieces = new Map();
      solutions = ownSolutions = ownSolutionsOf();
      recut();
      takeAnswers({ text, by: isPicture ? 'photo' : 'file' }, true);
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
    answers.clear();
    doubts.clear();
    written = new Map();
    keyPieces = new Map();
    solutions = ownSolutions = ownSolutionsOf();
    recut();
    const put = () => slots().forEach((s, k) => { const old = kept.get(pieces[k].mark); if (old?.part === s.part && old.done && !(job.key && old.by)) { answers.set(s.name, { value: old.answer, by: old.by }); doubts.delete(s.name); } });
    put();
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
    if (!isPicture && marks.some((m) => m.isSolution)) try { return cutSolutions(pages, sortMarks(marks), parts, false); } catch (error) { console.warn('Solutions not cut:', error); }
    return new Map();
  }

  function showSum() {
    const sum = PART_ORDER.reduce((n, part) => n + numbers[part].length, 0);
    $('#sum').hidden = sum === pieces.length;
    if (sum !== pieces.length) $('#split').open = true;
    $('#sum').textContent = `Ba phần cộng lại ${sum} câu, đề đang có ${pieces.length} câu.`;
    return sum === pieces.length;
  }

  // Puts what was read into the answer sheet. Answers that are not in it stay as they are.
  // key: { text, marked, by } from a file or a photo, or { typed } from the paste box. own: read from the exam itself, only the message differs.
  function takeAnswers(key, own = false) {
    lastKey = key;
    if (key.typed !== undefined) typedKey = key;
    const result = key.typed === undefined ? findAnswers(key.text, parts, code) : readTyped(key.typed, parts, code);
    const has = new Set(slots().map((s) => s.name));
    let total = 0;
    PART_ORDER.forEach((part) => {
      const list = [...result[part]];
      key.marked?.[part]?.forEach((value, i) => { if (value) list[i] ??= value; });
      list.forEach((value, i) => {
        const name = `${part}-${i + 1}`;
        if (value === null || value === undefined) return;
        answers.set(name, { value, by: key.by || null });
        if (has.has(name)) total += 1;
      });
    });
    let guessed = 0;
    key.hand?.forEach(({ value }, name) => {
      const [part, n] = name.split('-');
      if (value === null || (result[part][n - 1] ?? null) !== null) return;
      if (has.has(name) && isAnswered(part, value)) { guessed += 1; if (!isAnswered(part, answers.get(name)?.value)) total += 1; }
      answers.set(name, { value, by: 'hand' });
    });
    written = new Map([...(key.hand || [])].map(([name, { picture }]) => [name, picture]));
    doubts = result.doubts;
    const pickCode = result.codes.length > 1 && !result.codes.includes(code);
    $('#codes').hidden = result.codes.length < 2;
    form.code.innerHTML = `<option value="">Chọn mã đề</option>${options(result.codes.map((c) => [c, c]), code || '')}`;
    const missing = slots().map((s, i) => (s.done ? 0 : i + 1)).filter(Boolean);
    const from = key.typed !== undefined ? 'phần bạn dán' : key.by === 'photo' ? 'ảnh' : 'file';
    say('#found', pickCode ? 'Có đáp án của nhiều mã đề. Hãy chọn mã đề của bạn.'
      : !total ? (own ? 'Đề này không in sẵn đáp án. Bạn chọn file đáp án, dán, hoặc bấm từng câu ở dưới. Lưu đề trước rồi điền sau cũng được.' : `Không thấy đáp án trong ${from}. Bạn thử cách khác hoặc bấm từng câu ở dưới.`)
        : `Đã điền ${total} đáp án từ ${from}.${key.by === 'photo' ? ' Chữ đọc từ ảnh có thể nhầm, bạn dò lại giúp nhé.' : ''}${guessed ? ` Trong đó ${guessed} câu Đúng/Sai và đáp số là app đoán từ chữ viết tay, ảnh chỗ viết nằm ngay cạnh để bạn dò.` : ''}${missing.length ? ` Chưa có đáp án: câu ${missing.join(', ')}.` : ''}${doubts.size ? ` Có ${doubts.size} câu cần xem lại vì ghi hai đáp án khác nhau.` : ''}`);
    drawControls();
    return total || pickCode;
  }

  function say(where, message) { $(where).hidden = !message; $(where).textContent = message; }
  const whyNot = (error, other) => (error?.name === 'OldWord' ? OLD_WORD : error?.name === 'PasswordException' ? 'File PDF này có mật khẩu nên app không mở được.' : navigator.onLine ? other : 'Lần đầu đọc file cần có mạng. Hãy thử lại khi có mạng.');
  const refuseOldWord = (kinds) => { if (kinds.includes('old-word')) throw Object.assign(new Error('Old Word file'), { name: 'OldWord' }); };

  function showKeyPhotos(files) {
    keyPhotos.forEach((url) => URL.revokeObjectURL(url));
    keyPhotos = files.map((f) => URL.createObjectURL(f));
    $('#keyphotos').hidden = !files.length;
    $('#keyphotos-list').innerHTML = keyPhotos.map((url) => figure(url, 'Ảnh đáp án')).join('');
  }

  // files: one document, or photos that are already cropped.
  async function openKey(files, status = '#found') {
    const isPhoto = await kindOf(files[0]) === 'photo';
    if (isPhoto) showKeyPhotos(files);
    const key = await readKeyFile(isPhoto ? files : files[0], parts, (n, total) => say(status, `Đang đọc đáp án, trang ${n}/${total}…`), pages.length && marks.length ? { pages, marks } : null, job ? (code?.startsWith('#') ? Number(code.slice(1)) : job.number || null) : null);
    if (gone) { key.close(); return; }
    if (!key.text.length) say('#found', key.blind && !navigator.onLine ? 'Lần đầu đọc chữ trong ảnh cần có mạng. Bạn nhìn ảnh rồi bấm đáp án ở dưới.' : 'App không đọc được chữ trong ảnh này. Bạn nhìn ảnh rồi bấm đáp án ở dưới.');
    else takeAnswers({ ...key, by: key.isPicture ? 'photo' : 'file' });
    solutions = key.solutions.size ? key.solutions : ownSolutions;
    keyPieces = new Map(slots().filter((s, i) => !s.done && !solutionOf(s, i)).map((s) => [s.name, key.pictureOf(s.name) || key.areaOf(s.name)]).filter(([, picture]) => picture));
    key.close();
    showSolutions();
    drawControls();
  }

  // Choices made by hand stay with the question that starts at the same mark.
  function recut() {
    unshaped = null;
    if (shape && !wholeOf(shape) && PART_ORDER.reduce((n, p) => n + shape[p], 0) !== questionMarks().length) shape = null;
    setParts();
    const chosen = new Map(pieces.map((p) => [p.mark, p]));
    const starts = questionMarks();
    const { places } = planParts(starts, parts);
    pieces = cutQuestions(pages, marks).map((p, i) => {
      const old = chosen.get(starts[i]);
      return { ...p, mark: starts[i], topic: old?.byHand ? old.topic : guessTopic(subject, p.words), byHand: old?.byHand, hand: old?.hand || null, guess: null };
    });
    // An exam in the app always goes choice, true/false, short, whatever the order on paper.
    const partOf = new Map(starts.map((m, i) => [m, places[i].part]));
    pieces.sort((a, b) => partOf.get(a.mark) - partOf.get(b.mark));
    const gaps = planRows();
    const want = starts.some((m) => m.isSet) ? pieces.length : PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
    // A question that does not look like its part: options in a short question, none in multiple choice.
    const odd = isPicture ? [] : slots().flatMap((s, i) => { const kind = partByWords(pieces[i]?.words || ''); return kind && kind !== s.part && !pieces[i].mark.isSet && (kind === 'choice' || s.part === 'choice') ? [i + 1] : []; });
    neat = pieces.length === want && !gaps.length && !odd.length;
    const list = PART_ORDER.filter((part) => numbers[part].length).map((part) => `${numbers[part].length} ${PARTS[part]}`).join(', ');
    $('#count').textContent = `Đang có ${pieces.length} câu${list ? `: ${list}` : ''}.${pieces.length === want ? '' : ` Đề này đủ thì có ${want} câu.`}${gaps.length ? ` Có thể sót: ${gaps.map((g) => `câu ${g.n} phần ${PARTS[g.part]}`).join(', ')}. Mở phần sửa chỗ tách, bấm vào chỗ đó trên trang để thêm vạch.` : ''}${odd.length ? ` Câu ${odd.join(', ')} nhìn không giống dạng của phần đó, nếu sai bạn bấm vào tên câu rồi chọn lại ô Dạng câu.` : ''}`;
    drawQuestions();
  }

  function drawMarks() {
    let n = 0;
    const labels = new Map(sortMarks(marks).map((m) => [m, m.kind === 'question' ? `Câu ${++n}` : 'Hết câu']));
    root.querySelectorAll('.sheet-page').forEach((box, p) => {
      box.querySelectorAll('.cut').forEach((el) => el.remove());
      marks.filter((m) => m.page === p).forEach((m) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `cut ${m.kind}`;
        el.style.top = `${(m.y / pages[p].canvas.height) * 100}%`;
        el.innerHTML = `<span>${labels.get(m)} ✕</span>`;
        el.setAttribute('aria-label', `Xóa vạch ${labels.get(m)}`);
        el.addEventListener('click', (e) => { e.stopPropagation(); marks = marks.filter((x) => x !== m); drawMarks(); recut(); });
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
    const readAs = (id) => readPaper(isPhoto ? job.files : job.files[0], SUBJECTS[id].parts, (n, total) => say('#reading', `${label}${isPhoto ? 'Đang đọc chữ trong ảnh' : 'Đang đọc trang'} ${n}/${total}…`), job.range);
    let read = await readAs(subject);
    // Photos and scans show their words only now.
    const told = job.subject ? null : guessSubject(read.text.map((l) => l.text));
    if (told) {
      const isOther = SUBJECTS[told].parts.choice.count !== SUBJECTS[subject].parts.choice.count;
      job.subject = subject = told;
      if (isOther && !isPhoto && !gone) { freePages(read.pages); read = await readAs(subject); }
    }
    if (gone) { freePages(read.pages); return; }
    form.subject.innerHTML = options(subjectEntries(subject), subject);
    say('#subject-note', job.subject ? '' : `App chưa rõ đề này môn gì nên tạm xếp vào ${SUBJECTS[subject].name}. Bạn xem lại ô Môn nhé.`);
    ({ pages, marks, text, printed, isPicture } = read);
    shape = counts;
    if (job.kinds?.length === questionMarks().length) questionMarks().forEach((m, i) => { const [part, isMoved] = job.kinds[i]; Object.assign(m, { heading: m.part, part, isMoved, isFixed: true, isSet: true }); });
    setParts();
    answers.clear();
    written = new Map();
    keyPieces = new Map();
    typedKey = null;
    solutions = ownSolutions = ownSolutionsOf();
    doubts = new Set();
    code = paperCode(text);
    showKeyPhotos([]);
    form.title.value = job.title || '';
    const marked = takeMarkedOptions(pages, sortMarks(marks), parts, read.isPicture);
    ownMarked = [...marked.choice, ...marked.truefalse].some(Boolean);
    showPages();
    takeAnswers({ text, marked, by: read.isPicture ? 'photo' : 'file' }, true);
    showSolutions();
    $('#more').hidden = !isPhoto;
    say('#reading', '');
    job.note = read.unread ? `Có ${read.unread} hình trong file Word app chưa đọc được, chỗ đó có khung ghi chú. Nếu cần hình đó, hãy lưu file thành PDF rồi chọn lại.`
      : read.blind && !marks.length ? 'App chưa đọc được chữ trong ảnh (lần đầu cần có mạng). Bạn bấm vào trang để đánh dấu chỗ bắt đầu từng câu.'
        : !marks.length ? 'App không tự tách được đề này. Hãy bấm vào trang để đánh dấu chỗ bắt đầu từng câu.' : read.cutShort ? 'Đề dài quá 24 trang nên app chỉ đọc phần đầu.' : '';
    if (job.note) $('#count').textContent += ` ${job.note}`;
  }

  // More pages of an exam on photos. Marks and answers stay.
  async function addPhotos(files) {
    const last = sortMarks(marks).filter((m) => m.kind === 'question');
    const official = SUBJECTS[subject].parts;
    const read = await readPaper(files, Object.fromEntries(PART_ORDER.map((p, i) => [p, { ...official[p], count: printed[i] ?? official[p].count }])), (n, total) => say('#count', `Đang đọc chữ trong ảnh ${n}/${total}…`), { after: { part: last.at(-1)?.heading ?? last.at(-1)?.part, found: last.length, n: last.at(-1)?.n } });
    const first = pages.length;
    pages.push(...read.pages);
    marks.push(...read.marks.map((m) => ({ ...m, page: m.page + first })));
    Object.assign(printed, read.printed);
    setParts();
    text.push(...read.text);
    job.files.push(...files);
    showPages();
    if (read.text.length) takeAnswers({ text, by: 'photo' }, true);
    root.querySelectorAll('.sheet-page')[first]?.scrollIntoView({ block: 'start' });
  }

  const makePack = () => ({
    format: PACK_FORMAT, id: saved?.id || job?.id || `de-${db.newId()}`, subject, title: form.title.value.trim(), source: saved?.source || '',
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
    const work = saved && pack.subject !== saved.subject ? moveWork(pack, saved.subject, { attempts: await db.all('attempts'), cards: allCards, run: await getRun() }) : null;
    try {
      await db.commit({ put: { packs: [{ ...pack, addedAt: saved?.addedAt || Date.now(), updatedAt: Date.now() }], cards: work?.cards || cards, attempts: work?.attempts || [], settings: work?.run ? [{ id: 'run', value: work.run }] : [] }, ...(work?.run === null && { remove: { settings: ['run'] } }) });
      if (saved) for (const q of pack.questions) if (overrides[keyOf(pack.id, q.id)]) await setLevel(keyOf(pack.id, q.id), null);     // now part of the paper itself
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return null; }
    return pack;
  }

  const showForm = (on) => { form.hidden = !on; $('#choose').hidden = on || jobs.length > 1; $('#batch').hidden = on || jobs.length < 2; scrollTo(0, 0); };

  function drawBatch() {
    const ready = jobs.filter((j) => j.raw && !j.saved && !j.skip);
    $('#batch-title').textContent = `Đã đọc ${jobs.length} đề`;
    $('#batch-list').innerHTML = jobs.map((j, i) => {
      const open = j.raw?.questions.filter((q) => q.unsolved).length;
      const count = j.raw?.questions.length;
      const state = j.error || [`${SUBJECTS[j.raw.subject].name}, ${count} câu`, !open ? 'đủ đáp án' : open === count ? 'chưa có đáp án' : `thiếu ${open} đáp án`].join(', ');
      const warn = j.saved ? 'Đã lưu.' : j.raw && !j.subject ? `Chưa rõ môn, đang tạm xếp vào ${SUBJECTS[j.raw.subject].name}. Bấm Xem lại để chọn môn.` : j.known ? `Đã có đề cùng tên trong app${j.skip ? ', sẽ không lưu.' : '.'}` : j.raw && !j.neat ? 'Nên xem lại chỗ tách câu.' : j.skip ? 'Sẽ không lưu.' : '';
      return `<li${j.skip || j.saved ? ' class="off"' : ''}><div><h3>${esc(j.title)}</h3><p>${esc(state)}</p>${warn ? `<p class="warn">${warn}</p>` : ''}</div>
        ${j.saved || !j.raw ? '' : `<div class="row"><button type="button" class="btn quiet small" data-open="${i}">Xem lại</button><button type="button" class="btn text small" data-skip="${i}">${j.skip ? 'Vẫn lưu' : 'Bỏ đề này'}</button></div>`}</li>`;
    }).join('');
    $('#batch-save').textContent = ready.length ? `Lưu ${ready.length} đề` : 'Xong';
    $('#batch-drop').hidden = !ready.length;
  }

  const summary = () => { job.raw = makePack(); job.neat = neat; job.id = job.raw.id; };

  // Everything picked in one go: exams, keys, photos, exam files of the app.
  // again: the round before the app was closed, see unfinished.js.
  async function takeFiles(files, again = null) {
    if (!(files.length || again)) return;
    if (busy) { toast(`App đang đọc file khác, bạn chờ một chút nhé.${$('#start-over').hidden ? '' : ' Không cần file đó nữa thì bấm Bỏ file này.'}`, true); return; }
    busy = true;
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
      if (photos.length && list.length === 1 && !list[0].key) list[0].key = photos;     // one exam as a file, its key on photos
      else if (photos.length) list.push({ files: photos, key: null, subject: null, title: '', range: {} });
      if (gone) return;
      if (!list.length) { clearUnfinished(); toast(spare.length ? 'Đây là file đáp án. Hãy chọn kèm file đề, hoặc mở đề đã lưu rồi đưa đáp án vào.' : 'Không thấy đề nào trong các file này.', true); return; }
      jobs = list;
      if (list.length === 1) {
        if (again?.edits) Object.assign(list[0], { subject: again.edits.subject, kinds: again.edits.kinds });
        const counts = again?.edits?.shape || null;
        if (again?.key.length) list[0].key = again.key;
        await openJob(list[0], '', counts);
        if (gone) return;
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
            if (!gone && one.key) await openKey(one.key, '#reading');
            if (gone) return;
            if (!pieces.length) one.error = 'App không tự tách được đề này. Hãy chọn riêng file này để tự đánh dấu.';
            else { summary(); one.known = titles.has(one.title); one.skip = one.known; }
          } catch (error) { console.error(error); one.error = whyNot(error, 'Không đọc được file này.'); }
        }
        closeJob();
        drawBatch();
        showForm(false);
      }
      setTries(0);
      const left = [...spare.map((f) => f.name), ...of('old-word').map((f) => f.name)];
      if (left.length) toast(`${left.join(', ')}: ${spare.length ? 'không rõ là đáp án của đề nào. Bạn mở đề đó rồi chọn file đáp án ở phần Đáp án.' : OLD_WORD}`, true);
    } catch (error) {
      console.error(error);
      clearUnfinished();
      toast(whyNot(error, 'Không đọc được file này. Hãy thử file PDF, Word khác hoặc ảnh JPG, PNG.'), true);
    } finally { busy = false; release(); say('#reading', ''); $('#start-over').hidden = true; }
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

  if (saved) {
    drawQuestions();
    form.subject.addEventListener('change', () => quietly(changeSaved, 'Chưa đổi được môn, bạn thử lại nhé.'));
  } else {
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
    $('#start-over').addEventListener('click', async () => { await clearUnfinished(); refresh(); });
    $('#batch-list').addEventListener('click', (e) => {
      const { open, skip } = e.target.dataset;
      if (skip) { jobs[skip].skip = !jobs[skip].skip; drawBatch(); }
      if (open) quietly(async () => { e.target.disabled = true; e.target.textContent = 'Đang mở…'; await openJob(jobs[open]); showForm(true); if (jobs[open].key) await openKey(jobs[open].key); }, 'Không mở lại được file này. Hãy chọn lại file.');
    });
    $('#batch-save').addEventListener('click', () => quietly(async () => {
      let count = 0;
      for (const j of jobs.filter((x) => x.raw && !x.saved && !x.skip)) { if (!(await savePack(j.raw))) { drawBatch(); return; } j.saved = true; count += 1; }
      await clearUnfinished();
      if (count) toast(`Đã lưu ${count} đề.`);
      leaveTo(root, `#/luyen?mon=${jobs.find((j) => j.saved)?.raw.subject || subject}`);
    }, 'Chưa lưu được, bạn thử lại nhé.'));
    $('#batch-drop').addEventListener('click', async () => { if (await ask('Bỏ các đề chưa lưu?', 'Bỏ', true)) { jobs = []; clearUnfinished(); showForm(false); } });
  }

  const keyFiles = (files) => quietly(async () => {
    const kinds = await Promise.all(files.map(kindOf));
    refuseOldWord(kinds);
    const doc = files[kinds.findIndex((k) => k !== 'photo')];
    const chosen = doc ? [doc] : await cropPhotos(files);
    if (!chosen) return;
    if (!saved) { job.key = chosen; if (jobs.length === 1) addUnfinished({ key: chosen }); }
    say('#found', 'Đang mở đáp án…');
    try { await openKey(chosen); } catch (error) { say('#found', whyNot(error, 'Không đọc được file đáp án này. Bạn thử file khác, dán, hoặc bấm từng câu ở dưới.')); throw error; }
    $('#found').scrollIntoView({ block: 'center' });
  }, 'Không đọc được đáp án này. Hãy thử file hoặc ảnh khác.');
  onFiles('#keyfile', keyFiles);
  onFiles('#keycamera', keyFiles);
  $('#keyphotos-hide').addEventListener('click', () => showKeyPhotos([]));
  $('#paste').addEventListener('click', () => {
    const box = $('#paste-box');
    box.hidden = !box.hidden;
    $('#paste').setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) $('#typed').focus();
  });
  $('#typed-go').addEventListener('click', () => {
    if (!$('#typed').value.trim()) { $('#typed').focus(); return; }
    if (takeAnswers({ typed: $('#typed').value })) {
      keepEdits(); $('#paste-box').hidden = true; $('#paste').setAttribute('aria-expanded', 'false'); }
    $('#found').scrollIntoView({ block: 'center' });
  });
  form.code.addEventListener('change', () => { code = form.code.value || null; takeAnswers(lastKey); });
  $('#cancel').addEventListener('click', () => {
    if (jobs.length < 2) { if (!saved) clearUnfinished(); leaveTo(root, `#/luyen?mon=${subject}`); return; }
    closeJob();
    drawBatch();
    showForm(false);
  });

  $('#missing').addEventListener('click', () => {
    const pad = root.querySelector(`[data-answer="${slots().findIndex((s) => !s.done)}"]`);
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
    if (!pieces.length) { toast('Đề chưa có câu nào. Hãy bấm vào trang để đánh dấu từng câu.', true); return; }
    if (list.length !== pieces.length) { showSum(); toast(`${$('#sum').textContent} Hãy sửa lại số câu mỗi phần.`, true); $('.counts input').focus(); return; }
    const open = list.filter((s) => !s.done).length;
    if (open && !(await ask(`Còn ${open} câu chưa có đáp án. Lưu đề trước rồi điền đáp án sau?`, 'Lưu đề'))) return;
    const pack = await savePack(makePack());
    if (!pack) return;
    const graded = saved ? await gradeWaiting() : 0;
    toast(`${saved ? `Đã lưu thay đổi.${graded ? ` App vừa chấm ${graded} câu bạn đã làm.` : ''}` : `Đã thêm đề ${pack.questions.length} câu.`}${open ? ` Còn ${open} câu chờ đáp án.` : ''}`);
    if (jobs.length > 1) {
      job.title = pack.title;
      summary();
      Object.assign(job, { saved: true, skip: false });
      closeJob();
      if (jobs.some((j) => j.raw && !j.saved && !j.skip)) { drawBatch(); showForm(false); return; }
    }
    if (!saved) await clearUnfinished();
    leaveTo(root, `#/luyen?mon=${subject}`);
  });

  if (params.has('nhan')) {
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
  return () => { gone = true; freePages(pages); showKeyPhotos([]); };
}
