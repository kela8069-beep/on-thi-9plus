import * as db from '../db.js';
import { chosenIds } from '../chosen.js';
import { MAIN_IDS, SCHOOL_IDS, SUBJECTS, isSchool } from '../exam-format.js';
import { exportBackup, importFile } from '../backup.js';
import { showDate } from '../dates.js';
import { tidyOriginals } from '../originals.js';
import { publisher } from '../publish.js';
import { syncSummary } from './sync.js';
import { calendarFile, googleLink, reminderTimes } from '../reminder.js';
import { ask, download, esc, num, pageHead, toast } from '../html.js';
import { chip } from '../icons.js';

export async function settings(root, params, refresh) {
  const [examDate, target, lastBackup, limit, reminder] = await Promise.all(['examDate', 'target', 'lastBackup', 'dailyLimit', 'reminder'].map(db.getSetting));
  const syncLine = await syncSummary();
  const canPublish = !!(await publisher());
  root.innerHTML = `<main class="inner narrow">${pageHead('Cài đặt')}
    <form id="goal" class="panel stack">
      ${[['Môn thi tốt nghiệp', MAIN_IDS], ['Môn chỉ ôn giữa kì, cuối kì', SCHOOL_IDS]].map(([title, ids]) => `<fieldset class="subjects"><legend>${title}</legend>${ids.map((id) => `<label class="pick"><input type="checkbox" name="subject" value="${id}"${chosenIds().includes(id) ? ' checked' : ''}><span>${SUBJECTS[id].name}${chip(id)}</span></label>`).join('')}</fieldset>`).join('')}
      <p class="hint">Tổng điểm chỉ cộng các môn thi tốt nghiệp. Môn bỏ chọn được ẩn đi, đề và điểm vẫn còn.</p>
      <label class="field">Ngày thi<input type="date" name="examDate" value="${examDate}" required></label>
      <label class="field">Điểm mục tiêu mỗi môn<input name="target" inputmode="decimal" value="${num(target)}" required></label>
      <label class="field">Số câu sai ôn mỗi ngày<input name="limit" inputmode="numeric" value="${limit}" required></label>
      <p class="hint">Lịch dự kiến của Bộ là 11 và 12/6/2027.</p>
      <div class="row"><button class="btn">Lưu</button></div></form>
    <section class="panel about" id="remind"><div class="head">${chip('bell')}<h2>Nhắc ôn mỗi ngày</h2></div><p>Ứng dụng Lịch trên điện thoại sẽ báo vào giờ này mỗi ngày, đến hôm trước ngày thi, kể cả khi app đang đóng.</p>
      <label class="field">Giờ nhắc<input type="time" id="time" value="${esc(reminder || '20:00')}" required></label>
      <div class="row"><a class="btn" id="google" target="_blank" rel="noopener noreferrer">Thêm vào Google Lịch</a><button class="btn quiet" id="ics">Tải tệp lịch cho iPhone</button></div>
      <p class="hint">Google Lịch có thể báo sớm hơn giờ đã chọn, hãy chỉnh mục Thông báo của sự kiện. Muốn đổi giờ hoặc bỏ nhắc thì sửa trong ứng dụng Lịch.</p></section>
    <section class="panel about"><div class="head">${chip('cloud')}<h2>Đồng bộ máy tính và điện thoại</h2></div><p>${esc(syncLine)}</p><div class="row"><a class="btn quiet" href="#/dong-bo">Mở phần đồng bộ</a></div></section>
    <section class="panel about"><div class="head">${chip('share')}<h2>Đưa đề lên mạng</h2></div><p>${canPublish ? 'Máy này đưa đề lên được. Bấm nút Chia sẻ ở đề trong Luyện đề.' : 'Dành cho chủ app: đưa đề của bạn lên để ai mở app cũng có.'}</p><div class="row"><a class="btn quiet" href="#/dua-de">${canPublish ? 'Xem đề trên mạng' : 'Mở phần đưa đề'}</a></div></section>
    <section class="panel about"><div class="head">${chip('save')}<h2>Sao lưu</h2></div><p>Khi chưa bật đồng bộ, dữ liệu chỉ nằm trong trình duyệt này. Xóa dữ liệu trình duyệt là mất hết, nên hãy tải tệp sao lưu thường xuyên. Mở tệp đó trên máy khác để chuyển dữ liệu sang.</p>
      <p class="hint">${lastBackup ? `Lần gần nhất: ${showDate(lastBackup)}` : 'Chưa sao lưu lần nào.'}</p>
      <div class="row"><button class="btn" id="export">Tải tệp sao lưu</button><label class="btn quiet" for="restore">Khôi phục từ tệp</label><input class="sr" type="file" id="restore" accept=".json,application/json"></div></section>
    <section class="panel about"><div class="head">${chip('trash')}<h2>Xóa dữ liệu</h2></div><p>Xóa đề, điểm và sổ lỗi sai trên máy này.</p><div class="row"><button class="btn danger" id="wipe">Xóa toàn bộ</button></div></section></main>`;

  root.querySelector('#goal').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const subjects = [...f.querySelectorAll('[name=subject]:checked')].map((c) => c.value);
    if (subjects.every(isSchool)) { toast('Hãy chọn ít nhất một môn thi tốt nghiệp.', true); return; }
    const goal = Number(f.target.value.trim().replace(',', '.'));
    if (!(goal > 0 && goal <= 10)) { toast('Điểm mục tiêu phải lớn hơn 0 và không quá 10.', true); return; }
    const perDay = Number(f.limit.value);
    if (!(Number.isInteger(perDay) && perDay >= 1 && perDay <= 100)) { toast('Số câu ôn mỗi ngày phải từ 1 đến 100.', true); return; }
    await db.setSetting('subjects', subjects);
    await db.setSetting('examDate', f.examDate.value);
    await db.setSetting('target', goal);
    await db.setSetting('dailyLimit', perDay);
    toast('Đã lưu.');
    refresh();
  });

  const time = root.querySelector('#time');
  const google = root.querySelector('#google');
  const times = () => (time.value ? reminderTimes(time.value, examDate) : null);
  const drawLink = () => { const t = times(); if (t) google.href = googleLink(t); else google.removeAttribute('href'); };
  const ready = () => { if (!times()) toast(time.value ? 'Ngày thi đã tới, không còn ngày nào để nhắc.' : 'Hãy chọn giờ nhắc.', true); return times(); };
  time.addEventListener('input', drawLink);
  drawLink();
  google.addEventListener('click', () => { if (ready()) db.setSetting('reminder', time.value); });
  root.querySelector('#ics').addEventListener('click', async () => {
    const t = ready();
    if (!t) return;
    download(new Blob([calendarFile(t)], { type: 'text/calendar' }), 'nhac-on-cau-sai.ics');
    await db.setSetting('reminder', time.value);
    toast('Đã tải tệp lịch. Mở tệp rồi chọn thêm vào Lịch.');
  });
  root.querySelector('#export').addEventListener('click', async () => { await exportBackup(); refresh(); });
  root.querySelector('#restore').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const r = await importFile(file);
    refresh();
    toast(r.message, !r.ok);
  });
  root.querySelector('#wipe').addEventListener('click', async () => {
    if (!(await ask('Xóa toàn bộ đề, điểm và sổ lỗi sai trên máy này? Không thể hoàn tác nếu chưa sao lưu. Nếu đang bật đồng bộ thì máy này cũng bị ngắt, dữ liệu trong kho và máy kia vẫn còn.', 'Xóa toàn bộ', true))) return;
    await db.clearAll();
    await tidyOriginals();
    toast('Đã xóa toàn bộ dữ liệu.');
    location.hash = '#/';
  });
}
