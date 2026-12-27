// Connecting this device to the user's private repository. Each device gets its own token, so one device can be cut off without the others.
import * as db from '../db.js';
import { ask, esc, pageHead, toast } from '../html.js';
import { connect, connection, disconnect, lastSync, renew, status, syncNow, watchStatus } from '../sync.js';

const REPO = 'on-thi-du-lieu';
const NEW_REPO = `https://github.com/new?name=${REPO}&visibility=private`;
const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new?name=On-thi-9plus&expires_in=200&contents=write';
const TOKENS = 'https://github.com/settings/personal-access-tokens';

export const ERRORS = {
  offline: 'Chưa kết nối được GitHub. Có mạng lại thì app tự đồng bộ tiếp.',
  token: 'Mã truy cập sai, hết hạn hoặc đã bị xóa. Mở Cài đặt, Đồng bộ để dán mã mới.',
  denied: 'Mã này chưa có quyền ghi vào kho. Hãy tạo mã khác, mục Contents phải là Read and write.',
  missing: 'Không mở được kho này. Kiểm tra tên kho và xem mã đã chọn đúng kho chưa.',
  public: 'Kho này đang công khai, ai cũng xem được. Hãy đổi kho sang Private rồi nối lại.',
  used: 'Kho này đang chứa thứ khác. Hãy dùng một kho riêng, còn trống, cho app.',
  busy: 'GitHub đang yêu cầu chờ. App sẽ tự thử lại sau ít phút.',
  moved: 'Máy kia đang ghi cùng lúc. App sẽ tự thử lại.',
  format: 'Dữ liệu trong kho không đọc được nên app dừng lại, không ghi đè. Hãy tải lại app để có bản mới nhất.',
  full: 'Máy này hết chỗ trống nên chưa lưu được dữ liệu từ máy kia.',
};
const errorText = (code) => ERRORS[code] || 'Đồng bộ bị lỗi. App sẽ tự thử lại, dữ liệu trên máy này vẫn còn.';
const showTime = (ms) => new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

