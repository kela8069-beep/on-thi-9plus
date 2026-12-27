import { mainIds, shownSubjects, subjectOf } from '../chosen.js';
import { SUBJECTS, isSchool } from '../exam-format.js';
import { KINDS, titleMatches } from '../exam-kind.js';
import { localDate, showDate } from '../dates.js';
import { esc, options, pageHead, pickSubject, toast } from '../html.js';
import { icon } from '../icons.js';
import { markSeen, placeList, refreshNews, savePlaces, savedNews, searchPapers, unseenPapers } from '../news.js';
import { DEFAULT_PLACES, isTestSeason, joinCopies } from '../paper-source.js';

const hostName = (host) => host.replace(/^www\./, '');
// One exam, with the other sites that posted it. Exams from trusted places are bold and marked.
export function paperRow(exam, isNew) {
  const others = exam.hosts.filter((h) => h !== exam.host).map((h) => exam.copies.find((c) => c.host === h));
  const where = others.length ? `${exam.hosts.length} trang cùng đăng: ${hostName(exam.host)}, ${others.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(hostName(c.host))}</a>`).join(', ')}` : esc(hostName(exam.host));
  return `<li class="exam${exam.trusted ? ' key' : ''}"><div><h3><span>${esc(exam.title)}</span></h3><p>${isNew ? '<b class="rating">Mới</b> ' : ''}${showDate(exam.date)}, ${where}</p></div><a class="btn quiet small" href="${esc(exam.url)}" target="_blank" rel="noopener noreferrer" aria-label="Mở trang: ${esc(exam.title)}">Mở trang</a></li>`;
}

const showTime = (at) => {
  const d = new Date(at);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')} ngày ${showDate(localDate(d))}`;
};

