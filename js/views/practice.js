import { mainIds, shownSubjects, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { localDate } from '../dates.js';
import { PARTS, PART_ORDER, SUBJECTS, isFullExam, isSchool, minutesFor } from '../exam-format.js';
import { getGone } from '../gone.js';
import { ask, esc, num, options, pageHead, pickSubject, toast } from '../html.js';
import { chip, icon } from '../icons.js';
import { TIME_ERROR, limitField, readLimit } from '../exam-time.js';
import { importFile } from '../backup.js';
import { beginExam } from '../begin-exam.js';
import { originalPage } from '../file-pages.js';
import { showOpenRuns } from '../open-box.js';
import { runPage, withoutExam } from '../open-runs.js';
import { LEVELS, getLevels, keyOf, rateExam } from '../level.js';
import { rankFor } from '../rank.js';
import { pickQuestions, startPractice } from '../runs.js';
import { outOfTen } from '../scoring.js';
import { isDaily } from '../daily.js';
import { KINDS, isRecent, kindOf, plainText } from '../exam-kind.js';
import { looksMisfiled } from '../move-exam.js';
import { savedNews, unseenPapers } from '../news.js';
import { countedCards, countedPacks, countedWork, getOff } from '../off.js';
import { tidyOriginals } from '../originals.js';
import { isSolved } from '../pack.js';
import { hasScore } from '../history.js';
import { shareExam } from './publish.js';
import { getStars } from '../star.js';

const PAIRS = PART_ORDER.flatMap((a, i) => PART_ORDER.slice(i + 1).map((b) => [`${a} ${b}`, `${PARTS[a]} + ${PARTS[b]}`]));
const SORTS = { moi: 'Mới nhập', de: 'Dễ đến khó', kho: 'Khó đến dễ' };
const levelMark = (name) => `<span class="lv l${Object.keys(LEVELS).find((id) => LEVELS[id] === name) || 0}">${name || icon('file')}</span>`;

export async function practice(root, params, refresh) {
  const subject = subjectOf(params);
  const sort = SORTS[params.get('xep')] ? params.get('xep') : 'moi';
  const [allPacks, saved, allCards, levels, stars, off] = await Promise.all([db.all('packs'), db.all('attempts'), db.all('cards'), getLevels(), getStars(), getOff()]);
  const [attempts, cards] = [countedWork(saved, off), countedCards(allCards, off)];
  const fresh = (await unseenPapers(await savedNews())).filter((i) => i.subject === subject).length;
  const packs = allPacks.filter((p) => p.subject === subject).sort((a, b) => b.addedAt - a.addedAt);
  const allExams = packs.filter((p) => !isDaily(p));
  const kinds = [['', `Tất cả (${allExams.length})`], ['vua-them', 'Thêm trong 7 ngày qua', (p) => isRecent(p)], ...Object.entries(KINDS).map(([id, name]) => [id, name, (p) => kindOf(p.title) === id])]
    .map(([id, name, fits]) => (fits ? [id, name, fits, allExams.filter(fits).length] : [id, name])).filter((k) => !k[2] || k[3])
    .map(([id, name, fits, count]) => [id, fits ? `${name} (${count})` : name, fits]);
  const kind = kinds.find((k) => k[0] === params.get('loai')) || kinds[0];
  const exams = kind[2] ? allExams.filter(kind[2]) : allExams;
  const rating = new Map(packs.map((p) => [p.id, rateExam(p, levels)]));
  if (sort !== 'moi') {
    // Exams without a rating go last either way.
    const score = (p) => rating.get(p.id)?.score ?? (sort === 'de' ? Infinity : -Infinity);
    exams.sort((a, b) => (score(a) === score(b) ? 0 : sort === 'de' ? score(a) - score(b) : score(b) - score(a)));
  }
  const rank = rankFor(subject, { attempts, cards: [...cards, ...await getGone(allCards)], stars, levels, today: localDate() });
  const context = { levels, rank };
  // What the personal choices hold, or how to get some.
  const aboutChoice = { star: () => '', mine: (found) => {
    const known = found.filter((f) => rank.of(keyOf(f.packId, f.question.id), f.question).isHard).length;
    const groups = [[known, 'câu từng sai, chưa chắc, làm chậm hoặc có sao'], [found.length - known, 'câu mới thuộc chuyên đề, dạng câu bạn hay sai']].filter(([n]) => n);
    return ` ${groups.length > 1 ? `Gồm ${groups.map((g) => g.join(' ')).join(' và ')}` : `Đây là ${found.length > 1 ? 'các ' : ''}${groups[0][1]}`}. Câu khó nhất được chọn trước.`;
  } };
  const noChoice = { star: 'Chưa có câu nào gắn sao. Bấm ngôi sao ở câu khó khi làm bài hoặc khi xem đáp án.', mine: 'Chưa có câu nào khó với bạn. Làm thêm đề để app biết bạn hay sai ở đâu.' };

  root.innerHTML = `<main class="inner">
    ${pageHead('Luyện đề')}
    <nav class="quick" aria-label="Đề và bài làm">
      <a class="first" href="#/nhap-de?mon=${subject}">${chip('add')}Nhập đề</a>
      <a href="#/kho-de?mon=${subject}">${chip('store')}Kho đề</a>
      <a href="#/lich-su?mon=${subject}" aria-label="Lịch sử làm đề">${chip('history')}Lịch sử</a>
      <a href="#/cham-bai?mon=${subject}" aria-label="Chấm bài làm giấy">${chip('grade')}Chấm bài</a>
      <a href="#/de-moi?mon=${subject}" aria-label="Đề mới nhất${fresh ? `, ${fresh} đề chưa xem` : ''}">${chip('news')}Đề mới${fresh ? `<b>${fresh}</b>` : ''}</a></nav>
    ${pickSubject(shownSubjects(subject), subject, (id) => `#/luyen?mon=${id}&xep=${sort}`)}
    <div id="open"></div>
    ${packs.length ? `
      <section class="panel"><h2>Luyện theo chuyên đề</h2>
        <form id="drill" class="filters">
          <label class="field">Chuyên đề<select name="topic"><option value="">Tất cả</option>${options(Object.entries(SUBJECTS[subject].topics))}</select></label>
          <label class="field">Dạng câu<select name="part"><option value="">Tất cả</option>${options([...Object.entries(PARTS), ...PAIRS])}</select></label>
          <label class="field">Độ khó<select name="level"><option value="">Tất cả</option>${options([['mine', 'Khó với bạn'], ['star', 'Có sao'], ['hard', '8+ và 9+'], ...Object.entries(LEVELS)])}</select></label>
          <label class="field">Số câu<select name="count">${options(['5', '10', '20', '30', '40'].map((n) => [n, n]), '10')}</select></label>
          ${limitField}
          <button class="btn">Bắt đầu</button>
        </form><p class="hint" id="found" aria-live="polite"></p></section>` : ''}
    ${exams.length ? `<section><h2>Làm cả đề</h2>${allExams.length > 1 ? `<div class="filters">
        <label class="field">Loại đề<select id="kind">${options(kinds, kind[0])}</select></label>
        <label class="field">Xếp theo<select id="sort">${options(Object.entries(SORTS), sort)}</select></label>
        <label class="field">Tìm theo tên<input type="search" id="find" placeholder="VD: Bắc Ninh" autocomplete="off"></label></div>` : ''}<p class="hint" id="no-exam" aria-live="polite"></p><p class="hint">${isSchool(subject) ? '' : 'Đề 8+ khó ngang đề thi thật, 7+ dễ hơn, 9+ khó hơn. '}Mức của đề và câu là ước tính.</p><ul class="cards" id="exams">${exams.map((p) => {
        const tries = attempts.filter((a) => a.packId === p.id && a.kind !== 'practice');
        const loose = attempts.filter((a) => a.packId === p.id && a.untimed).length;
        const work = [tries.length && `đã làm ${tries.length} lần`, loose && (tries.length ? `${loose} lần không tính giờ` : `đã làm ${loose} lần không tính giờ`)].filter(Boolean).join(', ');
        const best = tries.filter(hasScore).map(outOfTen).sort((a, b) => b - a)[0];
        const rated = rating.get(p.id);
        return `<li>${levelMark(rated?.name)}<h3>${esc(p.title)}</h3>${best === undefined ? '' : `<p class="best">${num(best)}<small>cao nhất</small></p>`}
          <div><p>${p.questions.length} câu, ${minutesFor(subject, p.questions)} phút${isFullExam(subject, p.questions) ? '' : ', chưa đủ đề'}${work ? `, <a href="#/lich-su?de=${encodeURIComponent(p.id)}">${work}</a>` : ''}${p.source && p.source !== p.title ? `. Nguồn: ${esc(p.source)}` : ''}</p>
          ${looksMisfiled(p) ? `<p class="warn">Có thể không phải đề ${SUBJECTS[subject].name}. <a href="#/nhap-de?id=${encodeURIComponent(p.id)}">Đổi môn</a></p>` : ''}<p>${isSolved(p, off) ? '' : `Chờ đáp án ${p.questions.filter((q) => q.unsolved && !off.has(keyOf(p.id, q.id))).length} câu. `}${rated ? `${num(rated.hardPoints)} điểm ở câu 8+ và 9+, làm hết khoảng ${rated.minutes} phút${p.questions.some((q) => q.guessed) ? '. App ước tính' : ''}` : 'Chưa xếp độ khó'}</p></div>
          <div class="row">${isSolved(p, off) ? `<button class="btn quiet small" data-exam="${esc(p.id)}">Vào thi</button>` : `<a class="btn quiet small" href="#/nhap-de?id=${encodeURIComponent(p.id)}">Điền đáp án</a>`}<a class="btn text small" href="#/chon-cau?id=${encodeURIComponent(p.id)}">Chọn câu</a>${isSolved(p, off) && p.questions.every((q) => q.inImage) ? `<a class="btn text small" href="#/nhap-de?id=${encodeURIComponent(p.id)}">Sửa</a>` : ''}
            <span class="tools"><a class="btn text small" href="${originalPage(p.id)}">${icon('file')}File gốc</a><button class="btn text small" data-share="${esc(p.id)}" aria-label="Chia sẻ" title="Chia sẻ">${icon('share')}</button><button class="btn text small" data-remove="${esc(p.id)}" aria-label="Xóa" title="Xóa">${icon('trash')}</button></span></div></li>`;
      }).join('')}</ul></section>`
      : isSchool(subject) ? `<div class="blank"><h3>Chưa có đề ${SUBJECTS[subject].name}</h3><p>Nhập đề giữa kì, cuối kì từ file PDF, Word hoặc ảnh. App tách câu, chấm và đưa câu sai vào sổ như các môn khác. Điểm môn này không tính vào tổng điểm thi tốt nghiệp.</p>
        <div class="row"><a class="btn" href="#/nhap-de?mon=${subject}">Nhập đề</a></div></div>`
      : `<div class="blank"><h3>Chưa có đề ${SUBJECTS[subject].name}</h3><p>Mở <a href="#/kho-de?mon=${subject}">Kho đề</a> để lấy đề có sẵn, hoặc bấm Nhập đề để thêm đề từ file PDF, Word hoặc ảnh. Bạn cũng có thể nạp đề mẫu 4 câu mỗi môn để xem cách app chạy.</p>
        <div class="row"><button class="btn quiet" id="samples">Nạp đề mẫu</button></div></div>`}
  </main>`;

  root.querySelector('#samples')?.addEventListener('click', async () => {
    try {
      for (const path of mainIds().map((s) => `mau/${s}.json`)) {
        const blob = await (await fetch(path)).blob();
        const result = await importFile(new File([blob], path));
        if (!result.ok) throw new Error(result.message);
      }
      toast(`Đã nạp ${mainIds().length} đề mẫu. Điểm đề mẫu không tính vào thống kê.`);
    } catch (error) { toast(`Chưa nạp được đề mẫu. ${error.message}`, true); }
    refresh();
  });

  const drill = root.querySelector('#drill');
  if (drill) {
    const toDraw = countedPacks(packs, off);
    const filter = () => ({ subject, topic: drill.topic.value, parts: drill.part.value.split(' ').filter(Boolean), level: drill.level.value });
    const count = () => {
      const found = pickQuestions(toDraw, filter(), context);
      const n = found.length;
      const { level } = filter();
      const open = found.filter((f) => f.question.unsolved).length;
      const { parts } = filter();
      const each = parts.length > 1 ? `: ${parts.map((p) => `${found.filter((f) => f.question.part === p).length} ${PARTS[p]}`).join(', ')}` : '';
      root.querySelector('#found').textContent = n ? `${n < Number(drill.count.value) ? 'Chỉ có' : 'Có'} ${n} câu phù hợp${each}${open ? `, trong đó ${open} câu chưa có đáp án` : ''}.${aboutChoice[level]?.(found) ?? (attempts.some((a) => a.subject === subject) ? ' App ưu tiên câu khó với bạn.' : '')}` : noChoice[level] || 'Chưa có câu nào phù hợp.';
      drill.querySelector('button').disabled = !n;
    };
    drill.addEventListener('change', count);
    count();
    drill.addEventListener('submit', async (e) => {
      e.preventDefault();
      const minutes = readLimit(drill.minutes.value);
      if (Number.isNaN(minutes)) { toast(TIME_ERROR, true); return; }
      const id = await startPractice(toDraw, filter(), Number(drill.count.value), context, minutes);
      if (id) location.hash = runPage(id);
    });
  }

  const [sortBy, kindBy, find] = ['#sort', '#kind', '#find'].map((id) => root.querySelector(id));
  [sortBy, kindBy].forEach((box) => box?.addEventListener('change', () => { location.hash = `#/luyen?mon=${subject}&xep=${sortBy.value}&loai=${kindBy.value}`; }));
  find?.addEventListener('input', () => {
    const words = plainText(find.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    root.querySelectorAll('#exams > li').forEach((row, i) => {
      const title = plainText(exams[i].title);
      row.hidden = !words.every((w) => title.includes(w));
      shown += !row.hidden;
    });
    root.querySelector('#no-exam').textContent = shown ? '' : 'Không có đề nào khớp tên này.';
  });

  root.querySelectorAll('[data-exam]').forEach((b) => b.addEventListener('click', () => beginExam(packs.find((p) => p.id === b.dataset.exam))));

  root.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', async () => {
    const row = b.closest('li');
    b.disabled = true;
    try {
      // Read again: its pictures or levels can have changed since this page was opened.
      const pack = await db.get('packs', b.dataset.share);
      if (pack) await shareExam(pack, (text, isBad = false) => {
        const line = row.querySelector('.sent') || row.querySelector(':scope > div').appendChild(Object.assign(document.createElement('p'), { className: 'sent' }));
        line.setAttribute('role', 'status');
        line.classList.toggle('bad', isBad);
        line.textContent = text;
      });
    } finally { b.disabled = false; }
  }));

  root.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const pack = packs.find((p) => p.id === b.dataset.remove);
    const open = await withoutExam(pack.id);
    const message = `${pack.sample ? `Xóa "${pack.title}" cùng điểm và câu sai của đề mẫu này?` : `Xóa đề "${pack.title}"? Điểm và câu sai đã lưu vẫn được giữ.`}${open.remove.length ? ' Bài đang làm dở của đề này cũng bị bỏ.' : ''}`;
    if (!(await ask(message, 'Xóa đề', true))) return;
    const removed = { packs: [pack.id], settings: open.remove };
    if (pack.sample) {
      removed.cards = (await db.all('cards')).filter((c) => c.packId === pack.id).map((c) => c.id);
      removed.attempts = saved.filter((a) => a.sample && a.answers.every((x) => x.packId === pack.id)).map((a) => a.id);
    }
    await db.commit({ put: { settings: open.put }, remove: removed });
    tidyOriginals();
    refresh();
  }));
  return showOpenRuns(root.querySelector('#open'));
}
