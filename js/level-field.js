// The "Độ khó" picker, used wherever an answered question is shown.
import { esc, options, toast } from './html.js';
import { LEVELS, ownLevel, setLevel } from './level.js';

export function levelField(key, question, chosen) {
  const own = ownLevel(question);
  return `<label class="field">Độ khó<select data-level="${esc(key)}"><option value="">${own ? `${question.guessed ? 'App đoán' : 'Theo đề'}: ${LEVELS[own]}` : 'Chưa xếp'}</option>${options(Object.entries(LEVELS), chosen ? String(chosen) : '')}</select></label>`;
}

export function bindLevelFields(root) {
  root.addEventListener('change', async (e) => {
    const key = e.target.dataset?.level;
    if (!key) return;
    await setLevel(key, Number(e.target.value));
    toast('Đã đổi độ khó.');
  });
}
