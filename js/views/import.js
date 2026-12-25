// Adds an exam from a PDF or photos: cut it into questions, read or type the answer key, save. Every guess can be changed.
// With ?id= it edits the answers, topics and levels of an exam added this way.
import * as db from '../db.js';
import { PARTS, PART_ORDER, SUBJECTS } from '../exam-format.js';
import { SHOW, isAnswered, readChoices, readShorts, readTrueFalse, showTrueFalse } from '../answer-key.js';
import { findAnswers, paperCode } from '../answer-reader.js';
import { importFile } from '../backup.js';
import { ask, esc, num, options, toast } from '../html.js';
import { LEVELS, getLevels, keyOf, rateExam, setLevel, shiftLevel } from '../level.js';
import { guessLevel } from '../level-guess.js';
import { takeMarkedOptions } from '../marked-options.js';
import { planParts } from '../paper-parts.js';
import { cutQuestions, drawStrips, readPdf, readPdfLines, readPhotos, sortMarks } from '../paper-pages.js';
import { checkPack, PACK_FORMAT } from '../pack.js';
import { answerInputs } from '../question.js';
import { guessTopic } from '../topic-guess.js';

const officialCount = (subject) => PART_ORDER.reduce((sum, p) => sum + SUBJECTS[subject].parts[p].count, 0);
const pieceUrl = new WeakMap();     // cut pictures, drawn once per piece

