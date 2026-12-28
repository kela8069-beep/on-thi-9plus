import * as db from '../db.js';
import { shownSubjects, subjectOf } from '../chosen.js';
import { SUBJECTS } from '../exam-format.js';
import { KINDS, kindOf, titleMatches } from '../exam-kind.js';
import { ask, esc, num, options, pageHead, pickSubject, toast } from '../html.js';
import { ratingName } from '../level.js';
import { storeList, takeExam } from '../store.js';

const megabytes = (exams) => { const mb = exams.reduce((s, e) => s + e.bytes, 0) / 1e6; return `${num(mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb))} MB`; };

export async function storeView(root, params) {
  const subject = subjectOf(params);
  root.innerHTML = `<main class="inner">${pageHead('Kho đề', [`#/luyen?mon=${subject}`, 'Luyện đề'])}
    ${pickSubject(shownSubjects(subject), subject, (id) => `#/kho-de?mon=${id}`)}
    <p class="hint">Bấm Thêm để tải đề về máy này, sau đó làm được cả khi mất mạng. Đáp án do Claude giải, không phải đáp án chính thức. Câu nào chưa chắc thì lời giải có ghi rõ.</p>
    <div id="store"><p class="note" role="status">Đang mở kho đề…</p></div></main>`;
  const box = root.querySelector('#store');
  let all;
  try { all = (await storeList()).filter((e) => e.subject === subject); } catch (error) {
    console.warn('The exam store was not read:', error.message);
    box.innerHTML = '<p class="note">Chưa mở được kho đề. Kiểm tra mạng rồi mở lại trang này.</p>';
    return;
  }
  if (!all.length) { box.innerHTML = `<p class="note">Kho chưa có đề ${SUBJECTS[subject].name}.</p>`; return; }
  const here = new Set((await db.all('packs')).map((p) => p.id));

  // Only what is not in the app yet. An exam deleted there shows up here again.
  const left = () => all.filter((e) => !here.has(e.id));
  const kindOptions = (chosen) => options([['', `Tất cả (${left().length})`], ...Object.entries(KINDS).map(([id, name]) => [id, name, left().filter((e) => kindOf(e.title) === id).length])
    .filter(([id, , n]) => n || id === chosen).map(([id, name, n]) => [id, `${name} (${n})`])], chosen);
  box.className = 'panel';
  box.innerHTML = `<div class="filters"><label class="field">Tìm theo tên<input type="search" id="find" placeholder="VD: Bắc Ninh" autocomplete="off"></label>
      <label class="field">Loại đề<select id="kind"></select></label></div>
    <div class="row" id="bulk"><button class="btn quiet" id="all"></button><button class="btn text" id="stop" hidden>Dừng</button></div>
    <p class="hint" id="count" role="status"></p><ul class="list" id="exams"></ul><p class="hint" id="hidden"></p>`;
  const $ = (s) => box.querySelector(s);
  let busy = false;
  let stop = false;

  const wanted = () => left().filter((e) => (!$('#kind').value || kindOf(e.title) === $('#kind').value) && titleMatches(e.title, $('#find').value.trim()));
  function draw() {
    $('#kind').innerHTML = kindOptions($('#kind').value);
    const exams = wanted();
    const added = all.length - left().length;
    box.querySelector('.filters').hidden = !left().length;
    $('#hidden').innerHTML = added ? `Đã ẩn ${added} đề có trong app. Xem ở <a href="#/luyen?mon=${subject}">Luyện đề</a>.` : '';
    $('#exams').innerHTML = exams.map((e) => `<li><div><h3>${esc(e.title)}</h3><p>${e.count} câu${e.rating ? `, mức ${ratingName(e.rating)}` : ''}, ${megabytes([e])}</p></div><button class="btn quiet small" data-take="${esc(e.id)}" aria-label="Thêm: ${esc(e.title)}"${busy ? ' disabled' : ''}>Thêm</button></li>`).join('');
    $('#all').hidden = !busy && exams.length < 2;
    $('#all').disabled = busy;
    if (!busy) $('#all').textContent = `Thêm cả ${exams.length} đề (${megabytes(exams)})`;
    $('#stop').hidden = !busy;
    if (!busy) $('#count').textContent = exams.length ? '' : left().length ? 'Không có đề nào khớp.' : 'Bạn đã thêm hết đề trong kho.';
  }

  async function take(exams) {
    busy = true;
    stop = false;
    let done = 0;
    let failed = 0;
    draw();
    for (const exam of exams) {
      if (stop || !box.isConnected) break;
      $('#count').textContent = exams.length > 1 ? `Đang thêm đề ${done + failed + 1}/${exams.length}…` : 'Đang thêm đề…';
      try { await takeExam(exam); here.add(exam.id); done += 1; } catch (error) {
        console.warn(`${exam.id} was not added:`, error);
        failed += 1;
        if (!navigator.onLine || error?.name === 'QuotaExceededError') break;
      }
      if (box.isConnected) draw();
    }
    busy = false;
    if (box.isConnected) draw();
    toast(`${done ? `Đã thêm ${done} đề, vào Luyện đề để làm.` : ''}${failed ? ` Có ${failed} đề chưa thêm được, kiểm tra mạng và bộ nhớ máy rồi thử lại.` : ''}`.trim() || 'Đã dừng.', failed > 0);
  }

  $('#find').addEventListener('input', draw);
  $('#kind').addEventListener('change', draw);
  $('#stop').addEventListener('click', () => { stop = true; });
  $('#exams').addEventListener('click', (e) => { const exam = all.find((x) => x.id === e.target.dataset?.take); if (exam && !busy) take([exam]); });
  $('#all').addEventListener('click', async () => {
    const exams = wanted();
    if (await ask(`Tải ${exams.length} đề, khoảng ${megabytes(exams)}? Nên dùng Wi-Fi.`, 'Tải về')) take(exams);
  });
  draw();
}
