import { SUBJECTS } from '../exam-format.js';
import { addDays, localDate, showDate } from '../dates.js';
import { esc, pickSubject, toast } from '../html.js';
import { refreshNews, savedNews } from '../news.js';

export const paperRow = (i) => `<li><div><h3>${esc(i.title)}</h3><p>${i.date >= addDays(localDate(), -1) ? '<b class="rating">Mới</b> ' : ''}${showDate(i.date)}, ${esc(i.host.replace(/^www\./, ''))}</p></div><a class="btn quiet" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer" aria-label="Mở trang: ${esc(i.title)}">Mở trang</a></li>`;

const showTime = (at) => {
  const d = new Date(at);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')} ngày ${showDate(localDate(d))}`;
};

export async function newsView(root, params) {
  const subject = SUBJECTS[params.get('mon')] ? params.get('mon') : 'toan';
  root.innerHTML = `<main class="inner"><div class="head"><h1>Đề mới trên mạng</h1><button class="btn quiet" id="again">Cập nhật ngay</button></div>
    ${pickSubject(SUBJECTS, subject, (id) => `#/de-moi?mon=${id}`)}<p class="hint" id="when" role="status"></p><div id="papers"></div>
    <p class="hint">Đề nằm ở trang ngoài, app chỉ lấy tên và link. Tải về rồi vào <a href="#/nhap-de?mon=${subject}">Nhập đề</a> để làm trong app. Đáp án trên mạng có thể sai, nên đối chiếu khi thấy lạ.</p></main>`;
  const $ = (s) => root.querySelector(s);

  function draw(news) {
    const mine = news.items.filter((i) => i.subject === subject);
    const section = (kind, title) => {
      const list = mine.filter((i) => i.kind === kind);
      return list.length ? `<section><h2>${title}</h2><ul class="list">${list.map(paperRow).join('')}</ul></section>` : '';
    };
    const trials = section('trial', 'Đề thi thử, khảo sát');
    $('#papers').innerHTML = `${trials || (news.at ? `<p class="note">Chưa thấy đề thi thử ${SUBJECTS[subject].name} nào của năm nay.</p>` : '')}${section('test', 'Đề kiểm tra lớp 12')}`;
    $('#when').textContent = `${news.at ? `Cập nhật lúc ${showTime(news.at)}.` : navigator.onLine ? '' : 'Cần có mạng để lấy danh sách đề.'}${news.failed.length ? ` Chưa đọc được: ${news.failed.join(', ')}.` : ''}`;
  }

  async function update(force) {
    $('#again').disabled = true;
    if (force || !(await savedNews()).at) $('#when').textContent = 'Đang tìm đề mới…';
    try { draw(await refreshNews({ force })); } catch (error) { console.error(error); toast('Chưa cập nhật được danh sách đề.', true); }
    $('#again').disabled = false;
  }
  $('#again').addEventListener('click', () => {
    if (!navigator.onLine) { toast('Cần có mạng để tìm đề mới.', true); return; }
    update(true);
  });
  draw(await savedNews());
  update(false);
}
