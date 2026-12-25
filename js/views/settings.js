import * as db from '../db.js';
import { exportBackup, importFile } from '../backup.js';
import { showDate } from '../dates.js';
import { ask, num, toast } from '../html.js';

export async function settings(root, params, refresh) {
  const [examDate, target, lastBackup] = await Promise.all(['examDate', 'target', 'lastBackup'].map(db.getSetting));
  root.innerHTML = `<main class="inner narrow"><h1>Cài đặt</h1>
    <form id="goal" class="stack">
      <label class="field">Ngày thi<input type="date" name="examDate" value="${examDate}" required></label>
      <label class="field">Điểm mục tiêu mỗi môn<input name="target" inputmode="decimal" value="${num(target)}" required></label>
      <p class="hint">Lịch dự kiến của Bộ là 11 và 12/6/2027.</p>
      <div class="row"><button class="btn">Lưu</button></div></form>
    <section><h2>Sao lưu</h2><p>Dữ liệu chỉ nằm trong trình duyệt này. Xóa dữ liệu trình duyệt là mất hết, nên hãy tải tệp sao lưu thường xuyên. Mở tệp đó trên máy khác để chuyển dữ liệu sang.</p>
      <p class="hint">${lastBackup ? `Lần gần nhất: ${showDate(lastBackup)}` : 'Chưa sao lưu lần nào.'}</p>
      <div class="row"><button class="btn" id="export">Tải tệp sao lưu</button><label class="btn quiet" for="restore">Khôi phục từ tệp</label><input class="sr" type="file" id="restore" accept=".json,application/json"></div></section>
    <section><h2>Xóa dữ liệu</h2><div class="row"><button class="btn danger" id="wipe">Xóa toàn bộ</button></div></section></main>`;

  root.querySelector('#goal').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const goal = Number(f.target.value.trim().replace(',', '.'));
    if (!(goal > 0 && goal <= 10)) { toast('Điểm mục tiêu phải lớn hơn 0 và không quá 10.', true); return; }
    await db.setSetting('examDate', f.examDate.value);
    await db.setSetting('target', goal);
    toast('Đã lưu.');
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
    if (!(await ask('Xóa toàn bộ đề, điểm và sổ lỗi sai trên máy này? Không thể hoàn tác nếu chưa sao lưu.', 'Xóa toàn bộ', true))) return;
    await db.clearAll();
    toast('Đã xóa toàn bộ dữ liệu.');
    location.hash = '#/';
  });
}
