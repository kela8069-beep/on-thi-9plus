// The star on a question the user finds hard, whether they got it right or wrong. It stays until they take it off.
// Each one is a setting of its own, "star/<key>", so stars given on two devices add up in the sync. Taken off: value false.
import * as db from './db.js';
import { esc } from './html.js';

const START = 'star/';
export const isStarId = (id) => typeof id === 'string' && id.startsWith(START);
export const isStar = (setting) => isStarId(setting?.id) && typeof setting.value === 'boolean';

// Keys of the questions with a star, see keyOf in level.js. For a question the user added it is the id of its card.
export const getStars = async () => new Set((await db.startingWith('settings', START)).filter((s) => s.value).map((s) => s.id.slice(START.length)));
export const setStar = (key, on) => db.setSetting(START + key, on);

export const starIcon = '<svg class="star-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9L6.6 20l1-6.1-4.4-4.3 6.1-.9z"/></svg>';
// Without a name only the star is shown.
export const starButton = (key, on, name = '') => `<button type="button" class="star" data-star="${esc(key)}" aria-pressed="${!!on}"${name ? '' : ' aria-label="Câu khó" title="Câu khó"'}>${starIcon}${name ? `<span>${name}</span>` : ''}</button>`;

// stars: the set the page draws from, kept up to date. changed(key, on): what else the page does with it.
export function bindStars(root, stars, changed) {
  let last = Promise.resolve();
  root.addEventListener('click', (e) => {
    const button = e.target.closest('[data-star]');
    if (!button) return;
    e.preventDefault();       // inside a summary the tap would also open it
    const key = button.dataset.star;
    const on = !stars.has(key);
    if (on) stars.add(key); else stars.delete(key);
    root.querySelectorAll('[data-star]').forEach((b) => { if (b.dataset.star === key) b.setAttribute('aria-pressed', String(on)); });
    // One after the other, so two quick taps end as they were made.
    last = last.then(() => setStar(key, on)).then(() => changed?.(key, on)).catch((error) => console.warn('The star was not saved:', error.message));
  });
}
