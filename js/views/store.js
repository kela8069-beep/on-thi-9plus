import * as db from '../db.js';
import { shownSubjects, subjectOf } from '../chosen.js';
import { SUBJECTS } from '../exam-format.js';
import { KINDS, kindOf, titleMatches } from '../exam-kind.js';
import { ask, esc, num, options, pickSubject, toast } from '../html.js';
import { storeList, takeExam } from '../store.js';

const megabytes = (exams) => { const mb = exams.reduce((s, e) => s + e.bytes, 0) / 1e6; return `${num(mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb))} MB`; };

export async function storeView(root, params) {
  const subject = subjectOf(params);
  root.innerHTML = `<main class="inner"><div class="head"><h1>Kho đề</h1><a class="btn quiet" href="#/luyen?mon=${subject}">Về Luyện đề</a></div>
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

  const kinds = Object.entries(KINDS).map(([id, name]) => [id, name, all.filter((e) => kindOf(e.title) === id).length]).filter((k) => k[2]);
  box.innerHTML = `<div class="filters"><label class="field">Tìm theo tên<input type="search" id="find" placeholder="VD: Bắc Ninh" autocomplete="off"></label>
      <label class="field">Loại đề<select id="kind">${options([['', `Tất cả (${all.length})`], ...kinds.map(([id, name, n]) => [id, `${name} (${n})`])], '')}</select></label></div>
    <div class="row" id="bulk"><button class="btn quiet" id="all"></button><button class="btn text" id="stop" hidden>Dừng</button></div>
    <p class="hint" id="count" role="status"></p><ul class="list" id="exams"></ul>`;
  const $ = (s) => box.querySelector(s);
  let busy = false;
  let stop = false;

  const wanted = () => {
    return all.filter((e) => (!$('#kind').value || kindOf(e.title) === $('#kind').value) && titleMatches(e.title, $('#find').value.trim()));
  };
  const action = (e) => (here.has(e.id) ? `<a class="btn text" href="#/luyen?mon=${subject}">Đã có trong app</a>` : `<button class="btn quiet" data-take="${esc(e.id)}" aria-label="Thêm: ${esc(e.title)}"${busy ? ' disabled' : ''}>Thêm</button>`);
  function draw() {
    const exams = wanted();
    const left = exams.filter((e) => !here.has(e.id));
    $('#exams').innerHTML = exams.map((e) => `<li><div><h3>${esc(e.title)}</h3><p>${e.count} câu, ${megabytes([e])}</p></div>${action(e)}</li>`).join('');
    $('#all').hidden = !busy && left.length < 2;
    $('#all').disabled = busy;
    if (!busy) $('#all').textContent = `Thêm cả ${left.length} đề (${megabytes(left)})`;
    $('#stop').hidden = !busy;
    if (!busy) $('#count').textContent = exams.length ? '' : 'Không có đề nào khớp.';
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
    const left = wanted().filter((e) => !here.has(e.id));
    if (await ask(`Tải ${left.length} đề, khoảng ${megabytes(left)}? Nên dùng Wi-Fi.`, 'Tải về')) take(left);
  });
  draw();
}
