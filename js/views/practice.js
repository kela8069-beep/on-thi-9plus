import { chosenIds, shownSubjects, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, SUBJECTS, isFullExam, minutesFor } from '../exam-format.js';
import { ask, esc, num, options, pickSubject, toast } from '../html.js';
import { TIME_ERROR, askExamTime, limitField, readLimit } from '../exam-time.js';
import { importFile } from '../backup.js';
import { LEVELS, getLevels, rateExam } from '../level.js';
import { hardForMe } from '../stats.js';
import { getRun, pickQuestions, startExam, startPractice } from '../runs.js';
import { outOfTen } from '../scoring.js';
import { isDaily } from '../daily.js';
import { savedNews, unseenPapers } from '../news.js';
import { isSolved } from '../pack.js';
import { saveForClaude } from '../solutions.js';
import { sharePack } from '../share.js';

const SORTS = { moi: 'Mới nhập', de: 'Dễ đến khó', kho: 'Khó đến dễ' };

export async function practice(root, params, refresh) {
  const subject = subjectOf(params);
  const sort = SORTS[params.get('xep')] ? params.get('xep') : 'moi';
  const [allPacks, attempts, run, levels] = await Promise.all([db.all('packs'), db.all('attempts'), getRun(), getLevels()]);
  const fresh = (await unseenPapers(await savedNews())).filter((i) => i.subject === subject).length;
  const packs = allPacks.filter((p) => p.subject === subject).sort((a, b) => b.addedAt - a.addedAt);
  const exams = packs.filter((p) => !isDaily(p));
  const rating = new Map(packs.map((p) => [p.id, rateExam(p, levels)]));
  if (sort !== 'moi') {
    // Exams without a rating go last either way.
    const score = (p) => rating.get(p.id)?.score ?? (sort === 'de' ? Infinity : -Infinity);
    exams.sort((a, b) => (score(a) === score(b) ? 0 : sort === 'de' ? score(a) - score(b) : score(b) - score(a)));
  }
  const context = { levels, personal: new Set(hardForMe(attempts, subject).map((a) => a.key)) };

  root.innerHTML = `<main class="inner">
    <div class="head"><h1>Luyện đề</h1><div class="row">
      <a class="btn" href="#/nhap-de?mon=${subject}">Nhập đề</a>
      <a class="btn quiet" href="#/cham-bai?mon=${subject}">Chấm bài làm giấy</a>
      <a class="btn quiet" href="#/de-moi?mon=${subject}">Đề mới nhất${fresh ? ` (${fresh})` : ''}</a></div></div>
    ${pickSubject(shownSubjects(subject), subject, (id) => `#/luyen?mon=${id}&xep=${sort}`)}
    ${run ? `<p class="note">Bạn còn bài "${esc(run.title)}" đang làm dở. <a href="#/lam">Làm tiếp</a></p>` : ''}
    ${packs.length ? `
      <section><h2>Luyện theo chuyên đề</h2>
        <form id="drill" class="filters">
          <label class="field">Chuyên đề<select name="topic"><option value="">Tất cả</option>${options(Object.entries(SUBJECTS[subject].topics))}</select></label>
          <label class="field">Dạng câu<select name="part"><option value="">Tất cả</option>${options(Object.entries(PARTS))}</select></label>
          <label class="field">Độ khó<select name="level"><option value="">Tất cả</option>${options([['mine', 'Khó với bạn'], ['hard', 'Mức 3 và 4'], ...Object.entries(LEVELS)])}</select></label>
          <label class="field">Số câu<select name="count">${options([['5', '5'], ['10', '10'], ['20', '20']], '10')}</select></label>
          ${limitField}
          <button class="btn">Bắt đầu</button>
        </form><p class="hint" id="found" aria-live="polite"></p></section>` : ''}
    ${exams.length ? `<section><div class="head"><h2>Thi thử bấm giờ</h2>${exams.length > 1 ? `<label class="field inline">Xếp theo<select id="sort">${options(Object.entries(SORTS), sort)}</select></label>` : ''}</div><ul class="list">${exams.map((p) => {
        const best = attempts.filter((a) => a.packId === p.id && a.kind !== 'practice').map(outOfTen).sort((a, b) => b - a)[0];
        const rated = rating.get(p.id);
        return `<li><div><h3>${esc(p.title)}</h3><p>${p.questions.length} câu, ${minutesFor(subject, p.questions)} phút${isFullExam(subject, p.questions) ? '' : ', chưa đủ đề'}${best === undefined ? '' : `, cao nhất ${num(best)}`}${p.source ? `. Nguồn: ${esc(p.source)}` : ''}</p>
          <p>${isSolved(p) ? '' : `Chờ đáp án ${p.questions.filter((q) => q.unsolved).length} câu. `}${rated ? `<b class="rating">${rated.name} ${num(rated.score)}/10</b> ${num(rated.hardPoints)} điểm ở mức 3 và 4, làm hết khoảng ${rated.minutes} phút${p.questions.some((q) => q.guessed) ? '. App ước tính' : ''}` : 'Chưa xếp độ khó'}</p></div>
          <div class="row">${isSolved(p) ? `<button class="btn quiet" data-exam="${esc(p.id)}">Vào thi</button>` : `<button class="btn quiet" data-solve="${esc(p.id)}">Nhờ Claude giải</button>`}${p.questions.some((q) => !q.unsolved) ? `<a class="btn text" href="#/chon-cau?id=${encodeURIComponent(p.id)}">Chọn câu</a>` : ''}${p.questions.every((q) => q.inImage) ? `<a class="btn text" href="#/nhap-de?id=${encodeURIComponent(p.id)}">Sửa</a>` : ''}<button class="btn text" data-share="${esc(p.id)}">Chia sẻ</button><button class="btn text" data-remove="${esc(p.id)}">Xóa</button></div></li>`;
      }).join('')}</ul></section>`
      : `<div class="blank"><h3>Chưa có đề ${SUBJECTS[subject].name}</h3><p>Bấm Nhập đề để thêm đề từ file PDF hoặc ảnh. Bạn cũng có thể nạp đề mẫu 4 câu mỗi môn để xem cách app chạy.</p>
        <div class="row"><button class="btn quiet" id="samples">Nạp đề mẫu</button></div></div>`}
  </main>`;

  root.querySelector('#samples')?.addEventListener('click', async () => {
    try {
      for (const path of chosenIds().map((s) => `mau/${s}.json`)) {
        const blob = await (await fetch(path)).blob();
        const result = await importFile(new File([blob], path));
        if (!result.ok) throw new Error(result.message);
      }
      toast(`Đã nạp ${chosenIds().length} đề mẫu. Điểm đề mẫu không tính vào thống kê.`);
    } catch (error) { toast(`Chưa nạp được đề mẫu. ${error.message}`, true); }
    refresh();
  });

  const drill = root.querySelector('#drill');
  if (drill) {
    const filter = () => ({ subject, topic: drill.topic.value, part: drill.part.value, level: drill.level.value });
    const count = () => {
      const n = pickQuestions(packs, filter(), context).length;
      root.querySelector('#found').textContent = n ? `Có ${n} câu phù hợp.` : 'Chưa có câu nào phù hợp.';
      drill.querySelector('button').disabled = !n;
    };
    drill.addEventListener('change', count);
    count();
    drill.addEventListener('submit', async (e) => {
      e.preventDefault();
      const minutes = readLimit(drill.minutes.value);
      if (Number.isNaN(minutes)) { toast(TIME_ERROR, true); return; }
      if (!(await okToReplace(run))) return;
      if (await startPractice(packs, filter(), Number(drill.count.value), context, minutes)) location.hash = '#/lam';
    });
  }

  root.querySelector('#sort')?.addEventListener('change', (e) => { location.hash = `#/luyen?mon=${subject}&xep=${e.target.value}`; });

  root.querySelectorAll('[data-exam]').forEach((b) => b.addEventListener('click', async () => {
    const pack = packs.find((p) => p.id === b.dataset.exam);
    const minutes = await askExamTime(pack, run);
    if (!minutes) return;
    await startExam(pack, minutes);
    location.hash = '#/lam';
  }));

  root.querySelectorAll('[data-solve]').forEach((b) => b.addEventListener('click', async () => {
    const pack = packs.find((p) => p.id === b.dataset.solve);
    if (!(await ask(`App sẽ tải về một tệp chứa các câu chưa có đáp án của "${pack.title}". Sau đó bạn mở Claude trên máy này và nhắn: giải đề ${pack.title}. Giải xong, mở lại app là có đáp án.`, 'Tải tệp'))) return;
    saveForClaude(pack);
  }));

  root.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', async () => {
    const pack = packs.find((p) => p.id === b.dataset.share);
    if (await sharePack(pack) === 'saved') toast('Đã tải tệp đề, không kèm điểm của bạn. Gửi tệp cho bạn bè, họ vào Nhập đề và chọn "Tôi có tệp đề của app".');
  }));

  root.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const pack = packs.find((p) => p.id === b.dataset.remove);
    const message = pack.sample ? `Xóa "${pack.title}" cùng điểm và câu sai của đề mẫu này?` : `Xóa đề "${pack.title}"? Điểm và câu sai đã lưu vẫn được giữ.`;
    if (!(await ask(message, 'Xóa đề', true))) return;
    const removed = { packs: [pack.id] };
    if (pack.sample) {
      removed.cards = (await db.all('cards')).filter((c) => c.packId === pack.id).map((c) => c.id);
      removed.attempts = attempts.filter((a) => a.sample && a.answers.every((x) => x.packId === pack.id)).map((a) => a.id);
    }
    await db.commit({ remove: removed });
    refresh();
  }));
}

const okToReplace = (run) => (run ? ask(`Bài "${run.title}" đang làm dở sẽ bị bỏ. Bắt đầu bài mới?`, 'Bắt đầu bài mới', true) : true);
