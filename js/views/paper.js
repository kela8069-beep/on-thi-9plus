import { subjectEntries, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { localDate } from '../dates.js';
import { options, pageHead, toast } from '../html.js';
import { leaveTo } from '../places.js';

export async function paper(root, params) {
  const subject = subjectOf(params);
  root.innerHTML = `<main class="inner narrow">${pageHead('Ghi điểm đề giấy', [`#/luyen?mon=${subject}`, 'Luyện đề'])}<form id="form" class="panel stack">
    <label class="field">Môn<select name="subject">${options(subjectEntries(subject), subject)}</select></label>
    <label class="field">Tên đề<input name="title" maxlength="80" required placeholder="Ví dụ: Đề thi thử lần 1 của trường"></label>
    <label class="field">Điểm trên thang 10<input name="score" inputmode="decimal" autocomplete="off" required placeholder="Ví dụ: 8,25"></label>
    <label class="field">Ngày làm<input name="on" type="date" max="${localDate()}" value="${localDate()}" required></label>
    <div class="row"><button class="btn">Lưu điểm</button><a class="btn quiet" data-cancel href="#/">Hủy</a></div></form></main>`;
  root.querySelector('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const raw = f.score.value.trim().replace(',', '.');
    const score = Number(raw);
    if (!raw || !(score >= 0 && score <= 10)) { toast('Điểm phải từ 0 đến 10.', true); f.score.focus(); return; }
    await db.put('attempts', { id: db.newId(), kind: 'paper', subject: f.subject.value, title: f.title.value.trim() || 'Đề giấy', on: f.on.value, finishedAt: Date.now(), full: true, sample: false, score, max: 10, answers: [] });
    toast('Đã lưu điểm. Thêm luôn các câu sai của đề này nhé.');
    leaveTo(root, `#/them-loi?mon=${f.subject.value}`);
  });
}
