// Line icons in one style. The ids of the subjects are icons too, each in the color of its subject.
import { SUBJECTS } from './exam-format.js';

const DRAWN = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  add: '<path d="M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V9zM13 3v6h6M12 12v6M9 15h6"/>',
  file: '<path d="M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V9zM13 3v6h6M9 13h6M9 17h4"/>',
  store: '<path d="M4.5 8.5V18a2 2 0 002 2h11a2 2 0 002-2V8.5M3.5 4h17v4.5h-17zM10 12.5h4"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 108.5-8.5A8.6 8.6 0 005.8 6.2L3.5 8.5M3.5 4v4.5H8M12 7.8V12l3 1.8"/>',
  grade: '<path d="M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V9zM13 3v6h6M9 15l2 2 4-4.5"/>',
  news: '<circle cx="12" cy="12" r="8.7"/><path d="M3.3 12h17.4M12 3.3c2.5 2.5 3.7 5.4 3.7 8.7s-1.2 6.2-3.7 8.7c-2.5-2.5-3.7-5.4-3.7-8.7s1.2-6.2 3.7-8.7z"/>',
  again: '<path d="M20 11a8.2 8.2 0 00-15-3.4L3.8 9.2M3.8 4.4v4.8h4.8M4 13a8.2 8.2 0 0015 3.4l1.2-1.6M20.2 19.6v-4.8h-4.8"/>',
  target: '<circle cx="12" cy="12" r="8.7"/><circle cx="12" cy="12" r="4.3"/><path d="M12 12h.01"/>',
  timer: '<circle cx="12" cy="13.3" r="7.4"/><path d="M12 9.3v4l2.6 1.6M9.5 2.8h5M18.4 5.7l1.4 1.4"/>',
  flame: '<path d="M12.2 3c.3 3.6 5.6 5.4 5.6 11.2a5.8 5.8 0 01-11.6 0c0-2 .8-3.6 2.1-4.7.2 1.4.9 2.3 1.9 2.8-.4-3.4-.2-6.6 2-9.3z"/>',
  play: '<path d="M8 5.2v13.6L18.6 12z"/>',
  bolt: '<path d="M13.2 3L5 13.6h6L10.4 21 19 10.4h-6z"/>',
  book: '<path d="M6.5 3.5H18a1 1 0 011 1v15a1 1 0 01-1 1H6.5A1.5 1.5 0 015 19V5a1.5 1.5 0 011.5-1.5zM9.8 9.3l4.6 4.6M14.4 9.3l-4.6 4.6"/>',
  cloud: '<path d="M7.2 18.8a4.6 4.6 0 01-.6-9.2 6 6 0 0111.6 1.1 4.1 4.1 0 01-.6 8.1z"/>',
  bell: '<path d="M6 16.5v-5.7a6 6 0 0112 0v5.7l1.6 2H4.4zM10 21.3h4"/>',
  save: '<path d="M12 3.8v10.4M7.8 10.2l4.2 4.2 4.2-4.2M4.8 19.8h14.4"/>',
  trash: '<path d="M4.8 7h14.4M9.8 3.8h4.4M6.8 7l.9 13h8.6l.9-13M10.2 11v5.2M13.8 11v5.2"/>',
  share: '<path d="M12 14.8V3.8M8 7.6l4-4 4 4M5.8 11.5v8.2h12.4v-8.2"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="M15.8 15.8l4.7 4.7"/>',
  camera: '<path d="M4.5 7.8h3L9 5.2h6l1.5 2.6h3a1 1 0 011 1v9.4a1 1 0 01-1 1h-15a1 1 0 01-1-1V8.8a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.4"/>',
  photo: '<path d="M4.8 4.8h14.4v14.4H4.8zM4.8 16l4-4 3.6 3.6 2.4-2.4 4.4 4.2M14.8 9.2h.01"/>',
  scan: '<path d="M4 8.2V5.5A1.5 1.5 0 015.5 4h2.7M15.8 4h2.7A1.5 1.5 0 0120 5.5v2.7M20 15.8v2.7a1.5 1.5 0 01-1.5 1.5h-2.7M8.2 20H5.5A1.5 1.5 0 014 18.5v-2.7M4 12h16"/>',
  rise: '<path d="M3.8 17.2l5.4-6 3.9 3.5 7-8M15 6.7h5.1v5.1"/>',
  flag: '<path d="M5.8 21V4.4M5.8 5.2c4.2-2.4 8 2.2 12.6.2v8.8c-4.6 2-8.4-2.6-12.6-.2"/>',
  pencil: '<path d="M4.5 19.5l1-4.2L16.3 4.5a2.2 2.2 0 013.2 3.2L8.7 18.5zM14 6.8l3.2 3.2"/>',
  check: '<path d="M4.8 12.8l4.6 4.6L19.2 7"/>',
  gear: '<path d="M4 8h8.2M17.8 8H20M4 16h2.2M11.8 16H20"/><circle cx="15" cy="8" r="2.7"/><circle cx="9" cy="16" r="2.7"/>',
  toan: '<path d="M3.5 13.2h2.4l3 6L13 5h7.5M14.4 11.4l4.6 5.4M19 11.4l-4.6 5.4"/>',
  ly: '<ellipse cx="12" cy="12" rx="9.2" ry="3.7"/><ellipse cx="12" cy="12" rx="9.2" ry="3.7" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.2" ry="3.7" transform="rotate(120 12 12)"/><path d="M12 12h.01"/>',
  hoa: '<path d="M9.2 3.5h5.6M10.4 3.5v6L5.3 17.9a1.8 1.8 0 001.6 2.7h10.2a1.8 1.8 0 001.6-2.7L13.6 9.5v-6M7.6 15h8.8"/>',
  su: '<path d="M7 4h11.2v13.4a2.8 2.8 0 01-2.8 2.8H5.6a2.4 2.4 0 002.4-2.6V6.2A2.2 2.2 0 003.6 6.2V8H8M11.4 8.6h3.6M11.4 12.4h3.6"/>',
  dia: '<path d="M12 21c4.4-4.6 6.6-8 6.6-11A6.6 6.6 0 005.4 10c0 3 2.2 6.4 6.6 11z"/><circle cx="12" cy="10" r="2.4"/>',
  ktpl: '<path d="M12 4v16M8 20h8M5 7h14M5 7l-2.4 6.2a2.6 2.6 0 004.8 0zM19 7l-2.4 6.2a2.6 2.6 0 004.8 0z"/>',
  tin: '<path d="M4 5h16v11H4zM9 20h6M12 16v4M9.8 8.6L7.8 10.5l2 1.9M14.2 8.6l2 1.9-2 1.9"/>',
  cn: '<path d="M9 3.6v4.6M15 3.6v4.6M6.6 8.2h10.8v2.6a5.4 5.4 0 01-10.8 0zM12 16.2v4.4"/>',
  sinh: '<path d="M5.4 17.8C3 9.6 9.6 4 20 4.2 20.4 14.6 14.4 20.6 7 18M4.4 20.4c1.4-5 4.6-8.6 9-10.6"/>',
};

const colorOf = (name) => (Object.hasOwn(SUBJECTS, name) ? ` ${name}` : '');
export const icon = (name) => `<svg class="ic${colorOf(name)}" viewBox="0 0 24 24" aria-hidden="true">${DRAWN[name]}</svg>`;
// An icon on a soft square
export const chip = (name) => `<span class="chip${colorOf(name)}">${icon(name)}</span>`;
