// Marks an exam done on paper: photos to look at, two rows of answers per part, and the score as they are filled in.
import { subjectEntries, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, PART_ORDER, SUBJECTS, isFullExam } from '../exam-format.js';
import { localDate } from '../dates.js';
import { esc, figure, num, options, pageHead, toast } from '../html.js';
import { icon } from '../icons.js';
import { leaveTo } from '../places.js';
import { isDaily } from '../daily.js';
import { keyOf } from '../level.js';
import { followOff, getOff } from '../off.js';
import { isSolved } from '../pack.js';
import { matchAnswers, promptFor, readReply, rightAnswer, showAnswer } from '../paper-work.js';
import { cropPhotos } from '../crop.js';
import { shrink } from '../photo.js';
import { savePaper } from '../runs.js';
import { isBlank, outOfTen, scoreQuestion, totalOf } from '../scoring.js';

const DRAFT = 'cham-bai';     // typed text only, so a trip to the Claude app loses nothing
const HINTS = { choice: 'BACDADBCBDAC', truefalse: 'ĐSĐĐ ĐSĐS SĐSĐ ĐĐSS', short: '4,8; 0,88; 540; 21; 13; 2,4' };
const PHOTO_SIDE = 2000;

export async function gradeView(root, params) {
  const [allPacks, off] = await Promise.all([db.all('packs'), getOff()]);
  const packs = allPacks.filter((p) => isSolved(p) && !isDaily(p)).sort((a, b) => b.addedAt - a.addedAt);
  let draft = {};
  try { draft = JSON.parse(sessionStorage.getItem(DRAFT)) || {}; } catch { /* a broken draft is no draft */ }
  const asked = packs.find((p) => p.id === params.get('de'));
  if (asked && draft.pack !== asked.id) draft = { pack: asked.id };
  let subject = asked?.subject || (Object.hasOwn(SUBJECTS, draft.subject || '') ? draft.subject : subjectOf(params));
  let photos = [];

  root.innerHTML = `<main class="inner">${pageHead('Chấm bài làm giấy', [`#/luyen?mon=${subject}`, 'Luyện đề'])}
    <form id="form" class="stack">
      <section class="panel"><h2>1. Đề đã làm</h2><div class="filters">
        <label class="field">Môn<select name="subject">${options(subjectEntries(subject), subject)}</select></label>
        <label class="field">Ngày làm<input name="on" type="date" max="${localDate()}" value="${esc(draft.on || localDate())}" required></label>
        <label class="field full">Đề<select name="pack"></select></label>
        <label class="field full" id="named">Tên đề<input name="title" maxlength="80" value="${esc(draft.title)}" placeholder="Ví dụ: Đề thi thử lần 1 của trường"></label></div>
        <p class="hint" id="kind"></p></section>
      <section class="panel"><h2>2. Ảnh bài làm</h2>
        <p class="hint" id="what"></p>
        <div class="row"><label class="btn" for="photos">${icon('camera')}Chụp hoặc chọn ảnh</label><input class="sr" id="photos" type="file" accept="image/*" multiple><button type="button" class="btn quiet" id="ask-claude">Nhờ Claude đọc ảnh</button><button type="button" class="btn text" id="clear" hidden>Bỏ ảnh</button></div>
        <p class="hint">App không tự đọc được chữ viết tay. Bạn nhìn ảnh rồi gõ đáp án ở bước 3, hoặc gửi ảnh cho Claude đọc rồi dán câu trả lời vào đây.</p>
        <div id="shots"></div>
        <label class="field">Câu trả lời của Claude<textarea name="reply" rows="3" placeholder="Dán vào đây, app tự điền bước 3"></textarea></label></section>
      <section class="panel" id="rows"><h2>3. Đáp án</h2><p class="hint">Câu bỏ trống ghi dấu ?.</p><div class="stack">${PART_ORDER.map((part) => `<fieldset class="pair"><legend>${PARTS[part]}</legend><div class="filters">
        ${[['mine', 'Bài làm'], ['key', 'Đáp án']].map(([side, name]) => `<label class="field" data-side="${side}">${name}<input name="${side}-${part}" autocomplete="off"${part === 'choice' ? ' autocapitalize="characters"' : ''} value="${esc(draft[`${side}-${part}`])}" placeholder="${HINTS[part]}"></label>`).join('')}</div></fieldset>`).join('')}</div></section>
      <section class="panel" id="check"><h2>4. Kiểm tra rồi lưu</h2><p id="total" class="note" role="status"></p><div id="answers"></div></section>
      <div class="row"><button class="btn">Chấm và lưu điểm</button><a class="btn quiet" data-cancel href="#/luyen?mon=${subject}">Hủy</a><a class="btn text" href="#/diem-giay?mon=${subject}">Chỉ ghi điểm</a></div>
    </form></main>`;

  const form = root.querySelector('#form');
  const $ = (s) => root.querySelector(s);
  const packNow = () => packs.find((p) => p.id === form.pack.value) || null;
  const texts = () => Object.fromEntries(['mine', 'key'].map((side) => [side, Object.fromEntries(PART_ORDER.map((part) => [part, form[`${side}-${part}`].value]))]));
  const countsOf = (pack) => Object.fromEntries(PART_ORDER.map((part) => [part, pack.questions.filter((q) => q.part === part).length]));

  function drawPacks(chosen) {
    form.pack.innerHTML = `<option value="">Đề ngoài app</option>${options(packs.filter((p) => p.subject === subject).map((p) => [p.id, p.title]), chosen)}`;
  }

  function drawKind() {
    const pack = packNow();
    $('#named').hidden = !!pack;
    root.querySelectorAll('[data-side=key]').forEach((el) => { el.hidden = !!pack; });
    root.querySelectorAll('.pair').forEach((el, i) => { el.hidden = !!pack && !countsOf(pack)[PART_ORDER[i]]; });
    $('#kind').textContent = pack ? 'Đáp án lấy từ đề trong app. Câu sai tự vào sổ lỗi sai kèm câu hỏi.'
      : 'Nếu có file đề (PDF hoặc Word), hãy Nhập đề trước rồi chọn đề đó ở đây: câu sai sẽ tự vào sổ lỗi sai kèm câu hỏi.';
    $('#what').textContent = pack ? 'Chụp rõ phần bạn ghi đáp án.' : 'Chụp rõ phần bạn ghi đáp án và cả bảng đáp án của đề.';
  }

  function draw() {
    const pack = packNow();
    const { items, problems } = matchAnswers(texts(), pack);
    const done = items.some((i) => !isBlank(i.question, i.answer));
    const scored = items.map((i) => ({ ...i, ...scoreQuestion(subject, i.question, i.answer), isOff: !!pack && off.has(keyOf(pack.id, i.question.id)) }));
    const counted = scored.filter((i) => !i.isOff);
    const total = $('#total');
    total.textContent = problems.length ? problems.join(' ') : !items.length ? 'Điền bài làm và đáp án để xem điểm.' : !done ? `Đề có ${items.length} câu. Điền bài làm của bạn để xem điểm.`
      : `${num(outOfTen(totalOf(counted)))} điểm, đúng ${counted.filter((i) => i.correct).length}/${counted.length} câu.${counted.length < items.length ? ` ${items.length - counted.length} câu không tính điểm.` : ''}${isFullExam(subject, items.map((i) => i.question)) ? '' : ` Đề chưa đủ số câu của đề ${SUBJECTS[subject].name} nên điểm không tính vào tổng điểm.`}`;
    $('#answers').innerHTML = done ? PART_ORDER.map((part) => {
      const mine = scored.filter((i) => i.question.part === part);
      return mine.length ? `<table class="parts compare"><caption>${PARTS[part]}</caption><thead><tr><th>Câu</th><th>Bài làm</th><th>Đáp án</th><th>Điểm</th></tr></thead><tbody>${mine.map((i) => `<tr><td>${i.place}</td><td${i.correct ? '' : ' class="lost"'}>${isBlank(i.question, i.answer) ? 'bỏ trống' : esc(showAnswer(part, i.answer))}</td><td>${esc(showAnswer(part, rightAnswer(i.question)))}</td><td>${i.isOff ? 'không tính' : `${num(i.points)}/${num(i.max)}`}</td></tr>`).join('')}</tbody></table>` : '';
    }).join('') : '';
    return { pack, items, problems, done };
  }

  const keepDraft = () => {
    const data = { subject, pack: form.pack.value, title: form.title.value, on: form.on.value };
    PART_ORDER.forEach((part) => ['mine', 'key'].forEach((side) => { data[`${side}-${part}`] = form[`${side}-${part}`].value; }));
    try { sessionStorage.setItem(DRAFT, JSON.stringify(data)); } catch { /* private mode: the page still works */ }
  };

  function drawPhotos() {
    $('#shots').innerHTML = photos.map((p, i) => figure(p.url, `Ảnh bài làm ${i + 1}`)).join('');
    $('#clear').hidden = !photos.length;
  }

  drawPacks(draft.pack);
  drawKind();
  draw();

  form.addEventListener('input', (e) => {
    if (e.target.name === 'reply') {
      const { mine, key } = readReply(form.reply.value);
      const sides = packNow() ? { mine } : { mine, key };
      let filled = 0;
      for (const [side, rows] of Object.entries(sides)) for (const [part, value] of Object.entries(rows)) { form[`${side}-${part}`].value = value; filled += 1; }
      if (filled) toast('Đã điền vào bước 3. Bạn xem lại với ảnh nhé.');
    }
    draw();
    keepDraft();
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'subject') { subject = form.subject.value; drawPacks(''); }
    if (['subject', 'pack'].includes(e.target.name)) { drawKind(); draw(); keepDraft(); }
    if (e.target.name === 'reply' && form.reply.value.trim() && !Object.values(readReply(form.reply.value)).some((rows) => Object.keys(rows).length)) toast('Không đọc được câu trả lời này. Hãy chép cả đoạn có các dòng Phần 1, Phần 2, Phần 3.', true);
  });

  $('#photos').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    let cropped = null;
    try { cropped = files.length ? await cropPhotos(files) : null; } catch { toast('Có ảnh không đọc được. Hãy thử ảnh JPG hoặc PNG.', true); }
    for (const file of cropped || []) {
      try {
        const url = await shrink(file, PHOTO_SIDE);
        photos.push({ url, file: new File([await (await fetch(url)).blob()], `bai-lam-${photos.length + 1}.jpg`, { type: 'image/jpeg' }) });
      } catch { toast('Có ảnh không đọc được. Hãy thử ảnh JPG hoặc PNG.', true); }
    }
    drawPhotos();
  });
  $('#clear').addEventListener('click', () => { photos = []; drawPhotos(); });

  // Copies the request. A phone then offers to pass the photos on, so the Claude app can be picked there.
  $('#ask-claude').addEventListener('click', async () => {
    const pack = packNow();
    const text = promptFor(subject, pack && countsOf(pack));
    let copied = true;
    try { await navigator.clipboard.writeText(text); } catch { copied = false; }
    const files = photos.map((p) => p.file);
    if (files.length && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files, text })) {
      try { await navigator.share({ files, text }); } catch (error) { if (error.name !== 'AbortError') console.warn('Sharing failed:', error.message); }
    }
    if (copied) toast('Đã chép lời nhắn. Mở Claude, dán lời nhắn, gửi kèm ảnh, rồi chép câu trả lời về đây.');
    else { form.reply.value = text; form.reply.focus(); form.reply.select(); toast('Trình duyệt không cho chép tự động. Hãy chép đoạn đang được chọn rồi gửi Claude kèm ảnh.', true); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { pack, items, problems, done } = draw();
    if (problems.length) { toast(problems[0], true); return; }
    if (!items.length) { toast('Chưa có đáp án của đề để chấm.', true); form['key-choice'].focus(); return; }
    if (!done) { toast('Bạn chưa điền bài làm.', true); form['mine-choice'].focus(); return; }
    const button = form.querySelector('button.btn:not([type])');
    button.disabled = true;
    try {
      const attempt = await savePaper({ subject, title: pack?.title || form.title.value.trim() || 'Đề giấy', on: form.on.value, pack, items });
      sessionStorage.removeItem(DRAFT);
      leaveTo(root, `#/ket-qua?id=${encodeURIComponent(attempt.id)}`);
    } catch (error) { console.error(error); button.disabled = false; toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); }
  });
  return followOff(off, draw);
}
