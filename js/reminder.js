// A daily reminder kept by the phone's own calendar, so it rings while the app is closed.
import { addDays, localDate } from './dates.js';

const TITLE = 'Đến giờ ôn câu sai';
const NOTE = 'Mở app Ôn thi 9+ và bấm Ôn ngay.';
const MINUTES = 20;

const stamp = (date) => `${localDate(date).replaceAll('-', '')}T${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}00`;
const at = (day, time) => new Date(`${day}T${time}:00`);

// From the next time the clock shows this hour until the day before the exam.
export function reminderTimes(time, examDate, now = new Date()) {
  const today = localDate(now);
  const start = at(at(today, time) > now ? today : addDays(today, 1), time);
  const lastDay = addDays(examDate, -1);
  if (localDate(start) > lastDay) return null;
  const until = new Date(`${lastDay}T23:59:00`).toISOString().replace(/[-:]|\.\d+/g, '');
  return { start: stamp(start), end: stamp(new Date(start.getTime() + MINUTES * 60000)), rule: `FREQ=DAILY;UNTIL=${until}` };
}

export const googleLink = (t) => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: TITLE, details: NOTE, dates: `${t.start}/${t.end}`, recur: `RRULE:${t.rule}` })}`;

export const calendarFile = (t, now = new Date()) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//On thi 9+//VI', 'BEGIN:VEVENT',
  'UID:nhac-on@on-thi-9plus', `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${t.start}`, `DTEND:${t.end}`, `RRULE:${t.rule}`,
  `SUMMARY:${TITLE}`, `DESCRIPTION:${NOTE}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TITLE}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
