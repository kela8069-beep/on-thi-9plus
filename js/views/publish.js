// For the owner of the app: saving the token that lets this device put exams online, and taking them down again.
import * as db from '../db.js';
import { SUBJECTS } from '../exam-format.js';
import { ask, askForm, esc, pageHead, toast } from '../html.js';
import { PLACES, connectPublisher, forget, onlineExams, publish, publisher, unpublish } from '../publish.js';
import { sharePack } from '../share.js';

const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new?name=Dua-de-On-thi-9plus&expires_in=200&contents=write';
const ERRORS = {
  offline: 'Mất kết nối với GitHub nên chưa xong. Có mạng thì thử lại.',
  token: 'Mã truy cập sai, hết hạn hoặc đã bị xóa. Vào Cài đặt, Đưa đề lên mạng để dán mã mới.',
  denied: 'Mã này chưa có quyền ghi. Hãy tạo mã khác: chọn kho on-thi-9plus, mục Contents là Read and write.',
  missing: 'Mã này không mở được kho on-thi-9plus. Khi tạo mã, hãy chọn đúng kho đó.',
  busy: 'GitHub đang yêu cầu chờ. Hãy thử lại sau ít phút.',
  moved: 'Có máy khác đang ghi cùng lúc. Hãy thử lại.',
  format: 'Danh sách đề trên mạng bị hỏng nên app dừng lại, không ghi đè.',
  exam: 'Đề này bị lỗi nên không đưa lên được.',
};
const errorText = (code) => ERRORS[code] || 'GitHub đang lỗi, chưa xong. Hãy thử lại sau.';
const SOON = 'Vài phút nữa';

const way = (value, name, about, on) => `<label class="pick"><input type="radio" name="to" value="${value}"${on ? ' checked' : ''}><span><span>${name}<small>${about}</small></span></span></label>`;

// The share button of an exam. say(text) shows what is going on beside the exam.
export async function shareExam(pack, say) {
  let to = 'file';
  if (await publisher()) {
    const open = pack.questions.filter((q) => q.unsolved).length;
    const form = await askForm(`<h2>Chia sẻ đề</h2><p class="hint">${esc(pack.title)}</p><div class="ways">
      ${way('all', 'Đưa lên cho mọi người', 'Ai mở app cũng tự có đề này', true)}${way('store', 'Đưa vào Kho đề', 'Ai muốn thì vào Kho đề bấm Thêm')}${way('file', 'Gửi file', 'Gửi riêng qua Zalo, Messenger')}</div>
      <p class="hint">Hai cách đầu là công khai. Đừng đưa lên đề của khóa trả phí.${open ? ` Đề này còn ${open} câu chưa có đáp án.` : ''}</p>`, 'Chia sẻ');
    if (!form) return;
    to = form.get('to');
  }
  if (!PLACES[to]) {
    if (await sharePack(pack) === 'saved') toast('Đã tải tệp đề, không kèm điểm của bạn. Gửi tệp cho bạn bè, họ vào Nhập đề rồi chọn tệp đó.');
    return;
  }
  say('Đang đưa đề lên mạng, đừng đóng app…');
  try {
    await publish(pack, to);
    say(to === 'all' ? `Đã đưa lên. ${SOON}, ai mở app khi có mạng cũng tự có đề này.` : `Đã đưa vào Kho đề. ${SOON}, mọi người sẽ thấy đề trong kho.`);
  } catch (error) {
    console.warn('The exam was not put online:', error);
    say(errorText(error.code), true);
  }
}