export async function newsView(root, params) {
  const asked = subjectOf(params);
  const subject = isSchool(asked) ? mainIds()[0] : asked;
  const subjects = Object.fromEntries(Object.entries(shownSubjects(subject)).filter(([id]) => !isSchool(id)));
  let places = await placeList();
  root.innerHTML = `<main class="inner">${pageHead('Đề mới trên mạng', [`#/luyen?mon=${subject}`, 'Luyện đề'])}
    ${pickSubject(subjects, subject, (id) => `#/de-moi?mon=${id}`)}
    <div class="head when"><p class="hint" id="when" role="status"></p><button class="btn text small" id="again">${icon('again')}Cập nhật ngay</button></div>
    <section class="panel"><form id="look" class="filters" role="search">
      <label class="field">Tìm đề<input type="search" name="find" placeholder="VD: Hà Tĩnh" autocomplete="off" enterkeyhint="search"></label>
      <label class="field">Loại đề<select name="term"></select></label>
      <button class="btn">Tìm trên mạng</button>
    </form>
    <label class="check"><input type="checkbox" id="only"><span>Chỉ xem đề tô đậm</span></label></section>
    <div id="online" class="stack" aria-live="polite"></div><div id="papers" class="stack"></div>
    <details class="panel answer" id="marked"><summary>Sửa danh sách nơi được tô đậm</summary>
      <p class="hint">"Sở" là đề chung của mọi tỉnh. Muốn chỉ tô vài tỉnh thì ghi rõ, ví dụ: Sở Hà Nội, Sở Nghệ An. App chưa có số liệu nơi nào ra đề sát nhất, nên bạn cứ sửa theo lời thầy cô.</p>
      <form id="places" class="stack"><label class="field">Các nơi, cách nhau bằng dấu phẩy<input name="places" value="${esc(places)}" autocomplete="off"></label>
      <div class="row"><button class="btn quiet">Lưu danh sách</button><button type="button" class="btn text" id="usual">Dùng lại danh sách ban đầu</button></div></form></details>
    <p class="hint">Đề nằm ở trang ngoài, app chỉ lấy tên và link. Tải về rồi vào <a href="#/nhap-de?mon=${subject}">Nhập đề</a> để làm trong app. Đáp án trên mạng có thể sai, nên đối chiếu khi thấy lạ.</p></main>`;
  const $ = (s) => root.querySelector(s);
  const look = $('#look');

  const fresh = new Set();     // stays marked for the whole visit
  let news = await savedNews();
  let online = null;           // { text, items, failed } of the last search on the sites

  const isNew = (exam) => exam.copies.some((c) => fresh.has(c.url));
  const list = (exams) => `<ul class="list">${exams.map((e) => paperRow(e, isNew(e))).join('')}</ul>`;
  const matches = (exam, text) => exam.copies.some((c) => titleMatches(c.title, text));

  function draw() {
    // This year's exams, then those of the year before. Apart, so the same school's two exams are not taken for one.
    const all = [false, true].flatMap((older) => joinCopies(news.items.filter((i) => i.subject === subject && !!i.older === older), places).map((e) => ({ ...e, older })));
    const term = look.term.value;
    const count = (id) => all.filter((e) => e.term === id).length;
    look.term.innerHTML = options([['', `Tất cả (${all.length})`], ...Object.entries(KINDS).filter(([id]) => count(id) || id === term).map(([id, name]) => [id, `${name} (${count(id)})`])], term);
    const text = look.find.value.trim();
    const wanted = all.filter((e) => (!term || e.term === term) && (!$('#only').checked || e.trusted) && matches(e, text));
    const section = (kind, title) => { const exams = wanted.filter((e) => e.kind === kind && !e.older); return exams.length ? `<section class="panel"><h2>${title}</h2>${list(exams)}</section>` : ''; };
    const parts = [section('trial', 'Đề thi thử, khảo sát'), section('test', 'Đề giữa kì, cuối kì lớp 12')];
    if (isTestSeason(localDate())) parts.reverse();
    const older = wanted.filter((e) => e.older);
    if (older.length) parts.push(`<section class="panel"><h2>Đề năm học trước</h2><p class="hint">Năm nay còn ít đề ${SUBJECTS[subject].name}, nên app hiện thêm đề năm trước để bạn luyện.</p>${list(older)}</section>`);
    const none = all.length ? 'Danh sách đề mới không có đề nào khớp. Bấm Tìm trên mạng để tìm cả đề cũ hơn.' : `Chưa thấy đề ${SUBJECTS[subject].name} nào của năm nay.`;
    $('#papers').innerHTML = parts.join('') || (news.at ? `<p class="note">${none}</p>` : '');
    $('#when').textContent = `${news.at ? `Cập nhật lúc ${showTime(news.at)}.` : navigator.onLine ? '' : 'Cần có mạng để lấy danh sách đề.'}${news.failed.length ? ` Chưa đọc được: ${news.failed.join(', ')}.` : ''}`;
  }

  function drawOnline() {
    if (!online) { $('#online').innerHTML = ''; return; }
    const all = joinCopies(online.items, places);
    const exact = all.filter((e) => matches(e, online.text));
    const exams = exact.length ? exact : all.slice(0, 10);
    $('#online').innerHTML = `<section class="panel"><div class="head"><h2>Tìm trên mạng: ${esc(online.text)}</h2><button type="button" class="btn text small" id="close">Đóng</button></div>
      ${exams.length ? `${exact.length ? '' : '<p class="hint">Không có đề nào khớp hẳn, dưới đây là các đề gần giống.</p>'}${list(exams)}` : `<p>Không thấy đề ${SUBJECTS[subject].name} lớp 12 nào khớp. Thử gõ ngắn hơn, ví dụ chỉ tên tỉnh.</p>`}${online.failed.length ? `<p class="hint">Chưa tìm được ở: ${online.failed.map(hostName).join(', ')}.</p>` : ''}</section>`;
    $('#close').addEventListener('click', () => { online = null; drawOnline(); });
  }

  async function show(next) {
    news = next;
    (await unseenPapers(news)).filter((e) => e.subject === subject).forEach((e) => e.copies.forEach((c) => fresh.add(c.url)));
    if (fresh.size) await markSeen(subject);
    draw();
  }
  async function update(force) {
    $('#again').disabled = true;
    if (force || !news.at) $('#when').textContent = 'Đang tìm đề mới…';
    try { await show(await refreshNews({ force })); } catch (error) { console.error(error); toast('Chưa cập nhật được danh sách đề.', true); }
    $('#again').disabled = false;
  }

  $('#again').addEventListener('click', () => {
    if (!navigator.onLine) { toast('Cần có mạng để tìm đề mới.', true); return; }
    update(true);
  });
  look.find.addEventListener('input', draw);
  look.term.addEventListener('change', draw);
  $('#only').addEventListener('change', draw);
  look.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = look.find.value.trim();
    if (!text) { toast('Hãy gõ tên tỉnh, trường hoặc loại đề cần tìm.', true); look.find.focus(); return; }
    if (!navigator.onLine) { toast('Cần có mạng để tìm trên các trang.', true); return; }
    const button = look.querySelector('button');
    button.disabled = true;
    $('#online').innerHTML = '<p class="note">Đang tìm trên các trang…</p>';
    online = { text, ...(await searchPapers(subject, text)) };
    button.disabled = false;
    if ($('#online')) drawOnline();
  });
  async function usePlaces(text) {
    await savePlaces(text);
    places = text;
    $('#places').places.value = text;
    draw();
    drawOnline();
    toast('Đã lưu danh sách nơi được tô đậm.');
  }
  $('#places').addEventListener('submit', (e) => { e.preventDefault(); usePlaces(e.currentTarget.places.value.trim()); });
  $('#usual').addEventListener('click', () => usePlaces(DEFAULT_PLACES));

  await show(news);
  update(false);
}
