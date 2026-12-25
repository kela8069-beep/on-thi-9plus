// Dates are local "YYYY-MM-DD" strings.
const pad = (n) => String(n).padStart(2, '0');
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const asUtc = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
export const daysBetween = (from, to) => Math.round((asUtc(to) - asUtc(from)) / 86400000);
export const addDays = (day, n) => new Date(asUtc(day) + n * 86400000).toISOString().slice(0, 10);

export const showDate = (day) => day.split('-').reverse().map(Number).join('/');