export async function publishView(root, params, refresh) {
  const isOn = !!(await publisher());
  const head = pageHead('Đưa đề lên mạng', ['#/cai-dat', 'Cài đặt']);
  const form = `<form id="link" class="stack"><label class="field">Mã truy cập<input type="password" name="token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required></label>
    <p class="hint">Có mã này là sửa được cả app, đừng gửi cho ai. App chỉ giữ mã trên máy này, không đồng bộ và không đưa vào tệp sao lưu.</p>
    <div class="row"><button class="btn">Lưu mã</button></div><p class="note" id="state" role="status" hidden></p></form>`;
  root.innerHTML = isOn ? `<main class="inner narrow">${head}
      <section class="panel"><p>Máy này đưa đề lên được. Vào Luyện đề, bấm nút Chia sẻ ở đề bạn muốn.</p><div class="row"><a class="btn" href="#/luyen">Mở Luyện đề</a><button class="btn quiet" id="off">Xóa mã ở máy này</button></div></section>
      <section class="panel"><h2>Đề đang ở trên mạng</h2><p class="hint">Gỡ xuống thì người mở app sau đó không nhận được đề nữa. Ai đã có đề thì vẫn còn.</p><div id="online"><p class="note" role="status">Đang mở danh sách…</p></div></section>
      <details class="panel answer" id="renew"><summary>Thay mã truy cập</summary><p>Mã hết hạn thì <a href="${NEW_TOKEN}" target="_blank" rel="noopener noreferrer">tạo mã mới</a>, chọn kho <b>on-thi-9plus</b> rồi dán vào đây.</p>${form}</details></main>`
    : `<main class="inner narrow">${head}<p>Phần này dành cho chủ app. Nối một lần, sau đó nút Chia sẻ ở mỗi đề đưa được đề lên cho mọi người.</p><ol class="howto">
      <li><h2>Tạo mã truy cập</h2><p>Bấm nút rồi đăng nhập GitHub. Ở mục Repository access, chọn Only select repositories rồi chọn đúng một kho <b>on-thi-9plus</b>. Bấm Generate token và sao chép mã. Mã này khác mã đồng bộ.</p>
        <a class="btn quiet" href="${NEW_TOKEN}" target="_blank" rel="noopener noreferrer">Tạo mã</a></li>
      <li><h2>Dán mã vào đây</h2>${form}</li></ol></main>`;
  const $ = (s) => root.querySelector(s);

  $('#link').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const button = f.querySelector('button');
    const say = (text) => { $('#state').hidden = !text; $('#state').textContent = text; };
    button.disabled = true;
    say('Đang thử mã…');
    try {
      await connectPublisher(f.token.value.trim());
      toast('Đã lưu mã. Giờ bạn bấm Chia sẻ ở đề để đưa lên.');
      if (root.isConnected) refresh();
    } catch (error) {
      console.warn('Not connected:', error.message);
      say(error.code === 'token' ? 'Mã truy cập sai hoặc đã hết hạn. Hãy sao chép lại cả mã.' : errorText(error.code));
      button.disabled = false;
    }
  });
  if (!isOn) return;

  $('#off').addEventListener('click', async () => {
    if (!(await ask('Xóa mã ở máy này? Đề đã đưa lên vẫn còn trên mạng.', 'Xóa mã', true))) return;
    await forget();
    refresh();
  });

  const box = $('#online');
  const titles = new Map((await db.all('packs')).map((p) => [p.id, p.title]));
  const rows = (list) => `<ul class="list">${list.map((e) => { const title = e.title || titles.get(e.id) || e.id; return `<li><div><h3>${esc(title)}</h3>${SUBJECTS[e.subject] ? `<p>${SUBJECTS[e.subject].name}, ${Number(e.count)} câu</p>` : ''}</div><button class="btn quiet small" data-down="${esc(e.id)}" data-title="${esc(title)}">Gỡ xuống</button></li>`; }).join('')}</ul>`;
  async function draw() {
    try {
      const { all, store } = await onlineExams();
      box.innerHTML = `<h3>Tự có trong app của mọi người (${all.length})</h3>${all.length ? rows(all) : '<p class="hint">Chưa có đề nào.</p>'}
        <details class="answer"><summary>Trong Kho đề (${store.length})</summary>${rows(store)}</details>`;
    } catch (error) {
      console.warn('The list was not read:', error);
      box.innerHTML = `<p class="note">${errorText(error.code)}</p>`;
      if (['token', 'denied', 'missing'].includes(error.code)) $('#renew').open = true;
    }
  }
  box.addEventListener('click', async (e) => {
    const { down, title } = e.target.dataset;
    if (!down || !(await ask(`Gỡ "${title}" khỏi mạng?`, 'Gỡ xuống', true))) return;
    e.target.disabled = true;
    e.target.textContent = 'Đang gỡ…';
    try { await unpublish(down); toast('Đã gỡ xuống.'); } catch (error) { toast(errorText(error.code), true); }
    draw();
  });
  draw();
}