export async function importView(root, params) {
  const saved = params.get('id') ? await db.get('packs', params.get('id')) : null;
  if (params.get('id') && !saved?.questions.every((q) => q.inImage)) { location.replace('#/luyen'); return undefined; }
  let subject = saved?.subject || (SUBJECTS[params.get('mon')] ? params.get('mon') : 'toan');
  let pages = [];
  let marks = [];
  const overrides = saved ? await getLevels() : {};
  // hand: the level the user picked. guess: the app's own, one level or four for a true/false question.
  let pieces = saved ? saved.questions.map((q) => ({
    image: q.image, topic: q.topic, byHand: !!q.topicByHand, explain: q.explain, hand: overrides[keyOf(saved.id, q.id)] || (q.guessed ? null : q.level),
    guess: q.part === 'truefalse' ? (q.statements.every((s) => s.level) ? q.statements.map((s) => s.level) : null) : q.level,
  })) : [];
  let busy = false;
  let pdf = null;                 // the paper, kept to read it again for another subject
  let keyText = [];               // text of the paper, or of a separate answer file
  let marked = null;              // letters that stood out in the paper itself
  let code = null;                // "Mã đề" of this paper
  let doubts = new Set();
  // Where each answer came from. It only counts while the answer is still the same.
  const origin = new Map();
  const oldKey = Object.fromEntries(PART_ORDER.map((part) => [part, saved ? saved.questions.filter((q) => q.part === part).map((q) => (part === 'truefalse' ? q.statements.map((s) => s.answer ?? null) : q.answer || null)) : []]));
  if (saved) PART_ORDER.forEach((part) => saved.questions.filter((q) => q.part === part).forEach((q, i) => { if (q.answerBy) origin.set(`${part}-${i + 1}`, { by: q.answerBy, value: JSON.stringify(oldKey[part][i]) }); }));

  // How many questions each part has, and their numbers there. The answers are filed under those names, so a question found later gets its own.
  let numbers = Object.fromEntries(PART_ORDER.map((part) => [part, oldKey[part].map((_, i) => i + 1)]));
  let numbered = false;
  let countsByHand = false;
  let known = new Map();
  const nameOf = (part, place) => `${part}-${numbers[part][place] ?? place + 1}`;
  const isGiven = (part, value) => (part === 'truefalse' ? !!value?.some((v) => v !== null) : (value ?? null) !== null);

  root.innerHTML = `<main class="inner">
    <h1>${saved ? 'Sửa đề' : 'Nhập đề'}</h1>
    <form id="form" class="stack">
      <div class="filters">
        ${saved ? '' : `<label class="field">Môn<select name="subject">${options(Object.entries(SUBJECTS).map(([id, s]) => [id, s.name]), subject)}</select></label>`}
        <label class="field">Tên đề<input name="title" maxlength="80" required value="${esc(saved?.title)}" placeholder="Ví dụ: Sở Hà Nội lần 1, 2027"></label>
      </div>
      ${saved ? '' : `<section><h2>1. Chọn đề</h2>
        <p class="hint">File PDF là tốt nhất, app tự cắt từng câu và đọc đáp án có trong file. File Word thì lưu thành PDF trước. Ảnh chụp thì bạn tự đánh dấu từng câu.</p>
        <div class="row"><label class="btn" for="paper">Chọn PDF hoặc ảnh</label><input class="sr" id="paper" type="file" accept="application/pdf,image/*" multiple>
        <label class="btn text" for="json">Tôi có tệp đề của app</label><input class="sr" id="json" type="file" accept=".json,.txt,application/json,text/plain" multiple></div>
        <p id="reading" class="note" role="status" hidden></p></section>
      <section id="cut" hidden><h2>2. Kiểm tra chỗ cắt</h2>
        <p class="hint">Mỗi vạch là chỗ bắt đầu một câu. Bấm vào trang để thêm vạch ngay phía trên câu hỏi, bấm vào nhãn để xóa vạch.</p>
        <p id="count" class="note" aria-live="polite"></p><div id="pages"></div></section>`}
      <section id="key" ${saved ? '' : 'hidden'}><h2>${saved ? 'Đáp án' : '3. Đáp án'}</h2>
        <p id="found" class="note" role="status" hidden></p>
        ${saved ? '' : `<div class="row"><label class="btn quiet" for="keyfile">Đọc đáp án từ file PDF khác</label><input class="sr" id="keyfile" type="file" accept="application/pdf"></div>
        <label class="field" id="codes" hidden>Mã đề của bạn<select name="code"></select></label>`}
        <p class="hint">Gõ hoặc dán cả dãy ở đây, hoặc sửa từng câu ở phần dưới. Dấu ? là câu chưa có đáp án.</p><div class="stack">
        ${saved ? '' : `<div class="filters counts">${PART_ORDER.map((part) => `<label class="field">Số câu ${PARTS[part]}<input type="number" name="count-${part}" min="0" max="99" inputmode="numeric"></label>`).join('')}</div><p id="sum" class="note" role="status" hidden></p>`}
        <label class="field">${PARTS.choice}<input name="choice" autocomplete="off" autocapitalize="characters" placeholder="BACDADBCBDAC" value="${SHOW.choice(oldKey.choice)}"><small data-for="choice"></small></label>
        <label class="field">${PARTS.truefalse}<input name="truefalse" autocomplete="off" placeholder="ĐSĐĐ ĐSĐS SĐSĐ ĐĐSS" value="${SHOW.truefalse(oldKey.truefalse)}"><small data-for="truefalse"></small></label>
        <label class="field">${PARTS.short}, cách nhau bằng dấu chấm phẩy<input name="short" autocomplete="off" placeholder="4,8; 0,88; 540; 21; 13; 2,4" value="${esc(SHOW.short(oldKey.short))}"><small data-for="short"></small></label></div></section>
      <section id="check" ${saved ? '' : 'hidden'}><h2>${saved ? 'Từng câu' : '4. Xem lại từng câu'}</h2>
        <p class="hint">${saved ? 'Đổi đáp án không làm thay đổi điểm các bài đã nộp.' : 'Bấm vào từng câu để sửa. Chuyên đề và độ khó do app đoán theo vị trí câu và từ ngữ trong đề.'}</p><p id="rating" aria-live="polite"></p><div id="questions"></div></section>
      <div class="row" id="save" ${saved ? '' : 'hidden'}><button class="btn">Lưu đề</button><a class="btn quiet" href="#/luyen?mon=${subject}">Hủy</a></div>
    </form></main>`;

  const form = root.querySelector('#form');
  const $ = (s) => root.querySelector(s);

  function buildQuestions(list) {
    return list.map((slot, i) => {
      const piece = pieces[i];
      const guess = guessOf(piece, slot);
      const base = { id: String(i + 1), part: slot.part, topic: piece.topic, stem: '', explain: slot.by === 'claude' ? piece.explain : '', image: null, inImage: true, guessed: !piece.hand, topicByHand: !!piece.byHand, unsolved: !slot.done, answerBy: slot.by };
      if (slot.part !== 'truefalse') return { ...base, level: piece.hand || guess, answer: slot.answer ?? '' };
      return { ...base, level: null, statements: slot.answer.map((answer, k) => ({ text: '', answer, level: shiftLevel(guess[k], Math.max(...guess), piece.hand) })) };
    });
  }

  function readKey() {
    const tf = readTrueFalse(form.truefalse.value);
    return { choice: readChoices(form.choice.value), truefalse: tf.groups, rest: tf.rest, short: readShorts(form.short.value) };
  }

  // Every question with its part, its place in that part, its answer and where that came from.
  function slots() {
    return PART_ORDER.flatMap((part) => readKey()[part].map((answer, place, all) => {
      const name = nameOf(part, place);
      const from = origin.get(name);
      return { name, part, place, answer, count: all.length, done: isAnswered(part, answer), by: from?.value === JSON.stringify(answer) ? from.by : null };
    }));
  }
  const guessOf = (piece, slot) => piece.guess ?? guessLevel(subject, slot.part, slot.place, slot.count, piece.words);
  const wholeLevel = (piece, slot) => piece.hand || Math.max(...[guessOf(piece, slot)].flat());

  function drawKey() {
    const key = readKey();
    const list = slots();
    PART_ORDER.forEach((part) => {
      const mine = list.filter((s) => s.part === part);
      root.querySelector(`[data-for=${part}]`).textContent = `Có đáp án ${mine.filter((s) => s.done).length}/${numbers[part].length} câu${part === 'truefalse' && key.rest ? `, câu cuối mới có ${key.rest} ý` : ''}`;
    });
    root.querySelectorAll('[data-label]').forEach((el) => {
      const i = Number(el.dataset.label);
      const slot = list[i];
      if (!slot) { el.textContent = 'chưa rõ phần thi'; return; }
      const answer = slot.done || slot.part === 'truefalse' && slot.answer.some((v) => v !== null) ? `đáp án ${slot.part === 'truefalse' ? showTrueFalse([slot.answer]) : slot.answer}` : 'chưa có đáp án';
      const note = doubts.has(slot.name) ? 'Cần xem lại, file ghi hai đáp án khác nhau' : { file: 'Đọc từ file', claude: 'Claude giải' }[slot.by] || '';
      el.innerHTML = `${esc(`${PARTS[slot.part]}, ${answer}`)}<small>${esc([LEVELS[wholeLevel(pieces[i], slot)], note].filter(Boolean).join('. '))}</small>`;
    });
    if (!pieces.length) return;
    const rated = list.length === pieces.length && rateExam({ id: '', subject, questions: buildQuestions(list) });
    $('#rating').innerHTML = rated ? `Độ khó cả đề: <b class="rating">${rated.name} ${num(rated.score)}/10</b>` : '';
  }

  // Draws the answer and level controls again. Not needed after a click on one of them.
  function drawControls() {
    const list = slots();
    root.querySelectorAll('[data-answer]').forEach((box) => {
      const i = Number(box.dataset.answer);
      const slot = list[i];
      if (!slot) { box.innerHTML = ''; return; }
      const blank = { part: slot.part, inImage: true, options: ['', '', '', ''], statements: Array(4).fill({ text: '' }) };
      box.innerHTML = answerInputs(blank, slot.answer).replaceAll('name="', `name="q${i}-`).replace('id="short"', `data-short="${i}"`);
      const guess = Math.max(...[guessOf(pieces[i], slot)].flat());
      root.querySelector(`[data-level="${i}"]`).innerHTML = `<option value="">App đoán: ${LEVELS[guess]}</option>${options(Object.entries(LEVELS), pieces[i].hand ? String(pieces[i].hand) : '')}`;
    });
    drawKey();
  }

  function setAnswer(i, change) {
    const key = readKey();
    const { part, place, name } = slots()[i];
    key[part][place] = change(key[part][place]);
    form[part].value = SHOW[part](key[part]);
    doubts.delete(name);
    drawKey();
  }

  function drawQuestions() {
    const topics = Object.entries(SUBJECTS[subject].topics);
    $('#questions').innerHTML = pieces.map((p, i) => `<details class="qa"><summary><b>Câu ${i + 1}</b><span data-label="${i}"></span></summary>
      <div class="body"><div data-image="${i}"></div><div data-answer="${i}"></div><div class="filters">
        <label class="field">Độ khó<select data-level="${i}"></select></label>
        <label class="field">Chuyên đề<select data-topic="${i}">${options(topics, p.topic)}</select></label></div></div></details>`).join('');
    root.querySelectorAll('#questions details').forEach((d) => d.addEventListener('toggle', () => {
      const box = d.querySelector('[data-image]');
      if (d.open && !box.innerHTML) box.innerHTML = `<img class="figure" src="${esc(imageOf(pieces[Number(box.dataset.image)]) || '')}" alt="Câu hỏi đã cắt">`;
    }));
    drawControls();
  }

  // Every question has a place in its row: "?" until it has an answer. Answers beyond the last question stay, so nothing typed is lost.
  function fitRows() {
    const key = readKey();
    PART_ORDER.forEach((part) => {
      if (part === 'truefalse' && key.rest) return;
      const list = key[part];
      let length = list.length;
      while (length > numbers[part].length && !isGiven(part, list[length - 1])) length -= 1;
      form[part].value = SHOW[part](Array.from({ length: Math.max(length, numbers[part].length) }, (_, i) => list[i] ?? null));
    });
  }

  function planRows() {
    const before = readKey();
    PART_ORDER.forEach((part) => before[part].forEach((value, i) => { if (numbers[part][i]) known.set(nameOf(part, i), value); }));
    const wasNumbered = numbered;
    const sum = PART_ORDER.reduce((n, part) => n + numbers[part].length, 0);
    let gaps = [];
    if (!countsByHand || sum !== pieces.length) {
      countsByHand = false;
      ({ numbers, numbered, gaps } = planParts(pieces.map((p) => p.mark), SUBJECTS[subject].parts));
    }
    if (numbered || wasNumbered) PART_ORDER.forEach((part) => { form[part].value = SHOW[part](numbers[part].map((_, i) => known.get(nameOf(part, i)) ?? null)); });
    else fitRows();
    PART_ORDER.forEach((part) => { form[`count-${part}`].value = numbers[part].length; });
    showSum();
    return gaps;
  }

  function showSum() {
    const sum = PART_ORDER.reduce((n, part) => n + numbers[part].length, 0);
    $('#sum').hidden = sum === pieces.length;
    $('#sum').textContent = `Ba phần cộng lại ${sum} câu, đề đang có ${pieces.length} câu.`;
    return sum === pieces.length;
  }

  // Puts the answers found in a file into the form. Answers it does not have stay as they are.
  function takeAnswers() {
    const parts = SUBJECTS[subject].parts;
    const result = findAnswers(keyText, parts, code);
    const key = readKey();
    const got = { choice: 0, truefalse: 0, short: 0 };
    PART_ORDER.forEach((part) => {
      const list = result[part].map((value, i) => value ?? null);
      if (part === 'choice') marked?.forEach((letter, i) => { const at = (numbers.choice[i] ?? i + 1) - 1; if (letter) list[at] ??= letter; });
      list.forEach((value, i) => {
        if (value === null) return;
        got[part] += 1;
        const place = numbered ? numbers[part].indexOf(i + 1) : i;
        if (place >= 0) key[part][place] = value;
        known.set(`${part}-${i + 1}`, value);
        origin.set(`${part}-${i + 1}`, { by: 'file', value: JSON.stringify(value) });
      });
      form[part].value = SHOW[part](Array.from({ length: Math.max(key[part].length, numbers[part].length) }, (_, i) => key[part][i] ?? null));
    });
    doubts = result.doubts;
    const total = got.choice + got.truefalse + got.short;
    const pickCode = result.codes.length > 1 && !result.codes.includes(code);
    $('#codes').hidden = result.codes.length < 2;
    form.code.innerHTML = `<option value="">Chọn mã đề</option>${options(result.codes.map((c) => [c, c]), code || '')}`;
    const missing = slots().map((s, i) => (s.done ? 0 : i + 1)).filter(Boolean);
    const say = $('#found');
    say.hidden = false;
    say.textContent = pickCode ? 'File có đáp án của nhiều mã đề. Hãy chọn mã đề của bạn.'
      : !total ? 'Không thấy đáp án trong file này. Bạn có thể chọn file đáp án riêng, tự gõ, hoặc cứ lưu đề rồi nhờ Claude giải.'
        : `Đã đọc được ${total} đáp án từ file.${missing.length ? ` Chưa có đáp án: câu ${missing.join(', ')}.` : ''}${doubts.size ? ` Có ${doubts.size} câu cần xem lại vì file ghi hai đáp án khác nhau.` : ''}`;
    drawControls();
  }
  function imageOf(piece) {
    if (piece.image) return piece.image;
    if (!pieceUrl.has(piece)) pieceUrl.set(piece, drawStrips(piece.strips));
    return pieceUrl.get(piece);
  }

  // Choices made by hand stay with the question that starts at the same mark.
  function recut() {
    const chosen = new Map(pieces.map((p) => [p.mark, p]));
    const starts = sortMarks(marks).filter((m) => m.kind === 'question');
    pieces = cutQuestions(pages, marks).map((p, i) => {
      const old = chosen.get(starts[i]);
      return { ...p, mark: starts[i], topic: old?.byHand ? old.topic : guessTopic(subject, p.words), byHand: old?.byHand, hand: old?.hand || null, guess: null };
    });
    const want = officialCount(subject);
    const gaps = planRows();
    $('#count').textContent = `Đang có ${pieces.length} câu${pieces.length === want ? ', đủ một đề.' : `. Đề ${SUBJECTS[subject].name} đầy đủ có ${want} câu.`}${gaps.length ? ` Có thể sót: ${gaps.map((g) => `câu ${g.n} phần ${PARTS[g.part]}`).join(', ')}. Kéo tới chỗ đó và bấm vào trang để thêm vạch.` : ''}`;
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
    const holder = $('#pages');
    holder.replaceChildren(...pages.map((page, p) => {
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
    ['#cut', '#key', '#check', '#save'].forEach((s) => { $(s).hidden = false; });
    drawMarks();
    recut();
  }

  if (saved) { drawQuestions(); } else {
    form.subject.addEventListener('change', async () => {
      const wanted = officialCount(subject);
      subject = form.subject.value;
      if (!pages.length) return;
      if (pdf && officialCount(subject) > wanted) { await readPaper([pdf]); return; }     // reading stopped after the last question of the other subject
      clearAnswers();
      recut();
      if (keyText.length) takeAnswers();
    });
    const clearAnswers = () => { PART_ORDER.forEach((part) => { form[part].value = ''; }); known = new Map(); origin.clear(); countsByHand = false; };
    async function readPaper(files) {
      busy = true;
      form.subject.disabled = true;
      const status = $('#reading');
      const say = (text) => { status.hidden = !text; status.textContent = text; };
      say('Đang mở tệp…');
      try {
        pdf = files.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
        const read = pdf ? await readPdf(pdf, SUBJECTS[subject].parts, (n, total) => say(`Đang đọc trang ${n}/${total}…`)) : await readPhotos(files);
        pages = read.pages;
        marks = read.marks;
        if (!form.title.value && pdf) form.title.value = pdf.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').slice(0, 80);
        clearAnswers();
        doubts = new Set();
        keyText = read.text;
        code = paperCode(keyText);
        const found = takeMarkedOptions(pages, sortMarks(marks), SUBJECTS[subject].parts.choice.count);
        marked = found.some(Boolean) ? found : null;
        showPages();
        $('#found').hidden = true;
        if (pdf) takeAnswers();
        say(!marks.length ? 'App không tự cắt được đề này. Hãy bấm vào trang để đánh dấu chỗ bắt đầu từng câu.' : read.cutShort ? 'Tệp dài quá 24 trang nên app chỉ đọc phần đầu.' : '');
      } catch (error) {
        console.error(error);
        say('');
        toast(error?.name === 'PasswordException' ? 'File PDF này có mật khẩu nên app không mở được.' : navigator.onLine ? 'Không đọc được tệp này. Hãy thử file PDF khác hoặc ảnh JPG, PNG.' : 'Lần đầu đọc PDF cần có mạng. Hãy thử lại khi có mạng.', true);
      }
      busy = false;
      form.subject.disabled = false;
    }
    $('#paper').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      e.target.value = '';
      if (!files.length || busy) return;
      if (files.some((f) => /\.docx?$/i.test(f.name))) { toast('App chưa đọc được file Word. Hãy mở file đó, lưu thành PDF rồi chọn file PDF.', true); return; }
      if (pages.length && !(await ask('Bỏ đề đang nhập và đọc tệp mới?', 'Đọc tệp mới', true))) return;
      await readPaper(files);
    });
    $('#keyfile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || busy) return;
      busy = true;
      try {
        keyText = await readPdfLines(file);
        marked = null;
        takeAnswers();
      } catch (error) {
        console.error(error);
        toast('Không đọc được file đáp án này. Hãy thử file PDF khác hoặc gõ tay.', true);
      }
      busy = false;
    });
    form.code.addEventListener('change', () => { code = form.code.value || null; takeAnswers(); });
    $('#json').addEventListener('change', async (e) => {
      const results = [];
      for (const file of e.target.files) results.push(await importFile(file));
      e.target.value = '';
      toast(results.map((r) => r.message).join(' '), results.some((r) => !r.ok));
      if (results.every((r) => r.ok)) location.hash = '#/luyen';
    });
    drawKey();
  }

  form.addEventListener('input', (e) => {
    if (PART_ORDER.includes(e.target.name)) drawControls();
    if (e.target.dataset.short) setAnswer(Number(e.target.dataset.short), () => e.target.value.replace(/;/g, '').trim() || null);
  });
  form.addEventListener('change', (e) => {
    if (PART_ORDER.includes(e.target.name)) { fitRows(); drawControls(); }
    if (e.target.name?.startsWith('count-')) {
      const part = e.target.name.slice(6);
      const count = Math.min(99, Math.max(0, Math.round(Number(e.target.value)) || 0));
      e.target.value = count;
      numbers = Object.fromEntries(PART_ORDER.map((p) => [p, Array.from({ length: p === part ? count : numbers[p].length }, (_, i) => i + 1)]));
      numbered = false;
      countsByHand = true;
      fitRows();
      showSum();
      drawControls();
    }
    const { topic, level } = e.target.dataset;
    if (topic) Object.assign(pieces[Number(topic)], { topic: e.target.value, byHand: true });
    if (level) { pieces[Number(level)].hand = Number(e.target.value) || null; drawKey(); }
    const picked = /^q(\d+)-(choice|s([0-3]))$/.exec(e.target.name);
    if (picked) setAnswer(Number(picked[1]), (old) => (picked[3] ? old.map((v, i) => (i === Number(picked[3]) ? e.target.value === 'true' : v)) : e.target.value));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fitRows();
    const key = readKey();
    const list = slots();
    if (!pieces.length) { toast('Đề chưa có câu nào. Hãy chọn tệp và đánh dấu từng câu.', true); return; }
    if (key.rest) { toast('Phần Đúng/Sai còn thiếu ý. Mỗi câu cần đủ 4 chữ Đ hoặc S.', true); form.truefalse.focus(); return; }
    if (list.length !== pieces.length) { if (!saved && !showSum()) { toast($('#sum').textContent + ' Hãy sửa lại số câu mỗi phần.', true); $('.counts input').focus(); } else toast(`Đề có ${pieces.length} câu nhưng bạn điền tới ${list.length} đáp án. Hãy bỏ bớt đáp án thừa.`, true); return; }
    const open = list.filter((s) => !s.done).length;
    if (open && !(await ask(`Còn ${open} câu chưa có đáp án. Lưu đề trước, rồi nhờ Claude giải hoặc tự điền sau?`, 'Lưu đề'))) return;
    const raw = {
      format: PACK_FORMAT, id: saved?.id || `de-${db.newId()}`, subject, title: form.title.value.trim(), source: saved?.source || '',
      questions: buildQuestions(list).map((q, i) => ({ ...q, image: imageOf(pieces[i]) })),
    };
    const { pack, errors } = checkPack(raw);
    if (!pack) { toast(errors.slice(0, 3).join('. '), true); return; }
    // The mistake book keeps its own copy of each question, so it gets the corrected answers too.
    const fresh = new Map(pack.questions.map((q) => [`${pack.id}/${q.id}`, q]));
    const cards = saved ? (await db.all('cards')).filter((c) => fresh.has(c.id)).map((c) => ({ ...c, question: fresh.get(c.id), topic: fresh.get(c.id).topic, part: fresh.get(c.id).part, updatedAt: Date.now() })) : [];
    try {
      await db.commit({ put: { packs: [{ ...pack, addedAt: saved?.addedAt || Date.now(), updatedAt: Date.now() }], cards } });
      if (saved) for (const q of pack.questions) if (overrides[keyOf(pack.id, q.id)]) await setLevel(keyOf(pack.id, q.id), null);     // now part of the paper itself
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return; }
    pages = [];
    toast(`${saved ? 'Đã lưu thay đổi.' : `Đã thêm đề ${pack.questions.length} câu.`}${open ? ` Còn ${open} câu chờ đáp án.` : ''}`);
    location.hash = `#/luyen?mon=${subject}`;
  });
  return undefined;
}