export async function syncView(root, params, refresh) {
  const link = await connection();
  if (link) return connected(root, link, refresh);

  root.innerHTML = `<main class="inner narrow">${pageHead('Đồng bộ các máy của bạn', ['#/cai-dat', 'Cài đặt'])}
    <p>Điểm, câu sai và đề sẽ tự giống nhau trên máy tính và điện thoại của bạn. Dữ liệu nằm trong một kho riêng tư ở tài khoản GitHub của bạn. Người khác có link app cũng không thấy.</p>
    <ol class="howto">
      <li><h2>Tạo kho riêng tư</h2><p>Chỉ làm một lần, ở máy đầu tiên. Bấm nút, đăng nhập GitHub, xem đã chọn Private rồi bấm Create repository.</p>
        <a class="btn quiet" href="${NEW_REPO}" target="_blank" rel="noopener noreferrer">Tạo kho</a></li>
      <li><h2>Tạo mã truy cập cho máy này</h2><p>Mỗi máy nên có một mã riêng. Ở mục Repository access, chọn Only select repositories rồi chọn kho <b>${REPO}</b>. Bấm Generate token và sao chép mã.</p>
        <a class="btn quiet" href="${NEW_TOKEN}" target="_blank" rel="noopener noreferrer">Tạo mã</a></li>
      <li><h2>Nối máy này</h2><form id="link" class="stack">
        <label class="field">Mã truy cập<input type="password" name="token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required></label>
        <label class="field">Tên kho<input name="repo" value="${REPO}" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
        <p class="hint">Mã mở được dữ liệu học của bạn, đừng gửi cho ai. App chỉ giữ mã trên máy này và không đưa vào tệp sao lưu.</p>
        <button class="btn">Nối máy này</button><p class="note" id="state" role="status" hidden></p></form></li>
    </ol>
    <p class="hint">Trên iPhone, hãy mở app từ màn hình chính rồi mới nối, vì Safari và app ở màn hình chính lưu dữ liệu riêng.</p></main>`;

  const form = root.querySelector('#link');
  const state = root.querySelector('#state');
  const say = (text) => { state.hidden = !text; state.textContent = text; };
  const stop = watchStatus((s) => { if (s.running) say(s.step); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    say('Đang mở kho…');
    try {
      await connect(form.token.value.trim(), form.repo.value.trim().replace(/^.*\//, ''));
      if (!status.error) toast('Đã nối máy này.');
      if (root.isConnected) refresh();
    } catch (error) {
      console.warn('Not connected:', error.message);
      say(errorText(error.code));
      button.disabled = false;
    }
  });
  return stop;
}

function connected(root, link, refresh) {
  root.innerHTML = `<main class="inner narrow">${pageHead('Đồng bộ các máy của bạn', ['#/cai-dat', 'Cài đặt'])}
    <section class="panel stack"><p>Máy này đang nối với kho riêng tư <b>${esc(`${link.owner}/${link.repo}`)}</b>.</p>
    <p class="note" id="state" role="status"></p>
    <div class="row"><button class="btn" id="now">Đồng bộ ngay</button><button class="btn quiet" id="off">Ngắt máy này</button></div></section>
    <details class="panel answer" id="renew"><summary>Thay mã truy cập</summary><form class="stack"><p>Khi mã hết hạn hoặc bị xóa, <a href="${NEW_TOKEN}" target="_blank" rel="noopener noreferrer">tạo mã mới</a> cho kho <b>${esc(link.repo)}</b> rồi dán vào đây.</p>
      <label class="field">Mã mới<input type="password" name="token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required></label><div class="row"><button class="btn quiet">Lưu mã</button></div></form></details>
    <section class="panel"><h2>Cách hoạt động</h2><p>App tự đồng bộ khi mở, sau mỗi lần có thay đổi và khi có mạng lại. Bài đang làm dở chỉ nằm trên máy đang làm, nộp xong mới sang máy kia. Xóa đề hoặc bài làm ở một máy thì máy kia cũng xóa.</p></section>
    <section class="panel"><h2>Nối thêm máy</h2><p>Mở app trên máy đó, vào Cài đặt, Đồng bộ. Kho đã có nên bỏ qua bước 1, chỉ cần tạo mã mới cho máy đó.</p></section>
    <section class="panel"><h2>Tách một máy ra</h2><p>Bấm Ngắt máy này trên chính máy đó. Nếu mất máy, hãy xóa mã của máy đó trong <a href="${TOKENS}" target="_blank" rel="noopener noreferrer">danh sách mã trên GitHub</a>. Máy đó không vào kho được nữa, nhưng những gì đã tải về vẫn còn trên máy.</p></section></main>`;
  const state = root.querySelector('#state');
  const now = root.querySelector('#now');
  const draw = () => {
    now.disabled = status.running;
    state.textContent = status.running ? status.step : status.error ? errorText(status.error) : lastSync() ? `Đã đồng bộ lúc ${showTime(lastSync())}.` : 'Chưa đồng bộ lần nào.';
  };
  draw();
  now.addEventListener('click', () => syncNow());
  const box = root.querySelector('#renew');
  box.open = ['token', 'denied', 'missing'].includes(status.error);
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { token } = e.currentTarget;
    try { await renew(token.value.trim()); token.value = ''; if (!status.error) { box.open = false; toast('Đã thay mã.'); } } catch (error) { toast(errorText(error.code), true); }
  });
  root.querySelector('#off').addEventListener('click', async () => {
    if (!(await ask('Ngắt máy này khỏi đồng bộ? Đề, điểm và câu sai trên máy này vẫn còn, nhưng thay đổi mới sẽ không sang máy kia.', 'Ngắt máy này', true))) return;
    await disconnect();
    refresh();
  });
  return watchStatus(draw);
}

// One line for Cài đặt
export async function syncSummary() {
  if (!(await db.getSetting('sync'))) return 'Chưa bật. Bật lên thì điểm, câu sai và đề tự giống nhau trên máy tính và điện thoại của bạn.';
  return status.error ? errorText(status.error) : `Đang bật.${lastSync() ? ` Lần cuối: ${showTime(lastSync())}.` : ''}`;
}
